import { encodeAbiParameters, encodePacked, getContractAddress, keccak256 } from "viem";
import type { DecodedSwap, DecodedTransfer } from "./types";

// Uniswap deploys each pool with CREATE2, so a pool's address follows from the
// factory, the two tokens and (for V3) the fee. A contract that only emits a
// Swap event with the same signature does not sit at that address.
const V2_FACTORY = "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f";
const V2_INIT_CODE_HASH = "0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f";
const V3_FACTORY = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
const V3_INIT_CODE_HASH = "0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54";
const V3_FEES = [100, 500, 3000, 10000];

// A pool holds two tokens. More candidates than this means the transaction is
// doing something else with the address, so give up and leave it unverified.
const MAX_CANDIDATE_TOKENS = 6;

function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function sortTokens(a: `0x${string}`, b: `0x${string}`): [`0x${string}`, `0x${string}`] {
  return a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
}

export function uniswapV2PairAddress(tokenA: `0x${string}`, tokenB: `0x${string}`): `0x${string}` {
  const [token0, token1] = sortTokens(tokenA, tokenB);
  return getContractAddress({
    opcode: "CREATE2",
    from: V2_FACTORY,
    salt: keccak256(encodePacked(["address", "address"], [token0, token1])),
    bytecodeHash: V2_INIT_CODE_HASH,
  });
}

export function uniswapV3PoolAddress(
  tokenA: `0x${string}`,
  tokenB: `0x${string}`,
  fee: number,
): `0x${string}` {
  const [token0, token1] = sortTokens(tokenA, tokenB);
  return getContractAddress({
    opcode: "CREATE2",
    from: V3_FACTORY,
    salt: keccak256(
      encodeAbiParameters(
        [{ type: "address" }, { type: "address" }, { type: "uint24" }],
        [token0, token1, fee],
      ),
    ),
    bytecodeHash: V3_INIT_CODE_HASH,
  });
}

function poolMatches(
  protocol: DecodedSwap["protocol"],
  pool: `0x${string}`,
  tokenA: `0x${string}`,
  tokenB: `0x${string}`,
): boolean {
  if (protocol === "Uniswap V2") return sameAddress(uniswapV2PairAddress(tokenA, tokenB), pool);
  return V3_FEES.some((fee) => sameAddress(uniswapV3PoolAddress(tokenA, tokenB, fee), pool));
}

// Reports whether the contract that emitted a Swap event is the Uniswap pool
// for two of the tokens that moved in or out of it in this transaction.
export function isUniswapPool(
  protocol: DecodedSwap["protocol"],
  pool: `0x${string}`,
  transfers: readonly DecodedTransfer[],
): boolean {
  const tokens = new Map<string, `0x${string}`>();
  for (const t of transfers) {
    if (sameAddress(t.to, pool) || sameAddress(t.from, pool)) {
      tokens.set(t.token.address.toLowerCase(), t.token.address);
    }
  }
  const candidates = [...tokens.values()];
  if (candidates.length < 2 || candidates.length > MAX_CANDIDATE_TOKENS) return false;
  return candidates.some((tokenA, i) =>
    candidates.slice(i + 1).some((tokenB) => poolMatches(protocol, pool, tokenA, tokenB)),
  );
}
