import { tickAutoRelease } from "@/lib/escrow";

export const dynamic = "force-dynamic";

export async function POST() {
  const released = await tickAutoRelease();
  return Response.json({ released });
}
