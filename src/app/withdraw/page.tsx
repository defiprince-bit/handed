"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, AssetLabel, BigAmount } from "@/components/ui";
import { KeyWayRoot, WalletInvoice, keywayOn } from "@/components/keyway-setup";
import { postJson } from "@/components/use-link";
import { formatAmount, formatWat } from "@/lib/money";
import { plainError } from "@/lib/plain-error";

type Wd = { id: string; amount: string; status: "pending" | "sending" | "sent" | "failed"; createdAt: number; error?: string; fee?: string };
type State = { balance: { released: string; reserved: string; available: string }; withdrawals: Wd[] };

const WORDS: Record<Wd["status"], string> = {
  pending: "Queued",
  sending: "Sending",
  sent: "Sent to your wallet",
  failed: "Failed, money back in your balance",
};

export default function Withdraw() {
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [invoice, setInvoice] = useState("");
  const [ckb, setCkb] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<string | null>(null);
  const [other, setOther] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = (await (await fetch("/api/session", { cache: "no-store" })).json()) as { freelancer?: { onboarded: boolean; walletAddress?: string } };
      if (me.freelancer && !me.freelancer.onboarded) {
        router.replace("/welcome");
        return;
      }
      setWallet(me.freelancer?.walletAddress ?? null);
      setState((await (await fetch("/api/withdrawals", { cache: "no-store" })).json()) as State);
    } catch {
      /* keep what we have; the next poll retries */
    }
  }, [router]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  const available = BigInt(state?.balance.available ?? "0");
  const amountCkb = Number(ckb);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postJson("/api/withdrawals", { invoice });
      setInvoice("");
      setCkb("");
      await load();
    } catch (err) {
      setError(plainError(err, "Couldn’t start the withdrawal."));
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form onSubmit={submit} className="grid gap-4">
      {keywayOn && (
      <label className="field">
        Amount to withdraw (CKB)
        <input
          inputMode="decimal"
          value={ckb}
          onChange={(e) => setCkb(e.target.value)}
          placeholder={available >= 100000000n ? `up to ${Number(available / 100000000n)}` : "1"}
        />
      </label>
      )}
      {/* KeyWay's sign-in box has its own form; stop its submit from also submitting the withdraw form. */}
      {keywayOn && !other && (
        <div onSubmit={(e) => e.stopPropagation()}>
          <WalletInvoice amountCkb={amountCkb} onInvoice={setInvoice} />
        </div>
      )}
      <label className="field">
        {other ? "Fiber invoice from the other wallet" : "Fiber invoice from your wallet"}
        <textarea
          className="mono"
          value={invoice}
          onChange={(e) => setInvoice(e.target.value.trim())}
          placeholder="fibt1…"
          spellCheck={false}
          required
        />
      </label>
      <p className="quiet text-sm">
        The invoice sets the amount. Make it in your wallet for exactly what you want to withdraw (1 CKB minimum). We pay
        the network fee.
      </p>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy || !invoice || available < 100000000n}>
        {busy ? "Checking the invoice…" : other ? "Withdraw to that wallet" : "Withdraw to my wallet"}
      </button>
    </form>
  );

  return (
    <AppShell current="/withdraw">
      <div className="page-head">
        <div>
          <p className="kick">Withdraw</p>
          <h1>Withdraw to wallet</h1>
        </div>
        <span className="chip">Testnet</span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="hero-card">
          <div className="top">Available to withdraw</div>
          <BigAmount value={available} />
          <AssetLabel className="!text-white/80" />
          <div className="meta">
            <div>
              <b>{formatAmount(state?.balance.reserved ?? "0")}</b>
              <span>Already withdrawn or on its way</span>
            </div>
          </div>
          <p className="mt-3 text-sm opacity-85">Only released money can be withdrawn. Held payments stay held until they’re approved or the review window ends.</p>
        </section>

        <section className="card grid gap-4">
          <h2 className="disp text-[24px] font-bold">Send it to your wallet</h2>
          {keywayOn && (
            <div className="seg" role="tablist" aria-label="Where to send it">
              <button type="button" role="tab" aria-selected={!other} className={!other ? "on" : ""} onClick={() => { setOther(false); setInvoice(""); }}>
                My KeyWay wallet
              </button>
              <button type="button" role="tab" aria-selected={other} className={other ? "on" : ""} onClick={() => { setOther(true); setInvoice(""); }}>
                A different wallet
              </button>
            </div>
          )}
          {wallet && !other && (
            <p className="quiet text-sm">
              Your connected wallet: <code className="hash">{wallet}</code>
            </p>
          )}
          {other && (
            <ol className="quiet grid list-decimal gap-1 pl-5 text-sm">
              <li>Open the other wallet. It must support Fiber, for example a Fiber node or another KeyWay account.</li>
              <li>Create a Fiber invoice there for the exact amount you want to withdraw.</li>
              <li>Paste it below and tap Withdraw. The money goes to whichever wallet made the invoice.</li>
            </ol>
          )}
          {keywayOn ? <KeyWayRoot>{form}</KeyWayRoot> : form}
          <p className="notice">
            This pays out to your own wallet, so you can move it onward on any other platform. Cashing out to a local bank
            isn’t built yet.
          </p>
        </section>
      </div>

      <section className="card mt-6">
        <h2 className="disp mb-2 text-[24px] font-bold">Withdrawal history</h2>
        {(state?.withdrawals.length ?? 0) === 0 && <p className="quiet">No withdrawals yet.</p>}
        {state?.withdrawals.map((w) => (
          <div key={w.id} className="wd-row">
            <div>
              <b>{formatAmount(w.amount)}</b>
              <div className="quiet text-sm">{formatWat(w.createdAt)}</div>
            </div>
            <div className="text-right">
              <span className="chip">{WORDS[w.status]}</span>
              {w.error && <div className="quiet text-sm mt-1">{w.error}</div>}
            </div>
          </div>
        ))}
      </section>
      <p className="quiet mt-4 text-sm">
        Need the money in a bank? That’s on the roadmap. <Link href="/about" className="underline">How Handed works</Link>
      </p>
    </AppShell>
  );
}
