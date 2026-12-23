import { describe, expect, it } from "vitest";
import { cleanName, cleanSymbol, formatAmount, formatEth, formatGwei, shortAddr, tokenLabel } from "./format";
import { toTokenInfo } from "./token-info";

describe("formatAmount", () => {
  const cases: [value: bigint, decimals: number, want: string][] = [
    [0n, 18, "0"],
    [1n, 0, "1"],
    [10n ** 18n, 18, "1"],
    [1_234_567n * 10n ** 18n, 18, "1,234,567"],
    [1_000_000_000_000n, 6, "1,000,000"],
    [1_674_316_000_000_000_000n, 18, "1.674316"],
    [3_546_938_510n, 6, "3,546.93851"],
    [1n, 18, "0"],
    [1_500_000_000_000_000n, 18, "0.0015"],
    [-2_500_000n, 6, "-2.5"],
    [-3_000_000_000n, 6, "-3,000"],
  ];
  it.each(cases)("formatAmount(%s, %i) is %s", (value, decimals, want) => {
    expect(formatAmount(value, decimals)).toBe(want);
  });

  it("formats ETH to six places and gwei to four", () => {
    expect(formatEth(493_659_123_456_789_012n)).toBe("0.493659");
    expect(formatGwei(12_345_678_912n)).toBe("12.3456");
  });
});

describe("shortAddr", () => {
  it("keeps the first six and last four characters", () => {
    expect(shortAddr("0xdAC17F958D2ee523a2206206994597C13D831ec7")).toBe("0xdAC1…1ec7");
  });
  it("passes short or non-hex text through", () => {
    expect(shortAddr("0x")).toBe("0x");
    expect(shortAddr("vitalik.eth")).toBe("vitalik.eth");
  });
});

describe("cleanSymbol", () => {
  const cases: [name: string, raw: string, want: string | undefined][] = [
    ["a plain symbol", "USDT", "USDT"],
    ["marks real symbols use", "UNI-V2", "UNI-V2"],
    ["a currency sign and a dot", "$BRC20.com", "$BRC20.com"],
    ["a non-Latin symbol", "USD₮0", "USD0"],
    ["brackets and spaces that pose as an address", "USDT (0xdAC1…1ec7)", "USDT0xdAC11ec7"],
    ["a right-to-left override", "USDT\u202e", "USDT"],
    ["zero-width and control characters", "US\u200bD\u0000T\n", "USDT"],
    ["text that poses as the sentence", "ETH to 0x0000. Sent 5 USDT", "ETHto0x0000.Sent5USD"],
    ["a long symbol", "A".repeat(200), "A".repeat(20)],
    ["only stripped characters", " \u202e\n", undefined],
    ["an empty symbol", "", undefined],
  ];
  it.each(cases)("%s", (_name, raw, want) => {
    expect(cleanSymbol(raw)).toBe(want);
  });
});

describe("cleanName", () => {
  it("drops control and format characters and caps the length", () => {
    expect(cleanName("Tether\u202e USD\n")).toBe("Tether USD");
    expect(cleanName("N".repeat(100))).toBe("N".repeat(64));
    expect(cleanName("\u200b")).toBeUndefined();
  });
});

describe("toTokenInfo and tokenLabel", () => {
  const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
  const OTHER = "0x4444444444444444444444444444444444444444";

  it("a listed address keeps the list's symbol and decimals, whatever the contract says", () => {
    const info = toTokenInfo(USDT, { symbol: "NOTUSDT", decimals: 18 });
    expect(info).toMatchObject({ symbol: "USDT", decimals: 6, verified: true });
    expect(tokenLabel(info)).toBe("USDT");
  });

  it("matches a listed address in any letter case", () => {
    expect(toTokenInfo("0xdac17f958d2ee523a2206206994597c13d831ec7", {}).verified).toBe(true);
  });

  it("any other address is unverified and labelled with the address", () => {
    const info = toTokenInfo(OTHER, { symbol: "USDT", decimals: 6 });
    expect(info).toMatchObject({ symbol: "USDT", decimals: 6, verified: false });
    expect(tokenLabel(info)).toBe("USDT (0x4444…4444)");
  });

  it("a token with no symbol is labelled by address", () => {
    expect(tokenLabel(toTokenInfo(OTHER, {}))).toBe("0x4444…4444");
  });

  it("a token whose symbol cleans to nothing is labelled by address", () => {
    expect(tokenLabel(toTokenInfo(OTHER, { symbol: "\u202e" }))).toBe("0x4444…4444");
  });

  it("drops decimals no token can have", () => {
    expect(toTokenInfo(OTHER, { decimals: 255 }).decimals).toBeUndefined();
    expect(toTokenInfo(OTHER, { decimals: 1.5 }).decimals).toBeUndefined();
    expect(toTokenInfo(OTHER, { decimals: 0 }).decimals).toBe(0);
  });
});
