// S4: mint and decrease a tiny Uniswap v3 position on Sepolia (USDC/WETH 0.3%).
import { save, log } from "./common.js";
import { UniswapV3, SEPOLIA_UNISWAP as A, etherscanTx } from "../../src/chains/evm/uniswapv3.js";
import { ethers } from "ethers";

const u = new UniswapV3(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const steps: any[] = [];
const step = (name: string, r?: { hash: string }, extra: object = {}) => { const s = { name, tx: r?.hash, etherscan: r ? etherscanTx(r.hash) : undefined, ...extra }; steps.push(s); log("✓", name, s.etherscan ?? "", JSON.stringify(extra, (_k, v) => typeof v === "bigint" ? v.toString() : v)); };

const bal = await u.provider.getBalance(u.me);
log(`Sepolia ${u.me} balance ${ethers.formatEther(bal)} ETH`);
if (bal < ethers.parseEther("0.004")) throw new Error("Need at least ~0.004 Sepolia ETH for S4.");
const FEE = 3000;
const pool = await u.poolAddress(A.usdc, A.weth, FEE);
const st = await u.poolState(pool);
log("pool", pool, st);

const wethBal = await u.erc20(A.weth).balanceOf(u.me);
if (wethBal < ethers.parseEther("0.002")) step("wrap 0.002 ETH", await u.wrapEth(ethers.parseEther("0.002")));
if ((await u.erc20(A.usdc).balanceOf(u.me)) === 0n) step("swap 0.001 WETH -> USDC", await u.swapExactIn(A.weth, A.usdc, FEE, ethers.parseEther("0.001")));
const [a0, a1] = await Promise.all([u.erc20(st.token0).balanceOf(u.me), u.erc20(st.token1).balanceOf(u.me)]);
const base = Math.floor(st.tick / st.tickSpacing) * st.tickSpacing;
const tickLower = base - 2 * st.tickSpacing, tickUpper = base + 3 * st.tickSpacing;
const m = await u.mint({ token0: st.token0, token1: st.token1, fee: FEE, tickLower, tickUpper, amount0: a0, amount1: a1 });
step("mint position", m.rcpt, { tokenId: m.tokenId, tickLower, tickUpper });
const pos = await u.position(m.tokenId!);
step("read position back", undefined, { position: pos });
step("decrease 50% + collect", await u.decreaseAndCollect(m.tokenId!, pos.liquidity / 2n));
step("position after decrease", undefined, { position: await u.position(m.tokenId!) });
save("s4-uniswap-sepolia.json", { when: new Date().toISOString(), owner: u.me, pool, contracts: A, tokenId: m.tokenId, steps });
