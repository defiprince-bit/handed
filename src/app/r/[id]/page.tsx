import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublic } from "@/lib/escrow";
import { ASSET_LABEL } from "@/lib/display";
import { formatAmount, formatDuration, formatWat } from "@/lib/money";
import { Shell, statusWord } from "@/components/ui";
import { PrintButton } from "./print-button";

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
      <span className="quiet">{k}</span>
      <span className="text-right">{v}</span>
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
      <div className="card grid gap-1">
        <p className="eyebrow">Receipt · proof of payment</p>
        <h1 className="mb-1 text-xl font-semibold">
          {formatAmount(link.amount)} to {link.freelancerName}
        </h1>
        <p className="asset mb-3">{ASSET_LABEL}</p>
        <p className="mb-4">{OUTCOME[link.status]}</p>

        <Row k="Status" v={statusWord(link.status)} />
        <Row k="For" v={link.note} />
        <Row k="Milestone" v={link.milestoneTotal ? `${link.milestoneIndex} of ${link.milestoneTotal}` : undefined} />
        <Row k="Requested" v={formatWat(link.createdAt)} />
        <Row k="Paid (held)" v={link.paidAt ? formatWat(link.paidAt) : undefined} />
        <Row k="Payment time" v={link.measuredMs ? formatDuration(link.measuredMs) : undefined} />
        <Row k="Released" v={link.settledAt ? formatWat(link.settledAt) : undefined} />
        <Row k="How" v={releasedHow} />
        <Row k="Problem reported" v={link.disputedAt ? formatWat(link.disputedAt) : undefined} />
        <Row k="Reason given" v={link.disputeReason} />
        <Row k="Refunded" v={link.refundedAt ? formatWat(link.refundedAt) : undefined} />
        <Row k="Network fee, paid by the client" v={link.networkFee ? formatAmount(link.networkFee) : undefined} />
        <Row k="Our fee, paid by the freelancer" v={link.ourFee != null ? formatAmount(link.ourFee) : undefined} />
        <Row k="Freelancer keeps" v={released ? formatAmount(kept) : undefined} />

        <div className="mt-4 grid gap-1">
          <p className="quiet text-sm">Fiber payment hash</p>
          <code className="hash">{link.paymentHash}</code>
          <p className="quiet mt-2 text-sm">Fiber invoice</p>
          <code className="hash break-all">{link.invoiceAddress}</code>
        </div>
        <p className="source mt-4">
          Status checked against the Handed Fiber node when this page loaded ({formatWat(Date.now())}). Fiber testnet.
        </p>
      </div>
      <div className="no-print mt-6 flex flex-wrap gap-3">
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
