import { encodeAbiParameters, pad, toHex, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { decodeReceipt } from "./decode";
import { decodeLogs } from "./logs";
import { uniswapV2PairAddress } from "./pools";
import { toTokenInfo } from "./token-info";
import { TOPICS } from "./topics";
import type { LogInput, ReceiptInput, TokenInfo } from "./types";

// Inputs a hostile contract can produce: logs that match a known event
// signature but not its layout, events that imitate a Safe or a Uniswap pool,
// and tokens that name themselves after a real one.
const VICTIM = "0x1111111111111111111111111111111111111111";
const ATTACKER = "0x2222222222222222222222222222222222222222";
const DRAINER = "0x3333333333333333333333333333333333333333";
const FAKE_TOKEN = "0x4444444444444444444444444444444444444444";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
const SAFE_TX_HASH = `0x${"ab".repeat(32)}` as const;

function uint(value: bigint): Hex {
  return encodeAbiParameters([{ type: "uint256" }], [value]);
}

function transferLog(token: `0x${string}`, from: `0x${string}`, to: `0x${string}`, amount: bigint): LogInput {
  return { address: token, topics: [TOPICS.Transfer, pad(from), pad(to)], data: uint(amount) };
}

function safeExecutionLog(emitter: `0x${string}`): LogInput {
  return {
    address: emitter,
    topics: [TOPICS.SafeExecutionSuccess],
    data: encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [SAFE_TX_HASH, 0n]),
  };
}

function v2SwapLog(pool: `0x${string}`, amountIn: bigint, amountOut: bigint): LogInput {
  return {
    address: pool,
    topics: [TOPICS.UniswapV2Swap, pad(ATTACKER), pad(ATTACKER)],
    data: encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }],
      [amountIn, 0n, 0n, amountOut],
    ),
  };
}

function tokens(...infos: TokenInfo[]): Map<string, TokenInfo> {
  return new Map(infos.map((info) => [info.address.toLowerCase(), info]));
}

const usdt = toTokenInfo(USDT, { symbol: "USDT", decimals: 6 });
const weth = toTokenInfo(WETH, { symbol: "WETH", decimals: 18 });
const fakeUsdt = toTokenInfo(FAKE_TOKEN, { symbol: "USDT", decimals: 6 });

function receipt(to: `0x${string}` | null, logs: LogInput[]): ReceiptInput {
  return {
    hash: `0x${"00".repeat(32)}`,
    from: ATTACKER,
    to,
    value: 0n,
    status: "success",
    blockNumber: 1n,
    gasUsed: 21000n,
    effectiveGasPrice: 1n,
    logs,
  };
}

describe("a malformed log", () => {
  const good = transferLog(USDT, VICTIM, ATTACKER, 1_000_000n);
  const malformed: [name: string, log: LogInput][] = [
    ["Transfer with no indexed fields", { address: FAKE_TOKEN, topics: [TOPICS.Transfer], data: "0x" }],
    [
      "Transfer with one indexed field",
      { address: FAKE_TOKEN, topics: [TOPICS.Transfer, pad(VICTIM)], data: uint(1n) },
    ],
    [
      "Transfer with a short topic",
      { address: FAKE_TOKEN, topics: [TOPICS.Transfer, "0x1234", pad(ATTACKER)], data: uint(1n) },
    ],
    [
      "ERC20 Transfer with no data",
      { address: FAKE_TOKEN, topics: [TOPICS.Transfer, pad(VICTIM), pad(ATTACKER)], data: "0x" },
    ],
    [
      "Transfer with five topics",
      {
        address: FAKE_TOKEN,
        topics: [TOPICS.Transfer, pad(VICTIM), pad(ATTACKER), toHex(1n, { size: 32 }), toHex(2n, { size: 32 })],
        data: "0x",
      },
    ],
    [
      "Approval with short data",
      { address: FAKE_TOKEN, topics: [TOPICS.Approval, pad(VICTIM), pad(ATTACKER)], data: "0x00" },
    ],
    [
      "ApprovalForAll with no owner",
      { address: FAKE_TOKEN, topics: [TOPICS.ApprovalForAll], data: uint(1n) },
    ],
    ["Uniswap V2 Swap with no data", { address: FAKE_TOKEN, topics: [TOPICS.UniswapV2Swap], data: "0x" }],
    [
      "Uniswap V3 Swap with short data",
      { address: FAKE_TOKEN, topics: [TOPICS.UniswapV3Swap, pad(VICTIM), pad(ATTACKER)], data: uint(1n) },
    ],
  ];

  it.each(malformed)("%s is skipped and the rest is still decoded", (_name, bad) => {
    const decoded = decodeReceipt(receipt(DRAINER, [bad, good]), tokens(usdt));
    expect(decoded.transfers).toHaveLength(1);
    expect(decoded.kind).toBe("erc20-transfer");
    expect(decoded.summary).toBe("0x1111…1111 sent 1 USDT to 0x2222…2222.");
    expect(decoded.warnings).toEqual([
      "1 log matched a known event but could not be decoded, and was left out.",
    ]);
  });

  it("alone leaves a generic contract call", () => {
    const [, bad] = malformed[0] ?? [];
    const decoded = decodeReceipt(receipt(DRAINER, bad ? [bad] : []), tokens());
    expect(decoded.kind).toBe("contract-call");
    expect(decoded.summary).toBe("0x2222…2222 called 0x3333…3333.");
  });

  it("from the called contract with a Safe signature and no hash is skipped", () => {
    const bad: LogInput = { address: DRAINER, topics: [TOPICS.SafeApproveHash], data: "0x" };
    const decoded = decodeLogs([bad, good], tokens(usdt), DRAINER);
    expect(decoded.safeEvents).toEqual([]);
    expect(decoded.malformed).toBe(1);
    expect(decoded.transfers).toHaveLength(1);
  });
});

describe("a Safe event", () => {
  const drain = transferLog(USDT, VICTIM, ATTACKER, 250_000_000_000n);

  it("from a contract the transaction did not call does not make it a Safe execution", () => {
    const decoded = decodeReceipt(
      receipt(DRAINER, [safeExecutionLog(FAKE_TOKEN), drain]),
      tokens(usdt),
    );
    expect(decoded.safeEvents).toEqual([]);
    expect(decoded.kind).toBe("erc20-transfer");
    expect(decoded.headline).toBe("USDT transfer");
    expect(decoded.summary).toBe("0x1111…1111 sent 250,000 USDT to 0x2222…2222.");
  });

  it("from the called contract never hides the transfers and approvals beside it", () => {
    const approval: LogInput = {
      address: USDT,
      topics: [TOPICS.Approval, pad(VICTIM), pad(ATTACKER)],
      data: uint((1n << 256n) - 1n),
    };
    const decoded = decodeReceipt(
      receipt(DRAINER, [safeExecutionLog(DRAINER), drain, approval]),
      tokens(usdt),
    );
    expect(decoded.kind).toBe("safe-execution");
    expect(decoded.summary).toBe(
      "Safe 0x3333…3333 executed tx 0xabab…abab. Token transfers: 0x1111…1111 sent 250,000 USDT to 0x2222…2222. Approvals: 0x1111…1111 approved 0x2222…2222 to spend unlimited USDT.",
    );
  });

  it("reads the hash from the topic, as Safe 1.4 emits it", () => {
    const log: LogInput = {
      address: DRAINER,
      topics: [TOPICS.SafeExecutionSuccess, SAFE_TX_HASH],
      data: uint(0n),
    };
    const decoded = decodeLogs([log], tokens(), DRAINER);
    expect(decoded.safeEvents).toEqual([
      { safe: DRAINER, kind: "ExecutionSuccess", safeTxHash: SAFE_TX_HASH },
    ]);
  });
});

describe("a token that names itself after a real one", () => {
  it("is labelled with its contract address in the headline and the summary", () => {
    const decoded = decodeReceipt(
      receipt(FAKE_TOKEN, [transferLog(FAKE_TOKEN, ATTACKER, VICTIM, 1_000_000_000_000n)]),
      tokens(fakeUsdt),
    );
    expect(decoded.headline).toBe("USDT (0x4444…4444) transfer");
    expect(decoded.summary).toBe(
      "0x2222…2222 sent 1,000,000 USDT (0x4444…4444) to 0x1111…1111.",
    );
  });

  it("the real contract is labelled by symbol alone", () => {
    const decoded = decodeReceipt(
      receipt(USDT, [transferLog(USDT, ATTACKER, VICTIM, 1_000_000_000_000n)]),
      tokens(usdt),
    );
    expect(decoded.headline).toBe("USDT transfer");
    expect(decoded.summary).toBe("0x2222…2222 sent 1,000,000 USDT to 0x1111…1111.");
  });

  it("with unknown decimals shows the raw amount, not a guess at 18 decimals", () => {
    const decoded = decodeReceipt(
      receipt(FAKE_TOKEN, [transferLog(FAKE_TOKEN, ATTACKER, VICTIM, 5_000_000n)]),
      tokens(),
    );
    expect(decoded.summary).toBe(
      "0x2222…2222 sent 5000000 raw units of 0x4444…4444 to 0x1111…1111.",
    );
  });
});

describe("a Swap event", () => {
  it("from the real pool for the two tokens is a Uniswap swap", () => {
    const pool = uniswapV2PairAddress(WETH, USDT);
    expect(pool.toLowerCase()).toBe("0x0d4a11d5eeaac28ec3f61d100daf4d40471f1852");
    const decoded = decodeReceipt(
      receipt(DRAINER, [
        transferLog(WETH, ATTACKER, pool, 10n ** 18n),
        transferLog(USDT, pool, ATTACKER, 2_000_000_000n),
        v2SwapLog(pool, 10n ** 18n, 2_000_000_000n),
      ]),
      tokens(usdt, weth),
    );
    expect(decoded.kind).toBe("uniswap-v2-swap");
    expect(decoded.headline).toBe("Uniswap V2 swap");
    expect(decoded.summary).toBe("0x2222…2222 swapped 1 WETH for 2,000 USDT.");
  });

  it("from any other contract is not called a Uniswap swap", () => {
    const decoded = decodeReceipt(
      receipt(DRAINER, [
        transferLog(WETH, VICTIM, DRAINER, 10n ** 18n),
        transferLog(FAKE_TOKEN, DRAINER, VICTIM, 2_000_000_000n),
        v2SwapLog(DRAINER, 10n ** 18n, 2_000_000_000n),
      ]),
      tokens(weth, fakeUsdt),
    );
    expect(decoded.kind).toBe("unverified-swap");
    expect(decoded.headline).toBe("Token swap on an unverified pool");
    expect(decoded.summary).toBe(
      "0x2222…2222 swapped 1 WETH for 2,000 USDT (0x4444…4444) on 0x3333…3333. That contract emits Uniswap V2 swap events but is not the Uniswap V2 pool for these tokens.",
    );
  });

  it("with no token movement through the emitter is unverified", () => {
    const decoded = decodeReceipt(receipt(DRAINER, [v2SwapLog(DRAINER, 1n, 1n)]), tokens());
    expect(decoded.kind).toBe("unverified-swap");
  });
});
