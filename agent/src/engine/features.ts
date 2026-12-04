// Market + position features. Pure functions over numbers the chain adapters read.
import { tickToRawPrice } from "./clmath.js";

/** A price observation: unix seconds + pool tick (from slot0 polling or swap events). */
export interface PricePoint { t: number; tick: number }

export interface FeatureInput {
  now: number;                 // unix seconds
  tick: number;                // current pool tick
  tickLower: number;
  tickUpper: number;
  tickSpacing: number;
  history: PricePoint[];       // ascending by t, should cover the volatility lookback
  shortWindowSec: number;      // e.g. 1h: "recent" volatility
  longWindowSec: number;       // e.g. 24h: baseline volatility + trend
}

export interface Features {
  inRange: boolean;
  side: "below" | "in" | "above";
  /** log-price distance to the edges (positive = inside). ln(P/Pa) and ln(Pb/P). */
  distToLower: number;
  distToUpper: number;
  /** % price move needed to hit each edge (for humans). */
  pctToLower: number;
  pctToUpper: number;
  /** log half-width of the current range. */
  halfWidth: number;
  /** how long the price has been continuously outside the range (s), 0 if in range. */
  outOfRangeSec: number;
  /** realized volatility of ln(price), per sqrt(second). */
  sigmaShort: number;
  sigmaLong: number;
  /** drift of ln(price) per second over the long window. */
  drift: number;
  /** trend strength: total log move over the long window divided by its expected noise sigma*sqrt(T). */
  trendZ: number;
  observations: number;
}

const LN_TICK = Math.log(1.0001); // ln price per tick

/** Realized vol per sqrt(second) from irregularly spaced points: sqrt(sum(dlnP^2) / sum(dt)). */
export function realizedSigma(points: PricePoint[]): number {
  let ss = 0, tt = 0;
  for (let i = 1; i < points.length; i++) {
    const dt = points[i].t - points[i - 1].t;
    if (dt <= 0) continue;
    const r = (points[i].tick - points[i - 1].tick) * LN_TICK;
    ss += r * r; tt += dt;
  }
  return tt > 0 ? Math.sqrt(ss / tt) : 0;
}

export function computeFeatures(i: FeatureInput): Features {
  const distToLower = (i.tick - i.tickLower) * LN_TICK;
  const distToUpper = (i.tickUpper - i.tick) * LN_TICK;
  // SaucerSwap/Uniswap: a position earns while tickLower <= tick < tickUpper
  const inRange = i.tick >= i.tickLower && i.tick < i.tickUpper;
  const side = inRange ? "in" : i.tick < i.tickLower ? "below" : "above";

  const hist = i.history.filter((p) => p.t <= i.now);
  const short = hist.filter((p) => p.t >= i.now - i.shortWindowSec);
  const long = hist.filter((p) => p.t >= i.now - i.longWindowSec);
  const sigmaShort = realizedSigma(short);
  const sigmaLong = realizedSigma(long);

  let drift = 0, trendZ = 0;
  if (long.length >= 2) {
    const T = long[long.length - 1].t - long[0].t;
    const move = (long[long.length - 1].tick - long[0].tick) * LN_TICK;
    if (T > 0) {
      drift = move / T;
      trendZ = sigmaLong > 0 ? move / (sigmaLong * Math.sqrt(T)) : 0;
    }
  }

  // continuous time outside the current range, walking back from the latest observation
  let outOfRangeSec = 0;
  if (!inRange) {
    let since = i.now;
    for (let k = hist.length - 1; k >= 0; k--) {
      const p = hist[k];
      if (p.tick >= i.tickLower && p.tick < i.tickUpper) break;
      since = p.t;
    }
    outOfRangeSec = i.now - since;
  }

  return {
    inRange, side, distToLower, distToUpper,
    pctToLower: (1 - 1 / tickToRawPrice(i.tick - i.tickLower)) * 100, // % fall needed to reach the lower edge
    pctToUpper: (tickToRawPrice(i.tickUpper - i.tick) - 1) * 100,
    halfWidth: ((i.tickUpper - i.tickLower) / 2) * LN_TICK,
    outOfRangeSec, sigmaShort, sigmaLong, drift, trendZ,
    observations: hist.length,
  };
}

/**
 * Fee rate a position would earn while in range, USD per second.
 * share = our liquidity / (other active liquidity + ours); fees = volume * feeTier * share.
 */
export function feeRateUsdPerSec(volumeUsdPerSec: number, feeTier: number, ourLiquidity: number, otherActiveLiquidity: number): number {
  const total = otherActiveLiquidity + ourLiquidity;
  return total > 0 ? volumeUsdPerSec * feeTier * (ourLiquidity / total) : 0;
}

/** Fraction of a straight log-price path 0 -> m that lies inside [lo, hi] (log distances relative to now). */
export function inRangeFraction(m: number, lo: number, hi: number): number {
  if (Math.abs(m) < 1e-12) return lo <= 0 && 0 < hi ? 1 : 0;
  const a = Math.min(0, m), b = Math.max(0, m);
  const overlap = Math.max(0, Math.min(b, hi) - Math.max(a, lo));
  return overlap / (b - a);
}
