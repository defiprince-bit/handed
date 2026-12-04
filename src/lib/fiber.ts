// Server-side Fiber node RPC client. Never import this from a client component:
// the node RPC must stay behind our API and is never exposed to the browser.

const RPC_URL = process.env.FIBER_RPC_URL ?? "http://127.0.0.1:8227";

type Hex = `0x${string}`;

export async function fiberRpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(RPC_URL, {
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

/** Normal invoice: the node knows the preimage and settles on arrival. */
export function newInvoice(opts: { amount: bigint; description?: string; expirySeconds?: number }) {
  return fiberRpc<{ invoice_address: string; invoice: unknown }>("new_invoice", [
    {
      amount: toHex(opts.amount),
      currency: "Fibt",
      description: opts.description,
      expiry: opts.expirySeconds ? toHex(opts.expirySeconds) : undefined,
      hash_algorithm: "sha256",
    },
  ]);
}

/**
 * Hold invoice (escrow): we pass only the payment hash. The payer's funds lock
 * when they pay; the node holds them until we settle (release to the freelancer)
 * or cancel (refund the client). The preimage stays on our server.
 */
export function newHoldInvoice(opts: {
  amount: bigint;
  paymentHash: Hex;
  description?: string;
  expirySeconds?: number;
}) {
  return fiberRpc<{ invoice_address: string; invoice: unknown }>("new_invoice", [
    {
      amount: toHex(opts.amount),
      currency: "Fibt",
      payment_hash: opts.paymentHash,
      description: opts.description,
      expiry: opts.expirySeconds ? toHex(opts.expirySeconds) : undefined,
      hash_algorithm: "sha256",
    },
  ]);
}

export const settleInvoice = (paymentHash: Hex, preimage: Hex) =>
  fiberRpc<null>("settle_invoice", [{ payment_hash: paymentHash, payment_preimage: preimage }]);

export const cancelInvoice = (paymentHash: Hex) =>
  fiberRpc<unknown>("cancel_invoice", [{ payment_hash: paymentHash }]);

export const getInvoice = (paymentHash: Hex) =>
  fiberRpc<{ status: "Open" | "Received" | "Paid" | "Cancelled" | "Expired"; invoice_address: string }>(
    "get_invoice",
    [{ payment_hash: paymentHash }],
  );

export const nodeInfo = () => fiberRpc<{ version: string; pubkey: string; channel_count: Hex }>("node_info", [{}]);
