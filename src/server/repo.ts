import "server-only";
import type { GuideSection, SectionContent, SectionKind } from "@/lib/ast";
import { DEFAULT_PREFS, PREFS_VERSION, effectivePrefs, migratePrefs, type Prefs } from "@/lib/prefs";
import type { AnalysisResult } from "./analysis";
import { all, audit, get, json, newId, now, run, tx } from "./db";
import type { FileKind } from "./inventory";
import { storage } from "./storage";

/** Thrown when a row does not exist OR belongs to someone else. Callers must not distinguish the two. */
export class NotFound extends Error {}

// ---- preferences ------------------------------------------------------------------------

export function getUserPrefs(userId: string): { prefs: Prefs; revision: number; notes: string[] } {
  const row = get<{ prefs_json: string; revision: number }>("SELECT prefs_json, revision FROM user_prefs WHERE user_id = ?", userId);
  if (!row) return { prefs: structuredClone(DEFAULT_PREFS), revision: 0, notes: [] };
  const raw = json<unknown>(row.prefs_json, null);
  const m = migratePrefs(raw);
  // Persist the upgraded shape once so every device sees the same schema version.
  if (m.migratedFrom !== null) run("UPDATE user_prefs SET prefs_json = ?, updated_at = ? WHERE user_id = ?", JSON.stringify(m.prefs), now(), userId);
  return { prefs: m.prefs, revision: row.revision, notes: m.notes };
}

/**
 * Optimistic concurrency: a save must name the revision it was based on. If another device saved
 * in between, nothing is written and the caller gets the current server copy to merge against.
 */
export function saveUserPrefs(userId: string, incoming: unknown, baseRevision: number): { ok: true; prefs: Prefs; revision: number; notes: string[] } | { ok: false; prefs: Prefs; revision: number } {
  return tx(() => {
    const cur = getUserPrefs(userId);
    if (cur.revision !== baseRevision) return { ok: false as const, prefs: cur.prefs, revision: cur.revision };
    const m = migratePrefs(incoming);
    const revision = cur.revision + 1;
    run(
      "INSERT INTO user_prefs (user_id, prefs_json, revision, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET prefs_json = excluded.prefs_json, revision = excluded.revision, updated_at = excluded.updated_at",
      userId, JSON.stringify(m.prefs), revision, now(),
    );
    return { ok: true as const, prefs: m.prefs, revision, notes: m.notes };
  });
}

// ---- projects & modules -----------------------------------------------------------------

export interface Project {
  id: string;
  name: string;
  scope: "single" | "semester";
  academic: Record<string, string>;
  prefsOverride: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}
export interface Module {
  id: string;
  projectId: string;
  name: string;
  examDate: string | null;
  position: number;
}
type ProjectRow = { id: string; name: string; scope: "single" | "semester"; academic_json: string; prefs_override_json: string; created_at: string; updated_at: string };
const toProject = (r: ProjectRow): Project => ({ id: r.id, name: r.name, scope: r.scope, academic: json(r.academic_json, {}), prefsOverride: json(r.prefs_override_json, {}), createdAt: r.created_at, updatedAt: r.updated_at });

export function createProject(userId: string, input: { name: string; scope: "single" | "semester"; modules: { name: string; examDate: string | null }[]; academic: Record<string, string> }): string {
  const id = newId("prj");
  tx(() => {
    run("INSERT INTO projects (id, user_id, name, scope, academic_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", id, userId, input.name.slice(0, 120), input.scope, JSON.stringify(input.academic), now(), now());
    input.modules.forEach((m, i) => run("INSERT INTO modules (id, project_id, user_id, name, exam_date, position, created_at) VALUES (?,?,?,?,?,?,?)", newId("mod"), id, userId, m.name.slice(0, 120), m.examDate, i, now()));
  });
  audit(userId, "project.create", id);
  return id;
}
export function listProjects(userId: string): (Project & { fileCount: number; moduleCount: number; guideCount: number; nextExam: string | null })[] {
  return all<ProjectRow & { file_count: number; module_count: number; guide_count: number; next_exam: string | null }>(
    `SELECT p.*, (SELECT COUNT(*) FROM files f WHERE f.project_id = p.id) AS file_count,
      (SELECT COUNT(*) FROM modules m WHERE m.project_id = p.id) AS module_count,
      (SELECT COUNT(*) FROM guide_versions g WHERE g.project_id = p.id AND g.status IN ('complete','complete_with_gaps')) AS guide_count,
      (SELECT MIN(m.exam_date) FROM modules m WHERE m.project_id = p.id AND m.exam_date >= date('now')) AS next_exam
     FROM projects p WHERE p.user_id = ? ORDER BY p.updated_at DESC`,
    userId,
  ).map((r) => ({ ...toProject(r), fileCount: r.file_count, moduleCount: r.module_count, guideCount: r.guide_count, nextExam: r.next_exam }));
}
export function getProject(userId: string, projectId: string): Project {
  const r = get<ProjectRow>("SELECT * FROM projects WHERE id = ? AND user_id = ?", projectId, userId);
  if (!r) throw new NotFound("project");
  return toProject(r);
}
export const touchProject = (userId: string, projectId: string) => run("UPDATE projects SET updated_at = ? WHERE id = ? AND user_id = ?", now(), projectId, userId);
export function saveProjectOverride(userId: string, projectId: string, override: Record<string, unknown>) {
  getProject(userId, projectId);
  run("UPDATE projects SET prefs_override_json = ?, updated_at = ? WHERE id = ? AND user_id = ?", JSON.stringify(override), now(), projectId, userId);
}
export function projectPrefs(userId: string, project: Project): Prefs {
  return effectivePrefs(getUserPrefs(userId).prefs, project.prefsOverride);
}
export function listModules(userId: string, projectId: string): Module[] {
  return all<{ id: string; project_id: string; name: string; exam_date: string | null; position: number }>("SELECT * FROM modules WHERE project_id = ? AND user_id = ? ORDER BY position", projectId, userId).map((r) => ({
    id: r.id, projectId: r.project_id, name: r.name, examDate: r.exam_date, position: r.position,
  }));
}
export function getModule(userId: string, moduleId: string): Module {
  const r = get<{ id: string; project_id: string; name: string; exam_date: string | null; position: number }>("SELECT * FROM modules WHERE id = ? AND user_id = ?", moduleId, userId);
  if (!r) throw new NotFound("module");
  return { id: r.id, projectId: r.project_id, name: r.name, examDate: r.exam_date, position: r.position };
}
export function updateModule(userId: string, moduleId: string, patch: { name?: string; examDate?: string | null }) {
  const m = getModule(userId, moduleId);
  run("UPDATE modules SET name = ?, exam_date = ? WHERE id = ? AND user_id = ?", (patch.name ?? m.name).slice(0, 120), patch.examDate === undefined ? m.examDate : patch.examDate, moduleId, userId);
}

/** Deletes the project, its generated guides, and the uploaded originals. Irreversible. */
export async function deleteProject(userId: string, projectId: string) {
  getProject(userId, projectId);
  run("DELETE FROM projects WHERE id = ? AND user_id = ?", projectId, userId);
  await storage().deletePrefix(`${userId}/${projectId}`);
  audit(userId, "project.delete", projectId);
}

// ---- files ------------------------------------------------------------------------------

export interface FileRec {
  id: string;
  projectId: string;
  moduleId: string | null;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  storageKey: string;
  kind: FileKind;
  kindSource: "auto" | "user";
  kindReason: string | null;
  year: string | null;
  series: string | null;
  pageCount: number | null;
  readability: number | null;
  confidence: number | null;
  status: "pending" | "processing" | "ready" | "unreadable" | "duplicate" | "error";
  statusReason: string | null;
  duplicateOf: string | null;
  excluded: boolean;
  flags: string[];
  createdAt: string;
}
type FileRow = Record<string, string | number | null>;
const toFile = (r: FileRow): FileRec => ({
  id: r.id as string, projectId: r.project_id as string, moduleId: r.module_id as string | null, filename: r.filename as string, mime: r.mime as string, size: r.size as number,
  sha256: r.sha256 as string, storageKey: r.storage_key as string, kind: r.kind as FileKind, kindSource: r.kind_source as "auto" | "user", kindReason: r.kind_reason as string | null,
  year: r.year as string | null, series: r.series as string | null, pageCount: r.page_count as number | null, readability: r.readability as number | null, confidence: r.confidence as number | null,
  status: r.status as FileRec["status"], statusReason: r.status_reason as string | null, duplicateOf: r.duplicate_of as string | null, excluded: !!r.excluded,
  flags: json(r.flags_json as string, []), createdAt: r.created_at as string,
});
export function listFiles(userId: string, projectId: string): FileRec[] {
  return all<FileRow>("SELECT * FROM files WHERE project_id = ? AND user_id = ? ORDER BY created_at, id", projectId, userId).map(toFile);
}
export function getFile(userId: string, fileId: string): FileRec {
  const r = get<FileRow>("SELECT * FROM files WHERE id = ? AND user_id = ?", fileId, userId);
  if (!r) throw new NotFound("file");
  return toFile(r);
}
export function filePages(userId: string, fileId: string): { pageNo: number; text: string; quality: number }[] {
  return all<{ page_no: number; text: string; quality: number }>("SELECT page_no, text, quality FROM file_pages WHERE file_id = ? AND user_id = ? ORDER BY page_no", fileId, userId).map((p) => ({ pageNo: p.page_no, text: p.text, quality: p.quality }));
}
export function userStorageUsed(userId: string): number {
  return get<{ n: number }>("SELECT COALESCE(SUM(size),0) AS n FROM files WHERE user_id = ?", userId)!.n;
}
/** Student corrections to the inventory. Only metadata changes; the original bytes are never touched. */
export function updateFileMeta(userId: string, fileId: string, patch: { kind?: FileKind; moduleId?: string | null; year?: string | null; series?: string | null; excluded?: boolean }) {
  const f = getFile(userId, fileId);
  if (patch.moduleId) {
    const m = getModule(userId, patch.moduleId);
    if (m.projectId !== f.projectId) throw new NotFound("module");
  }
  run(
    "UPDATE files SET kind = ?, kind_source = ?, module_id = ?, year = ?, series = ?, excluded = ? WHERE id = ? AND user_id = ?",
    patch.kind ?? f.kind, patch.kind && patch.kind !== f.kind ? "user" : f.kindSource, patch.moduleId === undefined ? f.moduleId : patch.moduleId,
    patch.year === undefined ? f.year : patch.year || null, patch.series === undefined ? f.series : patch.series || null, (patch.excluded ?? f.excluded) ? 1 : 0, fileId, userId,
  );
  touchProject(userId, f.projectId);
}
export async function deleteFile(userId: string, fileId: string) {
  const f = getFile(userId, fileId);
  run("DELETE FROM files WHERE id = ? AND user_id = ?", fileId, userId);
  // Keep the blob if another row of this user still points at it (never the case today; keys are per file id).
  await storage().delete(f.storageKey);
  audit(userId, "file.delete", fileId);
}
/** Readable and not set aside. A duplicate counts only if the student explicitly re-included it. */
export const isUsable = (f: FileRec) => (f.status === "ready" || f.status === "duplicate") && !f.excluded;

// ---- analysis ---------------------------------------------------------------------------

export interface AnalysisRun {
  id: string;
  moduleId: string;
  engine: string;
  result: AnalysisResult;
  approvedAt: string | null;
  createdAt: string;
}
type AnalysisRow = { id: string; module_id: string; engine: string; result_json: string; approved_at: string | null; created_at: string };
const toAnalysis = (r: AnalysisRow): AnalysisRun => ({ id: r.id, moduleId: r.module_id, engine: r.engine, result: JSON.parse(r.result_json), approvedAt: r.approved_at, createdAt: r.created_at });
export function latestAnalysis(userId: string, moduleId: string): AnalysisRun | null {
  const r = get<AnalysisRow>("SELECT * FROM analysis_runs WHERE module_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1", moduleId, userId);
  return r ? toAnalysis(r) : null;
}
export function getAnalysis(userId: string, id: string): AnalysisRun {
  const r = get<AnalysisRow>("SELECT * FROM analysis_runs WHERE id = ? AND user_id = ?", id, userId);
  if (!r) throw new NotFound("analysis");
  return toAnalysis(r);
}
export function saveAnalysis(userId: string, projectId: string, moduleId: string, result: AnalysisResult): string {
  const id = newId("ana");
  run("INSERT INTO analysis_runs (id, project_id, module_id, user_id, engine, result_json, created_at) VALUES (?,?,?,?,?,?,?)", id, projectId, moduleId, userId, result.engine, JSON.stringify(result), now());
  return id;
}
export function updateAnalysis(userId: string, id: string, result: AnalysisResult, approved: boolean | null) {
  const cur = getAnalysis(userId, id);
  run("UPDATE analysis_runs SET result_json = ?, approved_at = ? WHERE id = ? AND user_id = ?", JSON.stringify(result), approved === null ? cur.approvedAt : approved ? now() : null, id, userId);
}

// ---- guides -----------------------------------------------------------------------------

export interface SourceMapEntry {
  fileId: string;
  filename: string;
  kind: FileKind;
  year: string | null;
}
export interface GuideVersion {
  id: string;
  projectId: string;
  moduleId: string;
  analysisId: string;
  versionNo: number;
  status: "queued" | "generating" | "complete" | "complete_with_gaps" | "failed" | "cancelled";
  settings: Prefs;
  provider: { id: string; label: string; model: string | null; realAI: boolean };
  sources: Record<string, SourceMapEntry>;
  verification: VerificationReport | null;
  createdAt: string;
  completedAt: string | null;
}
export interface VerificationItem {
  id: string;
  label: string;
  status: "pass" | "fail" | "unchecked";
  detail: string;
}
export interface VerificationReport {
  items: VerificationItem[];
  summary: string;
}
type GuideRow = Record<string, string | number | null>;
const toGuide = (r: GuideRow): GuideVersion => ({
  id: r.id as string, projectId: r.project_id as string, moduleId: r.module_id as string, analysisId: r.analysis_id as string, versionNo: r.version_no as number,
  status: r.status as GuideVersion["status"],
  // Snapshots are stored exactly as generated; migrate on read so old versions still render.
  settings: migratePrefs(json(r.settings_json as string, { schemaVersion: PREFS_VERSION })).prefs,
  provider: json(r.provider_json as string, { id: "none", label: "", model: null, realAI: false }), sources: json(r.sources_json as string, {}),
  verification: json(r.verification_json as string | null, null), createdAt: r.created_at as string, completedAt: r.completed_at as string | null,
});
export function createGuideVersion(userId: string, input: { projectId: string; moduleId: string; analysisId: string; settings: Prefs; provider: GuideVersion["provider"]; sources: Record<string, SourceMapEntry> }): string {
  const id = newId("gde");
  tx(() => {
    const n = get<{ n: number }>("SELECT COALESCE(MAX(version_no),0) AS n FROM guide_versions WHERE module_id = ? AND user_id = ?", input.moduleId, userId)!.n;
    run(
      "INSERT INTO guide_versions (id, project_id, module_id, user_id, analysis_id, version_no, status, settings_json, provider_json, sources_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      id, input.projectId, input.moduleId, userId, input.analysisId, n + 1, "queued", JSON.stringify(input.settings), JSON.stringify(input.provider), JSON.stringify(input.sources), now(),
    );
  });
  return id;
}
export function setGuideProvider(userId: string, id: string, provider: GuideVersion["provider"]) {
  run("UPDATE guide_versions SET provider_json = ? WHERE id = ? AND user_id = ?", JSON.stringify(provider), id, userId);
}
export function getGuide(userId: string, id: string): GuideVersion {
  const r = get<GuideRow>("SELECT * FROM guide_versions WHERE id = ? AND user_id = ?", id, userId);
  if (!r) throw new NotFound("guide");
  return toGuide(r);
}
export function listGuides(userId: string, projectId: string): GuideVersion[] {
  return all<GuideRow>("SELECT * FROM guide_versions WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC", projectId, userId).map(toGuide);
}
export function setGuideStatus(userId: string, id: string, status: GuideVersion["status"], verification?: VerificationReport) {
  const done = status === "complete" || status === "complete_with_gaps";
  run("UPDATE guide_versions SET status = ?, verification_json = COALESCE(?, verification_json), completed_at = CASE WHEN ? THEN ? ELSE completed_at END WHERE id = ? AND user_id = ?",
    status, verification ? JSON.stringify(verification) : null, done ? 1 : 0, now(), id, userId);
}
type SectionRow = { key: string; position: number; kind: string; title: string; status: string; notice: string | null; content_json: string };
const toSection = (r: SectionRow): GuideSection => ({ key: r.key, position: r.position, kind: r.kind as SectionKind, title: r.title, status: r.status as GuideSection["status"], notice: r.notice ?? undefined, content: JSON.parse(r.content_json) as SectionContent });
export function listSections(userId: string, guideId: string): GuideSection[] {
  return all<SectionRow>("SELECT key, position, kind, title, status, notice, content_json FROM guide_sections WHERE guide_version_id = ? AND user_id = ? ORDER BY position", guideId, userId).map(toSection);
}
export function sectionIndex(userId: string, guideId: string): { key: string; kind: SectionKind; title: string; status: string; position: number }[] {
  return all<{ key: string; kind: SectionKind; title: string; status: string; position: number }>("SELECT key, kind, title, status, position FROM guide_sections WHERE guide_version_id = ? AND user_id = ? ORDER BY position", guideId, userId);
}
export function getSection(userId: string, guideId: string, key: string): GuideSection | null {
  const r = get<SectionRow>("SELECT key, position, kind, title, status, notice, content_json FROM guide_sections WHERE guide_version_id = ? AND user_id = ? AND key = ?", guideId, userId, key);
  return r ? toSection(r) : null;
}
export function upsertSection(userId: string, guideId: string, s: GuideSection, searchText: string) {
  run(
    `INSERT INTO guide_sections (guide_version_id, user_id, key, position, kind, title, status, notice, content_json, search_text) VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(guide_version_id, key) DO UPDATE SET position = excluded.position, title = excluded.title, status = excluded.status, notice = excluded.notice, content_json = excluded.content_json, search_text = excluded.search_text`,
    guideId, userId, s.key, s.position, s.kind, s.title, s.status, s.notice ?? null, JSON.stringify(s.content), searchText,
  );
}
export function searchGuide(userId: string, guideId: string, q: string): { key: string; title: string; snippet: string }[] {
  const needle = q.trim().toLowerCase().slice(0, 80);
  if (needle.length < 2) return [];
  const like = "%" + needle.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
  return all<{ key: string; title: string; search_text: string }>(
    "SELECT key, title, search_text FROM guide_sections WHERE guide_version_id = ? AND user_id = ? AND lower(search_text) LIKE ? ESCAPE '\\' ORDER BY position LIMIT 30",
    guideId, userId, like,
  ).map((r) => {
    const i = r.search_text.toLowerCase().indexOf(needle);
    return { key: r.key, title: r.title, snippet: r.search_text.slice(Math.max(0, i - 60), i + needle.length + 80).replace(/\s+/g, " ") };
  });
}

// ---- reading progress & attempts ----------------------------------------------------------

export interface ProgressData {
  lastSection?: string;
  doneSections: string[];
  doneProblems: string[];
  bookmarks: { key: string; anchor?: string; label: string; at: string }[];
  notes: Record<string, string>;
}
export const EMPTY_PROGRESS: ProgressData = { doneSections: [], doneProblems: [], bookmarks: [], notes: {} };
export function getProgress(userId: string, guideId: string): { data: ProgressData; revision: number } {
  const r = get<{ data_json: string; revision: number }>("SELECT data_json, revision FROM progress WHERE user_id = ? AND guide_version_id = ?", userId, guideId);
  return r ? { data: { ...EMPTY_PROGRESS, ...json(r.data_json, {}) }, revision: r.revision } : { data: structuredClone(EMPTY_PROGRESS), revision: 0 };
}
export function saveProgress(userId: string, guideId: string, data: ProgressData, baseRevision: number): { ok: boolean; data: ProgressData; revision: number } {
  getGuide(userId, guideId);
  return tx(() => {
    const cur = getProgress(userId, guideId);
    if (cur.revision !== baseRevision) return { ok: false, ...cur };
    run("INSERT INTO progress (user_id, guide_version_id, data_json, revision, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, guide_version_id) DO UPDATE SET data_json = excluded.data_json, revision = excluded.revision, updated_at = excluded.updated_at",
      userId, guideId, JSON.stringify(data), cur.revision + 1, now());
    return { ok: true, data, revision: cur.revision + 1 };
  });
}
export interface Attempt {
  id: string;
  sectionKey: string;
  timed: boolean;
  startedAt: string;
  finishedAt: string | null;
  durationS: number | null;
  score: number | null;
  maxScore: number | null;
  detail: Record<string, number>;
}
export function saveAttempt(userId: string, guideId: string, a: Omit<Attempt, "id">): string {
  getGuide(userId, guideId);
  const id = newId("att");
  run("INSERT INTO attempts (id, user_id, guide_version_id, section_key, timed, started_at, finished_at, duration_s, score, max_score, detail_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id, userId, guideId, a.sectionKey, a.timed ? 1 : 0, a.startedAt, a.finishedAt, a.durationS, a.score, a.maxScore, JSON.stringify(a.detail));
  return id;
}
export function listAttempts(userId: string, guideId: string): Attempt[] {
  return all<Record<string, string | number | null>>("SELECT * FROM attempts WHERE user_id = ? AND guide_version_id = ? ORDER BY started_at DESC LIMIT 100", userId, guideId).map((r) => ({
    id: r.id as string, sectionKey: r.section_key as string, timed: !!r.timed, startedAt: r.started_at as string, finishedAt: r.finished_at as string | null,
    durationS: r.duration_s as number | null, score: r.score as number | null, maxScore: r.max_score as number | null, detail: json(r.detail_json as string, {}),
  }));
}

// ---- account data rights ------------------------------------------------------------------

/** Everything we hold about a user except file bytes (those download individually) and the password hash. */
export function exportUserData(userId: string) {
  const user = get<Record<string, unknown>>("SELECT id, email, name, profile_json, created_at FROM users WHERE id = ?", userId);
  return {
    exportedAt: now(),
    user,
    preferences: getUserPrefs(userId).prefs,
    projects: listProjects(userId).map((p) => ({
      ...p,
      modules: listModules(userId, p.id),
      files: listFiles(userId, p.id).map(({ storageKey: _k, ...f }) => f),
      analyses: all<{ id: string; module_id: string; created_at: string; approved_at: string | null }>("SELECT id, module_id, created_at, approved_at FROM analysis_runs WHERE project_id = ? AND user_id = ?", p.id, userId),
      guides: listGuides(userId, p.id).map((g) => ({ ...g, sections: listSections(userId, g.id) })),
    })),
    attempts: all("SELECT * FROM attempts WHERE user_id = ?", userId),
    usage: all("SELECT provider, model, task, input_tokens, output_tokens, at FROM usage_ledger WHERE user_id = ?", userId),
  };
}
export async function deleteAccount(userId: string) {
  for (const p of listProjects(userId)) await deleteProject(userId, p.id);
  tx(() => {
    for (const t of ["attempts", "progress", "usage_ledger", "jobs"]) run(`DELETE FROM ${t} WHERE user_id = ?`, userId);
    run("UPDATE audit SET user_id = NULL WHERE user_id = ?", userId);
    run("DELETE FROM users WHERE id = ?", userId);
  });
  await storage().deletePrefix(userId);
}
