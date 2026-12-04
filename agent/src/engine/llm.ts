// LLM layer: Claude may pick ONLY among the actions the deterministic engine + guardrails allowed.
// If the model is unavailable, refuses, times out, or answers outside the allowed set, we use the rules pick.
import Anthropic from "@anthropic-ai/sdk";
import type { Action, Decision } from "./decide.js";

export const LLM_MODEL = "claude-opus-5-5";

export interface Choice {
  action: Action;
  reason: string;                 // one or two plain sentences shown to the user
  source: "llm" | "rules";
  fallbackReason?: string;        // why the LLM answer was not used
  model?: string;
}

/** Transport: returns the raw JSON text the model produced, or throws. Injected so tests never hit the network. */
export type LlmCall = (system: string, user: string, schema: Record<string, unknown>) => Promise<string>;

const SYSTEM = `You are Rangekeeper, a careful keeper for a concentrated-liquidity LP position.
A deterministic engine has already computed every number and applied the owner's guardrails.
Your job: pick ONE action from the "allowed" list and explain it in one or two short plain-English sentences for a non-expert.
Rules:
- Only choose an action listed in "allowed". Never invent an action.
- Use only numbers that appear in the input. Do not invent prices, fees, or probabilities.
- Prefer the engine's pick unless the inputs clearly show it is worse (for example its net benefit barely clears the minimum while a calmer option is close).
- No jargon: say "price left your range" not "out of range tick", "fees" not "yield".`;

function compact(d: Decision) {
  const r = (x: number, k = 2) => Number(x.toFixed(k));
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
  return async (system, user, schema) => {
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
  };
}

/** Pick the final action. Never returns an action outside decision.allowed. */
export async function choose(d: Decision, call: LlmCall | null, model = LLM_MODEL): Promise<Choice> {
  const rules = (why: string): Choice => ({ action: d.action, reason: d.summary, source: "rules", fallbackReason: why });
  if (d.forced) return rules(`forced by guardrail (${d.forced}); LLM not consulted`);
  if (d.allowed.length <= 1) return rules("only one action allowed; LLM not consulted");
  if (!call) return rules("no LLM configured");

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
  const reason = typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason.trim() : d.summary;
  return { action, reason, source: "llm", model };
}

/** Build the default transport only when a credential is present; otherwise null (rules only). */
export function llmFromEnv(): LlmCall | null {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  return anthropicCall();
}
