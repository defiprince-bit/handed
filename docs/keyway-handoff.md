# CKB KeyWay hand-off (researched 4 Dec 2026)

**What KeyWay offers.** The public wallet (ckbkeyway.dev/app) has no deep link, URL parameter or `postMessage` for invoices. Its `?invoice=` style prefill exists only in a dev-only mock screen (`NODE_ENV !== "production"`). The supported integration is the React SDK `@ckb-keyway/react`, embedded in our page. Source: github.com/officialcmg/ckb-keyway (README, `docs-site`, `app/app/demo-view.tsx`).

**What we built.** `src/components/keyway-pay.tsx`, used on `/pay/[id]`:

1. `KeyWayProvider` (hosted Fiber node; no cross-origin isolation headers needed).
2. Email sign-in (`KeyWayLoginButton`), then **Connect your wallet** (`fiber.start()`).
3. `fiber.estimatePayment` fills the "Network fee, paid by you" line.
4. **Pay from KeyWay** calls `fiber.node.sendPayment` and returns at once. We do not use `fiber.payInvoice`, because it waits for settlement and a hold invoice stays in flight until we release or refund it. The pay page polls our server and flips to "Payment held".
5. Fallback, always shown: **Copy invoice**, plus a link to ckbkeyway.dev/app ("Pay an invoice") for any Fiber testnet wallet.

**What it needs.** A registered public app ID in `NEXT_PUBLIC_KEYWAY_APP_ID`, created at ckbkeyway.dev/dashboard (email sign-in), with the exact origins registered (`http://localhost:3000` and the deploy origin). Without it the KeyWay block is hidden and only the copy-invoice fallback shows. KeyWay's API rejects unregistered origins (CORS), which we confirmed.

**Also needed before a payment works:** the payer's hosted KeyWay node needs a ready channel with spendable balance (KeyWay's own "open channel" flow; testnet CKB from the faucet). KeyWay's Fiber runs on testnet only, and token (RUSD) channels are marked preview.

**Tested headlessly (Chrome, no sign-in):** page renders with the fallback when no app ID is set; with a placeholder app ID the SDK mounts and shows the email log-in, and the API refuses the origin as expected. **Needs a real browser with a registered app ID:** sign-in with an emailed code, connect, estimate, pay, and the page flipping to "held".
