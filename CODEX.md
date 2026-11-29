# Codex quick start: CateScan explorer

## Start with Codex

Open this repository as the Codex workspace and ask Codex to read `AGENTS.md` (if present), `README.md`, and this guide. Tell it your operating system, target network, and whether you want a local preview or a hosted instance. Let it inspect the current branch, available tools, and configuration before it changes anything. Ask it to report the commands it ran and the observed result.

## Credentials

Give Codex **paths and variable names**, never secret values in a prompt. Put API keys, RPC cookies, OAuth credentials, wallet material, and SSH keys in ignored local files or restricted host secret storage. If a service needs a secret, mount a read-only file from outside the Docker build context. Keep server-side secrets out of Git, image layers, build arguments, and container environment variables. Client API keys embedded in browser or mobile builds can be extracted by users; use only keys intended for public clients. Public payout and receiving addresses are configuration, not private keys. Have Codex check tracked and staged files for secrets before any commit or push.

## Install and verify

Node.js 20+; no package install is required. With local Zebra RPC on `127.0.0.1:34342`, run `npm start`, open `http://127.0.0.1:3000`, and run `npm test`.

## Configuration for this repository

Set `CATESCAN_RPC_COOKIE_FILE` to a restricted local file when RPC requires a cookie. `CATESCAN_RPC_USER` and `CATESCAN_RPC_PASSWORD` exist for a private proxy; prefer the cookie file and never commit credentials. Configure `CATESCAN_EXPECTED_CHAIN` and `CATESCAN_EXPECTED_GENESIS` for the selected network.

## Launch and monitor

For hosted containers follow `deploy/README.md` and its network-specific files. Build from the reviewed source, preview on a separate loopback port, then promote devnet → testnet → mainnet. Verify `/api/status` reports the expected chain/genesis and inspect container logs after each stage.

## Prompt to give Codex

> Run CateScan locally against my loopback Catecash node, verify `/api/status` chain and genesis, run tests, then prepare a container deployment plan using `deploy/README.md`.

Ask Codex to state the target repository, branch, network, and proposed changes before any push or hosted deployment. For production, have it follow the repository’s release runbook and verify the running instance after the change.
