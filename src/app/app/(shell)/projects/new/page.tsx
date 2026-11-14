import { NewProjectForm } from "@/components/app/NewProjectForm";
import { PageHeader } from "@/components/shared/PageHeader";

export const metadata = { title: "New project" };

export default function NewProject() {
  return (
    <main id="main" className="page-wrap">
      <PageHeader eyebrow="New project" title="What are you studying for?" description="Next you will upload your files, check how they were classified, and review the evidence analysis. Nothing is generated until you approve it." />
      <div className="sheet" style={{ maxWidth: "46rem" }}><NewProjectForm /></div>
    </main>
  );
}
