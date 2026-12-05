import { clientStats } from "@/lib/escrow";
import { publicLink, readStore } from "@/lib/store";
import { reviewAllowed, reviewDenied } from "@/lib/review-auth";

export const dynamic = "force-dynamic";

// v1 manual review queue: every open dispute on this server, with the client's record.
export async function GET(req: Request) {
  if (!reviewAllowed(req)) return reviewDenied();
  const s = (await readStore());
  const links = s.links
    .filter((l) => l.status === "disputed")
    .sort((a, b) => (b.disputedAt ?? 0) - (a.disputedAt ?? 0))
    .map((l) => ({ ...publicLink(l), client: clientStats(s, l.clientId) }));
  return Response.json({ links });
}
