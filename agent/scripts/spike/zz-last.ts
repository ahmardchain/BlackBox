import { UniswapV3 } from "../../src/chains/evm/uniswapv3.js";
const u = new UniswapV3(process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com", process.env.SEPOLIA_PRIVATE_KEY);
const head = await u.provider.getBlockNumber();
for (let b = head; b > head - 40; b--) {
  const blk = await u.provider.getBlock(b, true);
  for (const tx of blk!.prefetchedTransactions) if (tx.from.toLowerCase() === u.me.toLowerCase()) {
    const r = await u.provider.getTransactionReceipt(tx.hash);
    console.log(b, tx.nonce, tx.hash, "to", tx.to, "status", r!.status, "gasLimit", tx.gasLimit.toString(), "gasUsed", r!.gasUsed.toString(), tx.data.slice(0, 10));
  }
}
for (const h of ["0x84cf3faed1bf7ecef55e9ef8bb7e80b65c34264201ca8a90a00316e845e2fe12"]) {
  const tx = await u.provider.getTransaction(h); const r = await u.provider.getTransactionReceipt(h);
  console.log("setup-revert", "gasLimit", tx!.gasLimit.toString(), "gasUsed", r!.gasUsed.toString());
}
