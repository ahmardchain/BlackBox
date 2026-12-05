// Owner tool: approve the Hedera keeper's open request the same way the dashboard does: a 0-value transaction from the
// owner wallet to itself carrying the exact approval text. The keeper's inbox finds it and runs the move.
//   npm run approve:onchain            (reads the open request from the keeper's control endpoint)
import { SaucerSwapV2, configFromEnv } from "../src/chains/hedera/saucerswap.js";
import { ethers } from "ethers";
const url = process.env.RK_KEEPER_URL ?? "http://localhost:8787";
const { pending: p } = await (await fetch(`${url}/status`)).json();
if (!p) throw new Error("no open request");
if (Date.now() / 1000 > p.expiresAt) throw new Error(`request ${p.decisionId} expired`);
const ss = new SaucerSwapV2(configFromEnv(), process.env.HEDERA_PRIVATE_KEY!);
const w = new ethers.Wallet(process.env.HEDERA_PRIVATE_KEY!, ss.provider);
console.log(`approving ${p.decisionId}: ${p.action} on position #${p.tokenSN}\n---\n${p.message}\n---`);
const tx = await w.sendTransaction({ to: w.address, value: 0, data: ethers.hexlify(ethers.toUtf8Bytes(p.message)), gasLimit: 60_000 });
const rc = await tx.wait();
console.log(`status ${rc?.status}: https://hashscan.io/testnet/transaction/${tx.hash}`);
process.exit(0);
