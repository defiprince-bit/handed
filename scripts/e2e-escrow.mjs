#!/usr/bin/env node
// End-to-end escrow paths against a running Handed server + local Fiber nodes.
const BASE = process.env.HANDED_URL ?? "http://127.0.0.1:3000";

async function req(path, { method = "GET", body, jar } = {}) {
  const headers = { Accept: "application/json" };
  if (process.env.HANDED_REVIEW_KEY) headers["x-review-key"] = process.env.HANDED_REVIEW_KEY;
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
  pay_to_refunded_ms: Date.now() - t2,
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

// 4. milestones: one job split in three, each its own hold invoice.
//    #1 approved, #2 disputed then refunded, #3 auto-released after a short test window.
const job = await req("/api/links", {
  method: "POST",
  jar: freelancer,
  body: { amount: 3, note: "e2e milestones", milestones: 3, releaseWindowSeconds: 25 },
});
const [m1, m2, m3] = job.links;
if (job.links.length !== 3) throw new Error("expected 3 milestone links");
if (new Set(job.links.map((l) => l.paymentHash)).size !== 3) throw new Error("milestones share a payment hash");
if (!job.links.every((l) => l.jobId && l.jobId === m1.jobId)) throw new Error("milestones not grouped in one job");
const tm = Date.now();
for (const m of job.links) await req(`/api/links/${m.id}/pay-test`, { method: "POST", jar: client });
for (const m of job.links) await waitStatus(m.id, ["held"], freelancer);
const allHeldMs = Date.now() - tm;
await req(`/api/links/${m1.id}/approve`, { method: "POST", jar: client });
await req(`/api/links/${m2.id}/dispute`, { method: "POST", jar: client, body: { reason: "Milestone two is missing the agreed pages." } });
await req(`/api/links/${m2.id}/review`, { method: "POST", body: { action: "refund" } });
const f1 = await waitStatus(m1.id, ["released"], freelancer);
const f2 = await waitStatus(m2.id, ["refunded"], freelancer);
const f3 = await waitStatus(m3.id, ["released"], freelancer, 60000);
const view = await req(`/api/links/${m1.id}`, { jar: freelancer });
log({
  path: "milestones",
  pay_three_to_all_held_ms: allHeldMs,
  m1: `${f1.status}/${f1.releaseKind}`,
  m2: f2.status,
  m3: `${f3.status}/${f3.releaseKind}`,
  listed: view.milestones.map((m) => `${m.milestoneIndex}:${m.status}`).join(" "),
});

// 5. guards: the freelancer can't approve their own payment; another browser can't approve the client's.
const g = (await req("/api/links", { method: "POST", jar: freelancer, body: { amount: 1, note: "e2e guards" } })).links[0];
await req(`/api/links/${g.id}/pay-test`, { method: "POST", jar: client });
await waitStatus(g.id, ["held"], freelancer);
const refused = async (jar) => {
  try {
    await req(`/api/links/${g.id}/approve`, { method: "POST", jar });
    return "ALLOWED";
  } catch (e) {
    return e.message.split(": ").slice(1).join(": ");
  }
};
const byFreelancer = await refused(freelancer);
const byStranger = await refused(new Map());
await req(`/api/links/${g.id}/approve`, { method: "POST", jar: client });
await waitStatus(g.id, ["released"], freelancer);
log({ path: "guards", freelancer_approve: byFreelancer, other_browser_approve: byStranger });
if (byFreelancer === "ALLOWED" || byStranger === "ALLOWED") throw new Error("approve guard failed");

// 6. client track record as the freelancer sees it
const home = await req("/api/links", { jar: freelancer });
log({ path: "track-record", clients: home.clients });

console.error("e2e ok", out.length, "paths");
process.exit(0);
