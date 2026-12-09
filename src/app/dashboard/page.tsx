"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pairFor } from "@/components/ui";
import { AppShell, Avatar, AssetLabel, BigAmount, ClientRecord, StatusPill, type ClientRecordStats } from "@/components/ui";
import { timeLeft, useNow } from "@/components/trust";
import type { PublicLink } from "@/lib/store";
import { formatAmount, formatDuration, formatWat } from "@/lib/money";
import { ASSET_KIND } from "@/lib/display";

type Home = {
  freelancer: { id: string; name: string };
  links: PublicLink[];
  clients: (ClientRecordStats & { label: string })[];
  settings: { feeRate: number; freeCount: number; releaseWindowHours: number };
};

function kept(l: PublicLink) {
  return BigInt(l.amount) - BigInt(l.ourFee ?? "0");
}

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

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch("/api/links", { cache: "no-store" });
        setData(await res.json());
        setOffline(false);
      } catch {
        setOffline(true);
      } finally {
        t = setTimeout(tick, 4000);
      }
    };
    tick();
    return () => clearTimeout(t);
  }, []);

  const links = data?.links ?? [];
  const released = links.filter((l) => l.status === "released").reduce((n, l) => n + kept(l), 0n);
  const held = links.filter((l) => l.status === "held" || l.status === "disputed").reduce((n, l) => n + BigInt(l.amount), 0n);
  const fees = links.filter((l) => l.status === "released").reduce((n, l) => n + BigInt(l.ourFee ?? "0"), 0n);
  const shown = filter === "all" ? links : links.filter((l) => l.status === filter);
  const count = (f: Filter) => (f === "all" ? links.length : links.filter((l) => l.status === f).length);

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <p className="kick">{data ? "Welcome back" : " "}</p>
          <h1>{data ? `Hi, ${data.freelancer.name}` : "Your payments"}</h1>
        </div>
        <span className="chip">{ASSET_KIND === "ckb" ? "Testnet CKB" : "Testnet RUSD"}</span>
      </div>

      <section className="hero-card">
        <div className="top">
          Your balance <span className="chip">Testnet</span>
        </div>
        <BigAmount value={released} />
        <AssetLabel className="!text-white/80" />
        <div className="meta">
          <div>
            <b>{formatAmount(held)}</b>
            <span>Held · releases when approved or after {data?.settings.releaseWindowHours ?? 48}h</span>
          </div>
          <div>
            <b>{formatAmount(fees)}</b>
            <span>Fees paid · first {data?.settings.freeCount ?? 3} free</span>
          </div>
        </div>
        <div className="actions">
          <Link href="/new" className="btn btn-on">
            Request a payment
          </Link>
          <Link href="/cash-out" className="btn btn-soft">
            Cash out (coming later)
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
