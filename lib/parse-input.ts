import { isHash } from "viem";

// Longer than any Etherscan transaction URL. Anything bigger is not parsed.
export const MAX_INPUT_LENGTH = 300;

const TX_HASH_IN_PATH = /\/tx\/(0x[0-9a-fA-F]{64})(?![0-9a-fA-F])/;

function asTxHash(value: string | null | undefined): `0x${string}` | null {
  return value !== null && value !== undefined && isHash(value) ? value : null;
}

function isEtherscanHost(hostname: string): boolean {
  return hostname === "etherscan.io" || hostname.endsWith(".etherscan.io");
}

// Reads a transaction hash from a hash or an Etherscan URL. The argument comes
// from the browser, so it may be any value, not only a string.
export function parseTxInput(input: unknown): `0x${string}` | null {
  if (typeof input !== "string" || input.length > MAX_INPUT_LENGTH) return null;
  const trimmed = input.trim();
  const bare = asTxHash(trimmed);
  if (bare) return bare;
  try {
    const url = new URL(trimmed);
    if (!isEtherscanHost(url.hostname)) return null;
    const fromPath = asTxHash(url.pathname.match(TX_HASH_IN_PATH)?.[1]);
    if (fromPath) return fromPath;
    return asTxHash(url.searchParams.get("txhash") || url.searchParams.get("hash"));
  } catch {
    return null;
  }
}
