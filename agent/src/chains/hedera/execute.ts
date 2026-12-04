// Executes engine decisions on SaucerSwap V2 (Hedera testnet). Every step is a real transaction with a HashScan link.
// Funds only ever move between the owner's account and the pool: all recipients are the owner (owner-only funds flow).
// Only the tokens withdrawn from the position are redeployed; the rest of the wallet is untouched (gas aside).
import "../../net.js";
import { ethers } from "ethers";
import { SaucerSwapV2, PlainError, hashscanTx } from "./saucerswap.js";
import { idToEvm } from "./ids.js";
import { amountsForLiquidity, tickToPrice } from "../../engine/clmath.js";
import type { Pair } from "../../engine/decide.js";

const EVENTS = new ethers.Interface([
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);

export interface Step { name: string; tx: string; hashscan: string; gasHbar: number }
export interface ExecResult {
  action: "RECENTER" | "WIDEN" | "EXIT";
  steps: Step[];
  withdrawn: { amount0: bigint; amount1: bigint };   // principal + fees collected from the old position (raw units)
  principal: { amount0: bigint; amount1: bigint };   // of which principal (DecreaseLiquidity); the rest is fees
  deposited?: { amount0: bigint; amount1: bigint; liquidity: bigint; tokenSN: bigint; tickLower: number; tickUpper: number };
  swapped?: { tokenIn: 0 | 1; amountIn: bigint; amountOut: bigint };
  gasHbar: number;
}

export interface ExecOpts {
  poolId: string;
  pair: Pair;
  slippageBps?: number;        // min-out protection on the ratio swap (default 100 = 1%)
  minSwapFrac?: number;        // skip the ratio swap if it is smaller than this share of the position (default 0.5%)
  log?: (msg: string) => void;
}

function parse(rcpt: ethers.TransactionReceipt, name: "Collect" | "Swap" | "IncreaseLiquidity" | "DecreaseLiquidity") {
  const topic = EVENTS.getEvent(name)!.topicHash;
  return rcpt.logs.filter((l) => l.topics[0] === topic).map((l) => EVENTS.parseLog({ topics: [...l.topics], data: l.data })!.args);
}

export class HederaExecutor {
  constructor(readonly ss: SaucerSwapV2) {}

  private step(name: string, rcpt: ethers.TransactionReceipt): Step {
    // relay receipts report gasUsed and effectiveGasPrice in weibar (1e-18 HBAR)
    const gasHbar = Number(rcpt.gasUsed * (rcpt.gasPrice ?? 0n)) / 1e18;
    return { name, tx: rcpt.hash, hashscan: hashscanTx(rcpt.hash), gasHbar };
  }

  /** Remove ALL liquidity and collect principal + fees to the owner. */
  private async withdrawAll(tokenSN: bigint, steps: Step[]) {
    const pos = await this.ss.position(tokenSN);
    if (pos.liquidity === 0n) throw new PlainError(`Position #${tokenSN} has no liquidity to withdraw.`);
    const rcpt = await this.ss.decreaseAndCollect(tokenSN, pos.liquidity);
    steps.push(this.step(`withdraw position #${tokenSN} (decrease all liquidity + collect fees)`, rcpt));
    let amount0 = 0n, amount1 = 0n;
    for (const c of parse(rcpt, "Collect")) { amount0 += c.amount0 as bigint; amount1 += c.amount1 as bigint; }
    const dec = parse(rcpt, "DecreaseLiquidity")[0];
    return { pos, amount0, amount1, principal: { amount0: (dec?.amount0 as bigint) ?? 0n, amount1: (dec?.amount1 as bigint) ?? 0n } };
  }

  /** Swap `amountIn` of token `side` for the other token through this pool, with a pool-price min-out. */
  private async swap(side: 0 | 1, amountIn: bigint, o: ExecOpts, steps: Step[]) {
    const { tick, token0, token1, fee } = await this.ss.poolState(o.poolId);
    const p = tickToPrice(tick, o.pair);                       // token1 per token0, human units
    const slip = 1 - (o.slippageBps ?? 100) / 10_000 - o.pair.feeTier;
    const inHuman = Number(amountIn) / 10 ** (side === 0 ? o.pair.dec0 : o.pair.dec1);
    const outHuman = side === 0 ? inHuman * p : inHuman / p;
    const minOut = BigInt(Math.floor(outHuman * slip * 10 ** (side === 0 ? o.pair.dec1 : o.pair.dec0)));
    const whbar = idToEvm(this.ss.cfg.whbarTokenId).toLowerCase();
    const tokIn = side === 0 ? token0 : token1;
    const tokOut = side === 0 ? token1 : token0;
    const rcpt = tokIn.toLowerCase() === whbar
      ? await this.ss.swapHbarForToken(tokOut, fee, amountIn, minOut)
      : await this.ss.swapTokenForHbar(tokIn, fee, amountIn, minOut);
    const sw = parse(rcpt, "Swap")[0];
    const amountOut = sw ? -(side === 0 ? (sw.amount1 as bigint) : (sw.amount0 as bigint)) : minOut;
    steps.push(this.step(`swap ${side === 0 ? o.pair.symbol0 : o.pair.symbol1} -> ${side === 0 ? o.pair.symbol1 : o.pair.symbol0} to the new ratio`, rcpt));
    return amountOut;
  }

  /**
   * RECENTER / WIDEN: withdraw everything, swap to the token ratio the new range needs at the current price, mint the new range.
   * Only the withdrawn tokens are redeployed.
   */
  async moveRange(action: "RECENTER" | "WIDEN", tokenSN: bigint, tickLower: number, tickUpper: number, o: ExecOpts): Promise<ExecResult> {
    const log = o.log ?? (() => {});
    if (tickLower % o.pair.tickSpacing || tickUpper % o.pair.tickSpacing || tickLower >= tickUpper)
      throw new PlainError(`Range [${tickLower}, ${tickUpper}) is not aligned to tick spacing ${o.pair.tickSpacing}.`);
    const steps: Step[] = [];
    log(`withdrawing #${tokenSN}`);
    const w = await this.withdrawAll(tokenSN, steps);
    let a0 = w.amount0, a1 = w.amount1;

    // target ratio for the new range at the current price
    const { tick, token0, token1 } = await this.ss.poolState(o.poolId);
    const p = tickToPrice(tick, o.pair);
    const unit = amountsForLiquidity(1e12, tick, tickLower, tickUpper, o.pair);
    const h0 = Number(a0) / 10 ** o.pair.dec0, h1 = Number(a1) / 10 ** o.pair.dec1;
    const value0 = h0 + h1 / p;                                 // whole position in token0 units
    const unitVal0 = unit.amount0 + unit.amount1 / p;
    const target0 = unitVal0 > 0 ? value0 * (unit.amount0 / unitVal0) : value0 / 2;
    const excess0 = h0 - target0;                               // > 0: sell token0; < 0: sell token1
    let swapped: ExecResult["swapped"];
    if (Math.abs(excess0) / Math.max(value0, 1e-12) > (o.minSwapFrac ?? 0.005)) {
      if (excess0 > 0) {
        const amountIn = BigInt(Math.floor(excess0 * 10 ** o.pair.dec0));
        log(`swapping ${excess0.toFixed(6)} ${o.pair.symbol0} -> ${o.pair.symbol1}`);
        const out = await this.swap(0, amountIn, o, steps);
        a0 -= amountIn; a1 += out; swapped = { tokenIn: 0, amountIn, amountOut: out };
      } else {
        const amountIn = BigInt(Math.floor(-excess0 * p * 10 ** o.pair.dec1));
        log(`swapping ${(-excess0 * p).toFixed(6)} ${o.pair.symbol1} -> ${o.pair.symbol0}`);
        const out = await this.swap(1, amountIn, o, steps);
        a1 -= amountIn; a0 += out; swapped = { tokenIn: 1, amountIn, amountOut: out };
      }
    }

    log(`minting [${tickLower}, ${tickUpper})`);
    const m = await this.ss.mintWithHbar({ token0, token1, fee: Math.round(o.pair.feeTier * 1e6), tickLower, tickUpper, amount0: a0, amount1: a1 });
    if (m.tokenSN === undefined) throw new PlainError(`Mint succeeded (tx ${m.rcpt.hash}) but the new position id was not found in its logs.`);
    steps.push(this.step(`mint new position #${m.tokenSN} in [${tickLower}, ${tickUpper})`, m.rcpt));
    const inc = parse(m.rcpt, "IncreaseLiquidity")[0];
    return {
      action, steps, swapped,
      withdrawn: { amount0: w.amount0, amount1: w.amount1 }, principal: w.principal,
      deposited: { amount0: inc.amount0 as bigint, amount1: inc.amount1 as bigint, liquidity: inc.liquidity as bigint, tokenSN: m.tokenSN, tickLower, tickUpper },
      gasHbar: steps.reduce((s, x) => s + x.gasHbar, 0),
    };
  }

  /** EXIT: withdraw everything and swap it all into `toSide`. */
  async exit(tokenSN: bigint, toSide: 0 | 1, o: ExecOpts): Promise<ExecResult> {
    const steps: Step[] = [];
    const w = await this.withdrawAll(tokenSN, steps);
    const from: 0 | 1 = toSide === 0 ? 1 : 0;
    const amountIn = from === 0 ? w.amount0 : w.amount1;
    let swapped: ExecResult["swapped"];
    if (amountIn > 0n) {
      const out = await this.swap(from, amountIn, o, steps);
      swapped = { tokenIn: from, amountIn, amountOut: out };
    }
    return { action: "EXIT", steps, swapped, withdrawn: { amount0: w.amount0, amount1: w.amount1 }, principal: w.principal, gasHbar: steps.reduce((s, x) => s + x.gasHbar, 0) };
  }
}
