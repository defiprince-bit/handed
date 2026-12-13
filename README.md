# Handed

Handed is a pay link for freelancers, with escrow built in. You send your client one link, and they pay through it. The money doesn't go to you straight away. It's held until they approve the work, and if they say nothing for 48 hours, it's released to you.

For now it runs on the Fiber Network testnet, and the amounts are testnet CKB, a stand-in for RUSD dollars. It's live at https://use-handed.vercel.app.

## Try it as a judge

You can run the whole flow on the live site in a few minutes, with no wallet and no faucet funds. Use two browsers (or a normal and a private window): one is the freelancer, the other is the client.

1. Open https://use-handed.vercel.app and click "Open app".
2. Type a name, tick "Just testing Handed? Skip the wallet for now", and continue to the dashboard.
3. Click "Request a payment", enter 1 (test payments go up to 2 CKB), and click "Create pay link". Then "Copy pay link".
4. Open the link in the other browser. Under "Test payment", click "Pay with test wallet". A Handed test wallet pays the link's real Fiber hold invoice, and a few seconds later the page says "Payment held", with the 48-hour countdown.
5. Click "Approve and release". The freelancer's link page now shows the money as received, with a receipt.
6. Make a second link, pay it the same way, and this time click "Report a problem". It goes to "In review". Reviews are decided by hand, so you'll see the report go in but can't finish the refund yourself.

Test payments have limits: up to 2 CKB each, a few per connection per day, and a daily total. Money from a test payment can't be withdrawn, so it never leaves Handed's own test wallets. If you'd rather pay the real way, sign in with KeyWay on the pay page. A new KeyWay wallet needs testnet CKB from the faucet and a payment channel first, and the page walks you through it.

## Why I built it

I'm Douglas. I build for crypto and web3 clients, and I know a lot of freelancers and creators here in Nigeria. Getting paid for work you already delivered should not be a worry, but for many people it is.

So before I built any more of it, I asked three creators how they get paid. It's a small sample, so I treat it as a guide, not proof.

- The first one sold ₦10,000 of goods on credit. The client kept postponing and never paid, and by the time money like that comes, inflation has already eaten some of it.
- Another was paid upfront for an NFT job, then the client refused the rest when the mint did badly.
- The third works with Nigerian clients by bank transfer and had no late payments this year. Even so, they said escrow would help a lot with new clients, because the worry there was clients sitting on approval after the work is done.

Two of the three wanted escrow, and all three were fine with a 0.5% fee. What all three worried about was how the client pays. Two said a crypto wallet will put clients off, and one never clicks payment links at all. Two need cash-out to a local bank before they would use it for real. Those answers changed the product, and I'll say how further down.

## What it does

0. First you set up once. You sign in with a wallet through KeyWay (an email code, nothing to install) and choose the name your clients will see. On another browser or device, you sign in with the same KeyWay account and your account opens. (For testing, you can skip the wallet, but then you can't withdraw.)
1. Then you create a link with an amount and a note. If it's a big job, you can split it into milestones.
2. Your client opens the link and sees your name, your record (how many payments were paid, approved and disputed), the amount, and the fees.
3. They can pay with a KeyWay wallet (you sign in with email, no app and no seed phrase), or from any Fiber wallet by scanning a QR code.
4. Once they pay, the money is held, and both of you see a countdown: "Auto-releases in 47h unless you report a problem".
5. From there, the client approves and you get paid. Or they do nothing and it releases after 48 hours. Or they report a problem with a written reason, and it goes to review.
6. After that, both sides get a receipt.
7. To get your money out, you withdraw released money to your own wallet: over Fiber to your KeyWay wallet or any Fiber invoice, or on-chain to any CKB address, like JoyID (61 CKB minimum). Held money can't be withdrawn.

There's also a dark and a light theme in the app. It follows your device by default, and the switch is in the menu. Every page has a way back to the website too.

## How the escrow works

Each pay link is a Fiber hold invoice. Handed creates the invoice with a payment hash, and only Handed knows the secret (the preimage) that claims it.

When the client pays, the payment reaches Handed's node and waits there. At that point the client can't pull it back, and the freelancer doesn't have it yet. If the client approves, or 48 hours go by with no reply, Handed settles the invoice and the freelancer is paid. If a problem is reported and upheld, Handed cancels the invoice and the client gets everything back, with no fee.

Milestones work the same way, each one as its own hold invoice. So if there's a problem with one part of a job, it doesn't hold up the rest.

The testnet taught me something here. A held payment can't stay held forever. When one of mine got close to its lock limit, the peer in front of Handed's node force-closed the whole channel, about 2 h 39 min before the limit. So every hold here has a 4-day limit, and the review window is 48 hours inside it. On top of that, a safety job releases or refunds anything still held 24 hours before the limit.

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
| Test payment for judges | Working on the live site: a Handed test wallet pays the real hold invoice. Up to 2 CKB each, a few per connection per day, a daily total, and never withdrawable |
| Live site | https://use-handed.vercel.app, on Fiber testnet |
| Money | Testnet CKB, stand-in for RUSD. I couldn't get testnet RUSD into Handed's node yet |
| Sign-in and name | Wallet sign-in through KeyWay plus a name you choose. On a new browser or device you sign a one-time code with the same wallet and your account opens |
| Withdraw to wallet | Working on Fiber testnet, over Fiber (a Fiber invoice) or on-chain to any CKB address (61 CKB minimum). Released money only, each payout once, limits per withdrawal and per day |
| Dark and light theme, way back to the website | Working |
| Cash-out to a local bank | Not built. On the roadmap |
| Card or bank pay-in for clients | Not built. On the roadmap |
| Dispute decisions | Manual in v1 |
| Mainnet | Not in scope for the hackathon |

I timed a few things on testnet too (1 CKB per payment). Payments were held in 1.0 to 1.25 seconds, released in 0.9 seconds, and refunded in 1.6 seconds. With the hosted relay, creating a pay link took about 2.2 seconds.

## How to run it

You need a Fiber v0.10.1 testnet node. Its RPC never reaches the browser.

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

The live setup (a relay worker next to the node and a hosted database, with no open port on the node) is in [docs/operations.md](docs/operations.md), and the testnet findings are in [docs/fiber-testnet-findings.md](docs/fiber-testnet-findings.md). Judge test payments are turned on with HANDED_JUDGE_TEST_PAY=true on both the site and the worker (the worker also needs FIBER_PAYER_RPC_URL); the limits are HANDED_TEST_PAY_MAX_CKB, HANDED_TEST_PAY_PER_IP_DAILY and HANDED_TEST_PAY_DAILY_CKB.

## What's next

I took this list from the survey, and it's in this order:

1. Card or bank pay-in for clients, so they don't need to know crypto.
2. Cash-out to a local bank (withdrawing to your own wallet already works).
3. RUSD dollars instead of testnet CKB.
4. An optional "direct" mode with no escrow, for clients you already trust.
5. A flat-fee option, to test against the percentage.
6. Faster, fairer disputes than one person deciding by hand.
7. Mainnet.

## Team

Douglas Godwin Michael (product and build) and David Effiong (design). Team name: Handed.

## Credits

These are the open-source Fiber projects I built on or learned from (MIT): [CKB KeyWay](https://github.com/officialcmg/ckb-keyway), [FiberNuts](https://github.com/code3ks/fibernuts), [Fiber LSP Kit](https://github.com/calledAdo/fiber-lsp-kit), [Clasp](https://github.com/Enoch208/Clasp), and [Fiber](https://github.com/nervosnetwork/fiber).
