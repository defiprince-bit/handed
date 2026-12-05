// Server-side Fiber node RPC client. Never import this from a client component:
// the node RPC must stay behind our API and is never exposed to the browser.

const HUB_URL = process.env.FIBER_RPC_URL ?? "http://127.0.0.1:8227";
const PAYER_URL = process.env.FIBER_PAYER_RPC_URL ?? "";
// Optional bearer token for a hub RPC reached through the authenticated proxy
// (scripts/rpc-proxy.mjs). Never sent to the browser.
const HUB_TOKEN = process.env.FIBER_RPC_TOKEN ?? "";

export type Hex = `0x${string}`;
export type InvoiceStatus = "Open" | "Received" | "Paid" | "Cancelled" | "Expired";
export type PaymentStatus = "Created" | "Inflight" | "Success" | "Failed";

async function rpc<T>(url: string, method: string, params: unknown[] = [], token = ""): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    cache: "no-store",
  });
  const body = (await res.json()) as { result?: T; error?: { code: number; message: string } };
  if (body.error) throw new Error(`fiber ${method}: ${body.error.message}`);
  return body.result as T;
}

export const toHex = (n: bigint | number): Hex => `0x${BigInt(n).toString(16)}`;

// HANDED_FIBER=relay: this server never calls the node. Each call becomes a job row in the
// hosted database; the relay worker on the node box runs it and writes the result back.
export const RELAY = process.env.HANDED_FIBER === "relay";
const RELAY_TIMEOUT_MS = Number(process.env.HANDED_RELAY_TIMEOUT_MS ?? 20_000);

async function relayRpc<T>(method: string, params: unknown[]): Promise<T> {
  const { db, ensureSchema } = await import("./db");
  const { randomBytes } = await import("crypto");
  await ensureSchema();
  const id = randomBytes(12).toString("hex");
  await db().execute({
    sql: "INSERT INTO jobs (id, method, params, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
    args: [id, method, JSON.stringify(params), Date.now()],
  });
  const deadline = Date.now() + RELAY_TIMEOUT_MS;
  let wait = 60;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait + 40, 250);
    const r = await db().execute({ sql: "SELECT status, result, error FROM jobs WHERE id = ?", args: [id] });
    const row = r.rows[0];
    if (!row || row.status === "pending" || row.status === "running") continue;
    if (row.status === "error") throw new Error(`fiber ${method}: ${String(row.error)}`);
    return JSON.parse(String(row.result ?? "null")) as T;
  }
  throw new Error("The Handed node didn’t answer in time. Please try again in a moment.");
}

export const hubRpc = <T,>(method: string, params: unknown[] = []) =>
  RELAY ? relayRpc<T>(method, params) : rpc<T>(HUB_URL, method, params, HUB_TOKEN);
export const payerRpc = <T,>(method: string, params: unknown[] = []) => {
  if (!PAYER_URL) throw new Error("FIBER_PAYER_RPC_URL is not set");
  return rpc<T>(PAYER_URL, method, params);
};

// RUSD (Stable++) on CKB testnet: an xUDT with 8 decimals. Values can be overridden by env.
const RUSD_TYPE_SCRIPT = {
  code_hash: process.env.RUSD_CODE_HASH ?? "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
  hash_type: process.env.RUSD_HASH_TYPE ?? "type",
  args: process.env.RUSD_ARGS ?? "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b",
};

/** Undefined for plain CKB invoices; the RUSD type script when the app runs in RUSD. */
export function udtTypeScript() {
  return process.env.NEXT_PUBLIC_HANDED_ASSET === "rusd" ? RUSD_TYPE_SCRIPT : undefined;
}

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
      udt_type_script: udtTypeScript(),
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
