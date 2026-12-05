// Everything on the dashboard comes from public Hedera data: the keeper's HCS decision log and the live pool state,
// both read from the mirror node. No keys, no private API.
/** Record tags: blackbox/1 now; rangekeeper/1 for records written before the project was renamed. */
const PROTOCOLS: unknown[] = ["blackbox/1", "rangekeeper/1"];
import { ENS_PARENT, resolveDirectory, resolveKeeper, type EnsDirectory, type EnsKeeper } from "./ens";
export const MIRROR = process.env.NEXT_PUBLIC_HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";
/** Used only if ENS can't be read; the feed then says so (feed.ens.error). Normally topic and pools come from ENS. */
export const TOPIC = process.env.NEXT_PUBLIC_RK_TOPIC ?? "0.0.11735558";
export const POOL = process.env.NEXT_PUBLIC_RK_POOL ?? "0.0.9283328";
export const KEEPER_URL = process.env.NEXT_PUBLIC_KEEPER_URL ?? "http://localhost:8787";

// SaucerSwap V2 testnet pool: token0 USDC (6 dp), token1 WHBAR (8 dp). P = HBAR per USDC.
const DEC0 = 6, DEC1 = 8;
export const tickToHbarPerUsdc = (tick: number) => Math.pow(1.0001, tick) * Math.pow(10, DEC0 - DEC1);
export const tickToHbarUsd = (tick: number) => 1 / tickToHbarPerUsdc(tick);
/** Sepolia USDC (6 dp) / WETH (18 dp): USD per WETH at the pool's own (testnet) price. */
export const tickToWethUsd = (tick: number) => 1 / (Math.pow(1.0001, tick) * Math.pow(10, 6 - 18));
export const SEPOLIA_RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";

export interface DecisionRecord {
  kind: "decision";
  seq: number; ts: string; at: number;              // HCS sequence number and consensus timestamp
  id?: string; agent: string; t: string; pos: string;
  status: "held" | "executed" | "awaiting-approval" | "blocked" | "failed";
  act: "HOLD" | "RECENTER" | "WIDEN" | "EXIT"; by: "llm" | "rules"; allowed: string[]; why: string; xby?: string;   // xby: LLM that wrote "why" when the rules chose
  n: { valueUsd: number; netUsd?: number; feesUsd?: number; costUsd?: number; tick: number; range: [number, number]; newRange?: [number, number] };
  src: { price: string; volume: string; gas: string };
  score?: string; tx?: string[]; newPos?: string; err?: string; approvedBy?: string; chain?: string;
  correction?: { seq: number; ts: string; note: string };   // a later "note" record about this one
}
export interface ConfigRecord {
  kind: "config"; seq: number; ts: string; at: number;
  agent: string; owner: { accountId: string; evm: string }; pool: string; pos: string; llm: string; approvals: string;
  guardrails: { maxRebalancesPer24h: number; minNetBenefitUsd: number; maxPositionUsd: number; askAboveUsd: number; maxLossVsHoldPct: number };
}
export interface Feed {
  topic: string; pool: string;
  live: { tick: number; at: number } | null;
  decisions: DecisionRecord[];                      // Hedera (SaucerSwap) decisions, newest first
  config: ConfigRecord | null;                      // latest Hedera config
  sepolia: { decisions: DecisionRecord[]; config: (Omit<ConfigRecord, "owner"> & { owner: { evm: string } }) | null; live: { tick: number; at: number } | null };   // Uniswap v3 keeper, same topic
  other: number;                                    // messages on the topic that are not Blackbox records (blackbox/1, or rangekeeper/1 from before the rename)
  fetchedAt: number;
  ens: EnsDirectory | { parent: string; keepers: EnsKeeper[]; error: string };   // error: ENS unreadable, or the requested name is not a keeper   // where topic and pools came from
}

const bytes = (s: string): Uint8Array => (typeof atob === "function" ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(s, "base64")));
interface RawMsg { sequence_number: number; consensus_timestamp: string; message: string; chunk_info?: { initial_transaction_id: { account_id: string; transaction_valid_start: string; nonce: number }; number: number; total: number } | null }

/** HCS splits messages over 1 KB into chunks. Join them (in chunk order) into one message carrying the first chunk's
 *  sequence number and timestamp; drop a group if some of its chunks fall outside the page we fetched. */
function joinChunks(msgs: RawMsg[]): { sequence_number: number; consensus_timestamp: string; text: string }[] {
  const groups = new Map<string, RawMsg[]>();
  const out: { sequence_number: number; consensus_timestamp: string; text: string; key?: string }[] = [];
  for (const m of msgs) {
    const c = m.chunk_info;
    if (!c || c.total <= 1) { out.push({ sequence_number: m.sequence_number, consensus_timestamp: m.consensus_timestamp, text: new TextDecoder().decode(bytes(m.message)) }); continue; }
    const k = `${c.initial_transaction_id.account_id}@${c.initial_transaction_id.transaction_valid_start}#${c.initial_transaction_id.nonce}`;
    if (!groups.has(k)) { groups.set(k, []); out.push({ sequence_number: 0, consensus_timestamp: "", text: "", key: k }); }
    groups.get(k)!.push(m);
  }
  return out.flatMap((o) => {
    if (!o.key) return [o];
    const parts = groups.get(o.key)!.sort((a, b) => a.chunk_info!.number - b.chunk_info!.number);
    if (parts.length !== parts[0].chunk_info!.total) return [];
    const all = parts.map((p) => bytes(p.message));
    const buf = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
    let at = 0; for (const b of all) { buf.set(b, at); at += b.length; }
    return [{ sequence_number: parts[0].sequence_number, consensus_timestamp: parts[0].consensus_timestamp, text: new TextDecoder().decode(buf) }];
  });
}

async function topicMessages(topic: string, limit = 100) {
  const r = await fetch(`${MIRROR}/api/v1/topics/${topic}/messages?order=desc&limit=${limit}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`mirror node ${r.status}`);
  return joinChunks(((await r.json()).messages ?? []) as RawMsg[]);
}

const poolEvm: Record<string, string> = {};
async function liveTick(pool: string): Promise<{ tick: number; at: number } | null> {
  try {
    poolEvm[pool] ??= (await (await fetch(`${MIRROR}/api/v1/contracts/${pool}`, { cache: "force-cache" })).json()).evm_address as string;
    const r = await fetch(`${MIRROR}/api/v1/contracts/call`, {
      method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ data: "0x3850c7bd", to: poolEvm[pool], estimate: false, block: "latest" }),   // slot0()
    });
    const hex: string = (await r.json()).result;
    let tick = parseInt(hex.slice(2 + 64, 2 + 128).slice(-6), 16);                                   // int24
    if (tick >= 0x800000) tick -= 0x1000000;
    return { tick, at: Date.now() / 1000 };
  } catch { return null; }
}

/** Live slot0 tick of a Uniswap v3 pool on Sepolia (public RPC). */
async function evmTick(pool: string): Promise<{ tick: number; at: number } | null> {
  try {
    const r = await fetch(SEPOLIA_RPC, { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: pool, data: "0x3850c7bd" }, "latest"] }) });
    const hex: string = (await r.json()).result;
    let tick = parseInt(hex.slice(2 + 64, 2 + 128).slice(-6), 16);
    if (tick >= 0x800000) tick -= 0x1000000;
    return { tick, at: Date.now() / 1000 };
  } catch { return null; }
}

/** Load everything for the keepers named on ENS. `keeper` (an ENS name) may replace the listed keeper on its chain. */
export async function loadFeed(keeper?: string): Promise<Feed> {
  let ens: Feed["ens"];
  try {
    const dir = await resolveDirectory();
    if (keeper && !dir.keepers.some((k) => k.name === keeper.toLowerCase())) {
      const k = await resolveKeeper(keeper).catch(() => null);
      ens = k ? { ...dir, keepers: [...dir.keepers.filter((x) => x.chain !== k.chain), k] }
        : { ...dir, error: `${keeper} is not a Blackbox keeper on ENS (it has no blackbox.chain record)` };
    } else ens = dir;
  } catch (e) { ens = { parent: ENS_PARENT, keepers: [], error: (e as Error).message }; }
  const hk = ens.keepers.find((k) => k.chain === "hedera-testnet"), sk = ens.keepers.find((k) => k.chain === "sepolia");
  const topic = hk?.hcsTopic ?? sk?.hcsTopic ?? TOPIC, pool = hk?.pool ?? POOL;
  const [msgs, live] = await Promise.all([topicMessages(topic), liveTick(pool)]);
  const decisions: DecisionRecord[] = [];
  let config: ConfigRecord | null = null, other = 0;
  const sepolia: Feed["sepolia"] = { decisions: [], config: null, live: null };
  const notes = new Map<number, { seq: number; ts: string; note: string }>();
  for (const m of msgs) {
    let j: any;
    try { j = JSON.parse(m.text); } catch { other++; continue; }
    if (!PROTOCOLS.includes(j?.p)) { other++; continue; }
    const meta = { seq: m.sequence_number, ts: m.consensus_timestamp, at: Number(m.consensus_timestamp) };
    if (j.kind === "note") { if (typeof j.about === "number" && !notes.has(j.about)) notes.set(j.about, { seq: meta.seq, ts: meta.ts, note: String(j.note ?? "") }); continue; }
    if (j.kind !== "config" && j.kind !== "decision" && j.act === undefined) { other++; continue; }
    if (j.chain === "sepolia") {
      if (j.kind === "config") { if (!sepolia.config) sepolia.config = { ...j, ...meta }; }
      else sepolia.decisions.push({ ...j, kind: "decision", ...meta });
      continue;
    }
    if (j.kind === "config") { if (!config) config = { ...j, ...meta }; }
    else decisions.push({ ...j, kind: "decision", ...meta });
  }
  for (const d of [...decisions, ...sepolia.decisions]) { const c = notes.get(d.seq); if (c) d.correction = c; }
  const sPool = sk?.pool ?? sepolia.config?.pool;
  if (sPool) sepolia.live = await evmTick(sPool);
  return { topic, pool, live, decisions, config, sepolia, other, fetchedAt: Date.now() / 1000, ens };
}

/** An approval request is open if no later record answered it and it is under 10 minutes old. */
export function openRequest(f: Feed, now = Date.now() / 1000): DecisionRecord | null {
  const ask = f.decisions.find((d) => d.status === "awaiting-approval");
  if (!ask || !ask.id || now - ask.at > 600) return null;
  const answered = f.decisions.some((d) => d.at > ask.at && d.id === ask.id && d.status !== "awaiting-approval");
  return answered ? null : ask;
}

export const etherscan = {
  tx: (hash: string) => `https://sepolia.etherscan.io/tx/${hash}`,
  address: (a: string) => `https://sepolia.etherscan.io/address/${a}`,
};

export const hashscan = {
  tx: (hash: string) => `https://hashscan.io/testnet/transaction/${hash}`,
  msg: (ts: string) => `https://hashscan.io/testnet/transaction/${ts}`,
  topic: (t: string) => `https://hashscan.io/testnet/topic/${t}`,
  account: (a: string) => `https://hashscan.io/testnet/account/${a}`,
  contract: (c: string) => `https://hashscan.io/testnet/contract/${c}`,
};
