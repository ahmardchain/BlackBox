// S2: push the (thin) testnet pool price out of our position's range with OUR OWN swaps, then optionally back.
// This is a testnet demo device and is disclosed as such in the README and video.
import { save, load, log } from "./common.js";
import { SaucerSwapV2, configFromEnv, hashscanTx } from "../../src/chains/hedera/saucerswap.js";
import { idToEvm } from "../../src/chains/hedera/ids.js";

const s1 = load("s1-saucerswap.json");
const POOL_ID = process.env.SPIKE_POOL ?? s1?.poolId ?? "0.0.9283328";
const SN = BigInt(process.env.SPIKE_SN ?? s1?.tokenSN);
const CHUNK = BigInt(process.env.SPIKE_CHUNK_HBAR ?? "10") * 100_000_000n;
const MAX_CHUNKS = Number(process.env.SPIKE_MAX_CHUNKS ?? "8");
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const usdc = idToEvm("0.0.5449");

const pos = await ss.position(SN);
let pool = await ss.poolState(POOL_ID);
log(`position #${SN} range [${pos.tickLower}, ${pos.tickUpper}) — pool tick ${pool.tick}, in range: ${pool.tick >= pos.tickLower && pool.tick < pos.tickUpper}`);
const swaps: any[] = [{ tickBefore: pool.tick }];

// Selling HBAR into the pool (HBAR is token1) raises tick (more HBAR per USDC) until we pass tickUpper.
for (let i = 0; i < MAX_CHUNKS && pool.tick < pos.tickUpper; i++) {
  const r = await ss.swapHbarForToken(usdc, pool.fee, CHUNK);
  pool = await ss.poolState(POOL_ID);
  swaps.push({ dir: "HBAR->USDC", hbar: Number(CHUNK) / 1e8, tx: r.hash, hashscan: hashscanTx(r.hash), tickAfter: pool.tick });
  log(`  sold ${Number(CHUNK) / 1e8} HBAR -> tick ${pool.tick}  ${hashscanTx(r.hash)}`);
}
const outOfRange = pool.tick >= pos.tickUpper || pool.tick < pos.tickLower;
log(outOfRange ? "✓ price is OUT of our range" : "✗ still in range (raise SPIKE_MAX_CHUNKS / SPIKE_CHUNK_HBAR)");

if (process.argv.includes("--revert")) {
  // swap the USDC we received back to HBAR to move price back into range
  const bal = await ss.balanceOf(usdc);
  const back = (bal * 9n) / 10n;
  const r = await ss.swapTokenForHbar(usdc, pool.fee, back);
  pool = await ss.poolState(POOL_ID);
  swaps.push({ dir: "USDC->HBAR", usdc: Number(back) / 1e6, tx: r.hash, hashscan: hashscanTx(r.hash), tickAfter: pool.tick });
  log(`  bought back with ${Number(back) / 1e6} USDC -> tick ${pool.tick}  in range: ${pool.tick >= pos.tickLower && pool.tick < pos.tickUpper}`);
}
save("s2-move-price.json", { when: new Date().toISOString(), poolId: POOL_ID, tokenSN: SN, range: [pos.tickLower, pos.tickUpper], outOfRange, swaps });
