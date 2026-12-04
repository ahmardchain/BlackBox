# Build prompt (spec given to the AI coding assistant)

This is the spec/prompt the builder gave to Claude Code (Anthropic) on Dec 4, 2026. It is committed here as required by the ETHGlobal AI-usage rules.

---

Build "Rangekeeper", a solo entry for ETHGlobal Agentic Markets (async, Dec 3–10, 2026). New empty repo (Classic "From Scratch" track: all project code written after Dec 3, 18:00 Lagos; public libraries and starter kits are fine; say so in the README).
HARD DEADLINE: Sunday Dec 6, 2026, 12:00 pm EST (17:00 UTC, 18:00 Lagos). Late = rejected. Aim to submit by Dec 6, 09:00 EST.

ONE LINE An AI agent that manages your concentrated-liquidity position like a pro: it keeps it earning, moves it only when moving pays, and shows you whether you'd be better off just holding.

THE PROBLEM (real, cite in README)

* On Uniswap v3-style pools, ~49.5% of LPs had negative returns vs simply holding; in >80% of studied pools, impermanent loss wiped out fee income (Loesch et al., arXiv 2111.09192; Bancor-commissioned, say so).
* The neutral view (arXiv 2205.08904): LPing can pay, but only when managed. Once the price leaves your range you earn ZERO fees while loss vs holding keeps growing.
* Regular users set a range once and walk away. Pros rebalance constantly. SaucerSwap V2 on Hedera uses the same concentrated-liquidity design, so its users have the same problem.

PRIZES TO SELECT (max 3; pick exactly these)

1. Hedera: "Smartest DeFi Agent" ($4K/$2K/$1K). Requires: an AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet; public repo with README covering setup, architecture and HOW THE AGENT DECIDES; demo video ≤5 min showing a decision and the action. Extra points we target: reacts to live data; guardrails (spend limits / human approval for large moves); decision audit trail on HCS; agent identity (HCS-14 or ERC-8004 if time).
2. Uniswap Foundation: "Build with Uniswap" ($1.5K/$1K/$500). Requires: public open-source repo, FEEDBACK.md at repo root, and the Uniswap Developer Feedback Form (https://developers.uniswap.org/hackathon-feedback) submitted with the link to FEEDBACK.md. README must point to the exact contracts and lines of code of the integration.
3. ENS: "Best Integration of AI Agents with ENSv2" ($2K/$1.5K/$1K/$500). Requires: ENS clearly improves identity/discoverability (not cosmetic); names registered on Sepolia (or mainnet) and resolving; no hard-coded values; a LINK TO A WORKING LIVE DEMO (video alone does not qualify).

ETHGLOBAL RULES THAT BITE

* Commit small and often from the start (large single commits or missing history can disqualify).
* Document AI-tool use in the README (which files/parts were AI-assisted). If using a spec-driven workflow, commit the spec/prompt files (include this prompt as /docs/build-prompt.md).
* Demo video: 2–4 minutes, ≥720p, recorded on a computer, the builder's OWN VOICE. No AI voiceover, no music-plus-text, no speed-up. (I record it; you prepare the script and a clean demo path.)

WHAT IT DOES A keeper watches one LP position and, on a schedule and on price moves, makes one decision:

* HOLD: price still in range, or a short spike that is likely to revert.
* RECENTER: price has really moved; move the range only if expected fees over the next horizon exceed gas + the loss locked in by moving.
* WIDEN: volatility is rising; trade some fee rate for staying in range.
* EXIT: strong trend and fees can't keep up; withdraw to a single token. Every decision and its reasons are written to an HCS topic in plain words, with the numbers.

THE "VS JUST HOLDING" SCORE (the user-facing heart of the product) For each position, compute and show live:

* fees earned (claimed + uncollected), in USD
* loss vs holding: value of position now minus value of the tokens originally deposited at today's prices
* net = fees + (position value − hold value)
* one sentence: "Fees +$4.10, price moves −$6.30, so you'd be $2.20 better off just holding." Use real on-chain position data and a stated price source. No made-up numbers.

ARCHITECTURE

* /agent (TypeScript, Node): main loop. Reads pool + position state, computes features, decides, executes, logs.
* Decision engine = deterministic math first, LLM second.
   * Math: in-range check, distance to range edges, realized volatility (from pool price history / swaps), fee APR estimate from recent volume, cost of a rebalance (gas + swap fee + loss locked), expected fees over horizon H.
   * Rules produce candidate actions with scores. The LLM (Claude API) receives the features and candidates and writes the decision explanation and may choose among ALLOWED candidates only. It can never invent an action, change limits or exceed guardrails. If the LLM is down, fall back to the top-scored rule.
* Guardrails (in code AND config, shown in UI):
   * max rebalances per 24h
   * minimum expected net benefit before moving
   * max position size the agent may touch
   * "ask me" threshold: actions above X need human approval (approve button in UI)
   * EXIT if loss vs holding passes a user limit
   * the agent can only operate the user's position and send funds back to the owner, nothing else
* Chains:
   * Hedera testnet: SaucerSwap V2 (concentrated liquidity). Use the hedera-agent-kit (current version) and the validated hak-saucerswap-plugin (v2.1.x) where it covers what we need; otherwise call the SaucerSwapV2NonfungiblePositionManager contract directly (mint / increaseLiquidity / decreaseLiquidity / collect / burn). Get testnet IDs from docs.saucerswap.finance/developers/contracts and the testnet REST API test-api.saucerswap.finance. HCS topic for the decision log.
   * Ethereum Sepolia: Uniswap v3 (or v4 if quick) NonfungiblePositionManager. SAME decision engine, second chain adapter. This is the Uniswap integration; point to exact files/lines in README.
* ENS (Sepolia): register a parent name; each keeper gets a subname (e.g. keeper1.<parent>.eth) with text records: pool, chain, owner address, limits, HCS topic ID, status endpoint (ENSIP-26 agent text records if supported). The web app resolves keepers BY NAME (no hard-coded addresses). If ENSv2 tooling is not ready on Sepolia, use what docs.ens.domains/ensv2 says works today and explain.
* /web (Next.js, deployed on Vercel = the live demo link): enter or pick a keeper name → resolve via ENS → show position, range vs price chart, the "vs just holding" score, guardrails, decision log (from HCS mirror node), pending approvals.

STEP 1: SPIKE (first, then STOP and report to me) Use NEW testnet wallets only (Hedera testnet account from portal.hedera.com faucet; Sepolia wallet funded from a faucet). Never my main wallets. Never commit keys; .env.example only.

* S1 Hedera: on SaucerSwap V2 testnet, find a pool with two tokens we can get (HBAR + a testnet token; associate tokens). Mint a small position, read it back, collect fees, decrease liquidity. Report contract IDs used, tx links on HashScan, and whether the plugin or direct contract calls worked.
* S2 Move price: show we can push the testnet pool price out of our range with our own swaps (testnet liquidity is thin). This is how the demo shows "out of range"; we will SAY so in the video and README.
* S3 HCS: create topic, write a decision message, read it back from the mirror node.
* S4 Sepolia: mint/decrease a tiny Uniswap v3 position.
* S5 ENS: register/assign a Sepolia name with text records and resolve it from code. If S1 fails, stop and tell me (fallback: deploy our own minimal concentrated-liquidity pool on Hedera testnet is NOT acceptable as the main path; tell me first). If S4 or S5 fail, continue on Hedera and tell me which prize to swap.

BUILD ORDER

* Dec 4 (today): spike S1–S5, repo, README skeleton, commit.
* Dec 4 night: decision engine + score math with unit tests (fixtures: in range, out of range up/down, short spike, high-volatility trend). Hedera adapter end to end: decide → execute RECENTER on testnet → HCS log.
* Dec 5: guardrails + approvals, Sepolia adapter (Uniswap), ENS names + resolution, web dashboard deployed.
* Dec 6 early: README, FEEDBACK.md, demo script, final real runs with tx links. I record the video. Submit by 09:00 EST.

DEMO SCRIPT (2–4 min, for me to narrate)

1. 20s problem: half of LPs do worse than just holding; out-of-range = earning zero.
2. Open the dashboard by ENS name. Show a live testnet position on SaucerSwap V2 and its "vs just holding" score.
3. We push price out of range (say it's our own testnet swap). Fees stop. Agent decides RECENTER, shows the math, executes; HashScan tx; HCS log entry.
4. A short spike comes and reverts: agent decides HOLD and explains why moving would cost more than it earns.
5. A large move above the approval threshold waits for my approval; approve; executes.
6. Same keeper logic on Uniswap Sepolia (one decision, Etherscan tx).
7. Close: "Rangekeeper: your liquidity, managed like a pro, with the receipts."

README (in this order) One line; the problem with citations; demo video + live link; "For judges: start here" (open the live app, type keeper name, see real position/score/log, links to HashScan/HCS/Etherscan/ENS); how the agent decides (features, candidates, math, LLM's limited role, guardrails); architecture diagram; prize-by-prize mapping with exact files/lines (Uniswap!); what's real vs simulated (we move testnet price ourselves); AI-tool usage; setup; limits.

QUALITY / HONESTY

* Never fake a tx, price, fee, score or demo step. Every claimed action has a tx link.
* Tests for the score math and decision rules.
* Plain-words errors: token not associated, insufficient HBAR, pool not found, approval pending, guardrail blocked.
* Ask me before adding secrets, deploying, or anything that spends real (mainnet) money. Testnet only unless I say otherwise.
* Anything unfinished goes in Limits.
