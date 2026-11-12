"use client";

import { useMemo } from "react";
import { guideCss, themeCss } from "@/lib/guide-css";
import type { Prefs } from "@/lib/prefs";
import { renderSection } from "@/lib/render";
import { previewSection } from "@/lib/sample";

/** Live preview. The markup comes from the same trusted renderer the reader and the export use. */
export default function PrefsPreview({ prefs }: { prefs: Prefs }) {
  const { html, css } = useMemo(() => {
    const r = renderSection(previewSection(prefs), { prefs, sources: { F1: { label: "F1 · sample-course.pdf" } } });
    return { html: r.html, css: themeCss(prefs, ".pv") + guideCss };
  }, [prefs]);
  return (
    <div aria-label="Preview of the guide with these settings" role="region">
      <style>{css}</style>
      <div className="guide pv" data-theme={prefs.visual.theme === "system" ? undefined : prefs.visual.theme} style={{ background: "var(--g-bg)", padding: "1.25rem", borderRadius: 8, border: "1px solid var(--line)", maxHeight: "34rem", overflow: "auto" }} dangerouslySetInnerHTML={{ __html: html }} />
      <p className="hint">Sample content for preview only. It is not from your files.</p>
    </div>
  );
}
