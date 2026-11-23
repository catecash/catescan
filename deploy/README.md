# Hosted devnet preview

`testnet.scan.catecash.com` currently shows the **Catecash devnet**, because a separate public testnet does not yet exist. The explorer checks the devnet chain name and genesis before returning chain data. Do not change the on-page label to testnet until an independent testnet is deployed and verified.

The app runs as `catecash` on `catecash-devnet-1` (`157.90.173.220`), bound to `127.0.0.1:3000`. It reads Zebra's local RPC cookie on each request, including after Zebra rotates it. The existing web host `cincobot-web` (`2.31.193.179`) runs Caddy and forwards `testnet.scan.catecash.com` to its own `127.0.0.1:3030`; a restricted SSH tunnel transports those requests to the app. Neither the explorer port nor Zebra RPC is publicly exposed.

The SSH key on the web host is restricted by the devnet host to port forwarding to `127.0.0.1:3000` from the web host's IP. The key cannot run remote commands. Caddy provides a publicly trusted origin HTTPS certificate once the Cloudflare DNS record is published.

Required Cloudflare DNS entry:

| Type | Name | IPv4 address | Proxy |
| --- | --- | --- | --- |
| A | `testnet.scan` | `2.31.193.179` | DNS only (gray cloud) |

This hostname has two labels before `catecash.com`, so Cloudflare's default Universal SSL certificate does not cover it while proxied. Keep this record **DNS only** to use Caddy's valid origin certificate directly. Proxying it requires Cloudflare Total TLS, an Advanced Certificate covering this exact hostname, or another suitable edge certificate. If proxying is enabled later, use Full (strict) origin TLS.

`scan.catecash.com` is reserved for a future mainnet explorer. Do not point it at the devnet node. Once a public testnet exists, deploy a separate node and indexer, then update the explorer's expected chain and genesis and its on-page network label.

Service files in this directory are installed on their respective hosts as `/etc/systemd/system/catescan.service` and `/etc/systemd/system/catescan-tunnel.service`. The Caddy site block on the web host is:

```caddyfile
testnet.scan.catecash.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3030
}
```
