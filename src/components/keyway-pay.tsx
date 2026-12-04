"use client";

// CKB KeyWay hand-off. KeyWay has no deep link, URL parameter or postMessage for
// invoices: the integration surface is its React SDK (@ckb-keyway/react), embedded
// in the page with a registered public app ID. See docs/keyway-handoff.md.
//
// SDK calls used: useKeyWay (ready, authenticated), useCkbWallet (address, balance,
// refreshBalance), useFiber (status, start, node.sendPayment, channels,
// refreshChannels, openChannel, estimatePayment) and the provider's
// approveFiberChannelOpen, so the page can show the amounts the SDK reports.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  KeyWayLoginButton,
  KeyWayProvider,
  friendlyKeyWayError,
  toKeyWayError,
  useCkbWallet,
  useFiber,
  useKeyWay,
  type ChannelOpenStage,
  type FiberChannelOpenPreview,
} from "@ckb-keyway/react";
import { formatAmount } from "@/lib/money";

const APP_ID = process.env.NEXT_PUBLIC_KEYWAY_APP_ID;
const MAX_FEE_HEX = "0x5f5e100"; // 1 CKB ceiling on routing fee, same as KeyWay's demo
// Official Fiber testnet node "bottle". Our hub has a public channel to "bracer", so a
// channel to bottle routes payer -> bottle -> bracer -> hub (the route we measured).
const CHANNEL_PEER = "0x02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71";

export const keywayConfigured = Boolean(APP_ID);

type Approval = { preview: FiberChannelOpenPreview; resolve: (ok: boolean) => void };

const STAGE_COPY: Record<ChannelOpenStage, string> = {
  connecting: "Connecting to the network",
  negotiating: "Agreeing the channel with the network",
  confirming: "Checking the channel details",
  signing: "Signing",
  broadcasting: "Sending the channel to the chain",
  waiting: "Waiting for the chain to confirm. This can take a few minutes.",
};

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-start gap-2">
        <code className="hash flex-1">{value}</code>
        <button
          type="button"
          className="btn btn-ghost !min-h-8 !px-3 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function KeyWayPayInner({
  invoice,
  amount,
  onFee,
  onSent,
  approval,
}: {
  invoice: string;
  amount: bigint;
  onFee: (shannons: string | null) => void;
  onSent: () => void;
  approval: Approval | null;
}) {
  const { ready, authenticated } = useKeyWay();
  const wallet = useCkbWallet();
  const fiber = useFiber();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [routable, setRoutable] = useState<boolean | null>(null);
  const [opening, setOpening] = useState<ChannelOpenStage | "starting" | null>(null);
  const fiberRef = useRef(fiber);
  fiberRef.current = fiber;
  const walletRef = useRef(wallet);
  walletRef.current = wallet;

  const running = fiber.status === "running";

  // What the wallet can send right now: ready CKB channels only.
  const { spendable, pending } = useMemo(() => {
    let s = 0n;
    let p = 0;
    for (const c of fiber.channels) {
      if (c.asset.kind !== "ckb") continue;
      if (c.status === "ready") s += c.canSend;
      else if (c.status === "pending") p += 1;
    }
    return { spendable: s, pending: p };
  }, [fiber.channels]);

  const needsLiquidity = running && spendable < amount;

  // Keep channels and balance fresh while the node is running.
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      fiberRef.current.refreshChannels().catch(() => undefined);
      walletRef.current.refreshBalance().catch(() => undefined);
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => clearInterval(t);
  }, [running]);

  // Estimate the routing fee once there is something to send.
  useEffect(() => {
    if (!running || needsLiquidity) {
      setRoutable(null);
      return;
    }
    let cancelled = false;
    fiberRef.current
      .estimatePayment({ invoice, max_fee_amount: MAX_FEE_HEX })
      .then((e) => {
        if (cancelled) return;
        if (e.routable) {
          setRoutable(true);
          setMsg(null);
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
  }, [running, needsLiquidity, invoice, spendable, onFee]);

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

  async function openChannel() {
    setMsg(null);
    setOpening("starting");
    try {
      await fiber.openChannel({ peer: CHANNEL_PEER, public: true }, (stage) => setOpening(stage));
      await fiberRef.current.refreshChannels();
    } catch (e) {
      setMsg(friendlyKeyWayError(toKeyWayError(e).message));
    } finally {
      setOpening(null);
    }
  }

  async function pay() {
    const node = fiberRef.current.node;
    if (!node) {
      setMsg("Your wallet isn't connected yet. Press “Connect your wallet” and try again.");
      return;
    }
    setBusy(true);
    setMsg(null);
    setProgress("Sending the payment…");
    try {
      // A hold invoice keeps the payment in flight until we release or refund it, so we
      // start the payment and let the pay page watch the invoice flip to "held".
      // (fiber.payInvoice would wait for settlement.)
      console.info("[handed] sendPayment start", { invoice: invoice.slice(0, 24) + "…", max_fee_amount: MAX_FEE_HEX });
      const sent = await node.sendPayment({ invoice, max_fee_amount: MAX_FEE_HEX });
      console.info("[handed] sendPayment result", sent);
      // sendPayment returns a result even when the payment failed: read it, don't assume.
      let status = sent.status;
      let failure = sent.failed_error;
      const hash = sent.payment_hash;
      const deadline = Date.now() + 90_000;
      while (status !== "Failed" && status !== "Success" && Date.now() < deadline) {
        if (status === "Inflight") {
          setProgress("Payment sent. Waiting for the escrow to confirm it holds the money…");
          onSent();
        }
        await new Promise((r) => setTimeout(r, 2000));
        const p = await node.getPayment({ payment_hash: hash });
        console.info("[handed] getPayment", p.status, p.failed_error ?? "");
        status = p.status;
        failure = p.failed_error;
        // Once the escrow shows it holds the payment the page switches to "held" by itself
        // and this component goes away.
      }
      if (status === "Failed") {
        const detail = failure ?? "no reason given";
        console.error("[handed] payment failed:", detail);
        setMsg(`The payment failed: ${detail}`);
      } else if (status === "Success") {
        setProgress("Payment complete.");
        onSent();
      } else {
        setMsg(`Still waiting after 90 seconds (payment status: ${status}). Check this page again in a moment.`);
      }
      if (status !== "Success") setProgress(null);
    } catch (e) {
      console.error("[handed] sendPayment threw", e);
      const err = toKeyWayError(e);
      const raw = err.message;
      const friendly = friendlyKeyWayError(raw);
      setMsg(friendly === raw ? `The payment didn't go through: ${raw}` : `${friendly} (${raw})`);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <p className="quiet">Loading your wallet…</p>;

  const channelBusy = opening !== null || pending > 0;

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

      {authenticated && running && needsLiquidity && (
        <div className="card grid gap-3 !p-4">
          <h2 className="text-base font-semibold">Get ready to pay</h2>
          <p className="quiet">
            Your wallet has no money in a Fiber channel yet, so it can’t send this payment. This is a
            one-time setup: add testnet CKB, then open a channel. These are test coins with no real
            value.
          </p>

          <div className="grid gap-1">
            <span className="text-sm font-medium">1. Add testnet CKB</span>
            {wallet.address ? (
              <>
                <CopyField label="Your wallet address (testnet)" value={wallet.address} />
                <p className="quiet">
                  On-chain balance:{" "}
                  <strong>{wallet.balance === undefined ? "checking…" : formatAmount(wallet.balance)}</strong>{" "}
                  (updates by itself; a new deposit can take a short while to show)
                </p>
                <a
                  className="btn btn-ghost"
                  href={`https://faucet.nervos.org/?address=${wallet.address}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open the testnet faucet
                </a>
              </>
            ) : (
              <p className="quiet">Loading your wallet address…</p>
            )}
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">2. Open a channel</span>
            {approval ? (
              <div className="grid gap-2 rounded-xl border border-[var(--hairline)] bg-white p-3">
                <p className="text-sm font-medium">Confirm the channel</p>
                <div className="row">
                  <span>Put into the channel</span>
                  <span>{approval.preview.token?.amountText ?? `${approval.preview.amountCkb} CKB`}</span>
                </div>
                <div className="row">
                  <span>Network fee</span>
                  <span>{approval.preview.feeCkb} CKB</span>
                </div>
                {approval.preview.feeReserveCkb && (
                  <div className="row">
                    <span>One-time reserve (returned when all channels close)</span>
                    <span>{approval.preview.feeReserveCkb} CKB</span>
                  </div>
                )}
                {approval.preview.peer && <p className="hash">Peer {approval.preview.peer}</p>}
                <div className="flex gap-2">
                  <button className="btn" type="button" onClick={() => approval.resolve(true)}>
                    Confirm
                  </button>
                  <button className="btn btn-danger" type="button" onClick={() => approval.resolve(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : channelBusy ? (
              <p className="quiet">
                Channel opening…{" "}
                {opening && opening !== "starting" ? STAGE_COPY[opening] : "Keep this page open."}
              </p>
            ) : (
              <>
                <p className="quiet">
                  KeyWay opens the channel to a public Fiber testnet node. Before anything is signed, this
                  page shows the exact amounts KeyWay will use.
                </p>
                <button
                  className="btn"
                  type="button"
                  disabled={!wallet.address || !wallet.balance || wallet.balance <= 0n}
                  onClick={openChannel}
                >
                  Open channel
                </button>
                {(!wallet.balance || wallet.balance <= 0n) && (
                  <p className="quiet">Add testnet CKB first. This unlocks once your balance shows up.</p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {authenticated && running && !needsLiquidity && (
        <>
          <p className="quiet">
            Ready to pay. Spendable in your channel: <strong>{formatAmount(spendable)}</strong>.
          </p>
          <button className="btn" type="button" disabled={busy || routable !== true} onClick={pay}>
            {busy ? "Sending the payment…" : "Pay from KeyWay"}
          </button>
        </>
      )}

      {progress && <p className="quiet" role="status">{progress}</p>}
      {msg && <p className="text-[var(--error)]" role="alert">{msg}</p>}
    </div>
  );
}

export default function KeyWayPay(props: {
  invoice: string;
  amount: string;
  onFee: (shannons: string | null) => void;
  onSent: () => void;
}) {
  const [approval, setApproval] = useState<Approval | null>(null);
  const approveFiberChannelOpen = useCallback(
    (preview: FiberChannelOpenPreview) =>
      new Promise<boolean>((resolve) => {
        setApproval({
          preview,
          resolve: (ok) => {
            setApproval(null);
            resolve(ok);
          },
        });
      }),
    [],
  );
  const amount = useMemo(() => BigInt(props.amount), [props.amount]);
  if (!APP_ID) return null;
  return (
    <KeyWayProvider
      appId={APP_ID}
      appName="Handed"
      theme="light"
      fiberNode="hosted"
      approveFiberChannelOpen={approveFiberChannelOpen}
    >
      <KeyWayPayInner
        invoice={props.invoice}
        amount={amount}
        onFee={props.onFee}
        onSent={props.onSent}
        approval={approval}
      />
    </KeyWayProvider>
  );
}
