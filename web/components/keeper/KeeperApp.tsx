"use client";
// Blackbox's dashboard, in the Corbel layout (Code and Chill, via 21st.dev; see THIRD_PARTY_NOTICES.md): a dock, pill tabs, stat tiles, a gauge and a side sheet.
// Data: the keeper's HCS decision log and the live pool price (Hedera mirror node, every 15 s), plus the keeper's own
// control endpoint for open approval requests (every 5 s, when reachable).
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ExternalLink, LayoutGrid, ScrollText, ShieldCheck } from "lucide-react";
import { CORBEL_STYLE, Count, Land, PillTabs, RiseTitle, Sheet, EXPO } from "@/components/ui/corbel";
import { KEEPER_URL, hashscan, openRequest, tickToHbarUsd, type Feed } from "@/lib/feed";
import { useMounted } from "@/lib/utils";
import ApprovalCard, { type KeeperPending } from "../ApprovalCard";
import RangeChart from "../RangeChart";
import Workflow from "../Workflow";
import { AgentFeed, BudgetRing, DecisionsTable, GuardrailsView, PriceSpark, RangeGauge, StatusTag, Tile, ago, rangeAfter, usd, vsHold, when } from "./parts";

type View = "overview" | "decisions" | "guardrails";
const VIEWS: { id: View; label: string; title: string; sub: string; Icon: typeof LayoutGrid }[] = [
  { id: "overview", label: "Overview", title: "Kept in range", sub: "An AI keeper for your SaucerSwap V2 position on Hedera. It moves the range only when the math says it beats holding, asks you first above your limit, and logs every decision on Hedera.", Icon: LayoutGrid },
  { id: "decisions", label: "Decisions", title: "Every decision", sub: "Newest first. Each row is a message on the keeper's Hedera topic; executed moves link to their transactions.", Icon: ScrollText },
  { id: "guardrails", label: "Guardrails", title: "Your guardrails", sub: "The limits the keeper checks before every move, as published in its config record on Hedera.", Icon: ShieldCheck },
];
interface KeeperStatus { pending: KeeperPending | null; owner: { accountId: string; evm: string } }

export default function KeeperApp({ initial }: { initial: Feed | null }) {
  const [feed, setFeed] = useState<Feed | null>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [keeper, setKeeper] = useState<KeeperStatus | null>(null);
  const [view, setView] = useState<View>("overview");
  const [open, setOpen] = useState<number | null>(null);
  const mounted = useMounted();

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

  const d = useMemo(() => {
    if (!feed) return null;
    const latest = feed.decisions[0];
    const range = latest ? rangeAfter(latest) : null;
    const tick = feed.live?.tick ?? latest?.n.tick;
    const scored = feed.decisions.find((x) => x.score);
    const prices = [...feed.decisions].reverse().map((x) => tickToHbarUsd(x.n.tick));
    if (feed.live) prices.push(tickToHbarUsd(feed.live.tick));
    // After an EXIT with no new position the keeper is idle: there is no range to show.
    const lastMove = feed.decisions.find((x) => x.status === "executed");
    const exited = lastMove?.act === "EXIT" && !lastMove.newPos ? lastMove : null;
    return { latest, range, tick, scored, hold: vsHold(scored?.score), prices, exited };
  }, [feed]);

  if (!feed || !d) return <main className="mx-auto max-w-5xl p-6"><p>Couldn't load the decision log from the Hedera mirror node{err ? `: ${err}` : ""}.</p></main>;

  const { latest, range, tick, scored, hold, prices } = d;
  const now = Date.now() / 1000;
  const movesUsed = mounted ? feed.decisions.filter((x) => x.status === "executed" && now - x.at < 86400).length : 0;
  const maxMoves = feed.config?.guardrails.maxRebalancesPer24h ?? 3;
  const request = openRequest(feed);
  const owner = feed.config?.owner ?? keeper?.owner;
  const agent = feed.config?.agent ?? latest?.agent ?? "keeper";
  const pos = latest ? latest.newPos ?? latest.pos : undefined;
  const v = VIEWS.find((x) => x.id === view)!;
  const sel = feed.decisions.find((x) => x.seq === open) ?? null;
  const go = (next: View) => { setView(next); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme="dark" data-palette="mono" className="cb relative isolate min-h-screen w-full min-w-0 overflow-x-clip">
        <style>{CORBEL_STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>

        {/* dock: left edge on large screens, bottom bar on phones */}
        <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center">
          <motion.nav aria-label="Sections" className="relative flex gap-1 rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[inset_0_0_0_1px_var(--cb-line),0_20px_40px_-18px_rgba(0,0,0,.6)] backdrop-blur-[18px] lg:flex-col lg:p-2"
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: EXPO, delay: 0.1 }}>
            {VIEWS.map((x) => (
              <button key={x.id} type="button" onClick={() => go(x.id)} aria-current={view === x.id ? "page" : undefined} aria-label={x.label} className="cb-dock-btn">
                <x.Icon size={18} aria-hidden="true" /><span className="cb-tipr">{x.label}</span>
              </button>
            ))}
            <span className="mx-1 my-2.5 w-px bg-white/15 lg:mx-2.5 lg:my-1 lg:h-px lg:w-auto" aria-hidden="true" />
            <a href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer" aria-label="Verify the decision log on HashScan" className="cb-dock-btn">
              <ExternalLink size={18} aria-hidden="true" /><span className="cb-tipr">Verify on HashScan</span>
            </a>
          </motion.nav>
        </div>

        <div className="relative mx-auto flex w-full max-w-[100rem] flex-col">
          {/* top bar */}
          <motion.header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-5 lg:pl-[104px] lg:pr-7 lg:pt-[22px]"
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EXPO }}>
            <button type="button" onClick={() => go("overview")} className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px] text-left" aria-label="Blackbox overview">
              <span className="grid h-10 w-10 flex-none place-items-center rounded-[13px] bg-[var(--cb-pill)] text-lg font-bold text-[var(--cb-on-pill)]"><span className="block h-[38%] w-[38%] rounded-[3px] bg-current" aria-hidden="true" /></span>
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate text-[17px] font-bold tracking-[-0.02em]">Blackbox</b>
                <small className="cb-muted truncate text-xs">{agent}</small>
              </span>
            </button>
            <div className="hidden min-w-0 justify-self-center lg:block">
              <PillTabs<View> variant="ink" label="Primary" value={view} onSelect={go}
                items={VIEWS.map((x) => ({ id: x.id, label: x.label, count: x.id === "decisions" ? feed.decisions.length : undefined }))} />
            </div>
            <div className="justify-self-end">
              {keeper ? (
                <span className="inline-flex h-[34px] items-center gap-[7px] rounded-full bg-[var(--cb-mint)] pl-3 pr-[13px] text-[13px] font-semibold text-[#14202a]">
                  <span className="cb-ping relative h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />Watching position #{pos ?? "?"}
                </span>
              ) : (
                <span className="cb-muted inline-flex h-[34px] items-center gap-[7px] rounded-full bg-[var(--cb-glass-2)] px-3 text-[12.5px] font-semibold shadow-[inset_0_0_0_1px_var(--cb-line)]" title="This page can't reach the keeper's control endpoint; the log below is still live from Hedera.">
                  <span className="h-[7px] w-[7px] rounded-full bg-[var(--cb-faint)]" aria-hidden="true" />
                  {d?.exited ? `Exited #${d.exited.pos}: idle` : "Keeper not reachable"}{latest && mounted ? ` · last decision ${ago(latest.at)}` : ""}
                </span>
              )}
            </div>
          </motion.header>

          <main className="min-w-0 flex-1 px-4 pb-[120px] sm:px-6 lg:pb-12 lg:pl-[104px] lg:pr-7">
            <div className="mb-5 grid gap-2 max-md:mb-4">
              <RiseTitle key={view} text={v.title} />
              <p className="cb-muted max-w-3xl text-[14px]">{v.sub}</p>
            </div>

            {(request || keeper?.pending) && (
              <div className="mb-4"><ApprovalCard request={request} pending={keeper?.pending ?? null} ownerEvm={owner?.evm} keeperReachable={!!keeper} /></div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view} exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}>
                {view === "overview" && (
                  <div className="@container">
                    <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
                      <section aria-label="Key figures" className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 @[760px]:grid-cols-4">
                        <Tile i={0} tone="sky" label="Position value" tip="Value of the liquidity position at the keeper's last check, in USD." foot={d?.exited ? <>Exited #{d.exited.pos}; value when it exited</> : <>Position #{pos ?? "?"} on SaucerSwap V2</>}>
                          {latest ? <>$<Count value={latest.n.valueUsd} format={(n) => n.toFixed(2)} duration={1.3} delay={0.4} /></> : "–"}
                        </Tile>
                        <Tile i={1} tone="mint" label="HBAR price" tip="Read live from the pool's slot0 on the Hedera mirror node." art={<PriceSpark prices={prices} />}
                          foot={feed.live ? "Live from the pool" : "From the last decision (live read failed)"}>
                          {tick !== undefined ? <>$<Count value={tickToHbarUsd(tick)} format={(n) => n.toFixed(4)} duration={1.3} delay={0.4} /></> : "–"}
                        </Tile>
                        <Tile i={2} tone="lemon" label="Vs just holding" tip="Fees earned plus the position's value change, compared with simply holding the same tokens, after gas and swap costs." foot={scored?.score ?? "No score yet."}>
                          {hold === null ? "–" : <Count value={hold} format={(n) => (n >= 0 ? "+" : "") + usd(n)} duration={1.3} delay={0.4} />}
                        </Tile>
                        <Tile i={3} tone="coral" label="Moves today" tip="Executed rebalances in the last 24 hours, against the daily guardrail." art={<BudgetRing used={movesUsed} max={maxMoves} />}
                          foot={<>{feed.decisions.length} decisions logged on Hedera</>}>
                          {movesUsed} <span className="text-[15px] font-medium opacity-70">of {maxMoves}</span>
                        </Tile>
                      </section>

                      <Land i={1} className="cb-ocean col-span-12 flex flex-col p-5 max-sm:p-4 @[1100px]:col-span-4" label="Where the price sits">
                        <header className="mb-3 flex items-center"><h2 className="text-[15px] font-semibold">Where the price sits in your range</h2></header>
                        {d?.exited ? <p className="cb-muted text-sm">No open position. The keeper exited #{d.exited.pos} in <a className="underline" href={hashscan.msg(d.exited.ts)} target="_blank" rel="noreferrer">HCS #{d.exited.seq}</a>; the tokens went back to the owner&apos;s wallet. It stays idle until the owner gives it a new position.</p> : range && tick !== undefined ? <RangeGauge tick={tick} range={range} /> : <p className="cb-muted text-sm">No position yet.</p>}
                      </Land>

                      <Land i={2} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-8" label="HBAR price and the range">
                        <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                          <h2 className="text-[15px] font-semibold">HBAR price and the keeper's range</h2>
                          <span className="cb-faint text-[12px]">Band: prices your liquidity covers. Dots: moves the keeper made.</span>
                        </header>
                        <RangeChart decisions={feed.decisions} live={feed.live} />
                      </Land>

                      {latest && (
                        <Land i={3} className="cb-pane col-span-12 p-5 max-sm:p-4" label="How the keeper decided">
                          <Workflow decision={latest} config={feed.config} isLatest />
                        </Land>
                      )}

                      <Land i={4} className="cb-pane col-span-12 p-5 max-sm:p-4" label="Agent activity">
                        <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <h2 className="text-[15px] font-semibold">What the agent said</h2>
                          <button type="button" onClick={() => go("decisions")} className="cb-btn cb-btn-sm">See all {feed.decisions.length} decisions</button>
                        </header>
                        <AgentFeed decisions={feed.decisions} config={feed.config} limit={3} onOpen={setOpen} />
                      </Land>
                    </div>
                  </div>
                )}

                {view === "decisions" && (
                  <Land className="cb-pane overflow-hidden" label="Decisions"><DecisionsTable decisions={feed.decisions} onOpen={setOpen} /></Land>
                )}

                {view === "guardrails" && <GuardrailsView config={feed.config} movesUsed={movesUsed} />}
              </motion.div>
            </AnimatePresence>

            <footer className="cb-faint mt-8 text-[12px]">
              Data: Hedera mirror node (decision log on topic <a className="underline" href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer">{feed.topic}</a> and the live pool price), refreshed every 15 seconds.
              {owner && <> Owner <a className="underline" href={hashscan.account(owner.accountId)} target="_blank" rel="noreferrer">{owner.accountId}</a>.</>}
              {" "}Layout and styles: <a className="underline" href="https://21st.dev/@codeandchill/components/corbel-sales-dashboard" target="_blank" rel="noreferrer">Corbel by Code and Chill</a> (MIT, via 21st.dev).
              {err && <span style={{ color: "var(--cb-down)" }}> Last refresh failed: {err}</span>}
            </footer>
          </main>
        </div>

        <Sheet open={!!sel} onClose={() => setOpen(null)} title={sel ? `${sel.act} · HCS #${sel.seq}` : "Decision"}
          footer={sel && <a className="cb-btn cb-btn-ink" href={hashscan.msg(sel.ts)} target="_blank" rel="noreferrer">Open on HashScan<ExternalLink size={15} aria-hidden="true" /></a>}>
          {sel && (
            <>
              <div className="cb-faint flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                <StatusTag s={sel.status} /><span>{mounted ? when(sel.at) : ""}</span><span>{sel.by === "llm" ? "LLM pick within the allowed moves" : sel.xby ? "Rules pick, explained by the LLM" : "Rules pick"}</span>
              </div>
              <p className="text-[14px] leading-relaxed">{sel.why}</p>
              {sel.score && <p className="cb-well rounded-[14px] p-3.5 text-[13px]">{sel.score}</p>}
              <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="Steps">
                <h3 className="text-[15px] font-semibold">How it decided</h3>
                <Workflow decision={sel} config={feed.config} isLatest={sel === latest} column />
              </section>
            </>
          )}
        </Sheet>
      </div>
    </MotionConfig>
  );
}
