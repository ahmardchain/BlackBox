# Spike report (Step 1), Dec 4, 2026

All links are real testnet transactions made by the fresh spike wallets. Raw outputs are in [`spike/out/`](../spike/out). Scripts are in [`agent/scripts/spike/`](../agent/scripts/spike).

## Wallets (testnet only, new)

- Hedera testnet: `0x2C49c9bB7162c42E57Dcf3F3E72e75B808b7dd33` = account `0.0.11735189` (created by the faucet as a hollow account, completed by its first signed tx)
- Sepolia: `0x5Fd947F862829B993b5C32A8C90A9587F72b3bEe`

## S1: SaucerSwap V2 position on Hedera testnet: PASS (direct contract calls)

Contracts (docs.saucerswap.finance/developers/contracts, testnet): NonfungiblePositionManager `0.0.1308184`, LP NFT `0.0.1310436`, Factory `0.0.1197038`, SwapRouter `0.0.1414040`, WHBAR token `0.0.15058`. Pool: USDC (`0.0.5449`) / HBAR `0.0.9283328`, fee 0.3%, tick spacing 60. Position NFT serial **#516**.

- associate USDC 0.0.5449: https://hashscan.io/testnet/transaction/0x3cfb96d8b2e5f6874d947a8a93e5c8d2d6cdb31a248607e2b9f7c5d0312a8bf2
- associate LP NFT 0.0.1310436: https://hashscan.io/testnet/transaction/0xd0cedeea54c48c6103940ffa911616862c22bab1384cdaaecb56c1f76ad2b1c9
- swap 8 HBAR → USDC (V2 router `exactInput` + `refundETH`): https://hashscan.io/testnet/transaction/0xc4afd28dc9d1c6ccbb1e05c900281302136f57476e083190a10add0d852e8efa
- approve USDC to NPM: https://hashscan.io/testnet/transaction/0xbc36768ea791fab6110d9df86f9353ec04befd95b1921a463a8a936450774107
- mint position (earlier run): https://hashscan.io/testnet/transaction/0x7e81015c9188c7e492502834a122dc27e2662df7c40e4f7707bd77eda304da34
- read position back (NPM.positions): `{"token0": "0x0000000000000000000000000000000000001549", "token1": "0x0000000000000000000000000000000000003aD2", "fee": 3000, "tickLower": 39060, "tickUpper": 39360, "liquidity": "12216117908", "tokensOwed0": "0", "tokensOwed1": "0"}`
- read position back (SaucerSwap API): `0`
- collect fees: https://hashscan.io/testnet/transaction/0x7e7a630dd8fbfd5629696f23932603bf8b9ff82577db8dc166acd1ac9443c959
- decrease 50% liquidity + collect: https://hashscan.io/testnet/transaction/0xf9ff5357e97a9759260a35516a9921179fe4e42510ac0186a9893caa7f1e79f7
- position after decrease: `{"token0": "0x0000000000000000000000000000000000001549", "token1": "0x0000000000000000000000000000000000003aD2", "fee": 3000, "tickLower": 39060, "tickUpper": 39360, "liquidity": "6108058954", "tokensOwed0": "0", "tokensOwed1": "0"}`
- failed earlier attempts at decrease+collect (see *Gotchas* #3): https://hashscan.io/testnet/transaction/0x132ec217e74f079d2b71e05814f1640561880cda16c88ff1083335717c71adcb, https://hashscan.io/testnet/transaction/0x5f491291767abacfc22aa9038dcf1cae8e7c1daf55db30e353550d1e8c90f9bb

**Plugin vs direct calls:** `hak-saucerswap-plugin` 2.1.1 only wraps V1-style router calls (`addLiquidity`/`removeLiquidity`/`swapExactTokensForTokens`, even when pointed at the V2 router). It can't mint or manage V2 concentrated-liquidity positions. Everything above is direct calls to the NPM and SwapRouter over the Hashio JSON-RPC relay with ethers v6 ([`agent/src/chains/hedera/saucerswap.ts`](../agent/src/chains/hedera/saucerswap.ts)).

## S2: push the price out of our range with our own swaps: PASS

Position range `[39060, 39360)`. Thin testnet pool: about 2 ticks of price move per HBAR sold.

- Attempt 1 ([`s2-attempt1.json`](../spike/out/s2-attempt1.json)): 5 × 10 HBAR moved tick 39244 → 39347 (13 ticks short), then swapped back.
- Attempt 2: 4 × 15 HBAR moved tick 39245 → **39368 (out of range)**, then swapped back into range:
  - HBAR->USDC → tick 39276: https://hashscan.io/testnet/transaction/0x005e75050098c8cffc23a7ab6e8d9ccd5dfb2b5e4eb9bea50fef5f901c89b0b3
  - HBAR->USDC → tick 39307: https://hashscan.io/testnet/transaction/0xf2724fba24bec4c59b95f81ea66c821e61b543e42b2c6933001652e3c9e92bb5
  - HBAR->USDC → tick 39338: https://hashscan.io/testnet/transaction/0xd85fe11fd6fd2ef7aa714eedcb5512b18f76fae46c4f76a2e08458e6e8a96651
  - HBAR->USDC → tick 39368: https://hashscan.io/testnet/transaction/0x17217eed396e52f219576bbe31157b2ea50e2895d37617962a5787768c7d7f25
  - USDC->HBAR → tick 39247: https://hashscan.io/testnet/transaction/0x5b6b43559803f2696975102637e654dd2c843baaaf4146fca4b818488c64f7b9

For the demo we'll use a narrower range (±1 spacing) so about 30 HBAR is enough to push it out. The video and README will say this is our own swap.

## S3: HCS decision log: PASS

- Topic `0.0.11735264` (submit key = agent key): https://hashscan.io/testnet/topic/0.0.11735264
- Message seq 1: https://hashscan.io/testnet/transaction/0.0.11735189-1796420480-985626969
- Read back from the mirror node: `{"v":1,"kind":"decision","keeper":"spike","chain":"hedera-testnet","pool":"0.0.9283328","tokenSN":"516","actio…`

## S4: Uniswap v3 on Sepolia: PASS

NPM `0x1238536071E1c677A632429e3655c799b22cDA52`, Factory `0x0227628f3F023bb0B980b67D528571c95c6DaC1c` (confirmed on-chain via `npm.factory()`), SwapRouter02 `0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E`. Pool USDC/WETH 0.3% `0x6Ce0896eAE6D4BD668fDe41BB784548fb8F59b50`. Position tokenId **235347**.

- wrap 0.002 ETH: https://sepolia.etherscan.io/tx/0xa80464033b1ff911e204dfac877d8be07d5f58252d2d6f1b280649149d2f09bb
- swap 0.001 WETH -> USDC: https://sepolia.etherscan.io/tx/0xfa912ba41840753fa5cf26bd114a33c3d7b374cdec67d34e402402aecc64e26d
- mint position: https://sepolia.etherscan.io/tx/0x09e580e6822df31c4f77388b2e3133b01241493600aa84bbad995349ddb2fe53
- decrease 50% + collect: https://sepolia.etherscan.io/tx/0xc25005addbae6b025db47c132b8d7c060170c989dc0e779c8662f62a92f27c2b

## S5: ENS (ENSv2 on Sepolia): PASS

Sepolia now runs the ENSv2 contracts (docs.ens.domains/learn/deployments, "Sepolia (ENSv2)"), so this uses ENSv2, not v1:

- Per-account Permissioned Resolver deployed via VerifiableFactory: `0xD559ED9eAAe9C746e447e2b7BA97Ebae4aDC9AE2`: https://sepolia.etherscan.io/tx/0xd8c31273060281b4f0ef587cf64078ef2c988a9b1e1012441e28a560e8cb96b4
- `rangekeeper.eth` registered via the ENSv2 ETHRegistrar (commit-reveal, paid 8 Sepolia MockUSDC): [mintMockUsdc](https://sepolia.etherscan.io/tx/0xb8615a887f8fe4c11280e5d00aec1a98c9ddec27678d50e1f7787a43f2c24555), [approve](https://sepolia.etherscan.io/tx/0x2e1b5fbd0886e3668318d33f07c12bf0b9b76b23a0c13e0e40f05ddd5a3f7cc4), [commit](https://sepolia.etherscan.io/tx/0x6933080cc387f43252fa6958bef978fd6ec1338da52f626157a2bf72a075e87f), [register](https://sepolia.etherscan.io/tx/0x324367a4b50752b1ad5afbc50a3cea2e7a8e4e70c55cc7f47294d3a785d396fe)
- `keeper1.rangekeeper.eth` records written as resolver records (ENSv2 "subnames as resolver records"): https://sepolia.etherscan.io/tx/0x9b875a9c28fd3290c05cc3a9e66e728d96fd971baff312479ce129ee892387d4
- Resolved from code with viem through the ENSv2 Universal Resolver `0xeEeE…EeEe`: `{"address": "0x5Fd947F862829B993b5C32A8C90A9587F72b3bEe", "chain": "hedera-testnet", "pool": "0.0.9283328", "hcsTopic": "0.0.11735264", "limits": "{\"maxRebalancesPer24h\":3,\"minNetBenefitUsd\":0.5,\"askAboveUsd\":50}"}`

## Gotchas found (worth recording in FEEDBACK / README)

1. **Plain gRPC to Hedera nodes is blocked in our cloud sandbox.** Ports 50211/50212 don't get through. The Hiero SDK's gRPC-web `WebClient` (HTTPS :443) works but is only exported under the `browser` condition, so we import `lib/browser.js` by path ([`hcs.ts`](../agent/src/chains/hedera/hcs.ts)). Testnet node00's gRPC-web proxy returned 503, so we use node01 and node02.
2. **ethers v6 ignores `HTTPS_PROXY`**, so a small fetch shim ([`net.ts`](../agent/src/net.ts)) routes it through undici.
3. **SaucerSwap `collect(recipient = 0)` is not Uniswap's "keep in manager".** Hedera rejects the transfer with `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT` (code 184). The NPM is also *not associated* with testnet USDC `0.0.5449`, so "collect to NPM, then sweep" fails too. Fix: split collect by side. The non-HBAR token goes straight to the owner; the WHBAR side goes to the NPM, which calls `unwrapWHBAR` to the owner. The owner never needs a WHBAR association.
4. **Gas costs real testnet HBAR:** ~190 tinybar/gas, and Hedera bills at least 80% of the gas limit, so we use estimate +25% instead of the docs' fixed limits. S1–S3 used about 34 HBAR of the 110 (76 left), and most of the swap principal came back.
5. Mint also needs `factory.mintFee()` (tinycents, about $0.05) converted to HBAR with the mirror node exchange rate and added to `msg.value`, plus `refundETH` in the same multicall.
6. The SaucerSwap testnet REST endpoint `/v2/nfts/{account}/positions` returned `[]` for our position, so on-chain `NPM.positions()` is the source of truth.
7. docs.uniswap.org now redirects to developers.uniswap.org, so Uniswap addresses were verified on-chain instead.
