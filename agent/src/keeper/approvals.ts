// Owner-only approvals: the owner signs a plain-text approval (EIP-191 personal_sign) in their wallet; the keeper
// acts only if the signature recovers the owner's EVM address. The text names the decision, action, position, agent
// and HCS topic, so a signature can't be replayed for another decision (and decisions expire after 10 minutes anyway).
import { ethers } from "ethers";

export interface ApprovalFields { decisionId: string; action: string; tokenSN: string; agent: string; topicId: string }

export function approvalMessage(f: ApprovalFields): string {
  return [
    "Rangekeeper owner approval",
    `I approve decision ${f.decisionId}: ${f.action} on position #${f.tokenSN}`,
    `Keeper: ${f.agent}`,
    `Decision log: HCS topic ${f.topicId} (Hedera testnet)`,
  ].join("\n");
}

/** Returns the recovered signer if it is the owner; throws otherwise. */
export function verifyApproval(f: ApprovalFields, signature: string, ownerEvm: string): string {
  let signer: string;
  try { signer = ethers.verifyMessage(approvalMessage(f), signature); } catch { throw new Error("signature is not valid"); }
  if (signer.toLowerCase() !== ownerEvm.toLowerCase()) throw new Error(`signed by ${signer}, not the owner ${ownerEvm}`);
  return signer;
}
