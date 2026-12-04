# CKB KeyWay hand-off (researched 4 Dec 2026)

**What KeyWay offers.** The public wallet (ckbkeyway.dev/app) has no deep link, URL parameter or `postMessage` for invoices. Its `?invoice=` style prefill exists only in a dev-only mock screen (`NODE_ENV !== "production"`). The supported integration is the React SDK `@ckb-keyway/react`, embedded in our page. Source: github.com/officialcmg/ckb-keyway (README, `docs-site`, `app/app/demo-view.tsx`).

**What we built.** `src/components/keyway-pay.tsx`, used on `/pay/[id]`:

1. `KeyWayProvider` (hosted Fiber node; no cross-origin isolation headers needed).
2. Email sign-in (`KeyWayLoginButton`), then **Connect your wallet** (`fiber.start()`).
3. `fiber.estimatePayment` fills the "Network fee, paid by you" line.
4. **Pay from KeyWay** calls `fiber.node.sendPayment` and returns at once. We do not use `fiber.payInvoice`, because it waits for settlement and a hold invoice stays in flight until we release or refund it. The pay page polls our server and flips to "Payment held".
5. Fallback, always shown: **Copy invoice**, plus a link to ckbkeyway.dev/app ("Pay an invoice") for any Fiber testnet wallet.

**What it needs.** A registered public app ID in `.env.local` as `NEXT_PUBLIC_KEYWAY_APP_ID` (gitignored; `.env.example` has the name only). Create the app at ckbkeyway.dev/dashboard and register the exact origins. For local testing that is `http://localhost:3000` — not `http://127.0.0.1:3000`, which KeyWay treats as a different origin. Add the production origin when the site is deployed. Without the app ID the KeyWay block is hidden and only the copy-invoice fallback shows. KeyWay's API rejects unregistered origins (CORS).

## What a KeyWay payer needs

The payer does **not** need a direct Fiber channel to our hub. Fiber routes over the public graph. Our hub already has a public CKB channel to the official testnet node **bracer**. KeyWay's hosted node, when the user opens a channel, prefers **bottle** or **bracer** (same official peers) and falls back to other graph peers.

To pay a Handed link the payer should:

1. Open the pay link on a registered origin (`http://localhost:3000/...` locally).
2. Log in with email (KeyWay sends a one-time code) and connect the wallet. That starts their hosted Fiber node.
3. If the KeyWay account has no CKB yet, fund the address KeyWay shows from the [Nervos testnet faucet](https://faucet.nervos.org) (KeyWay's own demo links `https://faucet.nervos.org/?address=...`). The faucet UI may take a short indexer delay before the balance appears.
4. Open a Fiber channel in KeyWay (their built-in flow). Documented amounts from KeyWay v0.2.16 / their docs, not invented:
   - Default funding request is **1,000 CKB**. Official bottle/bracer peers accept a request of at least **400 CKB**.
   - On the first channel, KeyWay also sends a one-time **62 CKB** fee reserve to the user's Fiber node (for force-close claims). That reserve returns once every channel is closed.
   - Plus ordinary on-chain transaction fees (small, not a published fixed amount).
   - So a first-time payer should claim enough faucet CKB to cover **1,000 + 62 CKB plus fees**. In KeyWay's own published testnet example, they requested 1,000 CKB and the peer added 250 CKB; do not assume that split every time.
5. Wait until the channel is ready. A newly opened public channel may need a little time to show up in Fiber gossip before our invoice can be routed. Then pay from the Handed page.

They do not need to open a channel to our hub itself, and they should not be asked to fund our node. Token (RUSD) channels in KeyWay are still marked preview; this path is testnet CKB.

**Tested headlessly (Chrome, no sign-in):** with a registered app ID, opening `http://localhost:3000/pay/...` shows KeyWay's email **Log in** and does not log an origin/CORS error. Sign-in still needs an emailed code, so a full pay has to be done in a real browser.


## First-time payer: "Get ready to pay" (pay page)

A new KeyWay wallet is empty, so the pay page walks the payer through it instead of showing a dead "Pay" button.
Shown when the connected wallet's spendable CKB-channel balance is below the invoice amount:

1. Wallet address (copyable), on-chain balance, link to `https://faucet.nervos.org/?address=<address>`. Balance refreshes every 4s.
2. "Open channel": opens a channel to bottle via `useFiber().openChannel({ peer, public: true })`. Before signing, the page shows the amounts KeyWay's own preview returns (`approveFiberChannelOpen`: channel funding, network fee, one-time fee reserve, peer). Nothing is hard-coded.
3. "Channel opening…" until `useFiber().channels` has a ready CKB channel (polled with `refreshChannels`). Then "Pay from KeyWay" turns on once `estimatePayment` says the route works.

SDK calls: `useKeyWay`, `useCkbWallet` (address, balance, refreshBalance), `useFiber` (status, start, channels, refreshChannels, openChannel, estimatePayment, node.sendPayment), `KeyWayProvider.approveFiberChannelOpen`.
Payment uses `node.sendPayment` (not `payInvoice`, which waits for settlement and would block on a hold invoice).

Operations note: our hub and test payer lose their peer connections over time (list_peers empty) and do not reconnect by themselves, which makes routes fail with "max outbound liquidity 0". Reconnect with `connect_peer` to bracer (18.163.221.211:8119) and bottle (18.162.235.225:8119).

## Debug note: "Pay from KeyWay" appeared to do nothing (4 Dec 2026)

The hub never saw a payment for the link's hash (invoice stayed Open, no pending TLC), so the payment never left the payer's side. The click handler called `node.sendPayment` and ignored the result. The SDK returns `{ status, failed_error }` and does not throw when a payment fails, so a failed attempt showed nothing. The handler now reads the status, polls `getPayment` for up to 90s, shows the exact `failed_error`, shows "waiting for the escrow" while Inflight, and logs every step to the console with a `[handed]` prefix. `handed-node/watchdog.mjs` (not in this repo) reconnects the hub and test payer to bracer/bottle every 20s.
