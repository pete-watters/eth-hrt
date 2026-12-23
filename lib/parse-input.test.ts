import { describe, expect, it } from "vitest";
import { MAX_INPUT_LENGTH, parseTxInput } from "./parse-input";

const HASH = "0x33710b450fee196d5b020a64f6fdbd1b57ac7536366b4fc209ca22e9ad08e065";

describe("parseTxInput", () => {
  const accepted: [name: string, input: string][] = [
    ["a bare hash", HASH],
    ["a hash with space around it", `  ${HASH}\n`],
    ["an upper-case hash", `0x${HASH.slice(2).toUpperCase()}`],
    ["an Etherscan URL", `https://etherscan.io/tx/${HASH}`],
    ["a www Etherscan URL", `https://www.etherscan.io/tx/${HASH}`],
    ["an Etherscan URL with a fragment", `https://etherscan.io/tx/${HASH}#eventlog`],
    ["a hash in the txhash query", `https://etherscan.io/vmtrace?txhash=${HASH}`],
    ["a hash in the hash query", `https://etherscan.io/tx-decoder?hash=${HASH}`],
  ];
  it.each(accepted)("reads %s", (_name, input) => {
    expect(parseTxInput(input)?.toLowerCase()).toBe(HASH);
  });

  const rejected: [name: string, input: unknown][] = [
    ["an empty string", ""],
    ["prose", "decode this please"],
    ["a short hash", HASH.slice(0, 40)],
    ["a hash with one character too many", `${HASH}0`],
    ["a hash that is not hex", `0x${"z".repeat(64)}`],
    ["a URL on another site", `https://example.com/tx/${HASH}`],
    ["a host that only ends in etherscan.io", `https://notetherscan.io/tx/${HASH}`],
    ["an Etherscan URL with no hash", "https://etherscan.io/address/0xdAC17F958D2ee523a2206206994597C13D831ec7"],
    ["an Etherscan URL with a longer hash", `https://etherscan.io/tx/${HASH}ab`],
    ["input over the length limit", `${" ".repeat(MAX_INPUT_LENGTH)}${HASH}`],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
    ["an object", { hash: HASH }],
    ["an array", [HASH]],
  ];
  it.each(rejected)("refuses %s", (_name, input) => {
    expect(parseTxInput(input)).toBeNull();
  });
});
