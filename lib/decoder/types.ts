import type { Hex, TransactionReceipt, Transaction, Log } from "viem";

export type TxKind =
  | "eth-transfer"
  | "erc20-transfer"
  | "erc20-approval"
  | "erc721-approval"
  | "erc721-mint"
  | "erc721-transfer"
  | "uniswap-v2-swap"
  | "uniswap-v3-swap"
  | "unverified-swap"
  | "safe-confirmation"
  | "safe-execution"
  | "contract-creation"
  | "contract-call"
  | "failed";

export interface TokenInfo {
  address: `0x${string}`;
  name?: string;
  symbol?: string;
  decimals?: number;
  // True only when the address is on the built-in list in known-tokens.ts.
  // Any other symbol is the token contract's own claim.
  verified?: boolean;
}

export interface DecodedTransfer {
  token: TokenInfo;
  from: `0x${string}`;
  to: `0x${string}`;
  amount: bigint;
  tokenId?: bigint;
}

export interface DecodedSwap {
  pool: `0x${string}`;
  protocol: "Uniswap V2" | "Uniswap V3";
  // True when the pool address is the one the Uniswap factory derives for the
  // two tokens that moved through it. Forks and imitations emit the same event.
  verifiedPool: boolean;
  tokenIn?: TokenInfo;
  tokenOut?: TokenInfo;
  amountIn?: bigint;
  amountOut?: bigint;
  recipient: `0x${string}`;
}

export interface DecodedApproval {
  token: TokenInfo;
  owner: `0x${string}`;
  spender: `0x${string}`;
  // ERC20: amount approved. ERC721: a single tokenId. ApprovalForAll: undefined + all=true.
  amount?: bigint;
  tokenId?: bigint;
  all?: boolean;
  standard: "ERC20" | "ERC721";
}

export interface DecodedSafeEvent {
  safe: `0x${string}`;
  signer?: `0x${string}`;
  safeTxHash?: Hex;
  kind: "ApproveHash" | "SignMsg" | "ExecutionSuccess" | "ExecutionFailure";
}

export interface LogInput {
  address: `0x${string}`;
  topics: readonly Hex[];
  data: Hex;
}

export interface ReceiptInput {
  hash: `0x${string}`;
  from: `0x${string}`;
  to: `0x${string}` | null;
  value: bigint;
  status: "success" | "reverted";
  blockNumber: bigint;
  blockTimestamp?: bigint;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  logs: readonly LogInput[];
  // The number of logs in the receipt, when logs holds only the first of them.
  logsTotal?: number;
  // The number of token contracts in the logs, when tokens holds only some.
  tokensTotal?: number;
}

export interface DecodedSummary {
  hash: `0x${string}`;
  kind: TxKind;
  headline: string;
  summary: string;
  warnings: string[];
  from: `0x${string}`;
  to: `0x${string}` | null;
  value: bigint;
  status: "success" | "reverted";
  blockNumber: bigint;
  blockTimestamp?: bigint;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  transfers: DecodedTransfer[];
  approvals: DecodedApproval[];
  swaps: DecodedSwap[];
  safeEvents: DecodedSafeEvent[];
}

export interface DecodedTx extends DecodedSummary {
  raw: {
    transaction: Transaction;
    receipt: Omit<TransactionReceipt, "logs">;
    logs: Log[];
  };
}
