import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublic } from "@/lib/escrow";
import { ASSET_LABEL } from "@/lib/display";
import { formatAmount, formatDuration } from "@/lib/money";
import { AvatarPair, BigAmount, Shell, StatusPill } from "@/components/ui";
import { PrintButton } from "./print-button";
import { LocalTime } from "./local-time";

export const dynamic = "force-dynamic";

const OUTCOME: Record<string, string> = {
  open: "Not paid yet.",
  held: "Paid and held in escrow. Not yet released.",
  released: "Paid and released to the freelancer.",
  disputed: "Paid and held while a reported problem is reviewed.",
  refunded: "Refunded to the client after review. The client was charged nothing.",
  expired: "The request expired unpaid.",
  cancelled: "The request was cancelled unpaid.",
};

function Row({ k, v }: { k: string; v?: React.ReactNode }) {
  if (v == null || v === "") return null;
  return (
    <div className="row">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = await getPublic(id);
  if (!link) notFound();
  const released = link.status === "released";
  const kept = BigInt(link.amount) - BigInt(link.ourFee ?? "0");
  const releasedHow =
    link.releaseKind === "approved"
      ? "Approved by the client"
      : link.releaseKind === "auto"
        ? "Auto-released after the review window"
        : link.releaseKind === "review"
          ? "Released after review"
          : undefined;

  return (
    <Shell>
      <div className="mx-auto grid max-w-[560px] gap-4">
        <div className="sheet grid gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="sh-title">Receipt</p>
            <StatusPill status={link.status} />
          </div>
          <AvatarPair link={link} />
          <div className="center">
            <p className="quiet">To {link.freelancerName}</p>
            <BigAmount value={link.amount} />
            <p className="asset">{ASSET_LABEL}</p>
            <p className="quiet mt-2">{OUTCOME[link.status]}</p>
          </div>
          <div className="rows">
            <Row k="For" v={link.note} />
            <Row k="Milestone" v={link.milestoneTotal ? `${link.milestoneIndex} of ${link.milestoneTotal}` : undefined} />
            <Row k="Requested" v={<LocalTime ms={link.createdAt} />} />
            <Row k="Paid (held)" v={link.paidAt ? <LocalTime ms={link.paidAt} /> : undefined} />
            <Row k="Payment time" v={link.measuredMs ? formatDuration(link.measuredMs) : undefined} />
            <Row k="Released" v={link.settledAt ? <LocalTime ms={link.settledAt} /> : undefined} />
            <Row k="How" v={releasedHow} />
            <Row k="Problem reported" v={link.disputedAt ? <LocalTime ms={link.disputedAt} /> : undefined} />
            <Row k="Reason given" v={link.disputeReason} />
            <Row k="Refunded" v={link.refundedAt ? <LocalTime ms={link.refundedAt} /> : undefined} />
            <Row k="Network fee, paid by the client" v={link.networkFee ? formatAmount(link.networkFee) : undefined} />
            <Row k="Our fee, paid by the freelancer" v={link.ourFee != null ? formatAmount(link.ourFee) : undefined} />
            <Row k="Freelancer keeps" v={released ? formatAmount(kept) : undefined} />
          </div>
          <div className="grid gap-1">
            <p className="small-print">Fiber payment hash</p>
            <code className="hash">{link.paymentHash}</code>
            <p className="small-print mt-2">Fiber invoice</p>
            <code className="invoice-text">{link.invoiceAddress}</code>
          </div>
          <p className="small-print">
            Status checked against the Handed Fiber node when this page loaded ({<LocalTime ms={Date.now()} />}). Fiber testnet.
          </p>
        </div>
      </div>
      <div className="no-print mx-auto mt-6 flex max-w-[560px] flex-wrap gap-3">
        <PrintButton />
        <Link href={`/pay/${link.id}`} className="btn btn-ghost">
          Client view
        </Link>
        <Link href={`/p/${link.id}`} className="btn btn-ghost">
          Freelancer view
        </Link>
      </div>
    </Shell>
  );
}
