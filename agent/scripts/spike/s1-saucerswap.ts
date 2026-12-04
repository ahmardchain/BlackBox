// S1: SaucerSwap V2 on Hedera testnet — associate, get USDC, mint a small position, read it back, collect, decrease.
import { ROOT, save, log } from "./common.js";
import { SaucerSwapV2, configFromEnv, hashscanTx } from "../../src/chains/hedera/saucerswap.js";
import { idToEvm } from "../../src/chains/hedera/ids.js";

const POOL_ID = process.env.SPIKE_POOL ?? "0.0.9283328"; // USDC(0.0.5449)/HBAR, fee 0.3%, tick spacing 60
const USDC_ID = "0.0.5449";
const HBAR_IN_POSITION = BigInt(process.env.SPIKE_HBAR ?? "10") * 100_000_000n; // tinybar
const WIDTH = Number(process.env.SPIKE_WIDTH ?? "2"); // tick spacings either side

const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY);
const steps: any[] = [];
const step = (name: string, rcpt?: { hash: string }, extra: object = {}) => {
  const s = { name, tx: rcpt?.hash, hashscan: rcpt ? hashscanTx(rcpt.hash) : undefined, ...extra };
  steps.push(s); log("✓", name, s.hashscan ?? "", JSON.stringify(extra, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
};

const acct = await ss.account();
log(`Account ${acct.accountId} (${ss.me}) balance ${Number(acct.tinybar) / 1e8} HBAR`);
if (acct.tinybar < 40n * 100_000_000n) throw new Error("Need at least ~40 HBAR for S1 (gas is ~1–2 HBAR per tx on testnet).");

for (const tok of [USDC_ID, ss.cfg.lpNftId]) {
  if (await ss.isAssociated(acct.accountId, tok)) step(`already associated ${tok}`);
  else step(`associate ${tok}`, await ss.associate(tok));
}

const pool = await ss.poolState(POOL_ID);
log("pool", POOL_ID, pool);
const usdc = idToEvm(USDC_ID);
let usdcBal = await ss.balanceOf(usdc);
if (usdcBal < 2_000_000n && !process.env.SPIKE_SN) {
  step("swap 8 HBAR -> USDC", await ss.swapHbarForToken(usdc, pool.fee, 8n * 100_000_000n));
  usdcBal = await ss.balanceOf(usdc);
}
log("USDC balance", Number(usdcBal) / 1e6);

const s = pool.tickSpacing;
const base = Math.floor(pool.tick / s) * s;
const tickLower = base - WIDTH * s, tickUpper = base + (WIDTH + 1) * s;
let sn: bigint;
if (process.env.SPIKE_SN) {
  // resume: position was minted in an earlier run (tx recorded in RESUME_MINT_TX)
  sn = BigInt(process.env.SPIKE_SN);
  const h = process.env.RESUME_MINT_TX;
  step("mint position (earlier run)", h ? { hash: h } : undefined, { tokenSN: sn });
} else {
  const minted = await ss.mintWithHbar({ token0: pool.token0, token1: pool.token1, fee: pool.fee, tickLower, tickUpper,
    amount0: usdcBal, amount1: HBAR_IN_POSITION });
  step("mint position", minted.rcpt, { tokenSN: minted.tokenSN, tickLower, tickUpper, mintFeeTinybar: minted.mintFeeTinybar });
  sn = minted.tokenSN!;
}

const pos = await ss.position(sn);
step("read position back (NPM.positions)", undefined, { position: pos });
const apiPos = await (await fetch(`https://test-api.saucerswap.finance/v2/nfts/${acct.accountId}/positions`)).json().catch(() => null);
step("read position back (SaucerSwap API)", undefined, { apiCount: Array.isArray(apiPos) ? apiPos.length : apiPos });

step("collect fees", await ss.collectAll(sn));
const half = pos.liquidity / 2n;
step("decrease 50% liquidity + collect", await ss.decreaseAndCollect(sn, half), { liquidityRemoved: half });
step("position after decrease", undefined, { position: await ss.position(sn) });

save("s1-saucerswap.json", { when: new Date().toISOString(), account: acct.accountId, evm: ss.me, poolId: POOL_ID,
  contracts: { npm: ss.cfg.npmId, router: ss.cfg.routerId, factory: ss.cfg.factoryId, lpNft: ss.cfg.lpNftId }, tokenSN: sn, steps });
log("saved spike/out/s1-saucerswap.json (root:", ROOT, ")");
