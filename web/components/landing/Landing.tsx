"use client";
// Rangekeeper landing page. Every live number here comes from the keeper's public HCS decision log and the live pool
// (same feed as the dashboard). Nothing is sample data.
import { MotionConfig, motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Eye, Scale, ListChecks, Sparkles, ShieldCheck, UserCheck, Zap, ScrollText } from "lucide-react";
import { CORBEL_STYLE, EXPO } from "@/components/ui/corbel-sales-dashboard";
import { hashscan, etherscan, tickToHbarUsd, type Feed, type DecisionRecord } from "@/lib/feed";
import { useMounted } from "@/lib/utils";
import { usd, ago, vsHold, StatusTag } from "@/components/keeper/parts";

const REPO = "https://github.com/ahmardchain/rangekeeper";
const Github = ({ size = 16 }: { size?: number; "aria-hidden"?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>
);

const STEPS = [
  { Icon: Eye, t: "Observe", d: "Reads the pool price, your position and the last day of real swaps, straight from the chain." },
  { Icon: Scale, t: "Score vs holding", d: "Measures whether keeping the position beat simply holding the two tokens, fees and costs included." },
  { Icon: ListChecks, t: "Rules decide", d: "Deterministic math prices every move (hold, recenter, widen, exit) and drops any your guardrails forbid." },
  { Icon: Sparkles, t: "LLM picks & explains", d: "The model chooses only among the moves the rules allowed, then explains why in plain words." },
  { Icon: ShieldCheck, t: "Guardrails", d: "Checked again right before anything is signed: allowed, fresh, chosen, within your limits." },
  { Icon: UserCheck, t: "Owner approval", d: "Above your threshold the keeper asks first. Only your wallet signature unlocks the move." },
  { Icon: Zap, t: "Execute", d: "Withdraw, swap to the new ratio, redeposit. Funds only ever move between you and the pool." },
  { Icon: ScrollText, t: "Log on Hedera", d: "Every decision, with its reasoning, numbers and tx hashes, goes to a public HCS topic." },
];

const fade = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-60px" }, transition: { duration: 0.7, ease: EXPO } };

function Section({ id, kicker, title, sub, children }: { id?: string; kicker: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-24">
      <motion.div {...fade} className="mb-10 max-w-2xl">
        <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-[var(--cb-primary)]">{kicker}</p>
        <h2 className="text-[clamp(28px,4vw,42px)] font-bold leading-[1.08] tracking-[-0.03em]">{title}</h2>
        {sub && <p className="cb-muted mt-4 text-[16px] leading-relaxed">{sub}</p>}
      </motion.div>
      {children}
    </section>
  );
}

function chainOf(d: DecisionRecord) { return (d as any).chain === "sepolia" ? "sepolia" : "hedera"; }

function DecisionRow({ d, mounted }: { d: DecisionRecord; mounted: boolean }) {
  const sep = chainOf(d) === "sepolia";
  const why = d.why.split(" Engine figures:")[0];
  return (
    <a href={hashscan.msg(d.ts)} target="_blank" rel="noreferrer" className="cb-pane group grid gap-2 rounded-[20px] p-4 transition-transform hover:-translate-y-0.5">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <b className="rounded-full bg-[var(--cb-pill)] px-2.5 py-0.5 text-[12px] text-[var(--cb-on-pill)]">{d.act}</b>
        <StatusTag s={d.status} />
        <span className="cb-muted">{sep ? "Uniswap v3 · Sepolia" : "SaucerSwap V2 · Hedera"}</span>
        <span className="cb-faint ml-auto">{mounted ? ago(d.at) : ""} · HCS #{d.seq} <ArrowUpRight size={12} className="inline" aria-hidden="true" /></span>
      </div>
      <p className="text-[14px] leading-snug">{why}</p>
      <p className="cb-faint text-[12px]">
        {d.by === "llm" ? "Chosen by the LLM within the allowed moves" : d.xby ? "Chosen by the rules, explained by the LLM" : "Chosen by the rules"}
        {d.tx?.length ? ` · ${d.tx.length} transactions` : ""}
      </p>
    </a>
  );
}

export default function Landing({ feed }: { feed: Feed | null }) {
  const mounted = useMounted();
  const hed = feed?.decisions ?? [];
  const sep = feed?.sepolia.decisions ?? [];
  const latest = hed[0];
  const cfg = feed?.config;
  const g = cfg?.guardrails;
  const all = [...hed, ...sep].sort((a, b) => b.at - a.at);
  const executed = all.filter((d) => d.status === "executed");
  const txCount = executed.reduce((s, d) => s + (d.tx?.length ?? 0), 0);
  const hbar = feed?.live ? tickToHbarUsd(feed.live.tick) : null;
  const score = vsHold(latest?.score);

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme="dark" data-palette="sage" className="cb relative isolate min-h-screen w-full overflow-x-clip">
        <style>{CORBEL_STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>

        {/* nav */}
        <header className="sticky top-0 z-40 border-b border-[var(--cb-line)] bg-[color-mix(in_srgb,var(--cb-bg)_70%,transparent)] backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
            <a href="/" className="inline-flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-[var(--cb-pill)] text-base font-bold text-[var(--cb-on-pill)]">◇</span>
              <b className="text-[16px] tracking-[-0.02em]">Rangekeeper</b>
            </a>
            <nav aria-label="Page" className="cb-muted hidden gap-6 text-[14px] md:flex">
              <a href="#how" className="hover:text-[var(--cb-text)]">How it works</a>
              <a href="#guardrails" className="hover:text-[var(--cb-text)]">Guardrails</a>
              <a href="#chains" className="hover:text-[var(--cb-text)]">Chains</a>
              <a href="#proof" className="hover:text-[var(--cb-text)]">Live log</a>
            </nav>
            <div className="ml-auto flex items-center gap-2">
              <a href={REPO} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="cb-btn cb-btn-ghost cb-btn-sm"><Github size={16} aria-hidden="true" /></a>
              <a href="/dashboard" className="cb-btn cb-btn-ink cb-btn-sm">Open dashboard <ArrowRight size={14} aria-hidden="true" /></a>
            </div>
          </div>
        </header>

        {/* hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-14 sm:px-8 sm:pt-24 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EXPO }}
              className="mb-5 inline-flex items-center gap-2 rounded-full bg-[var(--cb-glass-2)] px-3 py-1 text-[12.5px] font-medium shadow-[inset_0_0_0_1px_var(--cb-line)]">
              <span className="cb-ping relative h-[7px] w-[7px] rounded-full bg-[var(--cb-up)]" aria-hidden="true" />
              Live on Hedera testnet and Ethereum Sepolia
            </motion.p>
            <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EXPO, delay: 0.05 }}
              className="text-[clamp(40px,6.4vw,72px)] font-bold leading-[0.98] tracking-[-0.045em]">
              Your liquidity,<br /><span className="text-[var(--cb-primary)]">kept in range.</span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EXPO, delay: 0.12 }}
              className="cb-muted mt-6 max-w-xl text-[17px] leading-relaxed">
              Rangekeeper is an AI keeper for concentrated-liquidity positions. Rules do the math, an LLM picks and explains, your guardrails set the limits,
              and every decision is written to a public log on Hedera. It only moves when moving beats just holding.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EXPO, delay: 0.2 }} className="mt-8 flex flex-wrap gap-3">
              <a href="/dashboard" className="cb-btn cb-btn-ink">Open the live dashboard <ArrowRight size={16} aria-hidden="true" /></a>
              {feed && <a href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer" className="cb-btn">Verify the log on HashScan <ArrowUpRight size={16} aria-hidden="true" /></a>}
            </motion.div>
          </div>

          {/* live card */}
          <motion.div initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.9, ease: EXPO, delay: 0.15 }}
            className="cb-ocean relative overflow-hidden rounded-[28px] p-6 text-[#eef5f8] sm:p-7">
            <div className="flex items-center justify-between text-[12.5px] opacity-80">
              <span>Latest decision · SaucerSwap V2</span>
              {latest && <span>{mounted ? ago(latest.at) : ""}</span>}
            </div>
            {latest ? (
              <>
                <div className="mt-4 flex items-baseline gap-3">
                  <span className="text-[44px] font-bold leading-none tracking-[-0.04em]">{latest.act}</span>
                  <span className="text-[13px] opacity-80">position #{latest.pos}</span>
                </div>
                <p className="mt-4 text-[15px] leading-relaxed">{latest.why.split(" Engine figures:")[0]}</p>
                <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/15 pt-5 text-[12px]">
                  <div><div className="opacity-70">Position</div><div className="num mt-1 text-[18px] font-semibold">{usd(latest.n.valueUsd)}</div></div>
                  <div><div className="opacity-70">vs holding</div><div className="num mt-1 text-[18px] font-semibold">{score === null ? "–" : usd(score)}</div></div>
                  <div><div className="opacity-70">HBAR (pool)</div><div className="num mt-1 text-[18px] font-semibold">{hbar ? usd(hbar, 4) : "–"}</div></div>
                </div>
                <a href={hashscan.msg(latest.ts)} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-1 text-[12.5px] underline decoration-white/30 underline-offset-4 hover:decoration-white">
                  Read this record on Hedera (HCS #{latest.seq}) <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              </>
            ) : <p className="mt-6 text-[15px] opacity-80">The decision log could not be loaded right now. Open the dashboard to retry.</p>}
          </motion.div>
        </section>

        {/* live numbers */}
        <section className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <motion.div {...fade} className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { k: String(all.length), l: "decisions on the public log" },
              { k: String(executed.length), l: `moves executed (${txCount} on-chain txs)` },
              { k: "2", l: "chains, one engine, one log" },
              { k: g ? `$${g.askAboveUsd}` : "–", l: "ask-me threshold on Hedera" },
            ].map((s) => (
              <div key={s.l} className="cb-pane rounded-[20px] p-5">
                <div className="num text-[30px] font-bold tracking-[-0.03em]">{s.k}</div>
                <div className="cb-muted mt-1 text-[13px]">{s.l}</div>
              </div>
            ))}
          </motion.div>
        </section>

        {/* problem */}
        <Section kicker="The problem" title="Concentrated liquidity only pays while the price stays in your range."
          sub="Step outside it and you stop earning fees, while still carrying the price risk. Watching it yourself is a full-time job, and a bot that rebalances on every wiggle burns your money on gas and swap fees.">
          <motion.figure {...fade} className="cb-pane mb-3 grid gap-6 rounded-[22px] p-6 sm:p-8 md:grid-cols-[1fr_1fr_1.2fr] md:items-center">
            <div>
              <div className="num text-[clamp(40px,5vw,56px)] font-bold leading-none tracking-[-0.04em] text-[var(--cb-down)]">~49.5%</div>
              <p className="cb-muted mt-2 text-[14px] leading-snug">of liquidity providers on Uniswap v3 pools had negative returns compared with simply holding</p>
            </div>
            <div>
              <div className="num text-[clamp(40px,5vw,56px)] font-bold leading-none tracking-[-0.04em] text-[var(--cb-down)]">&gt;80%</div>
              <p className="cb-muted mt-2 text-[14px] leading-snug">of the pools studied saw impermanent loss wipe out the fee income</p>
            </div>
            <figcaption className="cb-faint text-[12.5px] leading-relaxed md:border-l md:border-[var(--cb-line)] md:pl-6">
              Source: Loesch et al.,{" "}
              <a className="underline decoration-[var(--cb-line-2)] underline-offset-2 hover:text-[var(--cb-text)]" href="https://arxiv.org/abs/2111.09192" target="_blank" rel="noreferrer">arXiv:2111.09192</a> (2021).
              The study was commissioned by Bancor, a competing AMM. That is exactly the gap Rangekeeper targets: only move when moving beats holding.
            </figcaption>
          </motion.figure>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              ["Know when to move", "Rangekeeper prices every option against doing nothing, over the next 24 hours, using real swap volume and real costs."],
              ["Know when not to", "Most of the time the right answer is to hold. Moves that don't clear your minimum net benefit are never made."],
              ["Show its work", "Each decision says what it saw, what it chose, why, and what it cost, and lands on a public log anyone can check."],
            ].map(([t, d], i) => (
              <motion.div key={t} {...fade} transition={{ ...fade.transition, delay: i * 0.08 }} className="cb-pane rounded-[22px] p-6">
                <h3 className="text-[18px] font-semibold tracking-[-0.02em]">{t}</h3>
                <p className="cb-muted mt-2 text-[14.5px] leading-relaxed">{d}</p>
              </motion.div>
            ))}
          </div>
        </Section>

        {/* how */}
        <Section id="how" kicker="How it works" title="Eight steps, every cycle."
          sub="Rules run first and decide which moves are even allowed. The LLM only chooses among those, and can never invent a number: the engine's figures are attached to every explanation.">
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <motion.li key={s.t} {...fade} transition={{ ...fade.transition, delay: (i % 4) * 0.06 }} className="cb-pane relative rounded-[22px] p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-[var(--cb-primary-soft)] text-[var(--cb-primary)]"><s.Icon size={18} aria-hidden="true" /></span>
                  <span className="cb-faint num text-[12px]">0{i + 1}</span>
                </div>
                <h3 className="mt-4 text-[16px] font-semibold">{s.t}</h3>
                <p className="cb-muted mt-1.5 text-[13.5px] leading-relaxed">{s.d}</p>
              </motion.li>
            ))}
          </ol>
        </Section>

        {/* guardrails */}
        <Section id="guardrails" kicker="Guardrails" title="You set the limits. The keeper can't cross them."
          sub="The guardrails are applied by the engine, then checked again inside the Hedera Agent Kit policy right before any transaction is built. They are published on the log, so anyone can see what the keeper is allowed to do.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Rebalance budget", g ? `At most ${g.maxRebalancesPer24h} moves in any 24 hours.` : "A cap on moves per 24 hours."],
              ["Minimum net benefit", g ? `A move must beat holding by at least $${g.minNetBenefitUsd.toFixed(2)} after all costs.` : "A move must beat holding after costs."],
              ["Position size cap", g ? `Never manages more than $${g.maxPositionUsd.toLocaleString()}.` : "A cap on the money managed."],
              ["Ask me first", g ? `Moves above $${g.askAboveUsd} wait for your wallet signature.` : "Big moves wait for your signature."],
              ["Stop-loss", g ? `Exits if the position trails holding by more than ${g.maxLossVsHoldPct}%.` : "Exits when it trails holding too far."],
              ["Owner-only funds", "Every withdrawal and swap pays your own address. The keeper can't send funds anywhere else."],
            ].map(([t, d], i) => (
              <motion.div key={t} {...fade} transition={{ ...fade.transition, delay: (i % 3) * 0.06 }} className="cb-pane rounded-[22px] p-5">
                <div className="flex items-center gap-2 text-[var(--cb-up)]"><ShieldCheck size={16} aria-hidden="true" /><h3 className="text-[15.5px] font-semibold text-[var(--cb-text)]">{t}</h3></div>
                <p className="cb-muted mt-2 text-[14px] leading-relaxed">{d}</p>
              </motion.div>
            ))}
          </div>
        </Section>

        {/* chains */}
        <Section id="chains" kicker="Chains" title="One engine, two DEXs, one audit log.">
          <div className="grid gap-3 lg:grid-cols-2">
            <motion.div {...fade} className="cb-pane rounded-[24px] p-6">
              <p className="cb-faint text-[12px] font-semibold uppercase tracking-[0.12em]">Hedera testnet</p>
              <h3 className="mt-2 text-[22px] font-bold tracking-[-0.02em]">SaucerSwap V2</h3>
              <p className="cb-muted mt-3 text-[14.5px] leading-relaxed">
                Built as a Hedera Agent Kit plugin: the execute tool, a guardrail policy and an HCS logging hook. The approval threshold is set low here,
                so the owner-signature flow is part of the demo.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
                {feed && <a className="cb-btn cb-btn-ghost cb-btn-sm" href={hashscan.contract(feed.pool)} target="_blank" rel="noreferrer">Pool {feed.pool} <ArrowUpRight size={13} aria-hidden="true" /></a>}
                {feed && <a className="cb-btn cb-btn-ghost cb-btn-sm" href={hashscan.topic(feed.topic)} target="_blank" rel="noreferrer">HCS topic {feed.topic} <ArrowUpRight size={13} aria-hidden="true" /></a>}
              </div>
            </motion.div>
            <motion.div {...fade} transition={{ ...fade.transition, delay: 0.08 }} className="cb-pane rounded-[24px] p-6">
              <p className="cb-faint text-[12px] font-semibold uppercase tracking-[0.12em]">Ethereum Sepolia</p>
              <h3 className="mt-2 text-[22px] font-bold tracking-[-0.02em]">Uniswap v3</h3>
              <p className="cb-muted mt-3 text-[14.5px] leading-relaxed">
                The same engine, LLM step and guardrails, through the NonfungiblePositionManager and SwapRouter02. Its decisions go to the same Hedera log,
                so one record covers both chains. Prices are the Sepolia pool&apos;s own, not real ETH prices.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
                {feed?.sepolia.config && <a className="cb-btn cb-btn-ghost cb-btn-sm" href={etherscan.address(feed.sepolia.config.pool)} target="_blank" rel="noreferrer">USDC/WETH 0.05% pool <ArrowUpRight size={13} aria-hidden="true" /></a>}
                {sep[0] && <span className="cb-btn cb-btn-ghost cb-btn-sm">Watching position #{sep[0].pos}</span>}
              </div>
            </motion.div>
          </div>
        </Section>

        {/* proof */}
        <Section id="proof" kicker="Live log" title="Don't take our word for it."
          sub="These are the latest records on the keeper's public Hedera topic, read live from the mirror node. Click any one to see it on HashScan.">
          <div className="grid gap-3 lg:grid-cols-2">
            {all.slice(0, 6).map((d) => <DecisionRow key={d.seq} d={d} mounted={mounted} />)}
            {!all.length && <p className="cb-muted">The log could not be loaded right now.</p>}
          </div>
        </Section>

        {/* cta */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
          <motion.div {...fade} className="cb-ocean flex flex-col items-start gap-5 rounded-[28px] p-8 text-[#eef5f8] sm:p-12 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[clamp(26px,3.6vw,38px)] font-bold leading-[1.1] tracking-[-0.03em]">Watch the keeper think.</h2>
              <p className="mt-2 max-w-lg text-[15px] opacity-85">The dashboard shows the position, the range, every decision and how it was reached, live.</p>
            </div>
            <a href="/dashboard" className="cb-btn bg-white text-[#0f171c] hover:bg-white/90">Open the dashboard <ArrowRight size={16} aria-hidden="true" /></a>
          </motion.div>
        </section>

        <footer className="border-t border-[var(--cb-line)]">
          <div className="cb-muted mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-8 text-[13px] sm:px-8">
            <span>Rangekeeper · built for ETHGlobal Agentic Markets</span>
            <span>Testnet only. Not financial advice.</span>
            <a className="ml-auto hover:text-[var(--cb-text)]" href={REPO} target="_blank" rel="noreferrer">Source on GitHub</a>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
