// Chat with the keeper about its own decisions. Read-only.
// - Context: ONLY the keeper's records on its Hedera HCS topic (via the public mirror node) for the chosen chain.
// - Guard: every number in a reply must appear in those records (allowing rounding); otherwise the model is asked once
//   to fix it, and if it still can't, we refuse rather than show an unchecked number.
// - The model is Groq's openai/gpt-oss-120b; the key is GROQ_API_KEY (set in the Vercel project, never in the repo).
import { loadFeed, type ConfigRecord, type DecisionRecord } from "@/lib/feed";

export const dynamic = "force-dynamic";
const MODEL = process.env.RK_CHAT_MODEL ?? "openai/gpt-oss-120b";
type Chat = { role: "user" | "assistant"; content: string };

const utc = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const money = (x?: number) => (x === undefined ? "n/a" : `${x < 0 ? "-" : ""}$${Math.abs(x).toFixed(2)}`);

/** Turn the record's score sentence into an explicit verdict, so the model cannot flip its sign. */
function verdict(score: string): string {
  const behind = score.match(/\$(\d+(?:\.\d+)?) better off just holding/), ahead = score.match(/\$(\d+(?:\.\d+)?) ahead of just holding/);
  return behind ? `the keeper is BEHIND just holding by $${behind[1]}` : ahead ? `the keeper is AHEAD of just holding by $${ahead[1]}`
    : /even with just holding/.test(score) ? "the keeper is even with just holding" : "no verdict";
}

function recordLine(d: DecisionRecord): string {
  const who = d.by === "llm" ? "LLM chose" : d.xby ? `rules chose, ${d.xby} explained` : "rules chose";
  return [
    `HCS #${d.seq}`, utc(d.at), `action ${d.act}`, `status ${d.status}`, who, `allowed ${d.allowed.join("/")}`,
    `position value ${money(d.n.valueUsd)}`, d.n.netUsd !== undefined ? `expected net ${money(d.n.netUsd)}` : "", d.n.costUsd !== undefined ? `cost ${money(d.n.costUsd)}` : "",
    `pool tick ${d.n.tick}`, `range [${d.n.range.join(", ")}]`, d.n.newRange ? `new range [${d.n.newRange.join(", ")}]` : "",
    d.pos ? `position #${d.pos}` : "", d.newPos ? `new position #${d.newPos}` : "", d.approvedBy ? `approved by ${d.approvedBy}` : "",
    d.score ? `score since the first position: ${d.score} => ${verdict(d.score)}` : "", `why: ${d.why}`, d.err ? `error: ${d.err}` : "", d.tx?.length ? `${d.tx.length} txs` : "",
    d.correction ? `CORRECTED by HCS #${d.correction.seq}: ${d.correction.note}` : "",
  ].filter(Boolean).join(" | ");
}

function context(chain: "hedera" | "sepolia", decisions: DecisionRecord[], cfg: Pick<ConfigRecord, "agent" | "pool" | "llm" | "guardrails" | "approvals"> | null, now: number) {
  const last = decisions.slice(0, 40);
  const day = decisions.filter((d) => now - d.at < 86400);
  const moves = decisions.filter((d) => d.status === "executed");
  const g = cfg?.guardrails;
  return [
    `Now: ${utc(now)}. Chain: ${chain === "hedera" ? "Hedera testnet, SaucerSwap V2 (USDC/WHBAR)" : "Ethereum Sepolia testnet, Uniswap v3 (USDC/WETH; WETH valued at the pool's own testnet price, not the real ETH price)"}.`,
    cfg ? `Config (HCS): agent ${cfg.agent}; pool ${cfg.pool}; LLM ${cfg.llm}; approvals: ${cfg.approvals}.` : "No config record found.",
    g ? `Guardrails: at most ${g.maxRebalancesPer24h} moves per 24h; a move must beat holding by at least $${g.minNetBenefitUsd}; max position $${g.maxPositionUsd}; ask the owner above $${g.askAboveUsd}; max loss vs holding ${g.maxLossVsHoldPct}%.` : "",
    (() => { const s = decisions.find((d) => d.score); return s ? `Latest score (HCS #${s.seq}): ${verdict(s.score!)}.` : "No score recorded yet."; })(),
    `Counts:${decisions.length} decision records loaded (newest ${last.length} below); ${moves.length} executed moves in total; ${day.length} records and ${day.filter((d) => d.status === "executed").length} executed moves in the last 24 hours.`,
    moves[0] ? `Last executed move: HCS #${moves[0].seq} at ${utc(moves[0].at)} (${moves[0].act}).` : "No executed moves yet.",
    "Records, newest first:",
    ...last.map(recordLine),
  ].filter(Boolean).join("\n");
}

const SYSTEM = `You are Blackbox, an AI keeper that manages a concentrated-liquidity LP position on testnet. You answer the owner's questions about your own past decisions.
Rules:
- Use ONLY the records given below. If they don't answer the question, say so plainly.
- Copy every number exactly as it appears in the records (you may round dollar amounts to cents). Never compute, estimate or invent a number.
- "Expected fees" and "expected net" are the engine's 24h forecasts, not money earned. The score line is what actually happened versus just holding: repeat its BEHIND/AHEAD verdict exactly.
- Cite the records you used as "HCS #<n>".
- This chat is read-only: from here you cannot move funds, trigger a move, change settings or approve anything. The keeper itself checks the position on a schedule and moves on its own when the rules and guardrails allow; moves above the owner's ask-above limit wait for the owner's approval: one transaction from the owner's wallet, sent from the dashboard's approval card (or the CLI).
- Plain text, no markdown, at most 120 words. First person ("I held because...").`;

const NUM = /\d[\d,]*(?:\.\d+)?/g;
const nums = (s: string) => (s.match(NUM) ?? []).map((x) => x.replace(/,/g, ""));
function unchecked(reply: string, ctx: string): string[] {
  const have = new Set(nums(ctx));
  const values = [...have].map(Number);
  return [...new Set(nums(reply))].filter((x) => {
    if (have.has(x)) return false;
    const v = Number(x), dp = (x.split(".")[1] ?? "").length;
    return !values.some((c) => Math.abs(Number(c.toFixed(dp)) - v) < 1e-9 && (dp > 0 || Math.abs(c) >= 1));   // rounding of a recorded value
  });
}

async function groq(key: string, messages: { role: string; content: string }[]) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.2, max_tokens: 900, reasoning_effort: "low" }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return String((await r.json()).choices?.[0]?.message?.content ?? "").trim();
}

export async function POST(req: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return Response.json({ error: "Chat isn't set up on this deployment yet: the owner needs to add GROQ_API_KEY in the Vercel project settings." }, { status: 503 });

  let body: { chain?: string; messages?: Chat[] };
  try { body = await req.json(); } catch { return Response.json({ error: "bad request" }, { status: 400 }); }
  const chain = body.chain === "sepolia" ? "sepolia" : "hedera";
  const history = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 500) }));
  if (!history.length || history[history.length - 1].role !== "user") return Response.json({ error: "ask a question" }, { status: 400 });

  let feed;
  try { feed = await loadFeed(); } catch (e) { return Response.json({ error: `Couldn't read the records from the Hedera mirror node: ${(e as Error).message}` }, { status: 502 }); }
  const decisions = chain === "sepolia" ? feed.sepolia.decisions : feed.decisions;
  const cfg = chain === "sepolia" ? feed.sepolia.config : feed.config;
  const ctx = context(chain, decisions, cfg, Date.now() / 1000);
  const messages = [{ role: "system", content: `${SYSTEM}\n\nRECORDS (from HCS topic ${feed.topic}):\n${ctx}` }, ...history];

  try {
    const clean = (t: string) => t.normalize("NFKC").replace(/[‐-―]/g, "-").replace(/[   ]/g, " ").replace(/\*\*|__|`/g, "").trim();
    let reply = clean(await groq(key, messages));
    let bad = unchecked(reply, ctx);
    if (bad.length) {
      reply = clean(await groq(key, [...messages, { role: "assistant", content: reply },
        { role: "user", content: `These numbers are not in the records: ${bad.join(", ")}. Answer again using only numbers copied from the records, or leave numbers out.` }]));
      bad = unchecked(reply, ctx);
    }
    if (bad.length || !reply) {
      const d = decisions[0];
      return Response.json({ reply: `I couldn't give an answer I could check against my records, so I won't guess.${d ? ` My latest record is HCS #${d.seq}: ${d.act}, because ${d.why}` : ""}`, cites: d ? [{ seq: d.seq, ts: d.ts }] : [], model: MODEL, checked: false });
    }
    const bySeq = new Map(decisions.map((d) => [d.seq, d.ts] as const));
    if (cfg) bySeq.set(cfg.seq, cfg.ts);
    const cites = [...new Set([...reply.matchAll(/#\s?(\d+)/g)].map((m) => Number(m[1])))].filter((s) => bySeq.has(s)).map((seq) => ({ seq, ts: bySeq.get(seq)! }));
    return Response.json({ reply, cites, model: MODEL, checked: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
