// Server-side Fiber node RPC client. Never import this from a client component:
// the node RPC must stay behind our API and is never exposed to the browser.

const HUB_URL = process.env.FIBER_RPC_URL ?? "http://127.0.0.1:8227";
const PAYER_URL = process.env.FIBER_PAYER_RPC_URL ?? "";

export type Hex = `0x${string}`;
export type InvoiceStatus = "Open" | "Received" | "Paid" | "Cancelled" | "Expired";
export type PaymentStatus = "Created" | "Inflight" | "Success" | "Failed";

async function rpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    cache: "no-store",
  });
  const body = (await res.json()) as { result?: T; error?: { code: number; message: string } };
  if (body.error) throw new Error(`fiber ${method}: ${body.error.message}`);
  return body.result as T;
}

export const toHex = (n: bigint | number): Hex => `0x${BigInt(n).toString(16)}`;

export const hubRpc = <T,>(method: string, params: unknown[] = []) => rpc<T>(HUB_URL, method, params);
export const payerRpc = <T,>(method: string, params: unknown[] = []) => {
  if (!PAYER_URL) throw new Error("FIBER_PAYER_RPC_URL is not set");
  return rpc<T>(PAYER_URL, method, params);
};

export function newHoldInvoice(opts: {
  amount: bigint;
  paymentHash: Hex;
  description?: string;
  expirySeconds?: number;
  finalExpiryDeltaMs?: number;
}) {
  return hubRpc<{ invoice_address: string; invoice: unknown }>("new_invoice", [
    {
      amount: toHex(opts.amount),
      currency: "Fibt",
      payment_hash: opts.paymentHash,
      description: opts.description,
      expiry: opts.expirySeconds ? toHex(opts.expirySeconds) : undefined,
      final_expiry_delta: opts.finalExpiryDeltaMs ? toHex(opts.finalExpiryDeltaMs) : undefined,
      hash_algorithm: "sha256",
    },
  ]);
}

export const settleInvoice = (paymentHash: Hex, preimage: Hex) =>
  hubRpc<null>("settle_invoice", [{ payment_hash: paymentHash, payment_preimage: preimage }]);

export const cancelInvoice = (paymentHash: Hex) =>
  hubRpc<unknown>("cancel_invoice", [{ payment_hash: paymentHash }]);

export const getInvoice = (paymentHash: Hex) =>
  hubRpc<{ status: InvoiceStatus; invoice_address: string }>("get_invoice", [
    { payment_hash: paymentHash },
  ]);

export const nodeInfo = () =>
  hubRpc<{ version: string; pubkey: string; channel_count: Hex }>("node_info", [{}]);

export type Payment = {
  payment_hash: Hex;
  status: PaymentStatus;
  failed_error: string | null;
  fee: Hex;
};

export const sendPayment = (invoice: string, dryRun = false) =>
  payerRpc<Payment>("send_payment", [{ invoice, dry_run: dryRun }]);

export const getPayment = (paymentHash: Hex) =>
  payerRpc<Payment>("get_payment", [{ payment_hash: paymentHash }]);

export const hasPayer = () => Boolean(PAYER_URL);
