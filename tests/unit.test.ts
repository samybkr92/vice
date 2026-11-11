import { describe, expect, it } from "vitest";
import { contrastRatio, ensureReadable, inkFor } from "@/lib/contrast";
import { DEFAULT_PREFS, PREFS_VERSION, PrefsSchema, SECTION_KEYS, applyPrefsPatch, effectivePrefs, migratePrefs } from "@/lib/prefs";
import { renderGuideDocument, renderInline, renderSection } from "@/lib/render";
import { checkClaim, safeEval } from "@/lib/safe-eval";
import { themeCss } from "@/lib/guide-css";
import type { GuideSection } from "@/lib/ast";
import { SectionContentSchema } from "@/lib/ast";
import { previewSection } from "@/lib/sample";

const opts = { prefs: DEFAULT_PREFS, sources: { F1: { label: "F1 · course.pdf", href: "/api/files/abc" } } };
const section = (blocks: GuideSection["content"]["blocks"]): GuideSection => ({ key: "chapter:ch1", kind: "chapter", title: "T", position: 0, status: "ready", content: { blocks } });

describe("preferences", () => {
  it("defaults are valid and at the current version", () => {
    expect(PrefsSchema.parse(DEFAULT_PREFS).schemaVersion).toBe(PREFS_VERSION);
    expect(DEFAULT_PREFS.assessment.mockInterros).toBe(6);
    expect(DEFAULT_PREFS.assessment.mockExams).toBe(10);
    expect(DEFAULT_PREFS.guide.drillsPerChapter).toBe(20);
  });
  it("migrates a v1 payload", () => {
    const r = migratePrefs({ schemaVersion: 1, guide: { size: "long" }, visual: { dark: true }, sections: ["overview", "course", "exams"] });
    expect(r.migratedFrom).toBe(1);
    expect(r.prefs.guide.preset).toBe("detailed");
    expect(r.prefs.guide.explanationDepth).toBe(5);
    expect(r.prefs.visual.theme).toBe("dark");
    expect(r.prefs.sections.enabled.course).toBe(true);
    expect(r.prefs.sections.enabled.tds).toBe(false);
    expect(r.prefs.sections.order).toHaveLength(SECTION_KEYS.length);
  });
  it("never throws and drops invalid values leaf by leaf", () => {
    for (const bad of [null, 42, "x", [], { schemaVersion: 2, guide: "nope" }, { schemaVersion: 2, visual: { fontScale: 99, theme: "neon", fontFamily: "sans" } }]) {
      const r = migratePrefs(bad);
      expect(PrefsSchema.safeParse(r.prefs).success).toBe(true);
    }
    const r = migratePrefs({ schemaVersion: 2, visual: { fontScale: 99, theme: "neon", fontFamily: "sans" } });
    expect(r.prefs.visual.fontScale).toBe(1);
    expect(r.prefs.visual.theme).toBe("system");
    expect(r.prefs.visual.fontFamily).toBe("sans");
  });
  it("tolerates a newer schema version", () => {
    const r = migratePrefs({ schemaVersion: 9, guide: { preset: "short" }, somethingNew: true });
    expect(r.prefs.guide.preset).toBe("short");
    expect(r.notes.join(" ")).toMatch(/newer version/);
  });
  it("presets drive the granular values; custom keeps them", () => {
    expect(applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "short" } }).guide.drillsPerChapter).toBe(10);
    expect(applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "night-before" } }).guide.drillsPerChapter).toBe(0);
    const c = applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "custom", drillsPerChapter: 35 } });
    expect(c.guide.drillsPerChapter).toBe(35);
  });
  it("layers project overrides over account prefs", () => {
    const user = applyPrefsPatch(DEFAULT_PREFS, { language: { primary: "fr" }, visual: { theme: "dark" } });
    const eff = effectivePrefs(user, { language: { secondary: "ar" }, assessment: { mockExams: 4 } });
    expect(eff.language.primary).toBe("fr");
    expect(eff.language.secondary).toBe("ar");
    expect(eff.assessment.mockExams).toBe(4);
    expect(eff.visual.theme).toBe("dark");
  });
  it("a second language equal to the first is cleared", () => {
    expect(applyPrefsPatch(DEFAULT_PREFS, { language: { primary: "ar", secondary: "ar" } }).language.secondary).toBe("none");
  });
  it("custom palettes cannot silently break readability", () => {
    const notes: string[] = [];
    const p = applyPrefsPatch(DEFAULT_PREFS, { visual: { palette: "custom", accent: "#f5f5f0", background: "#ffffff" } });
    expect(contrastRatio(p.visual.accent, p.visual.background!)).toBeGreaterThanOrEqual(4.5);
    const mid = ensureReadable({ accent: "#c8391f", background: "#808080" });
    expect(mid.changed).toBe(true);
    expect(contrastRatio(inkFor(mid.background!), mid.background!)).toBeGreaterThanOrEqual(7);
    expect(notes).toEqual([]);
  });
  it("settings change the rendered artifact", () => {
    const a = themeCss(DEFAULT_PREFS, ":root");
    const b = themeCss(applyPrefsPatch(DEFAULT_PREFS, { visual: { fontFamily: "mono", fontScale: 1.3, density: "compact", contentWidth: "wide", cardShape: "sharp" } }), ":root");
    expect(a).not.toBe(b);
    expect(b).toContain("--g-scale:1.3");
    expect(b).toContain("58rem");
    const short = renderSection(previewSection(applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "short" } })), opts).html;
    const full = renderSection(previewSection(applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "detailed" } })), opts).html;
    expect(full.length).toBeGreaterThan(short.length);
  });
});

describe("safe rendering", () => {
  const hostile = `<script>alert(1)</script><img src=x onerror=alert(1)> "quoted" 'single' </p><iframe src="javascript:alert(1)">`;
  it("escapes hostile strings everywhere", () => {
    const html = renderSection(
      section([
        { t: "h", level: 2, text: hostile },
        { t: "p", text: hostile + " **" + hostile + "** `" + hostile + "`" },
        { t: "callout", kind: "note", title: hostile, text: hostile },
        { t: "list", items: [hostile] },
        { t: "code", lang: `x" onmouseover="alert(1)`, code: hostile },
        { t: "table", caption: hostile, head: [hostile], rows: [[hostile]] },
        { t: "quote", text: hostile, ref: `F1:p1"><script>` },
        { t: "diagram", kind: "flow", title: hostile, alt: hostile, nodes: [{ id: "a", label: hostile }, { id: "b", label: "</text><script>x</script>" }], edges: [{ from: "a", to: "b", label: hostile }] },
        { t: "problem", id: hostile, label: hostile, statement: [{ t: "p", text: hostile }], hint: hostile, solution: [{ t: "p", text: hostile }], markingScheme: [{ step: hostile, marks: 1 }], provenance: { origin: "generated", inspiredBy: hostile } },
      ]),
      opts,
    ).html;
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<iframe/i);
    // no tag carries an event-handler attribute (attribute values are stripped before checking)
    expect(html.replace(/="[^"]*"/g, "")).not.toMatch(/<[^>]*\son\w+/i);
    expect(html).not.toMatch(/javascript:alert\(1\)"/);
    expect(html).toContain("&lt;script&gt;");
  });
  it("never turns model text into links; only known source refs link, and only in-app", () => {
    const html = renderInline("see [click](javascript:alert(1)) and <a href='x'>y</a> [[src:F1:p3]] [[src:F9:p1]]", opts);
    expect(html).not.toContain("<a href='x'");
    expect((html.match(/<a /g) ?? []).length).toBe(1);
    expect(html).toContain('href="/api/files/abc"');
    expect(html).toContain("unmatched source");
    expect(renderInline("[[src:F1:p3]]", { ...opts, forExport: true })).not.toContain("<a ");
  });
  it("math renders as MathML and bad TeX degrades to escaped text", () => {
    expect(renderInline("$a^2$", opts)).toContain("<math");
    const bad = renderInline("$\\frac{<script>$", opts);
    expect(bad).not.toContain("<script>");
    const trust = renderSection(section([{ t: "math", tex: "\\href{javascript:alert(1)}{x}" }]), opts).html;
    expect(trust).not.toMatch(/href="javascript/);
  });
  it("marks Arabic right-to-left and keeps code/math left-to-right", () => {
    const html = renderSection(section([{ t: "callout", kind: "arabic", text: "مرحبا `x = 1` و $a+b$" }]), opts).html;
    expect(html).toContain('dir="rtl" lang="ar"');
    expect(html).toContain('<code dir="ltr">');
    expect(html).toContain('class="math-inline" dir="ltr"');
  });
  it("section toggles and display options affect output", () => {
    const blocks: GuideSection["content"]["blocks"] = [
      { t: "diagram", kind: "bars", title: "D", alt: "Described", bars: [{ label: "a", value: 1 }] },
      { t: "problem", id: "p1", label: "P1", statement: [{ t: "p", text: "s" }], hint: "h", solution: [{ t: "p", text: "sol" }], markingScheme: [{ step: "st", marks: 1 }], provenance: { origin: "source", ref: "F1:p2", solution: "source-correction" } },
    ];
    const on = renderSection(section(blocks), opts).html;
    expect(on).toContain("<svg");
    expect(on).toContain("From your files");
    expect(on).toContain("from the supplied correction");
    expect(on).toContain('class="hint"');
    const off = renderSection(section(blocks), { ...opts, prefs: applyPrefsPatch(DEFAULT_PREFS, { sections: { enabled: { ...DEFAULT_PREFS.sections.enabled, diagrams: false } }, assessment: { hints: false, showMarkingScheme: false, answerReveal: "always-visible" } }) }).html;
    expect(off).not.toContain("<svg");
    expect(off).toContain("Described");
    expect(off).not.toContain('class="hint"');
    expect(off).not.toContain("Marking scheme");
    expect(off).toContain('<details class="solution" open>');
  });
  it("labels generated and fixture content distinctly from source content", () => {
    const mk = (origin: "generated" | "fixture") => renderSection(section([{ t: "problem", id: "x", label: "X", statement: [{ t: "p", text: "s" }], solution: [], provenance: { origin } }]), opts).html;
    expect(mk("generated")).toContain("Generated practice");
    expect(mk("fixture")).toContain("not AI");
  });
  it("exported document is script-free, carries a CSP, and every ToC anchor resolves", () => {
    const s1 = previewSection(DEFAULT_PREFS);
    const html = renderGuideDocument({ title: "<b>T</b>", subtitle: "s", versionLabel: "v1", generatedAt: "2026-01-01", providerLabel: "p", verificationSummary: "ok" }, [s1, { ...s1, key: "tips", kind: "tips", title: "Tips" }], opts);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("&lt;b&gt;T&lt;/b&gt;");
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const hrefs = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(2);
    for (const h of hrefs) expect(ids.has(h), `anchor #${h}`).toBe(true);
    expect(new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])).size).toBe([...html.matchAll(/\sid="([^"]+)"/g)].length);
  });
  it("rejects content that is not in the schema (raw html blocks, unknown types)", () => {
    expect(SectionContentSchema.safeParse({ blocks: [{ t: "html", html: "<script>" }] }).success).toBe(false);
    expect(SectionContentSchema.safeParse({ blocks: [{ t: "p", text: "ok" }] }).success).toBe(true);
  });
  it("renders a 400-block section quickly", () => {
    const big = section(Array.from({ length: 400 }, (_, i) => ({ t: "p" as const, text: `Paragraph ${i} with $x_${i}$ and **bold** text.` })));
    const t = performance.now();
    renderSection(big, opts);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe("safe arithmetic", () => {
  it("evaluates arithmetic and functions", () => {
    expect(safeEval("2 + 3 * 4")).toBe(14);
    expect(safeEval("-2^2")).toBe(-4);
    expect(safeEval("sqrt(16) + comb(5,2) + fact(4)")).toBe(38);
    expect(checkClaim("1000/8", 125)).toBe("verified");
    expect(checkClaim("2*3", 7)).toBe("failed");
  });
  it("cannot reach JavaScript", () => {
    for (const expr of ["process.exit(1)", "constructor", "a=1", "globalThis", "(()=>1)()", "require('fs')", "1;2"]) expect(checkClaim(expr, 1)).toBe("unverified");
  });
});
