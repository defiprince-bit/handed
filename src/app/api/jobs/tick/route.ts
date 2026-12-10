import { tickAutoRelease } from "@/lib/escrow";
import { RELAY } from "@/lib/fiber";
import { processWithdrawals } from "@/lib/withdraw";

export const dynamic = "force-dynamic";

export async function POST() {
  const released = await tickAutoRelease();
  // Local mode (the site talks to the node itself) also pays withdrawals; in relay mode only the worker does.
  const withdrawals = RELAY ? 0 : await processWithdrawals();
  return Response.json({ released, withdrawals });
}
