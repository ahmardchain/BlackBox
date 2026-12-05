# Changelog

Written from the git log ([full history](https://github.com/ahmardchain/BlackBox/commits/main)), grouped by day in Lagos time (WAT, UTC+1). Short hashes are listed with each item.

## Dec 5, 2026

**Web, Uniswap and ENS**
- Dashboard and owner approvals in Next.js, reading the HCS decision log and the live pool price from the mirror node (`03e6a57`).
- Redesign with credited 21st.dev pieces, a per-decision workflow view and the Corbel-style layout (`1229a44`, `06b4349`, `bfe6c31`).
- The LLM explains every decision. The rules still choose when only one move is allowed (`f15c163`).
- Uniswap v3 keeper on Sepolia: same engine, guardrails and HCS log as on Hedera (`5e01400`). Executor integration test: close + burn, ratio swap, mint (`d401043`).
- Landing page at `/`; the dashboard moves to `/dashboard` (`79beab5`).
- Sepolia: gas headroom, a mint retry and recovery for a stranded move (`2039621`). A debug script committed by mistake was removed (`ee69788`).
- Landing problem section shows the LP-vs-holding figures with their source, including that Bancor commissioned the study (`2f2af62`, `6ad5253`).
- Agent dashboard: animated orb, thinking trace, and a read-only chat over the HCS records (`a53df37`). Agent and chat side by side, chain cards, price-vs-range chart, decision timeline (`89595f2`).
- Renamed to **Blackbox** (`6c8c359`). New records are tagged `blackbox/1`; readers also accept `rangekeeper/1` (`aa5fcc9`). Repo links point at ahmardchain/BlackBox (`8fe0ae4`).
- ENS: `blackbox.eth` on Sepolia ENSv2, with `keeper1` / `keeper2` records and ENSIP-26 agent records. The dashboard resolves keepers by name (`bc02791`).
- Owner approvals by wallet transaction: the keepers' on-chain approval inbox (`0252586`) and wallet connection on the dashboard (`949591f`).
- Keepers go idle after an EXIT. Correction notes on HCS. On-chain approval script (`8bfd60c`).
- ENS records point to blackbox-keeper.vercel.app; `.env.example` lists the LLM, guardrail, ENS and web settings (`120a34d`).

**Docs, submission and review**
- README with the judges' path, receipts, how the agent decides, architecture, the prize mapping with exact Uniswap lines, AI usage, setup and limits (`505aecb`).
- `FEEDBACK.md` with Uniswap developer feedback (`91420e4`). Demo video script (`fdbcf49`). Demo position #526 mint record (`5aae07d`).
- Business model, go-to-market and roadmap doc (`3876777`). README business summary and Hedera network impact (`00df079`).
- CI: agent typecheck and tests, web typecheck and build (`db12a88`).
- Tester feedback issue form, a "Give feedback" link on the dashboard, and the validation plan with a public feedback log (`42d5a57`, `0eb4881`, `27ba9d8`).
- Screenshots in the README (`e8f2156`, `9e9bdac`). The full view shows the exited state instead of an out-of-range gauge (`f560dd5`).
- Kept only the Corbel pieces the dashboard uses, removed the template's demo page, and credited third-party UI code accurately: Corbel and Magic UI, both MIT (`b79045d`, `dc34ef1`).
- Root package renamed to `blackbox` (`b06d155`). Unused `docs/dashboard.png` removed (`ba1ce00`).
- Logo, mark and a placeholder demo thumbnail (`cbe9494`).
- `ens` script accepts `ENS_PARENT` with or without `.eth` (`f473e9e`).
- README restructured (`3162a7c`). MIT `LICENSE` (`bef0529`). Demo script moved to `DEMO-SCRIPT.md` (`a786784`).
- Submission files: `CHANGELOG.md`, `SUBMISSION.md`, `X-POST.md` (this commit and the next ones).

## Dec 4, 2026

**Spike: prove every integration on testnet first**
- Initial commit, repo skeleton, build prompt and env example (`3ce352c`, `d28fdc8`). Agent workspace and a testnet wallet generator; keys stay in the gitignored `.env` (`d29be22`).
- SaucerSwap V2 module with direct NPM and router calls over JSON-RPC, HCS, and spike scripts S1–S3 (`f8b7016`).
- Uniswap v3 Sepolia adapter (S4) and the ENSv2 Sepolia module (S5) (`96679b3`).
- Spike results with testnet tx links: Uniswap mint and decrease, `rangekeeper.eth` on ENSv2, SaucerSwap mint/read/collect/decrease, the price pushed out of range, the HCS topic (`e407b85`, `33ae729`, `0b19d51`).

**Engine and Hedera keeper**
- Concentrated-liquidity math with tests (`4cab277`). The "vs just holding" score with its plain-words sentence (`3baa74a`).
- Features, scenario-valued candidates (HOLD / RECENTER / WIDEN / EXIT), guardrails and fixture tests (`1975f0a`).
- LLM chooser restricted to guardrail-allowed actions, with a rules fallback (`902dcef`); the Groq backend with a strict JSON schema (`e39318c`).
- Hedera adapter: live observer, executor, and the Agent Kit tool, guardrail policy and HCS log hook (`8ac0f39`).
- Hedera keeper loop: on-chain ledger score, HCS decision topic, approvals, CLI, and an executor integration test on testnet, #516 → #519 (`d9a9dc6`).
- Demo-position setup script and records (`8b25f63`, `81168d0`). No duplicate approval requests (`387e857`).
- Owner-signed approvals (EIP-191) via a control endpoint, a config record on HCS, and a decision id in every record (`4a7470f`).
