import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { ALLOW_TEST_PAY } from "./config";
import { withStore, type Freelancer } from "./store";

const FID = "handed_fid";
const CID = "handed_cid";

async function cookieId(name: string): Promise<string | undefined> {
  return (await cookies()).get(name)?.value;
}

export type FreelancerSession = { id: string; name: string; onboarded: boolean; walletAddress?: string };

const view = (f: Freelancer): FreelancerSession => ({
  id: f.id,
  name: f.name,
  onboarded: Boolean(f.onboardedAt),
  walletAddress: f.walletAddress,
});

/** The freelancer behind this browser. A new visitor gets an empty profile (no name) until onboarding. */
export async function ensureFreelancer(): Promise<FreelancerSession> {
  const jar = await cookies();
  let id = jar.get(FID)?.value;
  if (!id) {
    id = randomBytes(8).toString("hex");
    jar.set(FID, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  const freelancer = await withStore((s) => {
    let f = s.freelancers.find((x) => x.id === id);
    if (!f) {
      f = { id, name: "", createdAt: Date.now() };
      s.freelancers.push(f);
    }
    return view(f);
  });
  return freelancer;
}

const ADDRESS_RE = /^ck[bt]1[0-9a-z]{30,}$/;

/** Finishes onboarding: a display name plus the wallet the freelancer connected with KeyWay. */
export async function onboardFreelancer(input: { name: string; walletAddress?: string; keywayUserId?: string }) {
  const { id } = await ensureFreelancer();
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (name.length < 2) throw new Error("Enter a name of at least 2 characters.");
  const walletAddress = input.walletAddress?.trim() || undefined;
  if (walletAddress && !ADDRESS_RE.test(walletAddress)) throw new Error("That wallet address doesn't look right.");
  if (!walletAddress && !ALLOW_TEST_PAY) throw new Error("Connect your wallet first.");
  const keywayUserId = input.keywayUserId?.trim().slice(0, 80) || undefined;
  return withStore((s) => {
    const f = s.freelancers.find((x) => x.id === id)!;
    f.name = name;
    if (walletAddress) f.walletAddress = walletAddress;
    if (keywayUserId) f.keywayUserId = keywayUserId;
    f.onboardedAt ??= Date.now();
    return view(f);
  });
}

export async function setFreelancerName(name: string) {
  const { id } = await ensureFreelancer();
  const trimmed = name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (trimmed.length < 2) return (await ensureFreelancer()).name;
  await withStore((s) => {
    const f = s.freelancers.find((x) => x.id === id);
    if (f) f.name = trimmed;
  });
  return trimmed;
}

export async function ensureClient(): Promise<string> {
  const jar = await cookies();
  let id = jar.get(CID)?.value;
  if (!id) {
    id = randomBytes(8).toString("hex");
    jar.set(CID, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return id;
}

export async function peekFreelancerId() {
  return cookieId(FID);
}
