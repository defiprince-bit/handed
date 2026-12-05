import { timingSafeEqual } from "crypto";

// The manual-review queue can release or refund money, so on a public deployment it
// needs HANDED_REVIEW_KEY. Locally (no key set) it stays open for development.
export function reviewAllowed(req: Request): boolean {
  const key = process.env.HANDED_REVIEW_KEY ?? "";
  if (!key) return true;
  const given = req.headers.get("x-review-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const reviewDenied = () =>
  Response.json({ error: "Review access needs the reviewer key." }, { status: 401 });
