import path from "node:path";
import { pathToFileURL } from "node:url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Illustrated avatars (DiceBear "Adventurer" by Lisa Wischofsky, CC BY 4.0), generated on the server from the
// designer's bundled helper. The ~290 KB generator never reaches the browser, and nothing is fetched from DiceBear's API.
type Opts = { size?: number; role?: string; ring?: string; seed?: string };
type Helper = { svg: (name: string, o: Opts) => string };
let helper: Helper | null = null;
async function load(): Promise<Helper> {
  if (!helper) {
    // Loaded from disk at run time (not bundled), so the 290 KB generator stays out of every other bundle.
    const file = pathToFileURL(path.join(process.cwd(), "src/lib/avatar-gen/handed-avatar.js")).href;
    const mod = (await import(/* webpackIgnore: true */ file)) as { default?: Helper } & Helper;
    helper = mod.default ?? mod;
  }
  return helper;
}

const cache = new Map<string, string>();
const SIZES = new Set([24, 32, 40, 56, 72]);
const RINGS = new Set(["none", "held", "ok", "review", "refunded"]);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const name = (q.get("name") ?? "?").slice(0, 80);
  // Normalise an explicit seed the same way the helper normalises names: drop a leading "@" and "Client in "/"The client in ".
  const seed = q.get("seed")?.slice(0, 120).trim().replace(/^@/, "").replace(/^(the\s+)?client\s+in\s+/i, "").trim().toLowerCase() || undefined;
  const size = Number(q.get("size") ?? 40);
  const role = q.get("role") === "client" ? "client" : "freelancer";
  const ring = RINGS.has(q.get("ring") ?? "") ? (q.get("ring") as string) : "none";
  if (!SIZES.has(size)) return new Response("Bad size", { status: 400 });
  const key = JSON.stringify([name, seed, size, role, ring]);
  let svg = cache.get(key);
  if (!svg) {
    svg = (await load()).svg(name, { size, role, ring, seed });
    if (cache.size > 2000) cache.clear();
    cache.set(key, svg);
  }
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400, immutable" },
  });
}
