# Handed

Handed is a pay link for freelancers, with escrow built in. You send your client one link, and they pay through it. The money doesn't go to you straight away. It's held until they approve the work, and if they say nothing for 48 hours, it's released to you.

For now it runs on the Fiber Network testnet, and the amounts are testnet CKB, a stand-in for RUSD dollars.

## Why I built it

I'm Douglas. I build for crypto and web3 clients, and I know a lot of freelancers and creators here in Nigeria. Getting paid for work you already delivered should not be a worry, but for many people it is.

So before I built any more of it, I asked three creators how they get paid. It's a small sample, so I treat it as a guide, not proof.

- The first one sold ₦10,000 of goods on credit. The client kept postponing and never paid, and by the time money like that comes, inflation has already eaten some of it.
- Another was paid upfront for an NFT job, then the client refused the rest when the mint did badly.
- The third works with Nigerian clients by bank transfer and had no late payments this year. Even so, they said escrow would help a lot with new clients, because the worry there was clients sitting on approval after the work is done.

Two of the three wanted escrow, and all three were fine with a 0.5% fee. What all three worried about was how the client pays. Two said a crypto wallet will put clients off, and one never clicks payment links at all. Two need cash-out to a local bank before they would use it for real. Those answers changed the product, and I'll say how further down.

## What it does

0. First you set up once. You sign in with a wallet through KeyWay (an email code, nothing to install) and choose the name your clients will see. There is no pre-made demo account.
1. Then you create a link with an amount and a note. If it's a big job, you can split it into milestones.
2. Your client opens the link and sees your name, your record (how many payments were paid, approved and disputed), the amount, and the fees.
3. They can pay with a KeyWay wallet (you sign in with email, no app and no seed phrase), or from any Fiber wallet by scanning a QR code.
4. Once they pay, the money is held, and both of you see a countdown: "Auto-releases in 47h unless you report a problem".
5. From there, the client approves and you get paid. Or they do nothing and it releases after 48 hours. Or they report a problem with a written reason, and it goes to review.
6. After that, both sides get a receipt.
7. To get your money out, you withdraw released money to your own wallet. You paste a Fiber invoice from it, and Handed pays it over Fiber. Held money can't be withdrawn.

There's also a dark and a light theme in the app. It follows your device by default, and the switch is in the menu. Every page has a way back to the website too.

## How the escrow works

Each pay link is a Fiber hold invoice. My server creates the invoice with a payment hash, and only my server knows the secret (the preimage) that claims it.

When the client pays, the payment reaches my node and waits there. At that point the client can't pull it back, and the freelancer doesn't have it yet. If the client approves, or 48 hours go by with no reply, the server settles the invoice and the freelancer is paid. If a problem is reported and upheld, the server cancels the invoice and the client gets everything back, with no fee.

Milestones work the same way, each one as its own hold invoice. So if there's a problem with one part of a job, it doesn't hold up the rest.

The testnet taught me something here. A held payment can't stay held forever. When one of mine got close to its lock limit, the peer in front of my node force-closed the whole channel, about 2 h 39 min before the limit. So every hold here has a 4-day limit, and the review window is 48 hours inside it. On top of that, a safety job releases or refunds anything still held 24 hours before the limit.

Disputes are decided by hand in v1, and that person is me. I know it doesn't scale. It's on the list.

## Fees

- The first 3 payments are free for the freelancer.
- After that, 0.5% is taken from the freelancer's amount when the money is released. Not before.
- The client pays only the Fiber network fee. On testnet I measured 0.002001 CKB to send 1 CKB.
- No fee on refunds.
- Withdrawing released money to your own wallet is free on testnet. Handed pays the small network fee.
- Cash-out to a local bank is not built yet.

I don't claim Handed is cheaper than every other way to get paid, because on some routes it isn't.

## What's real and what isn't

| Part | Status |
| --- | --- |
| Pay link, hold, approve, auto-release, report, review, refund | Working on Fiber testnet |
| Milestones, client and freelancer track record, receipts | Working |
| KeyWay wallet payment | Working, tested in a real browser on 4 Dec |
| Pay from any Fiber wallet (QR and copy) | Built; not yet scanned with a real phone wallet |
| Hosted site that relays to my node | Built and tested on my box against the hosted database. Not deployed yet |
| Money | Testnet CKB, stand-in for RUSD. I couldn't get testnet RUSD into my node yet |
| Sign-in and name | Wallet sign-in through KeyWay plus a name you choose. The wallet address is stored as you give it; sign-in doesn't yet re-open your account on another device (the account is tied to your browser) |
| Withdraw to wallet | Working on Fiber testnet. Released money only, one invoice once, limits per withdrawal and per day. The recipient wallet needs a Fiber channel with room to receive |
| Dark and light theme, way back to the website | Working |
| Cash-out to a local bank | Not built. On the roadmap |
| Card or bank pay-in for clients | Not built. On the roadmap |
| Dispute decisions | Manual in v1 |
| Mainnet | Not in scope for the hackathon |

I timed a few things on testnet too (1 CKB per payment). Payments were held in 1.0 to 1.25 seconds, released in 0.9 seconds, and refunded in 1.6 seconds. With the hosted relay, creating a pay link took about 2.2 seconds.

## How to run it

You need a Fiber v0.10.1 testnet node. Its RPC stays on the server and never reaches the browser.

```bash
cp .env.example .env.local   # set FIBER_RPC_URL to your fnn node
npm install
npm run dev
```

Pages:

- `/` the landing page
- `/dashboard` your balance, held money, pay links and client records
- `/new` create a pay link (with optional milestones)
- `/pay/[id]` what the client sees: pay, approve, or report a problem
- `/p/[id]` what the freelancer sees for one payment
- `/r/[id]` the receipt
- `/review` manual dispute review (needs `HANDED_REVIEW_KEY` when set)
- `/welcome` first-time setup: wallet sign-in plus your name
- `/withdraw` withdraw released money to your wallet, with history (`/cash-out` redirects here)
- `/about` how Handed works

If you want to test escrow end to end with a second local node, set `FIBER_PAYER_RPC_URL` and `ALLOW_TEST_PAY=true`, start the app, then run `node scripts/e2e-escrow.mjs`. It runs 9 checks: onboarding, approve, dispute and refund, auto-release, milestones, the guards, the track record, and a withdrawal to a wallet. One thing to know is that the relay worker (`npm run relay`) must be running to pay withdrawals, since the site never pays out by itself.

The hosted setup (a relay worker on the node box and a hosted database, with no open port on the box) is in [docs/operations.md](docs/operations.md), and the testnet findings are in [docs/fiber-testnet-findings.md](docs/fiber-testnet-findings.md).

## What's next

I took this list from the survey, and it's in this order:

1. Card or bank pay-in for clients, so they don't need to know crypto.
2. Cash-out to a local bank (wallet withdrawals already work).
3. RUSD dollars instead of testnet CKB.
4. An optional "direct" mode with no escrow, for clients you already trust.
5. A flat-fee option, to test against the percentage.
6. Faster, fairer disputes than one person deciding by hand.
7. Mainnet.

## Team

Douglas Godwin Michael (product and build) and David Effiong (design). Team name: Handed.

## Credits

These are the open-source Fiber projects I built on or learned from (MIT): [CKB KeyWay](https://github.com/officialcmg/ckb-keyway), [FiberNuts](https://github.com/code3ks/fibernuts), [Fiber LSP Kit](https://github.com/calledAdo/fiber-lsp-kit), [Clasp](https://github.com/Enoch208/Clasp), and [Fiber](https://github.com/nervosnetwork/fiber).
