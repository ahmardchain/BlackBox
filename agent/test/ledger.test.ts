import { describe, it, expect } from "vitest";
import { ledgerScore, type PositionEvents } from "../src/chains/hedera/ledger.js";
import { PAIR } from "./fixtures.js";

const ev = (sn: string, inc: [number, number], dec: [number, number], collect: [number, number]): PositionEvents => ({
  tokenSN: sn, txs: [],
  inc: { amount0: BigInt(inc[0] * 1e6), amount1: BigInt(inc[1] * 1e8) },
  dec: { amount0: BigInt(dec[0] * 1e6), amount1: BigInt(dec[1] * 1e8) },
  collect: { amount0: BigInt(collect[0] * 1e6), amount1: BigInt(collect[1] * 1e8) },
});
const base = { pair: PAIR, usd0: 1, usd1: 0.5, hbarNetworkUsd: 0.05, priceSource: "test", uncollected: { amount0: 0n, amount1: 0n }, gasHbar: 0 };

describe("on-chain ledger score", () => {
  it("untouched position at the same price: zero vs holding", () => {
    const s = ledgerScore({ ...base, chain: [ev("1", [10, 20], [0, 0], [0, 0])], swaps: [], positionNow: { amount0: 10, amount1: 20 } });
    expect(s.netUsd).toBeCloseTo(0, 9);
  });

  it("a recenter (withdraw, swap, redeploy) keeps value; only fees and gas move the score", () => {
    // pos 1: deposit 10 USDC + 20 HBAR ($20). Withdraw all with 1 USDC fees. Swap 4 HBAR -> 2 USDC. Redeploy 12 USDC + 16 HBAR (+1 USDC left in wallet).
    const chain = [ev("1", [10, 20], [10, 20], [11, 20]), ev("2", [12, 16], [0, 0], [0, 0])];
    const s = ledgerScore({ ...base, chain, swaps: [{ tokenIn: 1, amountIn: 4n * 10n ** 8n, amountOut: 2n * 10n ** 6n }],
      positionNow: { amount0: 12, amount1: 16 }, gasHbar: 4 });
    expect(s.feesUsd).toBeCloseTo(1, 9);
    expect(s.priceEffectUsd).toBeCloseTo(0, 9);     // swap at fair price, nothing lost
    expect(s.costsUsd).toBeCloseTo(0.2, 9);         // 4 HBAR gas at the network rate
    expect(s.netUsd).toBeCloseTo(0.8, 9);
  });
});
