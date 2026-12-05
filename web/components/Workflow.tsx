"use client";
// How one keeper decision went, step by step, rebuilt from that decision's own HCS record (nothing here is simulated).
// Layout ideas from 21st.dev's "Agent Plan" and "AI Agent Pipeline"; the code is Rangekeeper's own.
import { motion } from "motion/react";
import { Eye, Scale, ListChecks, Sparkles, ShieldCheck, UserCheck, Zap, ScrollText, Check, X, Minus, Loader2 } from "lucide-react";
import { useMounted } from "@/lib/utils";
import { etherscan, hashscan, type ConfigRecord, type DecisionRecord } from "@/lib/feed";

export type State = "done" | "skipped" | "waiting" | "failed";
export interface Step { key: string; title: string; icon: React.ElementType; state: State; detail: React.ReactNode }

const usd = (x?: number) => (x === undefined ? "–" : (x < 0 ? "−$" : "$") + Math.abs(x).toFixed(2));

export function stepsFor(d: DecisionRecord, cfg: Pick<ConfigRecord, "llm" | "guardrails"> | null): Step[] {
  const evm = d.chain === "sepolia";
  const txLink = (h: string) => (evm ? etherscan.tx(h) : hashscan.tx(h));
  const hold = d.act === "HOLD";
  const llm: Step = d.by === "llm"
    ? { key: "llm", title: "LLM picks", icon: Sparkles, state: "done", detail: <>Chose <b>{d.act}</b> from {d.allowed.length} allowed moves{cfg ? <> ({cfg.llm})</> : null}</> }
    : d.xby
      ? { key: "llm", title: "LLM explains", icon: Sparkles, state: "done", detail: <>Only {d.allowed.length === 1 ? "one move was" : "the rules' move was"} allowed, so the LLM wrote why ({d.xby}) but did not choose</> }
      : { key: "llm", title: "LLM picks", icon: Sparkles, state: "skipped", detail: d.allowed.length <= 1 ? "Not consulted: only one move allowed" : "Rules pick used (LLM answer unusable)" };
  const guard: Step = d.status === "blocked"
    ? { key: "guard", title: "Guardrails", icon: ShieldCheck, state: "failed", detail: d.err ?? "Blocked by policy" }
    : { key: "guard", title: "Guardrails", icon: ShieldCheck, state: "done", detail: hold ? "Holding: nothing to check" : "Allowed, fresh, within your limits" };
  const approval: Step = d.status === "awaiting-approval"
    ? { key: "approve", title: "Owner approval", icon: UserCheck, state: "waiting", detail: "Waiting for the owner's signature" }
    : d.approvedBy
      ? { key: "approve", title: "Owner approval", icon: UserCheck, state: "done", detail: <>Approved by {d.approvedBy}</> }
      : { key: "approve", title: "Owner approval", icon: UserCheck, state: "skipped", detail: hold ? "Not needed" : `Not needed (below $${cfg?.guardrails.askAboveUsd ?? "?"})` };
  const exec: Step = d.status === "executed"
    ? { key: "exec", title: "Execute", icon: Zap, state: "done", detail: <>{d.tx?.length ?? 0} {evm ? "Uniswap v3" : "SaucerSwap"} txs: {d.tx?.map((h, i) => <a key={h} className="link mr-1" href={txLink(h)} target="_blank" rel="noreferrer">{i + 1}</a>)}{d.newPos ? <>→ #{d.newPos}</> : null}</> }
    : d.status === "failed"
      ? { key: "exec", title: "Execute", icon: Zap, state: "failed", detail: d.err ?? "Transaction failed" }
      : { key: "exec", title: "Execute", icon: Zap, state: d.status === "awaiting-approval" ? "waiting" : "skipped", detail: hold ? "No transaction: holding" : d.status === "awaiting-approval" ? "Runs once approved" : "Not run" };
  return [
    { key: "observe", title: "Observe", icon: Eye, state: "done", detail: <>Pool tick {d.n.tick}, position {usd(d.n.valueUsd)}</> },
    { key: "score", title: "Score vs holding", icon: Scale, state: d.score ? "done" : "skipped", detail: d.score ?? "No score in this record" },
    { key: "rules", title: "Rules decide", icon: ListChecks, state: "done", detail: <>Allowed: {d.allowed.join(", ")}{hold ? null : <> · net {usd(d.n.netUsd)}, cost {usd(d.n.costUsd)}</>}</> },
    llm, guard, approval, exec,
    { key: "log", title: "Log on Hedera", icon: ScrollText, state: "done", detail: <><a className="link" href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer">HCS message #{d.seq}</a></> },
  ];
}

const STYLE: Record<State, { ring: string; badge: React.ReactNode; label: string }> = {
  done: { ring: "ring-emerald-400/40 bg-emerald-400/10 text-emerald-300", badge: <Check className="h-3 w-3" />, label: "done" },
  skipped: { ring: "ring-zinc-600/50 bg-zinc-800/60 text-zinc-500", badge: <Minus className="h-3 w-3" />, label: "skipped" },
  waiting: { ring: "ring-amber-400/50 bg-amber-400/10 text-amber-300", badge: <Loader2 className="h-3 w-3 animate-spin" />, label: "waiting" },
  failed: { ring: "ring-red-400/50 bg-red-400/10 text-red-300", badge: <X className="h-3 w-3" />, label: "failed" },
};

export default function Workflow({ decision, config, isLatest, column = false }: { decision: DecisionRecord; config: ConfigRecord | null; isLatest: boolean; column?: boolean }) {
  const mounted = useMounted();
  const steps = stepsFor(decision, config);
  const reached = steps.reduce((k, s, i) => (s.state === "done" || s.state === "failed" ? i : k), 0);   // last step the run reached
  const when = new Date(decision.at * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      <div className={column ? "hidden" : "mb-4 flex flex-wrap items-baseline justify-between gap-2"}>
        <h2 className="text-lg font-semibold">How the keeper decided</h2>
        <span className="text-xs muted">
          {isLatest ? "Latest decision" : "Selected decision"}: <b className="text-zinc-200">{decision.act}</b> · {mounted ? when : ""} · from <a className="link" href={hashscan.msg(decision.ts)} target="_blank" rel="noreferrer">HCS #{decision.seq}</a>
        </span>
      </div>

      <div className="relative">
        {/* the pipeline rail, with a pulse travelling as far as this run got */}
        {!column && <div className="absolute left-[6%] right-[6%] top-6 hidden h-px bg-zinc-800 lg:block" />}
        {!column && <motion.div key={decision.seq} className="absolute top-6 hidden h-px bg-gradient-to-r from-emerald-400/0 via-emerald-400 to-emerald-400/0 lg:block"
          style={{ left: "6%", width: "12%" }}
          initial={{ x: "0%", opacity: 0 }}
          animate={{ x: [`0%`, `${(reached / (steps.length - 1)) * 633}%`], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.6 + reached * 0.25, repeat: Infinity, repeatDelay: 1.2, ease: "easeInOut" }} />}

        <ol className={column ? "relative grid gap-3" : "relative grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-8 lg:gap-2"}>
          {steps.map((s, i) => {
            const st = STYLE[s.state];
            const Icon = s.icon;
            return (
              <motion.li key={`${decision.seq}-${s.key}`} className={column ? "flex gap-3" : "flex gap-3 lg:flex-col lg:items-center lg:text-center"}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07, duration: 0.3 }}>
                <div className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1 ${st.ring}`}>
                  <Icon className="h-5 w-5" />
                  <span className={`absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full ring-2 ring-[var(--surface-1)] ${st.ring}`} title={st.label}>{st.badge}</span>
                  {s.state === "waiting" && <span className="absolute inset-0 animate-ping rounded-2xl ring-1 ring-amber-400/40" />}
                </div>
                <div className={column ? "min-w-0 pt-1" : "min-w-0 lg:mt-2"}>
                  <div className={`text-sm font-medium ${s.state === "skipped" ? "text-zinc-500" : "text-zinc-100"}`}>{s.title}</div>
                  <div className="mt-0.5 text-xs leading-snug text-zinc-400 [overflow-wrap:anywhere]">{s.detail}</div>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
      <p className={column ? "hidden" : "mt-4 text-xs muted"}>Rules run first and decide which moves are allowed; the LLM only picks among them, and explains the move in plain words. Every run ends with a record on Hedera. Open any decision to see its run.</p>
    </div>
  );
}
