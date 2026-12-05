"use client";

import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Amount, FeeRows, HeldUntil, Milestone, MilestoneList, OfflineNote, Shell, statusCopy } from "@/components/ui";
import { postJson, useLink } from "@/components/use-link";
import { formatAmount, formatWat } from "@/lib/money";
import type { PublicLink } from "@/lib/store";

const KeyWayPay = dynamic(() => import("@/components/keyway-pay"), { ssr: false });
const keywayOn = Boolean(process.env.NEXT_PUBLIC_KEYWAY_APP_ID);

export default function PayPage() {
  const { id } = useParams<{ id: string }>();
  const { link, estimate, error, setLink, milestones, offline } = useLink(id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [showDispute, setShowDispute] = useState(false);
  const [testPayOn, setTestPayOn] = useState(false);
  const [walletFee, setWalletFee] = useState<string | null>(null);
  const onFee = useCallback((f: string | null) => setWalletFee(f), []);
  const [copied, setCopied] = useState(false);

  // Remember this browser as the payer, for the client track record.
  useEffect(() => {
    fetch(`/api/links/${id}/client`, { method: "POST" }).catch(() => undefined);
  }, [id]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setTestPayOn(Boolean(d.testPay)));
  }, []);

  async function run(fn: () => Promise<{ link: PublicLink }>) {
    setBusy(true);
    setMsg(null);
    try {
      const data = await fn();
      setLink(data.link);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <Shell><p>{error}</p></Shell>;
  if (!link) return <Shell><p className="quiet">Loading…</p></Shell>;

  const shown = { ...link, networkFee: link.networkFee ?? walletFee ?? estimate ?? undefined };

  return (
    <Shell>
      <div className="card">
        <Milestone link={link} />
        <h1 className="mb-2 text-xl font-medium">Pay {link.freelancerName}</h1>
        <Amount value={link.amount} />
        {link.note && <p className="quiet mt-3">{link.note}</p>}
        {(link.status === "open" || link.status === "held" || link.status === "released") && (
          <FeeRows link={shown} side="client" />
        )}
        {link.status === "open" && !link.networkFee && !estimate && (
          <p className="quiet mt-2">Network fee, paid by you — shown when you pay.</p>
        )}
      </div>

      <p className="quiet mt-6">{statusCopy(link, "client")}</p>

      {link.status === "open" && (
        <div className="mt-6 grid gap-3">
          <p className="quiet">
            Pay from your wallet. When the payment lands, this page updates on its own.
          </p>
          {keywayOn && (
            <KeyWayPay invoice={link.invoiceAddress} amount={link.amount} onFee={onFee} onSent={() => setMsg(null)} />
          )}
          <button
            className="btn btn-ghost"
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(link.invoiceAddress);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy invoice"}
          </button>
          <p className="quiet">
            Prefer another wallet? Copy the invoice and paste it into{" "}
            <a className="underline" href="https://ckbkeyway.dev/app" target="_blank" rel="noreferrer">
              CKB KeyWay
            </a>{" "}
            (Pay an invoice) or any Fiber testnet wallet.
          </p>
          {testPayOn && (
            <button
              className="btn"
              disabled={busy}
              type="button"
              onClick={() => run(() => postJson(`/api/links/${link.id}/pay-test`))}
            >
              {busy ? "Sending the payment…" : "Pay with test node"}
            </button>
          )}
        </div>
      )}

      {link.status === "held" && (
        <div className="mt-6 grid gap-3">
          <p className="quiet">
            If you do nothing, it’s released to {link.freelancerName} on <HeldUntil link={link} />.
          </p>
          <button
            className="btn"
            disabled={busy}
            type="button"
            onClick={() => run(() => postJson(`/api/links/${link.id}/approve`))}
          >
            {busy ? "Releasing…" : "Approve and release"}
          </button>
          {!showDispute ? (
            <button className="btn btn-danger" type="button" onClick={() => setShowDispute(true)}>
              Report a problem
            </button>
          ) : (
            <>
            <p className="quiet">
              Tell us what went wrong. The payment stays held while we review it, and we decide within 24 hours
              to either release it to {link.freelancerName} or refund you in full. Reporting a problem is only
              possible before <HeldUntil link={link} />.
            </p>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => postJson(`/api/links/${link.id}/dispute`, { reason }));
              }}
            >
              <label className="field">
                What’s the problem?
                <textarea
                  required
                  minLength={8}
                  rows={4}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="btn btn-danger" disabled={busy} type="submit">
                Submit report
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setShowDispute(false)}>
                Cancel
              </button>
            </form>
            </>
          )}
        </div>
      )}

      {link.status === "disputed" && link.reviewBy && (
        <p className="quiet mt-3">
          Your reason: “{link.disputeReason}”. Decision by {formatWat(link.reviewBy)}.
        </p>
      )}

      {link.status !== "open" && (
        <div className="mt-6">
          <Link href={`/r/${link.id}`} className="btn btn-ghost">
            View receipt
          </Link>
        </div>
      )}

      {msg && <p className="mt-4 text-[var(--error)]">{msg}</p>}
      <OfflineNote offline={offline} />
      <MilestoneList rows={milestones} current={link.id} hrefFor={(m) => `/pay/${m}`} who="client" />

      {link.networkFee && (
        <p className="quiet mt-6">
          Network fee paid: {formatAmount(link.networkFee)}
        </p>
      )}
      <p className="hash mt-8">Payment {link.paymentHash}</p>
    </Shell>
  );
}
