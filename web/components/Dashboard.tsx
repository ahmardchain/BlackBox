"use client";
import { useEffect, useState } from "react";
import { KEEPER_URL, hashscan, openRequest, tickToHbarUsd, type Feed } from "@/lib/feed";
import RangeChart from "./RangeChart";
import DecisionLog from "./DecisionLog";
import ApprovalCard, { type KeeperPending } from "./ApprovalCard";

interface KeeperStatus { pending: KeeperPending | null; owner: { accountId: string; evm: string } }

function Tile({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs muted">{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      {note && <div className="text-xs muted mt-1">{note}</div>}
    </div>
  );
}

export default function Dashboard({ initial }: { initial: Feed | null }) {
  const [feed, setFeed] = useState<Feed | null>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [keeper, setKeeper] = useState<KeeperStatus | null>(null);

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

  if (!feed) return <main className="max-w-5xl mx-auto p-6"><p>Couldn't load the decision log from the Hedera mirror node{err ? `: ${err}` : ""}.</p></main>;

  const latest = feed.decisions[0];
  const scored = feed.decisions.find((d) => d.score);
  const range = latest ? (latest.status === "executed" && latest.n.newRange ? latest.n.newRange : latest.n.range) : null;
  const tick = feed.live?.tick ?? latest?.n.tick;
  const inRange = range && tick !== undefined ? tick >= range[0] && tick < range[1] : null;
  const request = openRequest(feed);
  const g = feed.config?.guardrails;
  const owner = feed.config?.owner ?? keeper?.owner;

  return (
    <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Rangekeeper</h1>
          <p className="muted text-sm">
            {feed.config?.agent ?? latest?.agent ?? "keeper"} manages a SaucerSwap V2 liquidity position on Hedera testnet, within your guardrails.
          </p>
        </div>
        <div className="text-xs muted text-right space-y-0.5">
          <div>Decision log: <a className="link" href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer">HCS topic {feed.topic}</a></div>
          {owner && <div>Owner: <a className="link" href={hashscan.account(owner.accountId)} target="_blank" rel="noreferrer">{owner.accountId}</a></div>}
          <div>Keeper: {keeper ? <span style={{ color: "var(--good)" }}>● online</span> : <span>○ not reachable from this browser</span>}</div>
        </div>
      </header>

      {(request || keeper?.pending) && (
        <ApprovalCard request={request} pending={keeper?.pending ?? null} ownerEvm={owner?.evm} keeperReachable={!!keeper} />
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Position value" value={latest ? `$${latest.n.valueUsd.toFixed(2)}` : "–"} note={latest && `#${latest.newPos ?? latest.pos}, at the pool price`} />
        <Tile label="HBAR price (pool)" value={tick !== undefined ? `$${tickToHbarUsd(tick).toFixed(4)}` : "–"}
          note={inRange === null ? undefined : inRange ? <span style={{ color: "var(--good)" }}>✓ inside your range, earning fees</span> : <span style={{ color: "var(--warning)" }}>! outside your range, not earning</span>} />
        <div className="card p-4 col-span-2">
          <div className="text-xs muted">Versus just holding the tokens</div>
          <div className="text-base font-medium mt-1">{scored?.score ?? "No score yet."}</div>
          <div className="text-xs muted mt-1">Fees earned plus price effect minus gas, from on-chain events since the keeper adopted the position.</div>
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <h2 className="font-semibold">HBAR price and the keeper's range</h2>
          <span className="text-xs muted">Shaded band: the price range your liquidity covers. Dots: moves the keeper made.</span>
        </div>
        <RangeChart decisions={feed.decisions} live={feed.live} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <section className="card p-4">
          <h2 className="font-semibold">What the keeper decided, and why</h2>
          <p className="text-xs muted mb-1">Newest first. Each entry is a message on Hedera's consensus service; the keeper alone can post to this topic.</p>
          <DecisionLog decisions={feed.decisions} />
        </section>
        <aside className="card p-4 h-fit text-sm">
          <h2 className="font-semibold">Your guardrails</h2>
          {g ? (
            <ul className="mt-2 space-y-2">
              <li>At most <b>{g.maxRebalancesPer24h}</b> moves per 24 hours</li>
              <li>Only move if it should beat doing nothing by <b>${g.minNetBenefitUsd.toFixed(2)}</b> or more</li>
              <li>Ask you first for moves above <b>${g.askAboveUsd.toFixed(0)}</b></li>
              <li>Never manage more than <b>${g.maxPositionUsd.toFixed(0)}</b></li>
              <li>Exit if the position falls <b>{g.maxLossVsHoldPct}%</b> behind just holding</li>
              <li>Funds only ever go back to the owner's account</li>
            </ul>
          ) : <p className="muted mt-2">Guardrails appear when the keeper posts its config record.</p>}
          {feed.config && (
            <p className="text-xs muted mt-3">
              Posted on-chain in <a className="link" href={hashscan.msg(feed.config.ts)} target="_blank" rel="noreferrer">HCS #{feed.config.seq}</a>.
              Decisions: rules first, then {feed.config.llm} picks among the allowed moves.
            </p>
          )}
        </aside>
      </div>

      <footer className="text-xs muted pb-6">
        Data: Hedera mirror node (decision log and live pool price), refreshed every 15 seconds.
        {err && <span style={{ color: "var(--critical)" }}> Last refresh failed: {err}</span>}
      </footer>
    </main>
  );
}
