"use client";
// The simple dashboard: one column, centred on the agent. What it decided last and why (replayed from its HCS record),
// where your position stands, a chat box to ask it about its records, and the recent log. Both chains share one layout.
// Data: the keeper's HCS topic and live pool prices via /api/feed (every 15 s); open approval requests from the keeper's
// own control endpoint when this browser can reach it (every 5 s).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MotionConfig, motion } from "motion/react";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { CORBEL_STYLE } from "@/components/ui/corbel-sales-dashboard";
import { KEEPER_URL, etherscan, hashscan, openRequest, tickToHbarUsd, tickToWethUsd, type DecisionRecord, type Feed } from "@/lib/feed";
import { useMounted } from "@/lib/utils";
import ApprovalCard, { type KeeperPending } from "../ApprovalCard";
import { RangeGauge, StatusTag, ago, rangeAfter, usd, vsHold, when } from "../keeper/parts";
import AgentOrb, { type OrbState } from "./AgentOrb";
import ThinkingTrace from "./ThinkingTrace";
import ChatPanel from "./ChatPanel";

type Chain = "hedera" | "sepolia";
interface KeeperStatus { pending: KeeperPending | null; owner: { accountId: string; evm: string } }
const CHAINS: Record<Chain, { label: string; dex: string; price: (t: number) => number; digits: number; asset: string; note: string }> = {
  hedera: { label: "Hedera", dex: "SaucerSwap V2 · USDC/WHBAR", price: tickToHbarUsd, digits: 4, asset: "HBAR", note: "HBAR price in USD, from the pool" },
  sepolia: { label: "Sepolia", dex: "Uniswap v3 · USDC/WETH", price: tickToWethUsd, digits: 0, asset: "WETH", note: "WETH at this testnet pool's own price, not the real ETH price" },
};

function Card({ children, className = "", i = 0 }: { children: React.ReactNode; className?: string; i?: number }) {
  return (
    <motion.section className={`cb-pane rounded-[22px] p-5 sm:p-6 ${className}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.05 * i, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.section>
  );
}
const Label = ({ children }: { children: React.ReactNode }) => <div className="cb-faint mb-1 text-[12px] font-medium uppercase tracking-[0.08em]">{children}</div>;

export default function AgentDashboard({ initial }: { initial: Feed | null }) {
  const [feed, setFeed] = useState<Feed | null>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [keeper, setKeeper] = useState<KeeperStatus | null>(null);
  const [chain, setChain] = useState<Chain>("hedera");
  const [chatBusy, setChatBusy] = useState(false);
  const mounted = useMounted();

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try { const r = await fetch("/api/feed", { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error); if (!stop) { setFeed(j); setErr(null); } }
      catch (e) { if (!stop) setErr((e as Error).message); }
    };
    const ping = async () => {
      try { const r = await fetch(`${KEEPER_URL}/status`, { cache: "no-store" }); if (!stop) setKeeper(r.ok ? await r.json() : null); }
      catch { if (!stop) setKeeper(null); }
    };
    pull(); ping();
    const a = setInterval(pull, 15_000), b = setInterval(ping, 5_000);
    return () => { stop = true; clearInterval(a); clearInterval(b); };
  }, []);

  const view = useMemo(() => {
    if (!feed) return null;
    const c = chain === "hedera" ? { decisions: feed.decisions, config: feed.config, live: feed.live } : { decisions: feed.sepolia.decisions, config: feed.sepolia.config, live: feed.sepolia.live ?? null };
    const latest: DecisionRecord | undefined = c.decisions[0];
    const scored = c.decisions.find((x) => x.score);
    return { ...c, latest, range: latest ? rangeAfter(latest) : null, tick: c.live?.tick ?? latest?.n.tick, scored, hold: vsHold(scored?.score) };
  }, [feed, chain]);

  if (!feed || !view) return <main className="mx-auto max-w-3xl p-6"><p>Couldn&apos;t load the decision log from the Hedera mirror node{err ? `: ${err}` : ""}.</p></main>;

  const C = CHAINS[chain];
  const { latest, config, range, tick, scored, hold, decisions } = view;
  const request = chain === "hedera" ? openRequest(feed) : null;
  const pending = chain === "hedera" ? keeper?.pending ?? null : null;
  const agent = config?.agent ?? latest?.agent ?? "keeper";
  const pos = latest ? latest.newPos ?? latest.pos : undefined;
  const now = Date.now() / 1000;
  const stale = !mounted || !latest ? false : now - latest.at > 2 * 3600;
  const orb: OrbState = chatBusy ? "thinking" : request || pending ? "waiting" : stale ? "offline" : "idle";
  const status = request || pending ? "Waiting for your approval"
    : !latest ? "No decisions yet"
    : stale ? `Paused · last record ${mounted ? ago(latest.at) : ""}`
    : `Watching position #${pos} · last record ${mounted ? ago(latest.at) : ""}`;
  const txLink = (h: string) => (chain === "sepolia" ? etherscan.tx(h) : hashscan.tx(h));

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme="dark" data-palette="sage" className="cb relative isolate min-h-screen w-full overflow-x-clip">
        <style>{CORBEL_STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>

        <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 font-bold tracking-[-0.02em]"><span className="grid h-8 w-8 place-items-center rounded-[10px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">◇</span>Rangekeeper</Link>
          <div role="tablist" aria-label="Chain" className="flex rounded-full bg-white/5 p-1 ring-1 ring-white/10">
            {(Object.keys(CHAINS) as Chain[]).map((k) => (
              <button key={k} role="tab" aria-selected={chain === k} type="button" onClick={() => setChain(k)}
                className={`relative rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${chain === k ? "text-black" : "cb-muted hover:text-[var(--cb-text)]"}`}>
                {chain === k && <motion.span layoutId="chain-pill" className="absolute inset-0 rounded-full bg-[var(--cb-text,#fafafa)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">{CHAINS[k].label}</span>
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto grid w-full max-w-3xl gap-4 px-4 pb-16 pt-6 sm:px-6">
          {/* the agent */}
          <Card i={0}>
            <div className="flex items-center gap-4">
              <AgentOrb state={orb} size={60} label={status} />
              <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold tracking-[-0.02em]">{agent}</h1>
                <p className="cb-muted text-sm">{status}</p>
                <p className="cb-faint truncate text-xs">{C.dex} · testnet</p>
              </div>
            </div>
            {latest ? (
              <div className="mt-5 grid gap-3 border-t border-white/10 pt-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[13px] font-bold tracking-wide">{latest.act}</span>
                  <StatusTag s={latest.status} />
                  <span className="cb-faint text-xs">{mounted ? when(latest.at) : ""}</span>
                </div>
                <p className="text-[15px] leading-relaxed">{latest.why}</p>
                <ThinkingTrace decision={latest} config={config} />
              </div>
            ) : <p className="cb-muted mt-4 text-sm">No decision records on this chain yet.</p>}
          </Card>

          {(request || pending) && <ApprovalCard request={request} pending={pending} ownerEvm={feed.config?.owner.evm ?? keeper?.owner.evm} keeperReachable={!!keeper} />}

          {/* the position */}
          {latest && range && tick !== undefined && (
            <Card i={1}>
              <div className="grid gap-6 sm:grid-cols-[1fr_1fr] sm:items-center">
                <div className="grid gap-4">
                  <div><Label>Position value</Label><div className="text-3xl font-semibold tracking-[-0.03em]">{usd(latest.n.valueUsd)}</div><div className="cb-faint text-xs">#{pos} · at {mounted ? when(latest.at) : ""}</div></div>
                  <div>
                    <Label>Vs just holding</Label>
                    <div className="text-2xl font-semibold tracking-[-0.02em]" style={{ color: hold === null ? undefined : hold >= 0 ? "var(--cb-up)" : "var(--cb-down)" }}>{hold === null ? "–" : (hold >= 0 ? "+" : "") + usd(hold)}</div>
                    <div className="cb-faint text-xs">{scored ? <>from <a className="underline" href={hashscan.msg(scored.ts)} target="_blank" rel="noreferrer">HCS #{scored.seq}</a>, fees and gas included</> : "not scored yet"}</div>
                  </div>
                  <div><Label>{C.asset} price</Label><div className="text-lg font-semibold">${C.price(tick).toFixed(C.digits)}</div><div className="cb-faint text-xs">{C.note}</div></div>
                </div>
                <RangeGauge tick={tick} range={range} price={C.price} digits={C.digits} />
              </div>
            </Card>
          )}

          {/* chat */}
          <Card i={2}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Ask the keeper</h2>
              <span className="cb-faint text-xs">{C.label} records</span>
            </div>
            <ChatPanel key={chain} chain={chain} agent={agent} onBusy={setChatBusy} />
          </Card>

          {/* recent log */}
          <Card i={3}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Recent decisions</h2>
              <a href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer" className="cb-muted inline-flex items-center gap-1 text-xs hover:text-[var(--cb-text)]">All on HashScan <ExternalLink className="h-3 w-3" /></a>
            </div>
            <ul className="divide-y divide-white/5">
              {decisions.slice(0, 6).map((d) => (
                <li key={d.seq} className="grid grid-cols-[auto_1fr_auto] items-start gap-3 py-3">
                  <span className="mt-0.5 w-[72px] shrink-0 text-[13px] font-bold">{d.act}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2"><StatusTag s={d.status} /><span className="cb-faint text-xs">{mounted ? when(d.at) : ""}</span></div>
                    <p className="cb-muted line-clamp-2 text-[13px]">{d.why}</p>
                    {!!d.tx?.length && <div className="mt-1 flex flex-wrap gap-2 text-[11px]">{d.tx.map((h, i) => <a key={h} className="cb-faint underline" href={txLink(h)} target="_blank" rel="noreferrer">tx {i + 1}</a>)}</div>}
                  </div>
                  <a href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer" className="cb-faint inline-flex items-center gap-0.5 text-xs hover:text-[var(--cb-text)]">#{d.seq}<ArrowUpRight className="h-3 w-3" /></a>
                </li>
              ))}
            </ul>
            <Link href="/dashboard/full" className="cb-muted mt-3 inline-flex items-center gap-1 text-xs hover:text-[var(--cb-text)]">Full dashboard: charts, guardrails, every step <ArrowUpRight className="h-3 w-3" /></Link>
          </Card>

          <p className="cb-faint px-1 text-center text-[11px]">Agent orb, thinking trace and chat box are Rangekeeper&apos;s own components, styled after AI components on 21st.dev.</p>
        </main>
      </div>
    </MotionConfig>
  );
}
