import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { DEFAULT_NAME } from "./config";
import { withStore } from "./store";

const FID = "handed_fid";
const CID = "handed_cid";

async function cookieId(name: string): Promise<string | undefined> {
  return (await cookies()).get(name)?.value;
}

export async function ensureFreelancer(): Promise<{ id: string; name: string }> {
  const jar = await cookies();
  let id = jar.get(FID)?.value;
  if (!id) {
    id = randomBytes(8).toString("hex");
    jar.set(FID, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  const freelancer = await withStore((s) => {
    let f = s.freelancers.find((x) => x.id === id);
    if (!f) {
      f = { id, name: DEFAULT_NAME, createdAt: Date.now() };
      s.freelancers.push(f);
    }
    return f;
  });
  return { id: freelancer.id, name: freelancer.name };
}

export async function setFreelancerName(name: string) {
  const { id } = await ensureFreelancer();
  const trimmed = name.trim().slice(0, 40) || DEFAULT_NAME;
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
