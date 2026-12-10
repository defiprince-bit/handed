import Link from "next/link";
import type { PublicLink } from "@/lib/store";
import { ASSET_LABEL } from "@/lib/display";
import { formatAmount, formatDuration, formatWat } from "@/lib/money";
import { ThemeButton, ThemeSwitch } from "@/components/theme";
import { avatarUrl, type AvatarRing, type AvatarRole } from "@/lib/avatar-url";

export function Lockup() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/lockup-dark.svg" alt="Handed" className="lockup lockup-dark" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/lockup-light.svg" alt="Handed" className="lockup lockup-light" />
    </>
  );
}

/** Client-facing pages (pay, receipt, review): logo bar plus a centred body. */
/** CC BY 4.0 credit for the illustrated avatars (handoff 3b). Shown at the foot of app pages; the landing footer has it too. */
function AvatarCredit() {
  return <p className="av-credit">Avatars: Adventurer by Lisa Wischofsky, CC BY 4.0</p>;
}

export function Shell({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="client">
      <header className="client-top">
        <Link href="/" aria-label="Handed home">
          <Lockup />
        </Link>
        <div className="top-right">
          {right ?? <span className="chip">Testnet</span>}
          <ThemeButton />
        </div>
      </header>
      <main className="client-body">{children}</main>
      <AvatarCredit />
    </div>
  );
}

const NAV = [
  ["/dashboard", "Dashboard"],
  ["/withdraw", "Withdraw"],
  ["/review", "Review"],
  ["/about", "About"],
] as const;

/** Freelancer pages: left rail on desktop, bottom tabs on mobile. */
export function AppShell({ children, current = "/dashboard" }: { children: React.ReactNode; current?: string }) {
  return (
    <div className="app">
      <header className="mobile-top mobile-only">
        <Link href="/" className="lockup-wrap" aria-label="Handed home">
          <Lockup />
        </Link>
        <div className="top-right">
          <Link href="/" className="chip site-chip">Website</Link>
          <ThemeButton />
        </div>
      </header>
      <aside className="rail">
        <Link href="/" className="lockup-wrap" aria-label="Handed home">
          <Lockup />
        </Link>
        <nav className="nav">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="navlink" aria-current={href === current ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="sp" />
        <Link href="/" className="navlink site-link">
          <span aria-hidden>←</span> <span>Handed website</span>
        </Link>
        <ThemeSwitch />
        <p className="note">{ASSET_LABEL}. Testnet demo.</p>
      </aside>
      <main className="app-main">{children}</main>
      <AvatarCredit />
      <nav className="tabs mobile-only">
        {NAV.map(([href, label]) => (
          <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function AssetLabel({ className = "" }: { className?: string }) {
  return <p className={`asset ${className}`}>{ASSET_LABEL}</p>;
}

/** Big number with muted decimals, e.g. 200.00 CKB. */
export function BigAmount({ value, className = "" }: { value: string | bigint; className?: string }) {
  const text = formatAmount(value);
  const m = text.match(/^([^0-9]*)([0-9,]+)(\.[0-9]+)?\s*(.*)$/);
  if (!m) return <div className={`big-amount ${className}`}>{text}</div>;
  return (
    <div className={`big-amount ${className}`}>
      {m[1]}
      {m[2]}
      {m[3] && <span className="dec">{m[3]}</span>}
      {m[4] && <span className="unit">{m[4]}</span>}
    </div>
  );
}

export function Amount({ value }: { value: string | bigint }) {
  return (
    <div>
      <BigAmount value={value} />
      <AssetLabel />
    </div>
  );
}

export function FeeRows({ link, side }: { link: PublicLink; side: "freelancer" | "client" }) {
  if (side === "freelancer") {
    return (
      <div className="rows mt-2">
        <div className="row">
          <span>Our fee</span>
          <span>
            {formatAmount(link.ourFee ?? "0")}{" "}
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
        <span>{link.networkFee ? formatAmount(link.networkFee) : "Shown when you pay"}</span>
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

const STATUS_WORDS: Record<PublicLink["status"], string> = {
  open: "Waiting for payment",
  held: "Held",
  released: "Received",
  disputed: "In review",
  refunded: "Refunded",
  expired: "Expired",
  cancelled: "Cancelled",
};

export function statusWord(status: PublicLink["status"], who: "freelancer" | "client" = "freelancer") {
  if (status === "released" && who === "client") return "Released";
  return STATUS_WORDS[status];
}

export function StatusPill({ status, who = "freelancer" }: { status: PublicLink["status"]; who?: "freelancer" | "client" }) {
  return <span className={`pill pill-${status}`}>{statusWord(status, who)}</span>;
}

export function MilestoneList({
  rows,
  current,
  hrefFor,
  who = "freelancer",
}: {
  rows: { id: string; milestoneIndex?: number; amount: string; status: PublicLink["status"] }[];
  current: string;
  hrefFor: (id: string) => string;
  who?: "freelancer" | "client";
}) {
  if (rows.length < 2) return null;
  return (
    <section className="mt-8">
      <h2 className="eyebrow mb-3">Milestones in this job</h2>
      <p className="quiet mb-3">Each milestone is its own held payment, so one problem holds up one part only.</p>
      <ul className="card divide-y divide-[var(--hairline)] !p-0">
        {rows.map((m) => (
          <li key={m.id}>
            <Link
              href={hrefFor(m.id)}
              className={`flex items-center justify-between gap-4 p-4 ${m.id === current ? "font-semibold" : ""}`}
            >
              <span>
                Milestone {m.milestoneIndex} · {formatAmount(m.amount)}
              </span>
              <StatusPill status={m.status} who={who} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type ClientRecordStats = { paid: number; approved: number; disputed: number; autoReleased: number; refunded: number };

export function ClientRecord({ stats, label = "Client track record" }: { stats: ClientRecordStats | null; label?: string }) {
  if (!stats) return null;
  return (
    <div className="card !p-4">
      <h2 className="eyebrow mb-2">{label}</h2>
      <div className="grid grid-cols-5 gap-2 text-center">
        {(
          [
            ["Paid", stats.paid],
            ["Approved", stats.approved],
            ["Disputed", stats.disputed],
            ["Auto-released", stats.autoReleased],
            ["Refunded", stats.refunded],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <div className="stat">{v}</div>
            <div className="quiet text-xs">{k}</div>
          </div>
        ))}
      </div>
      <p className="quiet mt-2 text-xs">Counted on this Handed server only (v1).</p>
    </div>
  );
}

export function OfflineNote({ offline }: { offline: boolean }) {
  if (!offline) return null;
  return <p className="quiet mt-4" role="status">Reconnecting to Handed… this page keeps trying on its own.</p>;
}

/** Illustrated avatar (design handoff section 3b, DiceBear Adventurer). Served by /api/avatar, which renders it on the server. */
export function Avatar({ name, seed, size = 40, role = "freelancer", ring = "none", className = "" }: { name: string; seed?: string; size?: 24 | 32 | 40 | 56 | 72; role?: AvatarRole; ring?: AvatarRing; className?: string }) {
  return (
    <span className={`av ${className}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={avatarUrl({ name, seed, size, role, ring })} alt="" width={size} height={size} decoding="async" />
    </span>
  );
}

/** Pair pill and ring for a link status (handoff 3b: held amber, released green, in review rose, refunded grey). */
export function pairFor(status: PublicLink["status"]): { pill: string; ring: AvatarRing } {
  switch (status) {
    case "held": return { pill: "Held", ring: "held" };
    case "released": return { pill: "Released", ring: "ok" };
    case "disputed": return { pill: "In review", ring: "review" };
    case "refunded": return { pill: "Refunded", ring: "refunded" };
    default: return { pill: "Waiting", ring: "none" };
  }
}

/** Client and freelancer joined by a dashed connector with a status pill (held / released). */
export function AvatarPair({ link }: { link: PublicLink }) {
  const { pill, ring } = pairFor(link.status);
  return (
    <div className="av-pair" aria-label={`Client and ${link.freelancerName}: ${pill}`}>
      <Avatar name="Client" seed={link.clientId ? `client:${link.clientId}` : `link:${link.id}`} role="client" size={56} ring={ring} />
      <span className="av-cn"><em>{pill}</em></span>
      <Avatar name={link.freelancerName} seed={`freelancer:${link.freelancerId}`} size={56} ring={ring === "held" || ring === "review" || ring === "refunded" ? "none" : ring} />
    </div>
  );
}
