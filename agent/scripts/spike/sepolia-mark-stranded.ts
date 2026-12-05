// One-off (owner-run): the keeper's WIDEN eb5acb1f closed #235348 and swapped, then its mint ran out of gas, before the
// keeper knew how to record a half-finished move. Rebuild that record from the on-chain receipts so `resume` can finish it.
import { ethers } from "ethers";
import { UniswapV3 } from "../../src/chains/evm/uniswapv3.js";
import { loadState, saveState } from "../../src/keeper/hedera.js";
import type { EvmKeeperState } from "../../src/keeper/uniswap.js";

const [decisionId, closeTx, swapTx, failedMintTx] = process.argv.slice(2);
const path = new URL("../../state/sepolia.json", import.meta.url).pathname;
const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const EV = new ethers.Interface([
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
]);
const logsOf = async (h: string, name: "Collect" | "Swap") => {
  const r = (await u.provider.getTransactionReceipt(h))!;
  const topic = EV.getEvent(name)!.topicHash;
  return { r, ev: r.logs.filter((l) => l.topics[0] === topic).map((l) => EV.parseLog({ topics: [...l.topics], data: l.data })!.args) };
};
const st = loadState<EvmKeeperState>(path)!;
const stored = st.decisions[decisionId];
const cand = stored.decision.candidates.find((c) => c.action === stored.choice.action)!;
const c = await logsOf(closeTx, "Collect"), s = await logsOf(swapTx, "Swap"), f = (await u.provider.getTransactionReceipt(failedMintTx))!;
let w0 = 0n, w1 = 0n; for (const x of c.ev) { w0 += x.amount0 as bigint; w1 += x.amount1 as bigint; }
const sw = s.ev[0];                                  // pool view: positive = into the pool
const tokenIn: 0 | 1 = (sw.amount0 as bigint) > 0n ? 0 : 1;
const amountIn = tokenIn === 0 ? (sw.amount0 as bigint) : (sw.amount1 as bigint);
const amountOut = -(tokenIn === 0 ? (sw.amount1 as bigint) : (sw.amount0 as bigint));
const gas = (r: ethers.TransactionReceipt) => Number(r.gasUsed * (r.gasPrice ?? 0n)) / 1e18;
st.actions.push({ t: stored.at, action: stored.choice.action, decisionId, tx: [closeTx, swapTx, failedMintTx], gasEth: gas(c.r) + gas(s.r) + gas(f),
  swapped: { tokenIn, amountIn, amountOut, tx: swapTx } });
st.stranded = { decisionId, at: stored.at, tickLower: cand.range!.tickLower, tickUpper: cand.range!.tickUpper,
  amount0: (w0 + (tokenIn === 0 ? -amountIn : amountOut)).toString(), amount1: (w1 + (tokenIn === 1 ? -amountIn : amountOut)).toString(),
  why: `mint ${failedMintTx} ran out of gas (gas used = gas limit)` };
saveState(path, st);
console.log({ action: stored.choice.action, range: [cand.range!.tickLower, cand.range!.tickUpper], withdrawn: [w0, w1], swap: { tokenIn, amountIn, amountOut }, stranded: st.stranded });
