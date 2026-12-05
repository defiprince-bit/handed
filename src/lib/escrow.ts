import { randomBytes, createHash } from "crypto";
import {
  ALLOW_TEST_PAY,
  ALLOW_TEST_WINDOWS,
  FINAL_EXPIRY_DELTA_MS,
  HOLD_SAFETY_MARGIN_MS,
  INVOICE_EXPIRY_SECONDS,
  RELEASE_WINDOW_MS,
} from "./config";
import {
  cancelInvoice,
  getInvoice,
  getPayment,
  hasPayer,
  newHoldInvoice,
  RELAY,
  sendPayment,
  settleInvoice,
  type Hex,
} from "./fiber";
import { landedCount, ourFeeShannons } from "./fees";
import { clientRecord, publicLink, readStore, withStore, type LinkRecord, type PublicLink } from "./store";

function newPreimage(): { preimage: Hex; paymentHash: Hex } {
  const raw = randomBytes(32);
  const preimage = `0x${raw.toString("hex")}` as Hex;
  const paymentHash = `0x${createHash("sha256").update(raw).digest("hex")}` as Hex;
  return { preimage, paymentHash };
}

function id(): string {
  return randomBytes(8).toString("hex");
}

export async function createLinks(opts: {
  freelancerId: string;
  freelancerName: string;
  amountShannons: bigint;
  note?: string;
  milestones?: number;
  releaseWindowMs?: number;
}): Promise<PublicLink[]> {
  const parts = Math.max(1, Math.min(12, Math.floor(opts.milestones ?? 1)));
  if (opts.amountShannons <= 0n) throw new Error("Enter an amount greater than zero.");
  const windowMs =
    opts.releaseWindowMs && ALLOW_TEST_WINDOWS ? opts.releaseWindowMs : RELEASE_WINDOW_MS;
  const jobId = parts > 1 ? id() : undefined;
  const share = opts.amountShannons / BigInt(parts);
  const remainder = opts.amountShannons - share * BigInt(parts);
  const created: PublicLink[] = [];

  for (let i = 0; i < parts; i++) {
    const amount = share + (i === parts - 1 ? remainder : 0n);
    const { preimage, paymentHash } = newPreimage();
    const desc = [
      `Handed pay link`,
      opts.note,
      parts > 1 ? `milestone ${i + 1} of ${parts}` : "",
    ]
      .filter(Boolean)
      .join(" — ");
    const inv = await newHoldInvoice({
      amount,
      paymentHash,
      description: desc,
      expirySeconds: INVOICE_EXPIRY_SECONDS,
      finalExpiryDeltaMs: FINAL_EXPIRY_DELTA_MS,
    });
    const rec: LinkRecord = {
      id: id(),
      freelancerId: opts.freelancerId,
      freelancerName: opts.freelancerName,
      amount: amount.toString(),
      note: opts.note,
      jobId,
      milestoneIndex: parts > 1 ? i + 1 : undefined,
      milestoneTotal: parts > 1 ? parts : undefined,
      invoiceAddress: inv.invoice_address,
      paymentHash,
      preimage,
      status: "open",
      createdAt: Date.now(),
      releaseWindowMs: windowMs,
    };
    await withStore((s) => {
      s.links.push(rec);
    });
    created.push(publicLink(rec));
  }
  return created;
}

export async function syncLink(linkId: string): Promise<PublicLink | null> {
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) return null;
    try {
      const inv = await getInvoice(link.paymentHash as Hex);
      if (link.status === "open") {
        if (inv.status === "Received") {
          link.status = "held";
          link.paidAt = Date.now();
          link.heldUntil = link.paidAt + link.releaseWindowMs;
          const landedBefore = landedCount(s.links, link.freelancerId, link.paidAt);
          link.ourFee = ourFeeShannons(BigInt(link.amount), landedBefore).toString();
          if (!link.clientId && link.payerCandidate) link.clientId = link.payerCandidate;
          if (link.clientId) clientRecord(s, link.clientId).paid += 1;
        } else if (inv.status === "Expired") {
          link.status = "expired";
        } else if (inv.status === "Cancelled") {
          link.status = "cancelled";
        }
      }
      if (link.status === "held" && Date.now() >= (link.heldUntil ?? 0)) {
        await releaseLocked(link, "auto");
        const released = link.releaseKind === "auto";
        if (released && link.clientId) clientRecord(s, link.clientId).autoReleased += 1;
      }
      // Hold-limit safety: a payment still held near its limit is resolved before the
      // upstream peer would force-close the channel (seen on testnet, 5 Dec 2026).
      // A payment still in review is refunded; a plain held one is released.
      if (pastSafetyDeadline(link)) {
        if (link.status === "disputed") {
          if (inv.status === "Received") await cancelInvoice(link.paymentHash as Hex);
          link.status = "refunded";
          link.refundedAt = Date.now();
          link.closedBy = "hold-limit";
          if (link.clientId) clientRecord(s, link.clientId).refunded += 1;
        } else if (link.status === "held") {
          await releaseLocked(link, "auto");
          link.closedBy = "hold-limit";
          if (link.clientId) clientRecord(s, link.clientId).autoReleased += 1;
        }
      }
    } catch (e) {
      // Keep the last known status if the node is briefly unreachable.
      console.error("syncLink", linkId, e);
    }
    return publicLink(link);
  });
}

/** Hold-limit safety deadline: paid time + final_expiry_delta − margin (default 24 h). */
export function safetyDeadline(link: LinkRecord): number | null {
  if (!link.paidAt) return null;
  return link.paidAt + FINAL_EXPIRY_DELTA_MS - HOLD_SAFETY_MARGIN_MS;
}

function pastSafetyDeadline(link: LinkRecord): boolean {
  const d = safetyDeadline(link);
  return d != null && Date.now() >= d && (link.status === "held" || link.status === "disputed");
}

/**
 * One escrow sweep, run by the box worker every second (and by /api/jobs/tick locally).
 * Reads the store, checks each live link's invoice on the node, and only writes when a
 * link actually changes: paid → held, auto-release, expiry, or the hold-limit safety.
 */
export async function tickEscrow(): Promise<{ checked: number; changed: number }> {
  const s = await readStore();
  const live = s.links.filter((l) => l.status === "open" || l.status === "held" || l.status === "disputed");
  let changed = 0;
  for (const l of live) {
    let due = false;
    if (l.status === "held" && Date.now() >= (l.heldUntil ?? 0)) due = true;
    if (pastSafetyDeadline(l)) due = true;
    if (!due && l.status === "open") {
      try {
        const inv = await getInvoice(l.paymentHash as Hex);
        due = inv.status !== "Open";
      } catch (e) {
        console.error("tickEscrow getInvoice", l.id, e);
      }
    }
    if (!due) continue;
    const before = l.status;
    const after = await syncLink(l.id);
    if (after && after.status !== before) changed += 1;
  }
  return { checked: live.length, changed };
}

export async function tickAutoRelease(): Promise<number> {
  return (await tickEscrow()).changed;
}

async function releaseLocked(link: LinkRecord, kind: "approved" | "auto" | "review") {
  if (link.status !== "held" && link.status !== "disputed") {
    throw new Error("This payment can’t be released in its current state.");
  }
  const inv = await getInvoice(link.paymentHash as Hex);
  if (inv.status === "Paid") {
    link.status = "released";
    link.settledAt = Date.now();
    link.releaseKind = kind;
    return;
  }
  if (inv.status !== "Received") {
    throw new Error("The hold is no longer open, so it can’t be released.");
  }
  await settleInvoice(link.paymentHash as Hex, link.preimage as Hex);
  link.status = "released";
  link.settledAt = Date.now();
  link.releaseKind = kind;
}

export type Who = { clientId?: string; freelancerId?: string };

/** Only the paying client may approve or report a problem; never the freelancer who is owed. */
function assertClient(link: LinkRecord, who: Who) {
  if (who.freelancerId && who.freelancerId === link.freelancerId) {
    throw new Error("This is your own payment, so only your client can approve it or report a problem.");
  }
  if (link.clientId && who.clientId && who.clientId !== link.clientId) {
    throw new Error("Only the client who paid can approve this payment or report a problem.");
  }
}

export async function approve(linkId: string, who: Who = {}): Promise<PublicLink> {
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new Error("Payment not found.");
    if (link.status !== "held") throw new Error("Only a held payment can be approved.");
    assertClient(link, who);
    if (!link.clientId && who.clientId) link.clientId = who.clientId;
    await releaseLocked(link, "approved");
    if (link.clientId) clientRecord(s, link.clientId).approved += 1;
    return publicLink(link);
  });
}

export async function openDispute(linkId: string, reason: string, clientId?: string, freelancerId?: string): Promise<PublicLink> {
  const trimmed = reason.trim();
  if (trimmed.length < 8) throw new Error("Please say why you’re reporting a problem (at least a short sentence).");
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new Error("Payment not found.");
    if (link.status !== "held") throw new Error("A problem can only be reported while the payment is held.");
    assertClient(link, { clientId, freelancerId });
    if (link.heldUntil && Date.now() >= link.heldUntil) {
      throw new Error("The review window has ended, so this payment is being released.");
    }
    link.status = "disputed";
    link.disputeReason = trimmed;
    link.disputedAt = Date.now();
    link.reviewBy = link.disputedAt + 24 * 60 * 60 * 1000;
    if (clientId && !link.clientId) link.clientId = clientId;
    if (link.clientId) clientRecord(s, link.clientId).disputed += 1;
    return publicLink(link);
  });
}

export async function review(linkId: string, action: "release" | "refund"): Promise<PublicLink> {
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new Error("Payment not found.");
    if (link.status !== "disputed") throw new Error("Only a disputed payment can be reviewed.");
    if (action === "release") {
      await releaseLocked(link, "review");
    } else {
      const inv = await getInvoice(link.paymentHash as Hex);
      if (inv.status === "Cancelled") {
        link.status = "refunded";
        link.refundedAt = Date.now();
      } else if (inv.status !== "Received") {
        throw new Error("The hold is no longer open, so it can’t be refunded.");
      } else {
        await cancelInvoice(link.paymentHash as Hex);
        link.status = "refunded";
        link.refundedAt = Date.now();
      }
      if (link.clientId) clientRecord(s, link.clientId).refunded += 1;
    }
    return publicLink(link);
  });
}

export async function testPay(linkId: string, clientId?: string): Promise<PublicLink> {
  if (!ALLOW_TEST_PAY || !hasPayer()) {
    throw new Error("Test payments are not enabled on this server.");
  }
  const link = await withStore((s) => s.links.find((l) => l.id === linkId));
  if (!link) throw new Error("Payment not found.");
  if (link.status !== "open") throw new Error("This request is no longer waiting for payment.");
  if (clientId) await markPayer(linkId, clientId);
  const started = Date.now();
  let payment = await sendPayment(link.invoiceAddress, false);
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const inv = await getInvoice(link.paymentHash as Hex);
    if (inv.status === "Received" || inv.status === "Paid") break;
    payment = await getPayment(link.paymentHash as Hex);
    if (payment.status === "Failed") {
      throw new Error(payment.failed_error || "The payment didn’t go through. Nothing was taken.");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const pub = await withStore(async (s) => {
    const l = s.links.find((x) => x.id === linkId);
    if (!l) throw new Error("Payment not found.");
    l.measuredMs = Date.now() - started;
    try {
      const p = await getPayment(link.paymentHash as Hex);
      if (p.fee) l.networkFee = BigInt(p.fee).toString();
    } catch {
      /* payer fee is best-effort */
    }
    return publicLink(l);
  });
  return (await syncLink(linkId)) ?? pub;
}

export async function estimateNetworkFee(invoiceAddress: string): Promise<string | null> {
  if (!ALLOW_TEST_PAY || !hasPayer()) return null;
  try {
    const p = await sendPayment(invoiceAddress, true);
    return BigInt(p.fee).toString();
  } catch {
    return null;
  }
}

export async function getPublic(linkId: string): Promise<PublicLink | null> {
  // Relay mode: the site never talks to the node; the box worker keeps statuses current.
  if (RELAY) {
    const link = (await readStore()).links.find((l) => l.id === linkId);
    return link ? publicLink(link) : null;
  }
  return syncLink(linkId);
}

/** Remember which client browser has the pay page open, so a payment can be attributed to it. */
export async function markPayer(linkId: string, clientId: string): Promise<void> {
  await withStore((s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (link && link.status === "open") link.payerCandidate = clientId;
  });
}

export type ClientStats = { paid: number; approved: number; disputed: number; autoReleased: number; refunded: number };

export function clientStats(s: { clients: { id: string; paid?: number; approved: number; disputed: number; autoReleased: number; refunded: number }[] }, id?: string): ClientStats | null {
  if (!id) return null;
  const c = s.clients.find((x) => x.id === id);
  if (!c) return null;
  return { paid: c.paid ?? 0, approved: c.approved, disputed: c.disputed, autoReleased: c.autoReleased, refunded: c.refunded };
}
