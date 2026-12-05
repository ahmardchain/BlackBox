// Executes engine decisions on Uniswap v3 (Ethereum Sepolia). Every step is a real transaction with an Etherscan link.
// Owner-only funds flow: every collect and swap pays the owner's own address; only the tokens withdrawn from the
// position are redeployed, the rest of the wallet is untouched (gas aside). The old position NFT is burned when closed.
import "../../net.js";
import { ethers } from "ethers";
import { UniswapV3, etherscanTx } from "./uniswapv3.js";
import { amountsForLiquidity, tickToPrice } from "../../engine/clmath.js";
import type { Pair } from "../../engine/decide.js";

const EVENTS = new ethers.Interface([
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);
type Ev = "Collect" | "Swap" | "IncreaseLiquidity" | "DecreaseLiquidity";

export interface EvmStep { name: string; tx: string; etherscan: string; gasEth: number }
export interface EvmExecResult {
  action: "RECENTER" | "WIDEN" | "EXIT";
  steps: EvmStep[];
  withdrawn: { amount0: bigint; amount1: bigint };   // principal + fees collected
  principal: { amount0: bigint; amount1: bigint };   // of which principal
  deposited?: { amount0: bigint; amount1: bigint; liquidity: bigint; tokenId: bigint; tickLower: number; tickUpper: number };
  swapped?: { tokenIn: 0 | 1; amountIn: bigint; amountOut: bigint };
  gasEth: number;
}
export interface EvmExecOpts { pool: string; pair: Pair; slippageBps?: number; minSwapFrac?: number; log?: (m: string) => void }

function parse(rcpt: ethers.TransactionReceipt, name: Ev) {
  const topic = EVENTS.getEvent(name)!.topicHash;
  return rcpt.logs.filter((l) => l.topics[0] === topic).map((l) => EVENTS.parseLog({ topics: [...l.topics], data: l.data })!.args);
}

export class PlainError extends Error {}
/** The move stopped half-way (old position closed, new one not minted). Carries what did happen so it can be recorded. */
export class PartialError extends PlainError {
  constructor(msg: string, readonly steps: EvmStep[], readonly withdrawn: { amount0: bigint; amount1: bigint; principal: { amount0: bigint; amount1: bigint } }, readonly swapped?: EvmExecResult["swapped"]) { super(msg); }
}

export class UniswapExecutor {
  constructor(readonly u: UniswapV3) {}

  private step(name: string, rcpt: ethers.TransactionReceipt): EvmStep {
    return { name, tx: rcpt.hash, etherscan: etherscanTx(rcpt.hash), gasEth: Number(rcpt.gasUsed * (rcpt.gasPrice ?? 0n)) / 1e18 };
  }

  /** Remove all liquidity, collect principal + fees to the owner and burn the NFT, in one tx. */
  private async closeAll(tokenId: bigint, steps: EvmStep[]) {
    const pos = await this.u.position(tokenId);
    if (pos.liquidity === 0n && pos.tokensOwed0 === 0n && pos.tokensOwed1 === 0n) throw new PlainError(`Position #${tokenId} is empty.`);
    const rcpt = await this.u.closePosition(tokenId, pos.liquidity);
    steps.push(this.step(`close position #${tokenId} (remove all liquidity, collect fees, burn the NFT)`, rcpt));
    let amount0 = 0n, amount1 = 0n;
    for (const c of parse(rcpt, "Collect")) { amount0 += c.amount0 as bigint; amount1 += c.amount1 as bigint; }
    const dec = parse(rcpt, "DecreaseLiquidity")[0];
    return { amount0, amount1, principal: { amount0: (dec?.amount0 as bigint) ?? 0n, amount1: (dec?.amount1 as bigint) ?? 0n } };
  }

  /** Swap `amountIn` of token `side` through this pool, with a min-out at the pool price minus fee and slippage. */
  private async swap(side: 0 | 1, amountIn: bigint, o: EvmExecOpts, steps: EvmStep[]) {
    const { tick, token0, token1, fee } = await this.u.poolState(o.pool);
    const p = tickToPrice(tick, o.pair);
    const slip = 1 - (o.slippageBps ?? 100) / 10_000 - o.pair.feeTier;
    const inHuman = Number(amountIn) / 10 ** (side === 0 ? o.pair.dec0 : o.pair.dec1);
    const outHuman = side === 0 ? inHuman * p : inHuman / p;
    const minOut = BigInt(Math.floor(outHuman * slip * 10 ** (side === 0 ? o.pair.dec1 : o.pair.dec0)));
    const rcpt = await this.u.swapExactIn(side === 0 ? token0 : token1, side === 0 ? token1 : token0, fee, amountIn, minOut);
    const sw = parse(rcpt, "Swap")[0];
    const amountOut = sw ? -(side === 0 ? (sw.amount1 as bigint) : (sw.amount0 as bigint)) : minOut;
    steps.push(this.step(`swap ${side === 0 ? o.pair.symbol0 : o.pair.symbol1} -> ${side === 0 ? o.pair.symbol1 : o.pair.symbol0} to the new ratio`, rcpt));
    return amountOut;
  }

  /** RECENTER / WIDEN: close the old position, swap to the ratio the new range needs at the current price, mint the new range. */
  async moveRange(action: "RECENTER" | "WIDEN", tokenId: bigint, tickLower: number, tickUpper: number, o: EvmExecOpts): Promise<EvmExecResult> {
    const log = o.log ?? (() => {});
    if (tickLower % o.pair.tickSpacing || tickUpper % o.pair.tickSpacing || tickLower >= tickUpper)
      throw new PlainError(`Range [${tickLower}, ${tickUpper}) is not aligned to tick spacing ${o.pair.tickSpacing}.`);
    const steps: EvmStep[] = [];
    log(`closing #${tokenId}`);
    const w = await this.closeAll(tokenId, steps);
    let a0 = w.amount0, a1 = w.amount1;

    const { tick, token0, token1, fee } = await this.u.poolState(o.pool);
    const p = tickToPrice(tick, o.pair);
    const unit = amountsForLiquidity(1e12, tick, tickLower, tickUpper, o.pair);
    const h0 = Number(a0) / 10 ** o.pair.dec0, h1 = Number(a1) / 10 ** o.pair.dec1;
    const value0 = h0 + h1 / p;
    const unitVal0 = unit.amount0 + unit.amount1 / p;
    const target0 = unitVal0 > 0 ? value0 * (unit.amount0 / unitVal0) : value0 / 2;
    const excess0 = h0 - target0;
    let swapped: EvmExecResult["swapped"];
    if (Math.abs(excess0) / Math.max(value0, 1e-12) > (o.minSwapFrac ?? 0.005)) {
      if (excess0 > 0) {
        const amountIn = BigInt(Math.floor(excess0 * 10 ** o.pair.dec0));
        log(`swapping ${excess0.toFixed(6)} ${o.pair.symbol0} -> ${o.pair.symbol1}`);
        const out = await this.swap(0, amountIn, o, steps);
        a0 -= amountIn; a1 += out; swapped = { tokenIn: 0, amountIn, amountOut: out };
      } else {
        const amountIn = BigInt(Math.floor(-excess0 * p * 10 ** o.pair.dec1));
        log(`swapping ${(-excess0 * p).toFixed(8)} ${o.pair.symbol1} -> ${o.pair.symbol0}`);
        const out = await this.swap(1, amountIn, o, steps);
        a1 -= amountIn; a0 += out; swapped = { tokenIn: 1, amountIn, amountOut: out };
      }
    }

    log(`minting [${tickLower}, ${tickUpper})`);
    // The old position is already closed: never stop here on one failed mint. Retry once (fresh estimate + headroom).
    let m: Awaited<ReturnType<UniswapV3["mint"]>>;
    try { m = await this.u.mint({ token0, token1, fee, tickLower, tickUpper, amount0: a0, amount1: a1 }); }
    catch (e) {
      log(`mint failed (${String((e as Error).message).slice(0, 80)}); retrying once`);
      try { m = await this.u.mint({ token0, token1, fee, tickLower, tickUpper, amount0: a0, amount1: a1 }); }
      catch (e2) { throw new PartialError(`closed #${tokenId}${swapped ? " and swapped" : ""}, but minting the new range failed twice: ${String((e2 as Error).message).slice(0, 120)}. The tokens are in the owner's wallet.`, steps, w, swapped); }
    }
    if (m.tokenId === undefined) throw new PlainError(`Mint succeeded (tx ${m.rcpt.hash}) but the new position id was not found in its logs.`);
    steps.push(this.step(`mint new position #${m.tokenId} in [${tickLower}, ${tickUpper})`, m.rcpt));
    const inc = parse(m.rcpt, "IncreaseLiquidity")[0];
    return {
      action, steps, swapped, withdrawn: { amount0: w.amount0, amount1: w.amount1 }, principal: w.principal,
      deposited: { amount0: inc.amount0 as bigint, amount1: inc.amount1 as bigint, liquidity: inc.liquidity as bigint, tokenId: m.tokenId, tickLower, tickUpper },
      gasEth: steps.reduce((s, x) => s + x.gasEth, 0),
    };
  }

  /** EXIT: close the position and swap everything into `toSide`. */
  async exit(tokenId: bigint, toSide: 0 | 1, o: EvmExecOpts): Promise<EvmExecResult> {
    const steps: EvmStep[] = [];
    const w = await this.closeAll(tokenId, steps);
    const from: 0 | 1 = toSide === 0 ? 1 : 0;
    const amountIn = from === 0 ? w.amount0 : w.amount1;
    let swapped: EvmExecResult["swapped"];
    if (amountIn > 0n) swapped = { tokenIn: from, amountIn, amountOut: await this.swap(from, amountIn, o, steps) };
    return { action: "EXIT", steps, swapped, withdrawn: { amount0: w.amount0, amount1: w.amount1 }, principal: w.principal, gasEth: steps.reduce((s, x) => s + x.gasEth, 0) };
  }
}
