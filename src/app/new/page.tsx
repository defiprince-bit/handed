"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell, AssetLabel } from "@/components/ui";
import { postJson } from "@/components/use-link";
import { formatAmount, unitsToBase } from "@/lib/money";
import { ASSET_KIND } from "@/lib/display";
import type { PublicLink } from "@/lib/store";
import { plainError } from "@/lib/plain-error";

export default function NewLinkPage() {
  const router = useRouter();
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const [milestones, setMilestones] = useState("1");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feeRate, setFeeRate] = useState("0.5%");
  const [freeCount, setFreeCount] = useState("3");
  const [windowHours, setWindowHours] = useState("48");

  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((d) => {
        if (d.freelancer && !d.freelancer.onboarded) router.replace("/welcome");
        setName(d.freelancer?.name ?? "");
      });
    fetch("/api/links")
      .then((r) => r.json())
      .then((d) => {
        if (d.settings?.feeRate) setFeeRate(`${(d.settings.feeRate * 100).toFixed(1)}%`);
        if (d.settings?.freeCount) setFreeCount(String(d.settings.freeCount));
        if (d.settings?.releaseWindowHours) setWindowHours(String(d.settings.releaseWindowHours));
      });
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (name) await postJson("/api/session", { name });
      const data = await postJson<{ links: PublicLink[] }>("/api/links", {
        amount: Number(amount),
        note,
        milestones: Number(milestones),
      });
      router.push(`/p/${data.links[0].id}`);
    } catch (err) {
      setError(plainError(err, "Couldn’t create the link."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Create a link</h1>
      <form onSubmit={onSubmit} className="card grid gap-5">
        <label className="field">
          Your name on the link
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          {ASSET_KIND === "ckb" ? "Amount (testnet CKB)" : "Amount (USD)"}
          <input
            type="number"
            min="0.00000001"
            step="any"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <div>
          <div className="amount" style={{ fontSize: "2rem" }}>
            {Number(amount) > 0 ? formatAmount(unitsToBase(Number(amount))) : "—"}
          </div>
          <AssetLabel />
        </div>
        <p className="quiet">
          You pay a small fee when it lands. The first {freeCount} payments are free. After that,
          our fee is {feeRate}.
        </p>
        <p className="quiet">
          Held safely until your client approves. If they don’t respond in {windowHours} hours,
          it’s released to you.
        </p>
        <label className="field">
          Note (optional)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Who it’s for"
          />
        </label>
        <label className="field">
          Milestones
          <select value={milestones} onChange={(e) => setMilestones(e.target.value)}>
            {Array.from({ length: 6 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "One payment" : `Split into ${n} links`}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="text-[var(--error)]">{error}</p>}
        <button className="btn" disabled={busy} type="submit">
          {busy ? "Creating…" : "Create pay link"}
        </button>
      </form>
    </Shell>
  );
}
