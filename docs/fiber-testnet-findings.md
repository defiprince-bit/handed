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

Being measured: two hold invoices are held on testnet now (one with a 5-minute invoice expiry and the default final TLC delta, one with `final_expiry_delta` = 16 h, the documented minimum). Results will be added here when they time out.
