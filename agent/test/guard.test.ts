import { describe, it, expect } from "vitest";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../src/engine/decide.js";
import { guardReasons } from "../src/keeper/guard.js";
import type { StoredDecision } from "../src/chains/hedera/kit.js";
import { history, input, NOW } from "./fixtures.js";

// price ran above the range and stayed there: the engine wants to move
const moved = () => decide(input({ history: history({ noiseTicks: 2, segments: [[23 * 60, 0], [15, 330], [45, 0]] }) }), DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, askAboveUsd: 10_000 });
const stored = (over: Partial<StoredDecision> = {}): StoredDecision => {
  const d = moved();
  return { id: "t1", at: NOW, tokenSN: 1n, tick: 0, range: [0, 0], decision: d, choice: { action: d.action, reason: "", source: "rules" }, ...over };
};

describe("shared guardrail check (Hedera policy and Sepolia executor)", () => {
  it("passes the engine's own allowed, chosen, fresh action", () => {
    const s = stored();
    expect(s.decision.action).not.toBe("HOLD");
    expect(guardReasons(s, s.decision.action, s.decision.chosen, NOW + 10)).toEqual([]);
  });
  it("blocks a stale decision, an action that was not chosen, and an unapproved big move", () => {
    const s = stored();
    const c = s.decision.chosen;
    expect(guardReasons(s, c.action, c, NOW + 601).join()).toContain("min old");
    const other = s.decision.candidates.find((x) => x.action !== c.action && x.action !== "HOLD");
    if (other) expect(guardReasons(s, other.action, other, NOW).join()).toContain("chosen action");
    expect(guardReasons(s, c.action, { ...c, needsApproval: true }, NOW).join()).toContain("not been approved");
    expect(guardReasons({ ...s, approvedBy: "owner" }, c.action, { ...c, needsApproval: true }, NOW)).toEqual([]);
  });
  it("blocks an action the engine did not allow, or one with no candidate", () => {
    const s = stored();
    expect(guardReasons({ ...s, decision: { ...s.decision, allowed: ["HOLD"] } }, s.decision.action, s.decision.chosen, NOW).join()).toContain("not in the allowed list");
    expect(guardReasons(s, "EXIT", undefined, NOW)[0]).toContain("no EXIT candidate");
  });
});
