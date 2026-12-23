import { TransactionNotFoundError } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodeAction } from "./actions";

const decodeTx = vi.hoisted(() => vi.fn());
vi.mock("@/lib/decoder", () => ({ decodeTx }));

const HASH = "0x33710b450fee196d5b020a64f6fdbd1b57ac7536366b4fc209ca22e9ad08e065";
const KEYED_URL = "https://mainnet.example-rpc.test/v2/SECRET-API-KEY-123";

beforeEach(() => {
  decodeTx.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("decodeAction", () => {
  it.each([
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
    ["an object", { toString: () => HASH }],
    ["an array", [HASH]],
    ["a very long string", "x".repeat(100_000)],
    ["text with no hash", "hello"],
  ])("refuses %s without calling the decoder", async (_name, input) => {
    const result = await decodeAction(input);
    expect(result).toEqual({
      ok: false,
      error: "Couldn't read that. Paste an Etherscan tx URL or a 0x… tx hash.",
    });
    expect(decodeTx).not.toHaveBeenCalled();
  });

  it("returns a fixed message when the upstream call fails, and logs the detail on the server", async () => {
    const upstream = new Error(`HTTP request failed. URL: ${KEYED_URL} Request body: {"method":"eth_call"}`);
    decodeTx.mockRejectedValue(upstream);
    const result = await decodeAction(HASH);
    expect(result).toEqual({
      ok: false,
      error: "Couldn't reach Ethereum just now. Try again in a moment.",
    });
    expect(JSON.stringify(result)).not.toContain("SECRET-API-KEY-123");
    expect(console.error).toHaveBeenCalledWith("decodeAction failed", upstream);
  });

  it("does not echo an error that merely mentions not found", async () => {
    decodeTx.mockRejectedValue(new Error(`resource not found at ${KEYED_URL}`));
    const result = await decodeAction(HASH);
    expect(JSON.stringify(result)).not.toContain("SECRET-API-KEY-123");
    expect(result).toMatchObject({ ok: false, error: "Couldn't reach Ethereum just now. Try again in a moment." });
  });

  it("says when the transaction does not exist", async () => {
    decodeTx.mockRejectedValue(new TransactionNotFoundError({ hash: HASH }));
    expect(await decodeAction(HASH)).toEqual({
      ok: false,
      error: "Transaction not found on Ethereum mainnet.",
    });
  });

  it("returns the decoded transaction with bigints as strings", async () => {
    decodeTx.mockResolvedValue({ hash: HASH, value: 5n });
    expect(await decodeAction(`https://etherscan.io/tx/${HASH}`)).toEqual({
      ok: true,
      data: { hash: HASH, value: "5" },
    });
    expect(decodeTx).toHaveBeenCalledWith(HASH);
  });
});
