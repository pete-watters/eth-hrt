import { erc20Abi } from "viem";
import { ethClient } from "../viem";
import { toTokenInfo } from "./token-info";
import type { TokenInfo } from "./types";

const MAX_CACHED_TOKENS = 2000;

const cache = new Map<string, TokenInfo>();

function remember(key: string, info: TokenInfo): void {
  if (cache.size >= MAX_CACHED_TOKENS) cache.clear();
  cache.set(key, info);
}

export async function loadTokenInfo(address: `0x${string}`): Promise<TokenInfo> {
  const key = address.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;

  const [name, symbol, decimals] = await ethClient.multicall({
    allowFailure: true,
    contracts: [
      { address, abi: erc20Abi, functionName: "name" },
      { address, abi: erc20Abi, functionName: "symbol" },
      { address, abi: erc20Abi, functionName: "decimals" },
    ],
  });

  const info = toTokenInfo(address, {
    name: name.status === "success" ? name.result : undefined,
    symbol: symbol.status === "success" ? symbol.result : undefined,
    decimals: decimals.status === "success" ? decimals.result : undefined,
  });
  remember(key, info);
  return info;
}

export async function loadTokenInfos(
  addresses: readonly `0x${string}`[],
): Promise<Map<string, TokenInfo>> {
  const unique = new Map<string, `0x${string}`>();
  for (const address of addresses) unique.set(address.toLowerCase(), address);
  const infos = await Promise.all([...unique.values()].map((a) => loadTokenInfo(a)));
  const map = new Map<string, TokenInfo>();
  for (const info of infos) map.set(info.address.toLowerCase(), info);
  return map;
}
