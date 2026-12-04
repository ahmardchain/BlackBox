// Generates fresh TESTNET-ONLY wallets into ../.env (gitignored). Never overwrites existing keys.
import { Wallet } from "ethers";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");
const envPath = resolve(root, ".env");
let env = existsSync(envPath) ? readFileSync(envPath, "utf8") : readFileSync(resolve(root, ".env.example"), "utf8");

function fill(key: string): string {
  const m = env.match(new RegExp(`^${key}=(.*)$`, "m"));
  if (m && m[1].trim()) return new Wallet(m[1].trim()).address;
  const w = Wallet.createRandom();
  env = env.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${w.privateKey}`);
  return w.address;
}
const hedera = fill("HEDERA_PRIVATE_KEY");
const sepolia = fill("SEPOLIA_PRIVATE_KEY");
writeFileSync(envPath, env, { mode: 0o600 });
console.log("Hedera testnet EVM address :", hedera);
console.log("Sepolia address            :", sepolia);
