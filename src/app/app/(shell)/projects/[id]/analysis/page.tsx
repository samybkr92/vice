import Link from "next/link";
import { AnalysisEditor } from "@/components/app/AnalysisEditor";
import { JobPanel } from "@/components/app/JobPanel";
import { ProjectFrame, loadProject } from "@/components/app/ProjectFrame";

export const maxDuration = 300; // server actions on this page start background jobs that finish in after()
export const metadata = { title: "Evidence analysis" };

export default async function AnalysisPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const data = await loadProject((await params).id);
  const { project, analyses, jobs } = data;
  const job = jobs.find((j) => j.type === "analyze" && (j.status === "queued" || j.status === "running")) ?? jobs.find((j) => j.type === "analyze" && j.status === "failed" && !analyses.some((a) => a.run));
  const wanted = (await searchParams).m;
  const current = analyses.find((a) => a.module.id === wanted) ?? analyses.find((a) => a.run) ?? analyses[0];
  const base = `/app/projects/${project.id}`;
  return (
    <ProjectFrame data={data} step={2}>
      <div className="stack">
        {job && <JobPanel jobId={job.id} initial={job} />}
        {!analyses.some((a) => a.run) && !job && (
          <div className="empty">
            <h2>No analysis yet</h2>
            <p>Approve the inventory on the Files step to run the evidence analysis.</p>
            <Link className="btn btn-primary" href={base}>Go to files</Link>
          </div>
        )}
        {analyses.length > 1 && analyses.some((a) => a.run) && (
          <nav aria-label="Modules" className="row">
            {analyses.map((a) => (
              <Link key={a.module.id} href={`${base}/analysis?m=${a.module.id}`} className={`btn btn-sm ${a.module.id === current.module.id ? "btn-primary" : ""}`} aria-current={a.module.id === current.module.id ? "page" : undefined}>
                {a.module.name} {a.run?.approvedAt ? "✓" : a.run ? "" : "(no files)"}
              </Link>
            ))}
          </nav>
        )}
        {current?.run && (
          <>
            <div className="row spread">
              <h2 style={{ margin: 0 }}>{current.module.name}</h2>
              <span className="small muted">Analysed {current.run.createdAt.slice(0, 16).replace("T", " ")}{current.run.result.edited ? " · edited by you" : ""}. Evidence is never shared between modules.</span>
            </div>
            <AnalysisEditor key={current.run.id + (current.run.approvedAt ?? "") + JSON.stringify(current.run.result.topics.map((t) => [t.key, t.priority, t.title, t.questionCount]))} analysisId={current.run.id} result={current.run.result} approvedAt={current.run.approvedAt} moduleName={current.module.name} />
            {current.run.approvedAt && <p><Link className="btn btn-accent" href={`${base}/generate`}>Continue to customise & generate →</Link></p>}
          </>
        )}
        {current && !current.run && analyses.some((a) => a.run) && <p className="note note-warn">{current.module.name} has no readable files assigned, so there is nothing to analyse. Upload or assign files, then re-run the analysis.</p>}
      </div>
    </ProjectFrame>
  );
}
