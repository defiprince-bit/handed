"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell, AssetLabel } from "@/components/ui";
import type { PublicLink } from "@/lib/store";
import { formatAmount, formatDuration } from "@/lib/money";
import { ASSET_KIND } from "@/lib/display";

type Home = {
  freelancer: { id: string; name: string };
  links: PublicLink[];
};

function sum(links: PublicLink[], status: PublicLink["status"]) {
  return links.filter((l) => l.status === status).reduce((n, l) => n + BigInt(l.amount) - BigInt(l.ourFee ?? "0"), 0n);
}

export default function HomePage() {
  const [data, setData] = useState<Home | null>(null);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const res = await fetch("/api/links", { cache: "no-store" });
      setData(await res.json());
      t = setTimeout(tick, 4000);
    };
    tick();
    return () => clearTimeout(t);
  }, []);

  const links = data?.links ?? [];
  const released = sum(links, "released");
  const held = links
    .filter((l) => l.status === "held")
    .reduce((n, l) => n + BigInt(l.amount), 0n);

  return (
    <Shell
      right={
        <Link href="/new" className="btn">
          Request a payment
        </Link>
      }
    >
      <p className="quiet mb-2">{ASSET_KIND === "ckb" ? "Your balance, held in testnet CKB" : "Your dollars, held in RUSD"}</p>
      <div className="amount">{formatAmount(released)}</div>
      <AssetLabel />
      {held > 0n && (
        <p className="quiet mt-3">{formatAmount(held)} currently held for you.</p>
      )}
      {links.length === 0 && (
        <p className="quiet mt-6">Request your first payment.</p>
      )}

      <div className="mt-8 flex gap-3">
        <Link href="/cash-out" className="btn btn-ghost">
          Cash out
        </Link>
      </div>

      {links.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-[var(--muted)]">
            History
          </h2>
          <ul className="card divide-y divide-[var(--hairline)] !p-0">
            {links.map((l) => (
              <li key={l.id}>
                <Link href={`/p/${l.id}`} className="flex items-baseline justify-between gap-4 p-4">
                  <div>
                    <div className="font-medium">{formatAmount(l.amount)}</div>
                    <AssetLabel />
                    <p className="quiet mt-1">
                      {l.status}
                      {l.note ? ` · ${l.note}` : ""}
                      {l.milestoneTotal ? ` · ${l.milestoneIndex}/${l.milestoneTotal}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    {l.status === "released" && <div>Fee {formatAmount(l.ourFee ?? "0")}</div>}
                    {l.measuredMs != null && l.measuredMs > 0 && (
                      <div className="quiet">{formatDuration(l.measuredMs)}</div>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
