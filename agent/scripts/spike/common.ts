import "../../src/net.js";
import { config } from "dotenv";
import { resolve } from "node:path";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
export const ROOT = resolve(import.meta.dirname, "../../..");
config({ path: resolve(ROOT, ".env"), quiet: true } as any);
export const OUT = resolve(ROOT, "spike/out");
export function save(name: string, data: unknown) {
  writeFileSync(resolve(OUT, name), JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
}
export function load<T = any>(name: string): T | undefined {
  const p = resolve(OUT, name);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined;
}
export const log = (...a: unknown[]) => console.log(...a.map((x) => (typeof x === "bigint" ? x.toString() : x)));
