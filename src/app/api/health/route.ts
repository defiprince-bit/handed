import { nodeInfo } from "@/lib/fiber";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const info = await nodeInfo();
    return Response.json({ ok: true, fiber: info.version, channels: Number(BigInt(info.channel_count)) });
  } catch {
    return Response.json({ ok: false, fiber: null }, { status: 503 });
  }
}
