"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { applyPrefsPatch, type Prefs } from "@/lib/prefs";
import { applyEdits, type AnalysisEdits } from "@/server/analysis";
import { AuthError, checkCredentials, createUser, endSession, limitAuth, requireUser, startSession } from "@/server/auth";
import { ProviderError, buildUserProvider, providerStatusFor } from "@/server/ai/provider";
import { KeyInputError, readUserKey, removeUserKey, saveUserKey, setActiveAi, updateUserModel } from "@/server/ai/user-keys";
import { catalogEntry } from "@/lib/ai-catalog";
import { audit, rateLimit, run } from "@/server/db";
import { FILE_KINDS } from "@/server/inventory";
import { enqueueJob } from "@/server/jobs";
import { moduleSources } from "@/server/pipeline/analyze";
import {
  createGuideVersion, createProject, deleteAccount, deleteFile, deleteProject, getAnalysis, getFile, getModule, getProject, isUsable, latestAnalysis, listFiles, listModules,
  projectPrefs, saveProjectOverride, updateAnalysis, updateFileMeta, updateModule,
} from "@/server/repo";

export interface FormState {
  error?: string;
  ok?: string;
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function signupAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await limitAuth("signup");
    const id = await createUser(str(fd, "email"), str(fd, "name"), String(fd.get("password") ?? ""));
    await startSession(id);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  redirect("/onboarding");
}

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await limitAuth("login");
    await startSession(await checkCredentials(str(fd, "email"), String(fd.get("password") ?? "")));
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  redirect("/app");
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}

const PROFILE_KEYS = ["institution", "program", "level", "track", "weeklyHours", "familiarity"] as const;

export async function onboardingAction(fd: FormData) {
  const user = await requireUser();
  const profile: Record<string, string> = {};
  if (fd.get("skip") !== "1") for (const k of PROFILE_KEYS) if (str(fd, k)) profile[k] = str(fd, k).slice(0, 120);
  await run("UPDATE users SET profile_json = ?, onboarded = 1 WHERE id = ?", JSON.stringify({ ...user.profile, ...profile }), user.id);
  redirect("/app");
}

export async function updateProfileAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const profile: Record<string, string> = {};
  for (const k of PROFILE_KEYS) profile[k] = str(fd, k).slice(0, 120);
  await run("UPDATE users SET profile_json = ?, name = ? WHERE id = ?", JSON.stringify(profile), str(fd, "name").slice(0, 80) || user.name, user.id);
  revalidatePath("/app/settings/account");
  return { ok: "Saved." };
}

export async function createProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const scope = fd.get("scope") === "semester" ? "semester" : "single";
  const names = fd.getAll("moduleName").map((v) => String(v).trim());
  const dates = fd.getAll("moduleExamDate").map((v) => String(v).trim());
  const modules = names.map((name, i) => ({ name, examDate: /^\d{4}-\d{2}-\d{2}$/.test(dates[i] ?? "") ? dates[i] : null })).filter((m) => m.name);
  if (!modules.length) return { error: "Add at least one module name." };
  if (scope === "single" && modules.length > 1) modules.length = 1;
  if (modules.length > 12) return { error: "A project can hold up to 12 modules." };
  const name = str(fd, "name") || (scope === "single" ? modules[0].name : "Semester");
  const academic: Record<string, string> = {};
  for (const k of ["instructor", "syllabusNote"]) if (str(fd, k)) academic[k] = str(fd, k).slice(0, 200);
  const id = await createProject(user.id, { name, scope, modules, academic });
  revalidatePath("/app", "layout"); // sidebar lists projects
  redirect(`/app/projects/${id}`);
}

export async function updateFileAction(fileId: string, patch: { kind?: string; moduleId?: string | null; year?: string | null; series?: string | null; excluded?: boolean }) {
  const user = await requireUser();
  const parsed = z.object({ kind: z.enum(FILE_KINDS).optional(), moduleId: z.string().max(40).nullable().optional(), year: z.string().max(12).nullable().optional(), series: z.string().max(6).nullable().optional(), excluded: z.boolean().optional() }).parse(patch);
  const f = await getFile(user.id, fileId);
  await updateFileMeta(user.id, fileId, parsed);
  revalidatePath(`/app/projects/${f.projectId}`);
}

export async function deleteFileAction(fileId: string) {
  const user = await requireUser();
  const f = await getFile(user.id, fileId);
  await deleteFile(user.id, fileId);
  revalidatePath(`/app/projects/${f.projectId}`);
}

export async function updateModuleAction(moduleId: string, patch: { name?: string; examDate?: string | null }) {
  const user = await requireUser();
  const m = await getModule(user.id, moduleId);
  await updateModule(user.id, moduleId, { name: patch.name?.trim() || undefined, examDate: patch.examDate === undefined ? undefined : patch.examDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.examDate) ? patch.examDate : null });
  revalidatePath(`/app/projects/${m.projectId}`);
}

export async function startAnalysisAction(projectId: string): Promise<FormState> {
  const user = await requireUser();
  await getProject(user.id, projectId);
  const files = await listFiles(user.id, projectId);
  if (files.some((f) => f.status === "pending" || f.status === "processing")) return { error: "Files are still being read. Wait for intake to finish." };
  if (!files.some(isUsable)) return { error: "There are no readable files to analyse yet." };
  if ((await listModules(user.id, projectId)).length > 1 && files.some((f) => isUsable(f) && !f.moduleId)) return { error: "Assign every included file to a module first, or exclude it." };
  await enqueueJob(user.id, projectId, "analyze", {}, `analyze:${projectId}`);
  revalidatePath(`/app/projects/${projectId}`);
  return { ok: "Analysis started." };
}

export async function saveAnalysisAction(analysisId: string, edits: AnalysisEdits, approve: boolean): Promise<FormState> {
  const user = await requireUser();
  const run_ = await getAnalysis(user.id, analysisId);
  const parsed = z
    .object({
      chapters: z.array(z.object({ key: z.string().max(20), title: z.string().max(200).optional(), excluded: z.boolean().optional(), priority: z.enum(["must", "high", "low"]).optional() })).max(60).optional(),
      order: z.array(z.string().max(20)).max(60).optional(),
      questionTopics: z.record(z.string().max(40), z.string().max(20).nullable()).optional(),
    })
    .parse(edits);
  const hasEdits = !!(parsed.chapters?.length || parsed.order?.length || Object.keys(parsed.questionTopics ?? {}).length);
  const result = hasEdits ? applyEdits(run_.result, parsed) : run_.result;
  if (approve && !result.chapters.some((c) => !c.excluded)) return { error: "Keep at least one chapter." };
  await updateAnalysis(user.id, analysisId, result, approve ? true : hasEdits ? false : null);
  const m = await getModule(user.id, run_.moduleId);
  revalidatePath(`/app/projects/${m.projectId}`);
  return { ok: approve ? "Analysis approved." : "Changes saved. Numbers were recomputed." };
}

export async function saveProjectPrefsAction(projectId: string, prefs: Prefs): Promise<FormState> {
  const user = await requireUser();
  const project = await getProject(user.id, projectId);
  // Store the validated full shape as the override; it layers over account defaults.
  const base = await projectPrefs(user.id, { ...project, prefsOverride: {} });
  await saveProjectOverride(user.id, projectId, applyPrefsPatch(base, prefs) as unknown as Record<string, unknown>);
  return { ok: "Saved." };
}

export async function resetProjectPrefsAction(projectId: string) {
  const user = await requireUser();
  await saveProjectOverride(user.id, projectId, {});
  revalidatePath(`/app/projects/${projectId}/generate`);
}

export async function startGenerationAction(projectId: string, moduleIds: string[]): Promise<FormState> {
  const user = await requireUser();
  const project = await getProject(user.id, projectId);
  if (!(await rateLimit(`gen:${user.id}`, 20, 3600))) return { error: "Too many generations started this hour. Try again later." };
  const prefs = await projectPrefs(user.id, project);
  const st = await providerStatusFor(user.id);
  const modules = (await listModules(user.id, projectId)).filter((m) => moduleIds.includes(m.id));
  if (!modules.length) return { error: "Choose at least one module." };
  for (const m of modules) {
    const a = await latestAnalysis(user.id, m.id);
    if (!a?.approvedAt) return { error: `Approve the analysis for "${m.name}" before generating.` };
  }
  for (const m of modules) {
    const a = (await latestAnalysis(user.id, m.id))!;
    const { map } = await moduleSources(user.id, projectId, m.id);
    const guideId = await createGuideVersion(user.id, {
      projectId, moduleId: m.id, analysisId: a.id, settings: prefs,
      provider: { id: st.id, label: st.configured ? st.label + (st.model ? ` · ${st.model}` : "") : "No model (extractive draft)", model: st.model, realAI: st.configured && st.id !== "fixture" },
      sources: map,
    });
    await enqueueJob(user.id, projectId, "generate", { guideVersionId: guideId, weeklyHours: Number(user.profile.weeklyHours) || 0 }, `generate:${guideId}`);
    await audit(user.id, "guide.generate", guideId, { preset: prefs.guide.preset });
  }
  revalidatePath(`/app/projects/${projectId}`);
  return { ok: "Generation started." };
}

export async function deleteProjectAction(projectId: string) {
  const user = await requireUser();
  await deleteProject(user.id, projectId);
  redirect("/app");
}

export async function deleteAccountAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (str(fd, "confirm") !== user.email) return { error: "Type your email address exactly to confirm." };
  await deleteAccount(user.id);
  await endSession();
  redirect("/?deleted=1");
}

// ---- bring-your-own-key ---------------------------------------------------------------------

const friendly = (e: unknown) => (e instanceof ProviderError || e instanceof KeyInputError ? e.message : "That did not work. Check the key and try again.");

/** One tiny request through the same adapter the pipeline uses. */
async function probe(userId: string, provider: string, apiKey: string, model: string): Promise<void> {
  const p = await buildUserProvider(provider, apiKey, model, userId);
  const res = await p.generate({ task: "probe", system: "Reply with the JSON object {\"ok\":true} and nothing else.", user: "Reply now.", maxTokens: 200, signal: AbortSignal.timeout(30_000) });
  if (!res.text) throw new ProviderError("malformed", "The model answered with nothing.");
}

export async function saveAiKeyAction(provider: string, apiKey: string, model: string): Promise<FormState> {
  const user = await requireUser();
  if (!(await rateLimit(`aikey:${user.id}`, 20, 600))) return { error: "Too many attempts. Wait a few minutes." };
  const entry = catalogEntry(provider);
  if (!entry) return { error: "Unknown provider." };
  const key = apiKey.trim() || (await readUserKey(user.id, provider))?.apiKey || "";
  const m = (model.trim() || entry.defaultModel).trim();
  try {
    // Validate shape first so nothing malformed is ever sent to a provider or stored.
    await saveUserKey(user.id, provider, key, m, false);
  } catch (e) {
    return { error: friendly(e) };
  }
  let warning = "";
  try {
    await probe(user.id, provider, key, m);
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === "auth" || (e.kind === "unavailable" && /does not know the model/.test(e.message)))) {
      // A bad key or an unknown model is a definite failure: do not keep it.
      if (!apiKey.trim()) return { error: friendly(e) };
      await removeUserKey(user.id, provider);
      return { error: friendly(e) };
    }
    // Rate limits, timeouts and outages say nothing about the key itself: keep it, tell the student.
    warning = ` Could not fully test it right now (${friendly(e)}), but the key was saved.`;
  }
  await setActiveAi(user.id, provider);
  revalidatePath("/app", "layout");
  return { ok: `${entry.label} is saved and active.${warning}` };
}

export async function setAiModelAction(provider: string, model: string): Promise<FormState> {
  const user = await requireUser();
  try {
    await updateUserModel(user.id, provider, model);
  } catch (e) {
    return { error: friendly(e) };
  }
  revalidatePath("/app", "layout");
  return { ok: "Model updated." };
}

export async function removeAiKeyAction(provider: string): Promise<FormState> {
  const user = await requireUser();
  await removeUserKey(user.id, provider);
  revalidatePath("/app", "layout");
  return { ok: "Key removed and deleted from this server." };
}

export async function setActiveAiAction(choice: string): Promise<FormState> {
  const user = await requireUser();
  try {
    await setActiveAi(user.id, choice);
  } catch (e) {
    return { error: friendly(e) };
  }
  revalidatePath("/app", "layout");
  return { ok: "Saved." };
}

/** Models this key can use. Uses the stored key when none is typed. Keys are never returned. */
export async function listModelsAction(provider: string, apiKey: string): Promise<{ models?: string[]; error?: string }> {
  const user = await requireUser();
  if (!(await rateLimit(`aimodels:${user.id}`, 30, 600))) return { error: "Too many requests. Wait a few minutes." };
  const entry = catalogEntry(provider);
  if (!entry) return { error: "Unknown provider." };
  const key = apiKey.trim() || (await readUserKey(user.id, provider))?.apiKey;
  if (!key) return { error: "Paste your key first." };
  try {
    if (entry.kind === "anthropic") {
      const Anthropic = (await import("@anthropic-ai/sdk")).default;
      const page = await new Anthropic({ apiKey: key, maxRetries: 0, timeout: 20_000 }).models.list({ limit: 100 });
      return { models: page.data.map((m) => m.id) };
    }
    const { listCompatModels } = await import("@/server/ai/openai-compatible");
    return { models: await listCompatModels(entry.baseUrl!, key, AbortSignal.timeout(20_000)) };
  } catch (e) {
    return { error: e instanceof ProviderError ? e.message : "Could not load the model list with this key." };
  }
}

