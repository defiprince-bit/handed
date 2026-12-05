"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** Secondary pay option: the hold invoice as a QR code plus a Copy button, for any Fiber wallet.
 *  The page's normal polling picks up the payment, same as for KeyWay. */
export default function AnyWalletPay({ invoice }: { invoice: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(invoice, { errorCorrectionLevel: "L", margin: 1, width: 360 })
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [invoice]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(invoice);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the invoice text below can still be selected */
    }
  }

  return (
    <section className="grid gap-3" aria-label="Pay from any Fiber wallet">
      <h2 className="text-base font-medium">Pay from any Fiber wallet</h2>
      <p className="quiet">
        Scan the code, or copy the invoice and paste it into a Fiber wallet. It’s a hold invoice: your money is held,
        not sent to the freelancer, until you approve or the review window ends. This page updates by itself when
        the payment lands.
      </p>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="QR code of the payment invoice" width={300} height={300} className="rounded bg-white p-2" />
      ) : (
        <p className="quiet">Preparing the QR code…</p>
      )}
      <button className="btn btn-ghost" type="button" onClick={copy}>
        {copied ? "Copied" : "Copy invoice"}
      </button>
      <p className="hash break-all">{invoice}</p>
    </section>
  );
}
