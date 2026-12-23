import { ethClient } from "../viem";
import { decodeReceipt } from "./decode";
import { loadTokenInfos } from "./erc20-meta";
import { TOPICS } from "./topics";
import type { DecodedTx, LogInput } from "./types";

// One request decodes at most this many logs and looks up at most this many
// token contracts, so a transaction built with thousands of logs cannot turn
// one page view into thousands of upstream calls. The summary says when a
// limit was reached.
export const MAX_LOGS = 400;
export const MAX_TOKEN_LOOKUPS = 25;

const TOKEN_TOPICS: readonly string[] = [TOPICS.Transfer, TOPICS.Approval, TOPICS.ApprovalForAll];

// The contracts that emitted a token event, in log order, without repeats.
export function tokenAddresses(logs: readonly LogInput[]): `0x${string}`[] {
  const seen = new Map<string, `0x${string}`>();
  for (const log of logs) {
    const topic0 = log.topics[0];
    if (topic0 !== undefined && TOKEN_TOPICS.includes(topic0)) {
      const key = log.address.toLowerCase();
      if (!seen.has(key)) seen.set(key, log.address);
    }
  }
  return [...seen.values()];
}

export async function decodeTx(hash: `0x${string}`): Promise<DecodedTx> {
  const [tx, receipt] = await Promise.all([
    ethClient.getTransaction({ hash }),
    ethClient.getTransactionReceipt({ hash }),
  ]);

  let blockTimestamp: bigint | undefined;
  try {
    const block = await ethClient.getBlock({ blockNumber: receipt.blockNumber });
    blockTimestamp = block.timestamp;
  } catch {
    blockTimestamp = undefined;
  }

  const { logs: allLogs, ...receiptWithoutLogs } = receipt;
  const logs = allLogs.slice(0, MAX_LOGS);
  const tokens = tokenAddresses(logs);
  const tokenMeta = await loadTokenInfos(tokens.slice(0, MAX_TOKEN_LOOKUPS));

  const decoded = decodeReceipt(
    {
      hash,
      from: tx.from,
      to: tx.to,
      value: tx.value,
      status: receipt.status,
      blockNumber: receipt.blockNumber,
      blockTimestamp,
      gasUsed: receipt.gasUsed,
      effectiveGasPrice: receipt.effectiveGasPrice,
      logs,
      logsTotal: allLogs.length,
      tokensTotal: tokens.length,
    },
    tokenMeta,
  );

  return {
    ...decoded,
    raw: { transaction: tx, receipt: receiptWithoutLogs, logs },
  };
}
