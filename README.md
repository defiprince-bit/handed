# Handed

**Pay links over the Fiber Network, with escrow that protects the freelancer.**

A freelancer creates a pay link. The client opens it and pays from a browser wallet (CKB KeyWay), with no account on Handed. The payment travels over a Fiber channel and lands in seconds. The money is held in escrow until the client approves the work, and it releases to the freelancer automatically when the review window ends, unless the client opens a dispute with a reason.

Built for the Nervos *Show Me the Use Case: Fiber Network Product Hackathon* (build window 4–18 Dec 2026). New project, new code.

> Status: work in progress, testnet only.

## The problem

Getting paid across borders is slow and expensive for freelancers, and fixed-price work carries a second risk: the client can receive the work and then never approve payment. Handed tackles both: instant settlement over Fiber, and an escrow that cannot be held hostage forever.

## How escrow protects the freelancer

Handed uses Fiber **hold invoices**. When the client pays, the funds are locked in the payment; only Handed's server holds the preimage that releases them.

- **The client can't pull the money back.** Once paid, a hold invoice is either settled (released to the freelancer) or cancelled (refunded) by Handed, not by the payer.
- **Auto-release.** If the client doesn't approve or dispute within the review window, the money goes to the freelancer. Silence is not a veto.
- **Disputes need a reason.** A client who disputes must say why. In v1, disputes are reviewed manually.
- **Milestones.** Large jobs are split, so a bad client can hold up one piece, not the whole job.
- **Client track record.** Approvals, disputes and auto-releases build a visible history for each client.

The release window has to fit inside how long Fiber lets a hold stay locked; we are measuring that on testnet and will document the result here.

## Money plan (proposal, to validate with ~5 freelancers)

- **Who pays:** the receiver (freelancer), a small percentage per payment received through a link. Working proposal: about **0.5%**, kept under the receive fees some cross-border accounts charge.
- **First payments free:** the first N payments on a new account carry no fee (N to be set after validation).
- **Network fee:** the client (payer) covers the Fiber routing fee, so the freelancer's only cost is our cut.
- Our fee is app-side accounting shown as its own line on the receipt; the Fiber routing fee is shown separately.
- We do not claim to be cheaper overall than any named service; fiat cash-out is not built yet (see below).

## Architecture

```
Client (browser wallet)      Handed server                     Freelancer (browser)
  opens pay link  ───────▶   API: create hold invoice  ◀──────  "Request payment"
  pays via KeyWay ───────▶   Fiber node (testnet)      ──────▶  balance + receipt
                             settle / cancel / auto-release
```

- We run our own Fiber node (v0.10.1, testnet). Its JSON-RPC stays on the server (`src/lib/fiber.ts`) and is never exposed to the browser.
- Invoice status is verified server-side.
- Hosted site (Vercel): relay mode. The site never calls the node; it writes invoice jobs to a hosted Turso (libSQL) database and a relay worker on the node box polls it, runs only invoice methods on the hub and writes results back. Auto-release and the hold-limit safety (settle or cancel 24 h before a hold's limit) run on that worker. Details: [docs/operations.md](docs/operations.md).

## What works and what's mocked

| Part | Status |
| --- | --- |
| Pay link → Fiber hold invoice → paid/held | working on testnet |
| Client approve (settle) or auto-release after the review window | working on testnet |
| Dispute with a reason, then manual review: release or refund (cancel) | working on testnet |
| Milestones (each milestone its own hold invoice) | working on testnet (approve / dispute→refund / auto-release per milestone) |
| Client track record (paid, approved, disputed, auto-released, refunded) | working (local stats, v1) |
| Receipt / proof of payment (`/r/[id]`) | working |
| Landing page and freelancer dashboard | working |
| Asset | **Testnet CKB, stand-in for RUSD** (the Stable++ faucet needs a JoyID browser wallet; we have not claimed RUSD yet) |
| Cash-out to a local bank | **mocked**, labelled "coming later" |
| "Pay from any Fiber wallet" (QR code of the hold invoice + Copy; the page polls the same way) | working |
| Browser wallet (CKB KeyWay) hand-off | working through the KeyWay React SDK (registered app ID, see [docs/keyway-handoff.md](docs/keyway-handoff.md)). Real-browser test on 4 Dec: signed in, opened a channel, payment held at 10:50 WAT. Copy-invoice fallback always works; a local "Pay with test node" helper is used for tests |
| Hosted site through the relay (no inbound port on the node box) | working locally end to end (6 paths); hosted preview waiting on a database token |
| Mainnet | out of scope |

Measured Fiber timings and hold-timeout findings: [docs/fiber-testnet-findings.md](docs/fiber-testnet-findings.md).

## Run locally

You need a Fiber v0.10.1 testnet node. RPC stays on the server (`FIBER_RPC_URL`).

```bash
cp .env.example .env.local   # point FIBER_RPC_URL at your fnn node (server-side only)
npm install
npm run dev
```

- `/` landing page
- `/dashboard` freelancer dashboard: balance, held, pay links with statuses, client track record
- `/new` create a pay link (optional milestones)
- `/pay/[id]` client: pay, approve, or report a problem
- `/p/[id]` freelancer: waiting, held, received, or disputed
- `/cash-out` mocked cash-out
- `/r/[id]` receipt / proof of payment
- `/review` v1 manual dispute review (needs `HANDED_REVIEW_KEY` when set)
- `GET /api/health` reports whether the server can reach the Fiber node

To exercise escrow against a second local node, set `FIBER_PAYER_RPC_URL` and `ALLOW_TEST_PAY=true`, then run `node scripts/e2e-escrow.mjs` while the app is running.

Switching to RUSD: set `NEXT_PUBLIC_HANDED_ASSET=rusd`. Invoices then carry the RUSD xUDT type script (8 decimals, Stable++ testnet values by default; override with `RUSD_*`), and amounts display in dollars. Operations, restarts and deployment: [docs/operations.md](docs/operations.md).

## Credits

Open-source Fiber projects we build on or learn from (MIT): [CKB KeyWay](https://github.com/officialcmg/ckb-keyway), [FiberNuts](https://github.com/code3ks/fibernuts), [Fiber LSP Kit](https://github.com/calledAdo/fiber-lsp-kit), [Clasp](https://github.com/Enoch208/Clasp), and [Fiber](https://github.com/nervosnetwork/fiber) itself.
