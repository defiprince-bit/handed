import { ensureFreelancer } from "@/lib/session";
import { readStore } from "@/lib/store";
import { balanceOf, publicWithdrawal, requestOnchainWithdrawal, requestWithdrawal, WithdrawError } from "@/lib/withdraw";

export const dynamic = "force-dynamic";

export async function GET() {
  const f = await ensureFreelancer();
  const store = await readStore();
  return Response.json({
    balance: balanceOf(store, f.id),
    withdrawals: store.withdrawals
      .filter((w) => w.freelancerId === f.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map(publicWithdrawal),
  });
}

/** Asks Handed to pay a Fiber invoice, or send CKB to a wallet address, from the freelancer's released balance. The relay worker does the paying. */
export async function POST(req: Request) {
  const f = await ensureFreelancer();
  const body = (await req.json().catch(() => ({}))) as { invoice?: string; address?: string; amount?: string };
  try {
    const w = body.address
      ? await requestOnchainWithdrawal(f.id, body.address, String(body.amount ?? ""))
      : await requestWithdrawal(f.id, body.invoice ?? "");
    return Response.json({ withdrawal: publicWithdrawal(w) });
  } catch (e) {
    if (e instanceof WithdrawError) return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: e instanceof Error ? e.message : "Couldn’t start the withdrawal." }, { status: 500 });
  }
}
