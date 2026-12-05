# Operations: the node box

Handed's Fiber nodes run on one Linux box with no inbound port. Copies of the box scripts are in `scripts/box-*` so they're versioned. The live copies are in the node directory (`/workspace/handed-node`).

## What runs

| Process | What it does |
| --- | --- |
| `fnn` hub (RPC 127.0.0.1:8227) | Receives escrow payments; creates, settles and cancels hold invoices |
| `fnn` payer (RPC 127.0.0.1:8237) | Test payer for end-to-end tests only |
| `watchdog.mjs` | Every 20 s, reconnects the hub to bracer and bottle and the payer to bottle. The nodes lose peers and don't reconnect by themselves. Connections go by IP, because this box's DNS returns fake IPs for `*.fiber.channel`. |
| `next start` on :3000 | The local app |
| `scripts/rpc-proxy.mjs` on 127.0.0.1:8300 | Authenticated gateway for a serverless deployment (see below) |
| `cloudflared` quick tunnel | Public HTTPS URL for the gateway. Only runs when `deploy.enabled` exists. |

## Surviving restarts

This box has no cron, systemd or boot hook (PID 1 is `tini`), so nothing can start by itself after the box is replaced or rebooted. Instead:

- `supervise.sh` checks every 15 s and restarts whichever of the processes above has died. Its log is `supervise.log`.
- `up.sh` starts the supervisor if it isn't running. It's safe to run any time. **After a box restart, run `/workspace/handed-node/up.sh` once.** An agent or a scheduled routine can run it too.
- The node password is read from a file by `start.sh` and is never printed.

## Serverless deployment (Vercel) with the node on this box

```
Browser ──▶ Vercel (Next.js app, server routes) ──HTTPS + bearer token──▶ tunnel ──▶ rpc-proxy (127.0.0.1:8300) ──▶ hub RPC (127.0.0.1:8227)
                                                                                         └──▶ deploy-store.json (the deployment's data)
```

- The Fiber RPC is never public. The gateway rejects any request without the bearer token. It only forwards `new_invoice`, `get_invoice`, `settle_invoice`, `cancel_invoice`, `node_info` and `parse_invoice`, so no channel or fund operations go through it.
- Serverless functions have no lasting disk, so the app keeps its store on the box too (`HANDED_STORE_URL`). The gateway takes one write lock at a time (30 s timeout).
- Disputes are released or refunded at `/review`, which needs `HANDED_REVIEW_KEY` on a public deployment. Open `/review?key=…` once per browser tab.
- Test payments (`ALLOW_TEST_PAY`) stay off on a deployment.
- `scripts/deploy-preview.sh` deploys a **preview** (never production) with these settings. It reads the secrets from files in the node directory.
- **Status on this box (5 Dec 2026): the tunnel can't run here.** The first quick-tunnel requests got HTTP 429. When one did get a URL (09:49 WAT), cloudflared couldn't connect to Cloudflare's edge: QUIC timed out, and over HTTP/2 the TLS handshake ended with EOF. The box's outbound network doesn't let tunnel traffic through, and outbound SSH (localhost.run) is closed too. The gateway itself works and was tested locally. Ways forward: run the node box (or just the gateway plus the node) on a small VPS with a public port, or switch to an outbound-only relay where the box polls the deployment for work.
- Limits: a quick-tunnel URL changes whenever the tunnel restarts, and then the preview has to be redeployed. A named Cloudflare tunnel (needs a Cloudflare account) would give a stable hostname. KeyWay only accepts the origins registered for the app ID (`http://localhost:3000`, `https://use-handed.vercel.app`), so the KeyWay wallet works on the production domain, not on preview URLs.

Verified locally, 5 Dec 2026: the full end-to-end suite (`scripts/e2e-escrow.mjs`, 6 paths) passes with the app using the gateway for both the RPC and the store, with the reviewer key enforced.
