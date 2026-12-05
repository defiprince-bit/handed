import { openDispute } from "@/lib/escrow";
import { ensureClient, peekFreelancerId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { reason?: string };
  try {
    const clientId = await ensureClient();
    const link = await openDispute(id, body.reason ?? "", clientId, await peekFreelancerId());
    return Response.json({ link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn’t open a dispute.";
    return Response.json({ error: message }, { status: 400 });
  }
}
