import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { listJobs } from "@/server/jobs";
import { NotFound, getProject, isUsable, latestAnalysis, listFiles, listGuides, listModules } from "@/server/repo";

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

export function ProjectFrame({ data, step, children }: { data: ProjectData; step: 1 | 2 | 3 | 4; children: React.ReactNode }) {
  const { project, files, analyses, guides } = data;
  const base = `/app/projects/${project.id}`;
  const done = [files.some(isUsable), analyses.some((a) => a.run?.approvedAt), guides.length > 0, guides.some((g) => g.status === "complete" || g.status === "complete_with_gaps")];
  const steps = [
    ["Files & inventory", base],
    ["Evidence analysis", `${base}/analysis`],
    ["Customise & generate", `${base}/generate`],
    ["Guides", `${base}/guides`],
  ] as const;
  return (
    <main id="main" className="wrap page">
      <p className="eyebrow"><Link href="/app">Projects</Link> / {project.scope === "semester" ? "Semester" : "Single module"}</p>
      <h1>{project.name}</h1>
      <nav aria-label="Project steps">
        <ol className="steps">
          {steps.map(([label, href], i) => (
            <li key={href} className={done[i] ? "done" : ""}>
              <Link href={href} aria-current={step === i + 1 ? "step" : undefined}>
                <span className="n" aria-hidden="true">{done[i] ? "✓" : i + 1}</span>
                {label}
                {done[i] && <span className="sr-only"> (done)</span>}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      {children}
    </main>
  );
}
