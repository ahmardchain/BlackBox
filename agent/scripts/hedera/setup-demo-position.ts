// OWNER SETUP (not an agent decision): consolidate into one demo position of about RK_DEMO_USD (default $75), centred on the
// current price, so the keeper's range moves can clear the $0.50 net-benefit minimum. Steps (each a real testnet tx):
//   1. withdraw the old position (all liquidity + fees) to the owner
//   2. if the wallet is short of USDC for the target, swap HBAR -> USDC (only the shortfall, +1%)
//   3. mint a fresh position centred on the price; the keeper then adopts it with a fresh score baseline
// Keeps RK_HBAR_RESERVE (default 38) HBAR in the wallet for keeper gas; shrinks the target if funds are short.
// Dry run by default (prints the plan); pass --go to send transactions. Results: spike/out/demo-position.json.
import { writeFileSync } from "node:fs";
import { ethers } from "ethers";
import { SaucerSwapV2, configFromEnv, hashscanTx } from "../../src/chains/hedera/saucerswap.js";
import { amountsForLiquidity, floorTick, tickToPrice } from "../../src/engine/clmath.js";
import type { Pair } from "../../src/engine/decide.js";

const go = process.argv.includes("--go");
const oldSN = BigInt(process.argv.find((a) => /^\d+$/.test(a)) ?? "519");
const poolId = process.env.RK_POOL ?? "0.0.9283328";
const targetUsd = Number(process.env.RK_DEMO_USD ?? 75);
const reserveHbar = Number(process.env.RK_HBAR_RESERVE ?? 38);
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const pool = await ss.poolState(poolId);
const pair: Pair = { symbol0: "USDC", symbol1: "HBAR", dec0: 6, dec1: 8, feeTier: pool.fee / 1e6, tickSpacing: pool.tickSpacing };
const gasHbar = (r: ethers.TransactionReceipt) => Number(r.gasUsed * (r.gasPrice ?? 0n)) / 1e18;
const steps: { name: string; tx: string; hashscan: string; gasHbar: number }[] = [];
const push = (name: string, r: ethers.TransactionReceipt) => { steps.push({ name, tx: r.hash, hashscan: hashscanTx(r.hash), gasHbar: gasHbar(r) }); console.log(`  ${name}: ${hashscanTx(r.hash)}`); };

async function wallet() {
  const usdc = Number(await ss.balanceOf(pool.token0)) / 1e6;
  const hbar = Number((await ss.account()).tinybar) / 1e8;
  return { usdc, hbar };
}

// 1. withdraw old position
const old = await ss.position(oldSN);
const P0 = tickToPrice(pool.tick, pair);                     // HBAR per USDC
let w = await wallet();
const inOld = amountsForLiquidity(Number(old.liquidity), pool.tick, old.tickLower, old.tickUpper, pair);
console.log(`pool tick ${pool.tick} (1 USDC = ${P0.toFixed(4)} HBAR); wallet ${w.usdc.toFixed(4)} USDC, ${w.hbar.toFixed(2)} HBAR; #${oldSN} holds ~${inOld.amount0.toFixed(4)} USDC + ${inOld.amount1.toFixed(2)} HBAR`);
if (go && old.liquidity > 0n) {
  push(`withdraw #${oldSN} (all liquidity + fees)`, await ss.decreaseAndCollect(oldSN, old.liquidity));
  w = await wallet();
} else if (!go) {
  w = { usdc: w.usdc + inOld.amount0, hbar: w.hbar + inOld.amount1 - 1.9 };
}

// 2. plan the new position at the live price
const st = await ss.poolState(poolId);
const P = tickToPrice(st.tick, pair);
const base = floorTick(st.tick, st.tickSpacing);
const lo = base - 2 * st.tickSpacing, hi = base + 3 * st.tickSpacing;
const unit = amountsForLiquidity(1e12, st.tick, lo, hi, pair);
const frac0 = unit.amount0 / (unit.amount0 + unit.amount1 / P);   // share of value held as USDC
const mintAndSwapHbar = 1.45 + 0.1 + 0.4;                          // measured mint gas + mint fee + one swap
const spendableHbar = w.hbar - reserveHbar - mintAndSwapHbar;
const availUsd = w.usdc + spendableHbar / P;                        // USDC = $1 (testnet stable)
const V = Math.min(targetUsd, availUsd * 0.98);
if (V < 20) throw new Error(`only ~$${availUsd.toFixed(2)} spendable after the ${reserveHbar} HBAR reserve`);
const want0 = V * frac0, want1 = V * (1 - frac0) * P;
const short0 = Math.max(0, want0 - w.usdc);
console.log(`new range [${lo}, ${hi}) around tick ${st.tick}; target $${V.toFixed(2)} = ${want0.toFixed(4)} USDC + ${want1.toFixed(2)} HBAR` +
  `${short0 > 0 ? `; swap ~${(short0 * 1.01 * P).toFixed(2)} HBAR -> USDC first` : ""}; ~${reserveHbar} HBAR stays for gas`);
if (!go) { console.log("dry run: pass --go to send"); process.exit(0); }

if (short0 > 0) {
  const tinybarIn = BigInt(Math.ceil(short0 * 1.01 * P * 1e8));
  const minOut = BigInt(Math.floor(short0 * 1e6 * (1 - 0.01 - pair.feeTier)));
  push(`swap HBAR -> USDC for the shortfall`, await ss.swapHbarForToken(pool.token0, pool.fee, tinybarIn, minOut));
  w = await wallet();
}

// 3. mint (amounts capped to what the wallet actually holds)
const a0 = BigInt(Math.floor(Math.min(want0, w.usdc) * 1e6));
const a1 = BigInt(Math.floor(Math.min(want1, w.hbar - reserveHbar - 1.6) * 1e8));
const m = await ss.mintWithHbar({ token0: st.token0, token1: st.token1, fee: st.fee, tickLower: lo, tickUpper: hi, amount0: a0, amount1: a1 });
push(`mint demo position #${m.tokenSN} in [${lo}, ${hi})`, m.rcpt);
const pos = await ss.position(m.tokenSN!);
const held = amountsForLiquidity(Number(pos.liquidity), (await ss.poolState(poolId)).tick, lo, hi, pair);
w = await wallet();
console.log(`#${m.tokenSN}: ${held.amount0.toFixed(4)} USDC + ${held.amount1.toFixed(2)} HBAR (~$${(held.amount0 + held.amount1 / P).toFixed(2)}); wallet now ${w.usdc.toFixed(4)} USDC, ${w.hbar.toFixed(2)} HBAR`);
const out = { kind: "owner setup: consolidate into one demo position (NOT an agent decision)", when: new Date().toISOString(), poolId,
  from: oldSN.toString(), newTokenSN: m.tokenSN?.toString(), range: [lo, hi], tickAtMint: st.tick, targetUsd: V, steps, walletAfter: w };
writeFileSync(new URL("../../../spike/out/demo-position.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(`total gas ${steps.reduce((s, x) => s + x.gasHbar, 0).toFixed(3)} HBAR. Next: RK_HCS_TOPIC=0.0.11735558 npm run -s keeper -- adopt ${m.tokenSN}`);
process.exit(0);
