<div align="center">

<img src="docs/logo.svg" alt="Blackbox" width="520">

### **An AI agent that manages your concentrated-liquidity position like a pro**

It keeps your position earning, moves it only when moving pays, and shows you whether you'd be better off just holding.

*A black box is a flight recorder. Every decision this agent makes is recorded on Hedera.*

[![Live App](https://img.shields.io/badge/Live_App-blackbox--keeper.vercel.app-111111?style=for-the-badge&logo=vercel&logoColor=white)](https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth)
[![Demo Video](https://img.shields.io/badge/Demo_Video-coming_soon-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](#-demo)
[![X](https://img.shields.io/badge/X-@ahmardchain-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/ahmardchain)

[![CI](https://github.com/ahmardchain/BlackBox/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmardchain/BlackBox/actions/workflows/ci.yml)
[![Hedera](https://img.shields.io/badge/Hedera-testnet-222222?style=flat-square&logo=hedera&logoColor=white)](https://hashscan.io/testnet/topic/0.0.11735558)
[![SaucerSwap V2](https://img.shields.io/badge/SaucerSwap-V2-2f6b4f?style=flat-square)](https://docs.saucerswap.finance)
[![Uniswap v3](https://img.shields.io/badge/Uniswap-v3-FF007A?style=flat-square&logo=uniswap&logoColor=white)](https://sepolia.etherscan.io/address/0x1238536071E1c677A632429e3655c799b22cDA52)
[![ENSv2](https://img.shields.io/badge/ENS-v2_Sepolia-5298FF?style=flat-square&logo=ethereum&logoColor=white)](#-how-ens-is-used)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Groq](https://img.shields.io/badge/Groq-gpt--oss--120b-F55036?style=flat-square)](https://groq.com)

</div>

| | |
|---|---|
| **Live demo** | Hedera keeper: https://blackbox-keeper.vercel.app/dashboard?keeper=keeper1.blackbox.eth <br> Sepolia keeper: https://blackbox-keeper.vercel.app/dashboard?keeper=keeper2.blackbox.eth |
| **Demo video** | _Link added after recording_ (script: [`docs/demo-script.md`](docs/demo-script.md)) |
| **X post** | _Link added after posting_ (drafts: [`X-POST.md`](X-POST.md)) |
| **Source** | https://github.com/ahmardchain/BlackBox |
| **Decision log (HCS)** | Topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558) on Hedera testnet |
| **Networks** | Hedera testnet (SaucerSwap V2); Ethereum Sepolia, chain id 11155111 (Uniswap v3, ENSv2) |
| **Stack** | TypeScript, Node, Hedera SDK + Hedera Agent Kit, ethers, viem, Next.js on Vercel, Groq (`openai/gpt-oss-120b`) |

**Hackathon:** [ETHGlobal](https://ethglobal.com/events) Agentic Markets (Dec 3–10, 2026), Classic "From Scratch" track, built solo. Prizes: **Hedera** Smartest DeFi Agent · **Uniswap Foundation** Build with Uniswap · **ENS** Best Integration of AI Agents with ENSv2.

Formerly named Rangekeeper (the repo and first log records still use that name in places).

---

## 🧩 The Problem

- On Uniswap v3-style pools, ~49.5% of LPs had negative returns vs simply holding, and in >80% of the pools studied, impermanent loss wiped out fee income. Source: Loesch, Hindman, Richardson, Welch, *Impermanent Loss in Uniswap v3* (arXiv:2111.09192). Note: this study was commissioned by Bancor.
- The neutral view (arXiv:2205.08904): providing liquidity can pay, but only when it's managed. Once the price leaves your range you earn **zero** fees, and your loss vs holding keeps growing.
- Regular users set a range once and walk away. Pros rebalance all the time. SaucerSwap V2 on Hedera uses the same concentrated-liquidity design, so its users have the same problem.

**Blackbox is the pro who rebalances for you, and shows the receipts.**

- ✅ Watches one LP position and decides HOLD, RECENTER, WIDEN or EXIT, only when moving beats holding after costs
- ✅ Shows an honest **"vs just holding"** score, even when it says you'd be better off holding
- ✅ Stays inside the owner's guardrails, and asks the owner before big moves
- ✅ Takes the owner's approval as one wallet transaction, with no keys on any server
- ✅ Logs every decision, request, approval and correction on Hedera Consensus Service
- ✅ Is found by its ENS name, with its pool, position, log and limits in its ENS records
- ✅ Answers questions about its own decisions from its records only

## 🎬 Demo

<a href="#-demo"><img src="docs/demo-thumbnail.jpg" alt="Blackbox demo video (link added after recording)" width="720"></a>

_The video link is added after recording. Script: [`docs/demo-script.md`](docs/demo-script.md)._

### For judges: start here

1. Open https://blackbox-keeper.vercel.app/dashboard. Type a keeper name in the **ENS** box (`keeper1.blackbox.eth` for Hedera, `keeper2.blackbox.eth` for Sepolia).
   The page resolves the name on Sepolia ENSv2 and gets the pool, position and log topic from its text records. Nothing about the keepers is hard-coded in the page.
2. You see the agent's latest decision and its reasons, replayed step by step from its HCS record. You also see the position value, the **"vs just holding"** score, price vs range, the guardrails and the decision log. Every figure links to the record or transaction it came from.
3. Ask the agent about its decisions in the chat box. It answers only from its own records and cites them (`HCS #n`). Any reply with a number that is not in the records is rejected. The live chat needs the Groq key set on Vercel.
4. Connect a wallet. The page tells you whether you own a keeper. Owners approve big moves with one wallet transaction; visitors can only watch.
5. Check the receipts in [Live proof](#-live-proof).

## 📑 Table of Contents

- [Core Features](#-core-features)
- [How Hedera is used](#-how-hedera-is-used)
- [How Uniswap is used](#-how-uniswap-is-used)
- [How ENS is used](#-how-ens-is-used)
- [How the agent decides](#-how-the-agent-decides)
- [Architecture](#-architecture)
- [Live proof](#-live-proof)
- [Key design decision](#-key-design-decision)
- [Screenshots](#-screenshots)
- [What's real vs simulated](#-whats-real-vs-simulated)
- [Limits](#-limits)
- [Hackathon criteria](#-hackathon-criteria)
- [Tech stack](#-tech-stack)
- [Getting started](#-getting-started)
- [Environment variables](#-environment-variables)
- [API reference](#-api-reference)
- [Project structure](#-project-structure)
- [Documentation](#-documentation)
- [AI-tool usage](#-ai-tool-usage)
- [Roadmap](#-roadmap)
- [Builder](#-builder)

## ✨ Core Features

### 🧠 Decision engine: math first, LLM second
Every cycle the keeper reads the pool, the position and the last 24 h of swaps, then values HOLD, RECENTER, WIDEN and EXIT over the next 24 h in three price scenarios. A move is **allowed** only if it beats holding by the owner's minimum and passes every guardrail. The LLM may pick among allowed moves and explain the choice. It can't add a move or set an amount. ([`decide.ts`](agent/src/engine/decide.ts), [`llm.ts`](agent/src/engine/llm.ts))

### ⚖️ The "vs just holding" score
Fees earned, plus what price moves did to the position compared with just holding the original tokens, minus gas and swap costs, in one plain sentence. It's shown even when the answer is "you'd be better off holding". ([`score.ts`](agent/src/engine/score.ts))

### 🛡️ Guardrails
At most 3 moves a day, a minimum expected gain of $0.50 after costs, no positions over $1000, an exit if it falls 15% behind holding, and decisions that expire after 10 minutes. These are enforced in code, published on HCS and shown on the dashboard. [`guard.ts`](agent/src/keeper/guard.ts) re-checks everything right before execution.

### ✍️ Owner approval by wallet transaction
Moves above the owner's threshold ($50 on Hedera) wait. The owner approves from the dashboard by sending one 0-value transaction to themselves, carrying the exact approval text. No keys are on the server. The keeper finds that transaction on chain and runs the move. ([`inbox.ts`](agent/src/keeper/inbox.ts), [`OwnerApproval.tsx`](web/components/agent/OwnerApproval.tsx))

### 📜 HCS audit log, with corrections
Every move, request, block, approval and config change is a public record on HCS topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558), which only the keeper's key can write. When a record was wrong, the keeper posted a public correction ([HCS #30](https://hashscan.io/testnet/transaction/0.0.11735189-1796466419-115704985)) and the dashboard shows it next to the record.

### 🪪 ENS identity
Each keeper is an ENS name on Sepolia ENSv2 (`keeper1.blackbox.eth`, `keeper2.blackbox.eth`). The dashboard finds keepers, pools, positions and the log topic from ENS records alone, and the keeper keeps its own `blackbox.position` record up to date.

### 💬 Chat that answers only from records
Ask "why did you exit?" and the answer is built only from the keeper's HCS records, citing `HCS #n`. Any reply with a number that isn't in the records is sent back to be fixed once and then refused. ([`web/app/api/chat/route.ts`](web/app/api/chat/route.ts))

## 🟣 How Hedera is used

**Prize: Hedera, Smartest DeFi Agent**

- **AI agent decides and executes DeFi actions on Hedera testnet:** WIDEN and two EXITs on SaucerSwap V2 (links in [Live proof](#-live-proof)). Executor: [`execute.ts`](agent/src/chains/hedera/execute.ts): `moveRange` [L87](agent/src/chains/hedera/execute.ts#L87), `exit` [L134](agent/src/chains/hedera/execute.ts#L134). Calls go straight to the SaucerSwap V2 NonfungiblePositionManager and router ([`saucerswap.ts`](agent/src/chains/hedera/saucerswap.ts): `mintWithHbar` L156, `decreaseAndCollect` L220).
- **Hedera Agent Kit:** execution is a `BaseTool` (`ExecuteDecisionTool`, [kit.ts L31](agent/src/chains/hedera/kit.ts#L31)), with a guardrail `AbstractPolicy` ([L68](agent/src/chains/hedera/kit.ts#L68)) and an HCS logging `AbstractHook` ([L129](agent/src/chains/hedera/kit.ts#L129)).
- **Reacts to live data:** the pool's swap logs and tick, measured gas, the mirror node exchange rate and `factory.mintFee()`.
- **Guardrails and human approval:** see [How the agent decides](#-how-the-agent-decides). Approvals are on-chain transactions from the owner's wallet.
- **Audit trail on HCS:** every move, request, block, approval and correction is on topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558). The topic's submit key is the keeper's key, so only the keeper can write to it.
- **Agent identity:** the ENS name (below). Its records point to the HCS topic and owner, and every HCS record names the agent.

| What | Written or read | When | Why |
|---|---|---|---|
| Decision record on HCS | Written by the keeper | Every move, approval request, block or failure; an unchanged HOLD at most once an hour | Public, ordered audit log of what the agent did and why |
| Config record on HCS | Written by the keeper | When the keeper starts, if owner, pool, guardrails or LLM changed | Publishes the limits the agent runs under |
| Correction note on HCS | Written by the keeper key (`npm run note`) | When a record was wrong | Fixes the record in public instead of hiding it |
| Topic messages (mirror node) | Read by the dashboard and chat | Every 15 s (every 5 s while an approval is being tracked); on each chat question | Shows and explains the decisions |
| Pool and position state, swap logs | Read by the keeper | Every cycle (`loop 60` = every 60 s) | Live inputs to the decision |
| Owner's self-sent approval tx (mirror node contract results) | Read by the keeper | Every 15 s while running | Finds the owner's approval |
| SaucerSwap V2 NPM and router calls (Hashio JSON-RPC) | Written by the keeper | Only on an executed move | The DeFi action itself |

## 🦄 How Uniswap is used

**Prize: Uniswap Foundation, Build with Uniswap**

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

| What | Written or read | When | Why |
|---|---|---|---|
| Pool `slot0`, `liquidity`, `Swap` events | Read by the keeper | Every Sepolia cycle (`loop 120` = every 120 s) | Live price, volume and volatility |
| NPM events and a static `collect` | Read by the keeper | Every cycle | Fees earned and the "vs holding" score |
| NPM `multicall` close, SwapRouter02 swap, NPM `mint` | Written by the keeper | Only on an executed move | Rebalance or exit the position |
| Blocks with the owner's self-sent tx | Read by the keeper | Every 20 s while running | Finds the owner's approval |

Developer feedback: [`FEEDBACK.md`](FEEDBACK.md).

## 🔷 How ENS is used

**Prize: ENS, Best Integration of AI Agents with ENSv2**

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

| What | Written or read | When | Why |
|---|---|---|---|
| `blackbox.keepers` on `blackbox.eth`, then each keeper's address and text records | Read by the dashboard (Universal Resolver) | On page load and refresh (cached for 60 s per server instance) | Finds keepers, pools, positions and the log topic by name |
| A keeper name's ETH address | Read by the dashboard | When a wallet connects | Decides whether the visitor is the owner |
| `blackbox.position` | Written by the keeper | After a cycle, only if it differs from the live position | Keeps the public record true |
| All keeper records, plus the parent's list | Written by `npm run ens -- register` / `sync` | At setup and on demand | Values taken from keeper state and its HCS config record |

## 🧮 How the agent decides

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

## 🏗️ Architecture

```mermaid
flowchart TB
  subgraph WEB["Web: Next.js on Vercel"]
    DASH["Dashboard<br/>resolve keepers by ENS name"]
    FEED["/api/feed<br/>HCS records + live pool tick"]
    CHAT["/api/chat<br/>Groq, answers only from records"]
    WALLET["Wallet<br/>connect, owner approval tx"]
  end

  subgraph AGENT["Agent: Node + TypeScript"]
    ENGINE["Engine<br/>observe, features, candidates"]
    LLM["LLM step<br/>picks among allowed actions, explains"]
    GUARD["Guardrails<br/>re-check before execution"]
    EXEC["Chain adapters<br/>execute"]
    INBOX["Approval inbox<br/>watches for the owner's tx"]
  end

  subgraph HEDERA["Hedera testnet"]
    HCS[("HCS topic 0.0.11735558<br/>decision log")]
    MIRROR["Mirror node"]
    SAUCER["SaucerSwap V2<br/>NPM + router"]
    KIT["Hedera Agent Kit<br/>tool, policy, hook"]
  end

  subgraph SEPOLIA["Ethereum Sepolia + ENSv2"]
    UNI["Uniswap v3<br/>NPM + SwapRouter02"]
    ENS[("blackbox.eth<br/>keeper1, keeper2 records")]
  end

  ENGINE --> LLM --> GUARD --> EXEC
  EXEC -->|"Hedera moves"| KIT --> SAUCER
  EXEC -->|"Sepolia moves"| UNI
  EXEC -->|"every decision"| HCS
  EXEC -->|"position sync"| ENS
  SAUCER -. "pool state" .-> ENGINE
  UNI -. "pool state, Swap events" .-> ENGINE
  HCS --> MIRROR
  MIRROR --> FEED --> DASH
  MIRROR --> CHAT
  ENS --> DASH
  WALLET -->|"owner self-sent tx"| INBOX
  INBOX --> GUARD
```

Owner approval, end to end:

```mermaid
sequenceDiagram
  autonumber
  participant K as Keeper
  participant H as HCS topic
  participant D as Dashboard
  participant O as Owner wallet
  participant C as Chain (Hedera / Sepolia)
  K->>H: Decision record, status "awaiting-approval"
  H-->>D: Mirror node shows the open request
  D->>O: Exact approval text (decision, action, position, keeper, topic)
  O->>C: 0-value tx to itself, data = approval text
  K->>C: Inbox finds it (mirror node on Hedera, block scan on Sepolia)
  K->>K: Sender is the owner and the text matches; guard re-checks the decision
  K->>C: Execute the move (close, swap, mint or exit)
  K->>H: Record with status "executed", citing the approval tx
```

- `agent/src/engine/`: chain-agnostic math (`clmath`, `features`, `decide`, `score`) and the LLM step (`llm`).
- `agent/src/chains/hedera/`: SaucerSwap V2 client, observer, executor, Agent Kit plugin, HCS.
- `agent/src/chains/evm/`: the Uniswap v3 client, observer, executor and ledger.
- `agent/src/keeper/`: the cycle per chain, approvals, the inbox and the guard.
- `agent/src/ens/`: ENSv2 client, records and sync.
- `agent/scripts/`: CLIs: `keeper`, `keeper-sepolia`, `ens`, `approve-onchain`, `note`, plus the spike scripts.
- `web/`: the dashboard. `lib/feed.ts` reads HCS (joining chunked messages), `lib/ens.ts` resolves keepers, `lib/wallet.tsx` handles wallets, and `app/api/chat` serves the chat.

## 🧾 Live proof

| What | Link |
|---|---|
| Agent WIDEN on Hedera (owner-approved via CLI), position #520 → #521 | [withdraw](https://hashscan.io/testnet/transaction/0x64bfd7ff48f9b8593b7765efe359528248c1c435944f33fca8f14b7a683cf91c), [swap](https://hashscan.io/testnet/transaction/0x47c0d45c94838a90d859efb5d4c05c076ae6503f419df7b869f5d1961ad3a0d7), [mint](https://hashscan.io/testnet/transaction/0x39b0b6e094e0901138d87acd01622322012e8f4b6ec37d58303acfde85d60491), log HCS #4 |
| Agent EXIT on Hedera, approved by the owner's **wallet transaction** | [owner approval tx](https://hashscan.io/testnet/transaction/0xde31b8212cc510f80928dc53693aa9e8a44942ec250e34cffd6ec4feebe31f36), [withdraw #521](https://hashscan.io/testnet/transaction/0xaddf291d761cca763e5c168b6e218d1f18d977b5f22f5c625e07d101a97724ca), [swap to USDC](https://hashscan.io/testnet/transaction/0x205fda268ad0c11ed27729e7b0f1eea63bd559e03fc9905b69ff13a51570da49), [HCS #28](https://hashscan.io/testnet/transaction/0.0.11735189-1796466259-621819371) |
| Agent EXIT on Hedera, **on its own** (under the $50 ask-the-owner threshold) | [withdraw #526](https://hashscan.io/testnet/transaction/0xfc72a6c11066537464878a14edf82264d902e05743d3e081e2c460e5736315ca), [swap to USDC](https://hashscan.io/testnet/transaction/0x9d565a751d2e9845f7bf0abf5958b160acfad8928366ac0dd11802ef6bc5efbb), [HCS #32](https://hashscan.io/testnet/transaction/0.0.11735189-1796467084-379207619) |
| Agent WIDEN on Uniswap v3 Sepolia, #235348 → #235353 | [close](https://sepolia.etherscan.io/tx/0xf29aa3fd81b2eb33fbfa05c199fab426d0f68dbca55119b4f6b5e8083ef8f727), [swap](https://sepolia.etherscan.io/tx/0x41b08bfca52d88bade7ff0653bba4266bdd5677ec973fd685daf125194be59d9), [failed mint (out of gas)](https://sepolia.etherscan.io/tx/0x29a7ae6265fa4881a2260852b496795f6326caccf2a92bc7d0949cb2647a4082), [owner-run resume mint](https://sepolia.etherscan.io/tx/0x6affd0c85af3aabc8aeb64d0858298cc8dcd48939277afa3161a053a92830ad0), log HCS #12–13 |
| ENS: `blackbox.eth` registered on Sepolia ENSv2 | [register](https://sepolia.etherscan.io/tx/0xb60806839b949005b77e46bc279579e3dbf56a0becf652ccc6927a77fc98d40f), records: [keeper1](https://sepolia.etherscan.io/tx/0x33950e0294f2f9b9f8a5058f54314642f74688cc67fa16806ecfad3207577c4c), [keeper2](https://sepolia.etherscan.io/tx/0x83f1e69dde6ea4f0da2a7832681ea28b0e7a455e4e68855a9e74e8fb38353d38), [parent](https://sepolia.etherscan.io/tx/0x676e3758d0038b10097b64e9307570d542d1ebb7466b3784caf572ec6af8499a); keeper updates its own position record, e.g. [521 → 526](https://sepolia.etherscan.io/tx/0x65decd226f9c633d2675af98d4314e5ab909f052bebfaac04b5dbe8bb7cf799f) |
| Correction posted when the agent logged a wrong record | [HCS #30](https://hashscan.io/testnet/transaction/0.0.11735189-1796466419-115704985) corrects HCS #29 (see [Limits](#-limits)) |

Spike transactions (first mint, price pushed out of range, first HCS message, first Uniswap mint, first ENSv2 name) are listed in [`docs/spike-report.md`](docs/spike-report.md).

**Counted on Dec 5, 2026 at 17:06 UTC** from the Hedera mirror node (topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558)):

| | Hedera keeper | Sepolia keeper | Topic total |
|---|---|---|---|
| Decision records | 16 | 7 | 23 |
| Executed moves | 3 (1 WIDEN, 2 EXIT) | 1 (WIDEN) | 4 |
| On-chain txs in executed moves | 7 | 4 | 11 |
| Other records | | | 8 config, 1 correction note |
| HCS sequence numbers | | | 33 (32 records; one record was split into 2 chunks) |

The Sepolia keeper keeps adding HOLD records (at most one an hour) while it runs, so later counts will be higher. At that time the Hedera keeper was idle after its last exit (see [Limits](#-limits)).

## 🎯 Key design decision

**The LLM can only choose among actions the math allowed.**

Why the obvious versions fail:

- ❌ **An LLM that trades directly** can invent actions, amounts or ranges, and nothing stops a confident wrong answer from moving money.
- ❌ **Pure rules** can't explain themselves in plain words, and can't weigh close calls between allowed moves.
- ❌ **An LLM that writes the numbers** can mislabel a figure. A reason that sounds right but has the wrong number is worse than no reason.
- ❌ **A rule-based bot that moves on every wiggle** pays gas and swap fees that cost more than the fees it earns.

So the rules decide **which** moves are allowed, and the model may only pick one of them. The JSON schema's enum is built from the allowed candidates ([`llm.ts` L75–85](agent/src/engine/llm.ts#L75-L85)):

```ts
function schemaFor(allowed: Action[]) {
  return {
    type: "object",
    properties: {
      action: { type: "string", enum: allowed },
      reason: { type: "string" },
    },
    required: ["action", "reason"],
    additionalProperties: false,
  };
}
```

Anything else falls back to the rules' top pick and says why ([`llm.ts` L117–132](agent/src/engine/llm.ts#L117-L132)):

```ts
export async function choose(d: Decision, call: LlmCall | null, model = call?.model ?? LLM_MODEL): Promise<Choice> {
  const rules = (why: string): Choice => ({ action: d.action, reason: d.summary, source: "rules", fallbackReason: why });
  if (!call) return rules("no LLM configured");
  if (d.forced) return explain(d, call, model, `forced by guardrail (${d.forced}); LLM did not choose`);
  if (d.allowed.length <= 1) return explain(d, call, model, "only one action allowed; LLM did not choose");

  let raw: string;
  try {
    raw = await call(SYSTEM, JSON.stringify(compact(d)), schemaFor(d.allowed));
  } catch (e) {
    return rules(`LLM unavailable: ${(e as Error).message}`);
  }
  let parsed: { action?: unknown; reason?: unknown };
  try { parsed = JSON.parse(raw); } catch { return rules("LLM answer was not valid JSON"); }
  const action = parsed.action as Action;
  if (!d.allowed.includes(action)) return rules(`LLM chose "${String(parsed.action)}", which is not allowed`);
```

The numbers in every reason come from the engine, not the model. Any digit or `$` in the model's text means the engine's own wording is used instead.

## 🖼️ Screenshots

All taken from the app running on real testnet data (Dec 5, 2026). Every number, record and transaction in them links to Hedera or Sepolia in the live app.

| | |
|---|---|
| <img src="docs/screenshots/landing.png" alt="Landing page"><br>**Landing page.** The latest decision on Hedera and the public log, one click away. | <img src="docs/screenshots/dashboard-hedera.png" alt="Hedera keeper dashboard"><br>**The Hedera keeper, found by its ENS name.** Its latest decision (an EXIT) comes with the reasons, the engine's figures, the "vs just holding" score and a chat that answers only from its records. |
| <img src="docs/screenshots/decision-log.png" alt="Guardrails and decision log"><br>**Guardrails and the decision log.** Moves above $50 waited for the owner ("Asked owner"). The owner approved one with a wallet transaction ("approved by the owner's wallet tx"). The keeper's own correction of a wrong record (HCS #30) is shown next to the record it corrects. | <img src="docs/screenshots/reasoning.png" alt="Decision reasoning trace"><br>**How it decided, step by step.** Open "Decided EXIT in 8 steps" and the dashboard replays the keeper's own record (HCS #32): what it observed, the score, which moves the rules allowed, the LLM's pick, the guardrail check, the approval step and the two SaucerSwap transactions. |
| <img src="docs/screenshots/full-view.png" alt="Full dashboard view"><br>**The full view** (`/dashboard/full`): key figures, the price and range history, and the decision pipeline. It says plainly that the keeper exited #526 and is idle. | <img src="docs/screenshots/dashboard-sepolia.png" alt="Sepolia keeper dashboard"><br>**The Uniswap v3 keeper on Sepolia.** Same engine, holding position #235353, which sits inside its widened range. |
| <img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="320"><br>**On a phone.** The same dashboard, with the feedback and wallet buttons. | <img src="docs/screenshots/ens-records.png" alt="ENS records for keeper1.blackbox.eth"><br>**ENS records, resolved live.** Pool, position, log topic, guardrails and the ENSIP-26 agent context all come from `keeper1.blackbox.eth`, not from the page. |

## 🔍 What's real vs simulated

**✅ Real (testnet, linked)**
- Every transaction, price, fee, score and log entry shown is real testnet data with a link. Nothing on the dashboard is simulated.
- The agent's EXIT decisions come from its trend model over the last 24 h of pool prices. They are forecasts, labelled as expected values, and not guaranteed gains.

**🛠️ Self-built**
- The decision engine, the "vs just holding" score, the guardrails, the approval inbox, both chain adapters, the HCS log format and the ENS records are this project's own code (third-party UI pieces are listed in [AI-tool usage](#-ai-tool-usage)).

**⚠️ Caveats**
- **Testnet pools are thin.** During the spike we pushed the SaucerSwap testnet price out of our range with our own swaps ([S2 in the spike report](docs/spike-report.md)). Our own swaps are excluded from the volume the agent uses for fee estimates.
- The Sepolia USDC/WETH pool prices WETH at about $46.7k. That is the testnet pool's own price, not real ETH, and the dashboard says so.

## 🚧 Limits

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
- **The web app has fallback defaults.** If ENS can't be read, `web/lib/feed.ts` falls back to the topic and pool in `NEXT_PUBLIC_RK_TOPIC` / `NEXT_PUBLIC_RK_POOL` (defaults 0.0.11735558 and 0.0.9283328) so the log still loads. When ENS resolves, its records are used.

**Infrastructure**
- **The keepers run on the builder's machine or cloud container.** They stop when it sleeps. The dashboard shows "Paused" when the latest record is over 2 hours old.

**Chat and claims**
- **The chat can still mislead.** It rejects replies with numbers not found in the records, but it cannot catch every misleading sentence.
- **The problem statement's figures come from the cited papers.** We did not re-verify them.

## 🏆 Hackathon criteria

| Requirement | Status | How it's met |
|---|---|---|
| **Hedera:** AI agent decides and executes at least one DeFi action on Hedera testnet | ✅ | WIDEN and two EXITs on SaucerSwap V2 ([Live proof](#-live-proof)) |
| **Hedera:** public repo with README covering setup, architecture and how the agent decides | ✅ | [Getting started](#-getting-started), [Architecture](#-architecture), [How the agent decides](#-how-the-agent-decides) |
| **Hedera:** demo video (≤5 min) showing a decision and the action | ⏳ | Recorded by the builder; link added above ([script](docs/demo-script.md)) |
| **Hedera bonus:** reacts to live data | ✅ | Pool ticks, swap logs, measured gas, mirror node exchange rate ([How Hedera is used](#-how-hedera-is-used)) |
| **Hedera bonus:** guardrails and human approval for large moves | ✅ | [`guard.ts`](agent/src/keeper/guard.ts), Agent Kit policy, owner approval by wallet tx ([example](https://hashscan.io/testnet/transaction/0xde31b8212cc510f80928dc53693aa9e8a44942ec250e34cffd6ec4feebe31f36)) |
| **Hedera bonus:** decision audit trail on HCS | ✅ | Topic [0.0.11735558](https://hashscan.io/testnet/topic/0.0.11735558), keeper-only submit key, public corrections |
| **Hedera bonus:** agent identity (HCS-14 or ERC-8004) | ⚠️ | Partly: identity is the keeper's ENS name, which every HCS record names. HCS-14 / ERC-8004 are not implemented ([Roadmap](#-roadmap)) |
| **Uniswap:** public open-source repo | ✅ | This repo, [MIT](LICENSE) |
| **Uniswap:** `FEEDBACK.md` at the repo root | ✅ | [`FEEDBACK.md`](FEEDBACK.md) |
| **Uniswap:** Developer Feedback Form submitted with the link to `FEEDBACK.md` | ⏳ | Submitted by the builder at https://developers.uniswap.org/hackathon-feedback |
| **Uniswap:** README points to the exact contracts and lines of code | ✅ | [How Uniswap is used](#-how-uniswap-is-used) |
| **ENS:** ENS clearly improves identity and discoverability | ✅ | The dashboard finds keepers, pools, positions and logs from ENS alone; the Owner badge comes from the name's address ([How ENS is used](#-how-ens-is-used)) |
| **ENS:** names registered on Sepolia and resolving | ✅ | `blackbox.eth`, `keeper1.blackbox.eth`, `keeper2.blackbox.eth` ([`docs/ens.json`](docs/ens.json)) |
| **ENS:** no hard-coded values | ✅ | Records are written from keeper state and HCS config; the web reads them from ENS (fallback defaults noted in [Limits](#-limits)) |
| **ENS:** link to a working live demo | ✅ | https://blackbox-keeper.vercel.app/dashboard?keeper=keeper2.blackbox.eth |
| **ETHGlobal:** demo video, 2–4 min, the builder's own voice | ⏳ | Recorded by the builder ([script](docs/demo-script.md)) |
| **ETHGlobal:** commit history, small commits from the start | ✅ | [Commit history](https://github.com/ahmardchain/BlackBox/commits/main), [`CHANGELOG.md`](CHANGELOG.md) |
| **ETHGlobal:** AI-tool use documented, spec committed | ✅ | [AI-tool usage](#-ai-tool-usage), [`docs/build-prompt.md`](docs/build-prompt.md) |
| **ETHGlobal:** Classic "From Scratch" | ✅ | [From Scratch statement](#from-scratch-track) |

## 🧰 Tech stack

| Layer | Tech (version range from `package.json`) |
|---|---|
| Agent runtime | Node 22+, TypeScript `^5.9.3`, tsx `^4.23.15` |
| Hedera | `@hiero-ledger/sdk` `^2.91.0` (HCS), `@hashgraph/hedera-agent-kit` `^4.2.0`, SaucerSwap V2 contracts via ethers `^6.17.0` over Hashio JSON-RPC |
| Ethereum | ethers `^6.17.0` (Uniswap v3 on Sepolia), viem `^2.58.10` (ENSv2 reads and writes) |
| LLM | Groq `openai/gpt-oss-120b` (default, over HTTP), `@anthropic-ai/sdk` `^1.17.0` (optional), zod `^4.6.7` |
| Tests | vitest `^5.1.2` (41 tests) |
| Web | Next.js `^16.5.0`, React `^19.2.0`, Tailwind CSS `^4.3.5`, motion `^15.0.1`, lucide-react `^1.87.0`, viem `^2.58.10` |
| Hosting and CI | Vercel (web), GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) |

## 🚀 Getting started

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

## 🔐 Environment variables

All live in [`.env.example`](.env.example) (agent) and [`web/.env.example`](web/.env.example) (web). Testnet keys only; never commit `.env`.

**Required**

| Variable | Used by | What it is |
|---|---|---|
| `HEDERA_PRIVATE_KEY` | Hedera keeper, `note`, `approve:onchain` | ECDSA (secp256k1) private key of the Hedera testnet account, hex |
| `SEPOLIA_PRIVATE_KEY` | Sepolia keeper, `ens` script, ENS position sync | Private key of the Sepolia wallet |
| `GROQ_API_KEY` | Web `/api/chat` (required for the chat); keeper LLM (optional) | Groq API key. Without it the chat returns a "not set up" message and the keeper uses the rules' pick |

**Optional (defaults in brackets)**

| Variable | Used by | What it is |
|---|---|---|
| `HEDERA_JSON_RPC` | Hedera adapter | JSON-RPC relay [`https://testnet.hashio.io/api`] |
| `HEDERA_MIRROR` | Hedera adapter, ENS records | Mirror node [`https://testnet.mirrornode.hedera.com`] |
| `SS_V2_FACTORY`, `SS_V2_NPM`, `SS_V2_LP_NFT`, `SS_V2_ROUTER`, `SS_WHBAR_TOKEN` | Hedera adapter | SaucerSwap V2 testnet contract and token IDs [`0.0.1197038`, `0.0.1308184`, `0.0.1310436`, `0.0.1414040`, `0.0.15058`] |
| `SEPOLIA_RPC` | Sepolia keeper, ENS | Sepolia RPC [`https://ethereum-sepolia-rpc.publicnode.com`] |
| `RK_LLM` | Keeper | LLM backend: `groq`, `anthropic` or `none` [`groq`; `anthropic` if `ANTHROPIC_API_KEY` is set] |
| `RK_GROQ_MODEL` | Keeper | Groq model [`openai/gpt-oss-120b`] |
| `ANTHROPIC_API_KEY` | Keeper | Optional Anthropic backend |
| `RK_AGENT_NAME` | Keepers | Agent name in records [`keeper1.blackbox.eth` / `keeper2.blackbox.eth`] |
| `RK_HCS_TOPIC` | Keepers | Decision-log topic; `keeper adopt` creates one if empty |
| `RK_MAX_REBALANCES_24H` | Keepers | Guardrail: max moves per 24 h [`3`] |
| `RK_MIN_NET_USD` | Keepers | Guardrail: minimum expected net benefit in USD [`0.5`] |
| `RK_MAX_POSITION_USD` | Keepers | Guardrail: largest position the agent may touch [`1000`] |
| `RK_ASK_ABOVE_USD` | Keepers | Guardrail: moves above this wait for the owner [`50`; the Sepolia keeper is run with `500`] |
| `RK_MAX_LOSS_PCT` | Keepers | Guardrail: exit when this far behind holding [`15`] |
| `RK_CONTROL_PORT` | Hedera keeper | Port of the local control endpoint [`8787`] |
| `RK_DASHBOARD_ORIGIN` | Hedera keeper | CORS origin allowed on the control endpoint [`*`] |
| `ENS_PARENT` | `ens` script | Parent name, with or without `.eth` [`blackbox`] |
| `RK_WEB_URL` | ENS records | Dashboard URL written to `agent-endpoint[web]` [`https://blackbox-keeper.vercel.app`] |
| `NEXT_PUBLIC_ENS_PARENT` | Web | Parent name the dashboard resolves [`blackbox.eth`] |
| `RK_CHAT_MODEL` | Web `/api/chat` | Groq model for the chat [`openai/gpt-oss-120b`] |
| `NEXT_PUBLIC_RK_TOPIC`, `NEXT_PUBLIC_RK_POOL` | Web | Fallbacks used only if ENS can't be read [`0.0.11735558`, `0.0.9283328`] |
| `NEXT_PUBLIC_HEDERA_MIRROR` | Web | Mirror node [`https://testnet.mirrornode.hedera.com`] |
| `NEXT_PUBLIC_KEEPER_URL` | Web | The keeper's control endpoint [`http://localhost:8787`] |

`HEDERA_NETWORK`, `SS_V2_QUOTER` and `SS_API` are listed in `.env.example` for reference but are not read by the code. `HEDERA_ACCOUNT_ID` is read only by the spike script `s3-hcs.ts`.

## 📡 API reference

**Web (Next.js route handlers)**

| Method and path | Params | Returns |
|---|---|---|
| `GET /api/feed` | `keeper` (optional ENS name, e.g. `keeper2.blackbox.eth`) | JSON `Feed`: `topic`, `pool`, `live` (pool tick), `decisions` (Hedera, newest first), `config`, `sepolia` (`decisions`, `config`, `live`), `other`, `fetchedAt`, `ens` (resolved keepers, or an error). `502` with `{ error }` if the mirror node can't be read. ([`route.ts`](web/app/api/feed/route.ts), [`feed.ts`](web/lib/feed.ts)) |
| `POST /api/chat` | JSON body `{ chain: "hedera" \| "sepolia", messages: [{ role, content }] }` (last 8 messages, 500 characters each; the last must be from the user) | `{ reply, cites, model, checked }`. `checked: false` when the reply couldn't be checked against the records and a refusal is returned instead. `503` if `GROQ_API_KEY` isn't set, `400` for a bad request, `502` if the records can't be read. ([`route.ts`](web/app/api/chat/route.ts)) |

**Keeper control endpoint** (Hedera keeper, `loop` mode, `http://localhost:8787`, [`keeper.ts` L111–147](agent/scripts/keeper.ts#L111-L147))

| Method and path | Body | Returns |
|---|---|---|
| `GET /status` | none | `agent`, `topicId`, `poolId`, `positions`, `owner` (`accountId`, `evm`), `guardrails`, `llm`, `pending` (the open approval request, if any), `now` |
| `POST /approve` | `{ decisionId, signature }`: the owner's EIP-191 signature over the exact approval text | `200` with `{ status, steps, hcs }` when executed. `409` if that decision isn't awaiting approval, `410` if it expired, `403` if the signature isn't the owner's, `413` if the body is too large |

## 🗂️ Project structure

```text
.
├── agent/                      # the keeper (Node + TypeScript)
│   ├── src/
│   │   ├── engine/             # chain-agnostic math: clmath, features, decide, score, llm
│   │   ├── chains/hedera/      # SaucerSwap V2 client, observer, executor, ledger, HCS, Agent Kit plugin
│   │   ├── chains/evm/         # Uniswap v3 client, observer, executor, ledger
│   │   ├── keeper/             # one cycle per chain, approvals, owner inbox, guard
│   │   └── ens/                # ENSv2 client, records, position sync
│   ├── scripts/                # CLIs: keeper, keeper-sepolia, ens, approve-onchain, note
│   │   ├── hedera/             # owner-run checks and setup (inspect, simulate, exec-test, demo position)
│   │   └── spike/              # S1–S5 spike scripts
│   └── test/                   # 41 vitest tests
├── web/                        # the dashboard (Next.js on Vercel)
│   ├── app/                    # pages (/, /dashboard, /dashboard/full) and /api/feed, /api/chat
│   ├── components/             # agent (dashboard, orb, trace, chat, wallet, approval), keeper (full view), landing, ui
│   └── lib/                    # feed (HCS), ens, wallet, approval text
├── docs/                       # build prompt, spike report, business, validation, ENS proof, logo, screenshots
├── spike/out/                  # spike and demo-position outputs (tx hashes)
├── .github/                    # CI workflow, feedback issue form
├── FEEDBACK.md                 # Uniswap developer feedback
├── THIRD_PARTY_NOTICES.md      # credited third-party code
└── .env.example                # every variable, no values for secrets
```

## 📚 Documentation

| Document | What's in it |
|---|---|
| [`docs/build-prompt.md`](docs/build-prompt.md) | The spec given to the AI coding assistant |
| [`docs/spike-report.md`](docs/spike-report.md) | Spike S1–S5 results with tx links, and the gotchas found |
| [`docs/demo-script.md`](docs/demo-script.md) | Script for the demo video |
| [`docs/business.md`](docs/business.md) | Lean Canvas, business model, go-to-market, roadmap |
| [`docs/validation.md`](docs/validation.md) | How feedback is collected, and the feedback log |
| [`FEEDBACK.md`](FEEDBACK.md) | Uniswap developer feedback |
| [`SUBMISSION.md`](SUBMISSION.md) | The ETHGlobal submission text |
| [`X-POST.md`](X-POST.md) | Launch post drafts |
| [`CHANGELOG.md`](CHANGELOG.md) | What was built, by day, from the git log |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Third-party code and licences |

## 🤖 AI-tool usage

- **Tool:** this project was built with **Claude Code** (Anthropic) as the coding assistant. The builder set the product, the prize targets, the rules and the review. Claude Code wrote most of the code and docs from that spec, ran the testnet transactions on new testnet wallets, and verified results.
- **Spec:** [`docs/build-prompt.md`](docs/build-prompt.md). The history is in small commits.
- **AI-assisted:** effectively all files in `agent/` (engine, chain adapters, keeper, ENS, scripts, tests) and `web/` (dashboard, feed, chat API, wallet), plus `README.md`, `FEEDBACK.md`, `docs/`.
- **The product's own AI:** the keeper's runtime LLM is `openai/gpt-oss-120b` on Groq (optional Anthropic API). It picks among allowed actions and writes the plain-words reasons. The dashboard chat uses the same model, constrained to the HCS records.
- **Third-party UI code (credited in each file and in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)):**
  - The dashboard's styles and some building blocks come from the [Corbel template by Code and Chill](https://21st.dev/@codeandchill/components/corbel-sales-dashboard), found on 21st.dev, where it's listed as MIT. They're copied unchanged into [`web/components/ui/corbel.tsx`](web/components/ui/corbel.tsx), and the gauge and stat tiles in `web/components/keeper/parts.tsx` are adapted from it. Corbel's demo shop and its sample data are not included.
  - The animated border on approval cards is Magic UI's [Border Beam](https://github.com/magicuidesign/magicui) (MIT): [`web/components/ui/border-beam.tsx`](web/components/ui/border-beam.tsx).
  - The agent orb, thinking trace, chat, wallet button, approval flow and all data code are Blackbox's own, some styled after AI components on 21st.dev.

### "From Scratch" track

All project code in this repo was written after Dec 3, 2026, 18:00 Lagos. The exceptions are the third-party UI pieces listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md): Corbel's styles and building blocks, and Magic UI's Border Beam, both MIT. We use public libraries (listed in each `package.json`) and no starter kits beyond those.

### Business model, go-to-market and roadmap

The full plan, with a Lean Canvas, is in [`docs/business.md`](docs/business.md). These are plans, not traction. Nobody outside the team has used Blackbox yet. Feedback is collected in public as [GitHub issues labelled `feedback`](https://github.com/ahmardchain/BlackBox/issues?q=label%3Afeedback) (the "Give feedback" button on the dashboard); see [`docs/validation.md`](docs/validation.md).

- **Who it's for:** SaucerSwap V2 LPs on Hedera first, then Uniswap LPs on L2s, then wallets and DEXs that embed it.
- **How it earns:** a performance fee only on gains **vs just holding** (proposed 10%), plus a free tier for one position. The agent earns only when it beats doing nothing.
- **Go-to-market:** testnet feedback from SaucerSwap LPs → invite-only Hedera mainnet beta with small caps → a "Managed by Blackbox" option in DEX and wallet flows.
- **Feedback cycles:** user sessions, expected vs realized results for every logged decision, and approval rates from the HCS log.
- **Next:** Scheduled Transactions for approvals, separate owner and keeper keys, slippage bounds on mint and decrease, HashPack, then a mainnet beta.

### Network impact on Hedera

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

## 🗺️ Roadmap

Not built yet:

- **Owner approvals as Hedera Scheduled Transactions:** the keeper schedules the move and the owner co-signs.
- **Separate owner and keeper keys**, with a spending allowance for the keeper account.
- **Slippage bounds on mint and decrease**, not only on swaps.
- **A "decline" button** for approval requests.
- **HashPack and WalletConnect** support, and notifications for approval requests.
- **Burning emptied position NFTs on Hedera.**
- **Agent identity via HCS-14 or ERC-8004**, alongside the ENS name.
- **Hosted keepers** with uptime monitoring, so they don't stop when the builder's machine sleeps.
- **Several positions per owner.**
- **Uniswap on L2s and Uniswap v4.**
- **An invite-only Hedera mainnet beta** with small position caps, after a security review.

## 👤 Builder

Built solo by **Ahmard**.

- X: [@ahmardchain](https://x.com/ahmardchain)
- Telegram: [@ahmardchain](https://t.me/ahmardchain)
- GitHub: [ahmardchain](https://github.com/ahmardchain)

---

<div align="center">

<img src="docs/mark.svg" alt="Blackbox" width="48">

<sub>Testnet only. Not financial advice.</sub>

**Blackbox: your liquidity, managed like a pro, with the receipts.**

<sub>License: [MIT](LICENSE). Third-party code keeps its own licence: see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).</sub>

</div>
