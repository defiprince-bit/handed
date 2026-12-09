import { LANDING_HTML, LOCKUP_SVG } from "@/components/landing-html";
import { LandingFx } from "@/components/landing-fx";
import { avatarSvg, type AvatarRing, type AvatarRole } from "@/lib/avatar";
import "./landing.css";

// Landing v4 (design handoff 3). The markup is the designer's, with avatars and the lockup filled in here.
const html = LANDING_HTML
  .replace(/\{\{LK\}\}/g, LOCKUP_SVG)
  .replace(/\{\{AV:([^|]*)\|(\d+)\|([^|]*)\|([^}]*)\}\}/g, (_m, name: string, size: string, role: string, ring: string) =>
    avatarSvg(name, { size: Number(size), role: role as AvatarRole, ring: ring as AvatarRing }));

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
