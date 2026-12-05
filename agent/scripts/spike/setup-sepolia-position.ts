// Owner setup (not an agent decision): fund and mint the demo Uniswap v3 position the Sepolia keeper will manage.
// USDC/WETH 0.05% pool, narrow range around the current price. Every step is a real Sepolia tx; links saved to spike/out.
import { save, log } from "./common.js";
import { UniswapV3, SEPOLIA_UNISWAP as A, etherscanTx } from "../../src/chains/evm/uniswapv3.js";
import { tickToPrice } from "../../src/engine/clmath.js";
import { ethers } from "ethers";

const FEE = 500, HALF_WIDTH_SPACINGS = Number(process.env.HALF ?? 3), TARGET_USD = Number(process.env.USD ?? 300);
const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const steps: any[] = [];
const step = (name: string, r?: { hash: string }, extra: object = {}) => {
  const s = { name, tx: r?.hash, etherscan: r ? etherscanTx(r.hash) : undefined, ...extra };
  steps.push(s); log("✓", name, s.etherscan ?? "", JSON.stringify(extra, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
};
const pool = await u.poolAddress(A.usdc, A.weth, FEE);
let st = await u.poolState(pool);
const pair = { dec0: 6, dec1: 18 };
const wethUsd = 1 / tickToPrice(st.tick, pair);
log(`pool ${pool} tick ${st.tick}, WETH at pool price $${wethUsd.toFixed(2)}`);

const usdc = u.erc20(A.usdc), weth = u.erc20(A.weth);
const needWeth = ethers.parseEther(((TARGET_USD / 2) / wethUsd * 1.05).toFixed(18));
const needUsdc = BigInt(Math.round((TARGET_USD / 2) * 1e6));
const haveUsdc: bigint = await usdc.balanceOf(u.me);
const usdcShort = needUsdc > haveUsdc ? needUsdc - haveUsdc : 0n;
const wethForSwap = usdcShort > 0n ? ethers.parseEther(((Number(usdcShort) / 1e6) / wethUsd * 1.03).toFixed(18)) : 0n;
const haveWeth: bigint = await weth.balanceOf(u.me);
if (haveWeth < needWeth + wethForSwap) step(`wrap ETH -> WETH`, await u.wrapEth(needWeth + wethForSwap - haveWeth));
if (wethForSwap > 0n) {
  const minOut = BigInt(Math.floor(Number(usdcShort) * 0.97));
  step(`swap WETH -> USDC in the 0.05% pool`, await u.swapExactIn(A.weth, A.usdc, FEE, wethForSwap, minOut));
}
st = await u.poolState(pool);
const base = Math.floor(st.tick / st.tickSpacing) * st.tickSpacing;
const tickLower = base - HALF_WIDTH_SPACINGS * st.tickSpacing, tickUpper = base + (HALF_WIDTH_SPACINGS + 1) * st.tickSpacing;
const a0 = (await usdc.balanceOf(u.me)) < needUsdc ? await usdc.balanceOf(u.me) : needUsdc;
const a1: bigint = await weth.balanceOf(u.me);
const m = await u.mint({ token0: st.token0, token1: st.token1, fee: FEE, tickLower, tickUpper, amount0: a0, amount1: a1 < needWeth ? a1 : needWeth });
step("mint demo position", m.rcpt, { tokenId: m.tokenId, tickLower, tickUpper, poolTick: st.tick });
step("position read back", undefined, { position: await u.position(m.tokenId!) });
save("sepolia-demo-position.json", { when: new Date().toISOString(), owner: u.me, pool, fee: FEE, tokenId: m.tokenId, mintBlock: m.rcpt.blockNumber, steps });
