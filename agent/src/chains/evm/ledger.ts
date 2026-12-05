// "Vs just holding" ledger inputs for a chain of Uniswap v3 positions on Sepolia, from NPM events only (eth_getLogs).
// The arithmetic is shared with Hedera (ledgerScore); only how the events are fetched differs.
import "../../net.js";
import { ethers } from "ethers";
import type { UniswapV3 } from "./uniswapv3.js";
import type { PositionEvents, Raw2 } from "../hedera/ledger.js";

const EV = new ethers.Interface([
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
]);
const add = (a: Raw2, b: Raw2): Raw2 => ({ amount0: a.amount0 + b.amount0, amount1: a.amount1 + b.amount1 });

/** All NPM events for one position since `fromBlock`, fetched in chunks the public RPC accepts. */
export async function evmPositionEvents(u: UniswapV3, tokenId: bigint, fromBlock: number, chunk = 10_000): Promise<PositionEvents> {
  const head = (await u.provider.getBlockNumber()) - 3;      // public RPC nodes behind a load balancer can lag the head by a block or two
  const topic1 = ethers.zeroPadValue(ethers.toBeHex(tokenId), 32);
  const topics0 = ["IncreaseLiquidity", "DecreaseLiquidity", "Collect"].map((k) => EV.getEvent(k)!.topicHash);
  const zero: Raw2 = { amount0: 0n, amount1: 0n };
  const out: PositionEvents = { tokenSN: tokenId.toString(), inc: zero, dec: zero, collect: zero, txs: [] };
  for (let from = fromBlock; from <= head; from += chunk) {
    const logs = await u.provider.getLogs({ address: u.addrs.npm, topics: [topics0, topic1], fromBlock: from, toBlock: Math.min(head, from + chunk - 1) });
    for (const l of logs) {
      const e = EV.parseLog({ topics: [...l.topics], data: l.data })!;
      const v = { amount0: e.args.amount0 as bigint, amount1: e.args.amount1 as bigint };
      if (e.name === "IncreaseLiquidity") out.inc = add(out.inc, v);
      else if (e.name === "DecreaseLiquidity") out.dec = add(out.dec, v);
      else out.collect = add(out.collect, v);
      if (!out.txs.includes(l.transactionHash)) out.txs.push(l.transactionHash);
    }
  }
  return out;
}
