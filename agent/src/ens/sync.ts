// Keeps a keeper's ENS name current: after any cycle, if the position it manages differs from the name's
// blackbox.position record (a move, an approved move or a resume minted a new NFT), rewrite that record.
// Best-effort: a failure is logged and the keeper carries on. Uses the owner's Sepolia key, which owns the resolver.
import "../net.js";
import { ethers } from "ethers";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { EnsV2 } from "./ensv2.js";
import { describeKeeper, type KeeperInfo } from "./records.js";

const here = dirname(fileURLToPath(import.meta.url));
const rpc = () => process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com";
let last: Record<string, string> = {};

export async function syncEnsPosition(name: string, position: string, chain: KeeperInfo["chain"], dex: string, log: (m: string) => void = console.log) {
  if (!name.endsWith(".eth") || !process.env.SEPOLIA_PRIVATE_KEY || last[name] === position) return;
  try {
    const client = createPublicClient({ chain: sepolia, transport: http(rpc()) });
    const onEns = await client.getEnsText({ name: normalize(name), key: "blackbox.position" });
    if (onEns === position) { last[name] = position; return; }
    const { resolver } = JSON.parse(readFileSync(resolve(here, "../../../docs/ens.json"), "utf8"));
    const wallet = new ethers.Wallet(process.env.SEPOLIA_PRIVATE_KEY, new ethers.JsonRpcProvider(rpc(), 11155111, { staticNetwork: true }));
    const tx = await new EnsV2(wallet).setRecords(resolver, name, { "blackbox.position": position, description: describeKeeper(chain, dex, position) });
    last[name] = position;
    log(`ENS ${name}: blackbox.position ${onEns ?? "(none)"} -> ${position}: https://sepolia.etherscan.io/tx/${tx}`);
  } catch (e: any) { log(`ENS update for ${name} failed: ${e.shortMessage ?? e.message}`); }
}
