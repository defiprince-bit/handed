"use client";

import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Avatar, AvatarPair, AssetLabel, BigAmount, HeldUntil, MilestoneList, OfflineNote, Shell, StatusPill, statusCopy } from "@/components/ui";
import { Countdown, FeePanel, NewToCrypto, SafetyBox } from "@/components/trust";
import { postJson, useLink } from "@/components/use-link";
import { formatAmount, formatWat } from "@/lib/money";
import type { PublicLink } from "@/lib/store";
import { plainError } from "@/lib/plain-error";

const KeyWayPay = dynamic(() => import("@/components/keyway-pay"), { ssr: false });
const AnyWalletPay = dynamic(() => import("@/components/any-wallet-pay"), { ssr: false });
const keywayOn = Boolean(process.env.NEXT_PUBLIC_KEYWAY_APP_ID);

const TITLES: Record<PublicLink["status"], string> = {
  open: "Pay in full",
  held: "Payment held",
  released: "Released",
  disputed: "In review",
  refunded: "Refunded",
  expired: "Expired",
  cancelled: "Cancelled",
};

export default function PayPage() {
  const { id } = useParams<{ id: string }>();
  const { link, estimate, error, setLink, milestones, offline, freelancer, fees } = useLink(id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [showDispute, setShowDispute] = useState(false);
  const [testPayOn, setTestPayOn] = useState(false);
  const [testMax, setTestMax] = useState<number | null>(null);
  const [walletFee, setWalletFee] = useState<string | null>(null);
  const [host, setHost] = useState("");
  const onFee = useCallback((f: string | null) => setWalletFee(f), []);

  // Remember this browser as the payer, for the client track record.
  useEffect(() => {
    fetch(`/api/links/${id}/client`, { method: "POST" }).catch(() => undefined);
    setHost(window.location.host);
  }, [id]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => {
        setTestPayOn(Boolean(d.testPay));
        setTestMax(typeof d.testPayMaxCkb === "number" ? d.testPayMaxCkb : null);
      })
      .catch(() => undefined);
  }, []);

  async function run(fn: () => Promise<{ link: PublicLink }>) {
    setBusy(true);
    setMsg(null);
    try {
      const data = await fn();
      setLink(data.link);
    } catch (e) {
      setMsg(plainError(e));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <Shell><p className="quiet">{error}</p></Shell>;
  if (!link) return <Shell><p className="quiet">Loading…</p></Shell>;

  const fee = link.networkFee ?? walletFee ?? estimate ?? null;
  const testSending = link.testPay?.status === "requested" || link.testPay?.status === "sending" || link.testPay?.status === "sent";
  const testOverMax = testMax !== null && BigInt(link.amount) > BigInt(Math.round(testMax * 1e8));
  const name = link.freelancerName;

  return (
    <Shell>
      <div className="pay-grid">
        <section className="intro grid gap-5 content-start">
          <div>
            <div className="from">
              <Avatar name={name} seed={`freelancer:${link.freelancerId}`} size={56} className="av-resp" />
              <span>
                <b>{name}</b>
                {link.milestoneTotal ? `Milestone ${link.milestoneIndex} of ${link.milestoneTotal}` : "is asking you to pay"}
              </span>
            </div>
            <h1>
              Pay <em>{name}</em>
            </h1>
            <p className="lead">
              {link.note ? `“${link.note}”. ` : ""}Your money is held, not sent, until you approve or the review window
              ends.
            </p>
          </div>
          {link.status === "open" && (
            <>
              <SafetyBox name={name} record={freelancer} host={host} />
              <NewToCrypto />
            </>
          )}
          <MilestoneList rows={milestones} current={link.id} hrefFor={(m) => `/pay/${m}`} who="client" />
        </section>

        <section className="sheet grid gap-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <h2 className="sh-title">{TITLES[link.status]}</h2>
            <StatusPill status={link.status} who="client" />
          </div>
          <div className="rows">
            <div className="row">
              <span>To</span>
              <b>{name}</b>
            </div>
            {link.note && (
              <div className="row">
                <span>For</span>
                <b>{link.note}</b>
              </div>
            )}
            <div className="row">
              <span>Network fee, paid by you</span>
              <span className="m">{fee ? `${formatAmount(fee)} · testnet` : "Shown when you pay"}</span>
            </div>
          </div>
          {(link.status === "held" || link.status === "disputed" || link.status === "released" || link.status === "refunded") && <AvatarPair link={link} />}
          <div className="center">
            <p className="quiet">Total</p>
            <BigAmount value={link.amount} />
            <AssetLabel />
          </div>
          <p className="quiet center">{statusCopy(link, "client")}</p>

          {link.status === "open" && (
            <div className="grid gap-3">
              {testPayOn && (
                <div className="notice grid gap-3" aria-label="Test payment">
                  <p>
                    <b>Test payment</b> · for judges and anyone trying Handed. A Handed test wallet pays this link with
                    testnet CKB, so you don’t need KeyWay or faucet funds.
                    {testMax !== null ? ` Up to ${testMax} CKB per payment, and a few a day.` : ""} Money from a test payment
                    can’t be withdrawn.
                  </p>
                  {link.testPay?.status === "failed" && link.testPay.error && <p className="notice bad">{link.testPay.error}</p>}
                  <button
                    className="btn btn-block"
                    disabled={busy || testSending || testOverMax}
                    type="button"
                    onClick={() => run(() => postJson(`/api/links/${link.id}/pay-test`))}
                  >
                    {testOverMax
                      ? `Test payments are up to ${testMax} CKB`
                      : busy || testSending
                        ? "Sending the test payment…"
                        : "Pay with test wallet"}
                  </button>
                </div>
              )}
              {keywayOn && (
                <KeyWayPay invoice={link.invoiceAddress} amount={link.amount} onFee={onFee} onSent={() => setMsg(null)} />
              )}
              <hr />
              <AnyWalletPay invoice={link.invoiceAddress} />
              {fees && <FeePanel fees={fees} />}
            </div>
          )}

          {link.status === "held" && (
            <div className="grid gap-3">
              <Countdown until={link.heldUntil} name={name} who="client" />
              {!showDispute ? (
                <>
                  <button
                    className="btn btn-block"
                    disabled={busy}
                    type="button"
                    onClick={() => run(() => postJson(`/api/links/${link.id}/approve`))}
                  >
                    {busy ? "Releasing…" : "Approve and release"}
                  </button>
                  <button className="btn btn-ghost btn-block" type="button" onClick={() => setShowDispute(true)}>
                    Report a problem
                  </button>
                </>
              ) : (
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => postJson(`/api/links/${link.id}/dispute`, { reason }));
                  }}
                >
                  <h3 className="sh-title !text-[18px]">Report a problem</h3>
                  <p className="quiet">
                    The payment stays held while we review it, and we decide within 24 hours to either release it to{" "}
                    {name} or refund you in full. You can report a problem only before <HeldUntil link={link} />.
                  </p>
                  <label className="field">
                    What’s the problem?
                    <textarea required minLength={8} rows={4} value={reason} onChange={(e) => setReason(e.target.value)} />
                  </label>
                  <button className="btn btn-danger btn-block" disabled={busy} type="submit">
                    Submit report
                  </button>
                  <button className="btn btn-ghost btn-block" type="button" onClick={() => setShowDispute(false)}>
                    Cancel
                  </button>
                </form>
              )}
            </div>
          )}

          {link.status === "disputed" && (
            <p className="quiet">
              Your reason: “{link.disputeReason}”.{link.reviewBy ? ` Decision by ${formatWat(link.reviewBy)}.` : ""}
            </p>
          )}

          {(link.status === "held" || link.status === "disputed") && (
            <p className="small-print">
              Any payment still held near its on-chain lock limit is closed automatically (held means released,
              disputed means refunded).
            </p>
          )}

          {link.status !== "open" && (
            <Link href={`/r/${link.id}`} className="btn btn-ghost btn-block">
              View receipt
            </Link>
          )}

          {msg && <p className="text-[var(--error)]">{msg}</p>}
          <OfflineNote offline={offline} />
          <p className="hash">Payment {link.paymentHash}</p>
        </section>
      </div>
    </Shell>
  );
}
