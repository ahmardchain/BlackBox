// Everything on the dashboard comes from public Hedera data: the keeper's HCS decision log and the live pool state,
// both read from the mirror node. No keys, no private API.
export const MIRROR = process.env.NEXT_PUBLIC_HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";
export const TOPIC = process.env.NEXT_PUBLIC_RK_TOPIC ?? "0.0.11735558";
export const POOL = process.env.NEXT_PUBLIC_RK_POOL ?? "0.0.9283328";
export const KEEPER_URL = process.env.NEXT_PUBLIC_KEEPER_URL ?? "http://localhost:8787";

// SaucerSwap V2 testnet pool: token0 USDC (6 dp), token1 WHBAR (8 dp). P = HBAR per USDC.
const DEC0 = 6, DEC1 = 8;
export const tickToHbarPerUsdc = (tick: number) => Math.pow(1.0001, tick) * Math.pow(10, DEC0 - DEC1);
export const tickToHbarUsd = (tick: number) => 1 / tickToHbarPerUsdc(tick);

export interface DecisionRecord {
  kind: "decision";
  seq: number; ts: string; at: number;              // HCS sequence number and consensus timestamp
  id?: string; agent: string; t: string; pos: string;
  status: "held" | "executed" | "awaiting-approval" | "blocked" | "failed";
  act: "HOLD" | "RECENTER" | "WIDEN" | "EXIT"; by: "llm" | "rules"; allowed: string[]; why: string; xby?: string;   // xby: LLM that wrote "why" when the rules chose
  n: { valueUsd: number; netUsd?: number; feesUsd?: number; costUsd?: number; tick: number; range: [number, number]; newRange?: [number, number] };
  src: { price: string; volume: string; gas: string };
  score?: string; tx?: string[]; newPos?: string; err?: string; approvedBy?: string;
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
  sepolia: { decisions: DecisionRecord[]; config: (Omit<ConfigRecord, "owner"> & { owner: { evm: string } }) | null };   // Uniswap v3 keeper, same topic
  other: number;                                    // messages on the topic that are not rangekeeper/1 records
  fetchedAt: number;
}

const b64 = (s: string) => (typeof atob === "function" ? new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))) : Buffer.from(s, "base64").toString("utf8"));

async function topicMessages(limit = 100) {
  const r = await fetch(`${MIRROR}/api/v1/topics/${TOPIC}/messages?order=desc&limit=${limit}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`mirror node ${r.status}`);
  return ((await r.json()).messages ?? []) as { sequence_number: number; consensus_timestamp: string; message: string }[];
}

let poolEvm: string | undefined;
async function liveTick(): Promise<{ tick: number; at: number } | null> {
  try {
    poolEvm ??= (await (await fetch(`${MIRROR}/api/v1/contracts/${POOL}`, { cache: "force-cache" })).json()).evm_address as string;
    const r = await fetch(`${MIRROR}/api/v1/contracts/call`, {
      method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ data: "0x3850c7bd", to: poolEvm, estimate: false, block: "latest" }),   // slot0()
    });
    const hex: string = (await r.json()).result;
    let tick = parseInt(hex.slice(2 + 64, 2 + 128).slice(-6), 16);                                   // int24
    if (tick >= 0x800000) tick -= 0x1000000;
    return { tick, at: Date.now() / 1000 };
  } catch { return null; }
}

export async function loadFeed(): Promise<Feed> {
  const [msgs, live] = await Promise.all([topicMessages(), liveTick()]);
  const decisions: DecisionRecord[] = [];
  let config: ConfigRecord | null = null, other = 0;
  const sepolia: Feed["sepolia"] = { decisions: [], config: null };
  for (const m of msgs) {
    let j: any;
    try { j = JSON.parse(b64(m.message)); } catch { other++; continue; }
    if (j?.p !== "rangekeeper/1") { other++; continue; }
    const meta = { seq: m.sequence_number, ts: m.consensus_timestamp, at: Number(m.consensus_timestamp) };
    if (j.chain === "sepolia") {
      if (j.kind === "config") { if (!sepolia.config) sepolia.config = { ...j, ...meta }; }
      else sepolia.decisions.push({ ...j, kind: "decision", ...meta });
      continue;
    }
    if (j.kind === "config") { if (!config) config = { ...j, ...meta }; }
    else decisions.push({ ...j, kind: "decision", ...meta });
  }
  return { topic: TOPIC, pool: POOL, live, decisions, config, sepolia, other, fetchedAt: Date.now() / 1000 };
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
