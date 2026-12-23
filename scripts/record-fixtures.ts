import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { erc20Abi } from "viem";
import { MAX_LOGS, MAX_TOKEN_LOOKUPS, tokenAddresses } from "../lib/decoder/index";
import { KNOWN_TOKENS } from "../lib/decoder/known-tokens";
import { SAMPLE_TXS } from "../lib/sample-txs";
import { toJSON } from "../lib/serialize";
import { ethClient } from "../lib/viem";

// Records what the RPC returns for each sample transaction into
// lib/decoder/fixtures, so the unit tests can run the decoder with no network.
// It also checks the built-in token list against the chain. Run it by hand
// when a sample is added: pnpm record-fixtures.
const OUT_DIR = new URL("../lib/decoder/fixtures/", import.meta.url);

function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function claims(address: `0x${string}`) {
  const [name, symbol, decimals] = await ethClient.multicall({
    allowFailure: true,
    contracts: [
      { address, abi: erc20Abi, functionName: "name" },
      { address, abi: erc20Abi, functionName: "symbol" },
      { address, abi: erc20Abi, functionName: "decimals" },
    ],
  });
  return {
    address,
    name: name.status === "success" ? name.result : undefined,
    symbol: symbol.status === "success" ? symbol.result : undefined,
    decimals: decimals.status === "success" ? decimals.result : undefined,
  };
}

async function record(label: string, hash: `0x${string}`): Promise<void> {
  const file = new URL(`${slug(label)}.json`, OUT_DIR);
  if (existsSync(file) && process.env.FORCE !== "1") {
    console.log(`kept ${label}: already recorded. Set FORCE=1 to record it again.`);
    return;
  }
  const [tx, receipt] = await Promise.all([
    ethClient.getTransaction({ hash }),
    ethClient.getTransactionReceipt({ hash }),
  ]);
  // A public RPC may refuse old blocks. The app shows no time then, and so
  // does the fixture.
  const blockTimestamp = await ethClient
    .getBlock({ blockNumber: receipt.blockNumber })
    .then((block) => block.timestamp)
    .catch(() => undefined);
  const logs = receipt.logs.slice(0, MAX_LOGS).map((log) => ({
    address: log.address,
    topics: log.topics,
    data: log.data,
  }));
  const tokens = await Promise.all(
    tokenAddresses(logs).slice(0, MAX_TOKEN_LOOKUPS).map(claims),
  );
  const fixture = {
    label,
    hash,
    from: tx.from,
    to: tx.to,
    value: tx.value,
    status: receipt.status,
    blockNumber: receipt.blockNumber,
    blockTimestamp,
    gasUsed: receipt.gasUsed,
    effectiveGasPrice: receipt.effectiveGasPrice,
    logsTotal: receipt.logs.length,
    logs,
    tokens,
  };
  await writeFile(file, `${JSON.stringify(toJSON(fixture), null, 2)}\n`);
  console.log(`recorded ${label}: ${logs.length} logs, ${tokens.length} tokens`);
}

async function checkKnownTokens(): Promise<boolean> {
  let ok = true;
  for (const [address, expected] of KNOWN_TOKENS) {
    if (!address.startsWith("0x")) continue;
    const onChain = await claims(`0x${address.slice(2)}`);
    if (onChain.symbol !== expected.symbol || onChain.decimals !== expected.decimals) {
      ok = false;
      console.error(
        `known token ${address}: list says ${expected.symbol}/${expected.decimals}, chain says ${onChain.symbol}/${onChain.decimals}`,
      );
    }
  }
  return ok;
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  for (const sample of SAMPLE_TXS) {
    await record(sample.label, sample.hash);
  }
  if (!(await checkKnownTokens())) process.exitCode = 1;
}

void main();
