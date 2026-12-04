
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { ethers } from "ethers";
import { idToEvm } from "../../src/chains/hedera/ids.js";
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const pool = "0.0.9283328";
console.log("pool", await ss.poolState(pool));
console.log("pos516", await ss.position(516n));
console.log("acct", await ss.account());
const rate = await ss.mirror("/api/v1/network/exchangerate"); console.log("rate", rate.current_rate);
const swapTopic = ethers.id("Swap(address,address,int256,int256,uint160,uint128,int24)");
console.log("swapTopic", swapTopic);
const logs = await ss.mirror(`/api/v1/contracts/${pool}/results/logs?order=desc&limit=100`);
const counts: Record<string, number> = {};
for (const l of logs.logs) counts[l.topics[0]] = (counts[l.topics[0]] ?? 0) + 1;
console.log(counts, "n", logs.logs.length, "oldest", logs.logs.at(-1)?.timestamp, "newest", logs.logs[0]?.timestamp, logs.links);
// --- 24h swap volume from mirror-node Swap logs
const iface = new ethers.Interface(["event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"]);
const since = Date.now() / 1000 - 86400;
let path = `/api/v1/contracts/${pool}/results/logs?order=desc&limit=100&topic0=${swapTopic}&timestamp=gte:${since.toFixed(0)}&timestamp=lte:${(Date.now()/1000+60).toFixed(0)}`;
const swaps: any[] = [];
while (path) {
  const r: any = await ss.mirror(path);
  for (const l of r.logs) {
    if (Number(l.timestamp) < since) { path = ""; break; }
    const ev = iface.parseLog({ topics: l.topics, data: l.data })!;
    swaps.push({ t: Number(l.timestamp), tx: l.transaction_hash, a0: Number(ev.args.amount0) / 1e6, a1: Number(ev.args.amount1) / 1e8, tick: Number(ev.args.tick) });
  }
  if (path) path = r.links?.next ?? "";
}
const txFrom = async (h: string) => (await ss.mirror(`/api/v1/contracts/results/${h}`)).from;
const me = (await ss.account()).accountId; let mine = 0, vol = 0, volOthers = 0; const froms: Record<string, number> = {};
for (const s of swaps) { const from = await txFrom(s.tx); froms[from] = (froms[from] ?? 0) + 1; const usd = Math.abs(s.a0); vol += usd; if ([ss.me.toLowerCase(), idToEvm(me).toLowerCase()].includes(from?.toLowerCase())) mine++; else volOthers += usd; }
console.log(froms); console.log({ swaps24h: swaps.length, mine, usdcSideVolume: vol.toFixed(2), othersVolume: volOthers.toFixed(2), firstTick: swaps.at(-1)?.tick, lastTick: swaps[0]?.tick, me });
