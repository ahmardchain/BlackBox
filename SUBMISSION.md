# ETHGlobal submission: Blackbox

Text for the ETHGlobal Agentic Markets project form, in the form's order. Every claim here is backed by a link in the [README](README.md). Placeholders in _italics_ are filled in by the builder before submitting.

## Project name

Blackbox

## Category / track

Classic, "From Scratch". Built solo.

## Short description (≤ 100 characters)

An AI agent that manages your concentrated-liquidity LP position, with every decision recorded on Hedera.

## Description

Most people who provide liquidity on Uniswap-style pools set a price range once and walk away. When the price leaves the range they earn zero fees, and about half of Uniswap v3 LPs did worse than simply holding their tokens (Loesch et al., arXiv:2111.09192, a Bancor-commissioned study).

Blackbox is an AI keeper that manages one concentrated-liquidity position for its owner. Every cycle it reads the pool, the position and the last 24 h of swaps, then values HOLD, RECENTER, WIDEN and EXIT in three price scenarios. A move is allowed only if it beats holding by the owner's minimum after gas and swap costs and passes every guardrail. An LLM picks among the allowed moves and explains the choice in plain words. It can never add a move, set an amount or change a limit.

The owner sets the guardrails. Moves above a threshold wait for the owner, who approves with one wallet transaction from the dashboard, with no keys on any server. Every decision, request, approval and correction is a public record on a Hedera Consensus Service topic that only the keeper can write. Each keeper is an ENS name on Sepolia ENSv2, and the dashboard finds its pool, position and log from ENS records alone. The dashboard also shows an honest "vs just holding" score, even when the answer is "you'd be better off holding", and a chat that answers questions only from the keeper's records.

It runs live on Hedera testnet (SaucerSwap V2) and on Sepolia (Uniswap v3). The agent executed a WIDEN and two EXITs on Hedera (one approved by the owner's wallet transaction, one on its own) and a WIDEN on Uniswap v3. Every one is linked in the README.

## How it's made

- **Agent:** TypeScript on Node. A chain-agnostic engine (concentrated-liquidity math, features, scenario-valued candidates, the "vs just holding" score) with 41 vitest tests, plus two chain adapters.
- **Hedera:** direct calls to the SaucerSwap V2 NonfungiblePositionManager and router over Hashio JSON-RPC. Execution is a Hedera Agent Kit tool, with a guardrail policy and an HCS logging hook. Decisions are written to HCS with the Hiero SDK and read back through the mirror node, joining chunked messages.
- **Uniswap:** the same engine drives a Uniswap v3 position on Sepolia through the NonfungiblePositionManager (mint, multicall decrease + collect + burn) and SwapRouter02 for the ratio swap. The README points to the exact lines.
- **ENS:** `blackbox.eth`, `keeper1.blackbox.eth` and `keeper2.blackbox.eth` on Sepolia ENSv2, with `blackbox.*` text records and ENSIP-26 agent records, written with viem. The keeper rewrites its own `blackbox.position` record when the position changes.
- **LLM:** `openai/gpt-oss-120b` on Groq, constrained by a JSON schema whose enum holds only the allowed actions. If the model fails, the rules' pick is used and the record says so. The engine's numbers are appended to every reason; the model writes words only.
- **Approvals:** the owner's wallet sends a 0-value transaction to itself carrying the exact approval text. The keeper finds it (mirror node on Hedera, block scan on Sepolia), checks the sender and the text, then executes.
- **Web:** Next.js 16 on Vercel. The chat rejects any reply containing a number that is not in the records.
- **Hacky bit worth noting:** the SaucerSwap testnet pool is thin, so the keeper excludes its own swaps from the volume it uses for fee forecasts.
- **AI tools:** built with Claude Code from a committed spec ([`docs/build-prompt.md`](docs/build-prompt.md)). Details and third-party UI credits are in the README.

## Links

| Field | Value |
|---|---|
| GitHub repo | https://github.com/ahmardchain/BlackBox |
| Live demo | https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth (Hedera) · https://blackbox-keeper.vercel.app/dashboard?keeper=keeper2.blackbox.eth (Sepolia) |
| Demo video | _YouTube link, added after recording (script: [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md))_ |
| X post | _Link, added after posting (drafts: [`X-POST.md`](X-POST.md))_ |
| HCS decision log | https://hashscan.io/testnet/topic/0.0.11735558 |
| Uniswap feedback | [`FEEDBACK.md`](FEEDBACK.md) (plus the Uniswap Developer Feedback Form, submitted by the builder) |

## Tech used

TypeScript, Node.js, Hedera (HCS, Hiero SDK, Hedera Agent Kit, mirror node, Hashio JSON-RPC), SaucerSwap V2, Uniswap v3, ENSv2 (Sepolia), ethers, viem, Groq (`openai/gpt-oss-120b`), Next.js, React, Tailwind CSS, Vercel, vitest, GitHub Actions.

## Prizes applied for

1. **Hedera:** Smartest DeFi Agent. See [How Hedera is used](README.md#-how-hedera-is-used).
2. **Uniswap Foundation:** Build with Uniswap. See [How Uniswap is used](README.md#-how-uniswap-is-used).
3. **ENS:** Best Integration of AI Agents with ENSv2. See [How ENS is used](README.md#-how-ens-is-used).

## Before submitting (builder checklist)

- [ ] Record the demo video (2–4 min, own voice) and paste the YouTube link here and in the README.
- [ ] Replace `docs/demo-thumbnail.jpg` with a frame from the video if wanted.
- [ ] Post on X and paste the link.
- [ ] Submit the Uniswap Developer Feedback Form with the link to `FEEDBACK.md`.
- [ ] Make sure the repo is public.
