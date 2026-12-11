"use client";

// Freelancer-side KeyWay pieces: sign-in during onboarding, and "create an invoice in my wallet" for withdrawals.
// Same SDK and app ID as the payer side (keyway-pay.tsx). Sign-in is an email code, handled by KeyWay.
import { useEffect, useState } from "react";
import { LogoLoader } from "@/components/logo-loader";
import { plainError } from "@/lib/plain-error";
import {
  KeyWayLoginButton,
  KeyWayProvider,
  toKeyWayError,
  useCkbWallet,
  useFiber,
  useKeyWay,
} from "@ckb-keyway/react";

const APP_ID = process.env.NEXT_PUBLIC_KEYWAY_APP_ID;
export const keywayOn = Boolean(APP_ID);

export function KeyWayRoot({ children }: { children: React.ReactNode }) {
  if (!APP_ID) return <>{children}</>;
  return (
    <KeyWayProvider appId={APP_ID} appName="Handed" theme="light" fiberNode="hosted">
      {children}
    </KeyWayProvider>
  );
}

export type WalletClaim = { address?: string; userId?: string; ready: boolean; authenticated: boolean };

/** Sign-in step. Reports the wallet address KeyWay gives back. Must sit inside <KeyWayRoot>. */
export function WalletStep({ onChange }: { onChange: (c: WalletClaim) => void }) {
  const { ready, authenticated, user, logout } = useKeyWay();
  const wallet = useCkbWallet();
  const address = authenticated ? wallet.address : undefined;
  useEffect(() => {
    onChange({ address: address ?? undefined, userId: authenticated ? user?.id : undefined, ready, authenticated });
  }, [address, authenticated, user?.id, ready, onChange]);

  if (!ready) return <LogoLoader size={36} label="Loading wallet sign-in…" />;
  if (!authenticated) {
    return (
      <div className="grid gap-3">
        <KeyWayLoginButton className="btn" />
        <p className="quiet text-sm">You’ll get a code by email. No password, nothing to install.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Wallet connected</p>
      {address ? <code className="hash">{address}</code> : <p className="quiet">Setting up your wallet…</p>}
      <button type="button" className="btn btn-ghost justify-self-start" onClick={() => logout()}>
        Use a different wallet
      </button>
    </div>
  );
}

/** "Make an invoice in my KeyWay wallet" for the amount being withdrawn. Hands the invoice text back. */
export function WalletInvoice({ amountCkb, onInvoice }: { amountCkb: number; onInvoice: (invoice: string) => void }) {
  const { ready, authenticated } = useKeyWay();
  const fiber = useFiber();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!ready) return null;
  if (!authenticated) {
    return (
      <div className="grid gap-2">
        <p className="quiet text-sm">Or sign in to your KeyWay wallet and we’ll make the invoice for you.</p>
        <KeyWayLoginButton className="btn" />
      </div>
    );
  }
  async function make() {
    setBusy(true);
    setMsg(null);
    try {
      if (fiber.status !== "running") await fiber.start();
      const shannons = BigInt(Math.round(amountCkb * 1e8));
      const res = await fiber.createInvoice({
        amount: `0x${shannons.toString(16)}`,
        currency: "Fibt",
        description: "Handed withdrawal",
        expiry: "0x384",
      });
      onInvoice(res.invoice_address);
    } catch (e) {
      setMsg(plainError(toKeyWayError(e).message));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <button type="button" className="btn btn-soft justify-self-start" disabled={busy || !(amountCkb >= 1)} onClick={make}>
        {busy ? "Making invoice…" : "Make an invoice in my KeyWay wallet"}
      </button>
      {msg && <p className="notice bad" role="alert">{msg}</p>}
    </div>
  );
}

/** If this wallet already has a Handed account, lets the user open it here by signing a one-time message. */
export function ResumeStep({ onExisting, onResumed }: { onExisting: (v: boolean) => void; onResumed: () => void }) {
  const { authenticated } = useKeyWay();
  const wallet = useCkbWallet();
  const address = authenticated ? wallet.address : undefined;
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!address) return;
    let off = false;
    fetch(`/api/session/resume?address=${encodeURIComponent(address)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (off) return;
        setMessage(d.exists ? d.message : null);
        onExisting(Boolean(d.exists));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [address, onExisting]);

  if (!message) return null;

  async function confirm() {
    if (!wallet.signer || !wallet.publicKey || !address || !message) return;
    setBusy(true);
    setErr(null);
    try {
      const signature = await wallet.signer.signMessageRaw(message);
      const r = await fetch("/api/session/resume", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, publicKey: wallet.publicKey, signature }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't open your account.");
      onResumed();
    } catch (e) {
      setErr(plainError(e, "Couldn't open your account. Please try again."));
      setBusy(false);
    }
  }

  return (
    <div className="notice grid gap-3">
      <p>
        <strong>Welcome back.</strong> This wallet already has a Handed account. Confirm it&apos;s you to open it here.
      </p>
      <button className="btn" type="button" disabled={busy || !wallet.signer} onClick={confirm}>
        {busy ? "Opening your account…" : "Confirm and open my account"}
      </button>
      {err && <p className="text-[var(--error)]" role="alert">{err}</p>}
    </div>
  );
}
