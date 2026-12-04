import { publicLink, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const links = readStore()
    .links.filter((l) => l.status === "disputed")
    .map(publicLink)
    .sort((a, b) => (b.disputedAt ?? 0) - (a.disputedAt ?? 0));
  return Response.json({ links });
}
