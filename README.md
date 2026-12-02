# CateScan

[Get started with Codex](CODEX.md): installation, credentials, launch, and monitoring.

Explore Catecash blocks, transactions, and public chain activity.

CateScan serves separate Catecash devnet, testnet, and mainnet deployments. It reads the Catecash Zebra JSON-RPC interface and verifies both the reported chain name and genesis hash before serving chain data. Hosted instances run in Podman containers; see the [deployment notes](deploy/README.md) and [mainnet gateway deployment](deploy/mainnet.md).

## Run locally

Requires Node.js 20 or newer and a running Catecash Zebra devnet node with RPC enabled at `127.0.0.1:34342` (the port in `source/catecash-zebra/configs/catecash-devnet.toml`). No package installation is needed.

    npm start

Open http://127.0.0.1:3000. The page explains the connection state when the node is offline.

### Connect to catecash-devnet-1

For the existing Hetzner devnet at `157.90.173.220`, run:

    npm run start:hetzner-devnet

This command uses `~/.ssh/catecash_devnet_ed25519` to establish a loopback-only SSH tunnel to the remote Zebra RPC. It reads the remote RPC cookie into process memory, verifies the Catecash devnet chain and genesis through the normal API, and serves the explorer at http://127.0.0.1:3000. It requires SSH access to `root@157.90.173.220`. Stop it with Ctrl-C. The standalone `npm start` command still uses a local node at port 34342.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Web server port |
| `HOST` | `127.0.0.1` | Web server bind address |
| `CATESCAN_RPC_URL` | `http://127.0.0.1:34342/` | Catecash Zebra RPC URL |
| `CATESCAN_RPC_USER` / `CATESCAN_RPC_PASSWORD` | unset | HTTP Basic credentials if your RPC proxy requires them |
| `CATESCAN_RPC_COOKIE_FILE` | unset | Read Zebra's current RPC cookie for each request (takes precedence over user/password) |
| `CATESCAN_NODE_SOURCE` | `Local Zebra` | Node label shown in the explorer |
| `CATESCAN_EXPECTED_CHAIN` | `catecash-devnet` | Exact `getblockchaininfo.chain` value |
| `CATESCAN_EXPECTED_GENESIS` | devnet genesis | Exact hash returned by `getblockhash(0)` |
| `CATESCAN_PARTICIPATION_STATUS_URL` | unset | Optional trusted URL for the opt-in collector's read-only `/v1/status` endpoint |

For a future public testnet or mainnet, set the expected chain and genesis to the **published, independently verified** values for that network. Keep the node RPC on loopback or a private network, and put the web server behind TLS and a reverse proxy.

The hosted `scan-devnet.catecash.com` preview reads the isolated devnet chain. Its `/api/tokens/ADDRESS` route reads the local CATE-20 indexer and returns transparent token balances. The separate [`scan-testnet.catecash.com`](https://scan-testnet.catecash.com) preview reads the hosted testnet chain. Each instance labels its configured network and checks its genesis. See the [devnet](deploy/README.md) and [testnet](deploy/testnet.md) deployment notes.

## Current scope

- Latest blocks, block detail, and transaction detail.
- Search by block height, block hash, transaction ID, or transparent address.
- Transparent address balance and recent transaction IDs, using Zebra's address RPCs.
- Public shielded action counts, aggregate shielded pool balance, and each transaction's net pool changes. Individual shielded senders, recipients, payment amounts, and memos are not public chain data.
- Network snapshot with exact issued supply from Zebra's `chainSupply.chainValueZat` (including shielded pools), and mean block interval over up to 120 recent intervals compared with the 25-second target. The supply is unavailable when the node does not report it; the explorer does not infer a cap or estimate issuance from height.
- Interactive hash rate history with 1H, 1D, 1W, 1M, 6M, 1Y, and all-history views. The smallest sample interval is one minute. `/api/hashrate?range=1d&interval=5m` reads historical `getnetworksolps` estimates from the verified node, limits each response to about 240 samples, and caches it for one minute. Intervals describe sampling cadence, not a time-weighted average; the node estimate uses at most 120 preceding blocks. History before the chain genesis is unavailable.
- Optional opt-in active-worker count from a separate proof-of-work collector. It counts participating installations with verified work in the last five minutes. It does not count people or non-participating miners; the value is unavailable when the collector is not configured or cannot be reached. The explorer exposes only the aggregate count, never worker IDs.

The explorer displays transparent address balances and total received in **CATE**: 1 CATE = 100,000,000 catemoto. The address API retains exact atomic-unit values as decimal strings, and the browser converts them for display without floating-point rounding. Zebra's inherited RPC and code still use Zcash-derived names for the same integer base unit.

The shielded balance sums Sprout, Sapling, Orchard, and Ironwood `valuePools` reported by the verified node. A transaction's pool change comes from the public `valueBalanceZat` fields with the sign reversed: positive means net CATE entered that pool. Pool transfers and private payments can occur within the same transaction, so these figures do not reveal individual shielded payment amounts.

Catecash address formats are still being finalized. The address view lets the validator check a supplied transparent address and never assumes that a Zcash address is a Catecash address. This is a read-only explorer; it does not accept viewing keys or broadcast transactions.

## Development

    npm test

The server uses Node's built-in HTTP, fetch, and test modules; the frontend is plain HTML, CSS, and JavaScript. The API lives under `/api/` and exposes read-only explorer methods.

The chart uses the locally bundled [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) 5.3.0 standalone build, licensed under Apache-2.0. Its license is in `public/vendor/lightweight-charts.LICENSE` and the page includes TradingView attribution.
