import { readFileSync } from "node:fs";
import { isAddress, isHex, type Hex } from "viem";
import { toTokenInfo } from "./token-info";
import type { LogInput, ReceiptInput, TokenInfo } from "./types";

// Test support. Reads a receipt recorded by scripts/record-fixtures.ts and
// checks its shape, so the tests get typed data without a cast.
export interface Fixture {
  label: string;
  receipt: ReceiptInput;
  tokens: Map<string, TokenInfo>;
}

type JsonRecord = { [key: string]: unknown };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(path: string, value: unknown): never {
  throw new Error(`fixture ${path} is ${JSON.stringify(value)}`);
}

function address(value: unknown, path: string): `0x${string}` {
  return typeof value === "string" && isAddress(value, { strict: false }) ? value : fail(path, value);
}

function hex(value: unknown, path: string): Hex {
  return isHex(value) ? value : fail(path, value);
}

function bigint(value: unknown, path: string): bigint {
  return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : fail(path, value);
}

function optionalString(value: unknown, path: string): string | undefined {
  return value === undefined || typeof value === "string" ? value : fail(path, value);
}

function optionalNumber(value: unknown, path: string): number | undefined {
  return value === undefined || typeof value === "number" ? value : fail(path, value);
}

function log(value: unknown, path: string): LogInput {
  if (!isRecord(value) || !Array.isArray(value.topics)) return fail(path, value);
  return {
    address: address(value.address, `${path}.address`),
    topics: value.topics.map((topic, i) => hex(topic, `${path}.topics[${i}]`)),
    data: hex(value.data, `${path}.data`),
  };
}

function token(value: unknown, path: string): TokenInfo {
  if (!isRecord(value)) return fail(path, value);
  return toTokenInfo(address(value.address, `${path}.address`), {
    name: optionalString(value.name, `${path}.name`),
    symbol: optionalString(value.symbol, `${path}.symbol`),
    decimals: optionalNumber(value.decimals, `${path}.decimals`),
  });
}

export function parseFixture(value: unknown): Fixture {
  if (!isRecord(value) || !Array.isArray(value.logs) || !Array.isArray(value.tokens)) {
    return fail("root", value);
  }
  if (typeof value.label !== "string") return fail("label", value.label);
  if (value.status !== "success" && value.status !== "reverted") return fail("status", value.status);
  const tokens = new Map<string, TokenInfo>();
  value.tokens.forEach((entry, i) => {
    const info = token(entry, `tokens[${i}]`);
    tokens.set(info.address.toLowerCase(), info);
  });
  return {
    label: value.label,
    receipt: {
      hash: hex(value.hash, "hash"),
      from: address(value.from, "from"),
      to: value.to === null ? null : address(value.to, "to"),
      value: bigint(value.value, "value"),
      status: value.status,
      blockNumber: bigint(value.blockNumber, "blockNumber"),
      blockTimestamp:
        value.blockTimestamp === undefined ? undefined : bigint(value.blockTimestamp, "blockTimestamp"),
      gasUsed: bigint(value.gasUsed, "gasUsed"),
      effectiveGasPrice: bigint(value.effectiveGasPrice, "effectiveGasPrice"),
      logs: value.logs.map((entry, i) => log(entry, `logs[${i}]`)),
      logsTotal: optionalNumber(value.logsTotal, "logsTotal"),
    },
    tokens,
  };
}

export function loadFixture(name: string): Fixture {
  const file = new URL(`./fixtures/${name}.json`, import.meta.url);
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  return parseFixture(parsed);
}
