import { describe, it, expect } from "vitest";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS, type Decision } from "../src/engine/decide.js";
import { choose, type LlmCall } from "../src/engine/llm.js";
import { history, input } from "./fixtures.js";

const G = { ...DEFAULT_GUARDRAILS, askAboveUsd: 10_000 };
const outAbove = () => decide(input({ history: history({ noiseTicks: 2, segments: [[23 * 60, 0], [15, 330], [45, 0]] }) }), DEFAULT_CONFIG, G);
const fixed = (body: unknown): LlmCall => async () => JSON.stringify(body);

describe("LLM chooser", () => {
  it("uses the LLM pick when it is in the allowed list", async () => {
    const d = outAbove();
    expect(d.allowed).toContain("HOLD");
    let seenSchema: any;
    const call: LlmCall = async (_s, user, schema) => { seenSchema = schema; expect(JSON.parse(user).allowed).toEqual(d.allowed); return JSON.stringify({ action: "HOLD", reason: "Wait." }); };
    const c = await choose(d, call);
    expect(c).toMatchObject({ action: "HOLD", source: "llm" });
    expect(c.reason).toMatch(/^Wait\. Engine figures: expected fees \$\d+\.\d\d/);
    expect(seenSchema.properties.action.enum).toEqual(d.allowed);
  });

  it("falls back to the rules pick when the LLM picks a blocked action", async () => {
    const d = decide(input({ history: history({ noiseTicks: 2, segments: [[23 * 60, 0], [15, 330], [45, 0]] }), recentActions: [1, 2, 3].map((k) => ({ t: 1_800_000_000 - k * 3600, action: "RECENTER" as const })) }), DEFAULT_CONFIG, G);
    const fake: Decision = { ...d, allowed: ["HOLD", "WIDEN"] }; // force a consult
    const c = await choose(fake, fixed({ action: "RECENTER", reason: "go" }));
    expect(c.source).toBe("rules");
    expect(c.action).toBe(d.action);
    expect(c.fallbackReason).toContain("not allowed");
  });

  it("falls back when the LLM is down or returns junk", async () => {
    const d = outAbove();
    const down = await choose(d, async () => { throw new Error("503"); });
    expect(down).toMatchObject({ source: "rules", action: d.action });
    expect(down.fallbackReason).toContain("503");
    const junk = await choose(d, async () => "not json");
    expect(junk.source).toBe("rules");
    expect((await choose(d, null)).fallbackReason).toBe("no LLM configured");
  });

  it("discards LLM text that contains numbers (could mislabel a figure) but keeps its allowed action", async () => {
    const d = outAbove();
    const c = await choose(d, fixed({ action: "RECENTER", reason: "It earns $2.37 in fees." }));
    expect(c.source).toBe("llm");
    expect(c.action).toBe("RECENTER");
    expect(c.reason).not.toContain("2.37");
    expect(c.reason).toContain("Engine figures");
    expect(c.fallbackReason).toContain("numbers");
    expect(c.reason).toMatch(/fees minus cost [+-]\$\d+\.\d\d, price-move effect [+-]\$\d+\.\d\d/);
  });

  it("never consults the LLM on a forced stop-loss or a single allowed action", async () => {
    const d = outAbove();
    let called = false;
    const spy: LlmCall = async () => { called = true; return "{}"; };
    await choose({ ...d, forced: "stop-loss", action: "EXIT" }, spy);
    await choose({ ...d, allowed: ["HOLD"] }, spy);
    expect(called).toBe(false);
  });
});
