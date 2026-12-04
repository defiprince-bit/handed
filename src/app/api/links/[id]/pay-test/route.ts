import { testPay } from "@/lib/escrow";
import { ensureClient } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const clientId = await ensureClient();
    const link = await testPay(id, clientId);
    return Response.json({ link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "The payment didn’t go through. Nothing was taken.";
    return Response.json({ error: message }, { status: 400 });
  }
}
