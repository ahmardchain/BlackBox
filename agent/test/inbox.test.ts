import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { evmApprovalTx } from "../src/keeper/inbox.js";
import { approvalMessage } from "../src/keeper/approvals.js";

const owner = "0x5Fd947F862829B993b5C32A8C90A9587F72b3bEe";
const msg = approvalMessage({ decisionId: "abc12345", action: "EXIT", tokenSN: "235353", agent: "keeper2.blackbox.eth", topicId: "0.0.11735558" });
const data = ethers.hexlify(ethers.toUtf8Bytes(msg));

function fake(txs: Record<number, { hash: string; from: string; data: string }[]>, failed: string[] = []) {
  return {
    getBlock: async (n: number) => ({ timestamp: 1000 + n, prefetchedTransactions: txs[n] ?? [] }),
    getTransactionReceipt: async (h: string) => ({ status: failed.includes(h) ? 0 : 1 }),
  } as unknown as ethers.JsonRpcProvider;
}

describe("approval inbox (EVM)", () => {
  it("finds the owner's tx carrying the exact approval text", async () => {
    const p = fake({ 11: [{ hash: "0xaa", from: owner.toLowerCase(), data }] });
    expect(await evmApprovalTx(p, owner, 10, 12, msg)).toEqual({ hash: "0xaa", from: owner.toLowerCase(), at: 1011 });
  });
  it("ignores other senders, other text and failed txs", async () => {
    const other = ethers.hexlify(ethers.toUtf8Bytes(msg.replace("EXIT", "WIDEN")));
    const p = fake({
      10: [{ hash: "0x01", from: "0x0000000000000000000000000000000000000001", data }],
      11: [{ hash: "0x02", from: owner, data: other }],
      12: [{ hash: "0x03", from: owner, data }],
    }, ["0x03"]);
    expect(await evmApprovalTx(p, owner, 10, 12, msg)).toBeNull();
  });
});
