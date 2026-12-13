"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoLoader } from "@/components/logo-loader";
import { pairFor } from "@/components/ui";
import { AppShell, Avatar, AssetLabel, BigAmount, ClientRecord, StatusPill, type ClientRecordStats } from "@/components/ui";
import { timeLeft, useNow } from "@/components/trust";
import type { PublicLink } from "@/lib/store";
import { formatAmount, formatDuration, formatWat } from "@/lib/money";
import { ASSET_KIND } from "@/lib/display";

type Home = {
  freelancer: { id: string; name: string; onboarded: boolean };
  balance: { released: string; reserved: string; available: string; test?: string };
  links: PublicLink[];
  clients: (ClientRecordStats & { label: string })[];
  settings: { feeRate: number; freeCount: number; releaseWindowHours: number };
};

const FILTERS = ["all", "open", "held", "disputed", "released", "refunded"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_WORDS: Record<Filter, string> = {
  all: "All",
  open: "Waiting",
  held: "Held",
  disputed: "In review",
  released: "Received",
  refunded: "Refunded",
};

export default function Dashboard() {
  const [data, setData] = useState<Home | null>(null);
  const [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const now = useNow();
  const router = useRouter();

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch("/api/links", { cache: "no-store" });
        const body = (await res.json()) as Home;
        if (body.freelancer && !body.freelancer.onboarded) {
          router.replace("/welcome");
          return;
        }
        setData(body);
        setOffline(false);
      } catch {
        setOffline(true);
      } finally {
        t = setTimeout(tick, 4000);
      }
    };
    tick();
    return () => clearTimeout(t);
  }, [router]);

  const links = data?.links ?? [];
  // What can be withdrawn now: released money minus anything already withdrawn or on its way out.
  const available = BigInt(data?.balance.available ?? "0");
  const reserved = BigInt(data?.balance.reserved ?? "0");
  const held = links.filter((l) => l.status === "held" || l.status === "disputed").reduce((n, l) => n + BigInt(l.amount), 0n);
  const fees = links.filter((l) => l.status === "released").reduce((n, l) => n + BigInt(l.ourFee ?? "0"), 0n);
  const shown = filter === "all" ? links : links.filter((l) => l.status === filter);
  const count = (f: Filter) => (f === "all" ? links.length : links.filter((l) => l.status === f).length);

  // Wait for the sign-in check before drawing anything, so a new visitor never sees the dashboard flash before /welcome.
  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center" aria-busy="true">
        <LogoLoader label={offline ? "Reconnecting to Handed…" : "Loading Handed…"} />
      </div>
    );
  }

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <p className="kick">{data ? "Your dashboard" : " "}</p>
          <h1>{data ? `Hi, ${data.freelancer.name}` : "Your payments"}</h1>
        </div>
        <span className="chip">{ASSET_KIND === "ckb" ? "Testnet CKB" : "Testnet RUSD"}</span>
      </div>

      <section className="hero-card">
        <div className="top">
          Your balance <span className="chip">Testnet</span>
        </div>
        <BigAmount value={available} />
        <AssetLabel className="!text-white/80" />
        {BigInt(data?.balance.test ?? "0") > 0n && (
          <p className="mt-2 text-sm text-white/85">
            You received {formatAmount(BigInt(data?.balance.test ?? "0"))} from test payments. That money is real on
            testnet and shows as Received below, but test payments can’t be withdrawn, so it isn’t counted in this
            balance.
          </p>
        )}
        <div className="meta">
          <div>
            <b>{formatAmount(held)}</b>
            <span>Held · releases when approved or after {data?.settings.releaseWindowHours ?? 48}h</span>
          </div>
          {reserved > 0n && (
            <div>
              <b>{formatAmount(reserved)}</b>
              <span>Withdrawn or on its way to your wallet</span>
            </div>
          )}
          <div>
            <b>{formatAmount(fees)}</b>
            <span>Fees paid · first {data?.settings.freeCount ?? 3} free</span>
          </div>
          {BigInt(data?.balance.test ?? "0") > 0n && (
            <div>
              <b>{formatAmount(BigInt(data?.balance.test ?? "0"))}</b>
              <span>From test payments · can’t be withdrawn</span>
            </div>
          )}
        </div>
        <div className="actions">
          <Link href="/new" className="btn btn-on">
            Request a payment
          </Link>
          <Link href="/withdraw" className="btn btn-soft">
            Withdraw to wallet
          </Link>
        </div>
      </section>
      {offline && <p className="quiet mt-3" role="status">Reconnecting to Handed…</p>}

      {links.length === 0 && data && <p className="quiet mt-8">Request your first payment.</p>}

      {links.length > 0 && (
        <section className="card mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="disp text-[27px] font-bold">Recent payments</h2>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`pill ${filter === f ? "pill-held" : ""}`}
                  onClick={() => setFilter(f)}
                >
                  {FILTER_WORDS[f]} {count(f)}
                </button>
              ))}
            </div>
          </div>
          <div className="pay-list">
            {shown.map((l) => (
              <Link key={l.id} href={`/p/${l.id}`} className="pay-row">
                <Avatar name="Client" seed={l.clientId ? `client:${l.clientId}` : `link:${l.id}`} role="client" size={40} ring={pairFor(l.status).ring} />
                <span>
                  <span className="who block">
                    {l.note ?? "Pay link"}
                    {l.milestoneTotal ? ` · ${l.milestoneIndex}/${l.milestoneTotal}` : ""}
                  </span>
                  <span className="for block">
                    {l.status === "held" && l.heldUntil
                      ? `Auto-releases to you in ${timeLeft(l.heldUntil - now)}`
                      : `Created ${formatWat(l.createdAt)}`}
                    {l.status === "released" ? ` · fee ${formatAmount(l.ourFee ?? "0")}` : ""}
                    {l.measuredMs != null && l.measuredMs > 0 && l.paidAt ? ` · ${formatDuration(l.measuredMs)}` : ""}
                  </span>
                </span>
                <span className="st">
                  <StatusPill status={l.status} />
                </span>
                <span className="amt">{formatAmount(l.amount)}</span>
              </Link>
            ))}
          </div>
          <AssetLabel className="mt-2" />
        </section>
      )}

      {data && data.clients.length > 0 && (
        <section className="mt-8 grid gap-3">
          <h2 className="eyebrow">Your clients</h2>
          {data.clients.map((c) => (
            <ClientRecord key={c.label} stats={c} label={c.label} />
          ))}
        </section>
      )}
    </AppShell>
  );
}
