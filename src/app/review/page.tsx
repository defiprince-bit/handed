"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shell, Amount, ClientRecord, type ClientRecordStats } from "@/components/ui";
import { formatWat } from "@/lib/money";
import type { PublicLink } from "@/lib/store";

// Reviewer key: open /review?key=... once; it is kept for this browser tab only.
function keyHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const fromUrl = new URLSearchParams(window.location.search).get("key");
  if (fromUrl) {
    sessionStorage.setItem("handed_review_key", fromUrl);
    window.history.replaceState(null, "", "/review");
  }
  const k = sessionStorage.getItem("handed_review_key");
  return k ? { "x-review-key": k } : {};
}

export default function ReviewPage() {
  const [links, setLinks] = useState<(PublicLink & { client: ClientRecordStats | null })[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/review", { cache: "no-store", headers: keyHeader() });
    const body = await res.json();
    if (!res.ok) {
      setMsg(body.error ?? "Couldn’t load the review queue.");
      return;
    }
    // v1 queue: every open dispute on this server.
    setLinks(body.links ?? []);
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  async function act(id: string, action: "release" | "refund") {
    setMsg(null);
    try {
      const res = await fetch(`/api/links/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...keyHeader() },
        body: JSON.stringify({ action }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn’t finish the review.");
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
            <p className="quiet">
              {l.freelancerName}
              {l.note ? ` · ${l.note}` : ""}
              {l.milestoneTotal ? ` · milestone ${l.milestoneIndex} of ${l.milestoneTotal}` : ""}
            </p>
            <Amount value={l.amount} />
            <p className="eyebrow mt-2">Client’s reason</p>
            <p>“{l.disputeReason}”</p>
            {l.disputedAt && <p className="quiet">Reported {formatWat(l.disputedAt)}</p>}
            {l.reviewBy && <p className="quiet">Decide by {formatWat(l.reviewBy)}</p>}
            <ClientRecord stats={l.client} />
            <Link className="underline" href={`/r/${l.id}`}>
              Receipt and payment details
            </Link>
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
