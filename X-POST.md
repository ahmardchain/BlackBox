# X post drafts

Three drafts for the launch post. Attach the demo video, or `docs/screenshots/dashboard-hedera.png` as the image. Paste the YouTube link where it says `<video>`.

**Handles:** `@hedera`, `@SaucerSwapLabs`, `@Uniswap` and `@ensdomains` were looked up and are the official accounts. Check `@ETHGlobal` and `@UniswapFND` (Uniswap Foundation) on X before posting; they were not confirmed.

## Draft 1: the main post (thread)

**1/**
Most Uniswap-style LPs set a range once and walk away. When the price leaves it, they earn nothing.

I built Blackbox for @ETHGlobal Agentic Markets: an AI agent that manages your concentrated-liquidity position like a pro, and logs every decision on @hedera.

<video>

**2/**
Every cycle it values HOLD, RECENTER, WIDEN and EXIT over the next 24 h.

A move is allowed only if it beats holding after gas and swap costs. The LLM can only pick among moves the math allowed. It can't invent a move or an amount.

**3/**
Big moves wait for the owner, who approves with one wallet transaction. No keys on any server.

Every decision, approval and correction is a public record on Hedera Consensus Service.

**4/**
Live on testnet:
• @SaucerSwapLabs V2 on Hedera: a WIDEN and two EXITs, one approved by the owner's wallet tx
• @Uniswap v3 on Sepolia: a WIDEN
• Each keeper is an @ensdomains name (keeper1.blackbox.eth), and the dashboard finds everything from its ENS records

**5/**
It also shows an honest "vs just holding" score, even when the answer is "you'd be better off holding".

Try it, no wallet needed:
https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth

Code: https://github.com/ahmardchain/BlackBox

## Draft 2: single post

An AI agent that manages your concentrated-liquidity LP position, with the receipts.

• Moves only when moving beats holding after costs
• Asks you before big moves (one wallet tx)
• Every decision on @hedera HCS
• Runs on @SaucerSwapLabs and @Uniswap v3, found by its @ensdomains name

Built for @ETHGlobal Agentic Markets 👇
https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth

## Draft 3: short, the "flight recorder" angle

A black box is a flight recorder.

Blackbox is an AI LP keeper that records every decision it makes on @hedera, including the ones it got wrong, with a public correction.

Testnet demo, no wallet needed: https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth

<video>
