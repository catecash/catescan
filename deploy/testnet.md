# Hosted Catecash testnet explorer

The dedicated `catecash-testnet-explorer` VM (`2.28.235.78`) runs CateScan in a Podman container on `127.0.0.1:3000`, under the `catescan` UID/GID. A restricted SSH key reaches only node 2's loopback Zebra RPC at `127.0.0.1:34352`; it is limited to the explorer VM's public IP and cannot open a shell. The [service](catescan-testnet.service) depends on the [tunnel](catescan-testnet-tunnel.service). The [Caddy site](Caddyfile.testnet) publishes `https://scan-testnet.catecash.com` through Cloudflare.

The explorer requires chain `catecash-testnet` and genesis `15999c77e978a180c2f3fe2ec8478f8123e5c923f20bedaaf1b156fc38c4dda2` before serving chain data. Its status API returns both values. The page labels itself as testnet, including before the first API response.

Local validation on the explorer host:

```sh
systemctl status catescan-testnet-tunnel catescan-testnet
curl -fsS http://127.0.0.1:3000/api/status
```

DNS: `scan-testnet.catecash.com` A → `2.28.235.78`, Cloudflare Proxied. Keep this separate from `scan-devnet.catecash.com` and the planned mainnet name `scan.catecash.com`.

On 2026-11-24 UTC, the public page, `/api/status`, and `/api/blocks?size=10` returned HTTP 200 with valid TLS. The page displayed `CATECASH TESTNET EXPLORER`, and status reported chain `catecash-testnet` with genesis `15999c77e978a180c2f3fe2ec8478f8123e5c923f20bedaaf1b156fc38c4dda2`. At height 106, CateScan and both nodes reported the same tip.
