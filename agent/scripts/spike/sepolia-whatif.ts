// Planning probe (no transactions): take the LIVE Sepolia pool snapshot, swap in a hypothetical position, and print
// what the engine would decide. Used to size the demo position honestly; nothing here is claimed as an action.
import { UniswapV3, SEPOLIA_UNISWAP as A } from "../../src/chains/evm/uniswapv3.js";
import { UniswapObserver, evmDecisionInput } from "../../src/chains/evm/observe.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../../src/engine/decide.js";
import { liquidityForValue } from "../../src/engine/clmath.js";

const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const pool = await u.poolAddress(A.usdc, A.weth, Number(process.env.FEE ?? 3000));
const snap = await new UniswapObserver(u).snapshot(pool, BigInt(process.env.TOKEN ?? 235347));
const ticks = snap.history.map((h) => h.tick);
console.log(`pool ${pool} tick ${snap.tick}; 24h ticks ${Math.min(...ticks)}..${Math.max(...ticks)}; volume $${snap.volume.othersUsd24h.toFixed(0)} (${snap.volume.swaps24h} swaps); gas/rebalance $${snap.gas.rebalanceUsd.toFixed(3)}`);
const sp = snap.pair.tickSpacing;
const base = Math.floor(snap.tick / sp) * sp;
const minNet = Number(process.env.MIN_NET ?? DEFAULT_GUARDRAILS.minNetBenefitUsd);
for (const usd of [20, 100, 300]) for (const [name, lo, hi] of [["above price", base + 2 * sp, base + 7 * sp], ["around price", base - 2 * sp, base + 3 * sp]] as const) {
  const liq = liquidityForValue(usd, snap.tick, lo, hi, snap.pair, snap.usd.usd0, snap.usd.usd1);
  const input = evmDecisionInput({ ...snap, position: { ...snap.position, tickLower: lo, tickUpper: hi, liquidity: BigInt(Math.floor(liq)) } }, []);
  const d = decide(input, DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, minNetBenefitUsd: minNet });
  console.log(`$${usd} ${name} [${lo},${hi}] -> ${d.action}; ` + d.candidates.map((c) => `${c.action} net ${c.netBenefitUsd.toFixed(3)} fees ${c.expectedFeesUsd.toFixed(3)} cost ${c.costUsd.toFixed(3)}${c.blockedBy.length ? ` [${c.blockedBy.join("; ")}]` : ""}`).join(" | "));
}
