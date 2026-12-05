#!/usr/bin/env node
// Authenticated gateway on the node box for a Handed deployment on a serverless host.
// - POST /rpc       forwards an allow-listed set of Fiber JSON-RPC methods to the hub.
// - GET  /store/    returns the deployment's store (JSON document).
// - POST /store/tx/begin | /store/tx/commit | /store/tx/abort   serialised writes (one lock).
// Every request needs "Authorization: Bearer <token>". Binds to 127.0.0.1 only; expose it
// through a tunnel (e.g. cloudflared). The raw Fiber RPC is never reachable from outside.
//
// Env: PROXY_TOKEN_FILE (required, file holding the token), PROXY_PORT (8300),
//      HUB_RPC (http://127.0.0.1:8227), STORE_FILE (./deploy-store.json)
import http from "node:http";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN = readFileSync(process.env.PROXY_TOKEN_FILE ?? "", "utf8").trim();
if (TOKEN.length < 32) throw new Error("PROXY_TOKEN_FILE must hold a token of 32+ characters");
const PORT = Number(process.env.PROXY_PORT ?? 8300);
const HUB = process.env.HUB_RPC ?? "http://127.0.0.1:8227";
const STORE_FILE = process.env.STORE_FILE ?? "./deploy-store.json";
const ALLOWED = new Set(["new_invoice", "get_invoice", "settle_invoice", "cancel_invoice", "node_info", "parse_invoice"]);
const LOCK_TTL_MS = 30_000;
const LOCK_WAIT_MS = 20_000;

const log = (m) => console.log(`${new Date().toISOString()} ${m}`);

function authorised(req) {
  const h = req.headers.authorization ?? "";
  const given = Buffer.from(h.startsWith("Bearer ") ? h.slice(7) : "");
  const want = Buffer.from(TOKEN);
  return given.length === want.length && timingSafeEqual(given, want);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 2_000_000) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new Error("invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const send = (res, code, body) => {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};

const readStore = () => (existsSync(STORE_FILE) ? JSON.parse(readFileSync(STORE_FILE, "utf8")) : null);
function writeStore(s) {
  const tmp = `${STORE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  renameSync(tmp, STORE_FILE);
}

// One writer at a time; a lock not committed within LOCK_TTL_MS is dropped.
let lock = null; // { id, at }
const waiters = [];
function grant() {
  if (lock && Date.now() - lock.at > LOCK_TTL_MS) {
    log(`lock ${lock.id.slice(0, 6)} expired`);
    lock = null;
  }
  while (!lock && waiters.length) {
    const w = waiters.shift();
    if (w.done) continue;
    lock = { id: randomBytes(16).toString("hex"), at: Date.now() };
    w.done = true;
    w.resolve(lock.id);
  }
}
setInterval(grant, 1000).unref();
function acquire() {
  return new Promise((resolve, reject) => {
    const w = { resolve, done: false };
    waiters.push(w);
    setTimeout(() => {
      if (!w.done) {
        w.done = true;
        reject(new Error("store busy, try again"));
      }
    }, LOCK_WAIT_MS);
    grant();
  });
}
function release(id) {
  if (lock && lock.id === id) lock = null;
  grant();
}

http
  .createServer(async (req, res) => {
    try {
      if (!authorised(req)) return send(res, 401, { error: "unauthorised" });
      const url = new URL(req.url ?? "/", "http://x");
      if (req.method === "POST" && url.pathname === "/rpc") {
        const body = await readBody(req);
        if (!ALLOWED.has(body.method)) return send(res, 403, { error: `method not allowed: ${body.method}` });
        const r = await fetch(HUB, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: body.id ?? 1, method: body.method, params: body.params ?? [] }),
          signal: AbortSignal.timeout(30_000),
        });
        return send(res, 200, await r.json());
      }
      if (req.method === "GET" && (url.pathname === "/store" || url.pathname === "/store/")) {
        return send(res, 200, { store: readStore() });
      }
      if (req.method === "POST" && url.pathname === "/store/tx/begin") {
        const id = await acquire();
        return send(res, 200, { lock: id, store: readStore() });
      }
      if (req.method === "POST" && url.pathname === "/store/tx/commit") {
        const body = await readBody(req);
        if (!lock || body.lock !== lock.id) return send(res, 409, { error: "lock lost, retry" });
        if (!body.store || !Array.isArray(body.store.links)) return send(res, 400, { error: "bad store" });
        writeStore(body.store);
        release(body.lock);
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/store/tx/abort") {
        const body = await readBody(req);
        release(body.lock);
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: "not found" });
    } catch (e) {
      return send(res, 500, { error: e instanceof Error ? e.message : "error" });
    }
  })
  .listen(PORT, "127.0.0.1", () => log(`handed rpc-proxy on 127.0.0.1:${PORT} -> ${HUB}`));
