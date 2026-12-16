// Handed relay worker. Runs on the node box; makes outbound connections only.
// 1. Jobs: picks up invoice jobs the site wrote to the hosted database, runs them on the
//    hub's local RPC and writes the results back. Only invoice methods are allowed;
//    channel and fund operations are refused.
// 2. Escrow sweep: every second, moves paid links to "held", auto-releases after the
//    review window and applies the hold-limit safety, without depending on the site.
// Start: HANDED_STORE=db HANDED_DB_URL=... HANDED_DB_TOKEN=... node --import tsx src/worker/relay.ts
import type { InStatement } from "@libsql/client";
import { writeFileSync } from "node:fs";
import { db, ensureSchema, resetDb } from "../lib/db";
import { tickEscrow } from "../lib/escrow";
import { processWithdrawals } from "../lib/withdraw";
import { processTestPays } from "../lib/test-pay";

if (process.env.HANDED_FIBER === "relay") throw new Error("The worker talks to the hub directly; unset HANDED_FIBER.");
if (process.env.HANDED_STORE !== "db") throw new Error("Set HANDED_STORE=db so the worker shares the site's store.");

const HUB = process.env.FIBER_RPC_URL ?? "http://127.0.0.1:8227";
// "parse_invoice" is read-only (the site reads withdrawal invoices with it). Paying is never a job: see withdrawLoop.
const ALLOWED = new Set(["new_invoice", "get_invoice", "settle_invoice", "cancel_invoice", "node_info", "parse_invoice"]);
const ACTIVE_POLL_MS = Number(process.env.RELAY_ACTIVE_POLL_MS ?? 100);
const IDLE_POLL_MS = Number(process.env.RELAY_IDLE_POLL_MS ?? 500);
const SWEEP_MS = Number(process.env.RELAY_SWEEP_MS ?? 1000);

// Test only: adds a delay before each job-queue query, to measure the relay against a
// local file database as if it were the hosted one (box -> Turso measured at ~178 ms warm).
const SIM_RTT_MS = Number(process.env.RELAY_SIMULATED_DB_RTT_MS ?? 0);
// Every network call the worker makes (hosted database and hub RPC) goes through fetch.
// Wrap the global fetch once so each call carries a hard deadline that really aborts the
// request, including reading the response body. Without this, a connection left half-open
// (for example after the box was paused) can hang a loop.
const FETCH_TIMEOUT_MS = Number(process.env.RELAY_FETCH_TIMEOUT_MS ?? 10_000);
const baseFetch = globalThis.fetch;
let dbFailures = 0;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const deadline = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const given = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const signal = given ? AbortSignal.any([given, deadline]) : deadline;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const isDb = !url.startsWith(HUB);
  return baseFetch(input, { ...init, signal }).then(
    (res) => {
      if (isDb) dbFailures = 0;
      return res;
    },
    (e) => {
      if (isDb && ++dbFailures >= 3) {
        dbFailures = 0;
        log("database: 3 failed calls in a row, opening a fresh database client");
        resetDb();
      }
      throw e;
    },
  );
}) as typeof fetch;

// Second line of defence: even if a call never settles, the awaiter is released after
// DB_TIMEOUT_MS, the failure is logged and the loop retries.
const DB_TIMEOUT_MS = Number(process.env.RELAY_DB_TIMEOUT_MS ?? 12_000);
function withDbTimeout<T>(what: string, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("database " + what + " timed out after " + DB_TIMEOUT_MS + " ms")), DB_TIMEOUT_MS);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

// Progress marks for the in-process watchdog (see loopWatchdog below).
const loopProgress: Record<string, number> = {};
const mark = (loop: string) => {
  loopProgress[loop] = Date.now();
};

async function sql(stmt: InStatement) {
  if (SIM_RTT_MS) await new Promise((r) => setTimeout(r, SIM_RTT_MS));
  const r = await withDbTimeout("query", db().execute(stmt));
  lastDbOkAt = Date.now();
  return r;
}

const log = (m: string) =>
  console.log(`${new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos" })} WAT ${m}`);

async function hub(method: string, params: unknown) {
  const res = await fetch(HUB, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json()) as { result?: unknown; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result ?? null;
}

async function runJob(id: string, method: string, paramsJson: string, createdAt: number) {
  const pickedUp = Date.now();
  try {
    if (!ALLOWED.has(method)) throw new Error(`method not allowed on the relay: ${method}`);
    const result = await hub(method, JSON.parse(paramsJson));
    await sql({
      sql: "UPDATE jobs SET status = 'done', result = ?, done_at = ? WHERE id = ?",
      args: [JSON.stringify(result), Date.now(), id],
    });
    log(`job ${method} ok · picked up after ${pickedUp - createdAt} ms · done after ${Date.now() - createdAt} ms`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sql({
      sql: "UPDATE jobs SET status = 'error', error = ?, done_at = ? WHERE id = ?",
      args: [msg, Date.now(), id],
    });
    log(`job ${method} error · ${msg}`);
  }
}

let lastJobAt = 0;
async function jobLoop() {
  for (;;) {
    try {
      // Poll and claim in one round trip: only one worker can flip a row to 'running'.
      const r = await sql(
        "UPDATE jobs SET status = 'running' WHERE id IN (SELECT id FROM jobs WHERE status = 'pending' ORDER BY created_at LIMIT 10) AND status = 'pending' RETURNING id, method, params, created_at",
      );
      if (r.rows.length) {
        lastJobAt = Date.now();
        await Promise.all(
          r.rows.map((row) => runJob(String(row.id), String(row.method), String(row.params), Number(row.created_at))),
        );
      }
    } catch (e) {
      log(`job poll failed: ${e instanceof Error ? e.message : e}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
    mark("jobs");
    const active = Date.now() - lastJobAt < 60_000;
    await new Promise((r) => setTimeout(r, active ? ACTIVE_POLL_MS : IDLE_POLL_MS));
  }
}

async function sweepLoop() {
  for (;;) {
    try {
      const { changed } = await tickEscrow();
      lastDbOkAt = Date.now();
      if (changed) log(`escrow sweep: ${changed} link(s) changed`);
    } catch (e) {
      log(`escrow sweep failed: ${e instanceof Error ? e.message : e}`);
    }
    mark("sweep");
    await new Promise((r) => setTimeout(r, SWEEP_MS));
  }
}

// Pays withdrawals the freelancers asked for (records in the store, checked again before paying).
async function withdrawLoop() {
  for (;;) {
    try {
      const moved = await processWithdrawals();
      if (moved) log(`withdrawals: ${moved} moved`);
    } catch (e) {
      log(`withdraw pass failed: ${e instanceof Error ? e.message : e}`);
    }
    mark("withdraw");
    await new Promise((r) => setTimeout(r, 2000));
  }
}

// Judge test payments: pays requested ones from the test node (limits checked again in processTestPays).
async function testPayLoop() {
  for (;;) {
    try {
      const moved = await processTestPays();
      if (moved) log(`test payments: ${moved} sent`);
    } catch (e) {
      log(`test pay pass failed: ${e instanceof Error ? e.message : e}`);
    }
    mark("testpay");
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function cleanupLoop() {
  for (;;) {
    await new Promise((r) => setTimeout(r, 10 * 60_000));
    try {
      await withDbTimeout("cleanup", db().execute({
        sql: "DELETE FROM jobs WHERE status IN ('done', 'error') AND done_at < ?",
        args: [Date.now() - 60 * 60_000],
      }));
      // A job stuck in 'running' (worker restarted mid-job) is retried.
      await withDbTimeout("cleanup", db().execute({
        sql: "UPDATE jobs SET status = 'pending' WHERE status = 'running' AND created_at < ?",
        args: [Date.now() - 5 * 60_000],
      }));
    } catch (e) {
      log(`cleanup failed: ${e instanceof Error ? e.message : e}`);
    }
  }
}

// Heartbeat for the box watchdog: every 30 s, if a database call succeeded in the last 60 s,
// touch RELAY_HEARTBEAT_FILE and log "heartbeat". If the loops are stuck, the file goes stale.
const HEARTBEAT_MS = Number(process.env.RELAY_HEARTBEAT_MS ?? 10_000);
const HEARTBEAT_FRESH_MS = 60_000;
const HEARTBEAT_FILE = process.env.RELAY_HEARTBEAT_FILE ?? "";
let lastDbOkAt = 0;
function heartbeat() {
  if (lastDbOkAt === 0 || Date.now() - lastDbOkAt > HEARTBEAT_FRESH_MS) {
    log(lastDbOkAt === 0 ? "heartbeat skipped: no successful database call yet" : `heartbeat skipped: no successful database call for ${Math.round((Date.now() - lastDbOkAt) / 1000)} s`);
    return;
  }
  if (HEARTBEAT_FILE) {
    try {
      writeFileSync(HEARTBEAT_FILE, `${new Date().toISOString()}\n`);
    } catch (e) {
      log(`heartbeat file failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  log("heartbeat");
}

// In-process watchdog: if a loop has not finished an iteration for LOOP_STALL_MS, exit so the
// supervisor starts a fresh worker. Also exits when the clock jumped (the box was paused or
// restored from a snapshot): open connections are usually dead after that.
const LOOP_STALL_MS = Number(process.env.RELAY_LOOP_STALL_MS ?? 45_000);
const LOOP_LIMITS: Record<string, number> = { jobs: LOOP_STALL_MS, sweep: LOOP_STALL_MS, withdraw: 60_000, testpay: 60_000 };
function loopWatchdog() {
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const gap = now - lastTick;
    lastTick = now;
    if (gap > 30_000) {
      log("clock jumped " + Math.round(gap / 1000) + " s (the box was paused); restarting the relay worker");
      process.exit(3);
    }
    for (const [loop, limit] of Object.entries(LOOP_LIMITS)) {
      const at = loopProgress[loop];
      if (at && now - at > limit) {
        log(loop + " loop made no progress for " + Math.round((now - at) / 1000) + " s; restarting the relay worker");
        process.exit(3);
      }
    }
  }, 5_000);
}

async function main() {
  mark("jobs");
  mark("sweep");
  mark("withdraw");
  mark("testpay");
  loopWatchdog();
  await withDbTimeout("schema setup", ensureSchema());
  const info = (await hub("node_info", [{}])) as { version?: string };
  log(`relay worker started · hub fiber ${info?.version ?? "?"} · database ${new URL(process.env.HANDED_DB_URL ?? "file:x").protocol}`);
  void jobLoop();
  void sweepLoop();
  void withdrawLoop();
  void testPayLoop();
  void cleanupLoop();
  heartbeat();
  setInterval(heartbeat, HEARTBEAT_MS);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
