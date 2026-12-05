// Keepers are found by ENS name. blackbox.eth (Sepolia ENSv2) lists its keepers in `blackbox.keepers`; each keeper
// name says where it works (chain, pool, position) and where its decision log is (HCS topic). Read through the ENSv2
// Universal Resolver with viem, so the dashboard holds no pool, position or topic of its own.
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

export const ENS_PARENT = process.env.NEXT_PUBLIC_ENS_PARENT ?? "blackbox.eth";
const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
export const UNIVERSAL_RESOLVER = sepolia.contracts.ensUniversalResolver.address;

export interface EnsKeeper {
  name: string;
  chain: "hedera-testnet" | "sepolia" | string;
  address: string | null;              // the name's ETH address: the owner the keeper works for
  records: Record<string, string>;     // every text record we read, as resolved
  pool?: string; position?: string; hcsTopic?: string; dex?: string; owner?: string; endpoint?: string; context?: string;
  guardrails?: Record<string, number>;
}
export interface EnsDirectory { parent: string; keepers: EnsKeeper[]; resolvedAt: number; resolver: string; error?: string }

const KEYS = ["description", "agent-context", "agent-endpoint[web]", "blackbox.chain", "blackbox.dex", "blackbox.pool", "blackbox.position",
  "blackbox.hcsTopic", "blackbox.owner", "blackbox.guardrails", "blackbox.llm", "blackbox.protocol"];
const client = createPublicClient({ chain: sepolia, transport: http(RPC, { batch: true }) });

/** Resolve one keeper name. Returns null if the name has no blackbox.chain record (not a Blackbox keeper). */
export async function resolveKeeper(raw: string): Promise<EnsKeeper | null> {
  const name = normalize(raw.trim());
  const [address, ...vals] = await Promise.all([
    client.getEnsAddress({ name }).catch(() => null),
    ...KEYS.map((key) => client.getEnsText({ name, key }).catch(() => null)),
  ]);
  const records: Record<string, string> = {};
  KEYS.forEach((k, i) => { if (vals[i]) records[k] = vals[i] as string; });
  if (!records["blackbox.chain"]) return null;
  let guardrails: Record<string, number> | undefined;
  try { guardrails = records["blackbox.guardrails"] ? JSON.parse(records["blackbox.guardrails"]) : undefined; } catch {}
  return {
    name, chain: records["blackbox.chain"], address: address ?? null, records, guardrails,
    pool: records["blackbox.pool"], position: records["blackbox.position"], hcsTopic: records["blackbox.hcsTopic"], dex: records["blackbox.dex"],
    owner: records["blackbox.owner"], endpoint: records["agent-endpoint[web]"], context: records["agent-context"],
  };
}

let cache: { at: number; dir: EnsDirectory } | null = null;
/** The parent's keeper list, each resolved. Cached for 60 s per server instance. */
export async function resolveDirectory(parent = ENS_PARENT): Promise<EnsDirectory> {
  if (cache && Date.now() - cache.at < 60_000 && cache.dir.parent === parent) return cache.dir;
  const list = await client.getEnsText({ name: normalize(parent), key: "blackbox.keepers" });
  if (!list) throw new Error(`${parent} has no blackbox.keepers record`);
  const keepers = (await Promise.all(list.split(",").map((n) => resolveKeeper(n).catch(() => null)))).filter((k): k is EnsKeeper => !!k);
  const dir = { parent, keepers, resolvedAt: Date.now() / 1000, resolver: UNIVERSAL_RESOLVER };
  cache = { at: Date.now(), dir };
  return dir;
}
