import { randomBytes, createHash } from "crypto";
import {
  ALLOW_TEST_PAY,
  FINAL_EXPIRY_DELTA_MS,
  INVOICE_EXPIRY_SECONDS,
  RELEASE_WINDOW_MS,
} from "./config";
import {
  cancelInvoice,
  getInvoice,
  getPayment,
  hasPayer,
  newHoldInvoice,
  sendPayment,
  settleInvoice,
  type Hex,
} from "./fiber";
import { landedCount, ourFeeShannons } from "./fees";
import { publicLink, withStore, type LinkRecord, type PublicLink } from "./store";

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
    opts.releaseWindowMs && ALLOW_TEST_PAY ? opts.releaseWindowMs : RELEASE_WINDOW_MS;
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
          if (link.measuredMs == null) link.measuredMs = link.paidAt - link.createdAt;
          const landedBefore = landedCount(s.links, link.freelancerId, link.paidAt);
          link.ourFee = ourFeeShannons(BigInt(link.amount), landedBefore).toString();
        } else if (inv.status === "Expired") {
          link.status = "expired";
        } else if (inv.status === "Cancelled") {
          link.status = "cancelled";
        }
      }
      if (link.status === "held" && Date.now() >= (link.heldUntil ?? 0)) {
        await releaseLocked(link, "auto");
        const released = link.releaseKind === "auto";
        if (released && link.clientId) {
          const c = s.clients.find((x) => x.id === link.clientId);
          if (c) c.autoReleased += 1;
        }
      }
    } catch (e) {
      // Keep the last known status if the node is briefly unreachable.
      console.error("syncLink", linkId, e);
    }
    return publicLink(link);
  });
}

export async function tickAutoRelease(): Promise<number> {
  const due = (await withStore((s) =>
    s.links.filter((l) => l.status === "held" && Date.now() >= (l.heldUntil ?? 0)).map((l) => l.id),
  )) as unknown as string[];
  // withStore returns the array; typings are fine
  let n = 0;
  for (const id of due as string[]) {
    const after = await syncLink(id);
    if (after?.status === "released") n += 1;
  }
  return n;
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

export async function approve(linkId: string): Promise<PublicLink> {
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new Error("Payment not found.");
    if (link.status !== "held") throw new Error("Only a held payment can be approved.");
    await releaseLocked(link, "approved");
    if (link.clientId) {
      const c = s.clients.find((x) => x.id === link.clientId);
      if (c) c.approved += 1;
    }
    return publicLink(link);
  });
}

export async function openDispute(linkId: string, reason: string, clientId?: string): Promise<PublicLink> {
  const trimmed = reason.trim();
  if (trimmed.length < 8) throw new Error("Please say why you’re reporting a problem (at least a short sentence).");
  return withStore(async (s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new Error("Payment not found.");
    if (link.status !== "held") throw new Error("A problem can only be reported while the payment is held.");
    if (link.heldUntil && Date.now() >= link.heldUntil) {
      throw new Error("The review window has ended, so this payment is being released.");
    }
    link.status = "disputed";
    link.disputeReason = trimmed;
    link.disputedAt = Date.now();
    link.reviewBy = link.disputedAt + 24 * 60 * 60 * 1000;
    if (clientId) link.clientId = clientId;
    if (link.clientId) {
      const c = s.clients.find((x) => x.id === link.clientId) ?? {
        id: link.clientId,
        approved: 0,
        disputed: 0,
        autoReleased: 0,
        refunded: 0,
      };
      if (!s.clients.find((x) => x.id === link.clientId)) s.clients.push(c);
      c.disputed += 1;
    }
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
      if (link.clientId) {
        const c = s.clients.find((x) => x.id === link.clientId);
        if (c) c.refunded += 1;
      }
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
    if (clientId) {
      l.clientId = clientId;
      if (!s.clients.find((c) => c.id === clientId)) {
        s.clients.push({ id: clientId, approved: 0, disputed: 0, autoReleased: 0, refunded: 0 });
      }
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
  return syncLink(linkId);
}
