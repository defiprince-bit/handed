"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/ui";
import { KeyWayRoot, ResumeStep, WalletStep, keywayOn, type WalletClaim } from "@/components/keyway-setup";
import { postJson } from "@/components/use-link";
import { plainError } from "@/lib/plain-error";

export default function Welcome() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [claim, setClaim] = useState<WalletClaim>({ ready: false, authenticated: false });
  const [testMode, setTestMode] = useState(false);
  const [judgeMode, setJudgeMode] = useState(false);
  const [skipWallet, setSkipWallet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onChange = useCallback((c: WalletClaim) => setClaim(c), []);
  const [existing, setExisting] = useState(false);
  const onExisting = useCallback((v: boolean) => setExisting(v), []);

  useEffect(() => {
    fetch("/api/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.freelancer?.onboarded) router.replace("/dashboard");
        setTestMode(Boolean(d.testMode));
        setJudgeMode(Boolean(d.judgeMode));
      })
      .catch(() => {});
  }, [router]);

  const hasWallet = Boolean(claim.address);
  const walletOk = hasWallet || (testMode && !keywayOn) || (judgeMode && skipWallet);
  const canGo = name.trim().length >= 2 && walletOk;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postJson("/api/onboard", { name: name.trim(), walletAddress: claim.address, keywayUserId: claim.userId });
      router.push("/dashboard");
    } catch (err) {
      setError(plainError(err, "Couldn’t finish setup."));
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-[560px]">
        <p className="kick quiet">Step 1 of 1</p>
        <h1 className="disp mb-2 text-[34px] font-bold leading-tight">Set up your Handed account</h1>
        <p className="quiet mb-6">
          Connect the wallet where your money will go when you withdraw, and tell us the name clients should see on your
          payment links.
        </p>
        {/* The KeyWay sign-in box has its own form, so it must not sit inside ours (nested forms break its Continue button). */}
        <div className="card grid gap-6">
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">1. Connect your wallet</h2>
            {keywayOn ? (
              <KeyWayRoot>
                <WalletStep onChange={onChange} />
                <ResumeStep onExisting={onExisting} onResumed={() => router.replace("/dashboard")} />
              </KeyWayRoot>
            ) : (
              <p className="notice warn">
                Wallet sign-in isn’t switched on for this server{testMode ? " (test mode: you can continue without it)" : ""}.
              </p>
            )}
            {judgeMode && !hasWallet && !existing && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={skipWallet} onChange={(e) => setSkipWallet(e.target.checked)} />
                <span>
                  <b>Just testing Handed?</b> Skip the wallet for now. You can create links and take test payments, but you
                  can’t withdraw until you connect a wallet.
                </span>
              </label>
            )}
          </section>

          {!existing && (
          <form onSubmit={submit} className="grid gap-6">
          <label className="field">
            2. Your name on payment links
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ada Okafor, or Ada Designs"
              maxLength={40}
              autoComplete="name"
              required
            />
          </label>

          {error && <p className="notice bad" role="alert">{error}</p>}
          <button className="btn btn-next" type="submit" disabled={!canGo || busy}>
            {busy ? "Saving…" : "Continue to my dashboard"}
          </button>
          {!canGo && (
            <p className="quiet text-sm">
              {!walletOk ? "Connect your wallet to continue. " : ""}
              {name.trim().length < 2 ? "Add a name (at least 2 characters)." : ""}
            </p>
          )}
          </form>
          )}
        </div>
        <p className="quiet mt-4 text-sm">
          Your wallet address is only used to remember where you withdraw to. Handed never holds your wallet keys.
        </p>
      </div>
    </Shell>
  );
}
