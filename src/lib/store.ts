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
};

export type Freelancer = { id: string; name: string; createdAt: number };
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
};

const DIR = path.join(process.cwd(), "data");
const FILE = path.join(DIR, "store.json");

// Where the store lives. Locally: data/store.json. On a serverless host (Vercel) the
// filesystem doesn't persist, so HANDED_STORE_URL points at the store endpoint of
// scripts/rpc-proxy.mjs on the node box, which serialises writes with a lock.
const REMOTE = process.env.HANDED_STORE_URL ?? "";
const REMOTE_TOKEN = process.env.HANDED_STORE_TOKEN ?? process.env.FIBER_RPC_TOKEN ?? "";

const empty = (): Store => ({ links: [], freelancers: [], clients: [] });

function normalise(s: Partial<Store> | null): Store {
  const out = (s ?? empty()) as Store;
  out.links ??= [];
  out.freelancers ??= [];
  out.clients ??= [];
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

async function remote<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${REMOTE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${REMOTE_TOKEN}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(`store ${path}: ${data.error ?? res.status}`);
  return data;
}

export function withStore<T>(fn: (s: Store) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    if (!REMOTE) {
      const s = load();
      const result = await fn(s);
      save(s);
      return result;
    }
    const tx = await remote<{ lock: string; store: Store | null }>("/tx/begin", {});
    try {
      const s = normalise(tx.store);
      const result = await fn(s);
      await remote("/tx/commit", { lock: tx.lock, store: s });
      return result;
    } catch (e) {
      await remote("/tx/abort", { lock: tx.lock }).catch(() => undefined);
      throw e;
    }
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Read-only snapshot of the store. */
export async function readStore(): Promise<Store> {
  if (!REMOTE) return load();
  const data = await remote<{ store: Store | null }>("/");
  return normalise(data.store);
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
  const { preimage: _omit, payerCandidate: _cand, ...rest } = link;
  void _omit;
  void _cand;
  return rest;
}

export type PublicLink = ReturnType<typeof publicLink>;
