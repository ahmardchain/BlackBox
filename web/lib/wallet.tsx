"use client";
// Browser-wallet connection with no extra libraries: EIP-6963 discovery of every installed wallet (falls back to
// window.ethereum), EIP-1193 requests, account/chain events, network switching (adds Hedera testnet if missing) and
// reconnect on reload without a prompt. The page never holds keys: it only asks the wallet to sign or send.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toHex } from "viem";

export interface Eip1193 {
  request(a: { method: string; params?: unknown[] | object }): Promise<any>;
  on?(e: string, f: (...a: any[]) => void): void;
  removeListener?(e: string, f: (...a: any[]) => void): void;
}
export interface WalletInfo { id: string; name: string; icon?: string; provider: Eip1193 }
export type NetKey = "hedera" | "sepolia";

export const NETWORKS: Record<NetKey, { id: number; name: string; add: object; tx: (h: string) => string; address: (a: string) => string }> = {
  hedera: {
    id: 296, name: "Hedera testnet",
    add: { chainId: toHex(296), chainName: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
      rpcUrls: ["https://testnet.hashio.io/api"], blockExplorerUrls: ["https://hashscan.io/testnet"] },
    tx: (h) => `https://hashscan.io/testnet/transaction/${h}`,
    address: (a) => `https://hashscan.io/testnet/account/${a}`,
  },
  sepolia: {
    id: 11155111, name: "Sepolia",
    add: { chainId: toHex(11155111), chainName: "Sepolia", nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"], blockExplorerUrls: ["https://sepolia.etherscan.io"] },
    tx: (h) => `https://sepolia.etherscan.io/tx/${h}`,
    address: (a) => `https://sepolia.etherscan.io/address/${a}`,
  },
};
export const netOf = (chainId: number | null): NetKey | null => (chainId === 296 ? "hedera" : chainId === 11155111 ? "sepolia" : null);

interface WalletState {
  wallets: WalletInfo[];
  wallet: WalletInfo | null;
  account: string | null;
  chainId: number | null;
  connecting: string | null;
  error: string | null;
  menu: boolean;
  setMenu: (v: boolean) => void;
  connect: (w: WalletInfo) => Promise<string | null>;
  disconnect: () => Promise<void>;
  switchTo: (n: NetKey) => Promise<void>;
  /** Send a 0-value transaction from the connected account to itself carrying `data`, on network `n`. Returns the hash. */
  sendSelf: (n: NetKey, data: `0x${string}`) => Promise<string>;
}

const Ctx = createContext<WalletState | null>(null);
const SAVED = "blackbox.wallet";
export const walletError = (e: unknown) => {
  const x = e as { code?: number; shortMessage?: string; message?: string };
  if (x?.code === 4001) return "You rejected the request in your wallet.";
  if (x?.code === -32002) return "Your wallet already has a request open: check its window.";
  return (x?.shortMessage ?? x?.message ?? String(e)).split("\n")[0].slice(0, 200);
};

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const tried = useRef(false);

  // discover wallets (EIP-6963), with the legacy injected provider as a fallback
  useEffect(() => {
    const found = new Map<string, WalletInfo>();
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as CustomEvent).detail ?? {};
      if (!info?.uuid || !provider) return;
      found.set(info.rdns || info.uuid, { id: info.rdns || info.uuid, name: info.name, icon: info.icon, provider });
      setWallets([...found.values()]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const t = setTimeout(() => {
      const eth = (window as any).ethereum as Eip1193 | undefined;
      if (!found.size && eth) { found.set("injected", { id: "injected", name: "Browser wallet", provider: eth }); setWallets([...found.values()]); }
    }, 400);
    return () => { window.removeEventListener("eip6963:announceProvider", onAnnounce); clearTimeout(t); };
  }, []);

  // reconnect silently to the wallet used last time, if it still grants this site an account
  useEffect(() => {
    if (tried.current || !wallets.length) return;
    const saved = localStorage.getItem(SAVED);
    const w = wallets.find((x) => x.id === saved);
    if (!w) return;
    tried.current = true;
    (async () => {
      try {
        const [a] = await w.provider.request({ method: "eth_accounts" });
        if (!a) return;
        setWallet(w); setAccount(a); setChainId(parseInt(await w.provider.request({ method: "eth_chainId" }), 16));
      } catch {}
    })();
  }, [wallets]);

  // follow account and network changes in the wallet
  useEffect(() => {
    const p = wallet?.provider;
    if (!p?.on) return;
    const onAccounts = (a: string[]) => { if (a[0]) setAccount(a[0]); else { setWallet(null); setAccount(null); setChainId(null); localStorage.removeItem(SAVED); } };
    const onChain = (c: string) => setChainId(parseInt(c, 16));
    p.on("accountsChanged", onAccounts);
    p.on("chainChanged", onChain);
    return () => { p.removeListener?.("accountsChanged", onAccounts); p.removeListener?.("chainChanged", onChain); };
  }, [wallet]);

  const connect = useCallback(async (w: WalletInfo) => {
    setError(null); setConnecting(w.id);
    try {
      const [a] = await w.provider.request({ method: "eth_requestAccounts" });
      if (!a) throw new Error("The wallet returned no account.");
      setWallet(w); setAccount(a); setChainId(parseInt(await w.provider.request({ method: "eth_chainId" }), 16));
      localStorage.setItem(SAVED, w.id);
      setMenu(false);
      return a as string;
    } catch (e) { setError(walletError(e)); return null; }
    finally { setConnecting(null); }
  }, []);

  const disconnect = useCallback(async () => {
    try { await wallet?.provider.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }); } catch {}
    setWallet(null); setAccount(null); setChainId(null); setError(null); setMenu(false);
    localStorage.removeItem(SAVED);
  }, [wallet]);

  const switchTo = useCallback(async (n: NetKey) => {
    const p = wallet?.provider;
    if (!p) throw new Error("Connect a wallet first.");
    const net = NETWORKS[n];
    try { await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: toHex(net.id) }] }); }
    catch (e) {
      const code = (e as { code?: number; data?: { originalError?: { code?: number } } }).code ?? (e as any)?.data?.originalError?.code;
      if (code !== 4902) throw e;
      await p.request({ method: "wallet_addEthereumChain", params: [net.add] });
    }
    setChainId(parseInt(await p.request({ method: "eth_chainId" }), 16));
  }, [wallet]);

  const sendSelf = useCallback(async (n: NetKey, data: `0x${string}`) => {
    const p = wallet?.provider;
    if (!p || !account) throw new Error("Connect a wallet first.");
    if (parseInt(await p.request({ method: "eth_chainId" }), 16) !== NETWORKS[n].id) await switchTo(n);
    // Hedera's relay charges for most of the gas limit, so give it a small fixed one (a self-send with ~200 bytes uses ~25k)
    const tx: Record<string, string> = { from: account, to: account, value: "0x0", data };
    if (n === "hedera") tx.gas = toHex(60_000);
    return (await p.request({ method: "eth_sendTransaction", params: [tx] })) as string;
  }, [wallet, account, switchTo]);

  const value = useMemo(() => ({ wallets, wallet, account, chainId, connecting, error, menu, setMenu, connect, disconnect, switchTo, sendSelf }),
    [wallets, wallet, account, chainId, connecting, error, menu, connect, disconnect, switchTo, sendSelf]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}
