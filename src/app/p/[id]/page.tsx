"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Amount, AvatarPair, ClientRecord, FeeRows, Milestone, MilestoneList, OfflineNote, Shell, statusCopy } from "@/components/ui";
import { useLink } from "@/components/use-link";
import { Countdown } from "@/components/trust";

export default function FreelancerPaymentPage() {
  const { id } = useParams<{ id: string }>();
  const { link, error, milestones, client, offline } = useLink(id);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  if (error) {
    return (
      <Shell>
        <p>{error}</p>
      </Shell>
    );
  }
  if (!link) {
    return (
      <Shell>
        <p className="quiet">Loading…</p>
      </Shell>
    );
  }

  const payUrl = `${origin}/pay/${link.id}`;
  async function copy() {
    await navigator.clipboard.writeText(payUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const received = link.status === "released";

  return (
    <Shell
      right={
        <Link href="/dashboard" className="btn btn-ghost">
          Dashboard
        </Link>
      }
    >
      <div className={`sheet mx-auto grid max-w-[560px] gap-3 ${received ? "rise" : ""}`}>
        <Milestone link={link} />
        {link.note && <p className="quiet mb-4">{link.note}</p>}
        {link.status !== "open" && <AvatarPair link={link} />}
        {received ? (
          <>
            <p className="sh-title">Received</p>
            <Amount value={link.amount} />
            <FeeRows link={link} side="freelancer" />
          </>
        ) : (
          <>
            <p className="quiet mb-3">{statusCopy(link, "freelancer")}</p>
            <Amount value={link.amount} />
            {link.status === "held" && <Countdown until={link.heldUntil} name={link.freelancerName} who="freelancer" />}
            {(link.status === "held" || link.status === "disputed") && (
              <FeeRows link={link} side="freelancer" />
            )}
          </>
        )}
      </div>

      {link.status === "open" && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn" onClick={copy} type="button">
            {copied ? "Copied" : "Copy pay link"}
          </button>
        </div>
      )}

      {link.status !== "open" && (
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={`/r/${link.id}`} className="btn btn-ghost">
            View receipt
          </Link>
        </div>
      )}

      <OfflineNote offline={offline} />

      <MilestoneList rows={milestones} current={link.id} hrefFor={(m) => `/p/${m}`} />

      {client && (
        <div className="mt-8">
          <ClientRecord stats={client} label="This client’s track record" />
        </div>
      )}

      {link.paymentHash && (
        <p className="hash mt-8">Payment {link.paymentHash}</p>
      )}
    </Shell>
  );
}
