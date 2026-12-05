// Uniswap v3 on Ethereum Sepolia: NonfungiblePositionManager + SwapRouter02, via ethers v6.
import "../../net.js";
import { ethers } from "ethers";

export const SEPOLIA_UNISWAP = {
  chainId: 11155111,
  factory: "0x0227628f3F023bb0B980b67D528571c95c6DaC1c",
  npm: "0x1238536071E1c677A632429e3655c799b22cDA52",
  swapRouter02: "0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E",
  weth: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
  usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
};

export const UNI_NPM_ABI = [
  "function positions(uint256 tokenId) view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
  "function mint((address token0,address token1,uint24 fee,int24 tickLower,int24 tickUpper,uint256 amount0Desired,uint256 amount1Desired,uint256 amount0Min,uint256 amount1Min,address recipient,uint256 deadline)) payable returns (uint256 tokenId,uint128 liquidity,uint256 amount0,uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId,uint128 liquidity,uint256 amount0Min,uint256 amount1Min,uint256 deadline)) payable returns (uint256 amount0,uint256 amount1)",
  "function collect((uint256 tokenId,address recipient,uint128 amount0Max,uint128 amount1Max)) payable returns (uint256 amount0,uint256 amount1)",
  "function burn(uint256 tokenId) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function ownerOf(uint256) view returns (address)",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
];
export const UNI_POOL_ABI = [
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
  "function liquidity() view returns (uint128)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function fee() view returns (uint24)",
  "function tickSpacing() view returns (int24)",
];
const FACTORY_ABI = ["function getPool(address,address,uint24) view returns (address)"];
const ROUTER02_ABI = [
  "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)",
];
const ERC20_ABI = ["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function deposit() payable"];

/**
 * Send a contract write with 30% gas headroom over the node's estimate. Two of our Sepolia mints ran out of gas at exactly
 * the estimate (txs 0x84cf3f… and 0x29a7ae…): initialising new ticks can cost more than the estimate predicted.
 */
export async function sendWithHeadroom(fn: ethers.BaseContractMethod, args: unknown[], overrides: Record<string, unknown> = {}) {
  const est = await fn.estimateGas(...args, overrides);
  const tx = await fn(...args, { ...overrides, gasLimit: (est * 13n) / 10n });
  const rcpt = (await tx.wait())!;
  return rcpt;
}

export class UniswapV3 {
  readonly provider: ethers.JsonRpcProvider;
  readonly wallet?: ethers.Wallet;
  readonly npm: ethers.Contract;
  constructor(rpcUrl: string, privateKey?: string, readonly addrs = SEPOLIA_UNISWAP) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl, addrs.chainId, { staticNetwork: true });
    if (privateKey) this.wallet = new ethers.Wallet(privateKey, this.provider);
    this.npm = new ethers.Contract(addrs.npm, UNI_NPM_ABI, this.wallet ?? this.provider);
  }
  get me() { if (!this.wallet) throw new Error("No Sepolia private key configured (SEPOLIA_PRIVATE_KEY)."); return this.wallet.address; }

  async poolAddress(tokenA: string, tokenB: string, fee: number) {
    return new ethers.Contract(this.addrs.factory, FACTORY_ABI, this.provider).getPool(tokenA, tokenB, fee) as Promise<string>;
  }
  async poolState(pool: string) {
    const p = new ethers.Contract(pool, UNI_POOL_ABI, this.provider);
    const [s, liquidity, token0, token1, fee, spacing] = await Promise.all([p.slot0(), p.liquidity(), p.token0(), p.token1(), p.fee(), p.tickSpacing()]);
    return { sqrtPriceX96: s.sqrtPriceX96 as bigint, tick: Number(s.tick), liquidity: liquidity as bigint, token0: token0 as string, token1: token1 as string, fee: Number(fee), tickSpacing: Number(spacing) };
  }
  erc20(addr: string) { return new ethers.Contract(addr, ERC20_ABI, this.wallet ?? this.provider); }
  async wrapEth(wei: bigint) { return sendWithHeadroom(this.erc20(this.addrs.weth).deposit, [], { value: wei }); }
  async ensureAllowance(token: string, spender: string, amount: bigint) {
    const t = this.erc20(token);
    if ((await t.allowance(this.me, spender)) >= amount) return undefined;
    return sendWithHeadroom(t.approve, [spender, ethers.MaxUint256]);
  }
  /** Swap through SwapRouter02; the output always goes to the owner. minOut = 0 is for the spike only. */
  async swapExactIn(tokenIn: string, tokenOut: string, fee: number, amountIn: bigint, minOut = 0n) {
    await this.ensureAllowance(tokenIn, this.addrs.swapRouter02, amountIn);
    const r = new ethers.Contract(this.addrs.swapRouter02, ROUTER02_ABI, this.wallet);
    return sendWithHeadroom(r.exactInputSingle, [{ tokenIn, tokenOut, fee, recipient: this.me, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0 }]);
  }
  async mint(p: { token0: string; token1: string; fee: number; tickLower: number; tickUpper: number; amount0: bigint; amount1: bigint }) {
    await this.ensureAllowance(p.token0, this.addrs.npm, p.amount0);
    await this.ensureAllowance(p.token1, this.addrs.npm, p.amount1);
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const { amount0, amount1, ...rest } = p;
    const rcpt = await sendWithHeadroom(this.npm.mint, [{ ...rest, amount0Desired: amount0, amount1Desired: amount1, amount0Min: 0, amount1Min: 0, recipient: this.me, deadline }]);
    const ev = rcpt.logs.map((l: ethers.Log) => { try { return this.npm.interface.parseLog(l); } catch { return null; } }).find((e: ethers.LogDescription | null) => e?.name === "IncreaseLiquidity");
    return { rcpt, tokenId: ev ? (ev.args.tokenId as bigint) : undefined };
  }
  async position(tokenId: bigint) {
    const r = await this.npm.positions(tokenId);
    return { token0: r.token0 as string, token1: r.token1 as string, fee: Number(r.fee), tickLower: Number(r.tickLower), tickUpper: Number(r.tickUpper), liquidity: r.liquidity as bigint, tokensOwed0: r.tokensOwed0 as bigint, tokensOwed1: r.tokensOwed1 as bigint };
  }
  async decreaseAndCollect(tokenId: bigint, liquidity: bigint) {
    const i = this.npm.interface, MAX = (1n << 128n) - 1n, deadline = Math.floor(Date.now() / 1000) + 600;
    const data = [
      i.encodeFunctionData("decreaseLiquidity", [{ tokenId, liquidity, amount0Min: 0, amount1Min: 0, deadline }]),
      i.encodeFunctionData("collect", [{ tokenId, recipient: this.me, amount0Max: MAX, amount1Max: MAX }]),
    ];
    return sendWithHeadroom(this.npm.multicall, [data]);
  }
  /** Close a position in ONE tx: remove all liquidity, collect principal + fees to the owner, burn the empty NFT. */
  async closePosition(tokenId: bigint, liquidity: bigint) {
    const i = this.npm.interface, MAX = (1n << 128n) - 1n, deadline = Math.floor(Date.now() / 1000) + 600;
    const data = [
      ...(liquidity > 0n ? [i.encodeFunctionData("decreaseLiquidity", [{ tokenId, liquidity, amount0Min: 0, amount1Min: 0, deadline }])] : []),
      i.encodeFunctionData("collect", [{ tokenId, recipient: this.me, amount0Max: MAX, amount1Max: MAX }]),
      i.encodeFunctionData("burn", [tokenId]),
    ];
    return sendWithHeadroom(this.npm.multicall, [data]);
  }
  /** Fees owed right now (exact): static collect() as the owner. */
  async uncollected(tokenId: bigint) {
    const MAX = (1n << 128n) - 1n;
    const r = await this.npm.collect.staticCall({ tokenId, recipient: this.me, amount0Max: MAX, amount1Max: MAX }, { from: this.me });
    return { amount0: r[0] as bigint, amount1: r[1] as bigint };
  }
}
export const etherscanTx = (h: string) => `https://sepolia.etherscan.io/tx/${h}`;
