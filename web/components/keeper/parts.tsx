"use client";
// Blackbox's dashboard pieces in the Corbel look (21st.dev). Every number comes from the keeper's HCS records or the
// live pool price on the Hedera mirror node; nothing here is sample data.
// The gauge and tiles are adapted from Corbel's Gauge and KpiTile (Code and Chill,
// https://21st.dev/@codeandchill/components/corbel-sales-dashboard, MIT). See THIRD_PARTY_NOTICES.md.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { Bot, Check, CircleSlash, ExternalLink, Hand, HelpCircle, ListChecks, ShieldCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { Count, InfoDot, Land, IN_OUT, BACK, EXPO } from "@/components/ui/corbel";
import { hashscan, tickToHbarUsd, type ConfigRecord, type DecisionRecord } from "@/lib/feed";
import { useMounted } from "@/lib/utils";

/* ── helpers over the real records ─────────────────────────────────────── */
export const usd = (x: number, d = 2) => (x < 0 ? "−$" : "$") + Math.abs(x).toFixed(d);
export const when = (s: number) => new Date(s * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const ago = (s: number) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
/** The range the position holds after this record (the new one if it was executed). */
export const rangeAfter = (d: DecisionRecord) => (d.status === "executed" && d.n.newRange ? d.n.newRange : d.n.range);
/** "vs just holding" in dollars, read from the record's own score sentence. */
export function vsHold(score?: string): number | null {
  if (!score) return null;
  const behind = score.match(/\$(\d+(?:\.\d+)?) better off just holding/);
  if (behind) return -Number(behind[1]);
  const ahead = score.match(/\$(\d+(?:\.\d+)?) ahead of just holding/);
  if (ahead) return Number(ahead[1]);
  return /even with just holding/.test(score) ? 0 : null;
}

export const STATUS: Record<DecisionRecord["status"], { label: string; color: string; Icon: typeof Check }> = {
  held: { label: "Held", color: "var(--cb-faint)", Icon: Hand },
  executed: { label: "Executed", color: "var(--cb-up)", Icon: Check },
  "awaiting-approval": { label: "Asked owner", color: "var(--cb-warn)", Icon: HelpCircle },
  blocked: { label: "Blocked by guardrail", color: "var(--cb-down)", Icon: CircleSlash },
  failed: { label: "Failed", color: "var(--cb-down)", Icon: X },
};

export function StatusTag({ s }: { s: DecisionRecord["status"] }) {
  const { label, color, Icon } = STATUS[s];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold" style={{ color }}>
      <Icon size={13} strokeWidth={2.4} aria-hidden="true" />{label}
    </span>
  );
}

/* ── stat tiles ────────────────────────────────────────────────────────── */
export function Tile({ i, tone, label, tip, children, foot, art }: {
  i: number; tone: "sky" | "mint" | "lemon" | "coral"; label: string; tip: string; children: ReactNode; foot: ReactNode; art?: ReactNode;
}) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 content-between gap-3 px-5 pb-4 pt-[18px] max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.2 + i * 0.08 }}
      whileHover={{ y: -3, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">{label} <InfoDot text={tip} /></h2>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">{children}</div>
        {art && <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">{art}</div>}
      </div>
      <div className="cb-muted border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-[12.5px] leading-snug">{foot}</div>
    </motion.article>
  );
}

/** HBAR price from each decision record plus the live pool price. */
export function PriceSpark({ prices }: { prices: number[] }) {
  const id = useId().replace(/:/g, "");
  if (prices.length < 2) return null;
  const lo = Math.min(...prices), hi = Math.max(...prices), span = hi - lo || hi * 0.001;
  const xy = prices.map((v, i) => [4 + (i * 76) / (prices.length - 1), 34 - ((v - lo) / span) * 28] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1]!;
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs><linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.28 }} /><stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} /></linearGradient></defs>
      <motion.path d={`${line} L80 40 L4 40 Z`} fill={`url(#${id}g)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 1 }} />
      <motion.path d={line} fill="none" stroke="var(--cb-c1)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: IN_OUT, delay: 0.45 }} />
      <motion.circle cx={end[0]} cy={end[1]} r={3.2} fill="var(--cb-surface)" stroke="var(--cb-c1)" strokeWidth={2.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: BACK, delay: 1.6 }} />
    </svg>
  );
}

/** Share of the 24-hour move budget used (guardrail). */
export function BudgetRing({ used, max }: { used: number; max: number }) {
  const share = Math.min(1, used / Math.max(1, max));
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-c3)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: share }} transition={{ duration: 1.4, ease: IN_OUT, delay: 0.45 }} />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">{used}/{max}</b>
    </span>
  );
}

/* ── where the price sits in the range: one tweened value drives arc, knob, ticks and figure ── */
const TICKS = 31;
const ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI, r1 = 104, r2 = i % 5 === 0 ? 113 : 109;
  return { x1: 120 + r1 * Math.cos(a), y1: 125 - r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a) };
});

export function RangeGauge({ tick, range, price = tickToHbarUsd, digits = 4 }: { tick: number; range: [number, number]; price?: (t: number) => number; digits?: number }) {
  const reduce = useReducedMotion();
  const raw = (range[1] - tick) / (range[1] - range[0]);           // 0 = bottom of range (cheapest HBAR), 1 = top
  const inRange = raw >= 0 && raw < 1;
  const pct = Math.max(0, Math.min(100, raw * 100));
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) { v.set(pct); return; }
    const c = animate(v, pct, { duration: 1.7, delay: first.current ? 0.45 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [pct, reduce, v]);
  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => `${Math.round(x)}%`);
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, "change", (x) => { const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1; setLit((p) => (p === n ? p : n)); });
  const edge = Math.min(pct, 100 - pct);
  const note: [string, string] = !inRange
    ? ["Out of range", "The position earns no fees until the price comes back or the keeper moves the range."]
    : edge < 15 ? ["Close to the edge", "The keeper may recenter or widen if the math says it beats holding."]
    : ["In range, earning fees", "The price sits comfortably inside the range."];
  return (
    <div className="grid gap-3">
      <div className="relative mx-auto mt-0.5 w-full max-w-[290px]">
        <svg viewBox="0 0 240 136" className="block h-auto w-full overflow-visible" role="img" aria-label={`Price is ${Math.round(pct)}% of the way through the range`}>
          <g>{TICK_LINES.map((t, i) => <line key={i} {...t} stroke="var(--cb-primary)" strokeWidth={2} strokeLinecap="round" style={{ opacity: i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }} />)}</g>
          <path d={ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
          <motion.path d={ARC} fill="none" stroke="var(--cb-c1)" strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
          <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke={inRange ? "var(--cb-primary)" : "var(--cb-down)"} strokeWidth={3} />
          <motion.circle r={4} cx={kx} cy={ky} fill={inRange ? "var(--cb-primary)" : "var(--cb-down)"} />
        </svg>
        <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
          <motion.b className="text-[34px] font-semibold leading-none tracking-[-0.035em]">{txt}</motion.b>
          <small className="cb-faint text-xs">through the range</small>
        </div>
      </div>
      <div className="flex justify-between text-[12px]">
        <span className="cb-faint">low <b className="text-[var(--cb-text)]">${price(range[1]).toFixed(digits)}</b></span>
        <span className="cb-faint">now <b className="text-[var(--cb-text)]">${price(tick).toFixed(digits)}</b></span>
        <span className="cb-faint">high <b className="text-[var(--cb-text)]">${price(range[0]).toFixed(digits)}</b></span>
      </div>
      <div className="grid gap-1" aria-live="polite">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: inRange ? undefined : "var(--cb-down)" }}>
          {inRange ? <Check size={15} aria-hidden="true" /> : <TriangleAlert size={15} aria-hidden="true" />}{note[0]}
        </h3>
        <p className="cb-muted text-[12.5px]">{note[1]}</p>
      </div>
    </div>
  );
}

/* ── the agent's feed: each HCS record as a message from the keeper ────── */
export function AgentFeed({ decisions, config, limit, onOpen }: { decisions: DecisionRecord[]; config: ConfigRecord | null; limit?: number; onOpen: (seq: number) => void }) {
  const mounted = useMounted();
  const rows = limit ? decisions.slice(0, limit) : decisions;
  if (!rows.length) return <p className="cb-muted text-sm">No decisions logged yet.</p>;
  return (
    <ol className="m-0 grid list-none gap-4 p-0">
      {rows.map((d, i) => (
        <motion.li key={d.seq} className="flex gap-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EXPO, delay: 0.1 + i * 0.06 }}>
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]"><Bot size={17} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
              <b className="font-semibold">{d.agent}</b>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-well)] px-2 py-0.5 text-[11px] font-semibold cb-muted">
                {d.by === "llm" ? <><Sparkles size={11} aria-hidden="true" />LLM pick{config ? ` · ${config.llm.replace(/^[^:]+:/, "")}` : ""}</> : d.xby ? <><ListChecks size={11} aria-hidden="true" />Rules pick · <Sparkles size={11} aria-hidden="true" />explained by LLM</> : <><ListChecks size={11} aria-hidden="true" />Rules pick</>}
              </span>
              <span className="cb-faint">{mounted ? ago(d.at) : ""}</span>
            </div>
            <div className="mt-1.5 rounded-[16px] rounded-tl-[6px] bg-[var(--cb-glass-2)] p-3 shadow-[inset_0_0_0_1px_var(--cb-line)]">
              <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold">
                <span className="rounded-full bg-[var(--cb-pill)] px-2.5 py-0.5 text-[11.5px] text-[var(--cb-on-pill)]">{d.act}</span>
                <StatusTag s={d.status} />
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed">{d.why}</p>
              {d.err && <p className="mt-1 text-[12.5px]" style={{ color: "var(--cb-down)" }}>{d.err}</p>}
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                <button type="button" onClick={() => onOpen(d.seq)} className="font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current">See how it decided</button>
                <a className="cb-muted inline-flex items-center gap-1 hover:text-[var(--cb-text)]" href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer">HCS #{d.seq}<ExternalLink size={11} aria-hidden="true" /></a>
                {d.tx?.map((h, k) => <a key={h} className="cb-muted inline-flex items-center gap-1 hover:text-[var(--cb-text)]" href={hashscan.tx(h)} target="_blank" rel="noreferrer">tx {k + 1}<ExternalLink size={11} aria-hidden="true" /></a>)}
              </p>
            </div>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

/* ── the full log as a table ───────────────────────────────────────────── */
export function DecisionsTable({ decisions, onOpen }: { decisions: DecisionRecord[]; onOpen: (seq: number) => void }) {
  const mounted = useMounted();
  return (
    <div className="cb-scroll overflow-x-auto">
      <table className="w-full border-collapse text-[13.5px]">
        <thead>
          <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
            {["HCS", "When", "Decision", "Status", "Chosen by", "Position", "Expected vs doing nothing", "Proof"].map((h, i) => (
              <th key={h} scope="col" className={`whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold first:pl-5 last:pr-5 ${i === 1 ? "max-md:hidden" : ""} ${i === 4 || i === 6 ? "max-lg:hidden" : ""} ${i >= 5 && i <= 6 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {decisions.map((d, i) => (
            <motion.tr key={d.seq} tabIndex={0} onClick={() => onOpen(d.seq)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(d.seq); } }}
              aria-label={`Decision ${d.act}, ${STATUS[d.status].label}, HCS message ${d.seq}. Open details.`}
              className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.035 + 0.1 }}>
              <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-semibold">#{d.seq}</td>
              <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-md:hidden">{mounted ? when(d.at) : ""}</td>
              <td className="whitespace-nowrap px-3.5 py-1.5 font-semibold">{d.act}</td>
              <td className="whitespace-nowrap px-3.5 py-1.5"><StatusTag s={d.status} /></td>
              <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-lg:hidden">{d.by === "llm" ? "LLM, within allowed moves" : d.xby ? "Rules (LLM explained)" : "Rules"}</td>
              <td className="whitespace-nowrap px-3.5 py-1.5 text-right">{usd(d.n.valueUsd)}</td>
              <td className="whitespace-nowrap px-3.5 py-1.5 text-right max-lg:hidden">{d.act === "HOLD" || d.n.netUsd === undefined ? <span className="cb-faint">–</span> : `${d.n.netUsd >= 0 ? "+" : ""}${usd(d.n.netUsd)} / 24h`}</td>
              <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 text-[12.5px]" onClick={(e) => e.stopPropagation()}>
                <a className="underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current" href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer">HCS</a>
                {d.tx?.length ? <span className="cb-faint"> · {d.tx.length} tx</span> : null}
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── guardrails and the agent's identity ───────────────────────────────── */
export function GuardrailsView({ config, movesUsed }: { config: ConfigRecord | null; movesUsed: number }) {
  if (!config) return <Land className="cb-pane p-5"><p className="cb-muted">Guardrails appear once the keeper posts its config record to Hedera.</p></Land>;
  const g = config.guardrails;
  const rails: [string, string, string][] = [
    [`${movesUsed}/${g.maxRebalancesPer24h}`, "Moves in the last 24 hours", `At most ${g.maxRebalancesPer24h} rebalances a day, so fees and gas can't be churned away.`],
    [usd(g.minNetBenefitUsd), "Minimum expected gain", "A move must beat doing nothing by at least this much over 24 hours, after costs."],
    [`$${g.askAboveUsd.toFixed(0)}`, "Asks you first above", "Bigger moves wait for the owner's signed approval. Requests expire after 10 minutes."],
    [`$${g.maxPositionUsd.toFixed(0)}`, "Largest position managed", "The keeper refuses to manage more than this."],
    [`${g.maxLossVsHoldPct}%`, "Behind holding triggers an exit", "If the position falls this far behind just holding, the keeper exits."],
    ["Owner only", "Where funds can go", "Withdrawals and new positions always go to the owner's account, never anywhere else."],
  ];
  const id: [string, ReactNode][] = [
    ["Agent", config.agent],
    ["Owner", <a key="o" className="underline decoration-[var(--cb-line-2)] underline-offset-[3px]" href={hashscan.account(config.owner.accountId)} target="_blank" rel="noreferrer">{config.owner.accountId}</a>],
    ["Pool", <a key="p" className="underline decoration-[var(--cb-line-2)] underline-offset-[3px]" href={hashscan.contract(config.pool)} target="_blank" rel="noreferrer">SaucerSwap V2 {config.pool}</a>],
    ["Position", `#${config.pos}`],
    ["Model", config.llm],
    ["Approvals", config.approvals],
    ["Published", <a key="c" className="underline decoration-[var(--cb-line-2)] underline-offset-[3px]" href={hashscan.msg(config.ts)} target="_blank" rel="noreferrer">HCS #{config.seq}</a>],
  ];
  return (
    <div className="grid grid-cols-12 gap-4">
      <section aria-label="Guardrails" className="col-span-12 grid gap-4 sm:grid-cols-2 xl:col-span-8 xl:grid-cols-3">
        {rails.map(([v, t, d], i) => (
          <Land key={t} i={i} as="div" className={`${i === 0 ? "cb-tile cb-mint" : "cb-pane"} grid content-start gap-1.5 rounded-[22px] p-5`}>
            <ShieldCheck size={18} aria-hidden="true" className="cb-muted" />
            <p className="mt-1 text-[26px] font-semibold leading-[1.1] tracking-[-0.025em]">{v}</p>
            <p className="text-[13.5px] font-semibold">{t}</p>
            <p className="cb-muted text-[12.5px] leading-snug">{d}</p>
          </Land>
        ))}
      </section>
      <Land i={3} className="cb-ocean col-span-12 h-fit p-5 xl:col-span-4" label="Agent identity">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Bot size={17} aria-hidden="true" />Agent identity</h2>
        <p className="cb-muted mt-1 text-[12.5px]">From the keeper's config record on Hedera. Only the keeper's key can post to its topic.</p>
        <dl className="m-0 mt-4 grid gap-2.5 text-[13px]">
          {id.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[88px_1fr] gap-3 border-t border-[var(--cb-line)] pt-2.5">
              <dt className="cb-muted">{k}</dt><dd className="m-0 min-w-0 [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      </Land>
    </div>
  );
}

export { Count };
