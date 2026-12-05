// "Vs just holding" ledger for a chain of SaucerSwap V2 positions, built from on-chain events only.
//  - first position's IncreaseLiquidity = the money the owner put in (the "just hold" basket)
//  - DecreaseLiquidity = principal back to the wallet; Collect - Decrease = fees claimed
//  - later positions' IncreaseLiquidity = redeployed from that wallet bag; ratio swaps come from our own tx receipts
//  - uncollected fees: static collect() call (exact, includes fees accrued since the last poke)
import "../../net.js";
import { ethers } from "ethers";
import type { SaucerSwapV2 } from "./saucerswap.js";
import { computeScore, type Score } from "../../engine/score.js";
import type { Pair } from "../../engine/decide.js";

const EV = new ethers.Interface([
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
]);
type Kind = "IncreaseLiquidity" | "DecreaseLiquidity" | "Collect";

export interface Raw2 { amount0: bigint; amount1: bigint }
export interface PositionEvents { tokenSN: string; inc: Raw2; dec: Raw2; collect: Raw2; txs: string[] }
export interface SwapRecord { tokenIn: 0 | 1; amountIn: bigint; amountOut: bigint; tx?: string }

const add = (a: Raw2, b: Raw2): Raw2 => ({ amount0: a.amount0 + b.amount0, amount1: a.amount1 + b.amount1 });
const ZERO: Raw2 = { amount0: 0n, amount1: 0n };

/** All NPM events for one position in the last `windowSec` (mirror node topic queries are limited to 7 days). */
export async function positionEvents(ss: SaucerSwapV2, tokenSN: bigint, windowSec = 7 * 86_400 - 3_600): Promise<PositionEvents> {
  const now = Math.floor(Date.now() / 1000);
  const topic1 = ethers.zeroPadValue(ethers.toBeHex(tokenSN), 32);
  const out: PositionEvents = { tokenSN: tokenSN.toString(), inc: ZERO, dec: ZERO, collect: ZERO, txs: [] };
  for (const kind of ["IncreaseLiquidity", "DecreaseLiquidity", "Collect"] as Kind[]) {
    const topic0 = EV.getEvent(kind)!.topicHash;
    let path = `/api/v1/contracts/${ss.cfg.npmId}/results/logs?order=asc&limit=100&topic0=${topic0}&topic1=${topic1}&timestamp=gte:${now - windowSec}&timestamp=lte:${now + 60}`;
    while (path) {
      const r: any = await ss.mirror(path);
      for (const l of r.logs ?? []) {
        const a = EV.parseLog({ topics: l.topics, data: l.data })!.args;
        const v = { amount0: a.amount0 as bigint, amount1: a.amount1 as bigint };
        if (kind === "IncreaseLiquidity") out.inc = add(out.inc, v);
        else if (kind === "DecreaseLiquidity") out.dec = add(out.dec, v);
        else out.collect = add(out.collect, v);
        if (!out.txs.includes(l.transaction_hash)) out.txs.push(l.transaction_hash);
      }
      path = r.links?.next ?? "";
    }
  }
  return out;
}

/** Fees owed right now (exact): static collect() to the owner. */
export async function uncollectedFees(ss: SaucerSwapV2, tokenSN: bigint): Promise<Raw2> {
  const MAX = (1n << 128n) - 1n;
  const r = await ss.npm.collect.staticCall({ tokenSN, recipient: ss.me, amount0Max: MAX, amount1Max: MAX }, { from: ss.me });
  return { amount0: r[0] as bigint, amount1: r[1] as bigint };
}

export interface LedgerInput {
  pair: Pair;
  chain: PositionEvents[];            // oldest first; last = current position
  swaps: SwapRecord[];                // keeper ratio/exit swaps (from receipts)
  positionNow: { amount0: number; amount1: number };   // current principal, human units
  uncollected: Raw2;
  gasNative: number;                  // keeper gas since adoption, in the chain's gas token (HBAR or ETH)
  usd0: number; usd1: number; nativeUsd: number; priceSource: string;   // nativeUsd: USD per gas token
}

export function ledgerScore(i: LedgerInput): Score {
  const h0 = (x: bigint) => Number(x) / 10 ** i.pair.dec0;
  const h1 = (x: bigint) => Number(x) / 10 ** i.pair.dec1;
  const first = i.chain[0];
  let out0 = 0, out1 = 0, fee0 = 0, fee1 = 0;          // principal outside the position (wallet bag), fees claimed
  i.chain.forEach((p, k) => {
    if (k > 0) { out0 -= h0(p.inc.amount0); out1 -= h1(p.inc.amount1); } // redeployed from the bag
    out0 += h0(p.dec.amount0); out1 += h1(p.dec.amount1);
    fee0 += h0(p.collect.amount0 - p.dec.amount0); fee1 += h1(p.collect.amount1 - p.dec.amount1);
  });
  for (const s of i.swaps) {
    if (s.tokenIn === 0) { out0 -= h0(s.amountIn); out1 += h1(s.amountOut); }
    else { out1 -= h1(s.amountIn); out0 += h0(s.amountOut); }
  }
  return computeScore({
    symbol0: i.pair.symbol0, symbol1: i.pair.symbol1, usd0: i.usd0, usd1: i.usd1, priceSource: i.priceSource,
    deposited: { amount0: h0(first.inc.amount0), amount1: h1(first.inc.amount1) },
    positionNow: i.positionNow,
    withdrawn: { amount0: out0, amount1: out1 },
    feesClaimed: { amount0: fee0, amount1: fee1 },
    feesUncollected: { amount0: h0(i.uncollected.amount0), amount1: h1(i.uncollected.amount1) },
    costsUsd: i.gasNative * i.nativeUsd,
  });
}
