import { classify, describe } from "./describe";
import { decodeLogs } from "./logs";
import type { DecodedSummary, ReceiptInput, TokenInfo } from "./types";

function plural(count: number, noun: string): string {
  return `${count.toLocaleString("en-GB")} ${noun}${count === 1 ? "" : "s"}`;
}

function warningsFor(
  input: ReceiptInput,
  tokensLoaded: number,
  malformed: number,
): string[] {
  const warnings: string[] = [];
  const logsTotal = input.logsTotal ?? input.logs.length;
  if (logsTotal > input.logs.length) {
    warnings.push(
      `Only the first ${plural(input.logs.length, "log")} of ${logsTotal.toLocaleString("en-GB")} were read. Later transfers and approvals are not shown.`,
    );
  }
  const tokensTotal = input.tokensTotal ?? tokensLoaded;
  if (tokensTotal > tokensLoaded) {
    warnings.push(
      `Token names were looked up for ${tokensLoaded} of ${plural(tokensTotal, "token contract")}. The rest are shown by address, with amounts in raw units.`,
    );
  }
  if (malformed > 0) {
    warnings.push(
      `${plural(malformed, "log")} matched a known event but could not be decoded, and ${malformed === 1 ? "was" : "were"} left out.`,
    );
  }
  return warnings;
}

// Turns a fetched transaction and its logs into the decoded summary. It makes
// no network calls, so the tests run it on recorded receipts.
export function decodeReceipt(
  input: ReceiptInput,
  tokens: ReadonlyMap<string, TokenInfo>,
): DecodedSummary {
  const { transfers, approvals, swaps, safeEvents, malformed } = decodeLogs(
    input.logs,
    tokens,
    input.to,
  );

  const kind = classify({
    transfers,
    approvals,
    swaps,
    safeEvents,
    value: input.value,
    to: input.to,
    status: input.status,
  });

  const { headline, summary } = describe({
    kind,
    from: input.from,
    to: input.to,
    value: input.value,
    transfers,
    approvals,
    swaps,
    safeEvents,
  });

  return {
    hash: input.hash,
    kind,
    headline,
    summary,
    warnings: warningsFor(input, tokens.size, malformed),
    from: input.from,
    to: input.to,
    value: input.value,
    status: input.status,
    blockNumber: input.blockNumber,
    blockTimestamp: input.blockTimestamp,
    gasUsed: input.gasUsed,
    effectiveGasPrice: input.effectiveGasPrice,
    transfers,
    approvals,
    swaps,
    safeEvents,
  };
}
