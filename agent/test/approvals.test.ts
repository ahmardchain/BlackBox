import { describe, it, expect } from "vitest";
import { ethers } from "ethers";
import { approvalMessage, verifyApproval } from "../src/keeper/approvals.js";

const f = { decisionId: "c4339f8b", action: "WIDEN", tokenSN: "520", agent: "keeper1.rangekeeper.eth", topicId: "0.0.11735558" };

describe("owner approvals", () => {
  it("accepts the owner's signature over the exact approval text", async () => {
    const owner = ethers.Wallet.createRandom();
    const sig = await owner.signMessage(approvalMessage(f));
    expect(verifyApproval(f, sig, owner.address)).toBe(owner.address);
  });
  it("rejects anyone else, and a signature reused for another decision", async () => {
    const owner = ethers.Wallet.createRandom(), other = ethers.Wallet.createRandom();
    expect(() => verifyApproval(f, "0xdead", owner.address)).toThrow("not valid");
    const otherSig = await other.signMessage(approvalMessage(f));
    expect(() => verifyApproval(f, otherSig, owner.address)).toThrow("not the owner");
    const sig = await owner.signMessage(approvalMessage(f));
    expect(() => verifyApproval({ ...f, decisionId: "ffffffff" }, sig, owner.address)).toThrow("not the owner");
  });
});
