"use client";
import { useEffect, useState } from "react";
import { KEEPER_URL, hashscan, openRequest, tickToHbarUsd, type Feed } from "@/lib/feed";
import RangeChart from "./RangeChart";
import DecisionLog from "./DecisionLog";
import ApprovalCard, { type KeeperPending } from "./ApprovalCard";
import Hero from "./Hero";
import Workflow from "./Workflow";

interface KeeperStatus { pending: KeeperPending | null; owner: { accountId: string; evm: string } }

export default function Dashboard({ initial }: { initial: Feed | null }) {
  const [feed, setFeed] = useState<Feed | null>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [keeper, setKeeper] = useState<KeeperStatus | null>(null);
  const [selected, setSelected] = useState<number | null>(null);   // HCS seq of the decision shown in the workflow; null = latest

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const r = await fetch("/api/feed", { cache: "no-store" });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (!stop) { setFeed(j); setErr(null); }
      } catch (e) { if (!stop) setErr((e as Error).message); }
    };
    const ping = async () => {
      try { const r = await fetch(`${KEEPER_URL}/status`, { cache: "no-store" }); if (!stop) setKeeper(r.ok ? await r.json() : null); }
      catch { if (!stop) setKeeper(null); }
    };
    pull(); ping();
    const a = setInterval(pull, 15_000), b = setInterval(ping, 5_000);
    return () => { stop = true; clearInterval(a); clearInterval(b); };
  }, []);

  if (!feed) return <main className="mx-auto max-w-5xl p-6"><p>Couldn't load the decision log from the Hedera mirror node{err ? `: ${err}` : ""}.</p></main>;

  const latest = feed.decisions[0];
  const scored = feed.decisions.find((d) => d.score);
  const range = latest ? (latest.status === "executed" && latest.n.newRange ? latest.n.newRange : latest.n.range) : null;
  const tick = feed.live?.tick ?? latest?.n.tick;
  const inRange = range && tick !== undefined ? tick >= range[0] && tick < range[1] : null;
  const request = openRequest(feed);
  const g = feed.config?.guardrails;
  const owner = feed.config?.owner ?? keeper?.owner;
  const shown = feed.decisions.find((d) => d.seq === selected) ?? latest;
  const pick = (seq: number) => {
    setSelected(seq === latest?.seq ? null : seq);
    document.getElementById("workflow")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const guardrails: [string, string][] = g ? [
    [`${g.maxRebalancesPer24h}`, "moves per 24 hours at most"],
    [`$${g.minNetBenefitUsd.toFixed(2)}`, "minimum expected gain over doing nothing"],
    [`$${g.askAboveUsd.toFixed(0)}`, "above this, it asks you first"],
    [`$${g.maxPositionUsd.toFixed(0)}`, "largest position it will manage"],
    [`${g.maxLossVsHoldPct}%`, "behind holding triggers an exit"],
    ["Owner", "the only place funds ever go"],
  ] : [];

  return (
    <div>
      <Hero agent={feed.config?.agent ?? latest?.agent ?? "keeper"} topic={feed.topic} pos={latest ? latest.newPos ?? latest.pos : undefined}
        online={!!keeper} valueUsd={latest?.n.valueUsd} hbarUsd={tick !== undefined ? tickToHbarUsd(tick) : undefined}
        inRange={inRange} score={scored?.score} lastCheck={latest?.at} />

      <main className="relative z-10 mx-auto -mt-10 max-w-6xl space-y-6 px-5 pb-16 sm:px-8">
        {(request || keeper?.pending) && (
          <ApprovalCard request={request} pending={keeper?.pending ?? null} ownerEvm={owner?.evm} keeperReachable={!!keeper} />
        )}

        {shown && (
          <section id="workflow" className="card scroll-mt-6 p-5">
            <Workflow decision={shown} config={feed.config} isLatest={shown === latest} />
          </section>
        )}

        <section className="card p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">HBAR price and the keeper's range</h2>
            <span className="text-xs muted">Green band: the prices your liquidity covers. Dots: moves the keeper made.</span>
          </div>
          <RangeChart decisions={feed.decisions} live={feed.live} />
        </section>

        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <section id="log" className="card scroll-mt-6 p-5">
            <h2 className="text-lg font-semibold">What the keeper decided, and why</h2>
            <p className="mb-2 text-xs muted">Newest first. Each entry is a message on Hedera's consensus service that only the keeper can post.</p>
            <DecisionLog decisions={feed.decisions} selectedSeq={shown?.seq} onSelect={pick} />
          </section>
          <aside id="guardrails" className="card h-fit scroll-mt-6 p-5 text-sm">
            <h2 className="text-lg font-semibold">Your guardrails</h2>
            {g ? (
              <ul className="mt-3 space-y-3">
                {guardrails.map(([v, t]) => (
                  <li key={t} className="flex items-baseline gap-3">
                    <span className="min-w-14 font-semibold text-emerald-300 num">{v}</span><span className="muted">{t}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 muted">Guardrails appear when the keeper posts its config record.</p>}
            {feed.config && (
              <p className="mt-4 text-xs muted">
                Published on Hedera in <a className="link" href={hashscan.msg(feed.config.ts)} target="_blank" rel="noreferrer">HCS #{feed.config.seq}</a>.
                Rules decide what's allowed; {feed.config.llm} picks among those moves.
              </p>
            )}
          </aside>
        </div>

        <footer className="pt-2 text-xs muted">
          Data: Hedera mirror node (decision log and live pool price), refreshed every 15 seconds.
          {owner && <> Owner <a className="link" href={hashscan.account(owner.accountId)} target="_blank" rel="noreferrer">{owner.accountId}</a>.</>}
          {err && <span style={{ color: "var(--critical)" }}> Last refresh failed: {err}</span>}
        </footer>
      </main>
    </div>
  );
}
