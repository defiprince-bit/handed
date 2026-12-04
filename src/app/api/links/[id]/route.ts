import { estimateNetworkFee, getPublic } from "@/lib/escrow";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = await getPublic(id);
  if (!link) return Response.json({ error: "Payment not found." }, { status: 404 });
  const networkFeeEstimate =
    link.status === "open" && !link.networkFee ? await estimateNetworkFee(link.invoiceAddress) : null;
  return Response.json({ link, networkFeeEstimate });
}
