import { NewProjectForm } from "@/components/NewProjectForm";

export const metadata = { title: "New project" };

export default function NewProject() {
  return (
    <main id="main" className="wrap narrow page">
      <p className="eyebrow">New project</p>
      <h1>What are you studying for?</h1>
      <p className="muted">Next you will upload your files, check how they were classified, and review the evidence analysis. Nothing is generated until you approve it.</p>
      <NewProjectForm />
    </main>
  );
}
