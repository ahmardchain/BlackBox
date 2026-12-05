// Blackbox keeper names on ENSv2 (Sepolia).
//   register   register <ENS_PARENT>.eth (default blackbox.eth) with our Permissioned Resolver, if it is still free
//   sync       write the parent's records and one subname per keeper (keeper1 = Hedera, keeper2 = Sepolia) from the
//              keepers' state files and their latest HCS config records, then read every record back through ENS
//   show       resolve the names and print what anyone would see
// Proof (tx hashes, resolved values) is saved to ../docs/ens.json.
import "../src/net.js";
import { ethers } from "ethers";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { EnsV2 } from "../src/ens/ensv2.js";
import { keeperRecords, latestConfigs, parentRecords, type KeeperInfo } from "../src/ens/records.js";
import { loadState } from "../src/keeper/hedera.js";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const rpc = process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new ethers.JsonRpcProvider(rpc, 11155111, { staticNetwork: true });
const wallet = new ethers.Wallet(process.env.SEPOLIA_PRIVATE_KEY!, provider);
const ens = new EnsV2(wallet);
const label = (process.env.ENS_PARENT ?? "blackbox").replace(/\.eth$/, "");   // accepts "blackbox" or "blackbox.eth"
const parent = `${label}.eth`;
const proofPath = resolve(here, "../../docs/ens.json");
const proof: any = existsSync(proofPath) ? JSON.parse(readFileSync(proofPath, "utf8")) : {};
const spike = JSON.parse(readFileSync(resolve(here, "../../spike/out/s5-ens.json"), "utf8"));
const resolver: string = proof.resolver ?? spike.resolver;          // our Permissioned Resolver, deployed in the S5 spike
const tx = (h: string) => `https://sepolia.etherscan.io/tx/${h}`;
const save = () => writeFileSync(proofPath, JSON.stringify(proof, null, 2) + "\n");
const client = createPublicClient({ chain: sepolia, transport: http(rpc) });

async function keepers(): Promise<KeeperInfo[]> {
  const h: any = loadState(resolve(here, "../state/hedera.json"));
  const s: any = loadState(resolve(here, "../state/sepolia.json"));
  const topic = h?.topicId ?? s?.topicId;
  if (!topic) throw new Error("no keeper state: adopt a position first");
  const cfg = await latestConfigs(topic);
  const out: KeeperInfo[] = [];
  if (h && cfg["hedera-testnet"]) {
    const c = cfg["hedera-testnet"];
    out.push({ name: `keeper1.${parent}`, chain: "hedera-testnet", dex: "SaucerSwap V2 USDC/WHBAR", pool: h.poolId, position: h.positions.at(-1), hcsTopic: topic,
      owner: c.owner.evm, ownerAccount: c.owner.accountId, guardrails: c.guardrails, llm: c.llm, approvals: c.approvals });
  }
  if (s && cfg["sepolia"]) {
    const c = cfg["sepolia"];
    out.push({ name: `keeper2.${parent}`, chain: "sepolia", dex: "Uniswap v3 USDC/WETH 0.05%", pool: s.pool, position: s.positions.at(-1), hcsTopic: topic,
      owner: c.owner.evm, guardrails: c.guardrails, llm: c.llm, approvals: c.approvals });
  }
  return out;
}

async function show(names: string[]) {
  const keys = ["description", "agent-context", "agent-endpoint[web]", "blackbox.keepers", "blackbox.chain", "blackbox.pool", "blackbox.position", "blackbox.hcsTopic", "blackbox.owner", "blackbox.guardrails"];
  const got: Record<string, any> = {};
  for (const n of names) {
    const name = normalize(n);
    const rec: Record<string, string | null> = { address: await client.getEnsAddress({ name }) };
    for (const k of keys) rec[k] = await client.getEnsText({ name, key: k });
    got[n] = Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== null));
    console.log(`\n${n}`);
    for (const [k, v] of Object.entries(got[n])) console.log(`  ${k}: ${String(v).length > 110 ? String(v).slice(0, 110) + "…" : v}`);
  }
  return got;
}

const [cmd] = process.argv.slice(2);
console.log(`Sepolia ${wallet.address}, ${ethers.formatEther(await provider.getBalance(wallet.address))} ETH; resolver ${resolver}`);
if (cmd === "register") {
  if (proof.parent === parent && proof.registerTxs) { console.log(`${parent} already registered by this script`); process.exit(0); }
  const r = await ens.register(label, resolver, 31_536_000n, console.log);
  Object.assign(proof, { parent, resolver, registeredAt: new Date().toISOString(), registerTxs: r.txs, registrar: "ENSv2 ETHRegistrar (Sepolia)" });
  save();
  for (const [k, v] of Object.entries(r.txs)) console.log(`  ${k}: ${tx(v)}`);
} else if (cmd === "sync") {
  const ks = await keepers();
  proof.records ??= {};
  for (const k of ks) {
    const h = await ens.setRecords(resolver, k.name, keeperRecords(k, parent), k.owner);
    proof.records[k.name] = { tx: h, at: new Date().toISOString(), position: k.position };
    console.log(`records for ${k.name}: ${tx(h)}`);
  }
  const ph = await ens.setRecords(resolver, parent, parentRecords(parent, ks.map((k) => k.name)));
  proof.records[parent] = { tx: ph, at: new Date().toISOString() };
  console.log(`records for ${parent}: ${tx(ph)}`);
  proof.resolved = await show([parent, ...ks.map((k) => k.name)]);
  proof.resolvedVia = "viem getEnsText/getEnsAddress against the ENSv2 Universal Resolver on Sepolia";
  save();
} else if (cmd === "show") {
  await show([parent, `keeper1.${parent}`, `keeper2.${parent}`]);
} else {
  console.log("usage: ens register | sync | show");
}
process.exit(0);
