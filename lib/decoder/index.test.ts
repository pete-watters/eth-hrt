import { pad } from "viem";
import { describe, expect, it } from "vitest";
import { MAX_LOGS, MAX_TOKEN_LOOKUPS, tokenAddresses } from "./index";
import { TOPICS } from "./topics";
import type { LogInput } from "./types";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";

function log(address: `0x${string}`, topic0: `0x${string}`): LogInput {
  return { address, topics: [topic0, pad(A), pad(B)], data: "0x" };
}

describe("tokenAddresses", () => {
  it("lists each contract that emitted a token event once, in log order", () => {
    const logs = [
      log(B, TOPICS.Transfer),
      log(A, TOPICS.Approval),
      log("0x2222222222222222222222222222222222222222", TOPICS.ApprovalForAll),
      log("0x3333333333333333333333333333333333333333", TOPICS.UniswapV2Swap),
      { address: A, topics: [], data: "0x" } satisfies LogInput,
    ];
    expect(tokenAddresses(logs)).toEqual([B, A]);
  });

  it("treats the same address in another letter case as one contract", () => {
    const lower = "0xdac17f958d2ee523a2206206994597c13d831ec7";
    const mixed = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
    expect(tokenAddresses([log(lower, TOPICS.Transfer), log(mixed, TOPICS.Transfer)])).toEqual([lower]);
  });
});

describe("request limits", () => {
  it("keeps one decode to a bounded number of logs and token lookups", () => {
    expect(MAX_LOGS).toBeLessThanOrEqual(500);
    expect(MAX_TOKEN_LOOKUPS).toBeLessThanOrEqual(50);
  });
});
