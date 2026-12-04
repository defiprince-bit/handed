import Link from "next/link";
import type { PublicLink } from "@/lib/store";
import { ASSET_LABEL } from "@/lib/display";
import { formatDollars, formatDuration, formatWat } from "@/lib/money";

export function Shell({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="shell">
      <header className="mb-8 flex items-center justify-between gap-4">
        <Link href="/" className="wordmark">
          Handed
        </Link>
        {right}
      </header>
      {children}
    </div>
  );
}

export function AssetLabel({ className = "" }: { className?: string }) {
  return <p className={`asset ${className}`}>{ASSET_LABEL}</p>;
}

export function Amount({ value }: { value: string | bigint }) {
  return (
    <div>
      <div className="amount">{formatDollars(value)}</div>
      <AssetLabel />
    </div>
  );
}

export function FeeRows({ link, side }: { link: PublicLink; side: "freelancer" | "client" }) {
  if (side === "freelancer") {
    return (
      <div className="mt-6">
        <div className="row">
          <span>Our fee</span>
          <span>
            {formatDollars(link.ourFee ?? "0")}{" "}
            <span className="quiet">{link.ourFee === "0" ? "(free)" : "(you pay this)"}</span>
          </span>
        </div>
        {link.measuredMs != null && link.measuredMs > 0 && (
          <div className="row">
            <span>In {formatDuration(link.measuredMs)}</span>
            <span />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mt-4">
      <div className="row">
        <span>Network fee, paid by you</span>
        <span>{link.networkFee ? formatDollars(link.networkFee) : "Shown when you pay"}</span>
      </div>
      <p className="quiet mt-2">The freelancer covers our fee.</p>
    </div>
  );
}

export function HeldUntil({ link }: { link: PublicLink }) {
  if (!link.heldUntil) return null;
  return <span>{formatWat(link.heldUntil)}</span>;
}

export function statusCopy(link: PublicLink, who: "freelancer" | "client"): string {
  switch (link.status) {
    case "open":
      return "Waiting for payment.";
    case "held":
      return who === "freelancer"
        ? `Payment is in, held for you. Releases to you on ${link.heldUntil ? formatWat(link.heldUntil) : "the review date"} unless your client raises a problem.`
        : "Payment held. Approve when you’re happy with the work.";
    case "released":
      return who === "freelancer" ? "Received." : "Released to the freelancer.";
    case "disputed":
      return who === "freelancer"
        ? `Your client raised a problem${link.disputeReason ? `: ${link.disputeReason}` : "."} We’re reviewing it.${link.reviewBy ? ` You’ll hear from us by ${formatWat(link.reviewBy)}.` : ""}`
        : "Thanks. We’re reviewing the problem you raised.";
    case "refunded":
      return who === "freelancer"
        ? "This payment was refunded after review."
        : "Refunded. Nothing was taken.";
    case "expired":
      return "This request expired.";
    case "cancelled":
      return "This request was cancelled.";
  }
}

export function Milestone({ link }: { link: PublicLink }) {
  if (!link.milestoneTotal) return null;
  return (
    <p className="quiet">
      Milestone {link.milestoneIndex} of {link.milestoneTotal}
    </p>
  );
}
