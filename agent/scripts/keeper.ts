// Rangekeeper keeper CLI (Hedera testnet).
//   adopt <tokenSN> [poolId]   start managing a position; creates the HCS decision topic (only the keeper key can post)
//   once                       one cycle: observe, decide, act or hold, log to HCS
//   loop [seconds]             repeat cycles (default every 60 s)
//   approve <decisionId>       owner approves a pending above-threshold action
//   status                     print state
import { SaucerSwapV2, configFromEnv } from "../src/chains/hedera/saucerswap.js";
import { hcsClient, createTopic, submitMessage, hashscanTopic, hashscanSdkTx } from "../src/chains/hedera/hcs.js";
import { cycle, approve, loadState, saveState, newState, recordManual, type KeeperDeps } from "../src/keeper/hedera.js";
import { readFileSync } from "node:fs";
import { llmFromEnv } from "../src/engine/llm.js";
import { DEFAULT_GUARDRAILS, type Guardrails } from "../src/engine/decide.js";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const statePath = process.env.RK_STATE ?? resolve(here, "../state/hedera.json");
const key = process.env.HEDERA_PRIVATE_KEY;
if (!key) throw new Error("HEDERA_PRIVATE_KEY missing (see .env.example)");
const ss = new SaucerSwapV2(configFromEnv(), key);
const acct = await ss.account();
const client = hcsClient(acct.accountId, key);

// Guardrails: defaults, overridable from env
const num = (k: string, d: number) => (process.env[k] !== undefined ? Number(process.env[k]) : d);
const guardrails: Guardrails = {
  maxRebalancesPer24h: num("RK_MAX_REBALANCES_24H", DEFAULT_GUARDRAILS.maxRebalancesPer24h),
  minNetBenefitUsd: num("RK_MIN_NET_USD", DEFAULT_GUARDRAILS.minNetBenefitUsd),
  maxPositionUsd: num("RK_MAX_POSITION_USD", DEFAULT_GUARDRAILS.maxPositionUsd),
  askAboveUsd: num("RK_ASK_ABOVE_USD", DEFAULT_GUARDRAILS.askAboveUsd),
  maxLossVsHoldPct: num("RK_MAX_LOSS_PCT", DEFAULT_GUARDRAILS.maxLossVsHoldPct),
};

function deps(): KeeperDeps {
  const st = loadState(statePath);
  return {
    ss, owner: { accountId: acct.accountId, evm: ss.me }, statePath, llm: llmFromEnv(), guardrails,
    hcsSubmit: st?.topicId ? (m) => submitMessage(client, st.topicId!, m) : undefined,
    log: (m) => console.log(`  · ${m}`),
  };
}

function report(r: any) {
  const d = r.stored.decision;
  console.log(`\n[${new Date(r.stored.at * 1000).toISOString()}] decision ${r.stored.id}: ${r.stored.choice.action} -> ${r.status}${r.error ? ` (${r.error})` : ""}`);
  console.log(`  price tick ${r.snapshot.tick}, range [${r.stored.range}], position $${d.positionValueUsd.toFixed(2)}; allowed: ${d.allowed.join(", ")}`);
  console.log(`  ${r.stored.choice.source === "llm" ? `LLM (${r.stored.choice.model})` : "rules"}: ${r.stored.choice.reason}`);
  if (r.stored.choice.fallbackReason) console.log(`  (rules used: ${r.stored.choice.fallbackReason})`);
  console.log(`  score: ${r.score.sentence}`);
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.hashscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
  if (r.status === "awaiting-approval") console.log(`  -> approve with: npm run keeper -- approve ${r.stored.id}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "adopt") {
  const tokenSN = args[0];
  if (!tokenSN) throw new Error("usage: adopt <tokenSN> [poolId]");
  const poolId = args[1] ?? process.env.RK_POOL ?? "0.0.9283328";
  const agent = process.env.RK_AGENT_NAME ?? "keeper1.rangekeeper.eth";
  let topicId = process.env.RK_HCS_TOPIC;
  if (!topicId) {
    const t = await createTopic(client, `rangekeeper/1 decision log for ${agent}`, key);
    topicId = t.topicId;
    console.log(`created HCS topic ${topicId} (submit key = keeper key): ${hashscanSdkTx(t.txId)}`);
  }
  saveState(statePath, newState(poolId, tokenSN, agent, topicId));
  console.log(`adopted position #${tokenSN} in pool ${poolId}; decisions log to ${hashscanTopic(topicId)}`);
} else if (cmd === "once") {
  report(await cycle(deps()));
} else if (cmd === "loop") {
  const every = Number(args[0] ?? 60) * 1000;
  for (;;) {
    try { report(await cycle(deps())); } catch (e: any) { console.error(`cycle failed: ${e.message}`); }
    await new Promise((r) => setTimeout(r, every));
  }
} else if (cmd === "approve") {
  const r: any = await approve(deps(), args[0], `owner ${acct.accountId} (CLI)`);
  console.log(r.status, r.error ?? "");
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.hashscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
} else if (cmd === "record-manual") {
  // record-manual <exec-result.json>: an owner-run action (not an agent decision) so the score follows the new position
  const j = JSON.parse(readFileSync(args[0], "utf8"));
  const big = (o: any): any => (o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && /^\d+$/.test(v) && k !== "tx" ? BigInt(v) : big(v)])) : o);
  const r = { ...j.result, withdrawn: big(j.result.withdrawn), principal: big(j.result.principal), swapped: j.result.swapped && { ...big(j.result.swapped), tokenIn: j.result.swapped.tokenIn }, deposited: j.result.deposited && big(j.result.deposited) };
  if (r.deposited) r.deposited.tickLower = Number(r.deposited.tickLower), r.deposited.tickUpper = Number(r.deposited.tickUpper);
  const st = recordManual(statePath, j.kind, Date.parse(j.when) / 1000, r);
  console.log(`recorded; keeper now follows #${st.positions[st.positions.length - 1]} (chain ${st.positions.join(" -> ")})`);
} else if (cmd === "status") {
  const st = loadState(statePath);
  if (!st) { console.log("not adopted"); process.exit(0); }
  console.log({ ...st, decisions: Object.keys(st.decisions).length, topic: st.topicId && hashscanTopic(st.topicId) });
} else {
  console.log("usage: keeper adopt <tokenSN> [poolId] | once | loop [sec] | approve <id> | status");
}
process.exit(0);
