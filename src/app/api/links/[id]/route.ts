import { clientStats, estimateNetworkFee, getPublic } from "@/lib/escrow";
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
  return Response.json({ link, networkFeeEstimate, milestones, client: clientStats(s, link.clientId) });
}
