// Client-safe URL builder for the illustrated avatars served by /api/avatar (generated on the server).
export type AvatarRing = "none" | "held" | "ok" | "review" | "refunded";
export type AvatarRole = "freelancer" | "client";
export type AvatarSize = 24 | 32 | 40 | 56 | 72;

export function avatarUrl(o: { name: string; seed?: string; size?: AvatarSize; role?: AvatarRole; ring?: AvatarRing }): string {
  const q = new URLSearchParams({ name: o.name, size: String(o.size ?? 40), role: o.role ?? "freelancer", ring: o.ring ?? "none" });
  if (o.seed) q.set("seed", o.seed);
  return `/api/avatar?${q.toString()}`;
}
