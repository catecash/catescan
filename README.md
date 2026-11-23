# CateScan

Explore Catecash blocks, transactions, and public chain activity.

CateScan is an early explorer for the **Catecash devnet**. It reads the Catecash Zebra JSON-RPC interface and verifies both the reported chain name and genesis hash before serving chain data. It does not imply that Catecash mainnet is live.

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

For a future public testnet or mainnet, set the expected chain and genesis to the **published, independently verified** values for that network. Keep the node RPC on loopback or a private network, and put the web server behind TLS and a reverse proxy.

The hosted `testnet.scan.catecash.com` preview currently reads the isolated `catecash-devnet` chain. No separate public Catecash testnet has been launched; the explorer labels the chain as devnet until that changes. See [deployment notes](deploy/README.md).

## Current scope

- Latest blocks, block detail, and transaction detail.
- Search by block height, block hash, transaction ID, or transparent address.
- Transparent address balance and recent transaction IDs, using Zebra's address RPCs.
- Public shielded action counts. Shielded senders, recipients, amounts, and memos are not public chain data.

The explorer displays atomic Catecash amounts as **catemoto**: 1 CATE = 100,000,000 catemoto. Zebra's inherited RPC and code still use Zcash-derived names for the same integer base unit; CateScan does not rescale the values.

Catecash address formats are still being finalized. The address view lets the validator check a supplied transparent address and never assumes that a Zcash address is a Catecash address. This is a read-only explorer; it does not accept viewing keys or broadcast transactions.

## Development

    npm test

The server uses Node's built-in HTTP, fetch, and test modules; the frontend is plain HTML, CSS, and JavaScript. The API lives under `/api/` and exposes read-only explorer methods.
