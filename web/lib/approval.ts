// The owner's approval text: the same words the keeper builds (agent/src/keeper/approvals.ts). The owner approves by
// sending this text as the calldata of a 0-value transaction to their own address; the keeper looks for exactly this.
import { stringToHex } from "viem";
import type { DecisionRecord } from "./feed";

export function approvalMessage(f: { decisionId: string; action: string; tokenSN: string; agent: string; topicId: string }) {
  return [
    "Blackbox owner approval",
    `I approve decision ${f.decisionId}: ${f.action} on position #${f.tokenSN}`,
    `Keeper: ${f.agent}`,
    `Decision log: HCS topic ${f.topicId} (Hedera testnet)`,
  ].join("\n");
}

export const approvalFor = (d: DecisionRecord, topicId: string) =>
  approvalMessage({ decisionId: d.id ?? "", action: d.act, tokenSN: d.pos, agent: d.agent, topicId });
export const asCalldata = (m: string) => stringToHex(m);

/** The approval tx hash a record cites, if the owner approved with a wallet transaction. */
export const approvalTx = (d: { approvedBy?: string }) => d.approvedBy?.match(/wallet tx (0x[0-9a-fA-F]{64})/)?.[1] ?? null;

/** The open approval request in a chain's records (newest first): asked < 10 min ago and not yet answered. */
export function openRequestIn(decisions: DecisionRecord[], now = Date.now() / 1000): DecisionRecord | null {
  const ask = decisions.find((d) => d.status === "awaiting-approval");
  if (!ask?.id || now - ask.at > 600) return null;
  return decisions.some((d) => d.id === ask.id && d.status !== "awaiting-approval") ? null : ask;
}
