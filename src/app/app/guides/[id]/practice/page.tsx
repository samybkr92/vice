import Link from "next/link";
import { Practice } from "@/components/reader/Practice";
import { problemsOf } from "@/lib/ast";
import { guideCss, themeCss } from "@/lib/guide-css";
import { renderProblemParts } from "@/lib/render";
import { loadGuide } from "@/server/reader";
import { getSection, listAttempts, listSections } from "@/server/repo";

export const metadata = { title: "Practice" };

const GROUPS: [string, string[]][] = [["Mock exams (generated)", ["mock-exam"]], ["Mock interros (generated)", ["mock-interro"]], ["Real exams", ["exam-real"]], ["Real interros", ["interro-real"]], ["Drill banks (generated)", ["drills"]], ["TDs", ["td"]], ["Diagnostic", ["cram"]]];

export default async function PracticePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }> }) {
  const { id } = await params;
  const { s } = await searchParams;
  const { user, guide, module, prefs, sources } = await loadGuide(id);
  const css = <style>{themeCss(prefs, ".guide") + guideCss}</style>;
  const attempts = await listAttempts(user.id, id);

  if (s) {
    const section = await getSection(user.id, id, s);
    const parts = section ? renderProblemParts(section, { prefs, sources }) : [];
    if (!section || !parts.length)
      return <main id="main" className="wrap narrow page"><h1>Nothing to practise here</h1><p className="muted">This section has no questions.</p><Link className="btn btn-primary" href={`/app/guides/${id}/practice`}>Back to practice</Link></main>;
    const generated = problemsOf(section.content).some((p) => p.provenance.origin !== "source");
    return (
      <>
        {css}
        <main id="main" className="reader-main guide" data-theme={prefs.visual.theme === "system" ? undefined : prefs.visual.theme} style={{ minHeight: "100dvh" }}>
          <div className="reader-col">
            <p className="eyebrow"><Link href={`/app/guides/${id}/practice`}>Practice</Link> · {module.name}</p>
            <h1 dir="auto">{section.title}</h1>
            <Practice guideId={id} sectionKey={s} title={section.title} problems={parts} durationMin={section.content.paper?.durationMin ?? null} timedDefault={prefs.assessment.timed} reveal={prefs.assessment.answerReveal} strictness={prefs.assessment.gradingStrictness} generated={generated} />
          </div>
        </main>
      </>
    );
  }

  const sections = (await listSections(user.id, id)).filter((x) => problemsOf(x.content).length > 0);
  const best = (key: string) => attempts.filter((a) => a.sectionKey === key && a.score != null);
  return (
    <main id="main" className="wrap page">
      <p className="eyebrow"><Link href={`/app/guides/${id}`}>{module.name} · v{guide.versionNo}</Link></p>
      <h1>Practice</h1>
      <p className="muted">Pick a paper, work it under time or at your own pace, then mark yourself against the full solution. Generated papers are labelled; real papers come from your files.</p>
      {!sections.length && <div className="empty"><p>This guide version has no practice questions. Papers and drills need either uploaded TDs/exams or a configured model.</p><Link className="btn btn-primary" href={`/app/guides/${id}`}>Back to the guide</Link></div>}
      {GROUPS.map(([label, kinds]) => {
        const mine = sections.filter((x) => kinds.includes(x.kind));
        if (!mine.length) return null;
        return (
          <section key={label} style={{ marginTop: "1.5rem" }} aria-label={label}>
            <h2>{label}</h2>
            <div className="grid3">
              {mine.map((x) => {
                const a = best(x.key);
                const last = a[0];
                const n = problemsOf(x.content).length;
                return (
                  <Link key={x.key} className="card card-link" href={`/app/guides/${id}/practice?s=${encodeURIComponent(x.key)}`}>
                    <strong>{x.title}</strong>
                    <span className="small muted" style={{ display: "block", marginTop: "0.3rem" }}>{n} question(s){x.content.paper?.durationMin ? ` · ${x.content.paper.durationMin} min` : ""}{x.content.paper?.totalMarks ? ` · ${x.content.paper.totalMarks} marks` : ""}</span>
                    <span className="small" style={{ display: "block", marginTop: "0.3rem" }}>{last ? `Last: ${last.score}/${last.maxScore} · ${a.length} attempt(s)` : "Not attempted"}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
      {attempts.length > 0 && (
        <section style={{ marginTop: "2rem" }} aria-labelledby="ah-h">
          <h2 id="ah-h">Attempt history</h2>
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th scope="col">When</th><th scope="col">Paper</th><th scope="col">Mode</th><th scope="col" className="num">Time</th><th scope="col" className="num">Self-marked score</th></tr></thead>
              <tbody>
                {attempts.slice(0, 30).map((a) => (
                  <tr key={a.id}><td>{a.startedAt.slice(0, 16).replace("T", " ")}</td><td>{sections.find((x) => x.key === a.sectionKey)?.title ?? a.sectionKey}</td><td>{a.timed ? "Timed" : "Untimed"}</td><td className="num">{a.durationS != null ? `${Math.round(a.durationS / 60)} min` : "–"}</td><td className="num">{a.score} / {a.maxScore}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
