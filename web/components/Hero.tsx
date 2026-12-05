"use client";
import BackgroundPaths from "./ui/background-paths";
import { TextShimmer } from "./ui/text-shimmer";
import { NumberTicker } from "./ui/number-ticker";
import { InteractiveHoverButton } from "./ui/interactive-hover-button";
import { hashscan } from "@/lib/feed";
import { useMounted } from "@/lib/utils";

export interface HeroProps {
  agent: string; topic: string; pos?: string; online: boolean;
  valueUsd?: number; hbarUsd?: number; inRange: boolean | null; score?: string; lastCheck?: number;
}

const ago = (s?: number) => {
  if (!s) return "";
  const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export default function Hero(p: HeroProps) {
  const mounted = useMounted();
  return (
    <BackgroundPaths className="min-h-[640px] items-stretch bg-transparent dark:bg-transparent text-emerald-300/80 dark:text-emerald-300/80" count={48} angle={-6} speed={0.6}>
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col px-5 text-zinc-50 sm:px-8">
        <nav className="flex items-center justify-between py-6 text-sm">
          <div className="flex items-center gap-2 font-semibold tracking-tight text-zinc-50">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30">◇</span>
            Rangekeeper
          </div>
          <div className="flex items-center gap-4 text-zinc-400">
            <a className="hover:text-zinc-100" href="#log">Decisions</a>
            <a className="hover:text-zinc-100" href="#guardrails">Guardrails</a>
            <a className="hover:text-zinc-100" href={hashscan.topic(p.topic)} target="_blank" rel="noreferrer">HashScan ↗</a>
          </div>
        </nav>

        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-zinc-900/60 px-3 py-1 text-xs backdrop-blur">
            <span className={`h-1.5 w-1.5 rounded-full ${p.online ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"}`} />
            {p.online
              ? <TextShimmer as="span" duration={2.4} className="[--base-color:#71717a] [--base-gradient-color:#ecfdf5]">{`${p.agent} is watching position #${p.pos ?? "?"}`}</TextShimmer>
              : <span className="text-zinc-400">{p.agent} · keeper offline · last logged decision {mounted ? ago(p.lastCheck) : ""}</span>}
          </div>
          <h1 className="max-w-3xl text-balance text-5xl font-semibold tracking-tight text-zinc-50 sm:text-6xl">
            Your liquidity, <span className="bg-gradient-to-r from-emerald-300 to-sky-400 bg-clip-text text-transparent">kept in range.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-balance text-base text-zinc-400 sm:text-lg">
            An AI keeper for SaucerSwap V2 on Hedera. It moves your range only when the math says it beats doing nothing,
            asks you first above your limit, and writes every decision to Hedera.
          </p>

          <div className="mt-10 grid w-full max-w-4xl grid-cols-2 gap-3 text-left lg:grid-cols-4">
            <div className="glass p-4">
              <div className="text-xs text-zinc-400">Position value</div>
              <div className="mt-1 text-2xl font-semibold num">
                {p.valueUsd !== undefined ? <>$<NumberTicker value={p.valueUsd} decimalPlaces={2} className="tracking-normal" /></> : "–"}
              </div>
            </div>
            <div className="glass p-4">
              <div className="text-xs text-zinc-400">HBAR price (pool)</div>
              <div className="mt-1 text-2xl font-semibold num">{p.hbarUsd !== undefined ? `$${p.hbarUsd.toFixed(4)}` : "–"}</div>
            </div>
            <div className="glass p-4">
              <div className="text-xs text-zinc-400">Range status</div>
              <div className="mt-2">
                {p.inRange === null ? "–" : p.inRange
                  ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-sm font-medium text-emerald-300 ring-1 ring-emerald-400/25">✓ In range, earning fees</span>
                  : <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 px-2.5 py-1 text-sm font-medium text-amber-300 ring-1 ring-amber-400/25">! Out of range</span>}
              </div>
            </div>
            <div className="glass p-4">
              <div className="text-xs text-zinc-400">Vs just holding</div>
              <div className="mt-1 text-sm leading-snug text-zinc-200">{p.score ?? "No score yet."}</div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <a href="#log"><InteractiveHoverButton className="border-white/15 bg-zinc-950 text-zinc-50">See every decision</InteractiveHoverButton></a>
            <a className="text-sm text-zinc-400 hover:text-zinc-100" href={hashscan.topic(p.topic)} target="_blank" rel="noreferrer">Verify on Hedera ↗</a>
          </div>
        </div>
      </div>
    </BackgroundPaths>
  );
}
