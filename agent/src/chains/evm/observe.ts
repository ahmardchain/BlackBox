// Read-only view of a Uniswap v3 position on Ethereum Sepolia for the decision engine. Every number carries its source.
//  - price history: the pool's Swap events over the last 24h (eth_getLogs) with their block times, plus the live slot0 tick
//  - volume: other traders' Swap notional over 24h (swaps paid to the owner are excluded: we must not pay ourselves in the forecast)
//  - USD: USDC = $1 and WETH at the POOL price. Sepolia's pool price is not the real ETH price; we use it because it is
//    what these tokens actually swap for here, and value gas in the same unit so every figure is consistent.
//  - gas: gas units measured on our own Sepolia txs x live eth_gasPrice x WETH pool price
import "../../net.js";
import { ethers } from "ethers";
import type { UniswapV3 } from "./uniswapv3.js";
import { amountsForLiquidity, tickToPrice } from "../../engine/clmath.js";
import type { DecisionInput, Pair, Action } from "../../engine/decide.js";
import type { PricePoint } from "../../engine/features.js";

/** Gas units measured on our own Sepolia txs (spike/out/s4-uniswap-sepolia.json): decrease+collect 273,882; swap 263,737; first mint 1,810,013. */
export const EVM_GAS_UNITS = { close: 300_000, swap: 265_000, mint: 1_810_000 } as const;
export const BLOCKS_PER_DAY = 7_200;                       // 12 s slots

const SWAP = new ethers.Interface(["event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"]);
const SWAP_TOPIC = SWAP.getEvent("Swap")!.topicHash;

export interface EvmSnapshot {
  now: number; block: number;
  pool: string; tokenId: bigint; pair: Pair;
  tick: number; sqrtPriceX96: bigint; poolLiquidity: bigint;
  position: { tickLower: number; tickUpper: number; liquidity: bigint; tokensOwed0: bigint; tokensOwed1: bigint };
  amounts: { amount0: number; amount1: number };
  usd: { usd0: number; usd1: number; source: string };
  gas: { weiPerGas: number; rebalanceUsd: number; exitUsd: number; source: string };
  history: PricePoint[];
  volume: { othersUsd24h: number; ownUsd24h: number; swaps24h: number; source: string };
}

export class UniswapObserver {
  constructor(readonly u: UniswapV3, readonly symbols: [string, string] = ["USDC", "WETH"], readonly decimals: [number, number] = [6, 18]) {}

  /** Pool Swap events in [fromBlock, toBlock], oldest first, each with its block time. */
  async swaps(pool: string, fromBlock: number, toBlock: number) {
    const logs = await this.u.provider.getLogs({ address: pool, topics: [SWAP_TOPIC], fromBlock, toBlock });
    const blocks = [...new Set(logs.map((l) => l.blockNumber))];
    const times = new Map<number, number>();
    for (let i = 0; i < blocks.length; i += 50) {      // JsonRpcProvider batches these concurrent calls
      const got = await Promise.all(blocks.slice(i, i + 50).map((b) => this.u.provider.getBlock(b)));
      got.forEach((b, k) => times.set(blocks[i + k], b!.timestamp));
    }
    return logs.map((l) => {
      const a = SWAP.parseLog({ topics: [...l.topics], data: l.data })!.args;
      return { t: times.get(l.blockNumber)!, tick: Number(a.tick), amount0: a.amount0 as bigint, recipient: String(a.recipient).toLowerCase(), tx: l.transactionHash };
    });
  }

  async snapshot(pool: string, tokenId: bigint): Promise<EvmSnapshot> {
    const [st, pos, gasPrice, head] = await Promise.all([
      this.u.poolState(pool), this.u.position(tokenId), this.u.provider.send("eth_gasPrice", []), this.u.provider.getBlock("latest"),
    ]);
    const now = head!.timestamp, block = head!.number;
    const [dec0, dec1] = this.decimals, [symbol0, symbol1] = this.symbols;
    const pair: Pair = { symbol0, symbol1, dec0, dec1, feeTier: st.fee / 1e6, tickSpacing: st.tickSpacing };
    const usd0 = 1, usd1 = 1 / tickToPrice(st.tick, pair);       // token1 per token0 -> USD per WETH

    const weiPerGas = Number(BigInt(gasPrice));
    const gasUsd = (units: number) => units * weiPerGas / 1e18 * usd1;
    const rebalanceUsd = gasUsd(EVM_GAS_UNITS.close + EVM_GAS_UNITS.swap + EVM_GAS_UNITS.mint);
    const exitUsd = gasUsd(EVM_GAS_UNITS.close + EVM_GAS_UNITS.swap);

    const me = this.u.me.toLowerCase();
    const swaps = await this.swaps(pool, block - BLOCKS_PER_DAY, block - 3);   // stay behind the head: load-balanced RPC nodes lag
    let othersUsd24h = 0, ownUsd24h = 0;
    for (const s of swaps) {
      const usd = Math.abs(Number(s.amount0)) / 10 ** dec0 * usd0;
      if (s.recipient === me) ownUsd24h += usd; else othersUsd24h += usd;
    }
    const history: PricePoint[] = swaps.map((s) => ({ t: s.t, tick: s.tick }));
    history.push({ t: now, tick: st.tick });

    const { amount0, amount1 } = amountsForLiquidity(Number(pos.liquidity), st.tick, pos.tickLower, pos.tickUpper, pair);
    return {
      now, block, pool, tokenId, pair, tick: st.tick, sqrtPriceX96: st.sqrtPriceX96, poolLiquidity: st.liquidity,
      position: { tickLower: pos.tickLower, tickUpper: pos.tickUpper, liquidity: pos.liquidity, tokensOwed0: pos.tokensOwed0, tokensOwed1: pos.tokensOwed1 },
      amounts: { amount0, amount1 },
      usd: { usd0, usd1, source: `${symbol0}=$1; ${symbol1} at Sepolia pool price $${usd1.toFixed(2)} (tick ${st.tick}; a testnet price, not the real ETH price)` },
      gas: { weiPerGas, rebalanceUsd, exitUsd, source: `measured gas units x live eth_gasPrice ${(weiPerGas / 1e9).toFixed(6)} gwei x ${symbol1} pool price` },
      history,
      volume: { othersUsd24h, ownUsd24h, swaps24h: swaps.length, source: `pool Swap events, last ${BLOCKS_PER_DAY} blocks (eth_getLogs); ${symbol0}-side notional, our own swaps excluded ($${ownUsd24h.toFixed(2)})` },
    };
  }
}

export function evmDecisionInput(s: EvmSnapshot, recentActions: { t: number; action: Action }[], score?: DecisionInput["score"]): DecisionInput {
  return {
    now: s.now, chain: "sepolia", pair: s.pair,
    pool: { tick: s.tick, activeLiquidity: Number(s.poolLiquidity) },
    position: { tickLower: s.position.tickLower, tickUpper: s.position.tickUpper, liquidity: Number(s.position.liquidity) },
    prices: { usd0: s.usd.usd0, usd1: s.usd.usd1, source: s.usd.source },
    stableSide: 0, history: s.history,
    volumeUsd24h: s.volume.othersUsd24h, volumeSource: s.volume.source,
    costs: { rebalanceGasUsd: s.gas.rebalanceUsd, exitGasUsd: s.gas.exitUsd, source: s.gas.source },
    score, recentActions,
  };
}
