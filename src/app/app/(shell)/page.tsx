import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { KuboSay } from "@/components/shared/Kubo";
import { providerStatusFor } from "@/server/ai/provider";
import { requireUser } from "@/server/auth";
import { all } from "@/server/db";
import { listProjects, nextStepFor, projectSteps } from "@/server/repo";

export const metadata = { title: "Overview" };

const days = (d: string) => Math.ceil((new Date(d + "T00:00:00").getTime() - Date.now()) / 864e5);
const STEPS = ["Files", "Analysis", "Generate", "Guide"] as const;

/** Steps-done ring. Purely presentational; the list below carries the same information for screen readers. */
function Ring({ value, total }: { value: number; total: number }) {
  const r = 17, c = 2 * Math.PI * r, f = total ? value / total : 0;
  return (
    <svg className="ring" viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
      <circle cx="22" cy="22" r={r} className="ring-bg" />
      <circle cx="22" cy="22" r={r} className="ring-fg" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 22 22)" />
      <text x="22" y="26" textAnchor="middle">{Math.round(f * 100)}</text>
    </svg>
  );
}

export default async function Dashboard() {
  const user = await requireUser();
  const [projects, steps, st] = await Promise.all([listProjects(user.id), projectSteps(user.id), providerStatusFor(user.id)]);
  const exams = await all<{ name: string; exam_date: string; project_id: string }>(
    "SELECT m.name, m.exam_date, m.project_id FROM modules m WHERE m.user_id = ? AND m.exam_date >= CURRENT_DATE::text ORDER BY m.exam_date LIMIT 5", user.id);
  const guides = await all<{ id: string; version_no: number; status: string; module: string; created_at: string }>(
    "SELECT g.id, g.version_no, g.status, m.name AS module, g.created_at FROM guide_versions g JOIN modules m ON m.id = g.module_id WHERE g.user_id = ? AND g.status IN ('complete','complete_with_gaps') ORDER BY g.seq DESC LIMIT 5", user.id);
  const first = user.name.split(" ")[0];
  const readyCount = projects.reduce((n, p) => n + p.guideCount, 0);
  const modelOk = st.configured && st.id !== "fixture";
  return (
    <main id="main" className="page-wrap">
      <PageHeader eyebrow="Overview" title={<>Welcome back, <span className="hl">{first}</span></>} description="Pick up where you left off, or start a new module." actions={<Link className="btn btn-primary" href="/app/projects/new">New project</Link>} />
      <div className="dash-kubo">
        <KuboSay mood={exams[0] && days(exams[0].exam_date) <= 3 ? "study" : readyCount > 0 ? "cheer" : projects.length ? "happy" : "wave"}>
          {exams[0] && days(exams[0].exam_date) <= 3 ? `${exams[0].name} in ${days(exams[0].exam_date)} day${days(exams[0].exam_date) === 1 ? "" : "s"}. Mock exam, then sleep. Deal?` : readyCount > 0 ? "Your guide is ready. Go read it, I'll guard the coffee." : projects.length ? "Next step's below. One thing at a time." : "Hoo's ready to study? Let's set up your first module."}
        </KuboSay>
      </div>

      <div className="corkboard">
      {exams[0] && (
        <section className="countdown" aria-label="Next exam">
          <div><p className="label">Next exam</p><h2>{exams[0].name}</h2><p className="muted small" style={{ margin: 0 }}>{exams[0].exam_date}</p></div>
          <div className="countdown-num"><strong>{Math.max(0, days(exams[0].exam_date))}</strong><span>{days(exams[0].exam_date) === 1 ? "day left" : "days left"}</span></div>
          <Link className="btn btn-accent" href={`/app/projects/${exams[0].project_id}`}>Open module →</Link>
        </section>
      )}

      <div className="stats" role="list">
        <div className="stat" role="listitem"><span className="label">Projects</span><strong>{projects.length}</strong></div>
        <div className="stat" role="listitem"><span className="label">Guides ready</span><strong>{readyCount}</strong></div>
        <div className="stat" role="listitem"><span className="label">Next exam</span><strong>{exams[0] ? `${days(exams[0].exam_date)} d` : "–"}</strong><small>{exams[0] ? exams[0].name : "No date set"}</small></div>
        <Link href="/app/settings/ai" className="stat stat-link" role="listitem"><span className="label">AI model</span><strong style={{ fontSize: "1.05rem" }}>{st.configured ? st.label : "Not set up"}</strong><small>{modelOk ? "Change" : "Set up"} →</small></Link>
      </div>
      </div>

      {!modelOk && (
        <p className={`note ${st.id === "fixture" ? "note-bad" : "note-warn"}`}>
          {st.id === "fixture" ? <><strong>Fixture provider active.</strong> Generated content is placeholder test data, not AI.</> : <><strong>No model is set up.</strong> <Link href="/app/settings/ai">Add your own API key</Link> (Claude, Gemini, Kimi and others) or ask the operator to configure one. Without it, guides contain the evidence analysis, your real papers and source extracts, but no written explanations, solutions, drills or mock papers.</>}
        </p>
      )}

      <section aria-labelledby="proj-h" style={{ marginTop: "2rem" }}>
        <div className="row spread"><h2 id="proj-h">Projects</h2></div>
        {projects.length === 0 ? (
          <div className="empty">
            <KuboSay mood="wave">Hoo! Start with the module that scares you most.</KuboSay>
            <h3>Start with one module</h3>
            <p>Create a project, drop in your lectures, TDs and past papers, and review what Vice finds before anything is generated.</p>
            <Link className="btn btn-primary" href="/app/projects/new">Create your first project</Link>
          </div>
        ) : (
          <div className="grid2">
            {projects.map((p) => {
              const s = steps.get(p.id)!;
              const done = [s.files, s.analysis, s.generating, s.guide];
              const next = nextStepFor(p.id, s);
              return (
                <article key={p.id} className="card project-card folder">
                  <div className="row spread" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                    <Ring value={done.filter(Boolean).length} total={4} />
                    <h3 style={{ margin: 0, flex: 1 }}><Link href={`/app/projects/${p.id}`} className="stretched">{p.name}</Link></h3>
                    <span className="pill pill-muted">{p.scope === "semester" ? `Semester · ${p.moduleCount}` : "Module"}</span>
                  </div>
                  <ol className="mini-steps" aria-label="Progress">
                    {STEPS.map((l, i) => <li key={l} className={done[i] ? "done" : done.findIndex((d) => !d) === i ? "now" : ""}><span className="sr-only">{done[i] ? "Done: " : ""}</span>{l}</li>)}
                  </ol>
                  <p className="small muted" style={{ margin: 0 }}>{p.fileCount} file(s) · {p.guideCount} guide version(s){p.nextExam ? ` · exam in ${days(p.nextExam)} d` : ""}</p>
                  <p className="project-next">{next.label} →</p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {(exams.length > 0 || guides.length > 0) && (
        <div className="grid2" style={{ marginTop: "2rem" }}>
          <section className="card index-card" aria-labelledby="up-h">
            <h3 id="up-h">Upcoming exams</h3>
            {exams.length ? <ul className="plain">{exams.map((e, i) => <li key={i} className="row spread"><Link href={`/app/projects/${e.project_id}`}>{e.name}</Link><span className="muted small">{e.exam_date} · {days(e.exam_date)} d</span></li>)}</ul> : <p className="small muted">No exam dates set. Add them in a project&apos;s Settings to get a dated study plan.</p>}
          </section>
          <section className="card index-card ic-2" aria-labelledby="rg-h">
            <h3 id="rg-h">Recent guides</h3>
            {guides.length ? <ul className="plain">{guides.map((g) => <li key={g.id} className="row spread"><Link href={`/app/guides/${g.id}`}>{g.module} · v{g.version_no}</Link><span className="muted small">{g.created_at.slice(0, 10)}{g.status === "complete_with_gaps" ? " · with gaps" : ""}</span></li>)}</ul> : <p className="small muted">Guides you generate appear here.</p>}
          </section>
        </div>
      )}
    </main>
  );
}
