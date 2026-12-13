// Withdrawals: a freelancer pays out released balance to their own wallet.
//
// Flow: the freelancer gives Handed a Fiber invoice created in their own wallet (KeyWay or any Fiber
// wallet). The site checks it and reserves the amount from their released balance in one atomic store
// write (so two requests can't spend the same money). The relay worker on the node box then pays the
// invoice from the hub. The site never holds a way to pay: "send_payment" is not in the worker's job
// whitelist, the worker only pays withdrawal records it finds in the store, and it re-checks each one.
import { randomBytes } from "crypto";
import { ccc } from "@ckb-ccc/core";
import { ASSET_KIND } from "./display";
import { MAX_WITHDRAW_CKB, MAX_WITHDRAW_DAILY_CKB } from "./config";
import { hubRpc, RELAY, toHex, type Hex } from "./fiber";
import { isTestPaid, withStore, readStore, type LinkRecord, type Store, type Withdrawal } from "./store";

const SHANNONS = 100_000_000n;
const MIN_WITHDRAW = SHANNONS; // 1 CKB
const MAX_ROUTING_FEE = 100_000_000n; // the worker refuses to pay more than 1 CKB of routing fee
const MIN_EXPIRY_LEFT_MS = 60_000;

const kept = (l: LinkRecord) => BigInt(l.amount) - BigInt(l.ourFee ?? "0");
const live = (w: Withdrawal) => w.status !== "failed";

export type Balance = { released: string; reserved: string; available: string; test: string };

/** Released money (amount minus our fee) less every withdrawal that is not failed. Held money is never counted. */
export function balanceOf(store: Store, freelancerId: string): Balance {
  const mine = store.links.filter((l) => l.freelancerId === freelancerId && l.status === "released");
  // Money from judge test payments stays inside Handed's test nodes: shown, never withdrawable.
  const released = mine.filter((l) => !isTestPaid(l)).reduce((n, l) => n + kept(l), 0n);
  const test = mine.filter(isTestPaid).reduce((n, l) => n + kept(l), 0n);
  const reserved = store.withdrawals
    .filter((w) => w.freelancerId === freelancerId && live(w))
    .reduce((n, w) => n + BigInt(w.amount), 0n);
  const available = released > reserved ? released - reserved : 0n;
  return { released: released.toString(), reserved: reserved.toString(), available: available.toString(), test: test.toString() };
}

export const publicWithdrawal = ({ invoice: _i, rawTx: _r, ...rest }: Withdrawal) => {
  void _i;
  void _r;
  return rest;
};

// A CKB cell must hold at least 61 CKB, so that is the smallest on-chain payout (some wallet types need slightly more).
const MIN_ONCHAIN = 61n * SHANNONS;
const wholeCkb = (n: bigint) => (n % SHANNONS === 0n ? (n / SHANNONS).toString() : (Number(n) / 1e8).toString());
const testnetClient = () => new ccc.ClientPublicTestnet();

/** Checks a pasted wallet address and returns its lock script plus the smallest amount that wallet can receive. */
async function readAddress(text: string) {
  if (/^ckb1/i.test(text)) throw new WithdrawError("That’s a mainnet address. Handed runs on testnet, so use a testnet wallet address that starts with ckt1…");
  if (/^fib/i.test(text)) throw new WithdrawError("That’s a Fiber invoice, not a wallet address. Use “Have a Fiber invoice instead?” below it.");
  if (!/^ckt1/i.test(text) || text.length > 400) throw new WithdrawError("Paste a testnet wallet address that starts with ckt1…");
  try {
    const { script } = await ccc.Address.fromString(text, testnetClient());
    const needed = BigInt(ccc.CellOutput.from({ capacity: 0, lock: script }).occupiedSize) * SHANNONS;
    return { min: needed > MIN_ONCHAIN ? needed : MIN_ONCHAIN };
  } catch {
    throw new WithdrawError("That doesn’t look like a valid testnet wallet address. Check it and try again.");
  }
}

/** Reserves an on-chain payout of "amountCkb" to a plain CKB address. The relay worker sends it, once. */
export async function requestOnchainWithdrawal(freelancerId: string, address: string, amountCkb: string): Promise<Withdrawal> {
  const text = address.trim();
  const { min } = await readAddress(text);
  const t = amountCkb.trim();
  if (!/^\d+(\.\d{1,8})?$/.test(t)) throw new WithdrawError("Enter the amount in CKB, for example 100.");
  const [whole, frac = ""] = t.split(".");
  const amount = BigInt(whole) * SHANNONS + BigInt(frac.padEnd(8, "0"));
  if (amount < min) {
    throw new WithdrawError(`The smallest withdrawal to a wallet address is ${wholeCkb(min)} CKB. A CKB wallet can only hold payments of at least that size.`);
  }
  if (amount > BigInt(MAX_WITHDRAW_CKB) * SHANNONS) throw new WithdrawError(`The largest single withdrawal is ${MAX_WITHDRAW_CKB} CKB.`);
  return withStore((s) => {
    const f = s.freelancers.find((x) => x.id === freelancerId);
    if (!f?.onboardedAt) throw new WithdrawError("Finish setting up your account first.", 403);
    if (amount > BigInt(balanceOf(s, freelancerId).available)) {
      throw new WithdrawError("That's more than your released balance. Held payments can't be withdrawn until they're released.");
    }
    const now = Date.now();
    if (s.withdrawals.some((w) => w.freelancerId === freelancerId && w.kind === "onchain" && live(w) && w.address === text && w.amount === amount.toString() && now - w.createdAt < 10_000)) {
      throw new WithdrawError("That withdrawal was just started. Check the history below.", 409);
    }
    const id = randomBytes(8).toString("hex");
    const w: Withdrawal = {
      id,
      freelancerId,
      amount: amount.toString(),
      invoice: "",
      paymentHash: `onchain-${id}`, // unique placeholder: on-chain payouts have no Fiber payment hash
      kind: "onchain",
      address: text,
      status: "pending",
      createdAt: now,
      updatedAt: now,
      attempts: 0,
    };
    s.withdrawals.push(w);
    return w;
  });
}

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
      kind: "fiber",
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

const CHAIN_GIVE_UP_MS = 10 * 60_000;

/** On-chain payouts (worker side). The signed transaction is saved before it is broadcast, so a restart resends the same one and never a second payout. */
async function processOnchain(w0: Withdrawal): Promise<number> {
  const chain = await import("./onchain");
  if (w0.status === "sending") {
    if (!w0.rawTx || !w0.txHash) {
      // Stopped before anything was signed, so nothing can have been sent.
      if (Date.now() - (w0.sendingSince ?? 0) > NOT_FOUND_GRACE_MS) return (await setState(w0.id, ["sending"], { status: "pending" })) ? 1 : 0;
      return 0;
    }
    let state = await chain.chainState(w0.txHash);
    if (state === "unknown") {
      try { await chain.broadcast(w0.rawTx); } catch { /* it may already be known to the network */ }
      state = await chain.chainState(w0.txHash);
    }
    if (state === "committed") return (await setState(w0.id, ["sending"], { status: "sent", sentAt: Date.now(), error: undefined })) ? 1 : 0;
    const dead = state === "rejected" || (state === "unknown" && Date.now() - (w0.sendingSince ?? 0) > CHAIN_GIVE_UP_MS);
    if (dead) return (await setState(w0.id, ["sending"], { status: "failed", error: "The network didn’t accept the payment. Nothing was sent and the money is back in your balance." })) ? 1 : 0;
    return 0;
  }
  const claimed = await setState(w0.id, ["pending"], { status: "sending", sendingSince: Date.now(), attempts: w0.attempts + 1 });
  if (!claimed) return 0;
  try {
    const f = (await readStore()).freelancers.find((x) => x.id === claimed.freelancerId);
    if (!f?.onboardedAt) throw new Error("Account not set up.");
    const { min } = await readAddress(claimed.address ?? "");
    const amount = BigInt(claimed.amount);
    if (amount < min) throw new Error("Below the smallest wallet payout.");
    if (amount > BigInt(MAX_WITHDRAW_CKB) * SHANNONS) throw new Error("Over the single-withdrawal limit.");
    const since = Date.now() - 24 * 3600_000;
    const day = (await readStore()).withdrawals
      .filter((x) => x.id !== claimed.id && (x.status === "sent" || x.status === "sending") && x.updatedAt >= since)
      .reduce((n, x) => n + BigInt(x.amount), 0n);
    if (day + amount > BigInt(MAX_WITHDRAW_DAILY_CKB) * SHANNONS) throw new Error("Daily withdrawal limit reached. Try again later.");
    let built;
    try {
      built = await chain.buildPayout(claimed.address ?? "", amount);
    } catch (e) {
      console.error("[handed] on-chain build failed:", e instanceof Error ? e.message : e);
      throw new Error("Payouts to wallet addresses are paused for a moment. Nothing was sent and the money is back in your balance. Please try again soon.");
    }
    // Save the signed transaction first. If we stop right after this, the next pass resends this same one.
    const saved = await setState(claimed.id, ["sending"], { txHash: built.txHash, rawTx: built.rawTx, fee: built.fee.toString() });
    if (!saved) return 1;
    try {
      await chain.broadcast(built.rawTx);
    } catch (e) {
      // Not accepted now. The next pass checks the chain and either confirms it, resends it or gives up after a while.
      console.error("[handed] broadcast problem:", e instanceof Error ? e.message : e);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await setState(claimed.id, ["sending"], { status: "failed", error: friendly(msg) });
  }
  return 1;
}

/** Worker side. Runs on the node box with direct access to the hub. Returns how many withdrawals moved. */
export async function processWithdrawals(): Promise<number> {
  if (RELAY) throw new Error("Withdrawals are paid by the relay worker, never by the site.");
  const store = await readStore();
  let moved = 0;
  for (const w0 of store.withdrawals) {
    if (w0.kind === "onchain") {
      if (w0.status === "pending" || w0.status === "sending") moved += await processOnchain(w0);
      continue;
    }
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
