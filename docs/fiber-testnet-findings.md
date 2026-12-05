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
- From the v0.10.1 source, a received hold is removed somewhat before the TLC expiry (a safety window tied to the commitment delay).

### What actually happened to the 24 h hold (case B), observed 5 Dec 2026

Case B was paid Fri 4 Dec 09:10:38 WAT, so its lock limit (TLC expiry) was about Sat 5 Dec 09:10 WAT.

| When (WAT) | What | Source |
| --- | --- | --- |
| Sat 5 Dec 06:31:59 | The upstream peer (bracer) **force-closed** our hub's only channel. Its commitment transaction is in block 23284141. That was about 2 h 39 min before B's lock limit. | CKB testnet, transactions on the channel's funding lock |
| Sat 5 Dec 08:10:41 | Hub log: "Removing expired tlc 6", then "inactive for a time, shutting down it forcefully". Our own close transaction was rejected because bracer's close already spent the funding cell. | hub `fnn.log` (07:10:41Z) |
| Sat 5 Dec 09:18:20 | Payer side reported B as `Failed` ("no path found"), right after our watchdog reconnected it. The payer only learned once it was back online. | `holds.log` |

The hold did not quietly expire inside the channel. Before the lock limit, the peer forwarding the payment force-closed the **whole channel** so it could settle on-chain. Every other held payment in that channel went on-chain too: A, C and the KeyWay test link `1d9039c1e2638fa9`, which was paid 4 Dec 10:50:52 WAT and is due for auto-release Sun 6 Dec 10:50 WAT. The hub still shows those invoices as `Received`. The channel shows `Closed` with `UNCOOPERATIVE_REMOTE|WAITING_ONCHAIN_SETTLEMENT`.

What this means for Handed:
- A hold must be settled or cancelled **well before** its TLC expiry. If not, the peer closes the channel, and every other escrow in it is affected. Handed's 48 h window inside a 176 h TLC expiry (4-day `final_expiry_delta`) leaves about 128 h of margin.
- Long-running test holds should go on a separate channel from live escrows.
- Peers drop and don't reconnect by themselves, so the box runs a watchdog (see `docs/operations.md`).
- After the close, the hub opened a new public channel to bracer (1,000 CKB, Sat 5 Dec 09:20 WAT; ChannelReady with 900 local / 150 remote at 09:21 WAT). The end-to-end tests below ran on it.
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

## App escrow paths, rerun 5 Dec 2026 (09:27 WAT, new hub channel, 1 testnet CKB per payment)

| Path | Result |
| --- | --- |
| Approve | held 1,061 ms after paying; released by the client's approval; network fee 0.002001 CKB, paid by the client |
| Dispute → refund | held, disputed with a reason, refunded after review; 1,492 ms from paying to refunded |
| Auto-release (8 s test window) | released automatically 9.6 s after paying |
| Milestones (3 × 1 CKB, three separate hold invoices) | all three held 3.9 s after paying them one by one; #1 approved, #2 disputed and refunded, #3 auto-released |
| Guards | the freelancer's own browser and an unrelated browser are both refused when they try to approve |
| Client track record | paid 7, approved 3, disputed 2, auto-released 2, refunded 2, matching the payments above |
