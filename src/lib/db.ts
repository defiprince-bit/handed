// Hosted store and relay queue (libSQL / Turso). Server-only.
// HANDED_DB_URL: libsql://<db>.turso.io in production, or file:/path/relay.db for a
// local test of the relay. HANDED_DB_TOKEN: the database auth token (secret).
import { createClient, type Client } from "@libsql/client";

let client: Client | null = null;
let ready: Promise<void> | null = null;

export const dbConfigured = () => Boolean(process.env.HANDED_DB_URL);

export function db(): Client {
  if (!client) {
    const url = process.env.HANDED_DB_URL;
    if (!url) throw new Error("HANDED_DB_URL is not set");
    client = createClient({ url, authToken: process.env.HANDED_DB_TOKEN || undefined });
  }
  return client;
}

/** Drops the cached client so the next db() call opens a fresh connection (the relay worker
 *  uses this after repeated failures, e.g. a connection left dead by a network stall). */
export function resetDb(): void {
  try {
    client?.close();
  } catch {
    // already closed
  }
  client = null;
  ready = null;
}

/** Creates the two tables if missing. Safe to call often; runs once per process. */
export function ensureSchema(): Promise<void> {
  // A local file database is shared by the site and the worker (two processes):
  // WAL plus a busy timeout lets them take turns instead of failing with SQLITE_BUSY.
  const local = (process.env.HANDED_DB_URL ?? "").startsWith("file:");
  const pragmas = local
    ? db()
        .execute("PRAGMA busy_timeout = 5000")
        .then(() => db().execute("PRAGMA journal_mode = WAL"))
    : Promise.resolve();
  ready ??= pragmas
    .then(() => db().batch(
      [
        "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, ver INTEGER NOT NULL DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, method TEXT NOT NULL, params TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', result TEXT, error TEXT, created_at INTEGER NOT NULL, done_at INTEGER)",
        "CREATE INDEX IF NOT EXISTS jobs_pending ON jobs (status, created_at)",
      ],
      "write",
    ))
    .then(() => undefined)
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}
