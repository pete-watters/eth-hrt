"use server";

import { TransactionNotFoundError, TransactionReceiptNotFoundError } from "viem";
import { decodeTx } from "@/lib/decoder";
import { parseTxInput } from "@/lib/parse-input";
import { toJSON, type Json } from "@/lib/serialize";

export type DecodeResult =
  | { ok: true; data: Json }
  | { ok: false; error: string };

const BAD_INPUT = "Couldn't read that. Paste an Etherscan tx URL or a 0x… tx hash.";
const NOT_FOUND = "Transaction not found on Ethereum mainnet.";
// The browser only ever gets this fixed text. An upstream error can quote the
// RPC URL, which holds the API key of a dedicated endpoint.
const UPSTREAM_FAILED = "Couldn't reach Ethereum just now. Try again in a moment.";

function isNotFound(err: unknown): boolean {
  return err instanceof TransactionNotFoundError || err instanceof TransactionReceiptNotFoundError;
}

// A Server Action is a public POST endpoint, so the argument is whatever the
// caller sent. parseTxInput checks its type and length before anything runs.
export async function decodeAction(input: unknown): Promise<DecodeResult> {
  const hash = parseTxInput(input);
  if (!hash) {
    return { ok: false, error: BAD_INPUT };
  }
  try {
    const decoded = await decodeTx(hash);
    return { ok: true, data: toJSON(decoded) };
  } catch (err) {
    if (isNotFound(err)) {
      return { ok: false, error: NOT_FOUND };
    }
    console.error("decodeAction failed", err);
    return { ok: false, error: UPSTREAM_FAILED };
  }
}
