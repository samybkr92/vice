import Link from "next/link";
import { deleteProjectAction, resetProjectPrefsAction } from "@/app/actions";
import { ActionButton } from "@/components/shared/ActionButton";
import { ModuleDates } from "@/components/app/ModuleDates";
import { ProjectFrame, loadProject } from "@/components/app/ProjectFrame";

export const metadata = { title: "Project settings" };

export default async function ProjectSettings({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadProject((await params).id);
  const { project, modules } = data;
  const overridden = Object.keys(project.prefsOverride).length > 0;
  return (
    <ProjectFrame data={data} step={5}>
      <div className="stack" style={{ maxWidth: "52rem" }}>
        <section className="card" aria-labelledby="md-h">
          <h2 id="md-h">Exam dates</h2>
          <p className="small muted">The study plan is dated from these. You can leave them empty and get proportions instead of dates.</p>
          <ModuleDates modules={modules.map((m) => ({ id: m.id, name: m.name, examDate: m.examDate }))} />
        </section>
        <section className="card" aria-labelledby="gs-h">
          <h2 id="gs-h">Guide settings for this project</h2>
          <p className="small muted">{overridden ? "This project has its own guide settings, layered over your account defaults." : "This project follows your account defaults."} Change them where you generate, so you can see the live preview.</p>
          <div className="row">
            <Link className="btn" href={`/app/projects/${project.id}/generate`}>Open guide settings</Link>
            {overridden && <ActionButton className="btn" reload action={resetProjectPrefsAction.bind(null, project.id)}>Use my account defaults</ActionButton>}
          </div>
        </section>
        <section className="card" aria-labelledby="dz-h" style={{ borderColor: "var(--bad)" }}>
          <h2 id="dz-h">Delete this project</h2>
          <p className="small muted">Deletes the uploaded originals, extracted text, analyses, guides and progress for this project. This cannot be undone.</p>
          <ActionButton className="btn btn-danger" action={deleteProjectAction.bind(null, project.id)} confirmText={`Delete "${project.name}" and everything in it? This cannot be undone.`}>Delete project</ActionButton>
        </section>
      </div>
    </ProjectFrame>
  );
}
