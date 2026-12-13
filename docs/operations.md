# Operations: the node box

Handed's Fiber nodes run on one Linux box with no inbound port. Copies of the box scripts are in `scripts/box-*` so they're versioned. The live copies sit in the node directory.

## What runs

| Process | What it does |
| --- | --- |
| `fnn` hub (RPC 127.0.0.1:8227) | Receives escrow payments; creates, settles and cancels hold invoices |
| `fnn` payer (RPC 127.0.0.1:8237) | Test payer for end-to-end tests only |
| `watchdog.mjs` | Every 20 s, reconnects the hub to bracer and bottle and the payer to bottle. The nodes lose peers and don't reconnect by themselves. Connections go by IP, because this box's DNS returns fake IPs for `*.fiber.channel`. |
| `next start` on :3000 | The local app |
| `src/worker/relay.ts` (`npm run relay`) | Relay worker for the hosted site (see below). Only runs when `relay.env` exists. Log: `relay.log`. |

## Surviving restarts

This box has no cron, systemd or boot hook (PID 1 is `tini`), so nothing can start by itself after the box is replaced or rebooted. Instead:

- `supervise.sh` checks every 15 s and restarts whichever of the processes above has died. Its log is `supervise.log`.
- `up.sh` starts the supervisor if it isn't running. It's safe to run any time. **After a restart, run `up.sh` in the node directory once.** An agent or a scheduled routine can run it too.
- The node password is read from a file by `start.sh` and is never printed.

## Hosted deployment (Vercel): the relay

```
Browser ──▶ Vercel (Next.js) ──writes job / reads store──▶ Turso (libSQL, hosted)
                                                              ▲  outbound polling only
                         node host: relay worker ───────────────────┘
                                  └──▶ hub RPC 127.0.0.1:8227 (invoice methods only)
```

- The site (`HANDED_FIBER=relay`, `HANDED_STORE=db`) never calls the node. Each node call becomes a row in the `jobs` table; the site waits for the answer (20 s timeout). The links themselves are one versioned document in the `kv` table, and every write checks the version, so the site and the worker can't overwrite each other.
- The relay worker on the box polls the job table (every 100 ms while busy, 500 ms when idle), claims a job and its parameters in one statement, runs it on the hub and writes the result back. As jobs it only runs `new_invoice`, `get_invoice`, `settle_invoice`, `cancel_invoice`, `node_info` and the read-only `parse_invoice`. Channel and fund operations are refused, and so is `send_payment`: the site can't ask the worker to pay anything. The box needs no inbound port.
- Escrow timing runs on the worker, not the site. Every second it checks the open links: paid → held, auto-release after the review window, expiry, and the **hold-limit safety**. If a payment is still held or disputed 24 h (`HANDED_HOLD_SAFETY_MARGIN_HOURS`) before its hold limit, the worker refunds a disputed payment and releases a held one, and marks it `closedBy: hold-limit`. The worker writes to the database only when a link changes. The 5 Dec findings show why: the upstream peer force-closed the channel about 2 h 39 m before a held payment's limit.
- **Withdrawals** are paid by the worker, not by a job. A freelancer's request is a `withdrawals` record in the store (the site checks the invoice with `parse_invoice` and reserves the amount from their released balance in one versioned write; each payment hash is accepted once). The worker's withdraw loop claims a `pending` record, re-reads the invoice and checks it matches the record, applies the caps (`HANDED_MAX_WITHDRAW_CKB` per withdrawal, `HANDED_MAX_WITHDRAW_DAILY_CKB` per 24 h, defaults 500 and 2000), then calls `send_payment` from the hub with a 1 CKB fee ceiling and waits for the result. After a restart it looks the payment up by hash and never pays twice. A failed payment frees the reserved amount. Deploy order for this release: restart the worker first (it is backward compatible), then deploy the site.
- Secrets: the database token lives only in Vercel env and `relay.env` in the node directory (chmod 600). The store holds invoice preimages, so the token protects them. A node-side preimage vault is on the roadmap.
- **Judge test payments** (`HANDED_JUDGE_TEST_PAY=true` on the site and the worker). The site's pay-test route only records a request on the link, after checking the amount (`HANDED_TEST_PAY_MAX_CKB`, default 2), the per-connection count (`HANDED_TEST_PAY_PER_IP_DAILY`, default 6, by hashed IP) and the daily total (`HANDED_TEST_PAY_DAILY_CKB`, default 60). The worker's test-pay loop claims each request, checks the limits again and pays the link's own invoice from the payer node (`FIBER_PAYER_RPC_URL`). Released money from a test payment is shown on the dashboard but never counted as withdrawable, so it stays inside Handed's own nodes.
- `scripts/deploy-preview.sh` deploys a **preview** (never to the production project `use-handed`; see the note below) with these settings, reading the secrets from files in the node directory. KeyWay only accepts the registered origins (`http://localhost:3000`, `https://use-handed.vercel.app`), so the KeyWay wallet works on the production domain and locally, not on preview URLs.
- Local test of the relay: point the site and the worker at the same `HANDED_DB_URL=file:/…/relay.db`. `RELAY_SIMULATED_DB_RTT_MS` (worker, test only) adds a delay to each job-queue query to imitate the hosted database.

Measured 5 Dec 2026 (box → Turso aws-us-east-1, warm HTTPS round trip: 178 ms; a new connection 0.73 s). The relay end-to-end suite (6 paths, paying from the payer node like a real client) passes with the site in relay mode against a local file database, both with no added delay and with 178 ms added to each worker query.

### Why not a tunnel

The first design put an authenticated gateway on the box behind a Cloudflare quick tunnel. On this box the tunnel can't run: quick-tunnel requests got HTTP 429, and when one did get a URL (09:49 WAT) cloudflared couldn't reach Cloudflare's edge (QUIC timed out; over HTTP/2 the TLS handshake ended with EOF). Outbound SSH (localhost.run) is closed too. The relay needs only outbound HTTPS, which works.

### Vercel preview vs production (learned 5 Dec 2026)

`vercel link --project use-handed` creates the project if it doesn't exist, and a project's **first deployment is always assigned to Production**, whatever flags you pass. That happened once on 5 Dec at 12:37 WAT: the first preview run created `use-handed` and went live at `use-handed.vercel.app`. I removed that deployment about two minutes later. The project now exists and has no deployments. The preview script therefore uses its own project (`handed-preview`) and refuses `use-handed`. A fresh `handed-preview` project also needs one first deployment (production of that throwaway project) before previews can be created.

Measured 5 Dec 2026 with the site (local, relay mode) and the worker on the box against the real Turso database: creating a pay link with its invoice took 2.1 to 2.3 s (5 runs: 2078, 2186, 2320, 2178, 2333 ms). From Vercel the site-to-database legs are shorter (same AWS region), but the box-to-database legs stay. Hold at pay: 4.0 s (approve path), refund 8.6 s, three milestones all held in 7.1 s. All 6 paths passed.

**Second lesson (5 Dec, 12:47 WAT):** `vercel link` also connected the GitHub repo to the project. My next `git push` then created a Production deployment in both `use-handed` and `handed-preview` by itself, without any env vars (so with no node or database access). `use-handed.vercel.app` served it for about three minutes until I removed it. Both projects are now disconnected from git (`vercel git disconnect`). Before any real deploy, check `vercel project inspect` for a Git connection, and re-link on purpose.
