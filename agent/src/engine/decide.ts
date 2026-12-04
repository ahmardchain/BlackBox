// Rangekeeper decision engine: deterministic math first.
//
// 1. Features: in range?, distance to edges, realized volatility (short vs long window), trend strength.
// 2. Candidates: HOLD, RECENTER, WIDEN, EXIT, each generated only when its trigger applies.
// 3. Each candidate is valued over horizon H in three price scenarios (trend, trend + 1 sigma, trend - 1 sigma):
//      value_at_H = value of what we'd hold at the scenario price + fees earned while in range - costs to get there
//    and scored as   expected value_at_H(candidate) - expected value_at_H(HOLD).
//    Costs = gas + swap fee to rebalance the token ratio. "Loss locked in by moving" is captured because HOLD keeps
//    the old range's exposure (including a possible move back into range) while the candidate gives it up.
// 4. Guardrails block or flag candidates (approval needed). The best unblocked candidate wins; ties and
//    small benefits fall back to HOLD. An optional LLM may only pick among the allowed candidates (see llm.ts).
import { amountsForLiquidity, floorTick, liquidityForValue, positionValueUsd, tickToPrice, type PairDecimals } from "./clmath.js";
import { computeFeatures, feeRateUsdPerSec, inRangeFraction, type Features, type PricePoint } from "./features.js";
import type { Score } from "./score.js";

export type Action = "HOLD" | "RECENTER" | "WIDEN" | "EXIT";

export interface Pair extends PairDecimals { symbol0: string; symbol1: string; feeTier: number; tickSpacing: number }

export interface DecisionInput {
  now: number;
  chain: string;
  pair: Pair;
  pool: { tick: number; activeLiquidity: number };       // activeLiquidity from pool.liquidity() (includes ours if in range)
  position: { tickLower: number; tickUpper: number; liquidity: number };
  prices: { usd0: number; usd1: number; source: string };
  /** which token's USD price is treated as fixed when the pool price moves (0 = token0 is the stablecoin) */
  stableSide: 0 | 1;
  history: PricePoint[];
  volumeUsd24h: number;
  volumeSource: string;
  costs: { rebalanceGasUsd: number; exitGasUsd: number; source: string };
  score?: Score;
  recentActions: { t: number; action: Action }[];
}

export interface EngineConfig {
  horizonSec: number;          // H: how far ahead we value each choice
  shortWindowSec: number;
  longWindowSec: number;
  confirmSec: number;          // a move out of range must last this long before we act on it
  edgeBufferFrac: number;      // consider RECENTER when price is within this fraction of the half-width from an edge
  volRiseRatio: number;        // WIDEN when short-window vol > ratio * long-window vol...
  widenMinSigmas: number;      // ...or when the range half-width < this many sigma*sqrt(H)
  trendZExit: number;          // EXIT considered when |trendZ| exceeds this
  exitToken: 0 | 1;
}

export interface Guardrails {
  maxRebalancesPer24h: number;
  minNetBenefitUsd: number;
  maxPositionUsd: number;
  askAboveUsd: number;         // actions moving more than this need human approval
  maxLossVsHoldPct: number;    // EXIT when net vs holding is worse than -this %
}

export const DEFAULT_CONFIG: EngineConfig = {
  horizonSec: 24 * 3600, shortWindowSec: 3600, longWindowSec: 24 * 3600, confirmSec: 10 * 60,
  edgeBufferFrac: 0.15, volRiseRatio: 1.75, widenMinSigmas: 1, trendZExit: 3, exitToken: 0,
};
export const DEFAULT_GUARDRAILS: Guardrails = {
  maxRebalancesPer24h: 3, minNetBenefitUsd: 0.5, maxPositionUsd: 1000, askAboveUsd: 50, maxLossVsHoldPct: 15,
};

export interface Scenario { name: string; weight: number; logMove: number }

export interface Candidate {
  action: Action;
  why: string;                         // the trigger, in words
  range?: { tickLower: number; tickUpper: number; priceLower: number; priceUpper: number };
  costUsd: number;
  expectedFeesUsd: number;
  expectedValueUsd: number;            // probability-weighted value at H, fees included, costs paid
  netBenefitUsd: number;               // vs HOLD
  notionalUsd: number;                 // value the action moves (for the approval threshold)
  blockedBy: string[];                 // guardrails / policies that forbid it right now
  needsApproval: boolean;
  exitTo?: string;                     // EXIT only: the token we withdraw into
}

export interface Decision {
  action: Action;
  chosen: Candidate;
  candidates: Candidate[];
  allowed: Action[];
  features: Features;
  scenarios: Scenario[];
  positionValueUsd: number;
  forced?: string;                     // e.g. stop-loss
  summary: string;                     // deterministic plain-words explanation
  inputs: { horizonHours: number; volumeUsd24h: number; volumeSource: string; priceSource: string; costSource: string; feeTier: number };
}

const LN_TICK = Math.log(1.0001);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const money = (x: number) => `$${Math.abs(x).toFixed(2)}`;
const ago = (sec: number) => (sec < 60 ? "under a minute ago" : sec < 5400 ? `${Math.round(sec / 60)} min ago` : `${(sec / 3600).toFixed(1)} h ago`);

export function decide(inp: DecisionInput, cfg: EngineConfig = DEFAULT_CONFIG, g: Guardrails = DEFAULT_GUARDRAILS): Decision {
  const { pair, pool, position: pos, prices } = inp;
  const f = computeFeatures({ now: inp.now, tick: pool.tick, tickLower: pos.tickLower, tickUpper: pos.tickUpper, tickSpacing: pair.tickSpacing,
    history: inp.history, shortWindowSec: cfg.shortWindowSec, longWindowSec: cfg.longWindowSec });
  const H = cfg.horizonSec;

  // --- scenarios: trust the trend only when it is statistically strong (|z| > 1, full trust at |z| >= 3)
  const sigma = Math.max(f.sigmaShort, f.sigmaLong);
  const trust = clamp((Math.abs(f.trendZ) - 1) / 2, 0, 1);
  const mu = f.drift * trust * H;
  const sd = sigma * Math.sqrt(H);
  const scenarios: Scenario[] = [
    { name: "trend", weight: 0.5, logMove: mu },
    { name: "trend + 1 sigma", weight: 0.25, logMove: mu + sd },
    { name: "trend - 1 sigma", weight: 0.25, logMove: mu - sd },
  ];
  const endPrices = (m: number) => inp.stableSide === 0
    ? { usd0: prices.usd0, usd1: prices.usd1 * Math.exp(-m) }   // P = token1 per token0 rises => token1 cheaper
    : { usd0: prices.usd0 * Math.exp(m), usd1: prices.usd1 };

  const valueNow = positionValueUsd(pos.liquidity, pool.tick, pos.tickLower, pos.tickUpper, pair, prices.usd0, prices.usd1);
  const ourActive = f.inRange ? pos.liquidity : 0;
  const otherActive = Math.max(0, pool.activeLiquidity - ourActive);
  const volPerSec = inp.volumeUsd24h / 86400;

  const lpValueAtH = (L: number, lo: number, hi: number) => {
    let ev = 0, fees = 0;
    const rate = feeRateUsdPerSec(volPerSec, pair.feeTier, L, otherActive);
    for (const s of scenarios) {
      const endTick = pool.tick + s.logMove / LN_TICK;
      const p = endPrices(s.logMove);
      const fee = rate * H * inRangeFraction(s.logMove, (lo - pool.tick) * LN_TICK, (hi - pool.tick) * LN_TICK);
      ev += s.weight * (positionValueUsd(L, endTick, lo, hi, pair, p.usd0, p.usd1) + fee);
      fees += s.weight * fee;
    }
    return { ev, fees };
  };

  // cost to move our tokens into a new range: gas + pool fee on the part that must be swapped to the new ratio
  const now = amountsForLiquidity(pos.liquidity, pool.tick, pos.tickLower, pos.tickUpper, pair);
  const rebalanceCost = (lo: number, hi: number) => {
    const unit = amountsForLiquidity(1, pool.tick, lo, hi, pair);
    const u0 = unit.amount0 * prices.usd0, u1 = unit.amount1 * prices.usd1;
    const targetFrac0 = u0 + u1 > 0 ? u0 / (u0 + u1) : 0.5;
    const swapUsd = Math.abs(now.amount0 * prices.usd0 - targetFrac0 * valueNow);
    return inp.costs.rebalanceGasUsd + swapUsd * pair.feeTier;
  };
  const centered = (halfTicks: number) => {
    const s = pair.tickSpacing;
    const half = Math.max(s, Math.round(halfTicks / s) * s);
    const base = floorTick(pool.tick, s);
    return { lo: base - half, hi: base + half + s }; // the current tick's spacing bucket sits in the middle
  };
  const rangeInfo = (lo: number, hi: number) => ({ tickLower: lo, tickUpper: hi, priceLower: tickToPrice(lo, pair), priceUpper: tickToPrice(hi, pair) });
  const lpCandidate = (action: Action, why: string, lo: number, hi: number): Candidate => {
    const cost = rebalanceCost(lo, hi);
    const L = liquidityForValue(Math.max(0, valueNow - cost), pool.tick, lo, hi, pair, prices.usd0, prices.usd1);
    const v = lpValueAtH(L, lo, hi);
    return { action, why, range: rangeInfo(lo, hi), costUsd: cost, expectedFeesUsd: v.fees, expectedValueUsd: v.ev, netBenefitUsd: 0, notionalUsd: valueNow, blockedBy: [], needsApproval: false };
  };

  // --- HOLD (baseline)
  const holdV = lpValueAtH(pos.liquidity, pos.tickLower, pos.tickUpper);
  const hold: Candidate = { action: "HOLD", why: f.inRange ? "price is inside the range" : "no action", range: rangeInfo(pos.tickLower, pos.tickUpper),
    costUsd: 0, expectedFeesUsd: holdV.fees, expectedValueUsd: holdV.ev, netBenefitUsd: 0, notionalUsd: 0, blockedBy: [], needsApproval: false };
  const cands: Candidate[] = [hold];

  const halfTicks = (pos.tickUpper - pos.tickLower) / 2;
  const nearEdge = f.inRange && Math.min(f.distToLower, f.distToUpper) < cfg.edgeBufferFrac * f.halfWidth;
  if (!f.inRange || nearEdge) {
    const c = centered(halfTicks);
    cands.push(lpCandidate("RECENTER", !f.inRange ? `price is ${f.side} the range` : "price is close to the edge of the range", c.lo, c.hi));
  }
  const volRising = f.sigmaLong > 0 && f.sigmaShort > cfg.volRiseRatio * f.sigmaLong;
  const tooNarrow = sd > 0 && f.halfWidth < cfg.widenMinSigmas * sd;
  if (volRising || tooNarrow) {
    const wantHalf = Math.max(2 * halfTicks, (cfg.widenMinSigmas * 1.5 * sd) / LN_TICK);
    const c = centered(wantHalf);
    cands.push(lpCandidate("WIDEN", volRising ? `volatility is rising (last hour ${(f.sigmaShort / f.sigmaLong).toFixed(1)}x the day's)` : "the range is narrow for current volatility", c.lo, c.hi));
  }
  const stopLoss = inp.score !== undefined && inp.score.netPctOfHold <= -g.maxLossVsHoldPct;
  if (Math.abs(f.trendZ) >= cfg.trendZExit || stopLoss) {
    const tok = cfg.exitToken;
    const otherUsd = tok === 0 ? now.amount1 * prices.usd1 : now.amount0 * prices.usd0;
    const cost = inp.costs.exitGasUsd + otherUsd * pair.feeTier;
    const keep = Math.max(0, valueNow - cost);
    let ev = 0;
    for (const s of scenarios) {
      const p = endPrices(s.logMove);
      const ratio = tok === 0 ? p.usd0 / prices.usd0 : p.usd1 / prices.usd1;
      ev += s.weight * keep * ratio;
    }
    const sym = tok === 0 ? pair.symbol0 : pair.symbol1;
    // pool price (token1 per token0) rising means token1 is getting cheaper against token0
    const falling = f.drift > 0 ? pair.symbol1 : pair.symbol0, against = f.drift > 0 ? pair.symbol0 : pair.symbol1;
    cands.push({ action: "EXIT", why: stopLoss ? `loss vs holding passed your ${g.maxLossVsHoldPct}% limit` : `${falling} has been falling steadily against ${against} (trend strength z=${f.trendZ.toFixed(1)}) and fees can't keep up`,
      costUsd: cost, expectedFeesUsd: 0, expectedValueUsd: ev, netBenefitUsd: 0, notionalUsd: valueNow, blockedBy: [], needsApproval: false, exitTo: sym });
  }
  for (const c of cands) c.netBenefitUsd = c.expectedValueUsd - hold.expectedValueUsd;

  // --- policies and guardrails
  const dayAgo = inp.now - 86400;
  const moves24h = inp.recentActions.filter((a) => a.t >= dayAgo && a.action !== "HOLD").length;
  for (const c of cands) {
    if (c.action === "HOLD") continue;
    const forcedExit = c.action === "EXIT" && stopLoss;
    if (!forcedExit && !f.inRange && f.outOfRangeSec < cfg.confirmSec)
      c.blockedBy.push(`price left the range only ${ago(f.outOfRangeSec)}; we wait ${Math.round(cfg.confirmSec / 60)} min to confirm it is not a short spike`);
    if (!forcedExit && c.netBenefitUsd < g.minNetBenefitUsd)
      c.blockedBy.push(`expected gain ${c.netBenefitUsd >= 0 ? money(c.netBenefitUsd) : "-" + money(c.netBenefitUsd)} is below your ${money(g.minNetBenefitUsd)} minimum`);
    if (c.action !== "EXIT" && moves24h >= g.maxRebalancesPer24h)
      c.blockedBy.push(`already made ${moves24h} moves in 24h (limit ${g.maxRebalancesPer24h})`);
    if (valueNow > g.maxPositionUsd)
      c.blockedBy.push(`position ${money(valueNow)} is above the ${money(g.maxPositionUsd)} the agent may touch`);
    c.needsApproval = c.notionalUsd > g.askAboveUsd;
  }

  const allowed = cands.filter((c) => c.blockedBy.length === 0);
  let chosen = hold, forced: string | undefined;
  const exit = cands.find((c) => c.action === "EXIT");
  if (stopLoss && exit && exit.blockedBy.length === 0) { chosen = exit; forced = "stop-loss"; }
  else {
    const best = allowed.filter((c) => c.action !== "HOLD").sort((a, b) => b.netBenefitUsd - a.netBenefitUsd)[0];
    if (best) chosen = best;
  }

  return {
    action: chosen.action, chosen, candidates: cands, allowed: allowed.map((c) => c.action), features: f, scenarios, positionValueUsd: valueNow, forced,
    summary: explain(chosen, cands, f, valueNow, cfg, pair),
    inputs: { horizonHours: H / 3600, volumeUsd24h: inp.volumeUsd24h, volumeSource: inp.volumeSource, priceSource: prices.source, costSource: inp.costs.source, feeTier: pair.feeTier },
  };
}

/** Deterministic plain-words explanation (used as-is when no LLM is configured, and as the LLM's ground truth). */
export function explain(chosen: Candidate, cands: Candidate[], f: Features, valueNow: number, cfg: EngineConfig, pair: Pair): string {
  const hrs = cfg.horizonSec / 3600;
  const where = f.inRange
    ? `Price is inside the range (${f.pctToLower.toFixed(2)}% above the lower edge, ${f.pctToUpper.toFixed(2)}% below the upper edge), so the position is earning fees.`
    : `Price is ${f.side} the range (left it ${ago(f.outOfRangeSec)}), so the position earns zero fees right now.`;
  const lines = [where];
  if (chosen.action === "HOLD") {
    const others = cands.filter((c) => c.action !== "HOLD");
    if (others.length === 0) lines.push(`Nothing to do: no move is worth considering.`);
    for (const c of others) {
      const reason = c.blockedBy[0] ?? "it scored lower than holding";
      lines.push(`${c.action} would cost ${money(c.costUsd)} and change expected value over ${hrs}h by ${c.netBenefitUsd >= 0 ? "+" : "-"}${money(c.netBenefitUsd)}; not doing it because ${reason}.`);
    }
    lines.push(`Decision: HOLD.`);
  } else {
    const r = chosen.range ? ` to ${chosen.range.priceLower.toPrecision(5)}-${chosen.range.priceUpper.toPrecision(5)} ${pair.symbol1} per ${pair.symbol0}` : "";
    lines.push(`${chosen.action}${r} because ${chosen.why}. It costs ${money(chosen.costUsd)} (gas + swap fee) and is expected to leave you ${money(chosen.netBenefitUsd)} better off than doing nothing over the next ${hrs}h${chosen.action === "EXIT" ? "" : ` (expected fees ${money(chosen.expectedFeesUsd)})`}.`);
    if (chosen.needsApproval) lines.push(`It moves ${money(chosen.notionalUsd)}, above your approval threshold, so it waits for your approval.`);
  }
  return lines.join(" ");
}
