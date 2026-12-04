import { describe, it, expect } from "vitest";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS, type Guardrails } from "../src/engine/decide.js";
import { computeScore } from "../src/engine/score.js";
import { history, input, START_TICK } from "./fixtures.js";

// For pure-choice tests, lift the approval threshold so it doesn't mask the action (approval is tested separately).
const G: Guardrails = { ...DEFAULT_GUARDRAILS, askAboveUsd: 10_000 };
const calm = { noiseTicks: 2 };

describe("decision engine fixtures", () => {
  it("in range, calm market -> HOLD", () => {
    const d = decide(input({ history: history({ ...calm, segments: [[24 * 60, 0]] }) }), DEFAULT_CONFIG, G);
    expect(d.features.inRange).toBe(true);
    expect(d.action).toBe("HOLD");
    expect(d.summary).toContain("inside the range");
    expect(d.features.pctToLower).toBeGreaterThan(0);
    expect(d.features.pctToUpper).toBeGreaterThan(0);
    expect(d.summary).not.toMatch(/-\d/); // no negative "distance to edge" wording
  });

  it("out of range ABOVE for 45 min -> RECENTER, and the math shows fees beat costs", () => {
    // steady day, then the price walks up through the upper edge and stays there
    const h = history({ ...calm, segments: [[23 * 60, 0], [15, 330], [45, 0]] });
    const d = decide(input({ history: h }), DEFAULT_CONFIG, G);
    expect(d.features.side).toBe("above");
    expect(d.features.outOfRangeSec).toBeGreaterThanOrEqual(40 * 60);
    expect(d.action).toBe("RECENTER");
    const c = d.chosen;
    expect(c.netBenefitUsd).toBeGreaterThan(G.minNetBenefitUsd);
    expect(c.expectedFeesUsd).toBeGreaterThan(c.costUsd);
    // new range contains the current tick
    expect(c.range!.tickLower).toBeLessThanOrEqual(d.features.inRange ? 0 : h[h.length - 1].tick);
    expect(c.range!.tickUpper).toBeGreaterThan(h[h.length - 1].tick);
  });

  it("out of range BELOW for 45 min -> RECENTER", () => {
    const h = history({ ...calm, segments: [[23 * 60, 0], [15, -280], [45, 0]] });
    const d = decide(input({ history: h }), DEFAULT_CONFIG, G);
    expect(d.features.side).toBe("below");
    expect(d.action).toBe("RECENTER");
  });

  it("short spike out of range (3 min) -> HOLD, explaining it waits to confirm", () => {
    const h = history({ ...calm, segments: [[24 * 60 - 3, 0], [3, 330]] });
    const d = decide(input({ history: h }), DEFAULT_CONFIG, G);
    expect(d.features.inRange).toBe(false);
    expect(d.features.outOfRangeSec).toBeLessThan(DEFAULT_CONFIG.confirmSec);
    expect(d.action).toBe("HOLD");
    const rec = d.candidates.find((c) => c.action === "RECENTER")!;
    expect(rec.blockedBy.join(" ")).toContain("short spike");
    expect(d.summary).toContain("short spike");
  });

  it("small position, thin volume: moving costs more than it earns -> HOLD", () => {
    const h = history({ ...calm, segments: [[23 * 60, 0], [15, 330], [45, 0]] });
    const d = decide(input({ history: h, volumeUsd24h: 2_000, valueUsd: 40 }), DEFAULT_CONFIG, G);
    expect(d.action).toBe("HOLD");
    const rec = d.candidates.find((c) => c.action === "RECENTER")!;
    expect(rec.netBenefitUsd).toBeLessThan(G.minNetBenefitUsd);
    expect(d.summary).toMatch(/RECENTER would cost \$\d+\.\d\d/);
  });

  it("high-volatility downtrend for HBAR -> EXIT to USDC", () => {
    // HBAR falls hard all day (pool price HBAR-per-USDC climbs), noisy
    const h = history({ noiseTicks: 8, segments: [[24 * 60, 1500]], seed: 3 }); // 4x the calm noise, +1500 ticks (~16%)
    const d = decide(input({ history: h }), DEFAULT_CONFIG, G);
    expect(Math.abs(d.features.trendZ)).toBeGreaterThanOrEqual(DEFAULT_CONFIG.trendZExit);
    expect(d.action).toBe("EXIT");
    expect(d.chosen.exitTo).toBe("USDC");
    expect(d.summary).toContain("HBAR has been falling steadily against USDC");
  });

  it("volatility rising while in range -> WIDEN is considered", () => {
    const h = history({ noiseTicks: 2, lateNoiseTicks: 30, lateMinutes: 60, segments: [[24 * 60, 0]], seed: 11 });
    const d = decide(input({ history: h }), DEFAULT_CONFIG, G);
    expect(d.features.sigmaShort).toBeGreaterThan(DEFAULT_CONFIG.volRiseRatio * d.features.sigmaLong);
    expect(d.candidates.map((c) => c.action)).toContain("WIDEN");
  });
});

describe("guardrails", () => {
  const outAbove = () => history({ ...calm, segments: [[23 * 60, 0], [15, 330], [45, 0]] });

  it("action above the ask-me threshold needs approval", () => {
    const d = decide(input({ history: outAbove() }), DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, askAboveUsd: 50 });
    expect(d.action).toBe("RECENTER");
    expect(d.chosen.needsApproval).toBe(true);
    expect(d.summary).toContain("waits for your approval");
  });

  it("max rebalances per 24h blocks another move", () => {
    const recent = [1, 2, 3].map((k) => ({ t: 1_800_000_000 - k * 3600, action: "RECENTER" as const }));
    const d = decide(input({ history: outAbove(), recentActions: recent }), DEFAULT_CONFIG, G);
    expect(d.action).toBe("HOLD");
    expect(d.candidates.find((c) => c.action === "RECENTER")!.blockedBy.join(" ")).toContain("limit 3");
  });

  it("position larger than the agent may touch -> nothing but HOLD", () => {
    const d = decide(input({ history: outAbove(), valueUsd: 5000 }), DEFAULT_CONFIG, G);
    expect(d.action).toBe("HOLD");
    expect(d.candidates.find((c) => c.action === "RECENTER")!.blockedBy.join(" ")).toContain("may touch");
  });

  it("loss vs holding past the user limit forces EXIT, even before the move is confirmed", () => {
    const h = history({ ...calm, segments: [[24 * 60 - 2, 0], [2, 330]] });
    const score = computeScore({ symbol0: "USDC", symbol1: "HBAR", usd0: 1, usd1: 0.2, priceSource: "t",
      deposited: { amount0: 200, amount1: 1000 }, positionNow: { amount0: 150, amount1: 1000 },
      feesClaimed: { amount0: 0, amount1: 0 }, feesUncollected: { amount0: 0, amount1: 0 } }); // -12.5% ... below
    const d = decide(input({ history: h, score }), DEFAULT_CONFIG, { ...G, maxLossVsHoldPct: 10 });
    expect(d.action).toBe("EXIT");
    expect(d.forced).toBe("stop-loss");
  });

  it("allowed list never contains a blocked action", () => {
    const d = decide(input({ history: outAbove(), valueUsd: 5000 }), DEFAULT_CONFIG, G);
    for (const a of d.allowed) expect(d.candidates.find((c) => c.action === a)!.blockedBy).toEqual([]);
    expect(d.allowed).toEqual(["HOLD"]);
  });
});

void START_TICK;
