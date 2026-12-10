#!/usr/bin/env node
// End-to-end escrow paths against a running Handed server + local Fiber nodes.
// HANDED_URL: the site to test. E2E_PAYER_RPC: pay each invoice from that Fiber node
// directly (for a hosted site, which has no test-pay route to the box's payer node).
// VERCEL_BYPASS: protection-bypass secret for a protected Vercel preview (never printed).
const BASE = process.env.HANDED_URL ?? "http://127.0.0.1:3000";
const PAYER = process.env.E2E_PAYER_RPC;

async function req(path, { method = "GET", body, jar } = {}) {
  const headers = { Accept: "application/json" };
  if (process.env.HANDED_REVIEW_KEY) headers["x-review-key"] = process.env.HANDED_REVIEW_KEY;
  if (process.env.VERCEL_BYPASS) headers["x-vercel-protection-bypass"] = process.env.VERCEL_BYPASS;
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

async function pay(id, jar) {
  if (!PAYER) return req(`/api/links/${id}/pay-test`, { method: "POST", jar });
  // Same as the pay page: note this browser as the payer, then pay the invoice.
  await req(`/api/links/${id}/client`, { method: "POST", jar });
  const { link } = await req(`/api/links/${id}`, { jar });
  const res = await fetch(PAYER, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "send_payment", params: [{ invoice: link.invoiceAddress }] }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`send_payment: ${body.error.message}`);
  return body.result;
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

// Onboarding: a new visitor has no demo persona, can't create links yet, and gets in by finishing setup
// (test mode allows it without a wallet; a real server needs the KeyWay wallet address).
{
  const me = await req("/api/session", { jar: freelancer });
  if (me.freelancer.onboarded || me.freelancer.name) throw new Error("new visitor should have no name or account yet");
  const blocked = await req("/api/links", { method: "POST", jar: freelancer, body: { amount: 1, note: "x" } }).then(() => "ALLOWED", (e) => e.message);
  if (blocked === "ALLOWED") throw new Error("links must need onboarding");
  await req("/api/onboard", { method: "POST", jar: freelancer, body: { name: "E2E Tester" } });
  log({ path: "onboarding", before: "no name, links blocked", after: "named" });
}

// 0. how long until a new pay link has its invoice (create request round trip), 5 samples
const createMs = [];
for (let i = 0; i < 5; i++) {
  const t = Date.now();
  const r = await req("/api/links", { method: "POST", jar: freelancer, body: { amount: 1, note: "e2e latency" } });
  if (!r.links[0].invoiceAddress) throw new Error("no invoice");
  createMs.push(Date.now() - t);
}
log({ path: "create-link-latency", ms: createMs });

// 1. create + pay + approve
const created1 = await req("/api/links", {
  method: "POST",
  jar: freelancer,
  body: { amount: 1, note: "e2e approve" },
});
const a = created1.links[0];
const t1 = Date.now();
await pay(a.id, client);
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
await pay(b.id, client);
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
await pay(c.id, client);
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
for (const m of job.links) await pay(m.id, client);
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
await pay(g.id, client);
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

// 7. withdraw released money to a wallet (needs the payer node, which plays the freelancer's wallet)
if (PAYER) {
  const rpc = async (method, params) => {
    const r = await (await fetch(PAYER, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [params] }) })).json();
    if (r.error) throw new Error(`${method}: ${r.error.message}`);
    return r.result;
  };
  const mkInvoice = (ckb) => rpc("new_invoice", { amount: "0x" + (BigInt(ckb) * 100000000n).toString(16), currency: "Fibt", description: "e2e withdraw", expiry: "0x258" }).then((r) => r.invoice_address);
  const before = (await req("/api/withdrawals", { jar: freelancer })).balance;
  const refusal = async (inv) => req("/api/withdrawals", { method: "POST", jar: freelancer, body: { invoice: inv } }).then(() => "ALLOWED", (e) => e.message.split(": ").slice(1).join(": "));
  const tooMuch = await refusal(await mkInvoice(BigInt(before.available) / 100000000n + 50n));
  const garbage = await refusal("not-an-invoice");
  const inv = await mkInvoice(1);
  const t7 = Date.now();
  const first = await req("/api/withdrawals", { method: "POST", jar: freelancer, body: { invoice: inv } });
  const again = await refusal(inv);
  let w = first.withdrawal;
  while (Date.now() - t7 < 90000 && !["sent", "failed"].includes(w.status)) {
    await sleep(800);
    w = (await req("/api/withdrawals", { jar: freelancer })).withdrawals.find((x) => x.id === w.id);
  }
  const after = (await req("/api/withdrawals", { jar: freelancer })).balance;
  log({ path: "withdraw", status: w.status, ms: Date.now() - t7, fee: w.fee, error: w.error, balance_before: before.available, balance_after: after.available, over_balance: tooMuch, bad_invoice: garbage, same_invoice_twice: again });
  if (w.status !== "sent") throw new Error("withdrawal not sent: " + (w.error ?? w.status));
  if (BigInt(before.available) - BigInt(after.available) !== 100000000n) throw new Error("balance did not drop by the withdrawal");
  if (tooMuch === "ALLOWED" || again === "ALLOWED" || garbage === "ALLOWED") throw new Error("withdraw guard failed");
  if (!/already used/.test(again)) throw new Error("duplicate invoice should say already used");
}

console.error("e2e ok", out.length, "paths");
process.exit(0);
