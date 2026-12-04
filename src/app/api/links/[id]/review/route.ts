import { review } from "@/lib/escrow";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "release" && body.action !== "refund") {
    return Response.json({ error: "Choose release or refund." }, { status: 400 });
  }
  try {
    const link = await review(id, body.action);
    return Response.json({ link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn’t finish the review.";
    return Response.json({ error: message }, { status: 400 });
  }
}
