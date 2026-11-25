# Catecash mainnet explorer

CateScan runs in a Podman container on the separate wallet gateway,
`178.105.239.117`, as `catescan-mainnet-gateway.service`. It reads that host's Zebra at
`127.0.0.1:34332` using the local RPC cookie. It verifies
`catecash-mainnet` and genesis
`050bf7476db81684aeb38337fc931bd8bc4480fde43fb0a14fef172f85c5c323`
before serving chain data. The explorer listens on `127.0.0.1:3001`.

Caddy serves `scan.catecash.com` on the gateway's existing public HTTPS port
443 and proxies GET and HEAD requests to CateScan. The gateway UFW allows
public 22 and 443, private P2P 34333 only from the two named miner hosts, and
keeps Zebra RPC 34332, Zaino 34337, and CateScan 3001 on loopback. The miners
need no explorer firewall rule. The wallet gRPC route on
`wallet.catecash.com` remains separate.

Set the Cloudflare A record for `scan.catecash.com` to `178.105.239.117`.
Temporarily use **DNS only** while Caddy obtains the origin certificate over
TLS-ALPN on port 443. Cloudflare proxy can be enabled after the certificate
is valid. Renewals need the same temporary DNS change or a durable origin
certificate method; the gateway keeps port 80 closed.

Verify after the origin certificate is issued:

```sh
curl -fsS https://scan.catecash.com/api/status
curl -fsS 'https://scan.catecash.com/api/blocks?size=10'
```

On the gateway, check `systemctl is-active catescan-mainnet-gateway caddy`
and `ss -ltn` for loopback port 3001. The app files are in
`/opt/catescan-mainnet-candidate`. The service definition is
[`catescan-mainnet-gateway.service`](catescan-mainnet-gateway.service), and
the Caddy source is [`utilities/mainnet-wallet-Caddyfile`](../../../utilities/mainnet-wallet-Caddyfile).

On 2026-11-24 UTC, the local status and block-list APIs reported the live
mainnet chain at height 40 with the expected genesis. Caddy obtained a valid
origin certificate while the DNS record was temporarily set to DNS only.
After Cloudflare proxy was restored, public HTTPS returned the expected chain
and genesis at height 53 with ten recent blocks. The browser rendered the
explorer at height 57 with the node connected and recent blocks listed.
