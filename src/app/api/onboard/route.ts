import { onboardFreelancer } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Finishes onboarding: display name plus the wallet connected through KeyWay. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { name?: string; walletAddress?: string; keywayUserId?: string };
  try {
    const freelancer = await onboardFreelancer({
      name: body.name ?? "",
      walletAddress: body.walletAddress,
      keywayUserId: body.keywayUserId,
    });
    return Response.json({ freelancer });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn’t finish setup." }, { status: 400 });
  }
}
