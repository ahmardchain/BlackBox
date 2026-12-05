// On-chain approval inbox. The owner approves a pending decision from any browser by sending a 0-value transaction
// from the owner wallet to itself whose calldata is the exact approval text (approvals.ts). The chain has already
// checked the owner's signature, the text names the decision, action, position, agent and log topic, and the approval
// gets a public tx link. The keeper looks for such a transaction while a request is open; nothing else can approve.
import { ethers } from "ethers";
import { MIRROR } from "../ens/records.js";

export interface InboxHit { hash: string; from: string; at: number }

const text = (hex: string | null | undefined) => {
  if (!hex || hex === "0x") return "";
  try { return ethers.toUtf8String(hex); } catch { return ""; }
};

/** Hedera testnet: the owner's EVM transactions since `since` (unix s), from the mirror node. */
export async function hederaApprovalTx(ownerEvm: string, since: number, message: string): Promise<InboxHit | null> {
  const url = `${MIRROR}/api/v1/contracts/results?from=${ownerEvm}&timestamp=gte:${since.toFixed(9)}&order=desc&limit=25`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`mirror node ${r.status}`);
  for (const x of (await r.json()).results ?? []) {
    if (x.result !== "SUCCESS" || text(x.function_parameters) !== message) continue;
    return { hash: x.hash, from: ownerEvm, at: Number(x.timestamp) };
  }
  return null;
}

/**
 * EVM chain (Sepolia): scan blocks [from, to] for a transaction from the owner whose input is the approval text.
 * Blocks are fetched with their transactions; at 12 s per block a 10-minute request window is about 50 blocks.
 */
export async function evmApprovalTx(provider: ethers.JsonRpcProvider, owner: string, from: number, to: number, message: string): Promise<InboxHit | null> {
  const want = ethers.hexlify(ethers.toUtf8Bytes(message)).toLowerCase();
  for (let n = to; n >= from; n--) {
    const b = await provider.getBlock(n, true);
    for (const tx of b?.prefetchedTransactions ?? []) {
      if (tx.from.toLowerCase() !== owner.toLowerCase() || tx.data.toLowerCase() !== want) continue;
      const rc = await provider.getTransactionReceipt(tx.hash);
      if (rc?.status === 1) return { hash: tx.hash, from: tx.from, at: b!.timestamp };
    }
  }
  return null;
}
