import Link from "next/link";
import { resetProjectPrefsAction } from "@/app/actions";
import { ActionButton } from "@/components/shared/ActionButton";
import { GenerateForm, type ModulePlan } from "@/components/app/GenerateForm";
import { JobPanel } from "@/components/app/JobPanel";
import { PrefsEditor } from "@/components/settings/PrefsEditor";
import { ProjectFrame, loadProject } from "@/components/app/ProjectFrame";
import { estimateCost, projectTokensUsed, providerStatusFor } from "@/server/ai/provider";
import { config } from "@/server/config";
import { buildPlan, estimatePlan } from "@/server/pipeline/generate";
import { projectPrefs } from "@/server/repo";

export const maxDuration = 300; // server actions on this page start background jobs that finish in after()
export const metadata = { title: "Customise & generate" };

export default async function GeneratePage({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadProject((await params).id);
  const { user, project, analyses, guides, jobs } = data;
  const prefs = await projectPrefs(user.id, project);
  const st = await providerStatusFor(user.id);
  const hasModel = st.configured;
  const plans: ModulePlan[] = analyses.map(({ module, run }) => {
    const base = { id: module.id, name: module.name, approved: !!run?.approvedAt, hasAnalysis: !!run, validated: !!run?.result.validated, existing: guides.filter((g) => g.moduleId === module.id).length };
    if (!run) return { ...base, steps: 0, modelSteps: 0, inputTokens: 0, outputTokens: 0, cost: null, summary: [] };
    const plan = buildPlan(run.result, prefs);
    const est = estimatePlan(plan, hasModel);
    const count = (k: string) => plan.filter((s) => s.kind === k).length;
    const summary = [
      count("chapter") && `${count("chapter")} chapters`, count("drills") && `${count("drills")} drill banks`, count("cram") && "cram sheet", count("td") && `${count("td")} TDs`,
      count("interro-real") + count("exam-real") > 0 && `${count("interro-real") + count("exam-real")} real papers`, count("mock-interro") && `${count("mock-interro")} mock interros`, count("mock-exam") && `${count("mock-exam")} mock exams`,
      count("course-questions") && "course questions", count("tp") && `${count("tp")} TPs`,
    ].filter(Boolean) as string[];
    return { ...base, steps: plan.length, modelSteps: est.modelSteps, inputTokens: est.inputTokens, outputTokens: est.outputTokens, cost: estimateCost(est.inputTokens, est.outputTokens), summary };
  });
  const genJobs = jobs.filter((j) => j.type === "generate");
  const activeJobs = genJobs.filter((j) => j.status === "queued" || j.status === "running");
  const stopped = genJobs.filter((j) => j.status === "failed" || j.status === "cancelled").slice(0, 2);
  const used = await projectTokensUsed(project.id);
  const overridden = Object.keys(project.prefsOverride).length > 0;
  const moduleOf = (jobPayload: Record<string, unknown>) => {
    const g = guides.find((x) => x.id === jobPayload.guideVersionId);
    return g ? `${analyses.find((a) => a.module.id === g.moduleId)?.module.name} · v${g.versionNo}` : "Guide";
  };
  return (
    <ProjectFrame data={data} step={3}>
      <div className="stack">
        {(activeJobs.length > 0 || stopped.length > 0) && (
          <section aria-labelledby="pc-h" className="stack">
            <h2 id="pc-h">Processing centre</h2>
            {[...activeJobs, ...stopped].map((j) => <JobPanel key={j.id} jobId={j.id} initial={j} label={`Building ${moduleOf(j.payload)}`} />)}
          </section>
        )}
        {guides.some((g) => g.status === "complete" || g.status === "complete_with_gaps") && !activeJobs.length && (
          <p className="note note-ok">A guide is ready. <Link href={`/app/projects/${project.id}/guides`}>Open your guides →</Link></p>
        )}

        <section aria-labelledby="mp-h">
          <h2 id="mp-h">Model</h2>
          <p className={`note ${st.configured && st.id !== "fixture" ? "" : "note-warn"}`}>
            <strong>{st.label}{st.model ? ` · ${st.model}` : ""}.</strong> {st.note} <Link href="/app/settings/ai">Change model</Link>
            {st.configured && !st.byok && config.projectTokenBudget > 0 && <> This project has used {Math.round(used / 1000)}k of its {Math.round(config.projectTokenBudget / 1000)}k token budget.</>}
            {st.id === "anthropic" && st.configured && <> Your documents are sent to the provider to write the guide. Study Grid does not use them to train shared models.</>}
          </p>
        </section>

        <section aria-labelledby="cu-h">
          <div className="row spread">
            <h2 id="cu-h" style={{ margin: 0 }}>Customise this project&apos;s guide</h2>
            {overridden && <ActionButton className="btn btn-sm" reload action={resetProjectPrefsAction.bind(null, project.id)}>Use my account defaults</ActionButton>}
          </div>
          <p className="small muted">{overridden ? "This project has its own settings. They layer over your account defaults." : "Starting from your account defaults. Changes here apply to this project only."} A snapshot of these settings is stored with every guide version.</p>
          <PrefsEditor initial={prefs} revision={0} mode="project" projectId={project.id} />
        </section>

        <section aria-labelledby="go-h">
          <h2 id="go-h">Generate</h2>
          {plans.some((p) => p.hasAnalysis) ? <GenerateForm projectId={project.id} modules={plans} hasModel={hasModel} priceKnown={st.priceIn != null && st.priceOut != null} byokLabel={st.byok ? st.label : undefined} /> : (
            <div className="empty"><p>Run and approve the evidence analysis first.</p><Link className="btn btn-primary" href={`/app/projects/${project.id}/analysis`}>Go to analysis</Link></div>
          )}
        </section>
      </div>
    </ProjectFrame>
  );
}
