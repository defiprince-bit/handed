import { LANDING_HTML, LOCKUP_SVG } from "@/components/landing-html";
import { LandingFx } from "@/components/landing-fx";
import { avatarUrl, type AvatarRing, type AvatarRole } from "@/lib/avatar-url";
import { PHONE_DECO_HTML, PHONE_WRAP_HTML } from "@/components/phone-stage";
import "./landing.css";
import "./phone.css";

// Landing v4 (design handoff 3). The markup is the designer's, with avatars and the lockup filled in here.
const html = LANDING_HTML
  .replace("{{PHONE_DECO}}", PHONE_DECO_HTML)
  .replace("{{PHONE_WRAP}}", PHONE_WRAP_HTML)
  .replace(/\{\{LK\}\}/g, LOCKUP_SVG)
  .replace(/\{\{AV:([^|]*)\|(\d+)\|([^|]*)\|([^}]*)\}\}/g, (_m, name: string, size: string, role: string, ring: string) =>
    `<img src="${avatarUrl({ name, size: Number(size) as 24 | 32 | 40 | 56 | 72, role: role as AvatarRole, ring: ring as AvatarRing })}" width="${size}" height="${size}" alt="" decoding="async">`);

const early = `document.getElementById("lv4").classList.add("js")`; // reveals are hidden only when JS runs

export default function Landing() {
  return (
    <div className="lv4" id="lv4" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: early }} />
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <LandingFx />
    </div>
  );
}
