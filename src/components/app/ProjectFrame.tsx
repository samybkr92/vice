import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireUser } from "@/server/auth";
import { listJobs } from "@/server/jobs";
import { NotFound, getProject, isUsable, latestAnalysis, listFiles, listGuides, listModules, nextStepFor } from "@/server/repo";

export async function loadProject(id: string) {
  const user = await requireUser();
  try {
    const project = await getProject(user.id, id);
    const modules = await listModules(user.id, id);
    const files = await listFiles(user.id, id);
    const analyses = await Promise.all(modules.map(async (m) => ({ module: m, run: await latestAnalysis(user.id, m.id) })));
    const guides = await listGuides(user.id, id);
    const jobs = await listJobs(user.id, id);
    return { user, project, modules, files, analyses, guides, jobs };
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
}
export type ProjectData = Awaited<ReturnType<typeof loadProject>>;

type Step = 1 | 2 | 3 | 4 | 5;

export function ProjectFrame({ data, step, children }: { data: ProjectData; step: Step; children: React.ReactNode }) {
  const { project, modules, files, analyses, guides } = data;
  const base = `/app/projects/${project.id}`;
  const ready = guides.some((g) => g.status === "complete" || g.status === "complete_with_gaps");
  const state = { files: files.some(isUsable), analysis: analyses.some((a) => a.run?.approvedAt), generating: guides.length > 0, guide: ready };
  const next = nextStepFor(project.id, state);
  const tabs: [string, string, boolean][] = [
    ["Files", base, state.files],
    ["Analysis", `${base}/analysis`, state.analysis],
    ["Generate", `${base}/generate`, state.generating],
    ["Guides", `${base}/guides`, state.guide],
    ["Settings", `${base}/settings`, false],
  ];
  return (
    <main id="main" className="page-wrap">
      <PageHeader
        eyebrow={<><Link href="/app">Overview</Link> / {project.scope === "semester" ? "Semester" : "Module"}</>}
        title={project.name}
        description={project.scope === "semester" ? modules.map((m) => m.name).join(" · ") : modules[0]?.name}
        actions={step !== 5 && next.href !== (step === 1 ? base : step === 2 ? `${base}/analysis` : step === 3 ? `${base}/generate` : `${base}/guides`) ? <Link className="btn btn-primary" href={next.href}>{next.label} →</Link> : undefined}
      />
      {/* the steps are index cards pinned to the board, joined by a red string */}
      <nav aria-label="Project sections" className="steps-string">
        <ol>
          {tabs.map(([label, href, done], i) => (
            <li key={href}>
              <Link href={href} className={`step-card${step === i + 1 ? " is-current" : ""}${done ? " is-done" : ""}`} aria-current={step === i + 1 ? "page" : undefined}>
                <span className="step-pin" aria-hidden="true" />
                <span className="step-n" aria-hidden="true">{i < 4 ? `0${i + 1}` : "⚙"}</span>
                <span className="step-label">{label}</span>
                {done && <span className="step-stamp" aria-hidden="true">done</span>}
                {done && <span className="sr-only"> (done)</span>}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <div className="sheet subtab-body">{children}</div>
    </main>
  );
}
