"use client";

import { useEffect } from "react";

/** Keeps <html> in step with the account's theme and motion preferences after client-side navigation. */
export function ApplyTheme({ theme, motionOff }: { theme: "system" | "light" | "dark"; motionOff: boolean }) {
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "system") delete el.dataset.theme;
    else el.dataset.theme = theme;
    if (motionOff) el.dataset.motion = "off";
    else delete el.dataset.motion;
  }, [theme, motionOff]);
  return null;
}
