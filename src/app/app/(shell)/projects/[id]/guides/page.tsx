import Link from "next/link";
import { KuboSay } from "@/components/shared/Kubo";
import { ProjectFrame, loadProject } from "@/components/app/ProjectFrame";
import { PRESET_INFO, LANGUAGE_LABELS } from "@/lib/prefs";

export const metadata = { title: "Guides" };

const STATUS: Record<string, [string, string]> = { queued: ["Queued", "pill-muted"], generating: ["Generating", "pill-accent"], complete: ["Verified", "pill-ok"], complete_with_gaps: ["Ready, with gaps", "pill-warn"], failed: ["Stopped", "pill-bad"], cancelled: ["Cancelled", "pill-warn"] };

export default async function GuidesPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadProject((await params).id);
  const { project, modules, guides } = data;
  const ready = (s: string) => s === "complete" || s === "complete_with_gaps";
  return (
    <ProjectFrame data={data} step={4}>
      <div className="stack">
        {!guides.length && (
          <div className="empty"><KuboSay mood="sleepy">No guide yet… wake me when it&apos;s generated.</KuboSay><h2>No guide yet</h2><p>Approve the analysis, choose your settings and generate.</p><Link className="btn btn-primary" href={`/app/projects/${project.id}/generate`}>Customise & generate</Link></div>
        )}
        {project.scope === "semester" && guides.some((g) => ready(g.status)) && (
          <section className="card" aria-labelledby="mb-h">
            <h2 id="mb-h">Semester master book</h2>
            <p className="small muted">Assembled on demand from the latest finished version of each module book, so it always matches them. Modules without a finished guide are listed as absent on its cover.</p>
            <div className="row">
              <a className="btn btn-primary" href={`/api/projects/${project.id}/master?view=1`} target="_blank" rel="noopener">Open master book</a>
              <a className="btn" href={`/api/projects/${project.id}/master`}>Download HTML</a>
            </div>
          </section>
        )}
        {modules.map((m) => {
          const mine = guides.filter((g) => g.moduleId === m.id);
          if (!mine.length) return project.scope === "semester" ? <p key={m.id} className="small muted">{m.name}: no guide generated yet.</p> : null;
          return (
            <section key={m.id} aria-labelledby={`g-${m.id}`}>
              <h2 id={`g-${m.id}`}>{m.name}</h2>
              <div className="grid2">
                {mine.map((g) => (
                  <article key={g.id} className="card">
                    <div className="row spread"><h3 style={{ margin: 0 }}>Version {g.versionNo}</h3><span className={`pill ${STATUS[g.status][1]}`}>{STATUS[g.status][0]}</span></div>
                    <p className="small muted" style={{ margin: "0.4rem 0" }}>
                      {g.createdAt.slice(0, 10)} · {PRESET_INFO[g.settings.guide.preset].label} · {LANGUAGE_LABELS[g.settings.language.primary]}{g.settings.language.secondary !== "none" ? ` + ${LANGUAGE_LABELS[g.settings.language.secondary]}` : ""} · {g.provider.label}
                    </p>
                    {g.verification && <p className="small" style={{ margin: "0 0 0.7rem" }}>Verification: {g.verification.summary}.</p>}
                    <div className="row">
                      {ready(g.status) ? (
                        <>
                          <Link className="btn btn-primary btn-sm" href={`/app/guides/${g.id}`}>Read</Link>
                          <Link className="btn btn-sm" href={`/app/guides/${g.id}/practice`}>Practice</Link>
                          <a className="btn btn-sm" href={`/api/guides/${g.id}/export`}>Download HTML</a>
                          <a className="btn btn-sm btn-ghost" href={`/api/guides/${g.id}/export?view=1`} target="_blank" rel="noopener">Print view</a>
                        </>
                      ) : (
                        <Link className="btn btn-sm" href={`/app/projects/${project.id}/generate`}>{g.status === "generating" || g.status === "queued" ? "View progress" : "Resume in processing centre"}</Link>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </ProjectFrame>
  );
}
