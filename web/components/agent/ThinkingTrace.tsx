"use client";
// The keeper's reasoning for one decision, played back step by step from that decision's HCS record, then folded into
// "Decided in N steps". It is a replay of what was logged, not a live simulation; the footer says which record it is.
// Original code, made in the style of the "thinking / reasoning" disclosure components on 21st.dev.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Loader2, Minus, X } from "lucide-react";
import { stepsFor, type State } from "@/components/Workflow";
import { hashscan, type ConfigRecord, type DecisionRecord } from "@/lib/feed";

const MARK: Record<State, { cls: string; icon: React.ReactNode }> = {
  done: { cls: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/30", icon: <Check className="h-3 w-3" /> },
  skipped: { cls: "text-zinc-500 bg-zinc-800/70 ring-zinc-600/40", icon: <Minus className="h-3 w-3" /> },
  waiting: { cls: "text-amber-300 bg-amber-400/10 ring-amber-400/40", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
  failed: { cls: "text-red-300 bg-red-400/10 ring-red-400/40", icon: <X className="h-3 w-3" /> },
};

export function Shimmer({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-[linear-gradient(90deg,var(--cb-faint,#71717a)_0%,var(--cb-text,#fafafa)_45%,var(--cb-faint,#71717a)_90%)] bg-[length:200%_100%] bg-clip-text text-transparent [animation:rk-shimmer_1.6s_linear_infinite]">
      <style>{`@keyframes rk-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}`}</style>
      {children}
    </span>
  );
}

export default function ThinkingTrace({ decision, config }: { decision: DecisionRecord; config: Pick<ConfigRecord, "llm" | "guardrails"> | null }) {
  const steps = stepsFor(decision, config);
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(false);
  const playing = shown < steps.length;

  useEffect(() => {                                    // replay when a new decision arrives
    setShown(0); setOpen(true);
    let i = 0;
    const t = setInterval(() => { i++; setShown(i); if (i >= steps.length) { clearInterval(t); setTimeout(() => setOpen(false), 1400); } }, 320);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decision.seq]);

  const visible = open ? steps.slice(0, Math.max(shown, playing ? shown : steps.length)) : [];
  return (
    <div className="text-sm">
      <button type="button" onClick={() => !playing && setOpen((o) => !o)} className="flex items-center gap-2 text-left" aria-expanded={open}>
        {playing ? <Shimmer>Thinking… {steps[Math.min(shown, steps.length - 1)].title.toLowerCase()}</Shimmer>
          : <span className="cb-muted">Decided <b className="text-[var(--cb-text)]">{decision.act}</b> in {steps.length} steps</span>}
        {!playing && <ChevronDown className={`h-4 w-4 cb-faint transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mt-3 space-y-2 overflow-hidden border-l border-white/10 pl-4">
            {visible.map((s) => {
              const Icon = s.icon;
              return (
                <motion.li key={s.key} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-start gap-2.5">
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ring-1 ${MARK[s.state].cls}`}>{MARK[s.state].icon}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium"><Icon className="h-3.5 w-3.5 cb-faint" />{s.title}</div>
                    <div className="cb-muted break-words text-[13px] leading-snug">{s.detail}</div>
                  </div>
                </motion.li>
              );
            })}
            {!playing && <li className="cb-faint text-xs">Replayed from <a className="underline" href={hashscan.msg(decision.ts)} target="_blank" rel="noreferrer">HCS #{decision.seq}</a>, the keeper&apos;s own record of this decision.</li>}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}
