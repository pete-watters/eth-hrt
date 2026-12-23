import type { Json } from "./serialize";

// The decoded transaction as the browser receives it: the server's DecodedTx
// after JSON, with every bigint as a decimal string.
export interface SerializedToken {
  address: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  verified?: boolean;
}

export interface SerializedTransfer {
  token: SerializedToken;
  from: string;
  to: string;
  amount: string;
  tokenId?: string;
}

export interface SerializedApproval {
  token: SerializedToken;
  owner: string;
  spender: string;
  amount?: string;
  tokenId?: string;
  all?: boolean;
  standard: "ERC20" | "ERC721";
}

export interface SerializedDecodedTx {
  hash: string;
  kind: string;
  headline: string;
  summary: string;
  warnings: string[];
  from: string;
  to: string | null;
  value: string;
  status: "success" | "reverted";
  blockNumber: string;
  blockTimestamp?: string;
  gasUsed: string;
  effectiveGasPrice: string;
  transfers: SerializedTransfer[];
  approvals: SerializedApproval[];
  swaps: unknown[];
  safeEvents: unknown[];
  raw: unknown;
}

type JsonObject = { [k: string]: Json };

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isOptional<T>(value: unknown, guard: (v: unknown) => v is T): value is T | undefined {
  return value === undefined || guard(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isIntegerString(value: unknown): value is string {
  return typeof value === "string" && /^-?\d+$/.test(value);
}

function isArrayOf<T>(value: unknown, guard: (v: unknown) => v is T): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

function isToken(value: unknown): value is SerializedToken {
  return (
    isObject(value) &&
    isString(value.address) &&
    isOptional(value.name, isString) &&
    isOptional(value.symbol, isString) &&
    isOptional(value.decimals, isNumber) &&
    isOptional(value.verified, isBoolean)
  );
}

function isTransfer(value: unknown): value is SerializedTransfer {
  return (
    isObject(value) &&
    isToken(value.token) &&
    isString(value.from) &&
    isString(value.to) &&
    isIntegerString(value.amount) &&
    isOptional(value.tokenId, isIntegerString)
  );
}

function isApproval(value: unknown): value is SerializedApproval {
  return (
    isObject(value) &&
    isToken(value.token) &&
    isString(value.owner) &&
    isString(value.spender) &&
    isOptional(value.amount, isIntegerString) &&
    isOptional(value.tokenId, isIntegerString) &&
    isOptional(value.all, isBoolean) &&
    (value.standard === "ERC20" || value.standard === "ERC721")
  );
}

// Checks the server action's result before the page renders it. The check
// covers every field the page reads, so a result of another shape shows an
// error and never throws inside a component.
export function isSerializedDecodedTx(value: unknown): value is SerializedDecodedTx {
  return (
    isObject(value) &&
    isString(value.hash) &&
    isString(value.kind) &&
    isString(value.headline) &&
    isString(value.summary) &&
    isArrayOf(value.warnings, isString) &&
    isString(value.from) &&
    (value.to === null || isString(value.to)) &&
    isIntegerString(value.value) &&
    (value.status === "success" || value.status === "reverted") &&
    isIntegerString(value.blockNumber) &&
    isOptional(value.blockTimestamp, isIntegerString) &&
    isIntegerString(value.gasUsed) &&
    isIntegerString(value.effectiveGasPrice) &&
    isArrayOf(value.transfers, isTransfer) &&
    isArrayOf(value.approvals, isApproval) &&
    Array.isArray(value.swaps) &&
    Array.isArray(value.safeEvents)
  );
}
