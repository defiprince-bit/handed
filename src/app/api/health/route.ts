import { ALLOW_TEST_PAY } from "@/lib/config";
import { hasPayer, nodeInfo } from "@/lib/fiber";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const info = await nodeInfo();
    return Response.json({
      ok: true,
      fiber: info.version,
      channels: Number(BigInt(info.channel_count)),
      testPay: ALLOW_TEST_PAY && hasPayer(),
    });
  } catch {
    return Response.json({ ok: false, fiber: null, testPay: false }, { status: 503 });
  }
}
