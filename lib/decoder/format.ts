export function shortAddr(addr: string): string {
  if (!addr.startsWith("0x") || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatAmount(value: bigint, decimals = 18, maxFrac = 6): string {
  if (value === 0n) return "0";
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (frac === 0n) return `${negative ? "-" : ""}${grouped}`;
  let fracStr = frac.toString().padStart(decimals, "0").slice(0, maxFrac);
  fracStr = fracStr.replace(/0+$/, "");
  return `${negative ? "-" : ""}${grouped}${fracStr ? `.${fracStr}` : ""}`;
}

export function formatGwei(wei: bigint): string {
  return formatAmount(wei, 9, 4);
}

export function formatEth(wei: bigint): string {
  return formatAmount(wei, 18, 6);
}

const MAX_SYMBOL_LENGTH = 20;
const MAX_NAME_LENGTH = 64;

// A token contract writes its own symbol, so it is untrusted text. Keep
// letters, digits and the few marks real symbols use. That drops spaces,
// brackets, control characters and the invisible direction overrides, so a
// symbol cannot pose as an address or as part of the sentence around it.
export function cleanSymbol(raw: string): string | undefined {
  const cleaned = raw.replace(/[^\p{L}\p{N}.$_+-]/gu, "").slice(0, MAX_SYMBOL_LENGTH);
  return cleaned === "" ? undefined : cleaned;
}

export function cleanName(raw: string): string | undefined {
  const cleaned = raw
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned === "" ? undefined : cleaned;
}

// The label for a token in a sentence. A symbol from the built-in list stands
// alone. Any other symbol gets the contract address beside it.
export function tokenLabel(token: { address: string; symbol?: string; verified?: boolean }): string {
  if (token.symbol === undefined) return shortAddr(token.address);
  if (token.verified === true) return token.symbol;
  return `${token.symbol} (${shortAddr(token.address)})`;
}
