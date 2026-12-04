#!/usr/bin/env node
// End-to-end escrow paths against a running Handed server + local Fiber nodes.
const BASE = process.env.HANDED_URL ?? "http://127.0.0.1:3000";

async function req(path, { method = "GET", body, jar } = {}) {
  const headers = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (jar) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) {
    const [kv] = c.split(";");
    const eq = kv.indexOf("=");
    if (eq > 0 && jar) jar.set(kv.slice(0, eq), kv.slice(eq + 1));
  }
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${data.error ?? res.status}`);
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitStatus(id, want, jar, timeoutMs = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const { link } = await req(`/api/links/${id}`, { jar });
    if (want.includes(link.status)) return link;
    await sleep(400);
  }
  throw new Error(`timeout waiting for ${id} in ${want.join(",")}`);
}

const out = [];
const log = (o) => {
  console.log(JSON.stringify(o));
  out.push(o);
};

const freelancer = new Map();
const client = new Map();

const health = await req("/api/health");
if (!health.ok || !health.testPay) throw new Error("server/fiber/test pay not ready: " + JSON.stringify(health));

// 1. create + pay + approve
const created1 = await req("/api/links", {
  method: "POST",
  jar: freelancer,
  body: { amount: 1, note: "e2e approve" },
});
const a = created1.links[0];
const t1 = Date.now();
await req(`/api/links/${a.id}/pay-test`, { method: "POST", jar: client });
await waitStatus(a.id, ["held"], freelancer);
const tHeld1 = Date.now() - t1;
await req(`/api/links/${a.id}/approve`, { method: "POST", jar: client });
const rel1 = await waitStatus(a.id, ["released"], freelancer);
log({
  path: "approve",
  pay_to_held_ms: tHeld1,
  status: rel1.status,
  releaseKind: rel1.releaseKind,
  ourFee: rel1.ourFee,
  networkFee: rel1.networkFee,
  measuredMs: rel1.measuredMs,
});

// 2. create + pay + dispute + refund
const created2 = await req("/api/links", {
  method: "POST",
  jar: freelancer,
  body: { amount: 1, note: "e2e refund" },
});
const b = created2.links[0];
const t2 = Date.now();
await req(`/api/links/${b.id}/pay-test`, { method: "POST", jar: client });
await waitStatus(b.id, ["held"], freelancer);
await req(`/api/links/${b.id}/dispute`, {
  method: "POST",
  jar: client,
  body: { reason: "The work was not delivered as agreed." },
});
const disp = await waitStatus(b.id, ["disputed"], freelancer);
await req(`/api/links/${b.id}/review`, { method: "POST", body: { action: "refund" } });
const ref = await waitStatus(b.id, ["refunded"], freelancer);
log({
  path: "dispute-refund",
  pay_to_held_ms: Date.now() - t2,
  disputed: disp.status,
  reason: disp.disputeReason,
  final: ref.status,
  networkFee: ref.networkFee,
});

// 3. auto-release after a short test window
const created3 = await req("/api/links", {
  method: "POST",
  jar: freelancer,
  body: { amount: 1, note: "e2e auto-release", releaseWindowSeconds: 8 },
});
const c = created3.links[0];
const t3 = Date.now();
await req(`/api/links/${c.id}/pay-test`, { method: "POST", jar: client });
await waitStatus(c.id, ["held"], freelancer);
const auto = await waitStatus(c.id, ["released"], freelancer, 30000);
log({
  path: "auto-release",
  releaseKind: auto.releaseKind,
  waited_ms: Date.now() - t3,
  heldUntil_after_pay_s: auto.heldUntil && auto.paidAt ? (auto.heldUntil - auto.paidAt) / 1000 : null,
  status: auto.status,
});

console.error("e2e ok", out.length, "paths");
process.exit(0);
