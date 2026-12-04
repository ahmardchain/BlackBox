// The "vs just holding" score: the user-facing heart of Rangekeeper.
//
//   fees        = (claimed + uncollected fees) valued at today's prices
//   priceEffect = (position value now + principal already withdrawn) - (originally deposited tokens at today's prices)
//   costs       = gas and swap fees the keeper has spent on this position
//   net         = fees + priceEffect - costs
//
// net < 0 means the user would have been better off just holding what they deposited.

export interface TokenAmounts { amount0: number; amount1: number }

export interface ScoreInput {
  symbol0: string;
  symbol1: string;
  usd0: number; // today's USD price of token0 (source stated in priceSource)
  usd1: number;
  priceSource: string;
  deposited: TokenAmounts;        // what the user originally put in
  positionNow: TokenAmounts;      // what the position holds now (from on-chain liquidity + current price)
  withdrawn?: TokenAmounts;       // principal already taken out (e.g. partial decrease, or EXIT proceeds)
  feesClaimed: TokenAmounts;      // fees already collected
  feesUncollected: TokenAmounts;  // tokensOwed + fees accrued since last collect
  costsUsd?: number;              // gas + swap fees spent by the keeper
}

export interface Score {
  feesUsd: number;
  positionValueUsd: number;
  holdValueUsd: number;
  priceEffectUsd: number;
  costsUsd: number;
  netUsd: number;
  netPctOfHold: number;
  sentence: string;
  priceSource: string;
}

const MINUS = "−";
export const fmtUsd = (x: number) => `${x < 0 ? MINUS : "+"}$${Math.abs(x).toFixed(2)}`;
const value = (a: TokenAmounts, u0: number, u1: number) => a.amount0 * u0 + a.amount1 * u1;

export function computeScore(i: ScoreInput): Score {
  const zero = { amount0: 0, amount1: 0 };
  const feesUsd = value(i.feesClaimed, i.usd0, i.usd1) + value(i.feesUncollected, i.usd0, i.usd1);
  const positionValueUsd = value(i.positionNow, i.usd0, i.usd1) + value(i.withdrawn ?? zero, i.usd0, i.usd1);
  const holdValueUsd = value(i.deposited, i.usd0, i.usd1);
  const priceEffectUsd = positionValueUsd - holdValueUsd;
  const costsUsd = i.costsUsd ?? 0;
  const netUsd = feesUsd + priceEffectUsd - costsUsd;
  const netPctOfHold = holdValueUsd > 0 ? (netUsd / holdValueUsd) * 100 : 0;

  // round once so the words and the numbers always agree
  const r = (x: number) => Math.round(x * 100) / 100;
  const parts = [`Fees ${fmtUsd(r(feesUsd))}`, `price moves ${fmtUsd(r(priceEffectUsd) || 0)}`];
  if (r(costsUsd) > 0) parts.push(`gas and swap costs ${fmtUsd(-r(costsUsd))}`);
  const n = r(netUsd);
  const verdict = n === 0
    ? "so you're even with just holding."
    : n < 0
      ? `so you'd be $${Math.abs(n).toFixed(2)} better off just holding.`
      : `so you're $${n.toFixed(2)} ahead of just holding.`;
  return { feesUsd, positionValueUsd, holdValueUsd, priceEffectUsd, costsUsd, netUsd, netPctOfHold, sentence: `${parts.join(", ")}, ${verdict}`, priceSource: i.priceSource };
}
