// Blackbox keeper CLI for Uniswap v3 on Ethereum Sepolia. Same engine, LLM step, guardrails and approvals as the
// Hedera keeper; decisions are written to the SAME Hedera HCS topic (record field chain = "sepolia").
//   adopt <tokenId> [pool]   start managing a Uniswap v3 position owned by SEPOLIA_PRIVATE_KEY's address
//   once                     one cycle
//   loop [seconds]           repeat cycles (default every 120 s)
//   approve <decisionId>     owner approves a pending above-threshold action (CLI)
//   resume                   owner: finish a move whose mint failed after the close (tokens wait in the wallet)
//   status                   print state
import { UniswapV3, SEPOLIA_UNISWAP as A } from "../src/chains/evm/uniswapv3.js";
import { SaucerSwapV2, configFromEnv } from "../src/chains/hedera/saucerswap.js";
import { hcsClient, submitMessage, hashscanSdkTx, hashscanTopic } from "../src/chains/hedera/hcs.js";
import { evmCycle, evmApprove, evmResume, newEvmState, CHAIN, type EvmKeeperDeps, type EvmKeeperState } from "../src/keeper/uniswap.js";
import { loadState, saveState, exitedAt, type KeeperState } from "../src/keeper/hedera.js";
import { llmFromEnv } from "../src/engine/llm.js";
import { DEFAULT_GUARDRAILS, type Guardrails } from "../src/engine/decide.js";
import { ethers } from "ethers";
import { syncEnsPosition } from "../src/ens/sync.js";
import { approvalMessage } from "../src/keeper/approvals.js";
import { evmApprovalTx } from "../src/keeper/inbox.js";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const statePath = process.env.RK_STATE_SEPOLIA ?? resolve(here, "../state/sepolia.json");
const hederaStatePath = process.env.RK_STATE ?? resolve(here, "../state/hedera.json");
const sepKey = process.env.SEPOLIA_PRIVATE_KEY;
if (!sepKey) throw new Error("SEPOLIA_PRIVATE_KEY missing (see .env.example)");
const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", sepKey);

// The HCS log is on Hedera: the keeper's Hedera key signs the messages (the topic's submit key).
const hKey = process.env.HEDERA_PRIVATE_KEY;
const hcs = hKey ? await (async () => { const acct = await new SaucerSwapV2(configFromEnv(), hKey).account(); return hcsClient(acct.accountId, hKey); })() : undefined;

const num = (k: string, d: number) => (process.env[k] !== undefined ? Number(process.env[k]) : d);
const guardrails: Guardrails = {
  maxRebalancesPer24h: num("RK_MAX_REBALANCES_24H", DEFAULT_GUARDRAILS.maxRebalancesPer24h),
  minNetBenefitUsd: num("RK_MIN_NET_USD", DEFAULT_GUARDRAILS.minNetBenefitUsd),
  maxPositionUsd: num("RK_MAX_POSITION_USD", DEFAULT_GUARDRAILS.maxPositionUsd),
  askAboveUsd: num("RK_ASK_ABOVE_USD", DEFAULT_GUARDRAILS.askAboveUsd),
  maxLossVsHoldPct: num("RK_MAX_LOSS_PCT", DEFAULT_GUARDRAILS.maxLossVsHoldPct),
};

function deps(): EvmKeeperDeps {
  const st = loadState<EvmKeeperState>(statePath);
  return {
    u, statePath, llm: llmFromEnv(), guardrails,
    hcsSubmit: st?.topicId && hcs ? (m) => submitMessage(hcs, st.topicId!, m) : undefined,
    log: (m) => console.log(`  · ${m}`),
  };
}

function report(r: any) {
  const d = r.stored.decision, c = r.stored.choice;
  console.log(`\n[${new Date(r.stored.at * 1000).toISOString()}] sepolia decision ${r.stored.id}: ${c.action} -> ${r.status}${r.error ? ` (${r.error})` : ""}`);
  console.log(`  pool tick ${r.snapshot.tick}, range [${r.stored.range}], position $${d.positionValueUsd.toFixed(2)}; allowed: ${d.allowed.join(", ")}`);
  console.log(`  prices: ${r.snapshot.usd.source}`);
  console.log(`  volume: $${r.snapshot.volume.othersUsd24h.toFixed(2)} from ${r.snapshot.volume.swaps24h} swaps in 24h; gas per rebalance $${r.snapshot.gas.rebalanceUsd.toFixed(4)}`);
  console.log(`  ${c.source === "llm" ? `LLM (${c.model})` : c.explainedBy ? `rules, explained by ${c.explainedBy}` : "rules"}: ${c.reason}`);
  if (c.fallbackReason) console.log(`  (rules chose: ${c.fallbackReason})`);
  console.log(`  score: ${r.score.sentence}`);
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.etherscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
  if (r.status === "awaiting-approval") console.log(`  -> approve with: npm run keeper:sepolia -- approve ${r.stored.id}`);
}

async function postConfig(st: EvmKeeperState) {
  if (!st.topicId || !hcs) return;
  const cfg = { p: "blackbox/1", kind: "config", agent: st.agent, chain: CHAIN, owner: { evm: u.me }, pool: st.pool,
    pos: st.positions[st.positions.length - 1], guardrails, llm: llmFromEnv()?.model ?? "none (rules only)",
    approvals: "owner wallet: a self-sent tx carrying the approval text (from the dashboard), or the owner CLI", contracts: { npm: A.npm, swapRouter02: A.swapRouter02, factory: A.factory }, t: new Date().toISOString() };
  const r = await submitMessage(hcs, st.topicId, JSON.stringify(cfg));
  console.log(`sepolia config posted to HCS #${r.sequence}: ${hashscanSdkTx(r.txId)}`);
}

/**
 * Approval inbox (see src/keeper/inbox.ts): while a request is open, scan new Sepolia blocks for a transaction from the
 * owner's wallet whose calldata is the exact approval text. Found -> run the approved move, citing that tx.
 */
let scanned = 0;
let busy = false;
async function checkInbox() {
  const st = loadState<EvmKeeperState>(statePath);
  const s = st?.pending ? st.decisions[st.pending] : undefined;
  if (!st || !s || Date.now() / 1000 > s.at + 600) return;
  const message = approvalMessage({ decisionId: s.id, action: s.choice.action, tokenSN: s.tokenSN.toString(), agent: st.agent, topicId: st.topicId ?? "" });
  const head = await u.provider.getBlockNumber();
  const from = Math.max(scanned + 1, head - Math.ceil((Date.now() / 1000 - s.at) / 12) - 3);
  const hit = await evmApprovalTx(u.provider, u.me, from, head, message);
  scanned = head;
  if (!hit) return;
  console.log(`\napproval for ${s.id}: owner tx https://sepolia.etherscan.io/tx/${hit.hash}`);
  const r: any = await evmApprove(deps(), s.id, `owner ${u.me} (wallet tx ${hit.hash})`);
  console.log(`  ${r.status} ${r.error ?? ""}`);
  for (const x of r.exec?.steps ?? []) console.log(`  tx: ${x.name}: ${x.etherscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
}
async function guarded(fn: () => Promise<unknown>) {
  if (busy) return;
  busy = true;
  try { await fn(); } finally { busy = false; }
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "adopt") {
  const tokenId = args[0];
  if (!tokenId) throw new Error("usage: adopt <tokenId> [pool]");
  const pool = args[1] ?? await u.poolAddress(A.usdc, A.weth, 3000);
  const owner = await u.npm.ownerOf(BigInt(tokenId));
  if (owner.toLowerCase() !== u.me.toLowerCase()) throw new Error(`position #${tokenId} is owned by ${owner}, not this keeper's owner ${u.me}`);
  // the first position's mint block: ledger events are read from here
  const head = await u.provider.getBlockNumber();
  const topic1 = ethers.zeroPadValue(ethers.toBeHex(BigInt(tokenId)), 32);
  const inc = ethers.id("IncreaseLiquidity(uint256,uint128,uint256,uint256)");
  let fromBlock = Number(process.env.RK_FROM_BLOCK ?? 0);
  for (let to = head; !fromBlock && to > head - 200_000; to -= 10_000) {
    const logs = await u.provider.getLogs({ address: A.npm, topics: [inc, topic1], fromBlock: to - 9_999, toBlock: to });
    if (logs.length) fromBlock = logs[0].blockNumber;
  }
  if (!fromBlock) throw new Error("could not find the position's mint in the last 200k blocks; set RK_FROM_BLOCK");
  const hst = loadState<KeeperState>(hederaStatePath);
  const topicId = process.env.RK_HCS_TOPIC ?? hst?.topicId;
  const agent = process.env.RK_AGENT_NAME ?? "keeper2.blackbox.eth";
  const st = newEvmState(pool, tokenId, fromBlock, agent, topicId);
  saveState(statePath, st);
  console.log(`adopted Sepolia position #${tokenId} (minted in block ${fromBlock}) in pool ${pool}; decisions log to ${topicId ? hashscanTopic(topicId) : "(no HCS topic)"}`);
  await postConfig(st);
} else if (cmd === "once") {
  report(await evmCycle(deps()));
} else if (cmd === "loop") {
  const every = Number(args[0] ?? 120) * 1000;
  setInterval(() => guarded(checkInbox).catch((e) => console.error(`approval inbox: ${e.message}`)), 20_000);
  for (;;) {
    const ex = exitedAt(loadState<EvmKeeperState>(statePath) ?? { actions: [] });
    if (ex) { console.log(`[${new Date().toISOString()}] idle: the position was exited at ${new Date(ex * 1000).toISOString()}; adopt a new one to resume`); await new Promise((r) => setTimeout(r, every * 5)); continue; }
    while (busy) await new Promise((r) => setTimeout(r, 1000));
    busy = true;
    try { report(await evmCycle(deps())); } catch (e: any) { console.error(`cycle failed: ${e.message}`); } finally { busy = false; }
    const st = loadState<EvmKeeperState>(statePath);         // keep the keeper's ENS name pointing at the live position
    if (st?.positions.length) await syncEnsPosition(st.agent, st.positions[st.positions.length - 1], "sepolia", "Uniswap v3 USDC/WETH 0.05%", (m) => console.log(`  · ${m}`));
    await new Promise((r) => setTimeout(r, every));
  }
} else if (cmd === "approve") {
  const r: any = await evmApprove(deps(), args[0], `owner ${u.me} (CLI)`);
  console.log(r.status, r.error ?? "");
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.etherscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
} else if (cmd === "resume") {
  const r = await evmResume(deps());
  console.log(`minted #${r.tokenId}: https://sepolia.etherscan.io/tx/${r.tx}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
} else if (cmd === "config") {
  // re-publish the config record (e.g. after the agent's name or guardrails change)
  const st = loadState<EvmKeeperState>(statePath);
  if (!st) throw new Error("not adopted");
  if (process.env.RK_AGENT_NAME) { st.agent = process.env.RK_AGENT_NAME; saveState(statePath, st); }
  await postConfig(st);
} else if (cmd === "status") {
  const st = loadState<EvmKeeperState>(statePath);
  console.log(st ? { ...st, decisions: Object.keys(st.decisions).length } : "not adopted");
} else {
  console.log("usage: keeper-sepolia adopt <tokenId> [pool] | once | loop [sec] | approve <id> | status");
}
process.exit(0);
