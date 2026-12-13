import { ALLOW_TEST_PAY, JUDGE_TEST_PAY } from "@/lib/config";
import { testPay } from "@/lib/escrow";
import { requestTestPay } from "@/lib/test-pay";
import { ensureClient } from "@/lib/session";

export const dynamic = "force-dynamic";

const clientIp = (req: Request) =>
  req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const clientId = await ensureClient();
    // Hosted site: record the request; the relay worker pays it from the test node, within limits.
    if (JUDGE_TEST_PAY && !ALLOW_TEST_PAY) return Response.json({ link: await requestTestPay(id, clientId, clientIp(req)) });
    const link = await testPay(id, clientId);
    return Response.json({ link });
  } catch (e) {
    const message = e instanceof Error ? e.message : "The payment didn’t go through. Nothing was taken.";
    return Response.json({ error: message }, { status: 400 });
  }
}
