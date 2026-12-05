import { markPayer } from "@/lib/escrow";
import { ensureClient, peekFreelancerId } from "@/lib/session";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

// Called by the pay page: remembers this browser as the likely payer so the payment
// counts toward this client's track record. Skipped for the freelancer's own browser.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = (await readStore()).links.find((l) => l.id === id);
  if (!link) return Response.json({ error: "Payment not found." }, { status: 404 });
  if ((await peekFreelancerId()) === link.freelancerId) return Response.json({ ok: true, own: true });
  await markPayer(id, await ensureClient());
  return Response.json({ ok: true });
}
