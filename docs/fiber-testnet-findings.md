# Fiber testnet findings (measured 4 Dec 2026)

Setup: two fnn v0.10.1 nodes on testnet, our hub and a test payer. Asset: **testnet CKB, stand-in for RUSD** (no testnet RUSD yet: the Stable++ faucet claim is failing for builders, see nervosnetwork/fiber#1826). Route: payer → public node (bottle) → public node (bracer) → hub, so every payment crosses two public relays. Amount per test: 1 CKB.

## Normal invoice

| Run | Send → payer sees Success | Payer fee | Hub received |
| --- | --- | --- | --- |
| 1 | 6.3 s | 0.002001 CKB | 1 CKB |
| 2 | 2.2 s | 0.002001 CKB | 1 CKB |
| 3 | 2.2 s | 0.002001 CKB | 1 CKB |

The payer covers the routing fee on top of the invoice amount; the receiver gets the full invoice amount. (Timing is wall clock from our server, polling every 50 ms; run 1 includes first-route warm-up.)

## Hold invoice (escrow)

Created with `new_invoice` + `payment_hash` (no preimage), then paid by the test payer.

| Step | Settle path | Cancel (refund) path |
| --- | --- | --- |
| Send → hub invoice `Received` (funds held) | 1.0 s | 1.2 s |
| Payer status while held (checked again after 5 s) | `Inflight` | `Inflight` |
| `settle_invoice` / `cancel_invoice` → payer final | 0.9 s → `Success` | 1.6 s → `Failed` (`InvoiceCancelled`) |
| Invoice final status | `Paid` | `Cancelled` |
| Payer fee charged | 0.002001 CKB | 0 |
| Hub balance change | +1 CKB | 0 |

Note: the RPC docs say `cancel_invoice` works only on `Open` invoices, but on v0.10.1 it also cancelled a held (`Received`) hold invoice and refunded the payer. That is the refund path we need.

## How long can a hold stay locked?

Three hold invoices were paid and left held on 4 Dec (09:10–09:18 WAT). The TLC expiry Fiber set on the hub's incoming payment (the outer limit for the hold):

| Case | `final_expiry_delta` requested | TLC expiry after payment |
| --- | --- | --- |
| A | not set (invoice expiry 5 min) | 250.7 h (~10.4 days) |
| B | 16 h (documented minimum) | 24 h |
| C | 4 days | 176 h (~7.3 days) |

- Case A was still held (`Received`, payer `Inflight`) after its 5-minute invoice expiry passed: invoice expiry does not cut a hold short once paid.
- From the v0.10.1 source, a received hold is removed somewhat before the TLC expiry (a safety window tied to the commitment delay). Actual timeout moments are still being observed; B is due first, around 5 Dec 09:10 WAT at the latest.
- Implication: set `final_expiry_delta` explicitly on every escrow invoice and keep the auto-release window well inside it.

## Stable++ faucet (inspected 4 Dec 2026, 09:23 WAT)

URL: https://testnet0815.stablepp.xyz/faucet (official Stable++ testnet faucet, also linked from Fiber docs).

It can send **20 testnet RUSD** per claim, plus 0.1 tccBTC. "Claim CKB" only opens https://faucet.nervos.org/.

It does **not** take a pasted CKB address and has no public claim API we could call with the hub address. The Claim buttons only appear after a **JoyID** wallet is connected in the browser ("Connect Wallet"). The 20 RUSD is sent to that connected wallet; Fiber docs then say transfer it to the node address. No captcha or bot-check showed up in the page's JavaScript.

We did not claim: a browser wallet connection is required, and we will not bypass that. Testnet RUSD is still not in the hub.

## App escrow paths (measured 4 Dec 2026, 09:30 WAT)

End-to-end against the Handed app + the same testnet CKB stand-in route (payer → bottle → bracer → hub), 1 CKB each:

| Path | Result |
| --- | --- |
| Pay → hold → client approve (settle) | held in 1.25 s; released (`approved`). Payer routing fee 0.002001 CKB. Our fee 0 (within the free first N). |
| Pay → hold → dispute with a reason → review refund (cancel) | disputed, then refunded. |
| Pay → hold → auto-release after an 8 s test window | released (`auto`) after 9.6 s total; the window started at pay and lasted 8 s as set. |

Production links use a 48-hour review window and a 4-day `final_expiry_delta` / invoice expiry.
