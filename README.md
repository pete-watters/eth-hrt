# eth-hrt

**Human-readable Ethereum transactions.** Paste an Etherscan tx URL (or a raw `0x…` hash) and get a plain-English description of what the transaction actually did, plus the raw data on demand.

On-chain decoding via [viem](https://viem.sh/) and a public RPC. No API keys, no wallet, no accounts.

## What it does

Ethereum transactions are opaque by default: a block explorer shows you `from`, `to`, a `value`, and a blob of calldata like `0x095ea7b3000000…`. Unless you can read 4-byte selectors and event topics in your head, it's impossible to tell a token approval from a swap from an NFT mint.

eth-hrt closes that gap. Give it a transaction and it:

1. Fetches the transaction + receipt + logs from a public RPC.
2. Pattern-matches the event logs against known signatures (ERC20/721 `Transfer`, `Approval`, Uniswap `Swap`, Gnosis Safe events, …).
3. Looks up token metadata (name / symbol / decimals) via a `multicall`.
4. Classifies the transaction into a single type and renders a plain-English summary, e.g. *"0x867b…14d3 swapped 1.674316 WETH for 3,546.93851 USDT."* Every other token transfer and approval in the logs is listed or counted after that sentence.
5. Keeps the full raw `transaction + receipt + logs` one click away for anyone who wants to verify.

The home page also ships a table of 12 real mainnet transactions, so you can click through most of the decoding range without hunting for hashes. The table has no Safe, reverted or plain ERC20 transfer sample.

## Tech choices & why

| Concern | Choice | Why |
| --- | --- | --- |
| Ethereum client | **[viem](https://viem.sh/)** | TypeScript-first, modular, tree-shakeable, fast. It's the modern successor to web3.js (now legacy) and the in-demand alternative to ethers.js for new projects. Used here for RPC reads and ABI/event decoding. |
| Framework | **Next.js 15** (App Router) | A single Server Action (`app/actions.ts`) runs the decode on the server, so the RPC URL and viem stay server-side and the client just renders the result. |
| Styling | **Panda CSS** + [`@leather.io/panda-preset`](https://www.npmjs.com/package/@leather.io/panda-preset) | Build-time, zero-runtime CSS-in-JS driven by design tokens. The Leather preset supplies the color/spacing system (dark by default). Components are owned in-repo, shadcn-style. |
| Hosting | **Cloudflare Workers** via [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) | Runs the App Router + Server Actions on the Workers runtime. This is a Worker, not the older Pages product. |

### A note on viem vs. wagmi

These two get listed together on job specs but live at different layers, and it's worth being precise:

- **viem** is the low-level client: RPC calls, encoding/decoding, types. It's what this app uses.
- **wagmi** is a set of **React hooks built on top of viem** (`useAccount`, `useConnect`, `useReadContract`, `useWriteContract`) for *connecting a wallet and sending transactions*.

This app is deliberately **read-only**: it inspects transactions that already happened, with no wallet to connect and nothing to sign. So wagmi has no job to do here: adding it would be decoration, not function. The natural home for wagmi is the **write path**: the pre-execution "explain this before you sign" feature in the roadmap below, where a connected wallet and `useSimulateContract` / `useWriteContract` genuinely earn their place.

In short: **read path → viem, write path → wagmi.**

## Decoding coverage (MVP)

| Tx type | Detection |
| --- | --- |
| Native ETH transfer | `to != null`, `value > 0`, no logs |
| ERC20 transfer | 3-topic `Transfer(address,address,uint256)` |
| ERC20 approval | `Approval(address,address,uint256)`. Detects unlimited (`MAX_UINT256`) and revokes (`0`) |
| ERC721 mint | 4-topic `Transfer` with `from = 0x0` |
| ERC721 transfer | 4-topic `Transfer` |
| ERC721 approval | 4-topic `Approval` (single token) / `ApprovalForAll` (operator) |
| Uniswap V2 swap | `Swap(address,uint256,uint256,uint256,uint256,address)`, emitted by the V2 pair for the tokens that moved |
| Uniswap V3 swap | `Swap(address,address,int256,int256,uint160,uint128,int24)`, emitted by the V3 pool for the tokens that moved |
| Swap on an unverified pool | Either `Swap` event from any other contract, such as a fork |
| Safe confirmation | Gnosis Safe `ApproveHash` / `SignMsg` event, emitted by the contract the transaction called |
| Safe execution | Gnosis Safe `ExecutionSuccess` / `ExecutionFailure`, emitted by the contract the transaction called |
| Contract creation | `to == null` |
| Reverted | `receipt.status === "reverted"` |

Anything that doesn't match falls back to a generic "contract interaction" summary. Its sentence names the first three token transfers and approvals and counts the rest, and the result card lists all of them, so even an unrecognized DeFi call shows you what moved.

## What the summary can and cannot tell you

A transaction's logs are written by the contracts it runs, so a hostile contract controls most of what a decoder reads. These rules keep the summary honest:

| Risk | What the decoder does |
| --- | --- |
| A token names itself `USDT` | Only the ten token contracts in `lib/decoder/known-tokens.ts` are shown by symbol alone. Every other symbol has its contract address beside it, e.g. `USDT (0x4444…4444)`. |
| A symbol holds hidden or misleading characters | Symbols keep letters, digits and `. $ _ + -`, and are cut at 20 characters. |
| A contract emits a Safe event to look like a Safe | Safe events count only when the contract the transaction called emitted them. |
| A contract emits a Uniswap `Swap` event | The pool address must be the one the Uniswap factory derives for the two tokens that moved through it. If not, the headline says "unverified pool". |
| One event hides the rest | Whatever the type, every token transfer and approval is named in the summary or listed and counted after it. |
| A log matches an event signature but not its layout | That log is skipped and counted in a warning. The rest of the transaction is still decoded. |
| A transaction with thousands of logs | One request reads the first 400 logs and looks up 25 token contracts. The result says so when either limit is hit. |

Limits that remain:

- A Safe event from the called contract does not prove that contract is a Safe. The headline says "Safe execution" for any contract that emits it. The transfers and approvals beside it are always listed.
- Addresses are shortened to their first six and last four characters in sentences. The result card and the raw data show them in full.
- The Server Action has no rate limit. Add one at the edge before pointing it at a paid RPC endpoint, for example a Cloudflare rate limiting rule on `POST /`.

## Local development

```sh
pnpm install
pnpm dev          # http://localhost:3000
```

By default the app talks to `https://ethereum-rpc.publicnode.com`. Public RPCs can be flaky, and this one sometimes answers "not found" for an old transaction. Override it with a faster or dedicated endpoint in `.env.local`:

```sh
ETH_RPC_URL=https://eth.drpc.org
```

The variable is read on the server only. It has no `NEXT_PUBLIC_` prefix, so Next.js never puts it in the browser bundle, and a dedicated endpoint's API key stays private. When an RPC call fails, the browser gets a fixed message and the detail goes to the server log.

### Checks

```sh
pnpm lint         # ESLint, flat config. Type assertions, `!` and `any` are errors
pnpm typecheck
pnpm test         # Vitest. No network: the decoder runs on recorded receipts
pnpm build
```

`lib/decoder/fixtures/` holds the receipts of the 12 sample transactions, recorded from mainnet by `pnpm record-fixtures`. The tests decode them and also feed the decoder malformed and imitation logs. CI runs the four commands on every pull request.

To see what the live RPC returns today for the 12 sample txs (prints summaries, asserts nothing):

```sh
pnpm smoke
```

## Deploy to Cloudflare

This deploys as a **Cloudflare Worker** (via `@opennextjs/cloudflare`, configured in `wrangler.jsonc`), not the legacy Pages product. This repository links no live deployment.

Set `ETH_RPC_URL` as a Worker secret (`wrangler secret put ETH_RPC_URL`) to use a dedicated endpoint.

The build scripts pass `--dangerouslyUseUnsupportedNextVersion`. OpenNext refuses to build a Next.js major that is more than two years old, and Next.js 15 (released 21 October 2024) passed that mark in October 2026. The flag lets the build run on the latest 15.5 patch release until the app moves to Next.js 16.

### CI: Cloudflare Workers Builds (deploy on push)

Connect the repo in the Cloudflare dashboard (*Workers → Create → Connect to Git*) and set:

- **Build command:** `pnpm run cf:build`
- **Deploy command:** `pnpm run cf:deploy`

Both use the locally-installed `@opennextjs/cloudflare` bin via pnpm script PATH resolution. Don't use `pnpm dlx`, which fetches a differently-named package and fails with `ERR_PNPM_DLX_NO_BIN`.

### Manual deploy from your machine

```sh
pnpm dlx wrangler login   # one-time
pnpm deploy               # build + deploy
```

Local preview of the production worker bundle: `pnpm preview`.

## Project layout

```
app/
  actions.ts        Server Action: check input → decode → serialize
  page.tsx          Home page (hero + sample table)
components/
  hero.tsx          Input, decode flow, result + sample table wiring
  tx-result.tsx     Decoded result card + raw-data reveal
  sample-table.tsx  Clickable table of sample transactions
  ui/               shadcn-style Button / Input / Card (Panda-styled)
lib/
  viem.ts           RPC client (server only)
  parse-input.ts    Etherscan URL / hash → tx hash
  sample-txs.ts     12 real mainnet txs for one-click testing
  serialize.ts      BigInt-safe JSON for the server→client boundary
  serialized-tx.ts  The result's shape in the browser, with its type guard
  decoder/
    index.ts        Fetch the transaction, receipt and token metadata
    decode.ts       Receipt → decoded summary, no network
    logs.ts         Decode each log on its own, with layout checks
    describe.ts     Classify, then write the headline and summary
    pools.ts        Derive Uniswap pool addresses to check a Swap's emitter
    known-tokens.ts Token contracts shown by symbol alone
    token-info.ts   Clean a token's own name, symbol and decimals
    topics.ts       Pre-computed event signature hashes
    erc20-meta.ts   Token metadata via multicall (cached)
    format.ts       Address / amount / token label formatting
    types.ts        Decoded shapes
    fixtures/       Recorded receipts for the tests
scripts/
  smoke.ts          Decode the samples against the live RPC
  record-fixtures.ts  Record the samples' receipts for the tests
panda.config.ts     Panda + Leather preset
```

## Roadmap

- **Pre-execution simulation**: explain a transaction *before* it's signed (the highest-value next feature; this is where a connected wallet + wagmi come in).
- **Multi-chain**: Stacks, Bitcoin, Solana. Each is a separate decoder adapter (different RPC + data model), so it belongs in the larger product rather than this single-chain case study.
- **ENS resolution** for `from` / `to` addresses.
- **More protocols**: liquidity add/remove, staking, lending (Aave/Compound) heuristics.

## Licence

MIT. See [LICENSE](LICENSE).
