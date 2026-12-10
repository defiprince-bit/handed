import { dollarsToShannons } from "@/lib/money";
import { createLinks } from "@/lib/escrow";
import { ensureFreelancer } from "@/lib/session";
import { ALLOW_TEST_WINDOWS, FEE_RATE, FREE_COUNT, RELEASE_WINDOW_MS } from "@/lib/config";
import { publicLink, readStore } from "@/lib/store";
import { clientStats } from "@/lib/escrow";
import { balanceOf, publicWithdrawal } from "@/lib/withdraw";

export const dynamic = "force-dynamic";

export async function GET() {
  const freelancer = await ensureFreelancer();
  const store = (await readStore());
  const links = store
    .links.filter((l) => l.freelancerId === freelancer.id)
    .map(publicLink)
    .sort((a, b) => b.createdAt - a.createdAt);
  // Track record of each client who has paid this freelancer (local stats, v1).
  const seen: string[] = [];
  for (const l of [...links].reverse()) if (l.clientId && !seen.includes(l.clientId)) seen.push(l.clientId);
  const clients = seen.map((id, i) => ({ label: `Client ${i + 1}`, ...clientStats(store, id) }));
  return Response.json({
    freelancer,
    links,
    balance: balanceOf(store, freelancer.id),
    withdrawals: store.withdrawals
      .filter((w) => w.freelancerId === freelancer.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10)
      .map(publicWithdrawal),
    clients,
    settings: {
      feeRate: FEE_RATE,
      freeCount: FREE_COUNT,
      releaseWindowHours: RELEASE_WINDOW_MS / (60 * 60 * 1000),
    },
  });
}

export async function POST(req: Request) {
  const freelancer = await ensureFreelancer();
  if (!freelancer.onboarded) {
    return Response.json({ error: "Connect your wallet and add your name first.", needsOnboarding: true }, { status: 403 });
  }
  const body = (await req.json()) as {
    amount?: number;
    note?: string;
    milestones?: number;
    releaseWindowSeconds?: number;
  };
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return Response.json({ error: "Enter an amount greater than zero." }, { status: 400 });
  }
  try {
    const links = await createLinks({
      freelancerId: freelancer.id,
      freelancerName: freelancer.name,
      amountShannons: dollarsToShannons(amount),
      note: body.note?.trim() || undefined,
      milestones: body.milestones,
      releaseWindowMs:
        ALLOW_TEST_WINDOWS && body.releaseWindowSeconds
          ? Number(body.releaseWindowSeconds) * 1000
          : undefined,
    });
    return Response.json({ links });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn’t create the pay link.";
    return Response.json({ error: message }, { status: 500 });
  }
}
