// LLM layer: Claude may pick ONLY among the actions the deterministic engine + guardrails allowed.
// If the model is unavailable, refuses, times out, or answers outside the allowed set, we use the rules pick.
import Anthropic from "@anthropic-ai/sdk";
import "../net.js";
import type { Action, Candidate, Decision } from "./decide.js";

export const LLM_MODEL = "claude-opus-5-5";

export interface Choice {
  action: Action;
  reason: string;                 // one or two plain sentences shown to the user
  source: "llm" | "rules";
  fallbackReason?: string;        // why the LLM answer was not used
  model?: string;
  explainedBy?: string;           // set when the rules decided and the LLM only wrote the plain-English explanation
}

/** Transport: returns the raw JSON text the model produced, or throws. Injected so tests never hit the network. */
export type LlmCall = ((system: string, user: string, schema: Record<string, unknown>) => Promise<string>) & { model?: string };

const SYSTEM = `You are Rangekeeper, a careful keeper for a concentrated-liquidity LP position.
A deterministic engine has already computed every number and applied the owner's guardrails.
Your job: pick ONE action from the "allowed" list and explain WHY in one or two short plain-English sentences for a non-expert.
Rules:
- Only choose an action listed in "allowed". Never invent an action.
- Write NO numbers, amounts, percentages or prices in "reason" (no digits, no "$"). The exact numbers are appended to your sentence automatically from the engine.
- Each candidate's net benefit vs doing nothing splits into fee_gain_vs_hold_usd (extra fees minus cost) and price_effect_vs_hold_usd (how the new position is expected to fare as the price moves). Only say fees outweigh the cost if fee_gain_vs_hold_usd is positive; otherwise credit the price effect.
- Prefer the engine's pick unless the inputs clearly show it is worse (for example its net benefit barely clears the minimum while a calmer option is close).
- No jargon: say "price left your range" not "out of range tick", "fees" not "yield".`;

const EXPLAIN_SYSTEM = `You are Rangekeeper, a careful keeper for a concentrated-liquidity LP position.
The action has ALREADY been decided by a deterministic engine and the owner's guardrails ("engine_pick"); you cannot change it.
Your job: explain WHY that action is right now, in one or two short plain-English sentences for a non-expert.
Rules:
- Write NO numbers, amounts, percentages or prices (no digits, no "$"). The exact numbers are appended automatically from the engine.
- If "forced" is set, say plainly which safety rule forced it. If only one action was allowed, say why the others were ruled out (use each candidate's "blocked_by" or "trigger").
- For a hold, say what the keeper is watching for (for example how close the price is to an edge of the range) without numbers.
- No jargon: say "price left your range" not "out of range tick", "fees" not "yield".`;

/** Split a candidate's net benefit vs HOLD into fees-minus-cost and the price-scenario effect. */
export function breakdown(c: Candidate, hold?: Candidate) {
  const feeGain = c.expectedFeesUsd - (hold?.expectedFeesUsd ?? 0) - c.costUsd;
  return { feeGain, priceEffect: c.netBenefitUsd - feeGain };
}

function compact(d: Decision) {
  const r = (x: number, k = 2) => Number(x.toFixed(k));
  const hold = d.candidates.find((x) => x.action === "HOLD");
  return {
    engine_pick: d.action,
    allowed: d.allowed,
    forced: d.forced ?? null,
    position_value_usd: r(d.positionValueUsd),
    horizon_hours: d.inputs.horizonHours,
    market: {
      in_range: d.features.inRange, side: d.features.side,
      pct_move_to_lower_edge: r(d.features.pctToLower), pct_move_to_upper_edge: r(d.features.pctToUpper),
      minutes_out_of_range: r(d.features.outOfRangeSec / 60, 0),
      vol_recent_vs_day: d.features.sigmaLong > 0 ? r(d.features.sigmaShort / d.features.sigmaLong) : null,
      trend_strength_z: r(d.features.trendZ),
    },
    candidates: d.candidates.map((c) => ({
      action: c.action, trigger: c.why,
      expected_fees_usd: r(c.expectedFeesUsd), cost_usd: r(c.costUsd), net_benefit_vs_hold_usd: r(c.netBenefitUsd),
      ...(c.action === "HOLD" ? {} : { fee_gain_vs_hold_usd: r(breakdown(c, hold).feeGain), price_effect_vs_hold_usd: r(breakdown(c, hold).priceEffect) }),
      needs_owner_approval: c.needsApproval, blocked_by: c.blockedBy,
      ...(c.range ? { new_range: { price_lower: r(c.range.priceLower, 6), price_upper: r(c.range.priceUpper, 6) } } : {}),
      ...(c.exitTo ? { exit_to: c.exitTo } : {}),
    })),
    engine_summary: d.summary,
    sources: { prices: d.inputs.priceSource, volume: d.inputs.volumeSource, costs: d.inputs.costSource },
  };
}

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

/** Default transport: Anthropic Messages API with structured JSON output. */
export function anthropicCall(client = new Anthropic(), model = LLM_MODEL): LlmCall {
  return Object.assign(async (system: string, user: string, schema: Record<string, unknown>) => {
    const msg = await client.messages.create({
      model,
      max_tokens: 4000,
      system,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      messages: [{ role: "user", content: user }],
    }, { timeout: 30_000, maxRetries: 1 });
    if (msg.stop_reason === "refusal") throw new Error("model declined");
    if (msg.stop_reason === "max_tokens") throw new Error("model output cut off");
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    if (!text) throw new Error("empty model answer");
    return text;
  }, { model });
}

const usd = (x: number) => "$" + Math.abs(x).toFixed(2);
/** Deterministic figures for the chosen candidate (from the engine, never from the LLM). */
const sgn = (x: number) => (x >= 0 ? "+" : "-") + usd(x);
export function numbersLine(c: Candidate, hours: number, hold?: Candidate): string {
  if (c.action === "HOLD") return `Engine figures: expected fees ${usd(c.expectedFeesUsd)} over the next ${hours}h, no cost.`;
  const fees = c.action === "EXIT" ? "" : `expected fees ${usd(c.expectedFeesUsd)}, `;
  const b = breakdown(c, hold);
  return `Engine figures: cost ${usd(c.costUsd)}, ${fees}expected ${sgn(c.netBenefitUsd)} vs doing nothing over the next ${hours}h ` +
    `(fees minus cost ${sgn(b.feeGain)}, price-move effect ${sgn(b.priceEffect)}).`;
}

/** Pick the final action. Never returns an action outside decision.allowed. */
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
  // The LLM supplies words, never numbers: any digit or "$" in its text is discarded (it could mislabel a figure),
  // and the figures are appended from the engine's own candidate.
  const text = typeof parsed.reason === "string" ? parsed.reason.trim() : "";
  const c = d.candidates.find((x) => x.action === action)!;
  const usable = text.length > 0 && !/[0-9$]/.test(text);
  const words = usable ? text : `${action} because ${c.why}.`;
  const sep = /[.!?]$/.test(words) ? " " : ". ";
  return {
    action, reason: words + sep + numbersLine(c, d.inputs.horizonHours, d.candidates.find((x) => x.action === "HOLD")), source: "llm", model,
    ...(usable ? {} : { fallbackReason: "LLM text contained numbers; engine wording used, LLM action kept" }),
  };
}

/**
 * The rules have already fixed the action; ask the LLM only to explain it in plain words.
 * The action can never change here (the schema allows only the engine's pick, and we ignore the answer's action anyway).
 * Same number rule as choose(): digits or "$" in the text mean the engine's own summary is used.
 */
export async function explain(d: Decision, call: LlmCall, model: string, why: string): Promise<Choice> {
  const base: Choice = { action: d.action, reason: d.summary, source: "rules", fallbackReason: why };
  let text = "";
  try {
    const parsed = JSON.parse(await call(EXPLAIN_SYSTEM, JSON.stringify(compact(d)), schemaFor([d.action])));
    text = typeof parsed?.reason === "string" ? parsed.reason.trim() : "";
  } catch (e) {
    return { ...base, fallbackReason: `${why}; LLM explanation unavailable: ${(e as Error).message ?? "bad answer"}` };
  }
  if (!text || /[0-9$]/.test(text)) return { ...base, fallbackReason: `${why}; LLM explanation contained numbers or was empty, engine wording used` };
  const c = d.candidates.find((x) => x.action === d.action) ?? d.chosen;
  const sep = /[.!?]$/.test(text) ? " " : ". ";
  return { ...base, reason: text + sep + numbersLine(c, d.inputs.horizonHours, d.candidates.find((x) => x.action === "HOLD")), explainedBy: model };
}

export const GROQ_MODEL = "openai/gpt-oss-120b";

/**
 * Groq transport (free tier; OpenAI-compatible chat completions with strict JSON-schema output).
 * The API key is injected by the network proxy in this environment, so GROQ_API_KEY may be a placeholder.
 */
export function groqCall(model = process.env.RK_GROQ_MODEL ?? GROQ_MODEL, apiKey = process.env.GROQ_API_KEY ?? "proxy-injected"): LlmCall {
  return Object.assign(async (system: string, user: string, schema: Record<string, unknown>) => {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model, temperature: 0.2, max_completion_tokens: 2000,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: { name: "choice", strict: true, schema } },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Groq ${res.status}: ${j?.error?.message ?? "request failed"}`.slice(0, 200));
    const choice = j.choices?.[0];
    if (choice?.finish_reason === "length") throw new Error("model output cut off");
    const text = choice?.message?.content;
    if (!text) throw new Error("empty model answer");
    return text as string;
  }, { model: `groq:${model}` });
}

/**
 * Pick the LLM backend: RK_LLM=groq (default) | anthropic | none.
 * Whatever the backend, a failure falls back to the rules pick and is labelled as such.
 */
export function llmFromEnv(): LlmCall | null {
  const which = process.env.RK_LLM ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "groq");
  if (which === "none") return null;
  if (which === "anthropic") return anthropicCall();
  return groqCall();
}
