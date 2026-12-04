import { describe, it, expect } from "vitest";
import { amountsForLiquidity, tickToPrice, priceToTick, liquidityForValue, positionValueUsd, floorTick } from "../src/engine/clmath.js";

const D = { dec0: 6, dec1: 8 }; // USDC / HBAR on SaucerSwap testnet

describe("clmath", () => {
  it("tick <-> price round-trips with decimals", () => {
    const p = tickToPrice(39227, D);
    expect(p).toBeCloseTo(0.5052, 3); // ~0.505 HBAR per USDC, matches the live testnet pool read in the spike
    expect(priceToTick(p, D)).toBeCloseTo(39227, 6);
  });

  it("floorTick handles negatives", () => {
    expect(floorTick(39244, 60)).toBe(39240);
    expect(floorTick(-7070, 60)).toBe(-7080);
  });

  it("all token0 below the range, all token1 above it, both inside", () => {
    const L = 1e10;
    const below = amountsForLiquidity(L, 38000, 39060, 39360, D);
    expect(below.amount1).toBe(0); expect(below.amount0).toBeGreaterThan(0);
    const above = amountsForLiquidity(L, 40000, 39060, 39360, D);
    expect(above.amount0).toBe(0); expect(above.amount1).toBeGreaterThan(0);
    const inside = amountsForLiquidity(L, 39244, 39060, 39360, D);
    expect(inside.amount0).toBeGreaterThan(0); expect(inside.amount1).toBeGreaterThan(0);
  });

  it("matches the spike position #516 order of magnitude", () => {
    // L = 6,108,058,954 in [39060, 39360) at tick 39244: roughly 2.4 USDC + 3.6 HBAR after the 50% decrease
    const a = amountsForLiquidity(6108058954, 39244, 39060, 39360, D);
    expect(a.amount0).toBeGreaterThan(1); expect(a.amount0).toBeLessThan(5);
    expect(a.amount1).toBeGreaterThan(1); expect(a.amount1).toBeLessThan(8);
  });

  it("liquidityForValue inverts positionValueUsd", () => {
    const usd0 = 1, usd1 = 1 / tickToPrice(39244, D);
    const L = liquidityForValue(100, 39244, 39060, 39360, D, usd0, usd1);
    expect(positionValueUsd(L, 39244, 39060, 39360, D, usd0, usd1)).toBeCloseTo(100, 6);
  });
});
