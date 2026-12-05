# Uniswap developer feedback

From building Blackbox: an AI keeper that manages a Uniswap v3 LP position on Sepolia, with the same engine also running on SaucerSwap V2, a v3 fork on Hedera. Everything below happened during this build. The transactions are linked.

## What worked well

- **NonfungiblePositionManager `multicall`.** Closing a position in one transaction (`decreaseLiquidity` + `collect` + `burn`) is clean and cheap ([`uniswapv3.ts` L103–111](agent/src/chains/evm/uniswapv3.ts#L103-L111)). It made the agent's "close, swap to the new ratio, mint" sequence easy to reason about and to log.
- **A static `collect` as the owner gives exact uncollected fees** ([L113–117](agent/src/chains/evm/uniswapv3.ts#L113-L117)). It's the most reliable way we found to value a position's fees without re-implementing fee-growth math. It deserves a prominent place in the docs: many LP tools get this wrong.
- **Events are enough to build an honest P&L.** The NPM's `IncreaseLiquidity`, `DecreaseLiquidity` and `Collect` events, plus the pool's `Swap` events, gave us a full "vs just holding" score and realized-volatility inputs with no indexer ([`ledger.ts`](agent/src/chains/evm/ledger.ts), [`observe.ts`](agent/src/chains/evm/observe.ts)).
- **The v3 design ports across chains.** The same tick math, range logic and decision engine ran unchanged on SaucerSwap V2 (a v3 fork on Hedera). That shows how good the v3 interfaces are as a de-facto standard for concentrated liquidity.

## Friction we hit

1. **Finding the Sepolia deployment addresses took detours.**
   - docs.uniswap.org now redirects to developers.uniswap.org, and we couldn't quickly find a single current page listing v3 Sepolia addresses (NPM, SwapRouter02, Factory, QuoterV2).
   - We verified them on-chain instead (`npm.factory()`).
   - Suggestion: one "testnet addresses" table per version, linked from the hackathon page.
2. **`mint` gas estimates can be too low when the range initialises new ticks.**
   - One of our agent's mints ran out of gas after the close and swap had already succeeded, leaving the owner's tokens in the wallet: [0x29a7ae…](https://sepolia.etherscan.io/tx/0x29a7ae6265fa4881a2260852b496795f6326caccf2a92bc7d0949cb2647a4082).
   - We now add 30% headroom and retry once, and the owner had to finish that move manually ([resume mint](https://sepolia.etherscan.io/tx/0x6affd0c85af3aabc8aeb64d0858298cc8dcd48939277afa3161a053a92830ad0)).
   - A documented note on tick-initialisation gas, or recommended headroom for `mint`, would save agent builders from half-finished rebalances.
3. **Sepolia pools are thin and mispriced.**
   - The USDC/WETH 0.05% pool prices WETH at about $46.7k. Volume is mostly bots and testers, so fee forecasts and "vs holding" numbers are hard to demo meaningfully.
   - A small set of officially seeded, arbitraged testnet pools (or a published list of "healthy" ones) would help hackathon demos a lot.
4. **No testnet price or volume source.**
   - There's no Sepolia subgraph or API we could rely on for pool volume or prices, so we read `Swap` events with `eth_getLogs`.
   - Public RPCs cap log ranges, so we chunk by 10,000 blocks. It works, but an official lightweight endpoint (or a documented subgraph for Sepolia) would make agent integrations faster.
5. **No ready-made "rebalance" helper.**
   - Every LP manager needs: close the position, swap to the new range's ratio, mint.
   - Getting the swap amount right means solving for the target ratio at the current price and accounting for the pool fee and leftovers.
   - A reference implementation or SDK helper ("amount to swap to enter range [a, b] with these balances") would remove the most error-prone part.
6. **v4 for agents: we stayed on v3.**
   - With two days left, v3's NPM was the safer path, so we didn't try v4 hooks.
   - A short "v3 LP manager → v4" migration guide (positions, fee collection, PositionManager actions) would make v4 the default choice for projects like this.

## Fork note (for ecosystem awareness)

SaucerSwap V2 (Hedera) follows the v3 interfaces closely, but a few semantics differ on Hedera:
- `collect(recipient = 0)` isn't "keep in manager".
- Native HBAR is unwrapped through the NPM.
- Token associations are required.
- The mint fee is paid in `msg.value`.

Code that assumes exact v3 behaviour breaks in small ways. Details are in [`docs/spike-report.md`](docs/spike-report.md#gotchas-found-worth-recording-in-feedback--readme).
