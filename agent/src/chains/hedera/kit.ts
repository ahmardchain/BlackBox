// Rangekeeper as a Hedera Agent Kit plugin.
//  - ExecuteDecisionTool (BaseTool): the only way the keeper moves funds on Hedera.
//  - GuardrailPolicy (AbstractPolicy): re-checks the owner's guardrails after params are normalised, before any tx is built.
//    The LLM or a caller can only name an action; the range, size and approval state come from the engine's decision.
//  - HcsDecisionLogHook (AbstractHook): writes a compact, verifiable JSON record of every executed action to an HCS topic.
//    HOLD / blocked / awaiting-approval decisions are written with the same formatter by the keeper loop.
import { z } from "zod";
import {
  AbstractHook, AbstractPolicy, BaseTool, TOOL_STATUS,
  type Context, type Plugin, type PostParamsNormalizationParams, type PostSecondaryActionParams,
} from "@hashgraph/hedera-agent-kit";
import type { Candidate, Decision } from "../../engine/decide.js";
import type { Choice } from "../../engine/llm.js";
import type { ExecResult, ExecOpts, HederaExecutor } from "./execute.js";

export const RK_EXECUTE_TOOL = "rangekeeper_execute_decision_tool";
export const PROTOCOL = "rangekeeper/1";

export interface StoredDecision { id: string; at: number; tokenSN: bigint; tick: number; range: [number, number]; decision: Decision; choice: Choice; approvedBy?: string }

const params = z.object({
  decisionId: z.string().describe("id of the engine decision being executed"),
  action: z.enum(["RECENTER", "WIDEN", "EXIT"]).describe("the action to execute; must be allowed by the decision"),
});
type Params = z.infer<typeof params>;
interface Normalised { stored: StoredDecision; action: Params["action"]; candidate: Candidate }

export class ExecuteDecisionTool extends BaseTool<Params, Normalised> {
  method = RK_EXECUTE_TOOL;
  name = "Execute Rangekeeper decision";
  description = "Moves, widens or exits a SaucerSwap V2 liquidity position exactly as computed by the Rangekeeper engine. Funds only flow between the owner and the pool.";
  parameters = params;

  constructor(private deps: { executor: HederaExecutor; exec: ExecOpts; lookup: (id: string) => StoredDecision | undefined }) { super(); }

  async normalizeParams(p: Params): Promise<Normalised> {
    const parsed = params.parse(p);
    const stored = this.deps.lookup(parsed.decisionId);
    if (!stored) throw new Error(`unknown decision ${parsed.decisionId}`);
    const candidate = stored.decision.candidates.find((c) => c.action === parsed.action);
    if (!candidate) throw new Error(`decision ${parsed.decisionId} has no ${parsed.action} candidate`);
    return { stored, action: parsed.action, candidate };
  }

  async coreAction(n: Normalised): Promise<{ raw: any; humanMessage: string }> {
    const { executor, exec } = this.deps;
    let r: ExecResult;
    if (n.action === "EXIT") {
      r = await executor.exit(n.stored.tokenSN, n.candidate.exitTo === exec.pair.symbol1 ? 1 : 0, exec);
    } else {
      const rg = n.candidate.range!;
      r = await executor.moveRange(n.action, n.stored.tokenSN, rg.tickLower, rg.tickUpper, exec);
    }
    const last = r.steps[r.steps.length - 1];
    return {
      raw: { status: TOOL_STATUS.SUCCESS, transactionId: last?.tx, result: r },
      humanMessage: `${n.action} done in ${r.steps.length} transactions: ${r.steps.map((s) => s.hashscan).join(" ")}`,
    };
  }

  async shouldSecondaryAction(): Promise<boolean> { return false; } // coreAction already signed and submitted via the relay
}

/** The owner's guardrails, enforced inside the Agent Kit tool lifecycle (defence in depth: the engine applied them too). */
export class GuardrailPolicy extends AbstractPolicy {
  name = "Rangekeeper guardrails";
  description: string | undefined = "allowed by engine + guardrails, not stale, approved when required";
  relevantTools = [RK_EXECUTE_TOOL];
  constructor(private maxAgeSec = 600, private now = () => Date.now() / 1000) { super(); }

  protected shouldBlockPostParamsNormalization(p: PostParamsNormalizationParams<Params, Normalised>): boolean {
    const { stored, action, candidate } = p.normalisedParams;
    const reasons: string[] = [];
    if (!stored.decision.allowed.includes(action)) reasons.push(`${action} is not in the allowed list [${stored.decision.allowed.join(", ")}]`);
    if (candidate.blockedBy.length) reasons.push(...candidate.blockedBy);
    if (stored.choice.action !== action) reasons.push(`the chosen action was ${stored.choice.action}, not ${action}`);
    if (candidate.needsApproval && !stored.approvedBy) reasons.push("this move is above your ask-me threshold and has not been approved");
    if (this.now() - stored.at > this.maxAgeSec) reasons.push(`decision is ${Math.round((this.now() - stored.at) / 60)} min old; re-run the engine`);
    if (reasons.length) { this.description = reasons.join("; "); return true; }
    return false;
  }
}

// ---------- HCS decision record ----------

export interface LogRecord {
  p: string; id: string; agent: string; chain: string; t: string; pos: string;
  status: "held" | "executed" | "awaiting-approval" | "blocked" | "failed";
  act: string; by: "llm" | "rules"; allowed: string[];
  why: string; xby?: string;      // xby: model that wrote "why" when the rules (not the LLM) chose the action
  n: { valueUsd: number; netUsd?: number; feesUsd?: number; costUsd?: number; tick: number; range: [number, number]; newRange?: [number, number] };
  src: { price: string; volume: string; gas: string };
  score?: string;
  tx?: string[]; newPos?: string; err?: string; approvedBy?: string;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function buildRecord(s: StoredDecision, agent: string, status: LogRecord["status"], extra: Partial<LogRecord> = {}): LogRecord {
  const d = s.decision;
  const c = d.candidates.find((x) => x.action === s.choice.action) ?? d.chosen;
  return {
    p: PROTOCOL, id: s.id, agent, chain: "hedera-testnet", t: new Date(s.at * 1000).toISOString(), pos: s.tokenSN.toString(),
    status, act: s.choice.action, by: s.choice.source, allowed: d.allowed,
    why: s.choice.reason,
    ...(s.choice.explainedBy ? { xby: s.choice.explainedBy } : {}),
    n: {
      valueUsd: r2(d.positionValueUsd), netUsd: r2(c.netBenefitUsd), feesUsd: r2(c.expectedFeesUsd), costUsd: r2(c.costUsd),
      tick: s.tick, range: s.range,
      ...(c.range && c.action !== "HOLD" ? { newRange: [c.range.tickLower, c.range.tickUpper] as [number, number] } : {}),
    },
    src: { price: d.inputs.priceSource, volume: d.inputs.volumeSource, gas: d.inputs.costSource },
    ...(s.approvedBy ? { approvedBy: s.approvedBy } : {}),
    ...extra,
  };
}

/** Serialise under HCS's 1024-byte single-message limit by shortening free text, never numbers or tx hashes. */
export function encodeRecord(rec: LogRecord, limit = 1024): string {
  const enc = (x: LogRecord) => JSON.stringify(x);
  let out = enc(rec);
  if (Buffer.byteLength(out) <= limit) return out;
  const r = structuredClone(rec);
  r.src = { price: r.src.price.slice(0, 60), volume: r.src.volume.slice(0, 60), gas: r.src.gas.slice(0, 60) };
  out = enc(r);
  while (Buffer.byteLength(out) > limit && r.why.length > 40) { r.why = r.why.slice(0, Math.floor(r.why.length * 0.8)) + "…"; out = enc(r); }
  if (Buffer.byteLength(out) > limit && r.score) { delete r.score; out = enc(r); }
  return out;
}

export class HcsDecisionLogHook extends AbstractHook {
  name = "Rangekeeper HCS decision log";
  description = "Writes every executed Rangekeeper action, with its reasoning, numbers and tx hashes, to an HCS topic";
  relevantTools = [RK_EXECUTE_TOOL];
  lastLog?: { sequence: number; txId: string };
  constructor(private hcs: { submit: (message: string) => Promise<{ sequence: number; txId: string }>; agent: string }, private withRecord?: (r: LogRecord) => LogRecord) { super(); }

  async postToolExecutionHook(p: PostSecondaryActionParams<Params, Normalised>, method: string): Promise<void> {
    if (!this.appliesToMethod(method)) return;
    const { stored } = p.normalisedParams;
    const raw = p.toolResult?.raw ?? {};
    const res: ExecResult | undefined = raw.result;
    let rec = raw.status === TOOL_STATUS.SUCCESS && res
      ? buildRecord(stored, this.hcs.agent, "executed", { tx: res.steps.map((s) => s.tx), newPos: res.deposited?.tokenSN.toString() })
      : buildRecord(stored, this.hcs.agent, "failed", { err: String(raw.error ?? "unknown error").slice(0, 200) });
    if (this.withRecord) rec = this.withRecord(rec);
    this.lastLog = await this.hcs.submit(encodeRecord(rec));
  }
}

export function rangekeeperPlugin(tool: ExecuteDecisionTool): Plugin {
  return { name: "rangekeeper", version: "0.1.0", description: "Concentrated-liquidity keeper for SaucerSwap V2", tools: (_ctx: Context) => [tool] };
}
