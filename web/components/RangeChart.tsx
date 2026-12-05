"use client";
// HBAR price (from the pool) over time, with the keeper's range as a shaded band. One series, so no legend: the title names it.
// Points are the keeper's own HCS decision records plus the live pool price; executed moves are marked and labelled.
import { useMemo, useRef, useState } from "react";
import { useMounted } from "@/lib/utils";
import { tickToHbarUsd as hbarUsd, type DecisionRecord } from "@/lib/feed";

interface Pt { at: number; tick: number; range: [number, number]; rec?: DecisionRecord }

const W = 760, H = 260, M = { l: 64, r: 16, t: 16, b: 28 };
const fmtUsd = (x: number) => "$" + (x >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(x >= 10 ? 2 : 4));
const fmtTime = (s: number) => new Date(s * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function RangeChart({ decisions, live, price = hbarUsd, asset = "HBAR" }: { decisions: DecisionRecord[]; live: { tick: number; at: number } | null; price?: (t: number) => number; asset?: string }) {
  const tickToHbarUsd = price;
  const pts: Pt[] = useMemo(() => {
    const p: Pt[] = [...decisions].reverse().map((d) => ({ at: d.at, tick: d.n.tick, range: d.status === "executed" && d.n.newRange ? d.n.newRange : d.n.range, rec: d }));
    if (live && p.length) p.push({ at: live.at, tick: live.tick, range: p[p.length - 1].range });
    return p;
  }, [decisions, live]);
  const mounted = useMounted();
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  if (pts.length < 2) return <p className="muted text-sm py-10 text-center">The chart appears after the keeper's first two decisions.</p>;

  const t0 = pts[0].at, t1 = pts[pts.length - 1].at;
  const prices = pts.flatMap((p) => [tickToHbarUsd(p.tick), tickToHbarUsd(p.range[0]), tickToHbarUsd(p.range[1])]);
  let lo = Math.min(...prices), hi = Math.max(...prices);
  const pad = (hi - lo) * 0.08 || hi * 0.01; lo -= pad; hi += pad;
  const x = (t: number) => M.l + ((t - t0) / Math.max(t1 - t0, 1)) * (W - M.l - M.r);
  const y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
  const ticks = Array.from({ length: 4 }, (_, i) => lo + ((i + 0.5) * (hi - lo)) / 4);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(tickToHbarUsd(p.tick)).toFixed(1)}`).join("");

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.at) - px) < Math.abs(x(pts[best].at) - px)) best = i; });
    setHover(best);
  };
  const h = hover !== null ? pts[hover] : null;

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`${asset} price over time with the keeper's range shaded`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={M.l - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-secondary)">{fmtUsd(v)}</text>
          </g>
        ))}
        {pts.slice(0, -1).map((p, i) => {
          const top = y(tickToHbarUsd(p.range[0])), bot = y(tickToHbarUsd(p.range[1]));   // higher tick = cheaper HBAR
          const x0 = x(p.at), x1 = x(pts[i + 1].at);
          // fill plus top and bottom edges only, so consecutive segments with the same range read as one band (no seams)
          return (
            <g key={i}>
              <rect x={x0} width={Math.max(x1 - x0, 0.5)} y={Math.min(top, bot)} height={Math.abs(bot - top)} fill="var(--band)" />
              <line x1={x0} x2={x1} y1={top} y2={top} stroke="var(--band-edge)" strokeWidth={1} />
              <line x1={x0} x2={x1} y1={bot} y2={bot} stroke="var(--band-edge)" strokeWidth={1} />
            </g>
          );
        })}
        <path d={line} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" />
        {pts.filter((p) => p.rec?.status === "executed").map((p) => (
          <g key={p.at}>
            <circle cx={x(p.at)} cy={y(tickToHbarUsd(p.tick))} r={5} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
            <text x={x(p.at)} y={y(tickToHbarUsd(p.tick)) - 10} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--text-primary)">{p.rec!.act}</text>
          </g>
        ))}
        <circle cx={x(t1)} cy={y(tickToHbarUsd(pts[pts.length - 1].tick))} r={4} fill="var(--series-1)" />
        <text x={M.l} y={H - 8} fontSize={11} fill="var(--text-secondary)">{mounted ? fmtTime(t0) : ""}</text>
        <text x={W - M.r} y={H - 8} textAnchor="end" fontSize={11} fill="var(--text-secondary)">now</text>
        {h && <line x1={x(h.at)} x2={x(h.at)} y1={M.t} y2={H - M.b} stroke="var(--text-secondary)" strokeDasharray="3 3" strokeWidth={1} />}
        {h && <circle cx={x(h.at)} cy={y(tickToHbarUsd(h.tick))} r={5} fill="var(--surface-1)" stroke="var(--series-1)" strokeWidth={2} />}
      </svg>
      {h && (
        <div className="card absolute pointer-events-none px-3 py-2 text-xs shadow-sm" style={{ left: `${Math.min((x(h.at) / W) * 100, 70)}%`, top: 8 }}>
          <div className="font-medium">{h.rec ? fmtTime(h.at) : "Live pool price"}</div>
          <div>{asset} {fmtUsd(tickToHbarUsd(h.tick))}</div>
          <div className="muted">Range {fmtUsd(tickToHbarUsd(h.range[1]))} – {fmtUsd(tickToHbarUsd(h.range[0]))}</div>
          {h.rec && <div className="muted">Keeper: {h.rec.act} ({h.rec.status})</div>}
        </div>
      )}
    </div>
  );
}
