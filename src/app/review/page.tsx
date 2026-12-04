"use client";

import { useEffect, useState } from "react";
import { Shell, Amount } from "@/components/ui";
import { postJson } from "@/components/use-link";
import { formatWat } from "@/lib/money";
import type { PublicLink } from "@/lib/store";

export default function ReviewPage() {
  const [links, setLinks] = useState<PublicLink[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/review", { cache: "no-store" });
    const body = await res.json();
    // v1 queue: every open dispute on this server.
    setLinks((body.links ?? []).filter((l: PublicLink) => l.status === "disputed"));
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  async function act(id: string, action: "release" | "refund") {
    setMsg(null);
    try {
      await postJson(`/api/links/${id}/review`, { action });
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn’t finish the review.");
    }
  }

  return (
    <Shell>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">Dispute review</h1>
      <p className="quiet mb-6">
        Internal review (v1). Outcome is a release to the freelancer or a refund to the client.
      </p>
      {links.length === 0 && <p className="quiet">No open disputes.</p>}
      <div className="grid gap-4">
        {links.map((l) => (
          <div key={l.id} className="card grid gap-3">
            <Amount value={l.amount} />
            <p>{l.disputeReason}</p>
            {l.reviewBy && <p className="quiet">Review by {formatWat(l.reviewBy)}</p>}
            <div className="flex gap-3">
              <button className="btn" type="button" onClick={() => act(l.id, "release")}>
                Release to freelancer
              </button>
              <button className="btn btn-danger" type="button" onClick={() => act(l.id, "refund")}>
                Refund client
              </button>
            </div>
          </div>
        ))}
      </div>
      {msg && <p className="mt-4 text-[var(--error)]">{msg}</p>}
    </Shell>
  );
}
