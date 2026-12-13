// Judge test payments on the hosted site. The site only records a request; the relay worker on
// the node side pays it from a separate test node, so judges can try the whole flow without
// KeyWay or faucet funds. Limits: a small amount per payment, a few per connection per day and a
// daily total. Money from a test payment is never withdrawable (see balanceOf), so it can't leave
// Handed's own test nodes.
import { createHash } from "crypto";
import { JUDGE_TEST_PAY, TEST_PAY_DAILY_CKB, TEST_PAY_MAX_CKB, TEST_PAY_PER_IP_DAILY } from "./config";
import { getInvoice, getPayment, hasPayer, sendPayment, type Hex } from "./fiber";
import { publicLink, readStore, withStore, type LinkRecord, type PublicLink } from "./store";

const DAY_MS = 24 * 60 * 60 * 1000;
const maxShannons = () => BigInt(Math.round(TEST_PAY_MAX_CKB * 1e8));
const dailyShannons = () => BigInt(Math.round(TEST_PAY_DAILY_CKB * 1e8));

export const testPayLimits = () => ({ maxCkb: TEST_PAY_MAX_CKB, perDay: TEST_PAY_PER_IP_DAILY });

const hashIp = (ip: string) => createHash("sha256").update(`handed-test-pay:${ip}`).digest("hex").slice(0, 16);

function counted(links: LinkRecord[], since: number) {
  return links.filter((l) => l.testPay && l.testPay.status !== "failed" && l.testPay.requestedAt >= since);
}

export class TestPayError extends Error {}

/** Records a judge's request to pay this link from the test node. The worker does the paying. */
export async function requestTestPay(linkId: string, clientId: string, ip: string): Promise<PublicLink> {
  if (!JUDGE_TEST_PAY) throw new TestPayError("Test payments are switched off right now. You can still pay with KeyWay.");
  const ipHash = hashIp(ip || "unknown");
  return withStore((s) => {
    const link = s.links.find((l) => l.id === linkId);
    if (!link) throw new TestPayError("Payment not found.");
    if (link.testPay && link.testPay.status !== "failed") return publicLink(link);
    if (link.status !== "open") throw new TestPayError("This request is no longer waiting for payment.");
    if (BigInt(link.amount) > maxShannons()) {
      throw new TestPayError(
        `Test payments are limited to ${TEST_PAY_MAX_CKB} CKB each. Create a link for ${TEST_PAY_MAX_CKB} CKB or less to try it.`,
      );
    }
    const recent = counted(s.links, Date.now() - DAY_MS);
    if (recent.filter((l) => l.testPay?.ipHash === ipHash).length >= TEST_PAY_PER_IP_DAILY) {
      throw new TestPayError("You’ve used today’s test payments from this connection. Try again tomorrow, or pay with KeyWay.");
    }
    const total = recent.reduce((n, l) => n + BigInt(l.amount), 0n);
    if (total + BigInt(link.amount) > dailyShannons()) {
      throw new TestPayError("Today’s test payments are used up. Try again tomorrow, or pay with KeyWay.");
    }
    link.payerCandidate = clientId;
    link.testPay = { requestedAt: Date.now(), ipHash, status: "requested" };
    return publicLink(link);
  });
}

const FAILED = "The test payment didn’t go through. Nothing was taken. Please try again in a minute.";

async function setTest(linkId: string, from: string[], patch: Partial<NonNullable<LinkRecord["testPay"]>>, extra?: (l: LinkRecord) => void) {
  return withStore((s) => {
    const l = s.links.find((x) => x.id === linkId);
    if (!l?.testPay || !from.includes(l.testPay.status)) return false;
    Object.assign(l.testPay, patch);
    extra?.(l);
    return true;
  });
}

/** Worker only: pays requested test payments from the test node, re-checking every limit first. */
export async function processTestPays(): Promise<number> {
  if (!JUDGE_TEST_PAY || !hasPayer()) return 0;
  const s = await readStore();
  const todo = s.links.filter((l) => l.testPay?.status === "requested");
  let moved = 0;
  for (const req of todo) {
    // Claim it and check the limits again against the latest store.
    const claim = await withStore((st) => {
      const l = st.links.find((x) => x.id === req.id);
      if (!l?.testPay || l.testPay.status !== "requested") return null;
      let why = "";
      if (l.status !== "open") why = "This request is no longer waiting for payment.";
      else if (BigInt(l.amount) > maxShannons()) why = `Test payments are limited to ${TEST_PAY_MAX_CKB} CKB each.`;
      else {
        const sent = st.links
          .filter((x) => x.id !== l.id && (x.testPay?.status === "sending" || x.testPay?.status === "sent") && (x.testPay.sentAt ?? x.testPay.requestedAt) >= Date.now() - DAY_MS)
          .reduce((n, x) => n + BigInt(x.amount), 0n);
        if (sent + BigInt(l.amount) > dailyShannons()) why = "Today’s test payments are used up. Try again tomorrow, or pay with KeyWay.";
      }
      if (why) {
        l.testPay.status = "failed";
        l.testPay.error = why;
        return null;
      }
      l.testPay.status = "sending";
      l.testPay.sentAt = Date.now();
      return { invoice: l.invoiceAddress, hash: l.paymentHash as Hex };
    });
    if (!claim) continue;
    moved += 1;
    try {
      const started = Date.now();
      let ok = false;
      let fee: string | undefined;
      let p = await sendPayment(claim.invoice, false);
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        const inv = await getInvoice(claim.hash);
        if (inv.status === "Received" || inv.status === "Paid") {
          ok = true;
          break;
        }
        p = await getPayment(claim.hash);
        if (p.status === "Failed") break;
        await new Promise((r) => setTimeout(r, 300));
      }
      try {
        const done = await getPayment(claim.hash);
        if (done.fee) fee = BigInt(done.fee).toString();
      } catch {
        /* the fee is best-effort */
      }
      if (ok) {
        await setTest(req.id, ["sending"], { status: "sent" }, (l) => {
          l.measuredMs = Date.now() - started;
          if (fee) l.networkFee = fee;
        });
      } else if (p.status === "Failed") {
        await setTest(req.id, ["sending"], { status: "failed", error: FAILED });
      }
      // Still in flight after a minute: left as "sending"; the escrow sweep marks it held when it lands.
    } catch (e) {
      console.error("test pay", req.id, e instanceof Error ? e.message : e);
      await setTest(req.id, ["sending"], { status: "failed", error: FAILED });
    }
  }
  return moved;
}

