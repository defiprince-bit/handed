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
