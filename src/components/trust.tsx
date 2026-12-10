"use client";

import { useEffect, useState } from "react";
import type { ClientStats, Fees } from "@/components/use-link";

/** Ticks every 30 s so countdowns stay current without re-fetching. */
export function useNow(stepMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

export function timeLeft(ms: number): string {
  if (ms <= 0) return "a moment";
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

/** "Auto-releases to <name> in Xh unless …" for both sides (respondent A: clients delaying approval). */
export function Countdown({ until, name, who }: { until?: number; name: string; who: "client" | "freelancer" }) {
  const now = useNow();
  if (!until) return null;
  const left = timeLeft(until - now);
  return (
    <div className="countdown" role="timer" aria-live="off">
      <b>{who === "client" ? `Auto-releases to ${name} in ${left}` : `Auto-releases to you in ${left}`}</b>
      <span>
        {who === "client"
          ? "unless you report a problem. Approve sooner if you’re happy."
          : "unless your client reports a problem. Your client can’t pull it back."}
      </span>
    </div>
  );
}

/** Exactly what Handed charges, and what isn't built yet. Shared by the landing and pay pages. */
export function FeePanel({ fees, title = "What it costs" }: { fees: Fees; title?: string }) {
  const pct = `${+(fees.rate * 100).toFixed(2)}%`;
  return (
    <section className="fee-panel" aria-label={title}>
      <h3>{title}</h3>
      <ul>
        <li>
          <b>First {fees.freeCount} payments are free</b> for the freelancer.
        </li>
        <li>
          <b>Then {pct}</b>, taken from the freelancer’s amount when the money is released. Not before.
        </li>
        <li>
          <b>The client pays only the Fiber network fee.</b> It’s tiny: about 0.002 CKB on a 1 CKB payment, measured on
          testnet.
        </li>
        <li>
          <b>No fee on refunds.</b> If a payment is refunded, nothing is taken from anyone.
        </li>
        <li>
          <b>Withdrawing is free on testnet.</b> Released money can be sent to your own wallet. Cash-out to a local bank
          isn’t built yet. It’s on the roadmap.
        </li>
      </ul>
    </section>
  );
}

/** Client anti-scam box (respondent C: "I don't ever accept clicking links"). */
export function SafetyBox({ name, record, host }: { name: string; record: ClientStats | null; host: string }) {
  return (
    <section className="safety" aria-label="Is this link safe?">
      <h3>Is this link safe?</h3>
      <ul>
        <li>
          This page is on <b className="mono">{host || "the Handed site"}</b>. Check that’s the address you were sent.
        </li>
        <li>
          It’s a request from <b>{name}</b>.{" "}
          {record ? (
            <>
              Their record here: {record.paid} paid, {record.approved} approved, {record.disputed} disputed.
            </>
          ) : null}
        </li>
        <li>
          Your money is <b>held, not sent</b>. {name} gets it only when you approve, or after the review window ends.
        </li>
        <li>If something’s wrong, you can report a problem while it’s held, and we review it for a refund.</li>
        <li>
          <b>Handed never asks for your seed phrase or private key.</b> Nobody from Handed will message you for them.
        </li>
      </ul>
      <h4>Check before you pay</h4>
      <ul>
        <li>The address bar shows the Handed domain, not a look-alike.</li>
        <li>The amount and the note match what you agreed with {name}. If not, ask them before you pay.</li>
      </ul>
    </section>
  );
}

/** Short help for clients who have never used a crypto wallet (respondents A and B). */
export function NewToCrypto() {
  return (
    <details className="help">
      <summary>New to crypto?</summary>
      <p>
        KeyWay is a wallet you open with your email. No app to install and no seed phrase to write down. The pay
        button above walks you through it.
      </p>
      <p>
        To be honest about today: this demo runs on a test network, so you need free testnet funds to pay. Paying by
        card or bank transfer is on our roadmap, not built yet.
      </p>
    </details>
  );
}
