// SaucerSwap V2 (concentrated liquidity) on Hedera, driven over the Hedera JSON-RPC relay with ethers v6.
// Direct contract calls to SaucerSwapV2NonfungiblePositionManager / SwapRouter (the hak-saucerswap-plugin
// v2.1.x only wraps V1-style router calls, so it can't manage V2 positions).
import "../../net.js";
import { ethers } from "ethers";
import { POOL_ABI, FACTORY_ABI, NPM_ABI, ROUTER_ABI, ERC20_ABI, HTS_FACADE_ABI } from "./abis.js";
import { idToEvm } from "./ids.js";

export const WEIBAR_PER_TINYBAR = 10n ** 10n; // relay: tx value is in weibar (18 dp), contracts see tinybar (8 dp)

export interface SaucerConfig {
  rpcUrl: string;
  mirrorUrl: string;
  factoryId: string;
  npmId: string;
  lpNftId: string;
  routerId: string;
  whbarTokenId: string;
}

export function configFromEnv(env = process.env): SaucerConfig {
  return {
    rpcUrl: env.HEDERA_JSON_RPC ?? "https://testnet.hashio.io/api",
    mirrorUrl: env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com",
    factoryId: env.SS_V2_FACTORY ?? "0.0.1197038",
    npmId: env.SS_V2_NPM ?? "0.0.1308184",
    lpNftId: env.SS_V2_LP_NFT ?? "0.0.1310436",
    routerId: env.SS_V2_ROUTER ?? "0.0.1414040",
    whbarTokenId: env.SS_WHBAR_TOKEN ?? "0.0.15058",
  };
}

/** Plain-words error for the most common Hedera failures. */
export class PlainError extends Error {}

export class SaucerSwapV2 {
  readonly provider: ethers.JsonRpcProvider;
  readonly wallet?: ethers.Wallet;
  readonly npm: ethers.Contract;
  readonly router: ethers.Contract;
  readonly factory: ethers.Contract;

  constructor(readonly cfg: SaucerConfig, privateKey?: string) {
    this.provider = new ethers.JsonRpcProvider(cfg.rpcUrl, undefined, { batchMaxCount: 1, staticNetwork: true });
    if (privateKey) this.wallet = new ethers.Wallet(privateKey, this.provider);
    const runner = this.wallet ?? this.provider;
    this.npm = new ethers.Contract(idToEvm(cfg.npmId), NPM_ABI, runner);
    this.router = new ethers.Contract(idToEvm(cfg.routerId), ROUTER_ABI, runner);
    this.factory = new ethers.Contract(idToEvm(cfg.factoryId), FACTORY_ABI, this.provider);
  }

  get me(): string {
    if (!this.wallet) throw new PlainError("No Hedera private key configured (HEDERA_PRIVATE_KEY).");
    return this.wallet.address;
  }

  async mirror<T = any>(path: string): Promise<T> {
    const res = await fetch(this.cfg.mirrorUrl + path);
    if (!res.ok) throw new PlainError(`Mirror node ${path} returned ${res.status}`);
    return (await res.json()) as T;
  }

  /** Resolve 0.0.x account ID + HBAR balance from the mirror node (works for faucet-created hollow accounts). */
  async account(): Promise<{ accountId: string; tinybar: bigint }> {
    const res = await fetch(`${this.cfg.mirrorUrl}/api/v1/accounts/${this.me}`);
    if (res.status === 404) throw new PlainError(`Hedera account for ${this.me} not found: fund it from the testnet faucet first.`);
    const a: any = await res.json();
    return { accountId: a.account, tinybar: BigInt(a.balance.balance) };
  }

  async isAssociated(accountId: string, tokenId: string): Promise<boolean> {
    const r = await this.mirror(`/api/v1/accounts/${accountId}/tokens?token.id=${tokenId}`);
    return (r.tokens ?? []).length > 0;
  }

  /** HIP-719: associate the caller with an HTS token by calling the token's facade. */
  async associate(tokenId: string): Promise<ethers.TransactionReceipt> {
    const t = new ethers.Contract(idToEvm(tokenId), HTS_FACADE_ABI, this.wallet);
    return this.send(t.associate({ gasLimit: await this.gas(t, "associate", [], 0n, 900_000) }), `associate ${tokenId}`);
  }

  pool(poolId: string): ethers.Contract {
    return new ethers.Contract(idToEvm(poolId), POOL_ABI, this.provider);
  }

  async poolState(poolId: string) {
    const p = this.pool(poolId);
    const [slot0, liquidity, token0, token1, fee, spacing] = await Promise.all([
      p.slot0(), p.liquidity(), p.token0(), p.token1(), p.fee(), p.tickSpacing(),
    ]);
    return { sqrtPriceX96: slot0.sqrtPriceX96 as bigint, tick: Number(slot0.tick), liquidity: liquidity as bigint,
      token0: token0 as string, token1: token1 as string, fee: Number(fee), tickSpacing: Number(spacing) };
  }

  /** Mint/increase fee: factory.mintFee() is in US tinycents; convert to tinybar with the mirror exchange rate. */
  async mintFeeTinybar(): Promise<bigint> {
    const tinycent = BigInt(await this.factory.mintFee());
    const r = await this.mirror(`/api/v1/network/exchangerate`);
    const { cent_equivalent, hbar_equivalent } = r.current_rate;
    // tinybar = tinycent * hbar_eq / cent_eq, rounded up, +1% buffer (excess is refunded by refundETH)
    const tb = (tinycent * BigInt(hbar_equivalent) + BigInt(cent_equivalent) - 1n) / BigInt(cent_equivalent);
    return tb + tb / 100n + 1n;
  }

  async ensureAllowance(tokenAddr: string, spender: string, amount: bigint) {
    const t = new ethers.Contract(tokenAddr, ERC20_ABI, this.wallet);
    const cur: bigint = await t.allowance(this.me, spender);
    if (cur >= amount) return undefined;
    return this.send(t.approve(spender, amount, { gasLimit: await this.gas(t, "approve", [spender, amount], 0n, 900_000) }), `approve ${tokenAddr}`);
  }

  async balanceOf(tokenAddr: string, who = this.me): Promise<bigint> {
    return new ethers.Contract(tokenAddr, ERC20_ABI, this.provider).balanceOf(who);
  }

  static path(tokens: string[], fees: number[]): string {
    const types: string[] = [];
    const vals: (string | number)[] = [];
    tokens.forEach((t, i) => {
      types.push("address"); vals.push(t);
      if (i < fees.length) { types.push("uint24"); vals.push(fees[i]); }
    });
    return ethers.solidityPacked(types, vals);
  }

  /** Swap exact HBAR -> token through one V2 pool. */
  async swapHbarForToken(tokenOut: string, fee: number, tinybarIn: bigint, minOut = 0n) {
    const whbar = idToEvm(this.cfg.whbarTokenId);
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const i = this.router.interface;
    const data = [
      i.encodeFunctionData("exactInput", [{ path: SaucerSwapV2.path([whbar, tokenOut], [fee]), recipient: this.me, deadline, amountIn: tinybarIn, amountOutMinimum: minOut }]),
      i.encodeFunctionData("refundETH"),
    ];
    const value = tinybarIn * WEIBAR_PER_TINYBAR;
    return this.send(this.router.multicall(data, { value, gasLimit: await this.gas(this.router, "multicall", [data], value, 1_000_000) }), "swap HBAR->token");
  }

  /** Swap exact token -> HBAR through one V2 pool (router receives WHBAR then unwraps to us). */
  async swapTokenForHbar(tokenIn: string, fee: number, amountIn: bigint, minOutTinybar = 0n) {
    const whbar = idToEvm(this.cfg.whbarTokenId);
    await this.ensureAllowance(tokenIn, await this.router.getAddress(), amountIn);
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const i = this.router.interface;
    const data = [
      i.encodeFunctionData("exactInput", [{ path: SaucerSwapV2.path([tokenIn, whbar], [fee]), recipient: await this.router.getAddress(), deadline, amountIn, amountOutMinimum: minOutTinybar }]),
      i.encodeFunctionData("unwrapWHBAR", [0, this.me]),
    ];
    return this.send(this.router.multicall(data, { gasLimit: await this.gas(this.router, "multicall", [data], 0n, 1_000_000) }), "swap token->HBAR");
  }

  /**
   * Mint a position in a pool where one side is WHBAR (HBAR is paid as msg.value, plus the mint fee).
   * amount0/amount1 are desired amounts in smallest units (tinybar for the WHBAR side).
   */
  async mintWithHbar(p: { token0: string; token1: string; fee: number; tickLower: number; tickUpper: number; amount0: bigint; amount1: bigint; slippageBps?: number }) {
    const whbar = idToEvm(this.cfg.whbarTokenId).toLowerCase();
    const hbarSide = p.token0.toLowerCase() === whbar ? 0 : p.token1.toLowerCase() === whbar ? 1 : -1;
    if (hbarSide < 0) throw new PlainError("Pool has no HBAR side; use a token/token mint.");
    const npmAddr = await this.npm.getAddress();
    const other = hbarSide === 0 ? p.token1 : p.token0;
    const otherAmt = hbarSide === 0 ? p.amount1 : p.amount0;
    const hbarAmt = hbarSide === 0 ? p.amount0 : p.amount1;
    await this.ensureAllowance(other, npmAddr, otherAmt);
    const fee = await this.mintFeeTinybar();
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const i = this.npm.interface;
    const data = [
      i.encodeFunctionData("mint", [{ token0: p.token0, token1: p.token1, fee: p.fee, tickLower: p.tickLower, tickUpper: p.tickUpper,
        amount0Desired: p.amount0, amount1Desired: p.amount1, amount0Min: 0, amount1Min: 0, recipient: this.me, deadline }]),
      i.encodeFunctionData("refundETH"),
    ];
    const value = (hbarAmt + fee) * WEIBAR_PER_TINYBAR;
    const rcpt = await this.send(this.npm.multicall(data, { value, gasLimit: await this.gas(this.npm, "multicall", [data], value, 1_200_000) }), "mint position");
    const tokenSN = this.tokenSNFromReceipt(rcpt);
    return { rcpt, tokenSN, mintFeeTinybar: fee };
  }

  /** IncreaseLiquidity event: topic0 = keccak("IncreaseLiquidity(uint256,uint128,uint256,uint256)"), topic1 = tokenSN. */
  tokenSNFromReceipt(rcpt: ethers.TransactionReceipt): bigint | undefined {
    const topic = ethers.id("IncreaseLiquidity(uint256,uint128,uint256,uint256)");
    const log = rcpt.logs.find((l) => l.topics[0] === topic);
    return log ? BigInt(log.topics[1]) : undefined;
  }

  async position(tokenSN: bigint) {
    const r = await this.npm.positions(tokenSN);
    return { token0: r.token0 as string, token1: r.token1 as string, fee: Number(r.fee), tickLower: Number(r.tickLower), tickUpper: Number(r.tickUpper),
      liquidity: r.liquidity as bigint, tokensOwed0: r.tokensOwed0 as bigint, tokensOwed1: r.tokensOwed1 as bigint };
  }

  /**
   * Collect calls that pay everything to the owner. The NPM may not be associated with the non-HBAR token
   * (it isn't for testnet USDC 0.0.5449), so "collect to the manager, then sweep" fails with
   * TOKEN_NOT_ASSOCIATED_TO_ACCOUNT. Instead: collect the non-HBAR side straight to the owner, and the WHBAR side to
   * the NPM, which unwraps it to native HBAR for the owner (so the owner never needs a WHBAR association).
   */
  private async collectCalls(tokenSN: bigint): Promise<string[]> {
    const i = this.npm.interface;
    const MAX = (1n << 128n) - 1n;
    const pos = await this.position(tokenSN);
    const whbar = idToEvm(this.cfg.whbarTokenId).toLowerCase();
    const npmAddr = await this.npm.getAddress();
    const hbarIs0 = pos.token0.toLowerCase() === whbar, hbarIs1 = pos.token1.toLowerCase() === whbar;
    if (!hbarIs0 && !hbarIs1) return [i.encodeFunctionData("collect", [{ tokenSN, recipient: this.me, amount0Max: MAX, amount1Max: MAX }])];
    return [
      i.encodeFunctionData("collect", [{ tokenSN, recipient: this.me, amount0Max: hbarIs0 ? 0 : MAX, amount1Max: hbarIs1 ? 0 : MAX }]),
      i.encodeFunctionData("collect", [{ tokenSN, recipient: npmAddr, amount0Max: hbarIs0 ? MAX : 0, amount1Max: hbarIs1 ? MAX : 0 }]),
      i.encodeFunctionData("unwrapWHBAR", [0, this.me]),
    ];
  }

  /** Collect all fees owed to the owner (HBAR side arrives as native HBAR). */
  async collectAll(tokenSN: bigint) {
    const data = await this.collectCalls(tokenSN);
    return this.send(this.npm.multicall(data, { gasLimit: await this.gas(this.npm, "multicall", [data], 0n, 600_000) }), "collect");
  }

  /** Decrease liquidity, then collect principal + fees to the owner in one multicall. */
  async decreaseAndCollect(tokenSN: bigint, liquidity: bigint) {
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const data = [
      this.npm.interface.encodeFunctionData("decreaseLiquidity", [{ tokenSN, liquidity, amount0Min: 0, amount1Min: 0, deadline }]),
      ...(await this.collectCalls(tokenSN)),
    ];
    return this.send(this.npm.multicall(data, { gasLimit: await this.gas(this.npm, "multicall", [data], 0n, 900_000) }), "decrease liquidity + collect");
  }

  /** Gas limit = relay estimate +25% (Hedera bills >=80% of the limit, so don't over-provision); fallback if estimation fails. */
  async gas(c: ethers.Contract, fn: string, args: any[], value: bigint, fallback: number): Promise<bigint> {
    try {
      const est = await c.getFunction(fn).estimateGas(...args, { value });
      return (est * 125n) / 100n;
    } catch {
      return BigInt(fallback);
    }
  }

  async send(p: Promise<ethers.ContractTransactionResponse | ethers.TransactionResponse>, what: string): Promise<ethers.TransactionReceipt> {
    let tx;
    try {
      tx = await p;
    } catch (e: any) {
      throw new PlainError(`${what} was rejected before submission: ${explainHederaError(e)}`);
    }
    const rcpt = await tx.wait();
    if (!rcpt || rcpt.status !== 1) throw new PlainError(`${what} reverted on-chain (tx ${tx.hash}). ${hashscanTx(tx.hash)}`);
    return rcpt;
  }
}

export function explainHederaError(e: any): string {
  const msg = String(e?.shortMessage ?? e?.message ?? e);
  if (/TOKEN_NOT_ASSOCIATED/i.test(msg)) return "token not associated with your account (associate it first).";
  if (/INSUFFICIENT_PAYER_BALANCE|insufficient funds|INSUFFICIENT_ACCOUNT_BALANCE/i.test(msg)) return "insufficient HBAR to pay for this transaction.";
  if (/INVALID_ALIAS_KEY|account.*not found/i.test(msg)) return "Hedera account not found (fund the EVM address from the faucet first).";
  return msg.slice(0, 300);
}

export const hashscanTx = (hash: string) => `https://hashscan.io/testnet/transaction/${hash}`;
