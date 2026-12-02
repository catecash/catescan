# Hosted devnet preview

The devnet explorer image `localhost/catescan:cate20-balances` forwards
`/api/tokens/ADDRESS` to the CATE-20 indexer on loopback port 18080. The
indexer runs as a separate Podman service. The previous explorer unit remains
at `/etc/systemd/system/catescan.service.pre-cate20` for rollback.

## Container deployment

The hosted devnet, testnet, and mainnet explorer services run the same source release,
`localhost/catescan:tip-observed-6fc58b8`, built from `Containerfile` with Podman.
Devnet and mainnet use ARM64; testnet uses x86_64. Build testnet from the same
reviewed source bundle for its architecture. The ARM64 image can be copied
unchanged from devnet to mainnet.
Promote in that order. Build and verify each network on a separate loopback
port before replacing its explorer systemd unit. The units use host networking
to reach their loopback RPC or SSH tunnel, while the app itself listens only on
loopback. Devnet and mainnet mount the node's RPC cookie directory read-only at
`/run/secrets/rpc`; the cookie is never included in the image or passed as an
environment variable. The container runs under the service account's numeric
UID/GID with a read-only root filesystem and no Linux capabilities.

The previous unit is backed up on each host as
`/etc/systemd/system/<unit>.pre-tip-observed-6fc58b8`. After a unit change, run
`systemctl daemon-reload`, restart only that explorer service, and verify its
local `/api/status`, public `/api/status`, and page. The status should report the
expected chain, nonempty `totalSupplyZat`, and `averageBlockSeconds`. Restore
the backed-up unit and restart the explorer if verification fails.

On 2026-11-27, commit `8481487` aligned every historical Sol/s sample with the
snapshot's 120-block averaging window. The release archive contained only
`Containerfile`, `server.mjs`, and `public/` (SHA-256
`a6922e8d3fc64bea1d6aa5ce8fd61b80333dda1c23b2f7ceb21300caa9ec59f0`).
The 15 local API tests passed, and an isolated Docker preview with a mock node
showed matching snapshot and chart values. The same archive was built and
previewed against the verified node on a separate loopback port on each host,
then promoted devnet → testnet → mainnet. Each running image serves `server.mjs`
SHA-256 `8daf94778f27a140e41964b5050f2895ec605a0b6369ed0eb18b48dc4fd19a51`
and `public/index.html` SHA-256
`308466d678b7e23bb51b83d0c99d3b539f7819d4701ca8950f12ee6ee39fb532`.
Local status/chart and public page checks passed after each switch. Mainnet's public status and
1-minute chart agreed at height 12,157 (14 Sol/s); the page and script passed
the public asset checks. The previous unit on each host is saved as
`<unit>.pre-solps-8481487`, and the previous image remains available for rollback.

On 2026-11-27, commit `6fc58b8` was promoted devnet → testnet → mainnet as
`localhost/catescan:tip-observed-6fc58b8`. All hosts received the same source
bundle (SHA-256
`f10c7f89fa8f7c2169dd6030482707244e4f725210b3e0d4197c849e2258d030`).
Each image passed a separate loopback preview for chain and genesis identity,
the observed-tip status field, block data, and the updated script. Local and
public status checks passed after each switch, and all three public scripts
matched the reviewed SHA-256. On mainnet, the gateway advanced from height
11,443 during preview to 11,446 at the final public check. The previous units
and images remain available for rollback.

On 2026-11-27, commit `a7e920c` was promoted devnet → testnet → mainnet as
`localhost/catescan:block-age-display-a7e920c`. All three hosts received the
same source bundle (SHA-256
`ad014859baa0d7b94d2c4d1f56ce058950d1df9633c568a8d348133c3bd37a88`).
Each image passed a separate loopback preview for chain and genesis identity,
block data, and the exact updated JavaScript and CSS. Local and public status
checks passed after each service switch; the public assets matched the reviewed
hashes. Mainnet's explorer gateway and two mining nodes reported the same tip
during a multi-minute gap, so the new waiting indicator describes a chain-wide
delay while the node remains connected. The previous units and images remain
available for rollback.

On 2026-11-27, commit `871d343` was promoted devnet → testnet → mainnet as
`localhost/catescan:block-ages-871d343`. Each host received the same verified
source bundle, with SHA-256
`51e7e89a48a106afce7dbae0bb611be0ee6ca8a0a1c92491419770e8ec98581e`.
Each image passed a separate loopback preview for chain and genesis identity,
block data, and the updated page and script before its service changed. Local
and public checks passed after each promotion. The previous unit is saved as
`<unit>.pre-block-ages-871d343`, and the previous image remains available.

On 2026-11-25, `hashrate-chart-1` was promoted devnet → testnet → mainnet.
Each new container was first checked on a separate loopback port for chain
identity, the page, and one-minute history. After promotion, all three public
pages served the chart. Mainnet's public history API returned samples for 1D,
1W, 1M, 6M, 1Y, and all-history views. The previous systemd unit is retained
on each host as `<unit>.pre-hashrate-chart`; the previous image remains locally.

`scan-devnet.catecash.com` shows the **Catecash devnet**. The explorer checks the devnet chain name and genesis before returning chain data.

On 2026-11-25, commit `a3cf078` was promoted devnet → testnet → mainnet. Each host built its image from a `git archive` of that commit, with only `Containerfile`, `server.mjs`, and `public/` transferred. Each image passed a separate loopback preview check for the expected chain, genesis, non-null shielded pool balance, and updated page before its systemd unit changed. Local and public status and page checks passed after each switch. The previous unit is saved as `<unit>.pre-shielded-pools`, and the `hashrate-chart-1` image remains available for rollback. Mainnet's public transaction API also returned the new `poolChangesZat` field.

On 2026-11-23, Cloudflare rejected TLS for the old two-level hostname
`testnet.scan.catecash.com`, which its Universal SSL certificate did not cover.
The explorer moved to a first-level hostname to
keep Cloudflare proxy enabled with Universal SSL. Caddy serves HTTPS at the
origin. Both certificates validated, and the public page and status API
returned HTTP 200 through Cloudflare on 2026-11-23.

The devnet hostname is `scan-devnet.catecash.com`. Its DNS record points to
the web host. After Caddy was updated, the public page returned HTTP 200 and
the status API reported `catecash-devnet` on 2026-11-23.

The app container runs under the `catecash` UID/GID on `catecash-devnet-1` (`157.90.173.220`), bound to `127.0.0.1:3000`. It reads Zebra's local RPC cookie on each request, including after Zebra rotates it. The existing web host `cincobot-web` (`2.31.193.179`) runs Caddy and forwards `scan-devnet.catecash.com` to its own `127.0.0.1:3030`; a restricted SSH tunnel transports those requests to the app. Neither the explorer port nor Zebra RPC is publicly exposed.

The SSH key on the web host is restricted by the devnet host to port forwarding to `127.0.0.1:3000` from the web host's IP. The key cannot run remote commands. Caddy provides a publicly trusted origin HTTPS certificate. Set Cloudflare SSL/TLS encryption mode to Full (strict) after confirming the certificate is valid.

Required Cloudflare DNS entry:

| Type | Name | IPv4 address | Proxy |
| --- | --- | --- | --- |
| A | `scan-devnet` | `2.31.193.179` | Proxied (orange cloud) |

Cloudflare Universal SSL covers this first-level hostname in a full-setup zone. Use Full (strict) origin TLS after Caddy obtains a certificate for the hostname.

`scan.catecash.com` is the planned name for a future mainnet explorer. The [testnet explorer](testnet.md) runs on a dedicated VM and checks its separate chain and genesis. Keep the devnet node and explorer on their current addresses.

Service files in this directory are installed on their respective hosts as `/etc/systemd/system/catescan.service` and `/etc/systemd/system/catescan-tunnel.service`. The Caddy site block on the web host is:

```caddyfile
scan-devnet.catecash.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3030
}
```
