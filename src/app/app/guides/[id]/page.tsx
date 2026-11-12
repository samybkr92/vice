import Link from "next/link";
import { Reader } from "@/components/reader/Reader";
import { PART_OF_KIND } from "@/lib/ast";
import { guideCss, themeCss } from "@/lib/guide-css";
import { PRESET_INFO, isRtl } from "@/lib/prefs";
import { readMinutes, renderSection } from "@/lib/render";
import { providerLine } from "@/server/export";
import { loadGuide } from "@/server/reader";
import { getProgress, getSection, sectionIndex } from "@/server/repo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { module } = await loadGuide((await params).id);
  return { title: module.name };
}

export default async function GuidePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string; q?: string }> }) {
  const { id } = await params;
  const { s, q } = await searchParams;
  const { user, guide, module, prefs, userPrefs, sources } = await loadGuide(id);
  const index = await sectionIndex(user.id, id);
  const progress = await getProgress(user.id, id);
  if (!index.length)
    return (
      <main id="main" className="wrap narrow page">
        <h1>{module.name}</h1>
        <p className="note note-warn">This guide version has no content yet ({guide.status}).</p>
        <Link className="btn btn-primary" href={`/app/projects/${guide.projectId}/generate`}>Open the processing centre</Link>
      </main>
    );
  const key = index.some((x) => x.key === s) ? s! : index.some((x) => x.key === progress.data.lastSection) && !s ? progress.data.lastSection! : index[0].key;
  // Only the current section is rendered, so very large guides stay fast to open and navigate.
  const section = (await getSection(user.id, id, key))!;
  const rendered = renderSection(section, { prefs, sources });
  const i = index.findIndex((x) => x.key === key);
  const disclosure = PRESET_INFO[guide.settings.guide.preset].disclosure;
  return (
    <>
      <style>{themeCss(prefs, ".guide") + guideCss}</style>
      <Reader
        guideId={id}
        projectId={guide.projectId}
        title={module.name}
        meta={`Version ${guide.versionNo} · ${PRESET_INFO[guide.settings.guide.preset].label} · ${providerLine(guide)}`}
        toc={index.map((x) => ({ key: x.key, title: x.title, part: PART_OF_KIND[x.kind], status: x.status }))}
        current={{ key, title: section.title, html: rendered.html, minutes: readMinutes(rendered.words), headings: rendered.headings.filter((h) => h.level <= prefs.organization.tocDepth + 1) }}
        prev={i > 0 ? index[i - 1] : null}
        next={i < index.length - 1 ? index[i + 1] : null}
        progress={progress}
        verification={guide.verification}
        disclosure={disclosure ? `${PRESET_INFO[guide.settings.guide.preset].label} mode. ${disclosure}` : null}
        query={q?.slice(0, 80) ?? ""}
        theme={prefs.visual.theme}
        fontScale={prefs.visual.fontScale}
        focusDefault={prefs.reading.focusMode}
        showReadTime={prefs.organization.showReadTime}
        rtl={isRtl(guide.settings.language.primary)}
        lang={guide.settings.language.primary}
        prefsRevision={userPrefs.revision}
        userPrefs={userPrefs.prefs}
      />
    </>
  );
}
