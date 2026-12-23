import { cleanName, cleanSymbol } from "./format";
import { knownToken } from "./known-tokens";
import type { TokenInfo } from "./types";

export interface TokenClaims {
  name?: string;
  symbol?: string;
  decimals?: number;
}

// Shapes what a token contract says about itself. The symbol and name are
// untrusted text, so they are cleaned. A token on the built-in list keeps the
// list's symbol and decimals and is marked verified.
export function toTokenInfo(
  address: `0x${string}`,
  claimed: TokenClaims,
): TokenInfo {
  const known = knownToken(address);
  if (known !== undefined) {
    return {
      address,
      name: claimed.name === undefined ? undefined : cleanName(claimed.name),
      symbol: known.symbol,
      decimals: known.decimals,
      verified: true,
    };
  }
  const decimals = claimed.decimals;
  return {
    address,
    name: claimed.name === undefined ? undefined : cleanName(claimed.name),
    symbol: claimed.symbol === undefined ? undefined : cleanSymbol(claimed.symbol),
    decimals:
      decimals !== undefined && Number.isInteger(decimals) && decimals >= 0 && decimals <= 77
        ? decimals
        : undefined,
    verified: false,
  };
}
