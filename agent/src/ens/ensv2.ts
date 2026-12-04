// ENSv2 on Sepolia: per-account Permissioned Resolver (via VerifiableFactory) + .eth registration through the ENSv2
// ETHRegistrar (commit-reveal, ERC20 payment). Keeper subnames are served as resolver records of the parent name
// (docs.ens.domains/ensv2/subnames "Subnames as Resolver Records"), resolved through the ENSv2 Universal Resolver.
// Addresses: docs.ens.domains/learn/deployments, "Sepolia (ENSv2)".
import "../net.js";
import { ethers } from "ethers";

export const ENSV2_SEPOLIA = {
  verifiableFactory: "0xda70306c98e97ece36f997a21368e53298572991",
  permissionedResolverImpl: "0x115eb53f0c60696633855f90b138178fb40b2b2c",
  ethRegistrar: "0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3",
  ethRegistry: "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4",
  universalResolver: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
  mockUsdc: "0x240b0316df57887dbbe58b586508b19e633a14aa",
};

const REGULAR_ROLE_BITS = [0n, 4n, 8n, 12n, 16n, 20n, 24n, 28n, 120n, 124n];
export const ALL_RESOLVER_ROLES = REGULAR_ROLE_BITS.reduce((acc, b) => acc | (1n << b) | (1n << (b + 128n)), 0n);
export const ROLE_SET_TEXT = 1n << 4n;

export const RESOLVER_ABI = [
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)",
  "function setText(bytes name, string key, string value)",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function grantSetterRoles(bytes setter, address account)",
  "function grantRootRoles(uint256 roleBitmap, address account)",
  "function multicall(bytes[] calls) returns (bytes[] results)",
];
const FACTORY_ABI = ["function deployProxy(address implementation, uint256 salt, bytes data) returns (address)"];
const REGISTRAR_ABI = [
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256 tokenId)",
];
const ERC20_ABI = ["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"];

export function resolverSalt(owner: string, version = 0n): bigint {
  return BigInt(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "address", "uint256"], [ethers.id("OwnedResolver"), owner, version])));
}

export class EnsV2 {
  constructor(readonly wallet: ethers.Wallet, readonly a = ENSV2_SEPOLIA) {}

  /** Deploy (or reuse) this account's Permissioned Resolver; returns its address. */
  async deployResolver(version = 0n): Promise<{ address: string; tx?: string }> {
    const f = new ethers.Contract(this.a.verifiableFactory, FACTORY_ABI, this.wallet);
    const init = new ethers.Interface(RESOLVER_ABI).encodeFunctionData("initialize", [[{ account: this.wallet.address, roleBitmap: ALL_RESOLVER_ROLES }], []]);
    const salt = resolverSalt(this.wallet.address, version);
    try {
      const predicted: string = await f.deployProxy.staticCall(this.a.permissionedResolverImpl, salt, init);
      const tx = await f.deployProxy(this.a.permissionedResolverImpl, salt, init);
      await tx.wait();
      return { address: predicted, tx: tx.hash };
    } catch (e: any) {
      throw new Error(`Resolver deploy failed (already deployed for this salt? bump version): ${e.shortMessage ?? e.message}`);
    }
  }

  async register(label: string, resolver: string, durationSec = 31_536_000n, log = console.log) {
    const r = new ethers.Contract(this.a.ethRegistrar, REGISTRAR_ABI, this.wallet);
    if (!(await r.isAvailable(label))) throw new Error(`${label}.eth is not available on Sepolia ENSv2`);
    const usdc = new ethers.Contract(this.a.mockUsdc, ERC20_ABI, this.wallet);
    const { base, premium } = await r.getRegisterPrice(label, durationSec, this.a.mockUsdc);
    const cost = base + premium;
    const txs: Record<string, string> = {};
    if ((await usdc.balanceOf(this.wallet.address)) < cost) { const t = await usdc.mint(this.wallet.address, cost * 2n); await t.wait(); txs.mintMockUsdc = t.hash; }
    const ap = await usdc.approve(this.a.ethRegistrar, cost); await ap.wait(); txs.approve = ap.hash;
    const secret = ethers.hexlify(ethers.randomBytes(32));
    const commitment = await r.makeCommitment(label, this.wallet.address, secret, ethers.ZeroAddress, resolver, durationSec, ethers.ZeroHash);
    const c = await r.commit(commitment); await c.wait(); txs.commit = c.hash;
    log(`  committed ${label}.eth, waiting 65s (MIN_COMMITMENT_AGE)…`);
    await new Promise((res) => setTimeout(res, 65_000));
    const reg = await r.register(label, this.wallet.address, secret, ethers.ZeroAddress, resolver, durationSec, this.a.mockUsdc, ethers.ZeroHash, { gasLimit: 1_500_000 });
    await reg.wait(); txs.register = reg.hash;
    return { costMockUsdc: cost, txs };
  }

  /** Write text (and optional ETH address) records for a full name in our resolver, in one multicall. */
  async setRecords(resolver: string, name: string, texts: Record<string, string>, ethAddr?: string) {
    const res = new ethers.Contract(resolver, RESOLVER_ABI, this.wallet);
    const dns = ethers.dnsEncode(name);
    const calls = Object.entries(texts).map(([k, v]) => res.interface.encodeFunctionData("setText", [dns, k, v]));
    if (ethAddr) calls.push(res.interface.encodeFunctionData("setAddress", [dns, 60, ethAddr]));
    const tx = await res.multicall(calls); await tx.wait();
    return tx.hash as string;
  }

  /** Let an agent key update ONE text key (e.g. its live status) across this resolver, and nothing else. */
  async delegateTextKey(resolver: string, key: string, agent: string) {
    const res = new ethers.Contract(resolver, RESOLVER_ABI, this.wallet);
    const setter = res.interface.encodeFunctionData("setText", ["0x", key, ""]);
    const tx = await res.grantSetterRoles(setter, agent); await tx.wait();
    return tx.hash as string;
  }
}
