# Blackbox

**An AI agent that manages your concentrated-liquidity position like a pro: it keeps it earning, moves it only when moving pays, and shows you whether you'd be better off just holding.**

![Blackbox landing page](docs/screenshots/landing.png)

Built solo for ETHGlobal Agentic Markets (Dec 3–10, 2026). Formerly named Rangekeeper (the repo and first log records still use that name in places).

## The problem

- On Uniswap v3-style pools, ~49.5% of LPs had negative returns vs simply holding, and in >80% of the pools studied, impermanent loss wiped out fee income. Source: Loesch, Hindman, Richardson, Welch, *Impermanent Loss in Uniswap v3* (arXiv:2111.09192). Note: this study was commissioned by Bancor.
- The neutral view (arXiv:2205.08904): providing liquidity can pay, but only when it's managed. Once the price leaves your range you earn **zero** fees, and your loss vs holding keeps growing.
- Regular users set a range once and walk away. Pros rebalance all the time. SaucerSwap V2 on Hedera uses the same concentrated-liquidity design, so its users have the same problem.

## Demo video and live link

- **Live app:** https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth
- **Demo video:** link added at submission (script: [`docs/demo-script.md`](docs/demo-script.md))
- **Decision log (Hedera Consensus Service):** https://hashscan.io/testnet/topic/0.0.11735558

## Screenshots

All taken from the app running on real testnet data (Dec 5, 2026). Every number, record and transaction in them links to Hedera or Sepolia in the live app.

**The Hedera keeper, found by its ENS name.** Its latest decision (an EXIT) comes with the reasons, the engine's figures, the "vs just holding" score and a chat that answers only from its records.

![Hedera keeper dashboard](docs/screenshots/dashboard-hedera.png)

**Guardrails and the decision log.** Moves above $50 waited for the owner ("Asked owner"). The owner approved one with a wallet transaction ("approved by the owner's wallet tx"). The keeper's own correction of a wrong record (HCS #30) is shown next to the record it corrects.

![Guardrails and decision log](docs/screenshots/decision-log.png)

**How it decided, step by step.** Open "Decided EXIT in 8 steps" and the dashboard replays the keeper's own record (HCS #32): what it observed, the score, which moves the rules allowed, the LLM's pick, the guardrail check, the approval step and the two SaucerSwap transactions.

![Decision reasoning trace](docs/screenshots/reasoning.png)

**The full view** (`/dashboard/full`): key figures, the price and range history, and the decision pipeline. It says plainly that the keeper exited #526 and is idle.

![Full dashboard view](docs/screenshots/full-view.png)

**The Uniswap v3 keeper on Sepolia.** Same engine, holding position #235353, which sits inside its widened range.

![Sepolia keeper dashboard](docs/screenshots/dashboard-sepolia.png)

**On a phone.** The same dashboard, with the feedback and wallet buttons.

<img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="320">

**ENS records, resolved live.** Pool, position, log topic, guardrails and the ENSIP-26 agent context all come from `keeper1.blackbox.eth`, not from the page.

![ENS records for keeper1.blackbox.eth](docs/screenshots/ens-records.png)

## For judges: start here

1. Open https://blackbox-keeper.vercel.app/dashboard. Type a keeper name in the **ENS** box (`keeper1.blackbox.eth` for Hedera, `keeper2.blackbox.eth` for Sepolia).
   The page resolves the name on Sepolia ENSv2 and gets the pool, position and log topic from its text records. Nothing about the keepers is hard-coded in the page.
2. You see the agent's latest decision and its reasons, replayed step by step from its HCS record. You also see the position value, the **"vs just holding"** score, price vs range, the guardrails and the decision log. Every figure links to the record or transaction it came from.
3. Ask the agent about its decisions in the chat box. It answers only from its own records and cites them (`HCS #n`). Any reply with a number that is not in the records is rejected. The live chat needs the Groq key set on Vercel.
4. Connect a wallet. The page tells you whether you own a keeper. Owners approve big moves with one wallet transaction; visitors can only watch.
5. The receipts:

| What | Link |
|---|---|
| Agent WIDEN on Hedera (owner-approved via CLI), position #520 → #521 | [withdraw](https://hashscan.io/testnet/transaction/0x64bfd7ff48f9b8593b7765efe359528248c1c435944f33fca8f14b7a683cf91c), [swap](https://hashscan.io/testnet/transaction/0x47c0d45c94838a90d859efb5d4c05c076ae6503f419df7b869f5d1961ad3a0d7), [mint](https://hashscan.io/testnet/transaction/0x39b0b6e094e0901138d87acd01622322012e8f4b6ec37d58303acfde85d60491), log HCS #4 |
| Agent EXIT on Hedera, approved by the owner's **wallet transaction** | [owner approval tx](https://hashscan.io/testnet/transaction/0xde31b8212cc510f80928dc53693aa9e8a44942ec250e34cffd6ec4feebe31f36), [withdraw #521](https://hashscan.io/testnet/transaction/0xaddf291d761cca763e5c168b6e218d1f18d977b5f22f5c625e07d101a97724ca), [swap to USDC](https://hashscan.io/testnet/transaction/0x205fda268ad0c11ed27729e7b0f1eea63bd559e03fc9905b69ff13a51570da49), [HCS #28](https://hashscan.io/testnet/transaction/0.0.11735189-1796466259-621819371) |
| Agent EXIT on Hedera, **on its own** (under the $50 ask-the-owner threshold) | [withdraw #526](https://hashscan.io/testnet/transaction/0xfc72a6c11066537464878a14edf82264d902e05743d3e081e2c460e5736315ca), [swap to USDC](https://hashscan.io/testnet/transaction/0x9d565a751d2e9845f7bf0abf5958b160acfad8928366ac0dd11802ef6bc5efbb), [HCS #32](https://hashscan.io/testnet/transaction/0.0.11735189-1796467084-379207619) |
| Agent WIDEN on Uniswap v3 Sepolia, #235348 → #235353 | [close](https://sepolia.etherscan.io/tx/0xf29aa3fd81b2eb33fbfa05c199fab426d0f68dbca55119b4f6b5e8083ef8f727), [swap](https://sepolia.etherscan.io/tx/0x41b08bfca52d88bade7ff0653bba4266bdd5677ec973fd685daf125194be59d9), [failed mint (out of gas)](https://sepolia.etherscan.io/tx/0x29a7ae6265fa4881a2260852b496795f6326caccf2a92bc7d0949cb2647a4082), [owner-run resume mint](https://sepolia.etherscan.io/tx/0x6affd0c85af3aabc8aeb64d0858298cc8dcd48939277afa3161a053a92830ad0), log HCS #12–13 |
| ENS: `blackbox.eth` registered on Sepolia ENSv2 | [register](https://sepolia.etherscan.io/tx/0xb60806839b949005b77e46bc279579e3dbf56a0becf652ccc6927a77fc98d40f), records: [keeper1](https://sepolia.etherscan.io/tx/0x33950e0294f2f9b9f8a5058f54314642f74688cc67fa16806ecfad3207577c4c), [keeper2](https://sepolia.etherscan.io/tx/0x83f1e69dde6ea4f0da2a7832681ea28b0e7a455e4e68855a9e74e8fb38353d38), [parent](https://sepolia.etherscan.io/tx/0x676e3758d0038b10097b64e9307570d542d1ebb7466b3784caf572ec6af8499a); keeper updates its own position record, e.g. [521 → 526](https://sepolia.etherscan.io/tx/0x65decd226f9c633d2675af98d4314e5ab909f052bebfaac04b5dbe8bb7cf799f) |
| Correction posted when the agent logged a wrong record | [HCS #30](https://hashscan.io/testnet/transaction/0.0.11735189-1796466419-115704985) corrects HCS #29 (see Limits) |

Spike transactions (first mint, price pushed out of range, first HCS message, first Uniswap mint, first ENSv2 name) are listed in [`docs/spike-report.md`](docs/spike-report.md).

## How the agent decides

Deterministic math first, the LLM second. The LLM can never invent an action, set an amount or change a limit.

1. **Observe** (live, every cycle): the pool tick and active liquidity; our position's range and liquidity; the pool's `Swap` events over the last 24 h (price history and volume, **with our own swaps excluded**); measured gas per step; prices. USDC = $1, and the volatile token is priced at the pool's own price. The source of each number is written into the record.
   Hedera: [`observe.ts`](agent/src/chains/hedera/observe.ts) · Sepolia: [`observe.ts`](agent/src/chains/evm/observe.ts)
2. **Features** ([`features.ts`](agent/src/engine/features.ts)): in range or not, distance to each edge, realized volatility over short and long windows, trend and its z-score, and our share of active liquidity. Fee rate = 24 h volume × fee tier × our share of active liquidity.
3. **Candidates** ([`decide.ts` L99](agent/src/engine/decide.ts#L99)): HOLD, RECENTER, WIDEN and EXIT are each valued over a 24 h horizon in three price scenarios: trend, +1σ and −1σ. The trend is trusted only when |z| > 1, and fully at |z| ≥ 3.
   - Expected value of each candidate = position value at the horizon + fees earned while in range − the cost of getting there (gas + pool fee on the part that must be swapped to the new ratio).
   - A move is **allowed** only if it beats HOLD by at least the owner's minimum net benefit and passes every guardrail.
4. **LLM** ([`llm.ts` L117](agent/src/engine/llm.ts#L117)):
   - When more than one action is allowed, the model gets the features and candidates and must choose **one of the allowed actions**, through a JSON schema whose enum is only those actions. It also writes the reason in plain words.
   - When only one action is allowed, the rules choose and the model only explains.
   - The engine's numbers are appended to every reason.
   - If the model fails or answers outside the schema, the keeper uses the top-scored rule and says so in the record.
   - Default backend: `openai/gpt-oss-120b` on Groq. The Anthropic API is optional.
5. **Guardrails**, in code and in the published config record:
   - At most 3 moves per 24 h.
   - Minimum expected net benefit $0.50.
   - The agent won't touch positions over $1000.
   - Moves above $50 (Hedera) or $500 (Sepolia) **wait for the owner**.
   - EXIT if it falls 15% behind holding.
   - Decisions expire after 10 minutes.
   - The executor can only close and reopen the owner's own position and send funds to the owner.

   [`guard.ts`](agent/src/keeper/guard.ts) re-checks everything right before execution. On Hedera, the same check runs as a Hedera Agent Kit policy ([`kit.ts` L68](agent/src/chains/hedera/kit.ts#L68)).
6. **Act and log:** execute through the chain adapter, then write the record to HCS: action, status, the numbers and their sources, the score, tx hashes, and who approved. HOLDs are logged at most once an hour.
7. **The "vs just holding" score** ([`score.ts` L42](agent/src/engine/score.ts#L42)):
   - fees earned (collected + uncollected)
   - plus (position value now − value of the originally deposited tokens at today's prices)
   - minus gas and swap costs

   It is shown as one sentence, e.g. "Fees +$0.23, price moves −$0.57, gas and swap costs −$0.10, so you'd be $0.44 better off just holding."

**Owner approvals:** any browser, no keys on the server. The owner's wallet sends a 0-value transaction to itself whose data is the exact approval text, naming the decision, action, position, keeper and log topic. The keeper watches for that transaction (Hedera through the mirror node, Sepolia by scanning blocks), checks the sender is the owner and the text matches the open request exactly, then runs the move and cites the transaction in its record.
Code: [`inbox.ts`](agent/src/keeper/inbox.ts), [`approvals.ts`](agent/src/keeper/approvals.ts), [`OwnerApproval.tsx`](web/components/agent/OwnerApproval.tsx). The CLI (`npm run keeper -- approve <id>`) and an EIP-191 signature to the keeper's local endpoint also work.

## Architecture

```
                      Sepolia ENSv2                       Hedera testnet
                 blackbox.eth ─ keeper1/keeper2      HCS topic 0.0.11735558 (decision log)
                    ▲ text records    ▲ position sync        ▲ records          │ mirror node
                    │                 │                      │                  ▼
  ┌──────── web (Next.js on Vercel) ──┼──────────┐   ┌───────┴───────── agent (Node, TypeScript) ──────────────┐
  │ resolve keepers by ENS name       │          │   │ observe → features → candidates → LLM picks/explains     │
  │ feed: HCS records + live pool tick│          │   │ → guardrails → execute → log                             │
  │ dashboard, chat (Groq, cites HCS) │          │   │  Hedera: SaucerSwap V2 NPM + router (ethers, Hashio RPC),│
  │ wallet: connect, owner approval tx├──────────┼──►│          Hedera Agent Kit tool/policy/hook, HCS via SDK  │
  └───────────────────────────────────┘ owner tx │   │  Sepolia: Uniswap v3 NPM + SwapRouter02 (ethers)         │
                                    (inbox scan) │   │  approval inbox: owner's self-sent tx                    │
                                                 └───┤  ENS: keeps blackbox.position in sync                     │
                                                     └──────────────────────────────────────────────────────────┘
```

- `agent/src/engine/`: chain-agnostic math (`clmath`, `features`, `decide`, `score`) and the LLM step (`llm`).
- `agent/src/chains/hedera/`: SaucerSwap V2 client, observer, executor, Agent Kit plugin, HCS.
- `agent/src/chains/evm/`: the Uniswap v3 client, observer, executor and ledger.
- `agent/src/keeper/`: the cycle per chain, approvals, the inbox and the guard.
- `agent/src/ens/`: ENSv2 client, records and sync.
- `agent/scripts/`: CLIs: `keeper`, `keeper-sepolia`, `ens`, `approve-onchain`, `note`, plus the spike scripts.
- `web/`: the dashboard. `lib/feed.ts` reads HCS (joining chunked messages), `lib/ens.ts` resolves keepers, `lib/wallet.tsx` handles wallets, and `app/api/chat` serves the chat.

## Prize-by-prize mapping

### Hedera: Smartest DeFi Agent

- **AI agent decides and executes DeFi actions on Hedera testnet:** WIDEN and two EXITs on SaucerSwap V2 (links above). Executor: [`execute.ts`](agent/src/chains/hedera/execute.ts): `moveRange` [L87](agent/src/chains/hedera/execute.ts#L87), `exit` [L134](agent/src/chains/hedera/execute.ts#L134). Calls go straight to the SaucerSwap V2 NonfungiblePositionManager and router ([`saucerswap.ts`](agent/src/chains/hedera/saucerswap.ts): `mintWithHbar` L156, `decreaseAndCollect` L220).
- **Hedera Agent Kit:** execution is a `BaseTool` (`ExecuteDecisionTool`, [kit.ts L31](agent/src/chains/hedera/kit.ts#L31)), with a guardrail `AbstractPolicy` ([L68](agent/src/chains/hedera/kit.ts#L68)) and an HCS logging `AbstractHook` ([L129](agent/src/chains/hedera/kit.ts#L129)).
- **Reacts to live data:** the pool's swap logs and tick, measured gas, the mirror node exchange rate and `factory.mintFee()`.
- **Guardrails and human approval:** see above. Approvals are on-chain transactions from the owner's wallet.
- **Audit trail on HCS:** every move, request, block, approval and correction is on topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558). The topic's submit key is the keeper's key, so only the keeper can write to it.
- **Agent identity:** the ENS name (below). Its records point to the HCS topic and owner, and every HCS record names the agent.

### Uniswap Foundation: Build with Uniswap

The same engine drives a Uniswap v3 position on Sepolia. Contracts (Sepolia):

- NonfungiblePositionManager `0x1238536071E1c677A632429e3655c799b22cDA52`
- SwapRouter02 `0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E`
- Factory `0x0227628f3F023bb0B980b67D528571c95c6DaC1c`
- Pool USDC/WETH 0.05% `0x3289680dD4d6C10bb19b899729cda5eEF58AEfF1`

| File / lines | What it does with Uniswap |
|---|---|
| [`agent/src/chains/evm/uniswapv3.ts` L5–12](agent/src/chains/evm/uniswapv3.ts#L5-L12) | Sepolia addresses (verified on-chain via `npm.factory()`) |
| [`uniswapv3.ts` L60–67](agent/src/chains/evm/uniswapv3.ts#L60-L67) | `factory.getPool`; pool `slot0`, `liquidity`, `tickSpacing` |
| [`uniswapv3.ts` L76–80](agent/src/chains/evm/uniswapv3.ts#L76-L80) | Swap to the new range's ratio with SwapRouter02 `exactInputSingle` |
| [`uniswapv3.ts` L81–89](agent/src/chains/evm/uniswapv3.ts#L81-L89) | `NonfungiblePositionManager.mint` |
| [`uniswapv3.ts` L94–111](agent/src/chains/evm/uniswapv3.ts#L94-L111) | NPM `multicall`: `decreaseLiquidity` + `collect` (+ `burn` to close in one tx) |
| [`uniswapv3.ts` L113–117](agent/src/chains/evm/uniswapv3.ts#L113-L117) | Exact uncollected fees with a static `collect` call |
| [`agent/src/chains/evm/observe.ts` L33–99](agent/src/chains/evm/observe.ts#L33-L99) | Pool `Swap` events (price history and volume, our own swaps excluded), live tick, measured gas |
| [`agent/src/chains/evm/ledger.ts` L16–34](agent/src/chains/evm/ledger.ts#L16-L34) | NPM `IncreaseLiquidity`, `DecreaseLiquidity` and `Collect` events, used for the "vs holding" score |
| [`agent/src/chains/evm/execute.ts` L76–125, L128–136](agent/src/chains/evm/execute.ts#L76-L136) | RECENTER/WIDEN (close, ratio swap, mint with retry) and EXIT |
| [`agent/src/keeper/uniswap.ts` L110–149](agent/src/keeper/uniswap.ts#L110-L149) | One keeper cycle on Sepolia, logged to the same HCS topic |
| [`agent/src/keeper/inbox.ts` L31–42](agent/src/keeper/inbox.ts#L31-L42) | Owner approval found by scanning Sepolia blocks |

Developer feedback: [`FEEDBACK.md`](FEEDBACK.md).

### ENS: Best Integration of AI Agents with ENSv2

- **Names on Sepolia ENSv2, resolving:**
  - `blackbox.eth` (registered through the ENSv2 ETHRegistrar).
  - `keeper1.blackbox.eth` (Hedera keeper) and `keeper2.blackbox.eth` (Sepolia keeper), written as resolver records of the parent on a Permissioned Resolver `0xD559…9AE2`.
  - Proof: [`docs/ens.json`](docs/ens.json).
- **ENS does the work:**
  - The dashboard has no keeper data of its own. It reads `blackbox.keepers` on the parent, resolves each name (address = the owner; `blackbox.pool`, `.position`, `.hcsTopic`, `.chain`, `.guardrails`) and loads the decision log from the topic named there.
  - Any name can be typed in. A name without `blackbox.chain` is reported as not being a keeper.
  - The wallet badge says **Owner** when the connected address is a keeper name's ETH address, and only that address can approve.
  - Code: [`web/lib/ens.ts` L27–55](web/lib/ens.ts#L27-L55), [`web/lib/feed.ts`](web/lib/feed.ts) (`loadFeed`).
- **ENSIP-26 agent records:** `agent-context` (what the agent is, its rules and limits) and `agent-endpoint[web]` (its dashboard).
- **The agent keeps its own record true:** after each cycle the keeper compares `blackbox.position` with its live position and rewrites it if they differ ([`agent/src/ens/sync.ts` L19](agent/src/ens/sync.ts#L19); e.g. [521 → 526](https://sepolia.etherscan.io/tx/0x65decd226f9c633d2675af98d4314e5ab909f052bebfaac04b5dbe8bb7cf799f)).
- **Values come from the keeper's state and its config record on HCS, never typed in:** [`agent/src/ens/records.ts`](agent/src/ens/records.ts), [`agent/scripts/ens.ts`](agent/scripts/ens.ts) (`register`, `sync`, `show`), and the ENSv2 client [`agent/src/ens/ensv2.ts`](agent/src/ens/ensv2.ts).
- **Live demo:** https://blackbox-keeper.vercel.app/dashboard?keeper=keeper2.blackbox.eth

## What's real vs simulated

- Every transaction, price, fee, score and log entry shown is real testnet data with a link. Nothing on the dashboard is simulated.
- **Testnet pools are thin.** During the spike we pushed the SaucerSwap testnet price out of our range with our own swaps ([S2 in the spike report](docs/spike-report.md)). Our own swaps are excluded from the volume the agent uses for fee estimates.
- The Sepolia USDC/WETH pool prices WETH at about $46.7k. That is the testnet pool's own price, not real ETH, and the dashboard says so.
- The agent's EXIT decisions come from its trend model over the last 24 h of pool prices. They are forecasts, labelled as expected values, and not guaranteed gains.

## AI-tool usage

- **Tool:** this project was built with **Claude Code** (Anthropic) as the coding assistant. The builder set the product, the prize targets, the rules and the review. Claude Code wrote most of the code and docs from that spec, ran the testnet transactions on new testnet wallets, and verified results.
- **Spec:** [`docs/build-prompt.md`](docs/build-prompt.md). The history is in small commits.
- **AI-assisted:** effectively all files in `agent/` (engine, chain adapters, keeper, ENS, scripts, tests) and `web/` (dashboard, feed, chat API, wallet), plus `README.md`, `FEEDBACK.md`, `docs/`.
- **The product's own AI:** the keeper's runtime LLM is `openai/gpt-oss-120b` on Groq (optional Anthropic API). It picks among allowed actions and writes the plain-words reasons. The dashboard chat uses the same model, constrained to the HCS records.
- **Third-party UI code (credited in each file and in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)):**
  - The dashboard's styles and some building blocks come from the [Corbel template by Code and Chill](https://21st.dev/@codeandchill/components/corbel-sales-dashboard), found on 21st.dev, where it's listed as MIT. They're copied unchanged into [`web/components/ui/corbel.tsx`](web/components/ui/corbel.tsx), and the gauge and stat tiles in `web/components/keeper/parts.tsx` are adapted from it. Corbel's demo shop and its sample data are not included.
  - The animated border on approval cards is Magic UI's [Border Beam](https://github.com/magicuidesign/magicui) (MIT): [`web/components/ui/border-beam.tsx`](web/components/ui/border-beam.tsx).
  - The agent orb, thinking trace, chat, wallet button, approval flow and all data code are Blackbox's own, some styled after AI components on 21st.dev.

## "From Scratch" track

All project code in this repo was written after Dec 3, 2026, 18:00 Lagos. The exceptions are the third-party UI pieces listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md): Corbel's styles and building blocks, and Magic UI's Border Beam, both MIT. We use public libraries (listed in each `package.json`) and no starter kits beyond those.

## Business model, go-to-market and roadmap

The full plan, with a Lean Canvas, is in [`docs/business.md`](docs/business.md). These are plans, not traction. Nobody outside the team has used Blackbox yet. Feedback is collected in public as [GitHub issues labelled `feedback`](https://github.com/ahmardchain/BlackBox/issues?q=label%3Afeedback) (the "Give feedback" button on the dashboard); see [`docs/validation.md`](docs/validation.md).

- **Who it's for:** SaucerSwap V2 LPs on Hedera first, then Uniswap LPs on L2s, then wallets and DEXs that embed it.
- **How it earns:** a performance fee only on gains **vs just holding** (proposed 10%), plus a free tier for one position. The agent earns only when it beats doing nothing.
- **Go-to-market:** testnet feedback from SaucerSwap LPs → invite-only Hedera mainnet beta with small caps → a "Managed by Blackbox" option in DEX and wallet flows.
- **Feedback cycles:** user sessions, expected vs realized results for every logged decision, and approval rates from the HCS log.
- **Next:** Scheduled Transactions for approvals, separate owner and keeper keys, slippage bounds on mint and decrease, HashPack, then a mainnet beta.

## Network impact on Hedera

These are estimates from what the testnet keepers actually did, not forecasts of adoption.

**Measured on testnet:**
- The HCS topic got 32 messages in 12.5 hours from two keepers, about 30 per keeper per day.
- A HOLD is re-logged at most once an hour.
- Moves cost a few transactions each, plus one HCS record:
  - WIDEN: 3 transactions (close, swap, mint).
  - EXIT: 2 transactions.
  - An owner approval: 1 owner transaction, plus the request and approval records on HCS.

**Per 1,000 managed positions (estimate):**
- About 30,000 HCS messages a day (about 0.35 TPS on average) from decision logging alone.
- Each rebalance adds 2–3 contract transactions on SaucerSwap.
- Move frequency depends on the market. On thin testnet pools we saw 3 moves in about a day, which is not a fair basis for mainnet.

**Accounts and onboarding (plan):**
- Each new user means:
  - a Hedera ECDSA account (EVM-compatible, so the dashboard's browser wallet works);
  - token associations for the pair (e.g. USDC) and the SaucerSwap LP NFT;
  - in the roadmap, a separate keeper account per owner with a spending allowance.
- Onboarding: connect a wallet (HashPack planned) → pick a position → set guardrails → the keeper adopts it and creates its log.
- Each keeper also gets an ENS name that links to its public HCS log, which can bring Ethereum users to Hedera.

## Setup

Requires Node 22+. Use **new testnet wallets only**: a Hedera testnet ECDSA account from the portal.hedera.com faucet, and a Sepolia wallet with a little ETH.

```bash
npm install
cp .env.example .env       # fill in HEDERA_PRIVATE_KEY, SEPOLIA_PRIVATE_KEY, GROQ_API_KEY (optional)
npm test                   # 41 tests: math, score, decisions, guardrails, LLM schema, approvals, inbox, HCS records
```

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the agent typecheck and tests and the web typecheck and build on every push.

Run the keepers (from `agent/`):

```bash
cd agent
npm run keeper -- adopt <SaucerSwap V2 position serial>                # creates the HCS topic if RK_HCS_TOPIC is empty
npm run keeper -- loop 60                                              # Hedera keeper, plus control endpoint on :8787
npm run keeper:sepolia -- adopt <Uniswap v3 tokenId> <pool>
RK_ASK_ABOVE_USD=500 npm run keeper:sepolia -- loop 120
npm run ens -- register && npm run ens -- sync                         # ENS parent + keeper records from state and HCS
npm run keeper -- approve <decisionId>                                 # owner approval from the CLI
npm run approve:onchain                                                # or as an owner wallet tx (what the dashboard sends)
```

The web app runs from `web/`: `npm run dev`. On Vercel, set the root directory to `web` and add `GROQ_API_KEY` for the chat. Everything else comes from ENS and the Hedera mirror node.

## Limits

Honest list of what isn't done or isn't perfect:

**Decisions and execution**
- **RECENTER has not been executed by the agent on a live decision.** The executor code path is shared with WIDEN, which has run on both chains. RECENTER only ran in owner-run executor tests. The "short spike, then HOLD" case is covered by unit-test fixtures, not a live run.
- **The keeper logged one wrong record.** After the first EXIT it kept cycling on the empty position and logged a HOLD (HCS #29) saying the position "keeps earning fees". We fixed it (the keeper now goes idle after an EXIT) and posted a public correction (HCS #30), which the dashboard and chat show.
- **The Hedera keeper is idle.** Its second position (#526) was exited by the agent itself on its first cycle (the downtrend signal). We did not mint again just to have it exited again. It resumes when the owner adopts a new position.
- **One Sepolia move needed the owner.** The WIDEN's mint ran out of gas after the close and swap. The owner finished it with `resume` (same range; logged in HCS #13). Since then the executor uses 30% gas headroom and retries a mint once.
- **Fees partly from our own swaps.** Some fees in the score come from our own test swaps in thin testnet pools. Volume used for *forecasts* excludes our swaps; the score counts all fees actually collected.
- **Mint and decrease minimums are 0.** The ratio swaps have a 1% min-out bound, but the liquidity mint and decrease calls set their amount minimums to 0. They rely on small sizes and the guard re-checking the decision just before execution. Mainnet would need bounds there too.
- **A small token leftover.** The ratio swap before a mint can leave a small leftover of one token in the wallet.
- **Emptied Hedera position NFTs are not burned.** They stay in the owner's account. On Sepolia the close step burns them.

**Approvals and guardrails**
- **The owner and the keeper are one account on Hedera.** On Hedera the owner and the keeper are the same account (0.0.11735189). Approval still requires a transaction from that account carrying the exact text, but the keys are not separated. On Sepolia they are also the same wallet.
- **There is no "decline" button.** Ignoring a request lets it expire after 10 minutes. The keeper re-asks while the move still looks worth it.
- **The Sepolia ask-above threshold is $500** (vs $50 on Hedera), so the Sepolia keeper acts alone within its other guardrails. The Sepolia approval inbox scans blocks over a public RPC, so a slow RPC delays approvals.

**ENS and identity**
- **The ENS position record syncs only while the keeper loop runs.** After an EXIT, `blackbox.position` keeps the last (now empty) position number.
- **Old records use the old name.** Records before the rename are tagged `rangekeeper/1` and name the agent `keeper1.rangekeeper.eth`. Readers accept both, and the spike name `rangekeeper.eth` still exists.

**Infrastructure**
- **The keepers run on the builder's machine or cloud container.** They stop when it sleeps. The dashboard shows "Paused" when the latest record is over 2 hours old.

**Chat and claims**
- **The chat can still mislead.** It rejects replies with numbers not found in the records, but it cannot catch every misleading sentence.
- **The problem statement's figures come from the cited papers.** We did not re-verify them.
