// MANUAL EXECUTOR INTEGRATION TEST (not an agent decision): re-centre a position around the current tick using the same
// HederaExecutor the keeper uses, to prove withdraw -> ratio swap -> mint works on testnet. Results: spike/out/exec-test.json.
// Not written to the keeper's HCS decision topic.
import { writeFileSync } from "node:fs";
import { SaucerSwapV2, configFromEnv } from "../../src/chains/hedera/saucerswap.js";
import { HederaExecutor } from "../../src/chains/hedera/execute.js";
import { floorTick } from "../../src/engine/clmath.js";
import type { Pair } from "../../src/engine/decide.js";

const poolId = process.env.RK_POOL ?? "0.0.9283328";
const tokenSN = BigInt(process.argv[2] ?? "516");
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const pool = await ss.poolState(poolId);
const pair: Pair = { symbol0: "USDC", symbol1: "HBAR", dec0: 6, dec1: 8, feeTier: pool.fee / 1e6, tickSpacing: pool.tickSpacing };
const base = floorTick(pool.tick, pool.tickSpacing);
const lo = base - 2 * pool.tickSpacing, hi = base + 3 * pool.tickSpacing;   // same width as the 300-tick original, centred
const before = await ss.position(tokenSN);
console.log(`pool tick ${pool.tick}; #${tokenSN} [${before.tickLower}, ${before.tickUpper}) L=${before.liquidity} -> new [${lo}, ${hi})`);
const r = await new HederaExecutor(ss).moveRange("RECENTER", tokenSN, lo, hi, { poolId, pair, log: (m) => console.log("  · " + m) });
for (const s of r.steps) console.log(`  ${s.name}: ${s.hashscan} (${s.gasHbar.toFixed(3)} HBAR gas)`);
const out = { kind: "manual executor integration test (NOT an agent decision)", when: new Date().toISOString(), poolId, from: tokenSN.toString(),
  fromRange: [before.tickLower, before.tickUpper], toRange: [lo, hi], tickAtStart: pool.tick, result: r };
writeFileSync(new URL("../../../spike/out/exec-test.json", import.meta.url), JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
console.log(`new position #${r.deposited?.tokenSN}; total gas ${r.gasHbar.toFixed(3)} HBAR`);
