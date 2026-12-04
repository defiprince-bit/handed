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
  approved: number;
  disputed: number;
  autoReleased: number;
  refunded: number;
};

type Store = {
  links: LinkRecord[];
  freelancers: Freelancer[];
  clients: Client[];
};

const DIR = path.join(process.cwd(), "data");
const FILE = path.join(DIR, "store.json");

const empty = (): Store => ({ links: [], freelancers: [], clients: [] });

let cache: Store | null = null;
let queue: Promise<void> = Promise.resolve();

function load(): Store {
  if (cache) return cache;
  if (!existsSync(FILE)) {
    cache = empty();
    return cache;
  }
  cache = JSON.parse(readFileSync(FILE, "utf8")) as Store;
  cache.links ??= [];
  cache.freelancers ??= [];
  cache.clients ??= [];
  return cache;
}

function save(s: Store) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(s, null, 2));
  cache = s;
}

export function withStore<T>(fn: (s: Store) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const s = load();
    const result = await fn(s);
    save(s);
    return result;
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function readStore(): Store {
  return load();
}

export function publicLink(link: LinkRecord) {
  const { preimage: _omit, ...rest } = link;
  void _omit;
  return rest;
}

export type PublicLink = ReturnType<typeof publicLink>;
