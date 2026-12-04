// Scenario fixtures for the decision engine. Numbers are synthetic but shaped like the SaucerSwap testnet
// USDC/HBAR pool (token0 = USDC 6dp, token1 = HBAR 8dp, 0.3% fee, tick spacing 60).
import { liquidityForValue, tickToPrice } from "../src/engine/clmath.js";
import type { DecisionInput, Pair } from "../src/engine/decide.js";
import type { PricePoint } from "../src/engine/features.js";

export const PAIR: Pair = { symbol0: "USDC", symbol1: "HBAR", dec0: 6, dec1: 8, feeTier: 0.003, tickSpacing: 60 };
export const NOW = 1_800_000_000;
export const START_TICK = 39240;

/** Deterministic pseudo-random walk (LCG) so fixtures never flake. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1; // uniform in [-1, 1)
}

/**
 * Minute-by-minute tick history ending at NOW.
 * noiseTicks: per-minute noise amplitude; segments: [durationMin, totalDriftTicks] pieces applied in order.
 */
export function history(opts: { startTick?: number; noiseTicks: number; segments: [number, number][]; seed?: number; lateNoiseTicks?: number; lateMinutes?: number }): PricePoint[] {
  const r = rng(opts.seed ?? 7);
  const total = opts.segments.reduce((a, [m]) => a + m, 0);
  const pts: PricePoint[] = [];
  let tick = opts.startTick ?? START_TICK, t = NOW - total * 60, minute = 0;
  pts.push({ t, tick: Math.round(tick) });
  for (const [mins, drift] of opts.segments) {
    for (let k = 0; k < mins; k++, minute++) {
      const late = opts.lateMinutes !== undefined && minute >= total - opts.lateMinutes;
      const noise = late ? (opts.lateNoiseTicks ?? opts.noiseTicks) : opts.noiseTicks;
      tick += drift / mins + noise * r();
      t += 60;
      pts.push({ t, tick: Math.round(tick) });
    }
  }
  return pts;
}

/** A $400 position in [START-180, START+240) by default, with an active pool 10x our size. */
export function input(over: Partial<DecisionInput> & { history: PricePoint[]; valueUsd?: number; tickLower?: number; tickUpper?: number }): DecisionInput {
  const tickLower = over.tickLower ?? START_TICK - 180, tickUpper = over.tickUpper ?? START_TICK + 240;
  const tick = over.history[over.history.length - 1].tick;
  const usd0 = 1, usd1 = 1 / tickToPrice(tick, PAIR);
  // size the position so it is worth valueUsd when minted at START_TICK
  const L = liquidityForValue(over.valueUsd ?? 400, START_TICK, tickLower, tickUpper, PAIR, 1, 1 / tickToPrice(START_TICK, PAIR));
  const inRange = tick >= tickLower && tick < tickUpper;
  return {
    now: NOW, chain: "hedera-testnet", pair: PAIR,
    pool: { tick, activeLiquidity: 10 * L + (inRange ? L : 0) },
    position: { tickLower, tickUpper, liquidity: L },
    prices: { usd0, usd1, source: "fixture: USDC = $1, HBAR at pool price" },
    stableSide: 0,
    volumeUsd24h: 60_000, volumeSource: "fixture",
    costs: { rebalanceGasUsd: 1.5, exitGasUsd: 0.8, source: "fixture" },
    recentActions: [],
    ...over,
  };
}
