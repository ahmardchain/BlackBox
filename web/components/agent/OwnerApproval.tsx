"use client";
// The keeper's open request, and the owner's way to answer it from any browser: one 0-value transaction from the owner
// wallet to itself whose calldata is the exact approval text. The keeper watches for it (Hedera every 15 s, Sepolia every
// 20 s), runs the move, and logs the result to HCS citing that tx. The page holds no keys and can't approve by itself.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { CheckCircle2, ExternalLink, Loader2, ShieldAlert, Wallet } from "lucide-react";
import { approvalFor, approvalTx, asCalldata } from "@/lib/approval";
import { NETWORKS, netOf, useWallet, walletError, type NetKey } from "@/lib/wallet";
import { hashscan, type DecisionRecord } from "@/lib/feed";

const usd = (x = 0) => (x < 0 ? "−$" : "$") + Math.abs(x).toFixed(2);
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export interface Tracked { id: string; hash: string; net: NetKey; at: number }

export default function OwnerApproval({ net, request, decisions, topic, owner, price, tracked, onSent }: {
  net: NetKey; request: DecisionRecord | null; decisions: DecisionRecord[]; topic: string; owner: string | null;
  price: (tick: number) => string; tracked: Tracked | null; onSent: (t: Tracked) => void;
}) {
  const w = useWallet();
  const [now, setNow] = useState(Date.now() / 1000);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);

  const mine = tracked?.net === net ? tracked : null;
  const outcome = mine ? decisions.find((d) => d.id === mine.id && d.status !== "awaiting-approval") : undefined;
  const asked = request ?? (mine ? decisions.find((d) => d.id === mine.id) ?? null : null);
  if (!asked) return null;

  const N = NETWORKS[net];
  const left = Math.max(0, Math.floor(asked.at + 600 - now));
  const isOwner = !!(w.account && owner && w.account.toLowerCase() === owner.toLowerCase());
  const message = approvalFor(asked, topic);

  async function approve() {
    setError(null);
    try {
      setBusy(netOf(w.chainId) === net ? "Confirm the transaction in your wallet…" : `Switch to ${N.name} in your wallet…`);
      const hash = await w.sendSelf(net, asCalldata(message));
      onSent({ id: asked!.id!, hash, net, at: Date.now() / 1000 });
    } catch (e) { setError(walletError(e)); }
    finally { setBusy(null); }
  }

  // done: the keeper logged the outcome of the approved move
  if (outcome) {
    const ok = outcome.status === "executed";
    return (
      <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`cb-pane rounded-[24px] p-5 ring-1 sm:p-6 ${ok ? "ring-emerald-400/30" : "ring-red-400/30"}`} aria-live="polite">
        <div className="flex items-center gap-2.5">
          {ok ? <CheckCircle2 className="h-5 w-5 text-emerald-300" /> : <ShieldAlert className="h-5 w-5 text-red-300" />}
          <h2 className="text-[16px] font-semibold">{ok ? `Approved and done: ${outcome.act} on position #${outcome.pos}` : `Approved, but the move ${outcome.status}`}</h2>
        </div>
        {outcome.err && <p className="cb-muted mt-2 text-[13px]">{outcome.err}</p>}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
          {approvalTx(outcome) && <a className="cb-muted inline-flex items-center gap-1 underline decoration-white/20" href={N.tx(approvalTx(outcome)!)} target="_blank" rel="noreferrer">Your approval tx<ExternalLink className="h-3 w-3" /></a>}
          {outcome.tx?.map((h, i) => <a key={h} className="cb-muted inline-flex items-center gap-1 underline decoration-white/20" href={N.tx(h)} target="_blank" rel="noreferrer">Keeper tx {i + 1}<ExternalLink className="h-3 w-3" /></a>)}
          <a className="cb-muted inline-flex items-center gap-1 underline decoration-white/20" href={hashscan.msg(outcome.ts)} target="_blank" rel="noreferrer">Logged as HCS #{outcome.seq}<ExternalLink className="h-3 w-3" /></a>
        </div>
      </motion.section>
    );
  }

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="cb-pane relative overflow-hidden rounded-[24px] p-5 ring-1 ring-amber-300/30 sm:p-6" aria-live="polite">
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" aria-hidden="true" />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-semibold sm:text-[17px]">The keeper wants to <span className="rounded-md bg-white px-1.5 py-0.5 text-black">{asked.act}</span> position #{asked.pos} and needs the owner&apos;s OK</h2>
        <span className="cb-faint text-[12.5px] tabular-nums">{mine ? "" : left > 0 ? `expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "expired: it asks again if still worth it"}</span>
      </div>
      <p className="mt-2 text-[14px] leading-relaxed">{asked.why}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
        <div><dt className="cb-faint text-[11.5px]">Cost</dt><dd className="font-semibold">{usd(asked.n.costUsd)}</dd></div>
        <div><dt className="cb-faint text-[11.5px]">Expected vs doing nothing, 24 h</dt><dd className="font-semibold">{(asked.n.netUsd ?? 0) >= 0 ? "+" : ""}{usd(asked.n.netUsd)}</dd></div>
        {asked.n.newRange && <div className="col-span-2"><dt className="cb-faint text-[11.5px]">New range</dt><dd className="font-semibold">{price(asked.n.newRange[1])} – {price(asked.n.newRange[0])}</dd></div>}
        <div><dt className="cb-faint text-[11.5px]">Request</dt><dd><a className="underline decoration-white/20" href={hashscan.msg(asked.ts)} target="_blank" rel="noreferrer">HCS #{asked.seq}</a></dd></div>
      </dl>

      {mine ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/[0.05] px-4 py-3 text-[13px] ring-1 ring-white/10">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Approval sent. The keeper checks for it every {net === "hedera" ? 15 : 20} s, then runs the move and logs it.</span>
          <a className="cb-muted inline-flex items-center gap-1 underline decoration-white/20" href={N.tx(mine.hash)} target="_blank" rel="noreferrer">Your approval tx<ExternalLink className="h-3 w-3" /></a>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {!w.account ? (
            <button type="button" onClick={() => w.setMenu(true)} className="inline-flex items-center gap-2 rounded-full bg-[var(--cb-pill)] px-4 py-2 text-[13.5px] font-semibold text-[var(--cb-on-pill)] hover:opacity-90">
              <Wallet className="h-4 w-4" />Connect the owner&apos;s wallet
            </button>
          ) : isOwner ? (
            <button type="button" onClick={approve} disabled={!!busy || left === 0}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-400 px-4 py-2 text-[13.5px] font-semibold text-emerald-950 hover:bg-emerald-300 disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {netOf(w.chainId) === net ? "Approve with one transaction" : `Switch to ${N.name} and approve`}
            </button>
          ) : (
            <span className="text-[13px] text-amber-200">Connected as {short(w.account)}. Only the owner {owner ? short(owner) : ""} can approve.</span>
          )}
          <span className="cb-faint text-[12.5px]">{busy ?? "Doing nothing is fine: the request expires and nothing moves."}</span>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-red-300">Not sent: {error}</p>}
      <details className="mt-3 text-[12.5px]">
        <summary className="cb-faint cursor-pointer">What the approval is</summary>
        <p className="cb-muted mt-2">A 0-value transaction from the owner&apos;s wallet to itself on {N.name}, carrying this text as its data. Your wallet signs it, so only the owner can make it; the text names this decision, so it can&apos;t approve anything else. Costs a little testnet gas.</p>
        <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-black/40 p-3 text-[11.5px] ring-1 ring-white/10">{message}</pre>
      </details>
    </motion.section>
  );
}
