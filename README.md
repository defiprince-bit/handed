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

## What works and what's mocked

| Part | Status |
| --- | --- |
| Fiber testnet node + channels | in progress |
| Pay link → invoice → paid → receipt | in progress |
| Hold-invoice escrow (settle / refund / auto-release) | in progress |
| Asset | Testnet RUSD if obtainable; otherwise testnet CKB, clearly labelled as a stand-in for RUSD |
| Cash-out to a local bank | **mocked**, labelled "coming later" |
| Mainnet | out of scope |

## Run locally

```bash
cp .env.example .env.local   # point FIBER_RPC_URL at your fnn node (server-side only)
npm install
npm run dev
```

`GET /api/health` reports whether the server can reach the Fiber node.

## Credits

Open-source Fiber projects we build on or learn from (MIT): [CKB KeyWay](https://github.com/officialcmg/ckb-keyway), [FiberNuts](https://github.com/code3ks/fibernuts), [Fiber LSP Kit](https://github.com/calledAdo/fiber-lsp-kit), [Clasp](https://github.com/Enoch208/Clasp), and [Fiber](https://github.com/nervosnetwork/fiber) itself.
