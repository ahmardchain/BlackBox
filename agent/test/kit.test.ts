import { describe, it, expect } from "vitest";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../src/engine/decide.js";
import { ExecuteDecisionTool, GuardrailPolicy, HcsDecisionLogHook, buildRecord, encodeRecord, type StoredDecision } from "../src/chains/hedera/kit.js";
import type { ExecResult } from "../src/chains/hedera/execute.js";
import { history, input, PAIR } from "./fixtures.js";

const outAbove = (askAboveUsd = 10_000) =>
  decide(input({ history: history({ noiseTicks: 2, segments: [[23 * 60, 0], [15, 330], [45, 0]] }) }), DEFAULT_CONFIG, { ...DEFAULT_GUARDRAILS, askAboveUsd });

function setup(stored: StoredDecision, now = stored.at) {
  const calls: string[] = [];
  const fakeResult: ExecResult = { action: "RECENTER", steps: [{ name: "withdraw", tx: "0xaaa", hashscan: "h", gasHbar: 1 }, { name: "mint", tx: "0xbbb", hashscan: "h", gasHbar: 1 }],
    withdrawn: { amount0: 1n, amount1: 2n }, principal: { amount0: 1n, amount1: 2n }, deposited: { amount0: 1n, amount1: 2n, liquidity: 3n, tokenSN: 999n, tickLower: 0, tickUpper: 60 }, gasHbar: 2 };
  const executor: any = { moveRange: async (...a: any[]) => { calls.push("move:" + a.slice(0, 4).join(",")); return fakeResult; }, exit: async () => { calls.push("exit"); return fakeResult; } };
  const tool = new ExecuteDecisionTool({ executor, exec: { poolId: "0.0.1", pair: PAIR }, lookup: (id) => (id === stored.id ? stored : undefined) });
  const logged: string[] = [];
  const hook = new HcsDecisionLogHook({ agent: "keeper1.rangekeeper.eth", submit: async (m) => { logged.push(m); return { sequence: logged.length, txId: "0.0.1@1.1" }; } });
  const context = { mode: AgentMode.AUTONOMOUS, hooks: [new GuardrailPolicy(600, () => now), hook] };
  return { tool, context, calls, logged };
}

const stored = (d = outAbove(), over: Partial<StoredDecision> = {}): StoredDecision =>
  ({ id: "d1", at: 1_800_000_000, tokenSN: 516n, tick: 39500, range: [39060, 39480], decision: d, choice: { action: d.action, reason: d.summary, source: "rules" }, ...over });

describe("Agent Kit integration", () => {
  it("executes an allowed RECENTER with the engine's own range, and logs it to HCS", async () => {
    const s = stored();
    expect(s.decision.action).toBe("RECENTER");
    const { tool, context, calls, logged } = setup(s);
    const out = await tool.execute({} as any, context as any, { decisionId: "d1", action: "RECENTER" });
    expect(out.raw.status).toBe("SUCCESS");
    const rg = s.decision.chosen.range!;
    expect(calls).toEqual([`move:RECENTER,516,${rg.tickLower},${rg.tickUpper}`]);
    const rec = JSON.parse(logged[0]);
    expect(rec).toMatchObject({ p: "rangekeeper/1", status: "executed", act: "RECENTER", pos: "516", tx: ["0xaaa", "0xbbb"], newPos: "999" });
    expect(Buffer.byteLength(logged[0])).toBeLessThanOrEqual(1024);
  });

  it("policy blocks an action the engine did not allow, before any transaction", async () => {
    const d = outAbove();
    const s = stored({ ...d, allowed: ["HOLD", "RECENTER"] });
    const { tool, context, calls } = setup(s);
    const out = await tool.execute({} as any, context as any, { decisionId: "d1", action: "WIDEN" });
    expect(out.raw.status).toBe("ERROR");
    expect(out.raw.error).toContain("blocked by policy");
    expect(calls).toEqual([]);
  });

  it("policy blocks a move above the ask-me threshold until the owner approves", async () => {
    const d = outAbove(50);
    expect(d.chosen.needsApproval).toBe(true);
    const a = setup(stored(d));
    const blocked = await a.tool.execute({} as any, a.context as any, { decisionId: "d1", action: "RECENTER" });
    expect(blocked.raw.error).toContain("not been approved");
    expect(a.calls).toEqual([]);
    const b = setup(stored(d, { approvedBy: "owner" }));
    const ok = await b.tool.execute({} as any, b.context as any, { decisionId: "d1", action: "RECENTER" });
    expect(ok.raw.status).toBe("SUCCESS");
  });

  it("policy blocks a stale decision", async () => {
    const s = stored();
    const { tool, context, calls } = setup(s, s.at + 3600);
    const out = await tool.execute({} as any, context as any, { decisionId: "d1", action: "RECENTER" });
    expect(out.raw.error).toContain("re-run the engine");
    expect(calls).toEqual([]);
  });

  it("records stay under the 1024-byte HCS limit without dropping numbers or tx hashes", () => {
    const s = stored();
    const rec = buildRecord({ ...s, choice: { ...s.choice, reason: "x".repeat(3000) } }, "keeper1.rangekeeper.eth", "executed", { tx: ["0x" + "a".repeat(64), "0x" + "b".repeat(64), "0x" + "c".repeat(64)] });
    const out = encodeRecord(rec);
    expect(Buffer.byteLength(out)).toBeLessThanOrEqual(1024);
    const back = JSON.parse(out);
    expect(back.tx).toHaveLength(3);
    expect(back.n.netUsd).toBe(rec.n.netUsd);
  });
});
