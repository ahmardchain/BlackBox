"use client";
// Header wallet control: pick an installed wallet, then a pill with the account (ENS name when it has one), its
// network, and whether it owns one of the keepers listed on ENS. Owners can approve the keeper's requests on this page.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Copy, ExternalLink, KeyRound, LogOut, Wallet } from "lucide-react";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { NETWORKS, netOf, useWallet } from "@/lib/wallet";
import type { EnsKeeper } from "@/lib/ens";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ens = createPublicClient({ chain: sepolia, transport: http("https://ethereum-sepolia-rpc.publicnode.com") });

/** A small deterministic avatar from the address (no network call). */
function Avatar({ address, size = 22 }: { address: string; size?: number }) {
  const h = parseInt(address.slice(2, 8), 16) % 360, h2 = parseInt(address.slice(-6), 16) % 360;
  return <span aria-hidden="true" className="inline-block shrink-0 rounded-full ring-1 ring-white/20" style={{ width: size, height: size, background: `conic-gradient(from ${h}deg, hsl(${h} 70% 60%), hsl(${h2} 70% 45%), hsl(${h} 70% 60%))` }} />;
}

export default function WalletButton({ keepers }: { keepers: EnsKeeper[] }) {
  const w = useWallet();
  const [name, setName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const owns = w.account ? keepers.filter((k) => k.address?.toLowerCase() === w.account!.toLowerCase()) : [];
  const net = netOf(w.chainId);

  useEffect(() => {
    setName(null);
    if (!w.account) return;
    let live = true;
    ens.getEnsName({ address: w.account as `0x${string}` }).then((n) => { if (live) setName(n); }).catch(() => {});
    return () => { live = false; };
  }, [w.account]);

  useEffect(() => {
    if (!w.menu) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) w.setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") w.setMenu(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [w.menu, w]);

  const item = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] hover:bg-white/[0.07] disabled:opacity-50";

  return (
    <div ref={box} className="relative">
      {w.account ? (
        <button type="button" onClick={() => w.setMenu(!w.menu)} aria-haspopup="menu" aria-expanded={w.menu}
          className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-2.5 text-[13px] font-medium ring-1 ring-white/10 hover:bg-white/10">
          <Avatar address={w.account} />
          <span className="max-w-[130px] truncate">{name ?? short(w.account)}</span>
          {owns.length > 0 && <span className="hidden rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-300 sm:inline">Owner</span>}
          <span className={`h-1.5 w-1.5 rounded-full ${net ? "bg-emerald-400" : "bg-amber-400"}`} title={net ? NETWORKS[net].name : "Other network"} />
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </button>
      ) : (
        <button type="button" onClick={() => w.setMenu(!w.menu)} aria-haspopup="menu" aria-expanded={w.menu}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--cb-on-pill)] hover:opacity-90">
          <Wallet className="h-3.5 w-3.5" />Connect<span className="hidden sm:inline"> wallet</span>
        </button>
      )}

      <AnimatePresence>
        {w.menu && (
          <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.16 }}
            className="absolute right-0 z-50 mt-2 w-[290px] rounded-2xl bg-[#121214]/95 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
            {w.account ? (
              <>
                <div className="flex items-center gap-3 px-3 pb-3 pt-2">
                  <Avatar address={w.account} size={36} />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{name ?? short(w.account)}</div>
                    <div className="cb-faint truncate text-[11.5px]">{w.wallet?.name} · {net ? NETWORKS[net].name : `chain ${w.chainId}`}</div>
                  </div>
                </div>
                <div className="mx-1 mb-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-[12px] ring-1 ring-white/[0.06]">
                  {owns.length ? (
                    <div className="flex gap-2"><KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" /><span>You own <b>{owns.map((k) => k.name).join(" and ")}</b>. You can approve its requests on this page.</span></div>
                  ) : (
                    <span className="cb-muted">This account doesn&apos;t own a Blackbox keeper, so you can watch and ask, but not approve moves.</span>
                  )}
                </div>
                {(["hedera", "sepolia"] as const).map((n) => (
                  <button key={n} type="button" role="menuitem" className={item} disabled={net === n} onClick={() => w.switchTo(n).catch(() => {})}>
                    <span className={`h-2 w-2 rounded-full ${net === n ? "bg-emerald-400" : "bg-white/20"}`} />{net === n ? `On ${NETWORKS[n].name}` : `Switch to ${NETWORKS[n].name}`}
                  </button>
                ))}
                <button type="button" role="menuitem" className={item} onClick={() => { navigator.clipboard.writeText(w.account!); setCopied(true); setTimeout(() => setCopied(false), 1200); }}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy address"}
                </button>
                <a role="menuitem" className={item} href={NETWORKS[net ?? "sepolia"].address(w.account)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />View on {net === "hedera" ? "HashScan" : "Etherscan"}</a>
                <button type="button" role="menuitem" className={`${item} text-red-300`} onClick={() => w.disconnect()}><LogOut className="h-3.5 w-3.5" />Disconnect</button>
              </>
            ) : (
              <>
                <div className="px-3 pb-2 pt-1.5 text-[12px] cb-faint">Connect the owner&apos;s wallet to approve the keeper&apos;s requests. Testnet only; this page never sees your keys.</div>
                {w.wallets.map((x) => (
                  <button key={x.id} type="button" role="menuitem" className={item} disabled={!!w.connecting} onClick={() => w.connect(x)}>
                    {x.icon ? <img src={x.icon} alt="" className="h-6 w-6 rounded-md" /> : <Wallet className="h-5 w-5" />}
                    <span className="flex-1">{x.name}</span>
                    {w.connecting === x.id && <span className="cb-faint text-[11px]">check your wallet…</span>}
                  </button>
                ))}
                {!w.wallets.length && (
                  <div className="px-3 py-2 text-[12.5px]">No browser wallet found. Install <a className="underline" href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a> or another EVM wallet, then reload.</div>
                )}
                {w.error && <p role="alert" className="px-3 py-2 text-[12px] text-red-300">{w.error}</p>}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
