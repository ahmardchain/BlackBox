// S5: ENSv2 on Sepolia — register a parent name, give keeper1.<parent>.eth text records, resolve it from code.
import { save, load, log } from "./common.js";
import { ethers } from "ethers";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { EnsV2, ENSV2_SEPOLIA } from "../../src/ens/ensv2.js";
import { etherscanTx } from "../../src/chains/evm/uniswapv3.js";

const rpc = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new ethers.JsonRpcProvider(rpc, 11155111, { staticNetwork: true });
const wallet = new ethers.Wallet(process.env.SEPOLIA_PRIVATE_KEY!, provider);
const ens = new EnsV2(wallet);
const prev = load("s5-ens.json") ?? {};
const label = process.env.ENS_PARENT ?? prev.label ?? "rangekeeper";
const parent = `${label}.eth`, keeper = `keeper1.${parent}`;
log(`Sepolia ${wallet.address} balance ${ethers.formatEther(await provider.getBalance(wallet.address))} ETH`);

const resolver = prev.resolver ? { address: prev.resolver, tx: prev.resolverTx } : await ens.deployResolver();
log("✓ resolver", resolver.address, resolver.tx ? etherscanTx(resolver.tx) : "(reused)");
save("s5-ens.json", { ...prev, label, resolver: resolver.address, resolverTx: resolver.tx });

const reg = prev.registerTxs ? { txs: prev.registerTxs } : await ens.register(label, resolver.address, 31_536_000n, log);
log("✓ registered", parent, Object.entries(reg.txs).map(([k, v]) => `${k}: ${etherscanTx(v as string)}`).join(" | "));
save("s5-ens.json", { ...prev, label, resolver: resolver.address, resolverTx: resolver.tx, registerTxs: reg.txs });

const s1 = load("s1-saucerswap.json"), s3 = load("s3-hcs.json");
const recordsTx = await ens.setRecords(resolver.address, keeper, {
  description: "Rangekeeper keeper #1: manages one concentrated-liquidity position (spike record)",
  "rangekeeper.chain": "hedera-testnet",
  "rangekeeper.pool": s1?.poolId ?? "0.0.9283328",
  "rangekeeper.position": String(s1?.tokenSN ?? ""),
  "rangekeeper.owner": s1?.evm ?? wallet.address,
  "rangekeeper.hcsTopic": s3?.topicId ?? "",
  "rangekeeper.limits": JSON.stringify({ maxRebalancesPer24h: 3, minNetBenefitUsd: 0.5, askAboveUsd: 50 }),
}, wallet.address);
log("✓ records set", etherscanTx(recordsTx));

const client = createPublicClient({ chain: sepolia, transport: http(rpc) });
const name = normalize(keeper);
const got = {
  address: await client.getEnsAddress({ name }),
  chain: await client.getEnsText({ name, key: "rangekeeper.chain" }),
  pool: await client.getEnsText({ name, key: "rangekeeper.pool" }),
  hcsTopic: await client.getEnsText({ name, key: "rangekeeper.hcsTopic" }),
  limits: await client.getEnsText({ name, key: "rangekeeper.limits" }),
};
log("✓ resolved via ENSv2 Universal Resolver:", got);
save("s5-ens.json", { when: new Date().toISOString(), label, parent, keeper, resolver: resolver.address, resolverTx: resolver.tx,
  registerTxs: reg.txs, recordsTx, resolved: got, contracts: ENSV2_SEPOLIA });
