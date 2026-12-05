"use client";
// The keeper's decision log, straight from its HCS topic. Every row links to its consensus record on HashScan,
// and every executed action links to its transactions.
import { useMounted } from "@/lib/utils";
import { hashscan, tickToHbarUsd, type DecisionRecord } from "@/lib/feed";

const STATUS: Record<DecisionRecord["status"], { label: string; color: string; icon: string }> = {
  "held": { label: "Held", color: "var(--text-secondary)", icon: "○" },
  "executed": { label: "Executed", color: "var(--good)", icon: "✓" },
  "awaiting-approval": { label: "Asked owner", color: "var(--warning)", icon: "?" },
  "blocked": { label: "Blocked by guardrail", color: "var(--critical)", icon: "✕" },
  "failed": { label: "Failed", color: "var(--critical)", icon: "!" },
};
const when = (s: number) => new Date(s * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const rng = (r: [number, number]) => `$${tickToHbarUsd(r[1]).toFixed(3)}–$${tickToHbarUsd(r[0]).toFixed(3)}`;

export default function DecisionLog({ decisions, selectedSeq, onSelect }: { decisions: DecisionRecord[]; selectedSeq?: number; onSelect?: (seq: number) => void }) {
  const mounted = useMounted();
  if (!decisions.length) return <p className="muted text-sm">No decisions logged yet.</p>;
  return (
    <ol className="divide-y" style={{ borderColor: "var(--line)" }}>
      {decisions.map((d) => {
        const s = STATUS[d.status];
        return (
          <li key={d.seq} className={`py-4 grid gap-1 sm:grid-cols-[9rem_1fr] sm:gap-4 ${d.seq === selectedSeq ? "-mx-3 rounded-lg bg-emerald-400/5 px-3 ring-1 ring-emerald-400/25" : ""}`} style={{ borderColor: "var(--line)" }}>
            <div className="text-sm">
              <div className="font-semibold">{d.act}</div>
              <div style={{ color: s.color }} className="text-xs font-medium"><span aria-hidden>{s.icon} </span>{s.label}</div>
              <div className="muted text-xs mt-1">{mounted ? when(d.at) : "\u00a0"}</div>
            </div>
            <div className="text-sm">
              <p>{d.why}</p>
              <p className="muted text-xs mt-1">
                Position #{d.pos} · ${d.n.valueUsd.toFixed(2)} · range {rng(d.n.range)}
                {d.n.newRange && d.status !== "held" ? <> → {rng(d.n.newRange)}</> : null}
                {" · "}{d.by === "llm" ? "picked by the LLM within the allowed moves" : "rules pick"}
                {d.approvedBy ? <> · approved by {d.approvedBy}</> : null}
              </p>
              {d.err && <p className="text-xs mt-1" style={{ color: "var(--critical)" }}>{d.err}</p>}
              <p className="text-xs mt-1 flex flex-wrap gap-x-3">
                <a className="link" href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer">HCS #{d.seq}</a>
                {d.tx?.map((h, i) => <a key={h} className="link" href={hashscan.tx(h)} target="_blank" rel="noreferrer">tx {i + 1}</a>)}
                {d.newPos && <span className="muted">new position #{d.newPos}</span>}
                {onSelect && (d.seq === selectedSeq
                  ? <span className="text-emerald-300">shown in the workflow above</span>
                  : <button type="button" className="link" onClick={() => onSelect(d.seq)}>Show this run</button>)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
