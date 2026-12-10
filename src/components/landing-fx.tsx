"use client";
import { useEffect } from "react";

/**
 * Landing motion (design handoff 3c). CSS does the animating; this only toggles classes.
 *  - Scroll reveals: one IntersectionObserver (threshold .15) on each [data-sec]; adds .in once, then unobserves.
 *  - Flow animation: armed only when motion is allowed; plays while 40% of the card is in view; Replay restarts it.
 *  - Reduced motion: nothing is armed, reveals show at once, the flow shows its final state.
 * Also the theme toggle and a one-at-a-time FAQ.
 */
export function LandingFx() {
  useEffect(() => {
    const root = document.getElementById("lv4");
    if (!root) return;
    const de = document.documentElement;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const cleanups: Array<() => void> = [];

    const tb = root.querySelector("[data-theme-toggle]");
    const toggle = () => {
      const t = de.getAttribute("data-theme") === "dark" ? "light" : "dark";
      de.setAttribute("data-theme", t);
      try { localStorage.setItem("handed-theme", t); } catch {}
    };
    tb?.addEventListener("click", toggle);
    cleanups.push(() => tb?.removeEventListener("click", toggle));

    const secs = Array.from(root.querySelectorAll<HTMLElement>("[data-sec]"));
    if (reduce || !("IntersectionObserver" in window)) {
      secs.forEach((s) => s.classList.add("in"));
    } else {
      root.classList.add("js"); // no-op when the inline script already did it
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15 });
      secs.forEach((s) => { if (!s.classList.contains("in")) io.observe(s); });
      cleanups.push(() => io.disconnect());
    }

    const card = document.getElementById("flowcard");
    const flow = document.getElementById("flow");
    const replay = document.getElementById("replay");
    if (!reduce && card && flow) {
      flow.classList.add("armed");
      const play = () => { flow.classList.remove("play"); void flow.offsetWidth; flow.classList.add("play"); };
      if ("IntersectionObserver" in window) {
        const fo = new IntersectionObserver((es) => es.forEach((e) => {
          if (e.isIntersecting) { if (!flow.classList.contains("play")) play(); } else flow.classList.remove("play");
        }), { threshold: 0.4 });
        fo.observe(card);
        cleanups.push(() => fo.disconnect());
      } else play();
      replay?.addEventListener("click", play);
      cleanups.push(() => replay?.removeEventListener("click", play));
    }


    // original phone hero: tapes are placed relative to the phone's top inside the stage
    const hero = document.querySelector<HTMLElement>(".lv4 .hero");
    const ph3 = hero;
    const phone = ph3?.querySelector<HTMLElement>(".p3-phone");
    if (ph3 && phone) {
      const setPt = () => {
        let y = 0; let e: HTMLElement | null = phone;
        while (e && e !== hero) { y += e.offsetTop; e = e.offsetParent as HTMLElement | null; }
        ph3.style.setProperty("--pt", `${y}px`);
      };
      setPt();
      window.addEventListener("resize", setPt);
      window.addEventListener("load", setPt);
      document.fonts?.ready.then(setPt);
      cleanups.push(() => { window.removeEventListener("resize", setPt); window.removeEventListener("load", setPt); });
      ph3.querySelectorAll<HTMLElement>(".p3-trk").forEach((tr, i) => { tr.style.animationDelay = `${-i * 5.3}s`; });
    }

    // Sheet-over: as the page scrolls through the hero, the phone drifts down at 45% of the scroll speed,
    // so the next section rises over its lower part. Transform only; off for reduced motion.
    if (!reduce && hero && phone) {
      let raf = 0;
      const par = () => {
        raf = 0;
        const r = hero.getBoundingClientRect();
        const span = Math.max(1, r.height * 0.8);
        const p = Math.min(1, Math.max(0, -r.top / span));
        // v8: the lag is capped at a quarter of the phone's height, so the next section never covers more than that.
        const cap = phone.getBoundingClientRect().height * 0.25;
        hero.style.setProperty("--p3shift", `${Math.min(p * span * 0.45, cap).toFixed(1)}px`);
      };
      const onScroll = () => { if (!raf) raf = requestAnimationFrame(par); };
      par();
      window.addEventListener("scroll", onScroll, { passive: true });
      cleanups.push(() => { window.removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); });
    }

    const acc = document.getElementById("acc");
    const onToggle = (e: Event) => {
      const t = e.target as HTMLDetailsElement;
      if (t.open) acc?.querySelectorAll("details").forEach((d) => { if (d !== t) d.open = false; });
    };
    acc?.addEventListener("toggle", onToggle, true);
    cleanups.push(() => acc?.removeEventListener("toggle", onToggle, true));

    return () => cleanups.forEach((f) => f());
  }, []);
  return null;
}
