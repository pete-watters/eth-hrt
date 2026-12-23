import { describe, expect, it } from "vitest";
import { decodeReceipt } from "./decode";
import { loadFixture } from "./load-fixture";
import type { TxKind } from "./types";

// Each fixture is the receipt of one sample transaction on the home page,
// recorded from mainnet by scripts/record-fixtures.ts.
const recorded: [name: string, kind: TxKind, headline: string, summary: string][] = [
  [
    "native-eth-send",
    "eth-transfer",
    "ETH transfer",
    "0x56c0…26ef sent 0.493659 ETH to 0x974c…c400.",
  ],
  [
    "erc20-approve",
    "erc20-approval",
    "LINK approval",
    "0x5949…920c approved 0xc364…fe88 to spend unlimited LINK.",
  ],
  [
    "erc721-approve-all",
    "erc721-approval",
    "KBA (0x4535…0023) operator approval",
    "0x2eeb…2de7 approved 0xe8f8…b64a as operator for all KBA (0x4535…0023) tokens.",
  ],
  [
    "erc721-transfer",
    "erc721-transfer",
    "KBA (0x4535…0023) transfer",
    "0x2eeb…2de7 sent KBA (0x4535…0023) #4387 to 0xe8f8…b64a. Approvals: 0x2eeb…2de7 approved 0x0000…0000 to transfer KBA (0x4535…0023) #4387.",
  ],
  [
    "nft-mint",
    "erc721-mint",
    "GalxeETHMerge (0x7409…c6ff) mint",
    "0xa454…df62 minted GalxeETHMerge (0x7409…c6ff) #28062.",
  ],
  [
    "uniswap-v2-swap",
    "uniswap-v2-swap",
    "Uniswap V2 swap",
    "0xea84…77b1 swapped 50 USDT for 997.624501 FB (0xe3b4…bbbd).",
  ],
  [
    "uniswap-v3-swap",
    "uniswap-v3-swap",
    "Uniswap V3 swap",
    "0x35a8…8785 swapped 0.0002 WETH for 0.36527 MATIC.",
  ],
  [
    "contract-creation",
    "contract-creation",
    "Contract creation",
    "0xf24c…958a deployed a new contract.",
  ],
  [
    "aave-deposit",
    "contract-call",
    "Contract interaction",
    "0x82f2…e782 called 0x7937…ffcb. Token transfers: 0x82f2…e782 sent 2.502745 UNI-V2 (0xd3d2…3a17) to 0x3d26…2f9f; 0x0000…0000 sent 2.502745 aAmmUniUNIWETH (0x3d26…2f9f) to 0x82f2…e782.",
  ],
  [
    "aave-withdraw",
    "contract-call",
    "Contract interaction",
    "0x26fc…65b5 called 0x7937…ffcb. Token transfers: 0x3d26…2f9f sent 739.127001 UNI-V2 (0xd3d2…3a17) to 0x26fc…65b5; 0x26fc…65b5 sent 739.127001 aAmmUniUNIWETH (0x3d26…2f9f) to 0x0000…0000.",
  ],
  [
    "add-liquidity",
    "contract-call",
    "Contract interaction",
    "0xa813…1848 called 0xc364…fe88. Token transfers: 0xa813…1848 sent 2,486.67961 USDC to 0x8ad5…e6d8; 0xc364…fe88 sent 1.074157 WETH to 0x8ad5…e6d8; 0x0000…0000 sent UNI-V3-POS (0xc364…fe88) #40407 to 0xa813…1848.",
  ],
];

describe("decodeReceipt on recorded receipts", () => {
  it.each(recorded)("%s", (name, kind, headline, summary) => {
    const fixture = loadFixture(name);
    const decoded = decodeReceipt(fixture.receipt, fixture.tokens);
    expect(decoded.kind).toBe(kind);
    expect(decoded.headline).toBe(headline);
    expect(decoded.summary).toBe(summary);
    expect(decoded.warnings).toEqual([]);
  });

  it("names the swap, then counts every other transfer of a multi-hop swap", () => {
    const fixture = loadFixture("multi-hop-swap");
    const decoded = decodeReceipt(fixture.receipt, fixture.tokens);
    expect(decoded.kind).toBe("uniswap-v2-swap");
    expect(decoded.swaps).toHaveLength(3);
    expect(decoded.swaps.every((swap) => swap.verifiedPool)).toBe(true);
    expect(decoded.summary).toContain("across 3 hops.");
    // 9 transfers: one is the swap's own leg, 3 more are listed, 5 are counted.
    expect(decoded.transfers).toHaveLength(9);
    expect(decoded.summary).toContain("; and 5 more.");
    expect(decoded.summary).toContain(
      "Approvals: 0xfeeb…0cc2 approved 0x7a25…488d to spend 760.134287 GLDN (0xfeeb…0cc2).",
    );
  });

  it("marks only tokens on the built-in list as verified", () => {
    const fixture = loadFixture("uniswap-v2-swap");
    const decoded = decodeReceipt(fixture.receipt, fixture.tokens);
    const bySymbol = new Map(decoded.transfers.map((t) => [t.token.symbol, t.token.verified]));
    expect(bySymbol.get("USDT")).toBe(true);
    expect(bySymbol.get("FB")).toBe(false);
  });

  it("says so when the receipt held more logs than were read", () => {
    const fixture = loadFixture("uniswap-v2-swap");
    const decoded = decodeReceipt({ ...fixture.receipt, logsTotal: 2100 }, fixture.tokens);
    expect(decoded.warnings).toEqual([
      `Only the first ${fixture.receipt.logs.length} logs of 2,100 were read. Later transfers and approvals are not shown.`,
    ]);
  });

  it("says so when token names were looked up for only some contracts", () => {
    const fixture = loadFixture("uniswap-v2-swap");
    const decoded = decodeReceipt({ ...fixture.receipt, tokensTotal: 40 }, fixture.tokens);
    expect(decoded.warnings).toEqual([
      `Token names were looked up for ${fixture.tokens.size} of 40 token contracts. The rest are shown by address, with amounts in raw units.`,
    ]);
  });
});
