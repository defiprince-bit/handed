import { adoptFreelancerByWallet, startResume, takeResumeNonce } from "@/lib/session";
import { provesWallet, resumeMessage } from "@/lib/resume";

export const dynamic = "force-dynamic";

/** Does an account already use this wallet? If so, returns the one-time message to sign. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address")?.trim() ?? "";
  if (!/^ck[bt]1[0-9a-z]{30,}$/.test(address)) return Response.json({ exists: false });
  const r = await startResume(address);
  return Response.json(r.exists ? { exists: true, message: resumeMessage(r.nonce) } : { exists: false });
}

/** Opens the existing account in this browser once the wallet's signature checks out. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { address?: string; publicKey?: string; signature?: string };
  const nonce = await takeResumeNonce();
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  if (!nonce) return fail("That sign-in took too long. Please try again.");
  if (!b.address || !b.publicKey || !b.signature) return fail("Couldn't confirm your wallet. Please try again.");
  const ok = await provesWallet({ message: resumeMessage(nonce), signature: b.signature, publicKey: b.publicKey, address: b.address }).catch(() => false);
  if (!ok) return fail("Couldn't confirm this wallet is yours. Please try again.");
  const freelancer = await adoptFreelancerByWallet(b.address);
  if (!freelancer) return fail("No Handed account uses this wallet yet.");
  return Response.json({ freelancer });
}
