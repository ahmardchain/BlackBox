"use client";
// Blackbox's dashboard, centred on the agent: who it is, what it decided last and why (replayed from its HCS record),
// a chat box to question it, where the position stands, the guardrails it runs under, and its log. One layout, two chains.
// Every figure on this page comes from the keeper's HCS records or a live pool read; nothing is simulated.
// Data: /api/feed (HCS topic + live pool ticks) every 15 s. The owner connects a wallet to approve the keeper's
// requests with one transaction (see OwnerApproval); visitors can connect too, but only watch.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MotionConfig, motion } from "motion/react";
import { ArrowUpRight, BadgeCheck, ExternalLink, Fingerprint, MessageSquarePlus, ScrollText, ShieldCheck, UserCheck } from "lucide-react";
import { CORBEL_STYLE, Count } from "@/components/ui/corbel";
import { etherscan, hashscan, tickToHbarUsd, tickToWethUsd, type DecisionRecord, type Feed } from "@/lib/feed";
import { useMounted } from "@/lib/utils";
import { UNIVERSAL_RESOLVER } from "@/lib/ens";
import { WalletProvider } from "@/lib/wallet";
import { approvalTx, openRequestIn } from "@/lib/approval";
import WalletButton from "./WalletButton";
import OwnerApproval, { type Tracked } from "./OwnerApproval";
import RangeChart from "../RangeChart";
import { RangeGauge, STATUS, StatusTag, ago, rangeAfter, usd, vsHold, when } from "../keeper/parts";
import AgentOrb, { type OrbState } from "./AgentOrb";
import ThinkingTrace from "./ThinkingTrace";
import ChatPanel from "./ChatPanel";

type Chain = "hedera" | "sepolia";
interface ChainCfg { agent: string; pool: string; llm: string; approvals: string; seq: number; ts: string; owner: { accountId?: string; evm: string }; guardrails: { maxRebalancesPer24h: number; minNetBenefitUsd: number; maxPositionUsd: number; askAboveUsd: number; maxLossVsHoldPct: number } }
const CHAINS: Record<Chain, { label: string; dex: string; price: (t: number) => number; digits: number; asset: string; note: string; tx: (h: string) => string; pool: (p: string) => string }> = {
  hedera: { label: "Hedera", dex: "SaucerSwap V2 · USDC/WHBAR", price: tickToHbarUsd, digits: 4, asset: "HBAR", note: "from the pool", tx: hashscan.tx, pool: hashscan.contract },
  sepolia: { label: "Ethereum Sepolia", dex: "Uniswap v3 · USDC/WETH 0.05%", price: tickToWethUsd, digits: 0, asset: "WETH", note: "this testnet pool's own price, not real ETH", tx: etherscan.tx, pool: etherscan.address },
};
const EASE = [0.16, 1, 0.3, 1] as const;
const short = (a: string) => (a.startsWith("0x") ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
const model = (m?: string) => (m ?? "").replace(/^groq:/, "").replace(/^openai\//, "");

function Card({ children, className = "", i = 0 }: { children: React.ReactNode; className?: string; i?: number }) {
  return (
    <motion.section className={`cb-pane min-w-0 rounded-[24px] p-5 sm:p-6 ${className}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.06 * i, ease: EASE }}>
      {children}
    </motion.section>
  );
}
const Label = ({ children }: { children: React.ReactNode }) => <div className="cb-faint mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.09em]">{children}</div>;
const Chip = ({ children, href }: { children: React.ReactNode; href?: string }) => {
  const cls = "inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[12px] ring-1 ring-white/10";
  return href ? <a href={href} target="_blank" rel="noreferrer" className={`${cls} hover:bg-white/10`}>{children}</a> : <span className={cls}>{children}</span>;
};
const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="cb-muted inline-flex items-center gap-1 underline decoration-white/20 underline-offset-2 hover:text-[var(--cb-text)]">{children}<ArrowUpRight className="h-3 w-3" /></a>
);

const Correction = ({ c }: { c: { seq: number; ts: string; note: string } }) => (
  <p className="mt-1 rounded-xl bg-amber-400/10 px-3 py-2 text-[12.5px] text-amber-100 ring-1 ring-amber-300/20">
    <b>Corrected</b> in <a className="underline decoration-amber-200/40" href={hashscan.msg(c.ts)} target="_blank" rel="noreferrer">HCS #{c.seq}</a>: {c.note}
  </p>
);

const chainOf = (c?: string): Chain => (c === "sepolia" ? "sepolia" : "hedera");

export default function AgentDashboard(props: { initial: Feed | null; keeper?: string | null }) {
  return <WalletProvider><Dashboard {...props} /></WalletProvider>;
}

function Dashboard({ initial, keeper: wanted = null }: { initial: Feed | null; keeper?: string | null }) {
  const [feed, setFeed] = useState<Feed | null>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [tracked, setTracked] = useState<Tracked | null>(null);
  const [chain, setChain] = useState<Chain>(chainOf(initial?.ens.keepers.find((k) => k.name === wanted?.toLowerCase())?.chain));
  const [chatBusy, setChatBusy] = useState(false);
  const mounted = useMounted();

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try { const r = await fetch(`/api/feed${wanted ? `?keeper=${encodeURIComponent(wanted)}` : ""}`, { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error); if (!stop) { setFeed(j); setErr(null); } }
      catch (e) { if (!stop) setErr((e as Error).message); }
    };
    pull();
    // poll faster while an approval this browser sent is waiting for the keeper
    const a = setInterval(pull, tracked ? 5_000 : 15_000);
    return () => { stop = true; clearInterval(a); };
  }, [!!tracked]);

  const chains = useMemo(() => {
    if (!feed) return null;
    const pack = (decisions: DecisionRecord[], config: ChainCfg | null, live: { tick: number; at: number } | null) => {
      const latest = decisions[0] as DecisionRecord | undefined;
      const scored = decisions.find((x) => x.score);
      return { decisions, config, live, latest, scored, hold: vsHold(scored?.score), range: latest ? rangeAfter(latest) : null, tick: live?.tick ?? latest?.n.tick };
    };
    return {
      hedera: pack(feed.decisions, feed.config as ChainCfg | null, feed.live),
      sepolia: pack(feed.sepolia.decisions, feed.sepolia.config as ChainCfg | null, feed.sepolia.live ?? null),
    };
  }, [feed]);

  if (!feed || !chains) return <main className="mx-auto max-w-3xl p-6"><p>Couldn&apos;t load the decision log from the Hedera mirror node{err ? `: ${err}` : ""}.</p></main>;

  const C = CHAINS[chain];
  const { latest, config, range, tick, scored, hold, decisions, live } = chains[chain];
  const request = mounted ? openRequestIn(decisions) : null;
  const ensK = feed.ens.keepers.find((k) => chainOf(k.chain) === chain);
  const ensErr = "error" in feed.ens ? feed.ens.error : null;
  const agent = ensK?.name ?? config?.agent ?? latest?.agent ?? "keeper";
  const pos = latest ? latest.newPos ?? latest.pos : undefined;
  const now = mounted ? Date.now() / 1000 : 0;
  const stale = !mounted || !latest ? false : now - latest.at > 2 * 3600;
  const lastMove = decisions.find((d) => d.status === "executed");
  const exited = lastMove?.act === "EXIT" && !lastMove.newPos;
  const orb: OrbState = chatBusy ? "thinking" : request ? "waiting" : stale || exited ? "offline" : "idle";
  const status = request ? "Waiting for the owner's approval" : !latest ? "No decisions yet" : exited ? `Exited position #${lastMove!.pos}: idle` : stale ? "Paused" : `Watching position #${pos}`;
  const g = config?.guardrails;
  const moves24 = mounted ? decisions.filter((d) => d.status === "executed" && now - d.at < 86400).length : 0;
  const executed = decisions.filter((d) => d.status === "executed");
  const approved = decisions.find((d) => d.approvedBy);
  const asked = decisions.filter((d) => d.status === "awaiting-approval").length;
  const blocked = decisions.filter((d) => d.status === "blocked").length;
  const signer = feed.config?.owner.accountId;
  const owner = ensK?.address ?? config?.owner.evm ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme="dark" data-palette="mono" className="cb relative isolate min-h-screen w-full overflow-x-clip">
        <style>{CORBEL_STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>

        {/* top bar */}
        <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between gap-3 px-4 pt-5 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5 font-bold tracking-[-0.02em]">
            <span className="grid h-9 w-9 place-items-center rounded-[11px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"><span className="block h-[38%] w-[38%] rounded-[3px] bg-current" aria-hidden="true" /></span>
            <span className="text-[17px]">Blackbox</span>
          </Link>
          <div className="flex items-center gap-2">
            <form action="/dashboard" method="get" className="hidden items-center rounded-full bg-white/[0.06] pl-3 ring-1 ring-white/10 focus-within:ring-white/30 md:flex" role="search">
              <span className="cb-faint text-[12px] font-semibold">ENS</span>
              <input name="keeper" defaultValue={wanted ?? ""} placeholder={`keeper1.${feed.ens.parent}`} aria-label="Open a keeper by ENS name" spellCheck={false}
                className="w-[190px] bg-transparent px-2 py-1.5 text-[13px] outline-none placeholder:text-zinc-500" />
              <button type="submit" className="rounded-full px-3 py-1.5 text-[12.5px] font-semibold hover:bg-white/10">Open</button>
            </form>
            <a href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer" className="hidden items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[13px] font-medium ring-1 ring-white/10 hover:bg-white/10 sm:inline-flex">
              <ScrollText className="h-3.5 w-3.5" />Audit log on HashScan
            </a>
            <a href="https://github.com/ahmardchain/BlackBox/issues/new?template=feedback.yml" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cb-primary,#9fd8b4)]/15 px-3 py-1.5 text-[13px] font-semibold text-[var(--cb-primary,#9fd8b4)] ring-1 ring-[var(--cb-primary,#9fd8b4)]/30 hover:bg-[var(--cb-primary,#9fd8b4)]/25">
              <MessageSquarePlus className="h-3.5 w-3.5" /><span className="hidden lg:inline">Give feedback</span><span className="lg:hidden">Feedback</span>
            </a>
            <span className="hidden items-center gap-1.5 rounded-full bg-amber-400/10 px-3 py-1.5 text-[12px] font-semibold text-amber-200 ring-1 ring-amber-300/20 sm:inline-flex">Testnet</span>
            <WalletButton keepers={feed.ens.keepers} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-5 sm:px-6">
          {ensErr && <p role="alert" className="mb-4 rounded-2xl bg-amber-400/10 px-4 py-3 text-[13px] text-amber-200 ring-1 ring-amber-300/20">{ensErr}{feed.ens.keepers.length ? "" : ". Showing the default log instead."}</p>}
          {/* chain switcher: one card per chain, each with its own live summary */}
          <div role="tablist" aria-label="Chain" className="mb-4 grid grid-cols-2 gap-3">
            {(Object.keys(CHAINS) as Chain[]).map((k, i) => {
              const c = chains[k], on = chain === k;
              return (
                <motion.button key={k} role="tab" aria-selected={on} type="button" onClick={() => setChain(k)}
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.05 * i, ease: EASE }}
                  className={`relative overflow-hidden rounded-[20px] p-3.5 text-left ring-1 transition sm:p-4 ${on ? "bg-white/[0.09] ring-white/30" : "bg-white/[0.03] ring-white/10 hover:bg-white/[0.06]"}`}>
                  {on && <motion.span layoutId="chain-on" className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-[var(--cb-primary,#9fd8b4)]" />}
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold sm:text-sm">{CHAINS[k].label}</span>
                    {c.latest && <span className="hidden shrink-0 sm:inline"><StatusTag s={c.latest.status} /></span>}
                  </div>
                  <div className="cb-faint truncate text-[11.5px]">{feed.ens.keepers.find((x) => chainOf(x.chain) === k)?.name ?? CHAINS[k].dex}</div>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">{c.latest ? usd(c.latest.n.valueUsd) : "–"}</span>
                    {c.hold !== null && <span className="text-[12.5px] font-semibold" style={{ color: c.hold >= 0 ? "var(--cb-up)" : "var(--cb-down)" }}>{c.hold >= 0 ? "+" : ""}{usd(c.hold)} vs hold</span>}
                  </div>
                </motion.button>
              );
            })}
          </div>

          {(request || tracked?.net === chain) && (
            <div className="mb-4">
              <OwnerApproval key={chain} net={chain} request={request} decisions={decisions} topic={feed.topic} owner={owner}
                price={(t) => "$" + C.price(t).toFixed(C.digits)} tracked={tracked} onSent={setTracked} />
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* the agent */}
            <Card i={1} className="lg:col-span-7">
              <div className="flex items-start gap-4">
                <span className="sm:hidden"><AgentOrb state={orb} size={52} label={status} /></span><span className="hidden sm:inline-grid"><AgentOrb state={orb} size={72} label={status} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h1 className="break-all text-[19px] font-semibold tracking-[-0.025em] sm:text-[22px]">{agent}</h1>
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold" style={{ color: stale ? "var(--cb-faint)" : "var(--cb-up)" }}>
                      <span className={`h-2 w-2 rounded-full bg-current ${stale ? "" : "cb-ping relative"}`} />{status}
                    </span>
                  </div>
                  <p className="cb-muted mt-0.5 text-[13px]">{C.dex}{latest && mounted ? ` · last record ${ago(latest.at)}` : ""}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Chip><BadgeCheck className="h-3.5 w-3.5" />Rules decide · LLM explains</Chip>
                    {config?.llm && <Chip>{model(config.llm)}</Chip>}
                    {config?.owner && <Chip href={chain === "hedera" && config.owner.accountId ? hashscan.account(config.owner.accountId) : etherscan.address(config.owner.evm)}>Owner {config.owner.accountId ?? short(config.owner.evm)}</Chip>}
                  </div>
                </div>
              </div>
              {latest ? (
                <div className="mt-5 grid gap-3 border-t border-white/10 pt-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Label>Latest decision</Label>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 -mt-2">
                    <span className="rounded-lg bg-white px-2.5 py-0.5 text-[13px] font-bold tracking-wide text-black">{latest.act}</span>
                    <StatusTag s={latest.status} />
                    <span className="cb-faint text-xs">{mounted ? when(latest.at) : ""}</span>
                    <a href={hashscan.msg(latest.ts)} target="_blank" rel="noreferrer" className="cb-faint text-xs underline decoration-white/20">HCS #{latest.seq}</a>
                  </div>
                  <p className="text-[15.5px] leading-relaxed">{latest.why}</p>
                  {latest.correction && <Correction c={latest.correction} />}
                  <ThinkingTrace decision={latest} config={config} />
                </div>
              ) : <p className="cb-muted mt-4 text-sm">No decision records on this chain yet.</p>}
            </Card>

            {/* chat */}
            <Card i={2} className="flex flex-col lg:col-span-5 lg:row-span-2 lg:max-h-[620px]">
              <div className="mb-4 flex items-center gap-3">
                <AgentOrb state={chatBusy ? "thinking" : "idle"} size={30} />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold leading-tight">Ask the keeper</h2>
                  <p className="cb-faint text-xs">Answers only from its {CHAINS[chain].label} records on Hedera</p>
                </div>
              </div>
              <ChatPanel key={chain} chain={chain} agent={agent} onBusy={setChatBusy} />
            </Card>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 lg:col-span-7">
              <Card i={3} className="!p-5">
                <Label>Position value</Label>
                <div className="text-[28px] font-semibold leading-none tracking-[-0.03em]">{latest ? <Count value={latest.n.valueUsd} format={(n) => usd(n)} /> : "–"}</div>
                <div className="cb-faint mt-2 text-xs">#{pos ?? "?"}{latest ? <> · <a className="underline decoration-white/20" href={hashscan.msg(latest.ts)} target="_blank" rel="noreferrer">HCS #{latest.seq}</a></> : null}</div>
              </Card>
              <Card i={4} className="!p-5">
                <Label>Vs just holding</Label>
                <div className="text-[28px] font-semibold leading-none tracking-[-0.03em]" style={{ color: hold === null ? undefined : hold >= 0 ? "var(--cb-up)" : "var(--cb-down)" }}>
                  {hold === null ? "–" : <Count value={hold} format={(n) => (hold >= 0 ? "+" : "") + usd(n)} />}
                </div>
                <div className="cb-faint mt-2 text-xs">fees − price moves − gas{scored ? <> · <a className="underline decoration-white/20" href={hashscan.msg(scored.ts)} target="_blank" rel="noreferrer">HCS #{scored.seq}</a></> : null}</div>
              </Card>
              <Card i={5} className="!p-5">
                <Label>Moves in 24 h</Label>
                <div className="flex items-baseline gap-1.5"><span className="text-[28px] font-semibold leading-none tracking-[-0.03em]">{moves24}</span><span className="cb-faint text-sm">of {g?.maxRebalancesPer24h ?? "?"} allowed</span></div>
                <div className="mt-3 flex gap-1">{Array.from({ length: g?.maxRebalancesPer24h ?? 3 }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < moves24 ? "bg-[var(--cb-primary,#9fd8b4)]" : "bg-white/10"}`} />)}</div>
                <div className="cb-faint mt-2 text-xs">{executed.length} executed in total</div>
              </Card>
              <Card i={6} className="!p-5">
                <Label>On-chain record</Label>
                <div className="flex items-baseline gap-1.5"><span className="text-[28px] font-semibold leading-none tracking-[-0.03em]"><Count value={decisions.length} format={(n) => String(Math.round(n))} /></span><span className="cb-faint text-sm">decisions</span></div>
                <div className="cb-faint mt-2 text-xs">HCS topic <a className="underline decoration-white/20" href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer">{feed.topic}</a></div>
              </Card>
            </div>

            {/* price vs range */}
            <Card i={7} className="lg:col-span-8">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">{C.asset} price vs your range</h2>
                  <p className="cb-faint text-xs">Shaded band is the position&apos;s range; dots mark executed moves. Price is {C.note}.</p>
                </div>
                {tick !== undefined && <div className="text-right"><div className="cb-faint text-[11px] uppercase tracking-[0.09em]">now</div><div className="text-lg font-semibold">${C.price(tick).toFixed(C.digits)}</div></div>}
              </div>
              <RangeChart key={chain} decisions={decisions} live={live} price={C.price} asset={C.asset} />
            </Card>
            <Card i={8} className="lg:col-span-4">
              <h2 className="mb-2 text-[15px] font-semibold">Where the price sits</h2>
              {exited ? <p className="cb-muted text-[13.5px]">No open position. The keeper exited #{lastMove!.pos} in <a className="underline decoration-white/20" href={hashscan.msg(lastMove!.ts)} target="_blank" rel="noreferrer">HCS #{lastMove!.seq}</a>; the tokens went back to the owner&apos;s wallet. It stays idle until the owner gives it a new position.</p>
                : range && tick !== undefined ? <RangeGauge key={chain} tick={tick} range={range} price={C.price} digits={C.digits} /> : <p className="cb-muted text-sm">No position yet.</p>}
            </Card>

            {/* why you can trust it */}
            <Card i={9} className="lg:col-span-5">
              <h2 className="mb-4 text-[15px] font-semibold">Why you can leave it running</h2>
              <ul className="grid gap-4">
                <li className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300 ring-1 ring-emerald-400/20"><ShieldCheck className="h-4.5 w-4.5" /></span>
                  <div className="min-w-0 text-[13px]">
                    <div className="font-semibold">Guardrails on every move</div>
                    {g ? <div className="cb-muted">At most {g.maxRebalancesPer24h} moves a day; a move must be expected to gain at least ${g.minNetBenefitUsd.toFixed(2)} after costs; won&apos;t touch positions over ${g.maxPositionUsd}; exits if it falls {g.maxLossVsHoldPct}% behind holding.{blocked ? ` ${blocked} blocked so far.` : ""}</div> : <div className="cb-muted">No config record yet.</div>}
                    {config && <Ext href={hashscan.msg(config.ts)}>Published in HCS #{config.seq}</Ext>}
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/20"><UserCheck className="h-4.5 w-4.5" /></span>
                  <div className="min-w-0 text-[13px]">
                    <div className="font-semibold">You approve the big ones</div>
                    <div className="cb-muted">Moves above ${g?.askAboveUsd ?? "?"} wait for the owner, who approves from this page with one wallet transaction (or the CLI).{asked ? ` Asked ${asked} time${asked > 1 ? "s" : ""} so far.` : ""}</div>
                    {approved && <Ext href={approvalTx(approved) ? C.tx(approvalTx(approved)!) : hashscan.msg(approved.ts)}>Last approval: {approvalTx(approved) ? "owner tx" : `HCS #${approved.seq}`}</Ext>}
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-400/10 text-sky-300 ring-1 ring-sky-400/20"><ScrollText className="h-4.5 w-4.5" /></span>
                  <div className="min-w-0 text-[13px]">
                    <div className="font-semibold">Every decision is public</div>
                    <div className="cb-muted">Moves, requests and blocks are written to a Hedera topic with their inputs and sources; holds once an hour. Anyone can check them.</div>
                    <Ext href={hashscan.topic(feed.topic)}>Topic {feed.topic}</Ext>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-400/10 text-violet-300 ring-1 ring-violet-400/20"><Fingerprint className="h-4.5 w-4.5" /></span>
                  <div className="min-w-0 text-[13px]">
                    <div className="font-semibold">An agent with an ENS name</div>
                    <div className="cb-muted">{ensK ? <>This page found the keeper by its name, {ensK.name}: pool, position and log topic come from its ENS records, not from the page.</> : <>{agent}.</>} The LLM only explains or picks among moves the rules allow; it never sets amounts.</div>
                    {signer && <Ext href={hashscan.account(signer)}>Log signed by {signer}</Ext>}
                  </div>
                </li>
              </ul>
            </Card>

            {/* timeline */}
            <Card i={10} className="lg:col-span-7">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold">Decision log</h2>
                <Link href="/dashboard/full" className="cb-muted inline-flex items-center gap-1 text-xs hover:text-[var(--cb-text)]">Full view <ArrowUpRight className="h-3 w-3" /></Link>
              </div>
              <ol className="relative">
                {decisions.slice(0, 7).map((d, i, arr) => (
                  <li key={d.seq} className="relative grid grid-cols-[18px_1fr_auto] gap-3 pb-4 last:pb-0">
                    {i < arr.length - 1 && <span className="absolute left-[8px] top-5 bottom-0 w-px bg-white/10" aria-hidden="true" />}
                    <span className="relative mt-1 h-[17px] w-[17px] rounded-full ring-4 ring-[var(--cb-surface,#111)]" style={{ background: STATUS[d.status].color }} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[13px] font-bold">{d.act}</span><StatusTag s={d.status} />
                        <span className="cb-faint text-xs">{mounted ? when(d.at) : ""}</span>
                      </div>
                      <p className="cb-muted line-clamp-2 text-[13px]">{d.why}</p>
                      {d.correction && <Correction c={d.correction} />}
                      {!!d.tx?.length && <div className="mt-1 flex flex-wrap gap-2 text-[11.5px]">{d.tx.map((h, j) => <a key={h} className="cb-faint inline-flex items-center gap-0.5 underline decoration-white/20" href={C.tx(h)} target="_blank" rel="noreferrer">tx {j + 1}<ExternalLink className="h-2.5 w-2.5" /></a>)}{d.newPos && <span className="cb-faint">→ position #{d.newPos}</span>}</div>}
                      {approvalTx(d) && <a className="mt-1 inline-flex items-center gap-0.5 text-[11.5px] text-emerald-300/90 underline decoration-emerald-300/30" href={C.tx(approvalTx(d)!)} target="_blank" rel="noreferrer">approved by the owner&apos;s wallet tx<ExternalLink className="h-2.5 w-2.5" /></a>}
                    </div>
                    <a href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer" className="cb-faint mt-0.5 inline-flex items-center gap-0.5 text-xs hover:text-[var(--cb-text)]">#{d.seq}<ArrowUpRight className="h-3 w-3" /></a>
                  </li>
                ))}
              </ol>
            </Card>

            {/* identity, as resolved from ENS */}
            {ensK && (
              <Card i={11} className="lg:col-span-12">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold">{ensK.name} on ENS</h2>
                    <p className="cb-faint text-xs">Resolved live through the ENSv2 Universal Resolver on Sepolia. Listed under {feed.ens.parent} with {feed.ens.keepers.length} keeper{feed.ens.keepers.length === 1 ? "" : "s"}; agent records follow ENSIP-26.</p>
                  </div>
                  <Ext href={etherscan.address(UNIVERSAL_RESOLVER)}>Universal Resolver</Ext>
                </div>
                <dl className="grid gap-x-6 gap-y-2.5 text-[13px] md:grid-cols-2">
                  {ensK.address && <div className="min-w-0"><dt className="cb-faint text-[11.5px]">address (ETH)</dt><dd className="break-all font-mono text-[12.5px]"><a className="underline decoration-white/20" href={etherscan.address(ensK.address)} target="_blank" rel="noreferrer">{ensK.address}</a></dd></div>}
                  {Object.entries(ensK.records).filter(([k]) => k !== "agent-context").map(([k, v]) => (
                    <div key={k} className="min-w-0"><dt className="cb-faint text-[11.5px]">{k}</dt><dd className="break-all font-mono text-[12.5px]">{v}</dd></div>
                  ))}
                  {ensK.context && <div className="min-w-0 md:col-span-2"><dt className="cb-faint text-[11.5px]">agent-context</dt><dd className="cb-muted whitespace-pre-line text-[12.5px]">{ensK.context}</dd></div>}
                </dl>
              </Card>
            )}
          </div>

          <p className="cb-faint mt-8 text-center text-[11px]">Testnet only. Styles, counters and cards from <a className="underline" href="https://21st.dev/@codeandchill/components/corbel-sales-dashboard" target="_blank" rel="noreferrer">Corbel by Code and Chill</a> (MIT, via 21st.dev). Agent orb, thinking trace and chat are Blackbox&apos;s own code, styled after AI components on 21st.dev.</p>
        </main>
      </div>
    </MotionConfig>
  );
}
