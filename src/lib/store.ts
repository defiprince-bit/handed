import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import path from "path";

export type LinkStatus =
  | "open"
  | "held"
  | "released"
  | "disputed"
  | "refunded"
  | "expired"
  | "cancelled";

export type LinkRecord = {
  id: string;
  freelancerId: string;
  freelancerName: string;
  clientId?: string;
  /** Last client browser that opened the pay page while it was open (v1 attribution). */
  payerCandidate?: string;
  amount: string; // shannons, decimal string of integer
  note?: string;
  jobId?: string;
  milestoneIndex?: number;
  milestoneTotal?: number;
  invoiceAddress: string;
  paymentHash: string;
  preimage: string;
  status: LinkStatus;
  createdAt: number;
  paidAt?: number;
  heldUntil?: number;
  releaseWindowMs: number;
  measuredMs?: number;
  networkFee?: string;
  ourFee?: string;
  disputeReason?: string;
  disputedAt?: number;
  reviewBy?: number;
  settledAt?: number;
  refundedAt?: number;
  releaseKind?: "approved" | "auto" | "review";
  /** Set when the hold-limit safety resolved the payment (released or refunded). */
  closedBy?: "hold-limit";
  /** Judge test payment from Handed's test node (hosted site). Money from it is never withdrawable. */
  testPay?: {
    requestedAt: number;
    /** Hashed connection IP, only for the per-day limit. Never sent to the browser. */
    ipHash?: string;
    status: "requested" | "sending" | "sent" | "failed";
    sentAt?: number;
    error?: string;
  };
};

export type Freelancer = {
  id: string;
  name: string;
  createdAt: number;
  /** Set when the freelancer finished onboarding (wallet sign-in plus a display name). */
  onboardedAt?: number;
  /** KeyWay account id and CKB address the freelancer connected. Claimed by the browser, not yet verified server-side. */
  keywayUserId?: string;
  walletAddress?: string;
};

export type WithdrawalStatus = "pending" | "sending" | "sent" | "failed";
/** A withdrawal of released balance, paid by the hub to a Fiber invoice or a plain wallet address of the freelancer's own. */
export type Withdrawal = {
  id: string;
  freelancerId: string;
  amount: string; // shannons, equal to the invoice amount
  invoice: string;
  paymentHash: string;
  payee?: string;
  status: WithdrawalStatus;
  createdAt: number;
  updatedAt: number;
  attempts: number;
  sendingSince?: number;
  sentAt?: number;
  fee?: string;
  error?: string;
  /** "fiber" (default, pays an invoice) or "onchain" (sends CKB to a normal wallet address). */
  kind?: "fiber" | "onchain";
  /** On-chain only: the destination ckt1 address, the signed transaction (kept so a retry resends the same one) and its hash. */
  address?: string;
  rawTx?: string;
  txHash?: string;
};
export type Client = {
  id: string;
  paid: number;
  approved: number;
  disputed: number;
  autoReleased: number;
  refunded: number;
};

export type Store = {
  links: LinkRecord[];
  freelancers: Freelancer[];
  clients: Client[];
  withdrawals: Withdrawal[];
};

const DIR = path.join(process.cwd(), "data");
const FILE = path.join(DIR, "store.json");

// Where the store lives. Locally: data/store.json. With HANDED_STORE=db it is one JSON
// document in the hosted libSQL database (Turso), written with a version check so the
// site and the box worker never overwrite each other.
const USE_DB = process.env.HANDED_STORE === "db";

const empty = (): Store => ({ links: [], freelancers: [], clients: [], withdrawals: [] });

function normalise(s: Partial<Store> | null): Store {
  const out = (s ?? empty()) as Store;
  out.links ??= [];
  out.freelancers ??= [];
  out.clients ??= [];
  out.withdrawals ??= [];
  return out;
}

let cache: Store | null = null;
let queue: Promise<void> = Promise.resolve();

function load(): Store {
  if (cache) return cache;
  cache = existsSync(FILE) ? normalise(JSON.parse(readFileSync(FILE, "utf8"))) : empty();
  return cache;
}

function save(s: Store) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(s, null, 2));
  cache = s;
}

async function dbRead(): Promise<{ store: Store; ver: number | null }> {
  const { db, ensureSchema } = await import("./db");
  await ensureSchema();
  const r = await db().execute({ sql: "SELECT v, ver FROM kv WHERE k = 'store'", args: [] });
  if (!r.rows.length) return { store: empty(), ver: null };
  return { store: normalise(JSON.parse(String(r.rows[0].v))), ver: Number(r.rows[0].ver) };
}

/** Writes only if nobody else wrote since we read. Returns false on a conflict. */
async function dbWrite(s: Store, ver: number | null): Promise<boolean> {
  const { db } = await import("./db");
  const v = JSON.stringify(s);
  if (ver === null) {
    const r = await db().execute({ sql: "INSERT OR IGNORE INTO kv (k, v, ver) VALUES ('store', ?, 1)", args: [v] });
    return r.rowsAffected === 1;
  }
  const r = await db().execute({
    sql: "UPDATE kv SET v = ?, ver = ver + 1 WHERE k = 'store' AND ver = ?",
    args: [v, ver],
  });
  return r.rowsAffected === 1;
}

export function withStore<T>(fn: (s: Store) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    if (!USE_DB) {
      const s = load();
      const result = await fn(s);
      save(s);
      return result;
    }
    // Optimistic concurrency: re-run on a conflict. Escrow steps are idempotent
    // (they re-check the invoice before settling or cancelling), so a re-run is safe.
    for (let attempt = 0; attempt < 8; attempt++) {
      const { store, ver } = await dbRead();
      const result = await fn(store);
      if (await dbWrite(store, ver)) return result;
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
    }
    throw new Error("Busy, please try again.");
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Read-only snapshot of the store. */
export async function readStore(): Promise<Store> {
  if (!USE_DB) return load();
  return (await dbRead()).store;
}

export function clientRecord(s: Store, id: string): Client {
  let c = s.clients.find((x) => x.id === id);
  if (!c) {
    c = { id, paid: 0, approved: 0, disputed: 0, autoReleased: 0, refunded: 0 };
    s.clients.push(c);
  }
  c.paid ??= 0;
  return c;
}

export function publicLink(link: LinkRecord) {
  const { preimage: _omit, payerCandidate: _cand, testPay, ...rest } = link;
  void _omit;
  void _cand;
  const test = testPay ? { status: testPay.status, error: testPay.error } : undefined;
  return { ...rest, testPay: test };
}

/** Paid by Handed's test node (or still being paid by it). Such money is for trying Handed and can't be withdrawn. */
export const isTestPaid = (l: LinkRecord) => Boolean(l.testPay && l.testPay.status !== "failed");

export type PublicLink = ReturnType<typeof publicLink>;
