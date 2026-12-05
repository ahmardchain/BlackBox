"use client";
// Owner approval: the owner's wallet signs the keeper's exact approval text (EIP-191). The keeper acts only if the signature
// recovers the owner's address, so this page holds no keys and cannot approve anything by itself.
import { useEffect, useState } from "react";
import { createWalletClient, custom, type Address } from "viem";
import { BorderBeam } from "./ui/border-beam";
import { KEEPER_URL, hashscan, tickToHbarUsd, type DecisionRecord } from "@/lib/feed";

export interface KeeperPending {
  decisionId: string; action: string; tokenSN: string; agent: string; topicId: string;
  at: number; expiresAt: number; reason: string; source: string; costUsd: number; netUsd: number; newRange: [number, number] | null; message: string;
}
interface ApproveResult { status?: string; error?: string; steps?: { name: string; hashscan: string }[]; hcs?: { sequence: number; link: string } | null }

const usd = (x: number) => (x < 0 ? "−$" : "$") + Math.abs(x).toFixed(2);
const price = (t: number) => "$" + tickToHbarUsd(t).toFixed(4);

export default function ApprovalCard({ request, pending, ownerEvm, keeperReachable }: {
  request: DecisionRecord | null; pending: KeeperPending | null; ownerEvm?: string; keeperReachable: boolean;
}) {
  const [now, setNow] = useState(Date.now() / 1000);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ApproveResult | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);

  const id = pending?.decisionId ?? request?.id;
  if (!id && !result) return null;
  const expiresAt = pending?.expiresAt ?? (request ? request.at + 600 : 0);
  const left = Math.max(0, Math.floor(expiresAt - now));
  const action = pending?.action ?? request?.act;
  const reason = pending?.reason ?? request?.why ?? "";
  const cost = pending?.costUsd ?? request?.n.costUsd ?? 0;
  const net = pending?.netUsd ?? request?.n.netUsd ?? 0;
  const newRange = pending?.newRange ?? request?.n.newRange ?? null;
  const tokenSN = pending?.tokenSN ?? request?.pos;

  async function approve() {
    if (!pending) return;
    setResult(null);
    try {
      const eth = (window as any).ethereum;
      if (!eth) throw new Error("No browser wallet found. Install MetaMask (or similar) with the owner's testnet key, or approve from the CLI.");
      setBusy("Waiting for your wallet…");
      const wallet = createWalletClient({ transport: custom(eth) });
      const [account] = await wallet.requestAddresses();
      if (ownerEvm && account.toLowerCase() !== ownerEvm.toLowerCase())
        throw new Error(`The connected wallet is ${account}, but only the owner ${ownerEvm} can approve.`);
      const signature = await wallet.signMessage({ account: account as Address, message: pending.message });
      setBusy("Signature sent. The keeper is checking it and running the transactions…");
      const r = await fetch(`${KEEPER_URL}/approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decisionId: pending.decisionId, signature }) });
      const j: ApproveResult = await r.json();
      if (!r.ok) throw new Error(j.error ?? `keeper answered ${r.status}`);
      setResult(j);
    } catch (e) {
      setResult({ error: (e as Error).message.split("\n")[0] });
    } finally { setBusy(null); }
  }

  if (result?.status === "executed") {
    return (
      <section className="card relative overflow-hidden p-6">
        <BorderBeam size={120} duration={7} colorFrom="#34d399" colorTo="#38bdf8" borderWidth={2} />
        <h2 className="font-semibold">Approved and done</h2>
        <ul className="mt-2 text-sm space-y-1">
          {result.steps?.map((s) => <li key={s.hashscan}><a className="link" href={s.hashscan} target="_blank" rel="noreferrer">{s.name}</a></li>)}
          {result.hcs && <li><a className="link" href={result.hcs.link} target="_blank" rel="noreferrer">Decision log entry #{result.hcs.sequence}</a></li>}
        </ul>
      </section>
    );
  }

  return (
    <section className="card relative overflow-hidden p-6" style={{ borderColor: "rgba(251,191,36,0.35)" }} aria-live="polite">
      <BorderBeam size={120} duration={7} colorFrom="#fbbf24" colorTo="#34d399" borderWidth={2} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-lg">The keeper wants to {action} position #{tokenSN}, and needs your OK</h2>
        <span className="text-sm muted">{left > 0 ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired: the keeper will ask again if it's still worth it"}</span>
      </div>
      <p className="mt-2">{reason}</p>
      <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div><dt className="muted">Cost</dt><dd className="font-medium">{usd(cost)}</dd></div>
        <div><dt className="muted">Expected vs doing nothing (24h)</dt><dd className="font-medium">{net >= 0 ? "+" : ""}{usd(net)}</dd></div>
        {newRange && <div className="col-span-2"><dt className="muted">New range (HBAR price)</dt><dd className="font-medium">{price(newRange[1])} – {price(newRange[0])}</dd></div>}
      </dl>
      {pending ? (
        <>
          <details className="mt-3 text-sm">
            <summary className="muted cursor-pointer">What you sign</summary>
            <pre className="mt-2 p-3 rounded-md text-xs whitespace-pre-wrap" style={{ background: "var(--surface-0)" }}>{pending.message}</pre>
          </details>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button onClick={approve} disabled={!!busy || left === 0}
              className="rounded-full bg-emerald-400 px-5 py-2 font-semibold text-emerald-950 transition hover:bg-emerald-300 disabled:opacity-50">
              Sign and approve
            </button>
            <span className="text-sm muted">Not approving is fine: the request expires and nothing moves.</span>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm muted">
          {keeperReachable ? "The keeper has no open request right now." : "This page can't reach the keeper's control endpoint."} The owner can also approve from the keeper's console:
          <code className="ml-1 px-1.5 py-0.5 rounded" style={{ background: "var(--surface-0)" }}>npm run keeper -- approve {id}</code>
        </p>
      )}
      {busy && <p className="mt-3 text-sm">{busy}</p>}
      {result?.error && <p className="mt-3 text-sm" style={{ color: "var(--critical)" }}>Not approved: {result.error}</p>}
      {request && <p className="mt-3 text-xs muted">Request logged on Hedera: <a className="link" href={hashscan.msg(request.ts)} target="_blank" rel="noreferrer">HCS message #{request.seq}</a></p>}
    </section>
  );
}
