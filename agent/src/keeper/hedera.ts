// One keeper cycle on Hedera: observe -> score -> decide (rules) -> choose (LLM within allowed) -> act via Agent Kit -> HCS log.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { SaucerSwapV2 } from "../chains/hedera/saucerswap.js";
import { HederaObserver, toDecisionInput, type HederaSnapshot } from "../chains/hedera/observe.js";
import { HederaExecutor, type ExecResult } from "../chains/hedera/execute.js";
import { positionEvents, uncollectedFees, ledgerScore, type SwapRecord } from "../chains/hedera/ledger.js";
import { ExecuteDecisionTool, GuardrailPolicy, HcsDecisionLogHook, buildRecord, encodeRecord, type StoredDecision, type LogRecord } from "../chains/hedera/kit.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS, type Action, type EngineConfig, type Guardrails, type Decision } from "../engine/decide.js";
import { choose, type LlmCall } from "../engine/llm.js";
import type { Score } from "../engine/score.js";

export interface KeeperState {
  poolId: string;
  positions: string[];                 // tokenSN chain, oldest first; last is live
  topicId?: string;
  agent: string;                       // the keeper's public name (ENS)
  adoptedAt: number;
  actions: { t: number; action: Action; decisionId: string; manual?: string; tx: string[]; newPos?: string; gasHbar: number; swapped?: SwapRecord; hcsSeq?: number }[];
  decisions: Record<string, StoredDecision>;
  pending?: string;                    // decision id awaiting owner approval
  lastLogged?: { action: string; status: string; at: number };
  lastConfig?: string;                 // the config record last posted to HCS (re-posted only when it changes)
}

// bigint-safe JSON
const replacer = (_k: string, v: unknown) => (typeof v === "bigint" ? { $big: v.toString() } : v);
const reviver = (_k: string, v: any) => (v && typeof v === "object" && "$big" in v ? BigInt(v.$big) : v);

export function loadState<T = KeeperState>(path: string): T | undefined {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8"), reviver) : undefined;
}
export function saveState(path: string, s: { decisions: Record<string, StoredDecision>; pending?: string }) {
  mkdirSync(dirname(path), { recursive: true });
  // keep the file small: only the last 50 decisions
  const ids = Object.keys(s.decisions).sort((a, b) => s.decisions[a].at - s.decisions[b].at);
  for (const id of ids.slice(0, Math.max(0, ids.length - 50))) if (id !== s.pending) delete s.decisions[id];
  writeFileSync(path, JSON.stringify(s, replacer, 2));
}

export interface KeeperDeps {
  ss: SaucerSwapV2;
  owner: { accountId: string; evm: string };
  statePath: string;
  hcsSubmit?: (message: string) => Promise<{ sequence: number; txId: string }>;
  llm: LlmCall | null;
  cfg?: EngineConfig;
  guardrails?: Guardrails;
  logEverySec?: number;               // re-log an unchanged HOLD at most this often (default 1h)
  log?: (m: string) => void;
}

export interface CycleResult {
  stored: StoredDecision;
  status: LogRecord["status"];
  snapshot: HederaSnapshot;
  score: Score;
  exec?: ExecResult;
  error?: string;
  hcs?: { sequence: number; txId: string };
}

async function scoreFor(d: KeeperDeps, st: KeeperState, snap: HederaSnapshot): Promise<Score> {
  const chain = [];
  for (const sn of st.positions) chain.push(await positionEvents(d.ss, BigInt(sn)));
  const cur = BigInt(st.positions[st.positions.length - 1]);
  return ledgerScore({
    pair: snap.pair, chain, swaps: st.actions.flatMap((a) => (a.swapped ? [a.swapped] : [])),
    positionNow: snap.amounts, uncollected: snap.position.liquidity > 0n ? await uncollectedFees(d.ss, cur) : { amount0: 0n, amount1: 0n },
    gasNative: st.actions.reduce((s, a) => s + a.gasHbar, 0),
    usd0: snap.usd.usd0, usd1: snap.usd.usd1, nativeUsd: snap.usd.hbarNetworkUsd, priceSource: snap.usd.source,
  });
}

function makeTool(d: KeeperDeps, st: KeeperState, snap: HederaSnapshot, score: Score) {
  const executor = new HederaExecutor(d.ss);
  const tool = new ExecuteDecisionTool({ executor, exec: { poolId: st.poolId, pair: snap.pair, log: d.log }, lookup: (id) => st.decisions[id] });
  const hook = d.hcsSubmit ? new HcsDecisionLogHook({ agent: st.agent, submit: d.hcsSubmit }, (r) => ({ ...r, score: score.sentence })) : undefined;
  const context = { mode: AgentMode.AUTONOMOUS, accountId: d.owner.accountId, hooks: [new GuardrailPolicy(), ...(hook ? [hook] : [])] };
  return { tool, context, hook };
}

async function runTool(d: KeeperDeps, st: KeeperState, stored: StoredDecision, snap: HederaSnapshot, score: Score): Promise<Partial<CycleResult>> {
  const { tool, context, hook } = makeTool(d, st, snap, score);
  const out = await tool.execute(d.ss as any, context as any, { decisionId: stored.id, action: stored.choice.action as "RECENTER" | "WIDEN" | "EXIT" });
  const res: ExecResult | undefined = out?.raw?.result;
  if (out?.raw?.status !== "SUCCESS" || !res) {
    const error = String(out?.raw?.error ?? out?.humanMessage ?? "unknown error");
    // policy blocks throw before the hook runs: log them ourselves
    let hcs = hook?.lastLog;
    if (!hcs && d.hcsSubmit) hcs = await d.hcsSubmit(encodeRecord(buildRecord(stored, st.agent, error.includes("blocked by policy") ? "blocked" : "failed", { err: error.slice(0, 240), score: score.sentence })));
    return { status: error.includes("blocked by policy") ? "blocked" : "failed", error, hcs };
  }
  st.actions.push({ t: stored.at, action: stored.choice.action, decisionId: stored.id, tx: res.steps.map((s) => s.tx), newPos: res.deposited?.tokenSN.toString(),
    gasHbar: res.gasHbar, swapped: res.swapped ? { ...res.swapped, tx: res.steps.find((s) => s.name.startsWith("swap"))?.tx } : undefined, hcsSeq: hook?.lastLog?.sequence });
  if (res.deposited) st.positions.push(res.deposited.tokenSN.toString());
  return { status: "executed", exec: res, hcs: hook?.lastLog };
}

/** When the keeper's last move was an EXIT (no new position), there is nothing left to manage: returns that time. */
export function exitedAt(st: { actions: { t: number; action: string; newPos?: string }[] }): number | null {
  const last = [...st.actions].reverse().find((a) => a.action !== "HOLD");
  return last?.action === "EXIT" && !last.newPos ? last.t : null;
}

/** One full cycle. Never throws for chain/LLM trouble; the outcome is in the result and the HCS log. */
export async function cycle(d: KeeperDeps): Promise<CycleResult> {
  const log = d.log ?? (() => {});
  const st = loadState(d.statePath);
  if (!st) throw new Error(`No keeper state at ${d.statePath}; run "keeper adopt" first.`);
  if (exitedAt(st)) throw new Error(`position #${st.positions[st.positions.length - 1]} was exited; nothing to manage until the owner adopts a new position`);
  const tokenSN = BigInt(st.positions[st.positions.length - 1]);
  const obs = new HederaObserver(d.ss, d.owner);
  log(`reading pool ${st.poolId}, position #${tokenSN}`);
  const snap = await obs.snapshot(st.poolId, tokenSN);
  const score = await scoreFor(d, st, snap);
  const recent = st.actions.filter((a) => !a.manual).map((a) => ({ t: a.t, action: a.action })); // owner/manual actions don't use the agent's limit
  const decision: Decision = decide(toDecisionInput(snap, recent, score), d.cfg ?? DEFAULT_CONFIG, d.guardrails ?? DEFAULT_GUARDRAILS);
  const choice = await choose(decision, d.llm);
  const stored: StoredDecision = { id: randomUUID().slice(0, 8), at: snap.now, tokenSN, tick: snap.tick,
    range: [snap.position.tickLower, snap.position.tickUpper], decision, choice };
  st.decisions[stored.id] = stored;
  log(`decision ${stored.id}: ${choice.action} (${choice.source}${choice.fallbackReason ? `: ${choice.fallbackReason}` : ""})`);

  let r: Partial<CycleResult>;
  const cand = decision.candidates.find((c) => c.action === choice.action)!;
  if (choice.action === "HOLD") {
    const last = st.lastLogged;
    const due = !last || last.action !== "HOLD" || snap.now - last.at >= (d.logEverySec ?? 3600);
    const hcs = due && d.hcsSubmit ? await d.hcsSubmit(encodeRecord(buildRecord(stored, st.agent, "held", { score: score.sentence }))) : undefined;
    r = { status: "held", hcs };
  } else if (cand.needsApproval) {
    const prev = st.pending ? st.decisions[st.pending] : undefined;
    if (prev && prev.choice.action === choice.action && snap.now - prev.at < 600) {
      // the same request is still open: don't re-post it every cycle
      delete st.decisions[stored.id];
      saveState(d.statePath, st);
      return { stored: prev, snapshot: snap, score, status: "awaiting-approval" } as CycleResult;
    }
    st.pending = stored.id;
    const hcs = d.hcsSubmit ? await d.hcsSubmit(encodeRecord(buildRecord(stored, st.agent, "awaiting-approval", { score: score.sentence }))) : undefined;
    r = { status: "awaiting-approval", hcs };
  } else {
    r = await runTool(d, st, stored, snap, score);
  }
  if (r.hcs) st.lastLogged = { action: choice.action, status: r.status!, at: snap.now };
  saveState(d.statePath, st);
  return { stored, snapshot: snap, score, ...r } as CycleResult;
}

/** Owner approves a pending decision. It runs only while the decision is fresh (the guardrail policy checks age). */
export async function approve(d: KeeperDeps, decisionId: string, by: string): Promise<Partial<CycleResult>> {
  const st = loadState(d.statePath)!;
  const stored = st.decisions[decisionId];
  if (!stored) throw new Error(`No decision ${decisionId}`);
  if (st.pending !== decisionId) throw new Error(`Decision ${decisionId} is not awaiting approval`);
  stored.approvedBy = by;
  const obs = new HederaObserver(d.ss, d.owner);
  const snap = await obs.snapshot(st.poolId, stored.tokenSN);
  const score = await scoreFor(d, st, snap);
  const r = await runTool(d, st, stored, snap, score);
  st.pending = undefined;
  if (r.hcs) st.lastLogged = { action: stored.choice.action, status: r.status!, at: Date.now() / 1000 };
  saveState(d.statePath, st);
  return r;
}

/** Record an action the owner ran outside the agent (e.g. the executor integration test) so the score follows the new position. */
export function recordManual(statePath: string, note: string, at: number, r: ExecResult) {
  const st = loadState(statePath)!;
  st.actions.push({ t: at, action: r.action, decisionId: "manual", manual: note, tx: r.steps.map((s) => s.tx), newPos: r.deposited?.tokenSN.toString(),
    gasHbar: r.gasHbar, swapped: r.swapped ? { ...r.swapped, tx: r.steps.find((s) => s.name.startsWith("swap"))?.tx } : undefined });
  if (r.deposited) st.positions.push(r.deposited.tokenSN.toString());
  saveState(statePath, st);
  return st;
}

export function newState(poolId: string, tokenSN: string, agent: string, topicId?: string): KeeperState {
  return { poolId, positions: [tokenSN], topicId, agent, adoptedAt: Date.now() / 1000, actions: [], decisions: {} };
}
