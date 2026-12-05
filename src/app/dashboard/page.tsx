"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell, AssetLabel, ClientRecord, StatusPill, type ClientRecordStats } from "@/components/ui";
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
    <Shell
      right={
        <Link href="/new" className="btn">
          Request a payment
        </Link>
      }
    >
      <p className="quiet mb-1">{data ? `Hi ${data.freelancer.name}.` : " "}</p>
      <p className="quiet mb-2">{ASSET_KIND === "ckb" ? "Your balance, held in testnet CKB" : "Your dollars, held in RUSD"}</p>
      <div className="amount">{formatAmount(released)}</div>
      <AssetLabel />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="card !p-4">
          <div className="eyebrow">Held for you</div>
          <div className="stat">{formatAmount(held)}</div>
          <p className="quiet text-xs">Released when approved, or after {data?.settings.releaseWindowHours ?? 48} h</p>
        </div>
        <div className="card !p-4">
          <div className="eyebrow">Our fees paid</div>
          <div className="stat">{formatAmount(fees)}</div>
          <p className="quiet text-xs">First {data?.settings.freeCount ?? 3} payments free</p>
        </div>
      </div>
      {offline && <p className="quiet mt-3" role="status">Reconnecting to Handed…</p>}

      <div className="mt-6 flex gap-3">
        <Link href="/cash-out" className="btn btn-ghost">
          Cash out
        </Link>
      </div>

      {links.length === 0 && data && <p className="quiet mt-8">Request your first payment.</p>}

      {links.length > 0 && (
        <section className="mt-10">
          <h2 className="eyebrow mb-3">Your pay links</h2>
          <div className="mb-3 flex flex-wrap gap-2">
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
          <ul className="card divide-y divide-[var(--hairline)] !p-0">
            {shown.map((l) => (
              <li key={l.id}>
                <Link href={`/p/${l.id}`} className="flex items-start justify-between gap-4 p-4">
                  <div>
                    <div className="font-medium">{formatAmount(l.amount)}</div>
                    <p className="quiet mt-1 text-sm">
                      {l.note ?? "Pay link"}
                      {l.milestoneTotal ? ` · milestone ${l.milestoneIndex} of ${l.milestoneTotal}` : ""}
                    </p>
                    <p className="quiet text-xs">
                      {l.status === "held" && l.heldUntil ? `Releases ${formatWat(l.heldUntil)}` : `Created ${formatWat(l.createdAt)}`}
                    </p>
                  </div>
                  <div className="grid justify-items-end gap-1 text-right text-sm">
                    <StatusPill status={l.status} />
                    {l.status === "released" && <div className="quiet">Fee {formatAmount(l.ourFee ?? "0")}</div>}
                    {l.measuredMs != null && l.measuredMs > 0 && l.paidAt && (
                      <div className="quiet">{formatDuration(l.measuredMs)}</div>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <AssetLabel className="mt-2" />
        </section>
      )}

      {data && data.clients.length > 0 && (
        <section className="mt-10 grid gap-3">
          <h2 className="eyebrow">Your clients</h2>
          {data.clients.map((c) => (
            <ClientRecord key={c.label} stats={c} label={c.label} />
          ))}
        </section>
      )}
    </Shell>
  );
}
