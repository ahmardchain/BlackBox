// Hedera entity ID <-> EVM "long-zero" address helpers.
export function idToEvm(id: string): string {
  const parts = id.split(".");
  if (parts.length !== 3) throw new Error(`Not a Hedera ID: ${id}`);
  return "0x" + BigInt(parts[2]).toString(16).padStart(40, "0");
}
export function evmToId(addr: string): string {
  return `0.0.${BigInt(addr).toString()}`;
}
