import { clientStats, estimateNetworkFee, getPublic } from "@/lib/escrow";
import { FEE_RATE, FREE_COUNT, RELEASE_WINDOW_MS } from "@/lib/config";
import { publicLink, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = await getPublic(id);
  if (!link) return Response.json({ error: "Payment not found." }, { status: 404 });
  const s = (await readStore());
  const networkFeeEstimate =
    link.status === "open" && !link.networkFee ? await estimateNetworkFee(link.invoiceAddress) : null;
  // Other milestones of the same job, each its own hold invoice.
  const milestones = link.jobId
    ? s.links
        .filter((l) => l.jobId === link.jobId)
        .sort((a, b) => (a.milestoneIndex ?? 0) - (b.milestoneIndex ?? 0))
        .map((l) => {
          const p = publicLink(l);
          return { id: p.id, milestoneIndex: p.milestoneIndex, amount: p.amount, status: p.status };
        })
    : [];
  // The freelancer's own record across all their payments (shown to the client before paying).
  const rec = s.links.find((l) => l.id === link.id);
  const mine = rec ? s.links.filter((l) => l.freelancerId === rec.freelancerId) : [];
  const freelancer = {
    paid: mine.filter((l) => l.paidAt).length,
    approved: mine.filter((l) => l.releaseKind === "approved").length,
    disputed: mine.filter((l) => l.disputeReason).length,
    autoReleased: mine.filter((l) => l.releaseKind === "auto").length,
    refunded: mine.filter((l) => l.status === "refunded").length,
  };
  const fees = { rate: FEE_RATE, freeCount: FREE_COUNT, windowHours: RELEASE_WINDOW_MS / 3_600_000 };
  return Response.json({ link, networkFeeEstimate, milestones, client: clientStats(s, link.clientId), freelancer, fees });
}
