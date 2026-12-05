import { approve } from "@/lib/escrow";
import { ensureClient, peekFreelancerId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const link = await approve(id, { clientId: await ensureClient(), freelancerId: await peekFreelancerId() });
    return Response.json({ link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn’t release this payment.";
    return Response.json({ error: message }, { status: 400 });
  }
}
