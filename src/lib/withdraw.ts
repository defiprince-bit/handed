// Withdrawals: a freelancer pays out released balance to their own wallet.
//
// Flow: the freelancer gives Handed a Fiber invoice created in their own wallet (KeyWay or any Fiber
// wallet). The site checks it and reserves the amount from their released balance in one atomic store
// write (so two requests can't spend the same money). The relay worker on the node box then pays the
// invoice from the hub. The site never holds a way to pay: "send_payment" is not in the worker's job
// whitelist, the worker only pays withdrawal records it finds in the store, and it re-checks each one.
import { randomBytes } from "crypto";
import { ASSET_KIND } from "./display";
import { MAX_WITHDRAW_CKB, MAX_WITHDRAW_DAILY_CKB } from "./config";
import { hubRpc, RELAY, toHex, type Hex } from "./fiber";
import { withStore, readStore, type LinkRecord, type Store, type Withdrawal } from "./store";

const SHANNONS = 100_000_000n;
const MIN_WITHDRAW = SHANNONS; // 1 CKB
const MAX_ROUTING_FEE = 100_000_000n; // the worker refuses to pay more than 1 CKB of routing fee
const MIN_EXPIRY_LEFT_MS = 60_000;

const kept = (l: LinkRecord) => BigInt(l.amount) - BigInt(l.ourFee ?? "0");
const live = (w: Withdrawal) => w.status !== "failed";

export type Balance = { released: string; reserved: string; available: string };

/** Released money (amount minus our fee) less every withdrawal that is not failed. Held money is never counted. */
export function balanceOf(store: Store, freelancerId: string): Balance {
  const released = store.links
    .filter((l) => l.freelancerId === freelancerId && l.status === "released")
    .reduce((n, l) => n + kept(l), 0n);
  const reserved = store.withdrawals
    .filter((w) => w.freelancerId === freelancerId && live(w))
    .reduce((n, w) => n + BigInt(w.amount), 0n);
  const available = released > reserved ? released - reserved : 0n;
  return { released: released.toString(), reserved: reserved.toString(), available: available.toString() };
}

export const publicWithdrawal = ({ invoice: _i, ...rest }: Withdrawal) => {
  void _i;
  return rest;
};

type ParsedInvoice = {
  invoice: {
    currency: string;
    amount?: Hex;
    data: { timestamp: Hex; payment_hash: Hex; attrs: Record<string, unknown>[] };
  };
};

function attr<T = unknown>(attrs: Record<string, unknown>[], key: string): T | undefined {
  for (const a of attrs) if (key in a) return a[key] as T;
  return undefined;
}

export class WithdrawError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Reads an invoice through the node (the site has no invoice decoder of its own). */
export async function inspectInvoice(invoice: string) {
  let parsed: ParsedInvoice;
  try {
    parsed = await hubRpc<ParsedInvoice>("parse_invoice", [{ invoice }]);
  } catch {
    throw new WithdrawError("That doesn't look like a Fiber invoice. Create one in your wallet and paste it here.");
  }
  const i = parsed.invoice;
  const attrs = i.data.attrs ?? [];
  const amount = i.amount ? BigInt(i.amount) : 0n;
  const expirySeconds = Number(BigInt(attr<Hex>(attrs, "expiry_time") ?? "0x0e10"));
  return {
    currency: i.currency,
    amount,
    paymentHash: i.data.payment_hash,
    payee: attr<string>(attrs, "payee_public_key"),
    expiresAt: Number(BigInt(i.data.timestamp)) + expirySeconds * 1000,
    hasUdt: Boolean(attr(attrs, "udt_script")),
  };
}

/** Checks the invoice and reserves the amount. Idempotent per invoice: one payment hash is accepted once. */
export async function requestWithdrawal(freelancerId: string, invoice: string): Promise<Withdrawal> {
  const text = invoice.trim();
  if (/^ck[bt]1/i.test(text)) {
    throw new WithdrawError("That’s your wallet address, not an invoice. Tap “Make an invoice in my KeyWay wallet” and it fills this in for you (it starts with fibt…).");
  }
  if (!/^fib[a-z]/i.test(text) || text.length > 4000) {
    throw new WithdrawError("Paste a Fiber invoice (it starts with fibt…).");
  }
  const info = await inspectInvoice(text);
  if (info.currency !== "Fibt") throw new WithdrawError("This server only pays testnet invoices.");
  if (info.hasUdt !== (ASSET_KIND === "rusd")) throw new WithdrawError(`Use an invoice for ${ASSET_KIND === "rusd" ? "RUSD" : "testnet CKB"}.`);
  if (info.amount <= 0n) throw new WithdrawError("The invoice has no amount. Create one for the amount you want to withdraw.");
  if (info.amount < MIN_WITHDRAW) throw new WithdrawError("The smallest withdrawal is 1 CKB.");
  if (info.amount > BigInt(MAX_WITHDRAW_CKB) * SHANNONS) {
    throw new WithdrawError(`The largest single withdrawal is ${MAX_WITHDRAW_CKB} CKB.`);
  }
  if (info.expiresAt < Date.now() + MIN_EXPIRY_LEFT_MS) {
    throw new WithdrawError("That invoice has expired or is about to. Create a new one.");
  }
  return withStore((s) => {
    const f = s.freelancers.find((x) => x.id === freelancerId);
    if (!f?.onboardedAt) throw new WithdrawError("Finish setting up your account first.", 403);
    if (s.withdrawals.some((w) => w.paymentHash === info.paymentHash)) {
      throw new WithdrawError("This invoice was already used. Create a new one.", 409);
    }
    const bal = balanceOf(s, freelancerId);
    if (info.amount > BigInt(bal.available)) {
      throw new WithdrawError("That's more than your released balance. Held payments can't be withdrawn until they're released.");
    }
    const now = Date.now();
    const w: Withdrawal = {
      id: randomBytes(8).toString("hex"),
      freelancerId,
      amount: info.amount.toString(),
      invoice: text,
      paymentHash: info.paymentHash,
      payee: info.payee,
      status: "pending",
      createdAt: now,
      updatedAt: now,
      attempts: 0,
    };
    s.withdrawals.push(w);
    return w;
  });
}

type Pay = { status: "Created" | "Inflight" | "Success" | "Failed"; failed_error?: string | null; fee?: Hex };

const SEND_WAIT_MS = 45_000;
const NOT_FOUND_GRACE_MS = 30_000;

async function setState(id: string, from: Withdrawal["status"][], patch: Partial<Withdrawal>): Promise<Withdrawal | null> {
  return withStore((s) => {
    const w = s.withdrawals.find((x) => x.id === id);
    if (!w || !from.includes(w.status)) return null;
    Object.assign(w, patch, { updatedAt: Date.now() });
    return { ...w };
  });
}

async function settle(w: Withdrawal, p: Pay) {
  if (p.status === "Success") {
    await setState(w.id, ["sending"], { status: "sent", sentAt: Date.now(), fee: BigInt(p.fee ?? "0x0").toString(), error: undefined });
  } else if (p.status === "Failed") {
    await setState(w.id, ["sending"], { status: "failed", error: friendly(p.failed_error) });
  }
}

function friendly(e?: string | null) {
  if (!e) return "The payment failed.";
  if (/no path|route/i.test(e)) return "No route to your wallet. Your wallet needs a Fiber channel with room to receive this amount.";
  if (/expired/i.test(e)) return "The invoice expired.";
  return e.slice(0, 200);
}

async function poll(w: Withdrawal, until: number): Promise<Pay | null> {
  while (Date.now() < until) {
    const p = await hubRpc<Pay>("get_payment", [{ payment_hash: w.paymentHash }]);
    if (p.status === "Success" || p.status === "Failed") return p;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

/** Worker side. Runs on the node box with direct access to the hub. Returns how many withdrawals moved. */
export async function processWithdrawals(): Promise<number> {
  if (RELAY) throw new Error("Withdrawals are paid by the relay worker, never by the site.");
  const store = await readStore();
  let moved = 0;
  for (const w0 of store.withdrawals) {
    if (w0.status === "sending") {
      // Resume after a restart: look the payment up, never pay twice.
      try {
        const p = await hubRpc<Pay>("get_payment", [{ payment_hash: w0.paymentHash }]);
        if (p.status === "Success" || p.status === "Failed") { await settle(w0, p); moved++; }
      } catch {
        if (Date.now() - (w0.sendingSince ?? 0) > NOT_FOUND_GRACE_MS) {
          // No payment exists on the node for this hash, so it is safe to try again.
          if (await setState(w0.id, ["sending"], { status: "pending" })) moved++;
        }
      }
      continue;
    }
    if (w0.status !== "pending") continue;
    const claimed = await setState(w0.id, ["pending"], { status: "sending", sendingSince: Date.now(), attempts: w0.attempts + 1 });
    if (!claimed) continue; // someone else took it
    moved++;
    const w = claimed;
    try {
      const f = (await readStore()).freelancers.find((x) => x.id === w.freelancerId);
      if (!f?.onboardedAt) throw new Error("Account not set up.");
      // Re-check against the invoice itself, not just our record.
      const info = await inspectInvoice(w.invoice);
      if (info.paymentHash !== w.paymentHash || info.amount.toString() !== w.amount) throw new Error("The invoice doesn't match the withdrawal.");
      if (info.amount > BigInt(MAX_WITHDRAW_CKB) * SHANNONS) throw new Error("Over the single-withdrawal limit.");
      const since = Date.now() - 24 * 3600_000;
      const day = (await readStore()).withdrawals
        .filter((x) => x.id !== w.id && (x.status === "sent" || x.status === "sending") && x.updatedAt >= since)
        .reduce((n, x) => n + BigInt(x.amount), 0n);
      if (day + info.amount > BigInt(MAX_WITHDRAW_DAILY_CKB) * SHANNONS) throw new Error("Daily withdrawal limit reached. Try again later.");
      if (info.expiresAt < Date.now() + 10_000) throw new Error("The invoice expired.");
      const started = await hubRpc<Pay>("send_payment", [{ invoice: w.invoice, max_fee_amount: toHex(MAX_ROUTING_FEE) }]);
      if (started.status === "Failed") {
        await settle(w, started);
        continue;
      }
      const done = await poll(w, Date.now() + SEND_WAIT_MS);
      if (done) await settle(w, done); // otherwise it stays "sending" and the next pass resolves it
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // A failure before send_payment (checks) is final. If the node may have the payment, leave it "sending".
      const sent = await hubRpc<Pay>("get_payment", [{ payment_hash: w.paymentHash }]).catch(() => null);
      if (sent && (sent.status === "Inflight" || sent.status === "Created" || sent.status === "Success")) {
        if (sent.status === "Success") await settle(w, sent);
        continue;
      }
      await setState(w.id, ["sending"], { status: "failed", error: friendly(msg) });
    }
  }
  return moved;
}
