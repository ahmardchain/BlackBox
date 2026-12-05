// One keeper cycle on Uniswap v3 (Ethereum Sepolia): the SAME engine, LLM step, guardrails, owner approval and
// Hedera HCS audit log as the Hedera keeper; only observing and executing are Uniswap-specific.
//   observe (slot0, positions(), Swap logs) -> score vs holding -> decide (rules) -> choose (LLM within allowed)
//   -> guardrails -> owner approval above threshold -> execute via NonfungiblePositionManager + SwapRouter02 -> HCS record
import { randomUUID } from "node:crypto";
import { UniswapV3 } from "../chains/evm/uniswapv3.js";
import { UniswapObserver, evmDecisionInput, type EvmSnapshot } from "../chains/evm/observe.js";
import { UniswapExecutor, PartialError, type EvmExecResult } from "../chains/evm/execute.js";
import { evmPositionEvents } from "../chains/evm/ledger.js";
import { ledgerScore, type SwapRecord } from "../chains/hedera/ledger.js";
import { buildRecord, encodeRecord, type StoredDecision, type LogRecord } from "../chains/hedera/kit.js";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS, type Action, type EngineConfig, type Guardrails, type Decision } from "../engine/decide.js";
import { choose, type LlmCall } from "../engine/llm.js";
import type { Score } from "../engine/score.js";
import { loadState, saveState, exitedAt } from "./hedera.js";
import { guardReasons } from "./guard.js";

export const CHAIN = "sepolia";

export interface EvmKeeperState {
  chain: typeof CHAIN;
  pool: string;
  positions: string[];                 // tokenId chain, oldest first; last is live
  fromBlock: number;                   // block of the first position's mint (ledger events are read from here)
  topicId?: string;                    // the Hedera HCS topic this keeper logs to (shared with the Hedera keeper)
  agent: string;
  adoptedAt: number;
  actions: { t: number; action: Action; decisionId: string; tx: string[]; newPos?: string; gasEth: number; swapped?: SwapRecord; hcsSeq?: number }[];
  decisions: Record<string, StoredDecision>;
  pending?: string;
  lastLogged?: { action: string; status: string; at: number };
  /** A move that closed the old position but did not mint the new one: tokens wait in the owner's wallet for `resume`. */
  stranded?: { decisionId: string; at: number; tickLower: number; tickUpper: number; amount0: string; amount1: string; why: string };
}

export interface EvmKeeperDeps {
  u: UniswapV3;
  statePath: string;
  hcsSubmit?: (message: string) => Promise<{ sequence: number; txId: string }>;
  llm: LlmCall | null;
  cfg?: EngineConfig;
  guardrails?: Guardrails;
  logEverySec?: number;
  log?: (m: string) => void;
}

export interface EvmCycleResult {
  stored: StoredDecision; status: LogRecord["status"]; snapshot: EvmSnapshot; score: Score;
  exec?: EvmExecResult; error?: string; hcs?: { sequence: number; txId: string };
}

export function newEvmState(pool: string, tokenId: string, fromBlock: number, agent: string, topicId?: string): EvmKeeperState {
  return { chain: CHAIN, pool, positions: [tokenId], fromBlock, topicId, agent, adoptedAt: Date.now() / 1000, actions: [], decisions: {} };
}

async function scoreFor(d: EvmKeeperDeps, st: EvmKeeperState, snap: EvmSnapshot): Promise<Score> {
  const chain = [];
  for (const id of st.positions) chain.push(await evmPositionEvents(d.u, BigInt(id), st.fromBlock));
  const live = BigInt(st.positions[st.positions.length - 1]);
  return ledgerScore({
    pair: snap.pair, chain, swaps: st.actions.flatMap((a) => (a.swapped ? [a.swapped] : [])),
    positionNow: snap.amounts, uncollected: snap.position.liquidity > 0n ? await d.u.uncollected(live) : { amount0: 0n, amount1: 0n },
    gasNative: st.actions.reduce((s, a) => s + a.gasEth, 0),
    usd0: snap.usd.usd0, usd1: snap.usd.usd1, nativeUsd: snap.usd.usd1, priceSource: snap.usd.source,   // gas is paid in ETH = WETH price
  });
}

const record = (st: EvmKeeperState, stored: StoredDecision, status: LogRecord["status"], extra: Partial<LogRecord>) =>
  encodeRecord(buildRecord(stored, st.agent, status, { chain: CHAIN, ...extra }));

/** Guardrails, then execute. Every outcome (executed, blocked, failed) is written to HCS. */
async function run(d: EvmKeeperDeps, st: EvmKeeperState, stored: StoredDecision, snap: EvmSnapshot, score: Score): Promise<Partial<EvmCycleResult>> {
  const action = stored.choice.action as "RECENTER" | "WIDEN" | "EXIT";
  const cand = stored.decision.candidates.find((c) => c.action === action);
  const reasons = guardReasons(stored, action, cand);
  if (reasons.length) {
    const error = `blocked by policy: ${reasons.join("; ")}`;
    const hcs = d.hcsSubmit ? await d.hcsSubmit(record(st, stored, "blocked", { err: error.slice(0, 240), score: score.sentence })) : undefined;
    return { status: "blocked", error, hcs };
  }
  const ex = new UniswapExecutor(d.u);
  const opts = { pool: st.pool, pair: snap.pair, log: d.log };
  let res: EvmExecResult;
  try {
    res = action === "EXIT"
      ? await ex.exit(stored.tokenSN, cand!.exitTo === snap.pair.symbol1 ? 1 : 0, opts)
      : await ex.moveRange(action, stored.tokenSN, cand!.range!.tickLower, cand!.range!.tickUpper, opts);
  } catch (e) {
    const error = String((e as Error).message ?? e).slice(0, 240);
    if (e instanceof PartialError && cand?.range) {
      // record what DID happen (close, maybe swap) so the score stays right, and stop cycling on the burned position
      const sw = e.swapped;
      const a0 = e.withdrawn.amount0 + (sw ? (sw.tokenIn === 0 ? -sw.amountIn : sw.amountOut) : 0n);
      const a1 = e.withdrawn.amount1 + (sw ? (sw.tokenIn === 1 ? -sw.amountIn : sw.amountOut) : 0n);
      st.actions.push({ t: stored.at, action, decisionId: stored.id, tx: e.steps.map((s) => s.tx), gasEth: e.steps.reduce((s, x) => s + x.gasEth, 0),
        swapped: sw ? { ...sw, tx: e.steps.find((s) => s.name.startsWith("swap"))?.tx } : undefined });
      st.stranded = { decisionId: stored.id, at: stored.at, tickLower: cand.range.tickLower, tickUpper: cand.range.tickUpper, amount0: a0.toString(), amount1: a1.toString(), why: error };
    }
    const hcs = d.hcsSubmit ? await d.hcsSubmit(record(st, stored, "failed", { err: error, score: score.sentence })) : undefined;
    return { status: "failed", error, hcs };
  }
  const hcs = d.hcsSubmit ? await d.hcsSubmit(record(st, stored, "executed", { tx: res.steps.map((s) => s.tx), newPos: res.deposited?.tokenId.toString(), score: score.sentence })) : undefined;
  st.actions.push({ t: stored.at, action, decisionId: stored.id, tx: res.steps.map((s) => s.tx), newPos: res.deposited?.tokenId.toString(), gasEth: res.gasEth,
    swapped: res.swapped ? { ...res.swapped, tx: res.steps.find((s) => s.name.startsWith("swap"))?.tx } : undefined, hcsSeq: hcs?.sequence });
  if (res.deposited) st.positions.push(res.deposited.tokenId.toString());
  return { status: "executed", exec: res, hcs };
}

/** One full cycle. Chain/LLM trouble ends up in the result and the HCS log, not as a crash. */
export async function evmCycle(d: EvmKeeperDeps): Promise<EvmCycleResult> {
  const log = d.log ?? (() => {});
  const st = loadState<EvmKeeperState>(d.statePath);
  if (!st) throw new Error(`No keeper state at ${d.statePath}; run "keeper-sepolia adopt" first.`);
  if (exitedAt(st)) throw new Error(`position #${st.positions[st.positions.length - 1]} was exited; nothing to manage until the owner adopts a new position`);
  if (st.stranded) throw new Error(`decision ${st.stranded.decisionId} closed the old position but its mint did not land; tokens are in the owner's wallet. Run "keeper:sepolia resume" to mint [${st.stranded.tickLower}, ${st.stranded.tickUpper}).`);
  const tokenId = BigInt(st.positions[st.positions.length - 1]);
  log(`reading pool ${st.pool}, position #${tokenId}`);
  const snap = await new UniswapObserver(d.u).snapshot(st.pool, tokenId);
  const score = await scoreFor(d, st, snap);
  const recent = st.actions.map((a) => ({ t: a.t, action: a.action }));
  const decision: Decision = decide(evmDecisionInput(snap, recent, score), d.cfg ?? DEFAULT_CONFIG, d.guardrails ?? DEFAULT_GUARDRAILS);
  const choice = await choose(decision, d.llm);
  const stored: StoredDecision = { id: randomUUID().slice(0, 8), at: snap.now, tokenSN: tokenId, tick: snap.tick,
    range: [snap.position.tickLower, snap.position.tickUpper], decision, choice };
  st.decisions[stored.id] = stored;
  log(`decision ${stored.id}: ${choice.action} (${choice.source}${choice.fallbackReason ? `: ${choice.fallbackReason}` : ""})`);

  let r: Partial<EvmCycleResult>;
  const cand = decision.candidates.find((c) => c.action === choice.action)!;
  if (choice.action === "HOLD") {
    const last = st.lastLogged;
    const due = !last || last.action !== "HOLD" || snap.now - last.at >= (d.logEverySec ?? 3600);
    r = { status: "held", hcs: due && d.hcsSubmit ? await d.hcsSubmit(record(st, stored, "held", { score: score.sentence })) : undefined };
  } else if (cand.needsApproval) {
    const prev = st.pending ? st.decisions[st.pending] : undefined;
    if (prev && prev.choice.action === choice.action && snap.now - prev.at < 600) {
      delete st.decisions[stored.id];
      saveState(d.statePath, st);
      return { stored: prev, snapshot: snap, score, status: "awaiting-approval" };
    }
    st.pending = stored.id;
    r = { status: "awaiting-approval", hcs: d.hcsSubmit ? await d.hcsSubmit(record(st, stored, "awaiting-approval", { score: score.sentence })) : undefined };
  } else {
    r = await run(d, st, stored, snap, score);
  }
  if (r.hcs) st.lastLogged = { action: choice.action, status: r.status!, at: snap.now };
  saveState(d.statePath, st);
  return { stored, snapshot: snap, score, ...r } as EvmCycleResult;
}

/** Owner approves a pending decision; it runs only while fresh (guardReasons checks the age). */
export async function evmApprove(d: EvmKeeperDeps, decisionId: string, by: string): Promise<Partial<EvmCycleResult>> {
  const st = loadState<EvmKeeperState>(d.statePath)!;
  const stored = st.decisions[decisionId];
  if (!stored) throw new Error(`No decision ${decisionId}`);
  if (st.pending !== decisionId) throw new Error(`Decision ${decisionId} is not awaiting approval`);
  stored.approvedBy = by;
  const snap = await new UniswapObserver(d.u).snapshot(st.pool, stored.tokenSN);
  const score = await scoreFor(d, st, snap);
  const r = await run(d, st, stored, snap, score);
  st.pending = undefined;
  if (r.hcs) st.lastLogged = { action: stored.choice.action, status: r.status!, at: Date.now() / 1000 };
  saveState(d.statePath, st);
  return r;
}

/**
 * Owner-run: finish a stranded move by minting the range its decision chose, with the tokens that move withdrew
 * (capped by the wallet balance). Logged to HCS as the decision's completion, with a note saying the owner resumed it.
 */
export async function evmResume(d: EvmKeeperDeps): Promise<{ tokenId: bigint; tx: string; hcs?: { sequence: number; txId: string } }> {
  const st = loadState<EvmKeeperState>(d.statePath)!;
  const s = st.stranded;
  if (!s) throw new Error("nothing to resume");
  const stored = st.decisions[s.decisionId];
  const ps = await d.u.poolState(st.pool);
  const [b0, b1] = await Promise.all([d.u.erc20(ps.token0).balanceOf(d.u.me), d.u.erc20(ps.token1).balanceOf(d.u.me)]);
  const min = (a: bigint, b: bigint) => (a < b ? a : b);
  const m = await d.u.mint({ token0: ps.token0, token1: ps.token1, fee: ps.fee, tickLower: s.tickLower, tickUpper: s.tickUpper, amount0: min(BigInt(s.amount0), b0), amount1: min(BigInt(s.amount1), b1) });
  if (m.tokenId === undefined) throw new Error(`mint ${m.rcpt.hash} landed but no position id in its logs`);
  const gasEth = Number(m.rcpt.gasUsed * (m.rcpt.gasPrice ?? 0n)) / 1e18;
  const act = st.actions.find((a) => a.decisionId === s.decisionId);
  if (act) { act.tx.push(m.rcpt.hash); act.newPos = m.tokenId.toString(); act.gasEth += gasEth; }
  st.positions.push(m.tokenId.toString());
  st.stranded = undefined;
  const all = act?.tx ?? [m.rcpt.hash];
  const hcs = d.hcsSubmit && stored
    ? await d.hcsSubmit(encodeRecord(buildRecord(stored, st.agent, "executed", { chain: CHAIN, tx: all, newPos: m.tokenId.toString(),
        err: `completed by owner resume: the keeper's mint ran out of gas after the close and swap; resume minted the same range` })))
    : undefined;
  if (act && hcs) act.hcsSeq = hcs.sequence;
  saveState(d.statePath, st);
  return { tokenId: m.tokenId, tx: m.rcpt.hash, hcs };
}
