import { decodeTx } from "../lib/decoder/index";
import { SAMPLE_TXS } from "../lib/sample-txs";

// Decodes the 12 sample transactions against the live RPC and prints each
// summary. It asserts nothing: the unit tests run the same decoder on recorded
// receipts. Use this to see what the public RPC returns today.
async function main() {
  for (const sample of SAMPLE_TXS) {
    try {
      const d = await decodeTx(sample.hash);
      console.log(`${sample.label.padEnd(20)} → ${d.kind.padEnd(20)} ${d.summary}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.log(`${sample.label.padEnd(20)} → FAILED ${message}`);
    }
  }
}

void main();
