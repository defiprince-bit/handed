import { ALLOW_TEST_PAY, JUDGE_TEST_PAY } from "@/lib/config";
import { ensureClient, ensureFreelancer, setFreelancerName } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const freelancer = await ensureFreelancer();
  const clientId = await ensureClient();
  return Response.json({ freelancer, clientId, testMode: ALLOW_TEST_PAY, judgeMode: JUDGE_TEST_PAY });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const freelancer = await ensureFreelancer();
  if (body.name) freelancer.name = await setFreelancerName(body.name);
  const clientId = await ensureClient();
  return Response.json({ freelancer, clientId });
}
