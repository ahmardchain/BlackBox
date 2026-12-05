// Owner-run executor integration test (NOT an agent decision): move the old spike position #235347 (USDC/WETH 0.3%)
// to a new range with UniswapExecutor.moveRange, the exact code path the Sepolia keeper uses. Links saved to spike/out.
import { save, log } from "./common.js";
import { UniswapV3, SEPOLIA_UNISWAP as A } from "../../src/chains/evm/uniswapv3.js";
import { UniswapExecutor } from "../../src/chains/evm/execute.js";

const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const tokenId = BigInt(process.env.TOKEN ?? 235347);
const pool = await u.poolAddress(A.usdc, A.weth, 3000);
const st = await u.poolState(pool);
const pair = { symbol0: "USDC", symbol1: "WETH", dec0: 6, dec1: 18, feeTier: st.fee / 1e6, tickSpacing: st.tickSpacing };
const before = await u.position(tokenId);
const base = Math.floor(st.tick / st.tickSpacing) * st.tickSpacing;
// shift the range 2 spacings up so the ratio swap really runs
const tickLower = base - 1 * st.tickSpacing, tickUpper = base + 5 * st.tickSpacing;
log(`pool tick ${st.tick}; #${tokenId} [${before.tickLower},${before.tickUpper}) -> [${tickLower},${tickUpper})`);
const r = await new UniswapExecutor(u).moveRange("RECENTER", tokenId, tickLower, tickUpper, { pool, pair, log: (m) => log("·", m) });
for (const s of r.steps) log("✓", s.name, s.etherscan);
const big = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
save("exec-test-sepolia.json", JSON.parse(JSON.stringify({ when: new Date().toISOString(), kind: "owner-run executor test (not an agent decision)", pool, before: { tokenId, ...before }, result: r }, big)));
