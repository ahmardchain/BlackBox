import { describe, it, expect } from "vitest";
import { computeScore, type ScoreInput } from "../src/engine/score.js";

const base: ScoreInput = {
  symbol0: "USDC", symbol1: "HBAR", usd0: 1, usd1: 0.2, priceSource: "test",
  deposited: { amount0: 100, amount1: 500 },   // $100 + $100 = $200 at today's prices
  positionNow: { amount0: 100, amount1: 500 },
  feesClaimed: { amount0: 0, amount1: 0 },
  feesUncollected: { amount0: 0, amount1: 0 },
};

describe("vs-just-holding score", () => {
  it("reproduces the spec example sentence", () => {
    // position lost $6.30 vs holding, earned $4.10 in fees => $2.20 better off holding
    const s = computeScore({ ...base, positionNow: { amount0: 93.7, amount1: 500 }, feesClaimed: { amount0: 2.1, amount1: 0 }, feesUncollected: { amount0: 0, amount1: 10 } });
    expect(s.feesUsd).toBeCloseTo(4.1, 9);
    expect(s.priceEffectUsd).toBeCloseTo(-6.3, 9);
    expect(s.netUsd).toBeCloseTo(-2.2, 9);
    expect(s.sentence).toBe("Fees +$4.10, price moves −$6.30, so you'd be $2.20 better off just holding.");
  });

  it("says when you're ahead", () => {
    const s = computeScore({ ...base, feesUncollected: { amount0: 3, amount1: 0 } });
    expect(s.netUsd).toBeCloseTo(3);
    expect(s.sentence).toBe("Fees +$3.00, price moves +$0.00, so you're $3.00 ahead of just holding.");
  });

  it("counts withdrawn principal and keeper costs", () => {
    const s = computeScore({ ...base, positionNow: { amount0: 50, amount1: 250 }, withdrawn: { amount0: 50, amount1: 250 }, costsUsd: 0.4 });
    expect(s.priceEffectUsd).toBeCloseTo(0);
    expect(s.netUsd).toBeCloseTo(-0.4);
    expect(s.sentence).toContain("gas and swap costs −$0.40");
    expect(s.sentence).toContain("$0.40 better off just holding");
  });

  it("values the hold side at TODAY's prices (classic impermanent loss)", () => {
    // HBAR doubles. Holding 100 USDC + 500 HBAR = $300. A CL position that sold HBAR on the way up holds less HBAR.
    const s = computeScore({ ...base, usd1: 0.4, positionNow: { amount0: 150, amount1: 300 } }); // $150 + $120 = $270
    expect(s.holdValueUsd).toBeCloseTo(300);
    expect(s.priceEffectUsd).toBeCloseTo(-30);
    expect(s.netPctOfHold).toBeCloseTo(-10);
  });
});
