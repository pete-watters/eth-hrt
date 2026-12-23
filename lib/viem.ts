import { createPublicClient, http } from "viem";
import { mainnet } from "viem/chains";

// Server-only. The name has no NEXT_PUBLIC_ prefix, so Next.js never inlines
// the value into the browser bundle. A dedicated endpoint carries its API key
// in the URL.
const RPC_URL = process.env.ETH_RPC_URL ?? "https://ethereum-rpc.publicnode.com";

export const ethClient = createPublicClient({
  chain: mainnet,
  transport: http(RPC_URL, { batch: true }),
});
