// Concentrated-liquidity math (Uniswap v3 / SaucerSwap V2), in floating point.
// Floats are fine for decisions and USD reporting; on-chain amounts still come from the chain as integers.
//
// Conventions used across the engine:
//   - "price" P = how many token1 one token0 buys, in HUMAN units (decimals applied).
//   - raw price = 1.0001^tick (smallest units), P = raw * 10^(dec0 - dec1).
//   - liquidity L is the on-chain (raw) liquidity number.

export interface PairDecimals { dec0: number; dec1: number }

export const tickToRawPrice = (tick: number) => Math.pow(1.0001, tick);
export const tickToPrice = (tick: number, d: PairDecimals) => tickToRawPrice(tick) * Math.pow(10, d.dec0 - d.dec1);
export const priceToTick = (price: number, d: PairDecimals) => Math.log(price / Math.pow(10, d.dec0 - d.dec1)) / Math.log(1.0001);

/** Nearest usable tick at or below `tick` for a given spacing (works for negatives). */
export const floorTick = (tick: number, spacing: number) => Math.floor(tick / spacing) * spacing;

/**
 * Token amounts (human units) held by liquidity L in [tickLower, tickUpper) when the pool is at `tick`.
 * Uses the exact sqrt-price formulas; `sqrtPrice` overrides `tick` when given (more precise than the rounded tick).
 */
export function amountsForLiquidity(L: number, tick: number, tickLower: number, tickUpper: number, d: PairDecimals, sqrtPriceRaw?: number) {
  const sp = sqrtPriceRaw ?? Math.sqrt(tickToRawPrice(tick));
  const sa = Math.sqrt(tickToRawPrice(tickLower));
  const sb = Math.sqrt(tickToRawPrice(tickUpper));
  let a0 = 0, a1 = 0;
  if (sp <= sa) a0 = (L * (sb - sa)) / (sa * sb);
  else if (sp >= sb) a1 = L * (sb - sa);
  else { a0 = (L * (sb - sp)) / (sp * sb); a1 = L * (sp - sa); }
  return { amount0: a0 / Math.pow(10, d.dec0), amount1: a1 / Math.pow(10, d.dec1) };
}

/** Value (in token0 units... or any numeraire) of liquidity L at a price, given USD prices of each token. */
export function positionValueUsd(L: number, tick: number, tickLower: number, tickUpper: number, d: PairDecimals, usd0: number, usd1: number) {
  const { amount0, amount1 } = amountsForLiquidity(L, tick, tickLower, tickUpper, d);
  return amount0 * usd0 + amount1 * usd1;
}

/** Liquidity that a USD budget buys in [tickLower, tickUpper) at `tick` (budget split in the ratio the range needs). */
export function liquidityForValue(valueUsd: number, tick: number, tickLower: number, tickUpper: number, d: PairDecimals, usd0: number, usd1: number) {
  const perUnit = positionValueUsd(1, tick, tickLower, tickUpper, d, usd0, usd1);
  return perUnit > 0 ? valueUsd / perUnit : 0;
}

/** sqrtPriceX96 (bigint from slot0) -> raw sqrt price as a float. */
export const sqrtX96ToSqrtRaw = (sqrtPriceX96: bigint) => Number(sqrtPriceX96) / 2 ** 96;
