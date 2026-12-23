import { describe, expect, it } from "vitest";
import { decodeReceipt } from "./decoder/decode";
import { loadFixture } from "./decoder/load-fixture";
import { toJSON, type Json } from "./serialize";
import { isSerializedDecodedTx } from "./serialized-tx";

function serialized(name: string): Json {
  const fixture = loadFixture(name);
  return toJSON({ ...decodeReceipt(fixture.receipt, fixture.tokens), raw: {} });
}

describe("toJSON", () => {
  it("turns every bigint into a decimal string", () => {
    expect(toJSON({ value: 2n ** 200n, list: [1n, { nested: -5n }] })).toEqual({
      value: (2n ** 200n).toString(),
      list: ["1", { nested: "-5" }],
    });
  });
});

describe("isSerializedDecodedTx", () => {
  const fixtures = ["native-eth-send", "uniswap-v2-swap", "erc721-transfer", "contract-creation", "aave-withdraw"];
  it.each(fixtures)("accepts the decoded %s receipt", (name) => {
    expect(isSerializedDecodedTx(serialized(name))).toBe(true);
  });

  const broken: [name: string, change: (tx: { [k: string]: Json }) => void][] = [
    ["a missing summary", (tx) => { delete tx.summary; }],
    ["a numeric gasUsed", (tx) => { tx.gasUsed = 21000; }],
    ["a gasUsed that is not a number", (tx) => { tx.gasUsed = "lots"; }],
    ["an unknown status", (tx) => { tx.status = "pending"; }],
    ["transfers that are not a list", (tx) => { tx.transfers = {}; }],
    ["a transfer with no token", (tx) => { tx.transfers = [{ from: "0x1", to: "0x2", amount: "1" }]; }],
    ["a transfer amount that is not an integer", (tx) => {
      tx.transfers = [{ token: { address: "0x1" }, from: "0x1", to: "0x2", amount: "1.5" }];
    }],
    ["an approval of an unknown standard", (tx) => {
      tx.approvals = [{ token: { address: "0x1" }, owner: "0x1", spender: "0x2", standard: "ERC1155" }];
    }],
    ["warnings that are not text", (tx) => { tx.warnings = [1]; }],
  ];
  it.each(broken)("refuses %s", (_name, change) => {
    const tx = serialized("uniswap-v2-swap");
    if (tx === null || typeof tx !== "object" || Array.isArray(tx)) throw new Error("not an object");
    change(tx);
    expect(isSerializedDecodedTx(tx)).toBe(false);
  });

  it.each([null, "text", 5, [], {}])("refuses %j", (value) => {
    expect(isSerializedDecodedTx(value)).toBe(false);
  });
});
