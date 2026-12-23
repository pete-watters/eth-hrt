import { decodeAbiParameters, parseAbiParameters, type Hex } from "viem";
import { isUniswapPool } from "./pools";
import { TOPICS } from "./topics";
import type {
  DecodedApproval,
  DecodedSafeEvent,
  DecodedSwap,
  DecodedTransfer,
  LogInput,
  TokenInfo,
} from "./types";

export interface DecodedLogs {
  transfers: DecodedTransfer[];
  approvals: DecodedApproval[];
  swaps: DecodedSwap[];
  safeEvents: DecodedSafeEvent[];
  // Logs whose first topic matched a known event but whose topics or data did
  // not fit it. They are left out of the lists above.
  malformed: number;
}

const TOPIC_LENGTH = 66;
const WORD_HEX_LENGTH = 64;

class MalformedLogError extends Error {}

function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function requireTopic(log: LogInput, index: number): Hex {
  const topic = log.topics[index];
  if (topic === undefined || topic.length !== TOPIC_LENGTH) {
    throw new MalformedLogError(`topic ${index} is missing`);
  }
  return topic;
}

function topicAddress(log: LogInput, index: number): `0x${string}` {
  return `0x${requireTopic(log, index).slice(26)}`;
}

function firstWord(data: Hex): Hex | undefined {
  if (data.length < 2 + WORD_HEX_LENGTH) return undefined;
  return `0x${data.slice(2, 2 + WORD_HEX_LENGTH)}`;
}

function tokenFor(log: LogInput, tokens: ReadonlyMap<string, TokenInfo>): TokenInfo {
  return tokens.get(log.address.toLowerCase()) ?? { address: log.address };
}

function decodeTransfer(log: LogInput, tokens: ReadonlyMap<string, TokenInfo>): DecodedTransfer {
  const token = tokenFor(log, tokens);
  const from = topicAddress(log, 1);
  const to = topicAddress(log, 2);
  // ERC721 Transfer has 4 topics (from, to, tokenId all indexed), ERC20 has 3.
  if (log.topics.length === 4) {
    return { token, from, to, amount: 1n, tokenId: BigInt(requireTopic(log, 3)) };
  }
  if (log.topics.length !== 3) throw new MalformedLogError("Transfer needs 3 or 4 topics");
  const [amount] = decodeAbiParameters(parseAbiParameters("uint256"), log.data);
  return { token, from, to, amount };
}

function decodeApproval(log: LogInput, tokens: ReadonlyMap<string, TokenInfo>): DecodedApproval {
  const token = tokenFor(log, tokens);
  const owner = topicAddress(log, 1);
  const spender = topicAddress(log, 2);
  // ERC721 Approval indexes the tokenId as a 4th topic; ERC20 carries amount in data.
  if (log.topics.length === 4) {
    return { token, owner, spender, tokenId: BigInt(requireTopic(log, 3)), standard: "ERC721" };
  }
  if (log.topics.length !== 3) throw new MalformedLogError("Approval needs 3 or 4 topics");
  const [amount] = decodeAbiParameters(parseAbiParameters("uint256"), log.data);
  return { token, owner, spender, amount, standard: "ERC20" };
}

function decodeApprovalForAll(
  log: LogInput,
  tokens: ReadonlyMap<string, TokenInfo>,
): DecodedApproval {
  const [approved] = decodeAbiParameters(parseAbiParameters("bool"), log.data);
  return {
    token: tokenFor(log, tokens),
    owner: topicAddress(log, 1),
    spender: topicAddress(log, 2),
    all: approved,
    standard: "ERC721",
  };
}

function decodeV2Swap(log: LogInput): DecodedSwap {
  const [amount0In, amount1In, amount0Out, amount1Out] = decodeAbiParameters(
    parseAbiParameters("uint256, uint256, uint256, uint256"),
    log.data,
  );
  return {
    pool: log.address,
    protocol: "Uniswap V2",
    verifiedPool: false,
    recipient: topicAddress(log, 2),
    amountIn: amount0In > 0n ? amount0In : amount1In,
    amountOut: amount0Out > 0n ? amount0Out : amount1Out,
  };
}

function decodeV3Swap(log: LogInput): DecodedSwap {
  const [amount0, amount1] = decodeAbiParameters(
    parseAbiParameters("int256, int256, uint160, uint128, int24"),
    log.data,
  );
  const [amountIn, amountOut] = amount0 > 0n ? [amount0, -amount1] : [amount1, -amount0];
  return {
    pool: log.address,
    protocol: "Uniswap V3",
    verifiedPool: false,
    recipient: topicAddress(log, 2),
    amountIn,
    amountOut,
  };
}

function decodeSafeEvent(log: LogInput, topic0: Hex): DecodedSafeEvent | undefined {
  if (topic0 === TOPICS.SafeApproveHash) {
    return {
      safe: log.address,
      kind: "ApproveHash",
      safeTxHash: requireTopic(log, 1),
      signer: topicAddress(log, 2),
    };
  }
  if (topic0 === TOPICS.SafeSignMsg) {
    return { safe: log.address, kind: "SignMsg", safeTxHash: requireTopic(log, 1) };
  }
  if (topic0 === TOPICS.SafeExecutionSuccess || topic0 === TOPICS.SafeExecutionFailure) {
    // Safe 1.4 indexes the hash. Earlier versions put it first in the data.
    return {
      safe: log.address,
      kind: topic0 === TOPICS.SafeExecutionSuccess ? "ExecutionSuccess" : "ExecutionFailure",
      safeTxHash: log.topics[1] ?? firstWord(log.data),
    };
  }
  return undefined;
}

function decodeOne(
  log: LogInput,
  tokens: ReadonlyMap<string, TokenInfo>,
  txTo: `0x${string}` | null,
  out: DecodedLogs,
): void {
  const topic0 = log.topics[0];
  if (topic0 === undefined) return;

  if (topic0 === TOPICS.Transfer) {
    out.transfers.push(decodeTransfer(log, tokens));
  } else if (topic0 === TOPICS.Approval) {
    out.approvals.push(decodeApproval(log, tokens));
  } else if (topic0 === TOPICS.ApprovalForAll) {
    out.approvals.push(decodeApprovalForAll(log, tokens));
  } else if (topic0 === TOPICS.UniswapV2Swap) {
    out.swaps.push(decodeV2Swap(log));
  } else if (topic0 === TOPICS.UniswapV3Swap) {
    out.swaps.push(decodeV3Swap(log));
  } else {
    // Any contract can emit an event with a Safe's signature. A Safe
    // transaction is sent to the Safe itself, so only the contract the
    // transaction called is taken at its word.
    if (txTo === null || !sameAddress(log.address, txTo)) return;
    const event = decodeSafeEvent(log, topic0);
    if (event !== undefined) out.safeEvents.push(event);
  }
}

// Decodes each log on its own. A log that matches a known event signature but
// does not fit its layout is counted and skipped, so one odd log never stops
// the rest of the transaction being read.
export function decodeLogs(
  logs: readonly LogInput[],
  tokens: ReadonlyMap<string, TokenInfo>,
  txTo: `0x${string}` | null,
): DecodedLogs {
  const out: DecodedLogs = { transfers: [], approvals: [], swaps: [], safeEvents: [], malformed: 0 };
  for (const log of logs) {
    try {
      decodeOne(log, tokens, txTo, out);
    } catch {
      out.malformed += 1;
    }
  }
  for (const swap of out.swaps) {
    swap.verifiedPool = isUniswapPool(swap.protocol, swap.pool, out.transfers);
  }
  return out;
}
