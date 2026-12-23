import { formatAmount, formatEth, shortAddr, tokenLabel } from "./format";
import type {
  DecodedApproval,
  DecodedSafeEvent,
  DecodedSwap,
  DecodedTransfer,
  TokenInfo,
  TxKind,
} from "./types";

const MAX_UINT256 = (1n << 256n) - 1n;

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

// How many other transfers or approvals a summary spells out. The rest are
// counted, never dropped.
const MAX_LISTED = 3;

export interface ClassifyInput {
  transfers: readonly DecodedTransfer[];
  approvals: readonly DecodedApproval[];
  swaps: readonly DecodedSwap[];
  safeEvents: readonly DecodedSafeEvent[];
  value: bigint;
  to: `0x${string}` | null;
  status: "success" | "reverted";
}

export interface DescribeInput {
  kind: TxKind;
  from: `0x${string}`;
  to: `0x${string}` | null;
  value: bigint;
  transfers: readonly DecodedTransfer[];
  approvals: readonly DecodedApproval[];
  swaps: readonly DecodedSwap[];
  safeEvents: readonly DecodedSafeEvent[];
}

interface Description {
  headline: string;
  summary: string;
}

// What the lead sentence of a summary already says, so the rest can be added.
interface Lead extends Description {
  namedTransfers: readonly DecodedTransfer[];
  namedApprovals: readonly DecodedApproval[];
}

function isExecution(event: DecodedSafeEvent): boolean {
  return event.kind === "ExecutionSuccess" || event.kind === "ExecutionFailure";
}

function swapKind(swap: DecodedSwap): TxKind {
  if (!swap.verifiedPool) return "unverified-swap";
  return swap.protocol === "Uniswap V2" ? "uniswap-v2-swap" : "uniswap-v3-swap";
}

function singleTransferKind(transfer: DecodedTransfer): TxKind {
  if (transfer.tokenId === undefined) return "erc20-transfer";
  return transfer.from.toLowerCase() === ZERO_ADDR ? "erc721-mint" : "erc721-transfer";
}

export function classify(args: ClassifyInput): TxKind {
  const { transfers, approvals, swaps, safeEvents, value, to, status } = args;

  if (status === "reverted") return "failed";
  if (!to) return "contract-creation";

  if (safeEvents.length > 0) {
    return safeEvents.some(isExecution) ? "safe-execution" : "safe-confirmation";
  }

  const [firstSwap] = swaps;
  if (firstSwap !== undefined) return swapKind(firstSwap);

  const [firstTransfer] = transfers;
  if (firstTransfer !== undefined && transfers.length === 1) return singleTransferKind(firstTransfer);

  const [firstApproval] = approvals;
  if (transfers.length === 0 && firstApproval !== undefined) {
    return firstApproval.standard === "ERC721" ? "erc721-approval" : "erc20-approval";
  }

  if (transfers.length === 0 && value > 0n) return "eth-transfer";

  return "contract-call";
}

// An amount of a token. When the token's decimals are unknown the number
// cannot be scaled, so it is given as the raw integer and marked as such.
function tokenAmount(amount: bigint, token: TokenInfo): string {
  if (token.decimals === undefined) {
    return `${amount.toString()} raw units of ${tokenLabel(token)}`;
  }
  return `${formatAmount(amount, token.decimals)} ${tokenLabel(token)}`;
}

function transferLine(t: DecodedTransfer): string {
  if (t.tokenId !== undefined) {
    return `${tokenLabel(t.token)} #${t.tokenId.toString()}`;
  }
  return tokenAmount(t.amount, t.token);
}

function transferSentence(t: DecodedTransfer): string {
  return `${shortAddr(t.from)} sent ${transferLine(t)} to ${shortAddr(t.to)}`;
}

function approvalSentence(a: DecodedApproval): string {
  const owner = shortAddr(a.owner);
  const spender = shortAddr(a.spender);
  const token = tokenLabel(a.token);
  if (a.all !== undefined) {
    return a.all
      ? `${owner} approved ${spender} as operator for all ${token} tokens`
      : `${owner} revoked ${spender} as operator for ${token}`;
  }
  if (a.standard === "ERC721") {
    return `${owner} approved ${spender} to transfer ${token} #${a.tokenId?.toString() ?? "?"}`;
  }
  if (a.amount === 0n) return `${owner} revoked ${spender}'s allowance for ${token}`;
  if (a.amount !== undefined && a.amount >= MAX_UINT256) {
    return `${owner} approved ${spender} to spend unlimited ${token}`;
  }
  return `${owner} approved ${spender} to spend ${tokenAmount(a.amount ?? 0n, a.token)}`;
}

function listed(label: string, sentences: readonly string[]): string {
  if (sentences.length === 0) return "";
  const shown = sentences.slice(0, MAX_LISTED).join("; ");
  const hidden = sentences.length - MAX_LISTED;
  const more = hidden > 0 ? `; and ${hidden} more` : "";
  return ` ${label}: ${shown}${more}.`;
}

function swapLeg(
  amount: bigint | undefined,
  leg: DecodedTransfer | undefined,
): string {
  if (leg === undefined) return amount?.toString() ?? "?";
  return tokenAmount(amount ?? 0n, leg.token);
}

function inferSwapToken(
  transfers: readonly DecodedTransfer[],
  swap: DecodedSwap,
  side: "in" | "out",
): DecodedTransfer | undefined {
  // Tokens transferred to/from the pool indicate the swap legs.
  const target = swap.pool.toLowerCase();
  if (side === "in") {
    return transfers.find(
      (t) => t.to.toLowerCase() === target && (swap.amountIn ? t.amount === swap.amountIn : true),
    );
  }
  return transfers.find(
    (t) => t.from.toLowerCase() === target && (swap.amountOut ? t.amount === swap.amountOut : true),
  );
}

function describeSwap(args: DescribeInput, swap: DecodedSwap): Lead {
  const inLeg = inferSwapToken(args.transfers, swap, "in");
  const outLeg = inferSwapToken(args.transfers, swap, "out");
  const hops = args.swaps.length > 1 ? ` across ${args.swaps.length} hops` : "";
  const swapped = `${shortAddr(args.from)} swapped ${swapLeg(swap.amountIn, inLeg)} for ${swapLeg(swap.amountOut, outLeg)}${hops}`;
  const named = [inLeg, outLeg].filter((leg) => leg !== undefined);
  if (swap.verifiedPool) {
    return {
      headline: `${swap.protocol} swap`,
      summary: `${swapped}.`,
      namedTransfers: named,
      namedApprovals: [],
    };
  }
  return {
    headline: "Token swap on an unverified pool",
    summary: `${swapped} on ${shortAddr(swap.pool)}. That contract emits ${swap.protocol} swap events but is not the ${swap.protocol} pool for these tokens.`,
    namedTransfers: named,
    namedApprovals: [],
  };
}

function describeSafe(args: DescribeInput, events: readonly DecodedSafeEvent[]): Lead | undefined {
  const event = events.find(isExecution) ?? events[0];
  if (event === undefined) return undefined;
  const txHash = shortAddr(event.safeTxHash ?? "0x");
  if (!isExecution(event)) {
    return {
      headline: "Safe transaction approval",
      summary: `${shortAddr(event.signer ?? args.from)} approved Safe tx ${txHash} on Safe ${shortAddr(event.safe)}.`,
      namedTransfers: [],
      namedApprovals: [],
    };
  }
  const failed = event.kind === "ExecutionFailure";
  return {
    headline: `Safe ${failed ? "execution failure" : "execution"}`,
    summary: `Safe ${shortAddr(event.safe)} ${failed ? "failed to execute" : "executed"} tx ${txHash}.`,
    namedTransfers: [],
    namedApprovals: [],
  };
}

function describeSingleTransfer(kind: TxKind, t: DecodedTransfer): Lead {
  const token = tokenLabel(t.token);
  const minted = kind === "erc721-mint";
  return {
    headline: `${token} ${minted ? "mint" : "transfer"}`,
    summary: minted
      ? `${shortAddr(t.to)} minted ${transferLine(t)}.`
      : `${transferSentence(t)}.`,
    namedTransfers: [t],
    namedApprovals: [],
  };
}

function describeApproval(a: DecodedApproval): Lead {
  const token = tokenLabel(a.token);
  let what = "approval";
  if (a.all !== undefined) what = "operator approval";
  else if (a.standard === "ERC20" && a.amount === 0n) what = "approval revoked";
  return {
    headline: `${token} ${what}`,
    summary: `${approvalSentence(a)}.`,
    namedTransfers: [],
    namedApprovals: [a],
  };
}

function describeFallback(args: DescribeInput): Lead {
  const called = `${shortAddr(args.from)} called ${shortAddr(args.to ?? "0x")}.`;
  const moved = args.transfers.length > 0 || args.approvals.length > 0;
  return {
    headline: moved ? "Contract interaction" : "Contract call",
    summary: called,
    namedTransfers: [],
    namedApprovals: [],
  };
}

function lead(args: DescribeInput): Lead {
  const { kind, from, to, value, transfers, approvals, swaps, safeEvents } = args;
  const none = { namedTransfers: [], namedApprovals: [] };
  const [transfer] = transfers;
  const [approval] = approvals;
  const [swap] = swaps;
  switch (kind) {
    case "eth-transfer":
      return {
        headline: "ETH transfer",
        summary: `${shortAddr(from)} sent ${formatEth(value)} ETH to ${shortAddr(to ?? "0x")}.`,
        ...none,
      };
    case "erc20-transfer":
    case "erc721-mint":
    case "erc721-transfer":
      return transfer ? describeSingleTransfer(kind, transfer) : describeFallback(args);
    case "erc20-approval":
    case "erc721-approval":
      return approval ? describeApproval(approval) : describeFallback(args);
    case "uniswap-v2-swap":
    case "uniswap-v3-swap":
    case "unverified-swap":
      return swap ? describeSwap(args, swap) : describeFallback(args);
    case "safe-confirmation":
    case "safe-execution":
      return describeSafe(args, safeEvents) ?? describeFallback(args);
    case "contract-creation":
      return {
        headline: "Contract creation",
        summary: `${shortAddr(from)} deployed a new contract.`,
        ...none,
      };
    case "failed":
      return {
        headline: "Reverted transaction",
        summary: `Tx from ${shortAddr(from)} to ${shortAddr(to ?? "0x")} reverted.`,
        ...none,
      };
    case "contract-call":
      return describeFallback(args);
  }
}

// Builds the headline and the summary. Whatever kind the transaction is given,
// every token transfer and approval in its logs is either named in the lead
// sentence or listed after it, so no single event can hide the rest.
export function describe(args: DescribeInput): Description {
  const { headline, summary, namedTransfers, namedApprovals } = lead(args);
  const otherTransfers = args.transfers.filter((t) => !namedTransfers.includes(t));
  const otherApprovals = args.approvals.filter((a) => !namedApprovals.includes(a));
  const transfersLabel = namedTransfers.length > 0 ? "Other token transfers" : "Token transfers";
  const approvalsLabel = namedApprovals.length > 0 ? "Other approvals" : "Approvals";
  return {
    headline,
    summary:
      summary +
      listed(transfersLabel, otherTransfers.map(transferSentence)) +
      listed(approvalsLabel, otherApprovals.map(approvalSentence)),
  };
}
