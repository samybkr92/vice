import "server-only";
import type { GuideSection } from "@/lib/ast";
import { renderGuideDocument, type SourceRef } from "@/lib/render";
import { PRESET_INFO } from "@/lib/prefs";
import { getGuide, getModule, getProject, listGuides, listModules, listSections, type GuideVersion } from "./repo";

export function sourceRefs(guide: GuideVersion, linkable: boolean): Record<string, SourceRef> {
  return Object.fromEntries(Object.entries(guide.sources).map(([ref, s]) => [ref, { label: `${ref} · ${s.filename}${s.year ? ` (${s.year})` : ""}`, href: linkable ? `/api/files/${s.fileId}` : undefined }]));
}

export function providerLine(g: GuideVersion): string {
  return g.provider.realAI ? `Generated content by ${g.provider.label}` : g.provider.id === "fixture" ? "Fixture test data (not AI)" : "No model used: evidence analysis and source extracts only";
}

/** Standalone HTML for one module guide version. */
export function exportGuideHtml(userId: string, guideId: string): { html: string; filename: string } {
  const guide = getGuide(userId, guideId);
  const module = getModule(userId, guide.moduleId);
  const sections = listSections(userId, guideId).filter((s) => s.status !== "skipped" || s.notice);
  const html = renderGuideDocument(
    {
      title: module.name,
      subtitle: `${PRESET_INFO[guide.settings.guide.preset].label} study guide`,
      versionLabel: `Version ${guide.versionNo}`,
      generatedAt: (guide.completedAt ?? guide.createdAt).slice(0, 10),
      providerLabel: providerLine(guide),
      verificationSummary: guide.verification?.summary ?? "Not verified",
    },
    sections,
    { prefs: guide.settings, sources: sourceRefs(guide, false), forExport: true },
  );
  return { html, filename: `${module.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-v${guide.versionNo}.html` };
}

/**
 * Semester master book: assembled from the same stored sections as the module books, so the two
 * can never drift. Modules are kept separate, in project order; none is blended with another.
 */
export function exportMasterHtml(userId: string, projectId: string): { html: string; filename: string; missing: string[] } | null {
  const project = getProject(userId, projectId);
  const guides = listGuides(userId, projectId).filter((g) => g.status === "complete" || g.status === "complete_with_gaps");
  const all: GuideSection[] = [];
  const sources: Record<string, SourceRef> = {};
  const missing: string[] = [];
  let first: GuideVersion | null = null;
  const used: string[] = [];
  listModules(userId, projectId).forEach((m, i) => {
    const g = guides.find((x) => x.moduleId === m.id); // newest first
    if (!g) return void missing.push(m.name);
    first ??= g;
    used.push(`${m.name} v${g.versionNo}`);
    const prefix = `M${i + 1}`;
    // Re-namespace source refs so module citations stay distinct in one document.
    const remap = (json: string) => json.replace(/\[\[src:(F\d+)/g, `[[src:${prefix}$1`).replace(/"ref":"(F\d+)/g, `"ref":"${prefix}$1`);
    for (const [ref, s] of Object.entries(sourceRefs(g, false))) sources[prefix + ref] = { label: `${m.name} · ${s.label}` };
    for (const s of listSections(userId, g.id)) {
      if (s.status === "skipped" && !s.notice) continue;
      all.push({ ...s, key: `${prefix}-${s.key}`, title: `${m.name} — ${s.title}`, content: JSON.parse(remap(JSON.stringify(s.content))) });
    }
  });
  if (!first) return null;
  const base: GuideVersion = first;
  const html = renderGuideDocument(
    {
      title: project.name,
      subtitle: "Semester master book",
      versionLabel: "Master book",
      generatedAt: new Date().toISOString().slice(0, 10),
      providerLabel: providerLine(base),
      verificationSummary: "See each module book for its verification report",
      scopeNote: `Assembled from: ${used.join("; ")}.${missing.length ? ` Not yet generated and therefore absent: ${missing.join(", ")}.` : ""}`,
    },
    all,
    { prefs: base.settings, sources, forExport: true },
  );
  return { html, filename: `${project.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-master.html`, missing };
}
