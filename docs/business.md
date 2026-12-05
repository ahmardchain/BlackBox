# Blackbox: business model, go-to-market and roadmap

This is a plan written during the hackathon, not a description of traction. Blackbox has no external users or revenue yet (see "Validation" below).

## Lean Canvas

| | |
|---|---|
| **Problem** | 1. LPs in concentrated-liquidity pools set a range once; when the price leaves it they earn nothing. 2. About half of Uniswap v3 LPs did worse than just holding (Loesch et al., arXiv:2111.09192, Bancor-commissioned). 3. Existing managers are custodial vaults that don't explain their moves. |
| **Customer segments** | Early adopters: SaucerSwap V2 LPs on Hedera with $100–$50k positions who don't watch prices all day. Later: Uniswap LPs on EVM chains; wallets and DEXs that want "managed LP" as a feature. |
| **Unique value proposition** | Your position, managed like a pro, **with the receipts.** It moves only when moving pays, tells you honestly whether you'd be better off holding, asks before big moves, and logs every decision publicly on Hedera. |
| **Solution** | Rules plus an LLM decide (hold, recenter, widen or exit) within the owner's guardrails. The owner approves big moves with one wallet transaction. Every decision goes on HCS, and the agent is found by its ENS name. |
| **Channels** | SaucerSwap community and Discord, Hedera ecosystem programs, wallet integrations (HashPack), public "keeper vs holding" scorecards that users can share (each keeper has an ENS name and a public log). |
| **Revenue streams** | Performance fee on gains **vs just holding** only (proposed 10%), so the agent earns only when it beats doing nothing. Free tier: one position. B2B: white-label keeper for wallets and DEX front-ends. |
| **Cost structure** | Keeper hosting (a small always-on worker per region), LLM calls (one per non-trivial decision; HOLDs mostly use the rules), RPC and mirror-node access, audits before mainnet. Gas is paid from the user's own position. |
| **Key metrics** | Managed positions; share of positions beating "just holding"; approval response time; decisions logged per day; retention after 30 days. |
| **Unfair advantage** | Non-custodial with a public, verifiable decision log, plus an honest vs-holding score. It is trust built in the open, which custodial vault managers don't offer. |

## Why Web3 (and why Hedera)

- **Web3-native problem:** the position, the pool and the swaps are on chain. A Web2 service would have to take custody to do the same.
- **The log is the product.** HCS gives a cheap, ordered, timestamped public record that only the keeper can write. Users and anyone else can check every decision against the chain.
- **Hedera costs are low** enough to log every decision and to rebalance small positions that would be uneconomic on Ethereum mainnet.

## Go-to-market

1. **Testnet now:** the live dashboard and public log. Recruit 10–20 SaucerSwap LPs to try it on testnet and give feedback.
2. **Mainnet beta (Hedera):**
   - Invite-only, with small position caps ($1k) and the free tier.
   - Separate keeper and owner keys before launch (see Limits in the README).
   - Publish weekly anonymised "keeper vs holding" results from the HCS log.
3. **Distribution partners:** propose a "Managed by Blackbox" option in SaucerSwap's LP flow and in Hedera wallets. The ENS name and dashboard link make each keeper easy to share.
4. **Expand:** Uniswap on Ethereum L2s using the existing Uniswap adapter. The engine is already chain-agnostic.

## Market feedback cycles

| Cycle | How | Feeds into |
|---|---|---|
| Users try the testnet demo | Live link plus a short feedback form, then follow-up chats with LPs | UX, approval flow, which guardrails users want |
| Decisions vs outcomes | Every decision's *expected* value is on HCS. Compare it with the realized "vs holding" score 24 h later, per action type | Engine calibration (trend trust, horizon, minimum benefit) |
| Owner approvals | Approval rate and response time from the log; requests that expire unanswered | Ask-above defaults and notifications |
| Chat questions | What owners ask the agent | Explanations and dashboard content |

## Roadmap

| When | What |
|---|---|
| **Hackathon (done)** | Engine, Hedera (SaucerSwap V2) and Sepolia (Uniswap v3) adapters, guardrails, owner approvals by wallet transaction, HCS log with corrections, ENS identity, dashboard and chat, 41 tests |
| **Next 4 weeks** | Owner approvals as Hedera **Scheduled Transactions** (the keeper schedules, the owner co-signs). Separate keeper and owner keys using allowances. Slippage bounds on mint and decrease. HashPack / WalletConnect. Notifications for approval requests. |
| **Next 3 months** | Mainnet beta on SaucerSwap V2 with caps. Hosted keepers with uptime monitoring. Several positions per owner. Public weekly scorecards. Security review. |
| **Next 6–12 months** | Performance-fee billing on gains vs holding. Uniswap on L2s and Uniswap v4. White-label keeper for wallets and DEXs. |

## Validation

None from outside the team yet. Only the builder has used Blackbox so far. Feedback is now collected in public as [GitHub issues labelled `feedback`](https://github.com/ahmardchain/BlackBox/issues?q=label%3Afeedback), from the "Give feedback" button on the dashboard. The plan for where to ask and how to follow up is in [`validation.md`](validation.md). Results go there as they come in, unedited.
