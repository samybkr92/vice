import Link from "next/link";
import { requireUser } from "@/server/auth";
import { providerStatusFor } from "@/server/ai/provider";
import { all } from "@/server/db";
import { getUserPrefs, listProjects } from "@/server/repo";
import { PRESET_INFO, LANGUAGE_LABELS } from "@/lib/prefs";

export const metadata = { title: "Projects" };

export default async function Dashboard() {
  const user = await requireUser();
  const projects = await listProjects(user.id);
  const { prefs } = await getUserPrefs(user.id);
  const st = await providerStatusFor(user.id);
  const exams = await all<{ name: string; exam_date: string; project_id: string; project: string }>(
    "SELECT m.name, m.exam_date, m.project_id, p.name AS project FROM modules m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? AND m.exam_date >= CURRENT_DATE::text ORDER BY m.exam_date LIMIT 5", user.id);
  const recent = await all<{ id: string; type: string; status: string; updated_at: string; project_id: string; project: string }>(
    "SELECT j.id, j.type, j.status, j.updated_at, j.project_id, p.name AS project FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.user_id = ? ORDER BY j.updated_at DESC LIMIT 6", user.id);
  const guides = await all<{ id: string; version_no: number; status: string; module: string; created_at: string }>(
    "SELECT g.id, g.version_no, g.status, m.name AS module, g.created_at FROM guide_versions g JOIN modules m ON m.id = g.module_id WHERE g.user_id = ? AND g.status IN ('complete','complete_with_gaps') ORDER BY g.created_at DESC LIMIT 4", user.id);
  const days = (d: string) => Math.ceil((new Date(d + "T00:00:00").getTime() - Date.now()) / 864e5);
  const JOB: Record<string, string> = { ingest: "Read files", analyze: "Analysis", generate: "Guide generation" };
  return (
    <main id="main" className="wrap page">
      <div className="row spread" style={{ marginBottom: "1.5rem" }}>
        <div>
          <p className="eyebrow">Workspace</p>
          <h1 style={{ margin: 0 }}>Your projects</h1>
        </div>
        <Link className="btn btn-primary" href="/app/projects/new">New project</Link>
      </div>
      {!st.configured && (
        <p className="note note-warn">
          <strong>No model is set up.</strong> <Link href="/app/settings#ai">Add your own API key</Link> (Claude, Gemini, Kimi and others) or ask the operator to configure one. You can upload, review the inventory and get the full evidence analysis. Guides will contain the analysis, your real papers and source extracts, but no written explanations, solutions, drills or mock papers until a model is set up.
        </p>
      )}
      {st.id === "fixture" && <p className="note note-bad"><strong>Fixture provider active.</strong> Generated content is placeholder test data, not AI and not study material.</p>}

      {projects.length === 0 ? (
        <div className="empty">
          <h2>Start with one module</h2>
          <p>Create a project, drop in your lectures, TDs and past papers, and review what Study Grid finds before anything is generated.</p>
          <Link className="btn btn-primary" href="/app/projects/new">Create your first project</Link>
        </div>
      ) : (
        <div className="grid2">
          {projects.map((p) => (
            <Link key={p.id} href={`/app/projects/${p.id}`} className="card card-link">
              <div className="row spread"><h2 style={{ margin: 0 }}>{p.name}</h2><span className="pill pill-muted">{p.scope === "semester" ? `Semester · ${p.moduleCount} modules` : "Single module"}</span></div>
              <p className="small muted" style={{ margin: "0.5rem 0 0" }}>{p.fileCount} file(s) · {p.guideCount} guide version(s){p.nextExam ? ` · next exam in ${days(p.nextExam)} day(s)` : ""}</p>
              <p className="small" style={{ margin: "0.6rem 0 0", fontWeight: 600 }}>{p.fileCount === 0 ? "Upload files →" : p.guideCount === 0 ? "Continue setup →" : "Open →"}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="grid3" style={{ marginTop: "2rem" }}>
        <section className="card" aria-labelledby="up-h">
          <h3 id="up-h">Upcoming exams</h3>
          {exams.length ? <ul style={{ paddingLeft: "1.1rem", margin: 0 }}>{exams.map((e, i) => <li key={i}><Link href={`/app/projects/${e.project_id}`}>{e.name}</Link> — {e.exam_date} <span className="muted">({days(e.exam_date)} d)</span></li>)}</ul> : <p className="small muted">No exam dates set. Add them per module to get a dated study plan.</p>}
        </section>
        <section className="card" aria-labelledby="rg-h">
          <h3 id="rg-h">Recent guides</h3>
          {guides.length ? <ul style={{ paddingLeft: "1.1rem", margin: 0 }}>{guides.map((g) => <li key={g.id}><Link href={`/app/guides/${g.id}`}>{g.module} · v{g.version_no}</Link>{g.status === "complete_with_gaps" && <span className="muted small"> (with gaps)</span>}</li>)}</ul> : <p className="small muted">Guides you generate appear here.</p>}
        </section>
        <section className="card" aria-labelledby="ra-h">
          <h3 id="ra-h">Recent activity</h3>
          {recent.length ? <ul style={{ paddingLeft: "1.1rem", margin: 0 }} className="small">{recent.map((j) => <li key={j.id}><Link href={`/app/projects/${j.project_id}${j.type === "generate" ? "/generate" : j.type === "analyze" ? "/analysis" : ""}`}>{JOB[j.type]}</Link> in {j.project} — {j.status} <span className="muted">{j.updated_at.slice(0, 16).replace("T", " ")}</span></li>)}</ul> : <p className="small muted">Nothing yet.</p>}
        </section>
      </div>
      <section className="card" style={{ marginTop: "1rem" }} aria-labelledby="sp-h">
        <div className="row spread"><h3 id="sp-h" style={{ margin: 0 }}>Saved preferences</h3><Link className="btn btn-sm" href="/app/settings">Change</Link></div>
        <p className="small muted" style={{ margin: "0.5rem 0 0" }}>
          {PRESET_INFO[prefs.guide.preset].label} guide · {LANGUAGE_LABELS[prefs.language.primary]}{prefs.language.secondary !== "none" ? ` + ${LANGUAGE_LABELS[prefs.language.secondary]}` : ""} · {prefs.assessment.mockInterros} mock interros, {prefs.assessment.mockExams} mock exams · {prefs.visual.theme} theme. Model: {st.label}.
        </p>
      </section>
    </main>
  );
}
