"use client";

import { useEffect, useState } from "react";

type Theme = "dark" | "light";

/** Reads what layout.tsx's script already put on <html>, then lets the user flip it. Saved in localStorage as "handed-theme". */
function useTheme() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const choose = (t: Theme) => {
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("handed-theme", t);
    } catch {
      /* private mode: the choice just lasts for this visit */
    }
    setTheme(t);
  };
  return [theme, choose] as const;
}

/** Segmented Dark / Light control for the desktop rail. */
export function ThemeSwitch() {
  const [theme, choose] = useTheme();
  return (
    <div className="theme-switch" role="group" aria-label="Colour theme">
      <button type="button" aria-pressed={theme === "dark"} onClick={() => choose("dark")}>
        <span aria-hidden>☾</span> <span>Dark</span>
      </button>
      <button type="button" aria-pressed={theme === "light"} onClick={() => choose("light")}>
        <span aria-hidden>☀</span> <span>Light</span>
      </button>
    </div>
  );
}

/** One round button that flips the theme. For headers and mobile. */
export function ThemeButton() {
  const [theme, choose] = useTheme();
  const next: Theme = theme === "light" ? "dark" : "light";
  return (
    <button
      type="button"
      className="theme-btn"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => choose(next)}
    >
      <span aria-hidden>{theme === "light" ? "☾" : "☀"}</span>
    </button>
  );
}
