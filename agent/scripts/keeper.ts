// Blackbox keeper CLI (Hedera testnet).
//   adopt <tokenSN> [poolId]   start managing a position; creates the HCS decision topic (only the keeper key can post)
//   once                       one cycle: observe, decide, act or hold, log to HCS
//   loop [seconds]             repeat cycles (default every 60 s)
//   approve <decisionId>       owner approves a pending above-threshold action
//   status                     print state
import { SaucerSwapV2, configFromEnv } from "../src/chains/hedera/saucerswap.js";
import { hcsClient, createTopic, submitMessage, hashscanTopic, hashscanSdkTx } from "../src/chains/hedera/hcs.js";
import { cycle, approve, exitedAt, loadState, saveState, newState, recordManual, type KeeperDeps } from "../src/keeper/hedera.js";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { approvalMessage, verifyApproval } from "../src/keeper/approvals.js";
import { llmFromEnv } from "../src/engine/llm.js";
import { DEFAULT_GUARDRAILS, type Guardrails } from "../src/engine/decide.js";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { syncEnsPosition } from "../src/ens/sync.js";
import { hederaApprovalTx } from "../src/keeper/inbox.js";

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
  const c = r.stored.choice;
  console.log(`  ${c.source === "llm" ? `LLM (${c.model})` : c.explainedBy ? `rules, explained by ${c.explainedBy}` : "rules"}: ${c.reason}`);
  if (c.fallbackReason) console.log(`  (rules chose: ${c.fallbackReason})`);
  console.log(`  score: ${r.score.sentence}`);
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.hashscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
  if (r.status === "awaiting-approval") console.log(`  -> approve with: npm run keeper -- approve ${r.stored.id}`);
}

// cycles and approvals never run at the same time
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

const APPROVALS = "owner wallet: a self-sent tx carrying the approval text (from the dashboard), an EIP-191 signature to the keeper, or the owner CLI";

/**
 * Approval inbox: while a request is open, look for a transaction from the owner's wallet whose calldata is the exact
 * approval text (sent from the dashboard with any browser wallet). Found -> run the approved move, citing that tx.
 */
async function checkInbox() {
  const p = pendingInfo();
  if (!p || Date.now() / 1000 > p.expiresAt) return;
  const hit = await hederaApprovalTx(ss.me, p.at - 5, p.message);
  if (!hit) return;
  console.log(`\napproval for ${p.decisionId}: owner tx https://hashscan.io/testnet/transaction/${hit.hash}`);
  const r: any = await approve(deps(), p.decisionId, `owner ${ss.me} (wallet tx ${hit.hash})`);
  console.log(`  ${r.status} ${r.error ?? ""}`);
  for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.hashscan}`);
  if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
}

/** Public, auditable config: owner, pool, guardrails and LLM backend go to the HCS topic (again only when they change). */
async function postConfig() {
  const st = loadState(statePath);
  if (!st?.topicId) return;
  const cfg = { p: "blackbox/1", kind: "config", agent: st.agent, chain: "hedera-testnet", owner: { accountId: acct.accountId, evm: ss.me },
    pool: st.poolId, pos: st.positions[st.positions.length - 1], guardrails, llm: llmFromEnv()?.model ?? "none (rules only)",
    approvals: APPROVALS };
  const key = JSON.stringify({ ...cfg, pos: undefined });
  if (st.lastConfig === key) return;
  const r = await submitMessage(client, st.topicId, JSON.stringify({ ...cfg, t: new Date().toISOString() }));
  st.lastConfig = key;
  saveState(statePath, st);
  console.log(`config posted to HCS #${r.sequence}: ${hashscanSdkTx(r.txId)}`);
}

function pendingInfo() {
  const st = loadState(statePath);
  const s = st?.pending ? st.decisions[st.pending] : undefined;
  if (!st || !s) return null;
  const c = s.decision.candidates.find((x) => x.action === s.choice.action)!;
  const fields = { decisionId: s.id, action: s.choice.action, tokenSN: s.tokenSN.toString(), agent: st.agent, topicId: st.topicId ?? "" };
  return { ...fields, at: s.at, expiresAt: s.at + 600, reason: s.choice.reason, source: s.choice.source,
    costUsd: c.costUsd, netUsd: c.netBenefitUsd, newRange: c.range ? [c.range.tickLower, c.range.tickUpper] : null, message: approvalMessage(fields) };
}

/**
 * Control endpoint for the dashboard. Read-only status, plus POST /approve, which acts ONLY on a wallet signature that
 * recovers the owner's address over the exact approval text for the pending decision.
 */
function serveControl(port: number) {
  const origin = process.env.RK_DASHBOARD_ORIGIN ?? "*";
  createServer(async (req, res) => {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST,OPTIONS" });
      res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
    };
    try {
      if (req.method === "OPTIONS") return send(204, {});
      if (req.method === "GET" && req.url === "/status") {
        const st = loadState(statePath);
        return send(200, { agent: st?.agent, topicId: st?.topicId, poolId: st?.poolId, positions: st?.positions, owner: { accountId: acct.accountId, evm: ss.me },
          guardrails, llm: llmFromEnv()?.model ?? null, pending: pendingInfo(), now: Date.now() / 1000 });
      }
      if (req.method === "POST" && req.url === "/approve") {
        let body = "";
        for await (const ch of req) { body += ch; if (body.length > 10_000) return send(413, { error: "too large" }); }
        const { decisionId, signature } = JSON.parse(body || "{}");
        const p = pendingInfo();
        if (!p || p.decisionId !== decisionId) return send(409, { error: `decision ${decisionId} is not awaiting approval` });
        if (Date.now() / 1000 > p.expiresAt) return send(410, { error: "this request expired; the keeper will ask again on its next cycle if the move is still worth it" });
        let signer: string;
        try { signer = verifyApproval(p, String(signature ?? ""), ss.me); } catch (e: any) { return send(403, { error: e.message }); }
        console.log(`\napproval for ${decisionId} signed by owner ${signer}`);
        const r: any = await serial(() => approve(deps(), decisionId, `owner ${signer} (wallet signature)`));
        for (const s of r.exec?.steps ?? []) console.log(`  tx: ${s.name}: ${s.hashscan}`);
        if (r.hcs) console.log(`  HCS #${r.hcs.sequence}: ${hashscanSdkTx(r.hcs.txId)}`);
        return send(r.status === "executed" ? 200 : 500, { status: r.status, error: r.error, steps: r.exec?.steps ?? [], hcs: r.hcs ? { sequence: r.hcs.sequence, link: hashscanSdkTx(r.hcs.txId) } : null });
      }
      send(404, { error: "not found" });
    } catch (e: any) { send(500, { error: String(e?.message ?? e).slice(0, 300) }); }
  }).listen(port, () => console.log(`control endpoint on http://localhost:${port} (GET /status, POST /approve with an owner signature)`));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "adopt") {
  const tokenSN = args[0];
  if (!tokenSN) throw new Error("usage: adopt <tokenSN> [poolId]");
  const poolId = args[1] ?? process.env.RK_POOL ?? "0.0.9283328";
  const agent = process.env.RK_AGENT_NAME ?? "keeper1.blackbox.eth";
  let topicId = process.env.RK_HCS_TOPIC;
  if (!topicId) {
    const t = await createTopic(client, `blackbox/1 decision log for ${agent}`, key);
    topicId = t.topicId;
    console.log(`created HCS topic ${topicId} (submit key = keeper key): ${hashscanSdkTx(t.txId)}`);
  }
  saveState(statePath, newState(poolId, tokenSN, agent, topicId));
  console.log(`adopted position #${tokenSN} in pool ${poolId}; decisions log to ${hashscanTopic(topicId)}`);
} else if (cmd === "once") {
  report(await cycle(deps()));
} else if (cmd === "loop") {
  const every = Number(args[0] ?? 60) * 1000;
  await postConfig();
  serveControl(Number(process.env.RK_CONTROL_PORT ?? 8787));
  setInterval(() => serial(checkInbox).catch((e) => console.error(`approval inbox: ${e.message}`)), 15_000);
  for (;;) {
    const ex = exitedAt(loadState(statePath) ?? { actions: [] });
    if (ex) { console.log(`[${new Date().toISOString()}] idle: the position was exited at ${new Date(ex * 1000).toISOString()}; adopt a new one to resume`); await new Promise((r) => setTimeout(r, every * 10)); continue; }
    try { report(await serial(() => cycle(deps()))); } catch (e: any) { console.error(`cycle failed: ${e.message}`); }
    const st = loadState(statePath);                         // keep the keeper's ENS name pointing at the live position
    if (st?.positions.length) await syncEnsPosition(st.agent, st.positions[st.positions.length - 1], "hedera-testnet", "SaucerSwap V2 USDC/WHBAR", (m) => console.log(`  · ${m}`));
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
