import Link from "next/link";
import { deleteProjectAction, startAnalysisAction } from "@/app/actions";
import { ActionButton } from "@/components/ActionButton";
import { InventoryTable } from "@/components/InventoryTable";
import { JobPanel } from "@/components/JobPanel";
import { ModuleDates } from "@/components/ModuleDates";
import { ProjectFrame, loadProject } from "@/components/ProjectFrame";
import { UploadZone } from "@/components/UploadZone";
import { config } from "@/server/config";
import { FILE_KINDS, KIND_LABELS, coverageMatrix } from "@/server/inventory";
import { isUsable } from "@/server/repo";

export const maxDuration = 300; // server actions on this page start background jobs that finish in after()
export const metadata = { title: "Files & inventory" };

export default async function ProjectFiles({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadProject((await params).id);
  const { project, modules, files, jobs } = data;
  const active = jobs.filter((j) => j.type === "ingest" && (j.status === "queued" || j.status === "running"));
  const failed = jobs.find((j) => j.type === "ingest" && j.status === "failed");
  const coverage = coverageMatrix(modules, files.map((f) => ({ id: f.id, moduleId: f.moduleId, kind: f.kind, year: f.year, series: f.series, usable: isUsable(f) })));
  const reading = files.some((f) => f.status === "pending" || f.status === "processing");
  const unassigned = modules.length > 1 ? files.filter((f) => isUsable(f) && !f.moduleId).length : 0;
  const setAside = files.filter((f) => f.excluded);
  const analysisJob = jobs.find((j) => j.type === "analyze" && (j.status === "queued" || j.status === "running"));
  return (
    <ProjectFrame data={data} step={1}>
      <div className="stack">
        <UploadZone projectId={project.id} maxMb={Math.round(config.maxUploadBytes / 1048576)} />
        {active.slice(0, 1).map((j) => <JobPanel key={j.id} jobId={j.id} initial={j} label={`Reading uploaded files${active.length > 1 ? ` (${active.length} batches queued)` : ""}`} />)}
        {!active.length && failed && <JobPanel jobId={failed.id} initial={failed} />}

        <section aria-labelledby="inv-h">
          <div className="row spread"><h2 id="inv-h">Inventory</h2><span className="small muted">{files.length} file(s) · {files.filter(isUsable).length} included · {setAside.length} set aside</span></div>
          <InventoryTable
            files={files.map(({ storageKey: _s, sha256: _h, mime: _m, projectId: _p, createdAt: _c, duplicateOf: _d, ...f }) => f)}
            modules={modules.map((m) => ({ id: m.id, name: m.name }))}
            kinds={FILE_KINDS.map((k) => [k, KIND_LABELS[k]])}
          />
          {setAside.length > 0 && <p className="small muted" style={{ marginTop: "0.6rem" }}>Files set aside (duplicates, unreadable scans, anything you excluded) are kept but not used. Tick “Included” to bring a readable one back.</p>}
        </section>

        {files.length > 0 && (
          <section aria-labelledby="cov-h">
            <h2 id="cov-h">Coverage</h2>
            <div className="table-scroll">
              <table className="data">
                <thead><tr><th scope="col">Module</th>{FILE_KINDS.filter((k) => k !== "other").map((k) => <th key={k} scope="col" className="num">{KIND_LABELS[k].split(" / ")[0]}</th>)}<th scope="col">Exam years</th><th scope="col">What is missing</th></tr></thead>
                <tbody>
                  {coverage.map((row) => {
                    const m = modules.find((x) => x.id === row.moduleId)!;
                    return (
                      <tr key={row.moduleId}>
                        <th scope="row" style={{ font: "600 0.9rem var(--sans)", letterSpacing: 0, textTransform: "none", color: "var(--ink)" }}>{m.name}</th>
                        {FILE_KINDS.filter((k) => k !== "other").map((k) => <td key={k} className="num" style={row.counts[k] === 0 ? { color: "var(--muted)" } : { fontWeight: 700 }}>{row.counts[k]}</td>)}
                        <td className="small">{row.examYears.join(", ") || "–"}</td>
                        <td className="small">
                          {row.missing.length ? <ul style={{ margin: 0, paddingLeft: "1rem" }}>{row.missing.map((x, i) => <li key={i} style={{ color: x.level === "blocker" ? "var(--bad)" : x.level === "gap" ? "var(--warn)" : "var(--muted)" }}>{x.text}</li>)}</ul> : "Nothing obvious."}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="card" aria-labelledby="md-h">
          <h3 id="md-h">Exam dates</h3>
          <ModuleDates modules={modules.map((m) => ({ id: m.id, name: m.name, examDate: m.examDate }))} />
        </section>

        <section className="card" aria-labelledby="next-h">
          <h3 id="next-h">Approve the inventory and analyse</h3>
          <p className="small muted">The analysis reads every included TD, interro, exam and TP question in full, module by module. It does not call a paid model unless one is configured, and it never changes your files.</p>
          {unassigned > 0 && <p className="note note-warn">{unassigned} included file(s) are not assigned to a module. Assign or exclude them first.</p>}
          {analysisJob ? <JobPanel jobId={analysisJob.id} initial={analysisJob} /> : (
            <div className="row">
              <ActionButton action={startAnalysisAction.bind(null, project.id)} disabled={reading || !files.some(isUsable) || unassigned > 0} onDone={`/app/projects/${project.id}/analysis`}>
                {data.analyses.some((a) => a.run) ? "Re-run analysis with current files" : "Inventory looks right — run analysis"}
              </ActionButton>
              {data.analyses.some((a) => a.run) && <Link className="btn" href={`/app/projects/${project.id}/analysis`}>View current analysis</Link>}
            </div>
          )}
        </section>

        <details>
          <summary className="small muted" style={{ cursor: "pointer" }}>Delete this project</summary>
          <p className="small muted" style={{ marginTop: "0.5rem" }}>Deletes the uploaded originals, extracted text, analyses, guides and progress for this project. This cannot be undone.</p>
          <ActionButton className="btn btn-danger btn-sm" action={deleteProjectAction.bind(null, project.id)} confirmText={`Delete "${project.name}" and everything in it? This cannot be undone.`}>Delete project</ActionButton>
        </details>
      </div>
    </ProjectFrame>
  );
}
