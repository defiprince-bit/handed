"use client";

// CKB KeyWay hand-off. KeyWay has no deep link, URL parameter or postMessage for
// invoices: the integration surface is its React SDK (@ckb-keyway/react), embedded
// in the page with a registered public app ID. See docs/keyway-handoff.md.
import { useEffect, useRef, useState } from "react";
import {
  KeyWayLoginButton,
  KeyWayProvider,
  toKeyWayError,
  friendlyKeyWayError,
  useFiber,
  useKeyWay,
} from "@ckb-keyway/react";

const APP_ID = process.env.NEXT_PUBLIC_KEYWAY_APP_ID;
const MAX_FEE_HEX = "0x5f5e100"; // 1 CKB ceiling on routing fee, same as KeyWay's demo

export const keywayConfigured = Boolean(APP_ID);

function Inner({
  invoice,
  onFee,
  onSent,
}: {
  invoice: string;
  onFee: (shannons: string | null) => void;
  onSent: () => void;
}) {
  const { ready, authenticated } = useKeyWay();
  const fiber = useFiber();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [routable, setRoutable] = useState<boolean | null>(null);
  const fiberRef = useRef(fiber);
  fiberRef.current = fiber;

  const running = fiber.status === "running";

  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    fiberRef.current
      .estimatePayment({ invoice, max_fee_amount: MAX_FEE_HEX })
      .then((e) => {
        if (cancelled) return;
        if (e.routable) {
          setRoutable(true);
          onFee(e.fee.toString());
        } else {
          setRoutable(false);
          setMsg(friendlyKeyWayError(e.error.message));
          onFee(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setMsg(friendlyKeyWayError(toKeyWayError(e).message));
      });
    return () => {
      cancelled = true;
    };
  }, [running, invoice, onFee]);

  async function connect() {
    setBusy(true);
    setMsg(null);
    try {
      await fiber.start();
    } catch (e) {
      setMsg(friendlyKeyWayError(toKeyWayError(e).message));
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!fiber.node) return;
    setBusy(true);
    setMsg(null);
    try {
      // A hold invoice keeps the payment in flight until we release or refund it, so
      // we start the payment and let the pay page watch the invoice flip to "held".
      // (fiber.payInvoice would wait for settlement.)
      await fiber.node.sendPayment({ invoice, max_fee_amount: MAX_FEE_HEX });
      onSent();
    } catch (e) {
      setMsg(friendlyKeyWayError(toKeyWayError(e).message));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <p className="quiet">Loading your wallet…</p>;

  return (
    <div className="grid gap-3">
      {!authenticated && (
        <>
          <p className="quiet">Sign in with your email to pay from your KeyWay wallet. No Handed account needed.</p>
          <KeyWayLoginButton />
        </>
      )}
      {authenticated && !running && (
        <button className="btn" type="button" disabled={busy || fiber.status === "starting"} onClick={connect}>
          {busy || fiber.status === "starting" ? "Connecting…" : "Connect your wallet"}
        </button>
      )}
      {authenticated && running && (
        <button className="btn" type="button" disabled={busy || routable === false} onClick={pay}>
          {busy ? "Sending the payment…" : "Pay from KeyWay"}
        </button>
      )}
      {msg && <p className="text-[var(--error)]">{msg}</p>}
    </div>
  );
}

export default function KeyWayPay(props: {
  invoice: string;
  onFee: (shannons: string | null) => void;
  onSent: () => void;
}) {
  if (!APP_ID) return null;
  return (
    <KeyWayProvider appId={APP_ID} appName="Handed" theme="light" fiberNode="hosted">
      <Inner {...props} />
    </KeyWayProvider>
  );
}
