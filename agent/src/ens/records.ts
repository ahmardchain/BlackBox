// ENS identity for Blackbox keepers. The parent name (blackbox.eth on Sepolia ENSv2) lists its keepers; each keeper
// subname carries ENSIP-26 agent records plus blackbox.* records saying where it works and where its log is.
// Values are never typed in by hand: they come from the keeper's own state file and its latest config record on HCS.
import "../net.js";

export const MIRROR = process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";
export const WEB = process.env.RK_WEB_URL ?? "https://rangekeeper-ruddy.vercel.app";
export const PROTOCOLS = ["blackbox/1", "rangekeeper/1"];

export interface KeeperInfo {
  name: string;                         // keeper1.blackbox.eth
  chain: "hedera-testnet" | "sepolia";
  dex: string;
  pool: string;
  position: string;
  hcsTopic: string;
  owner: string;                        // EVM address the keeper works for (also the name's ETH address)
  ownerAccount?: string;                // Hedera account id
  guardrails: Record<string, number>;
  llm: string;
  approvals: string;
}

/** Latest config record per chain on the keeper's HCS topic (skips chunked messages; configs are small). */
export async function latestConfigs(topic: string): Promise<Record<string, any>> {
  const r = await fetch(`${MIRROR}/api/v1/topics/${topic}/messages?order=desc&limit=100`);
  if (!r.ok) throw new Error(`mirror node ${r.status}`);
  const out: Record<string, any> = {};
  for (const m of (await r.json()).messages ?? []) {
    if (m.chunk_info && m.chunk_info.total > 1) continue;
    let j: any;
    try { j = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")); } catch { continue; }
    if (!PROTOCOLS.includes(j?.p) || j.kind !== "config") continue;
    const chain = j.chain === "sepolia" ? "sepolia" : "hedera-testnet";
    if (!out[chain]) out[chain] = { ...j, seq: m.sequence_number };
  }
  return out;
}

export const describeKeeper = (chain: KeeperInfo["chain"], dex: string, position: string) =>
  `Blackbox keeper on ${chain === "sepolia" ? "Ethereum Sepolia" : "Hedera testnet"}: ${dex}, position #${position}`;

export function keeperRecords(k: KeeperInfo, parent: string): Record<string, string> {
  const g = k.guardrails;
  const context = [
    `${k.name} is a Blackbox keeper: an AI agent that manages one concentrated-liquidity position on ${k.chain === "sepolia" ? "Ethereum Sepolia (Uniswap v3)" : "Hedera testnet (SaucerSwap V2)"}.`,
    `Deterministic rules pick which moves are allowed (HOLD, RECENTER, WIDEN, EXIT); an LLM (${k.llm}) explains or chooses among them and never sets amounts.`,
    `Guardrails: at most ${g.maxRebalancesPer24h} moves per 24h; a move must be expected to gain at least $${g.minNetBenefitUsd} after costs; positions over $${g.maxPositionUsd} are not touched; moves above $${g.askAboveUsd} wait for the owner (${k.approvals}); exit if ${g.maxLossVsHoldPct}% behind holding.`,
    `Every decision is logged on Hedera Consensus Service topic ${k.hcsTopic} (record tag blackbox/1). Position, pool and owner are in this name's blackbox.* text records. Part of ${parent}.`,
  ].join("\n");
  return {
    description: describeKeeper(k.chain, k.dex, k.position),
    url: `${WEB}/dashboard?keeper=${k.name}`,
    "agent-context": context,
    "agent-endpoint[web]": `${WEB}/dashboard?keeper=${k.name}`,
    "blackbox.chain": k.chain,
    "blackbox.dex": k.dex,
    "blackbox.pool": k.pool,
    "blackbox.position": k.position,
    "blackbox.hcsTopic": k.hcsTopic,
    "blackbox.owner": k.ownerAccount ? `${k.ownerAccount} (${k.owner})` : k.owner,
    "blackbox.guardrails": JSON.stringify(g),
    "blackbox.llm": k.llm,
    "blackbox.protocol": "blackbox/1",
  };
}

export function parentRecords(parent: string, keepers: string[]): Record<string, string> {
  return {
    description: "Blackbox: AI keepers for concentrated-liquidity positions, with guardrails, owner approvals and a public decision log on Hedera.",
    url: WEB,
    "agent-context": `${parent} names the Blackbox keepers. Each keeper has its own subname with ENSIP-26 agent records; the list is in blackbox.keepers.`,
    "agent-endpoint[web]": `${WEB}/dashboard`,
    "blackbox.keepers": keepers.join(","),
  };
}
