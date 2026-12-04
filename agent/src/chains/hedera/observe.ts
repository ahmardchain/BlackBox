// Read-only view of a SaucerSwap V2 position for the decision engine. Every number carries its source.
//  - price history: Swap events of the pool (mirror node logs), plus the live slot0 tick
//  - volume: other traders' Swap notional over 24h (our own swaps are excluded: we must not pay ourselves in the forecast)
//  - position value: valued at the POOL price (what the tokens can actually be swapped for), USDC = $1
//  - gas: measured gas units of our own spike txs x live relay gas price x network exchange rate (what Hedera bills)
import "../../net.js";
import { ethers } from "ethers";
import type { SaucerSwapV2 } from "./saucerswap.js";
import { idToEvm } from "./ids.js";
import { amountsForLiquidity, tickToPrice } from "../../engine/clmath.js";
import type { DecisionInput, Pair, Action } from "../../engine/decide.js";
import type { PricePoint } from "../../engine/features.js";

/** Gas units measured on our own testnet txs (docs/spike-report.md): mint 795,058; decrease+collect 1,009,039; swap 196,860. */
export const GAS_UNITS = { decreaseCollect: 1_010_000, swap: 200_000, mint: 800_000 } as const;

const SWAP_EVENT = "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)";
const swapIface = new ethers.Interface([SWAP_EVENT]);
const SWAP_TOPIC = swapIface.getEvent("Swap")!.topicHash;

export interface SwapObs { t: number; tick: number; amount0: number; amount1: number; from: string; tx: string }

export interface HederaSnapshot {
  now: number;
  poolId: string;
  tokenSN: bigint;
  pair: Pair;
  tick: number;
  sqrtPriceX96: bigint;
  poolLiquidity: bigint;
  position: { tickLower: number; tickUpper: number; liquidity: bigint; tokensOwed0: bigint; tokensOwed1: bigint };
  amounts: { amount0: number; amount1: number };       // principal now, human units
  usd: { usd0: number; usd1: number; hbarNetworkUsd: number; source: string };
  gas: { tinybarPerGas: number; rebalanceUsd: number; exitUsd: number; mintFeeUsd: number; source: string };
  history: PricePoint[];
  volume: { othersUsd24h: number; ownUsd24h: number; swaps24h: number; source: string };
}

export class HederaObserver {
  constructor(readonly ss: SaucerSwapV2, readonly owner: { accountId: string; evm: string }) {}

  /** Our own addresses as the mirror node reports a tx sender: the ECDSA alias and the long-zero form of 0.0.x. */
  private ownAddrs(): string[] {
    return [this.owner.evm.toLowerCase(), idToEvm(this.owner.accountId).toLowerCase()];
  }

  /** Pool Swap events in [from, to] (unix s), oldest first. Mirror node allows topic filters over <= 7 days. */
  async swaps(poolId: string, from: number, to: number): Promise<SwapObs[]> {
    const out: SwapObs[] = [];
    let path = `/api/v1/contracts/${poolId}/results/logs?order=desc&limit=100&topic0=${SWAP_TOPIC}&timestamp=gte:${Math.floor(from)}&timestamp=lte:${Math.ceil(to)}`;
    const senders = new Map<string, string>();
    while (path) {
      const r: any = await this.ss.mirror(path);
      for (const l of r.logs ?? []) {
        const ev = swapIface.parseLog({ topics: l.topics, data: l.data })!;
        let sender = senders.get(l.transaction_hash);
        if (sender === undefined) {
          const res: any = await this.ss.mirror(`/api/v1/contracts/results/${l.transaction_hash}`).catch(() => ({}));
          sender = String(res.from ?? "").toLowerCase();
          senders.set(l.transaction_hash, sender);
        }
        out.push({ t: Number(l.timestamp), tick: Number(ev.args.tick), amount0: Number(ev.args.amount0), amount1: Number(ev.args.amount1), from: sender, tx: l.transaction_hash });
      }
      path = r.links?.next ?? "";
    }
    return out.reverse();
  }

  async snapshot(poolId: string, tokenSN: bigint, opts: { historySec?: number; symbols?: [string, string]; decimals?: [number, number] } = {}): Promise<HederaSnapshot> {
    const now = Date.now() / 1000;
    const historySec = opts.historySec ?? 86_400;
    const [pool, pos, rate, gasPriceHex, mintFeeTinycent] = await Promise.all([
      this.ss.poolState(poolId),
      this.ss.position(tokenSN),
      this.ss.mirror(`/api/v1/network/exchangerate`),
      this.ss.provider.send("eth_gasPrice", []),
      this.ss.factory.mintFee().then((x: bigint) => Number(x)),
    ]);
    const [dec0, dec1] = opts.decimals ?? [6, 8];
    const [symbol0, symbol1] = opts.symbols ?? ["USDC", "HBAR"];
    const pair: Pair = { symbol0, symbol1, dec0, dec1, feeTier: pool.fee / 1e6, tickSpacing: pool.tickSpacing };

    // USD: token0 (USDC) = $1; HBAR at the pool's own price. Network rate kept for gas only.
    const hbarPerUsdc = tickToPrice(pool.tick, pair);
    const usd0 = 1, usd1 = 1 / hbarPerUsdc;
    const { cent_equivalent, hbar_equivalent } = rate.current_rate;
    const hbarNetworkUsd = cent_equivalent / hbar_equivalent / 100;

    const weibarPerGas = Number(BigInt(gasPriceHex));
    const tinybarPerGas = weibarPerGas / 1e10;
    const gasUsd = (units: number) => (units * tinybarPerGas / 1e8) * hbarNetworkUsd;
    const mintFeeUsd = mintFeeTinycent / 1e8 / 100;
    const rebalanceUsd = gasUsd(GAS_UNITS.decreaseCollect + GAS_UNITS.swap + GAS_UNITS.mint) + mintFeeUsd;
    const exitUsd = gasUsd(GAS_UNITS.decreaseCollect + GAS_UNITS.swap);

    const swaps = await this.swaps(poolId, now - Math.max(historySec, 86_400), now);
    const mine = this.ownAddrs();
    let othersUsd24h = 0, ownUsd24h = 0, swaps24h = 0;
    for (const s of swaps) {
      if (s.t < now - 86_400) continue;
      swaps24h++;
      const usd = Math.abs(s.amount0) / 10 ** dec0 * usd0;
      if (mine.includes(s.from)) ownUsd24h += usd; else othersUsd24h += usd;
    }
    // price path: tick before the window (from the first swap's pre-state is unknown, so start at the first swap), then each swap, then live tick
    const history: PricePoint[] = swaps.filter((s) => s.t >= now - historySec).map((s) => ({ t: s.t, tick: s.tick }));
    history.push({ t: now, tick: pool.tick });

    const { amount0, amount1 } = amountsForLiquidity(Number(pos.liquidity), pool.tick, pos.tickLower, pos.tickUpper, pair);
    return {
      now, poolId, tokenSN, pair, tick: pool.tick, sqrtPriceX96: pool.sqrtPriceX96, poolLiquidity: pool.liquidity,
      position: { tickLower: pos.tickLower, tickUpper: pos.tickUpper, liquidity: pos.liquidity, tokensOwed0: pos.tokensOwed0, tokensOwed1: pos.tokensOwed1 },
      amounts: { amount0, amount1 },
      usd: { usd0, usd1, hbarNetworkUsd, source: `${symbol0}=$1; ${symbol1} at pool price (tick ${pool.tick}); network rate ${symbol1}=$${hbarNetworkUsd.toFixed(4)} used for gas only` },
      gas: { tinybarPerGas, rebalanceUsd, exitUsd, mintFeeUsd,
        source: `measured gas units x live relay gas price ${tinybarPerGas.toFixed(0)} tinybar/gas x network rate; mint fee from factory.mintFee()` },
      history,
      volume: { othersUsd24h, ownUsd24h, swaps24h, source: `pool Swap events, last 24h, mirror node; ${symbol0}-side notional, our own swaps excluded ($${ownUsd24h.toFixed(2)})` },
    };
  }
}

/** Shape a snapshot into the engine's input. */
export function toDecisionInput(s: HederaSnapshot, recentActions: { t: number; action: Action }[], score?: DecisionInput["score"]): DecisionInput {
  return {
    now: s.now, chain: "hedera-testnet", pair: s.pair,
    pool: { tick: s.tick, activeLiquidity: Number(s.poolLiquidity) },
    position: { tickLower: s.position.tickLower, tickUpper: s.position.tickUpper, liquidity: Number(s.position.liquidity) },
    prices: { usd0: s.usd.usd0, usd1: s.usd.usd1, source: s.usd.source },
    stableSide: 0,
    history: s.history,
    volumeUsd24h: s.volume.othersUsd24h, volumeSource: s.volume.source,
    costs: { rebalanceGasUsd: s.gas.rebalanceUsd, exitGasUsd: s.gas.exitUsd, source: s.gas.source },
    score, recentActions,
  };
}
