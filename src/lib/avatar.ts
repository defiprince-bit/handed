// Handed avatar: deterministic initials on one of 10 gradients. Ported from design/handoff/avatar/avatar.js.
// Differences from the handoff file: a leading "Client in " is stripped before hashing as well as before taking
// initials, and the initials use the app's Inter Tight font variable.
const G: [string, string, string][] = [
  ["#9B7BFA", "#5B31D6", "#FFFFFF"],
  ["#DCD1FF", "#A78BFA", "#2A1B5E"],
  ["#FFD9C2", "#F59E86", "#4A2012"],
  ["#CDF3E4", "#7FD6B5", "#0F3D2E"],
  ["#EBCBFA", "#B77BE8", "#3A1458"],
  ["#D3E2FF", "#8EA6F5", "#1B2A66"],
  ["#FAD3E2", "#E58AB0", "#5A1634"],
  ["#8E7CF5", "#4326B8", "#FFFFFF"],
  ["#F7E8CB", "#E3B96F", "#4A3410"],
  ["#A56BDA", "#55229E", "#FFFFFF"],
];
const RING = { held: "#F2A93B", ok: "#52C79B", review: "#E58AA0", refunded: "#9C93B2" } as const;

export type AvatarRing = "none" | keyof typeof RING;
export type AvatarRole = "freelancer" | "client";
export type AvatarOpts = { seed?: string; size?: 24 | 32 | 40 | 56 | 72 | number; role?: AvatarRole; ring?: AvatarRing; title?: string };

/** Drop prefixes such as "Client in " so "Client in Berlin" and "Berlin" give the same avatar. */
export function cleanName(name: string): string {
  return String(name || "?").replace(/^\s*client in\s+/i, "").trim() || "?";
}
function hash(s: string): number {
  let h = 0x811c9dc5;
  s = cleanName(s).toLowerCase();
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export function initials(name: string): string {
  const s = cleanName(name).replace(/^@/, "").replace(/[^\p{L}\p{N}\s._-]/gu, "").trim();
  const parts = s.split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) return "?";
  const a = Array.from(parts[0])[0] || "?";
  const b = parts.length > 1 ? Array.from(parts[1])[0] : Array.from(parts[0])[1] || "";
  return (a + b).toUpperCase();
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export function avatarSvg(name: string, o: AvatarOpts = {}): string {
  const size = o.size || 40, role = o.role === "client" ? "client" : "freelancer", ring = o.ring || "none";
  const seed = o.seed || name;
  const g = G[hash(seed) % G.length];
  const id = "hav" + hash(seed).toString(36) + size + (role === "client" ? "c" : "f") + (ring === "none" ? "" : ring[0]);
  const txt = initials(name), fs = txt.length > 1 ? 28 : 32;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" class="h-av h-av-${role}" width="${size}" height="${size}" viewBox="-4 -4 80 80" role="img" aria-label="${esc(o.title || name + (role === "client" ? ", client" : ""))}">`;
  out += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient></defs>`;
  if (ring !== "none" && RING[ring]) out += `<circle cx="36" cy="36" r="39" fill="none" stroke="${RING[ring]}" stroke-width="3"/>`;
  else if (role === "client") out += `<circle cx="36" cy="36" r="39" fill="none" stroke="#A78BFA" stroke-width="2.5" stroke-dasharray="5 5" stroke-linecap="round"/>`;
  out += `<circle cx="36" cy="36" r="35" fill="url(#${id})"/><circle cx="36" cy="36" r="34.4" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1.2"/>`;
  out += `<text x="36" y="36" text-anchor="middle" dominant-baseline="central" style="font-family:var(--f-tight),'Inter Tight',Inter,system-ui,sans-serif" font-weight="600" font-size="${fs}" letter-spacing="-.5" fill="${g[2]}">${esc(txt)}</text>`;
  if (role === "client" && size >= 40) out += `<g transform="translate(58 58)"><circle r="13" fill="#17111F" stroke="#fff" stroke-width="2.4"/><circle cx="0" cy="-3.2" r="3.6" fill="#E3D9FF"/><path d="M-6.6 7.2c.8-4 3.4-5.6 6.6-5.6s5.8 1.6 6.6 5.6z" fill="#E3D9FF"/></g>`;
  return out + "</svg>";
}
