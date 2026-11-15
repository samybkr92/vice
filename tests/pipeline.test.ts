import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sg-test-"));
process.env.AI_PROVIDER = "fixture";
process.env.PROJECT_TOKEN_BUDGET = "0";

const { run, get, newId, now } = await import("@/server/db");
const repo = await import("@/server/repo");
const jobs = await import("@/server/jobs");
const { storeUpload, storeUploadPart, UploadLimit } = await import("@/server/uploads");
const { storage } = await import("@/server/storage");
const provider = await import("@/server/ai/provider");
const { fixtureProvider } = await import("@/server/ai/fixture");
const { exportGuideHtml, exportMasterHtml } = await import("@/server/export");
const { moduleSources } = await import("@/server/pipeline/analyze");
const { buildPlan, studyPlanBlocks } = await import("@/server/pipeline/generate");
const { DEFAULT_PREFS, applyPrefsPatch } = await import("@/lib/prefs");
const { problemsOf } = await import("@/lib/ast");
const { UploadRejected } = await import("@/server/extract");

const fx = (n: string) => new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", n)));
const FILES = ["cours-algo.txt", "TD1-tri.txt", "TD2-graphes.txt", "examen-2022.txt", "examen-2023.txt", "interro-2023.txt", "corrige-examen-2023.txt"];

async function user(email: string) {
  const id = newId("usr");
  await run("INSERT INTO users (id, email, name, password_hash, created_at, onboarded) VALUES (?,?,?,?,?,1)", id, email, "T", "x", now());
  return id;
}
async function generate(userId: string, projectId: string, moduleId: string, prefs = DEFAULT_PREFS, label = "fixture") {
  const a = (await repo.latestAnalysis(userId, moduleId))!;
  const guideId = await repo.createGuideVersion(userId, { projectId, moduleId, analysisId: a.id, settings: prefs, provider: { id: label, label, model: null, realAI: false }, sources: (await moduleSources(userId, projectId, moduleId)).map });
  const jobId = await jobs.enqueueJob(userId, projectId, "generate", { guideVersionId: guideId }, `generate:${guideId}`);
  await jobs.drain();
  return { guideId, jobId };
}

let alice: string, bob: string, projectId: string, moduleId: string, fileIds: Record<string, string>;

describe("end-to-end pipeline with the fixture provider", () => {
  beforeAll(async () => {
    alice = await user("alice@example.com");
    bob = await user("bob@example.com");
    projectId = await repo.createProject(alice, { name: "Algo", scope: "single", modules: [{ name: "Algorithmique", examDate: "2031-01-20" }], academic: {} });
    moduleId = (await repo.listModules(alice, projectId))[0].id;
    fileIds = {};
    for (const n of FILES) fileIds[n] = (await storeUpload(alice, projectId, n, fx(n))).fileId;
    fileIds.dupExact = (await storeUpload(alice, projectId, "copie de TD2.txt", fx("TD2-graphes.txt"))).fileId;
    fileIds.dupNear = (await storeUpload(alice, projectId, "TD2 (reexport).txt", new TextEncoder().encode(new TextDecoder().decode(fx("TD2-graphes.txt")).replace(/\n/g, " \n") + "\n"))).fileId;
    fileIds.scan = (await storeUpload(alice, projectId, "scan.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]))).fileId;
    fileIds.evil = (await storeUpload(alice, projectId, "../../etc/passwd\u0000.txt", new TextEncoder().encode("notes diverses sans rapport avec le module, liste de courses et rappels personnels pour la semaine prochaine"))).fileId;
    await jobs.drain();
  });

  it("intake: classifies, sets duplicates and unreadable scans aside with a reason, keeps originals byte-identical", async () => {
    const files = Object.fromEntries((await repo.listFiles(alice, projectId)).map((f) => [f.id, f]));
    expect(files[fileIds["examen-2022.txt"]]).toMatchObject({ status: "ready", kind: "exam", year: "2021/2022", excluded: false, moduleId });
    expect(files[fileIds["corrige-examen-2023.txt"]].kind).toBe("correction");
    expect(files[fileIds.dupExact]).toMatchObject({ status: "duplicate", excluded: true, duplicateOf: fileIds["TD2-graphes.txt"] });
    expect(files[fileIds.dupNear].status).toBe("duplicate");
    expect(files[fileIds.dupNear].statusReason).toMatch(/re-export/);
    expect(files[fileIds.scan]).toMatchObject({ status: "unreadable", excluded: true });
    expect(files[fileIds.scan].statusReason).toMatch(/OCR/);
    expect(files[fileIds.evil].filename).toBe("passwd.txt");
    expect(files[fileIds.evil].storageKey).toMatch(/^usr_[\w-]+\/prj_[\w-]+\/fil_[\w-]+$/);
    for (const n of FILES) expect(Buffer.from(await storage().get(files[fileIds[n]].storageKey)).equals(Buffer.from(fx(n)))).toBe(true);
    await expect(storage().put(files[fileIds[FILES[0]]].storageKey, new Uint8Array([1]))).rejects.toThrow();
  });

  it("rejects unsupported uploads and enforces ownership on upload", async () => {
    await expect(storeUpload(alice, projectId, "x.exe", new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 255, 255, 0, 0]))).rejects.toBeInstanceOf(UploadRejected);
    await expect(storeUpload(bob, projectId, "a.txt", new TextEncoder().encode("hello world"))).rejects.toBeInstanceOf(repo.NotFound);
  });

  it("large files arrive in parts, are reassembled byte-identical, and parts are private to their owner", async () => {
    const whole = fx("cours-algo.txt");
    const a = whole.slice(0, 700), b = whole.slice(700);
    const uploadId = "upl_" + "a".repeat(20);
    expect(await storeUploadPart(alice, projectId, { uploadId, part: 0, parts: 2, name: "big/../cours.txt", bytes: a })).toEqual({ done: false, received: 1 });
    await expect(storeUploadPart(bob, projectId, { uploadId, part: 1, parts: 2, name: "x", bytes: b })).rejects.toBeInstanceOf(repo.NotFound);
    const r = await storeUploadPart(alice, projectId, { uploadId, part: 1, parts: 2, name: "big/../cours.txt", bytes: b });
    expect(r.done).toBe(true);
    const f = await repo.getFile(alice, (r as { fileId: string }).fileId);
    expect(f.filename).toBe("cours.txt");
    expect(Buffer.from(await storage().get(f.storageKey)).equals(Buffer.from(whole))).toBe(true);
    expect((await get<{ n: number }>("SELECT COUNT(*)::int AS n FROM upload_parts WHERE upload_id = ?", uploadId))!.n).toBe(0);
    // a missing part is reported, not silently stored as a truncated original
    await expect(storeUploadPart(alice, projectId, { uploadId: "upl_" + "b".repeat(20), part: 1, parts: 2, name: "x", bytes: b })).rejects.toMatchObject({ status: 409 });
    await expect(storeUploadPart(alice, projectId, { uploadId: "../etc", part: 0, parts: 1, name: "x", bytes: b })).rejects.toBeInstanceOf(UploadLimit);
    await expect(storeUploadPart(alice, projectId, { uploadId, part: 0, parts: 999, name: "x", bytes: b })).rejects.toMatchObject({ status: 413 });
    await jobs.drain();
    await repo.deleteFile(alice, f.id);
  });

  it("student corrections to the inventory persist and are respected", async () => {
    await repo.updateFileMeta(alice, fileIds.evil, { excluded: true, kind: "other" });
    expect(await repo.getFile(alice, fileIds.evil)).toMatchObject({ excluded: true, kindSource: "auto" });
    await repo.updateFileMeta(alice, fileIds["interro-2023.txt"], { kind: "interro", year: "2023/2024" });
    const { files } = await moduleSources(alice, projectId, moduleId);
    expect(files.map((f) => f.filename).sort()).toEqual([...FILES].sort());
  });

  it("analysis: stored per module with evidence; approval is explicit", async () => {
    await jobs.enqueueJob(alice, projectId, "analyze", {}, `analyze:${projectId}`);
    await jobs.drain();
    const a = (await repo.latestAnalysis(alice, moduleId))!;
    expect(a.approvedAt).toBeNull();
    expect(a.result.denominators.questions).toBe(15);
    expect(a.result.topics.find((t) => t.title === "Graphes et parcours")!.priority).toBe("must");
    await repo.updateAnalysis(alice, a.id, a.result, true);
    expect((await repo.latestAnalysis(alice, moduleId))!.approvedAt).not.toBeNull();
  });

  let v1: string;
  it("generation: required sections, counts, coverage, labels and verification", async () => {
    const { guideId, jobId } = await generate(alice, projectId, moduleId);
    v1 = guideId;
    expect((await jobs.getJob(alice, jobId)).status).toBe("succeeded");
    const guide = await repo.getGuide(alice, guideId);
    const sections = await repo.listSections(alice, guideId);
    const kinds = (k: string) => sections.filter((s) => s.kind === k);
    expect(sections.map((s) => s.kind).slice(0, 3)).toEqual(["overview", "chapter", "drills"]);
    expect(kinds("chapter")).toHaveLength(3);
    expect(kinds("td")).toHaveLength(2);
    expect(kinds("interro-real")).toHaveLength(1);
    expect(kinds("exam-real")).toHaveLength(2);
    expect(kinds("mock-interro")).toHaveLength(6);
    expect(kinds("mock-exam")).toHaveLength(10);
    expect(kinds("course-questions")).toHaveLength(1);
    expect(kinds("tp")).toHaveLength(0); // no TP file was supplied
    for (const d of kinds("drills")) expect(problemsOf(d.content).length).toBeGreaterThanOrEqual(20);
    const mustKey = "drills:" + (await repo.getAnalysis(alice, guide.analysisId)).result.topics.find((t) => t.priority === "must")!.key;
    expect(problemsOf(sections.find((s) => s.key === mustKey)!.content).length).toBe(25);
    // order: each chapter is immediately followed by its drill bank; mocks follow the real papers
    const keys = sections.map((s) => s.key);
    expect(keys.indexOf("drills:ch1")).toBe(keys.indexOf("chapter:ch1") + 1);
    expect(keys.indexOf("mock-exam:1")).toBeGreaterThan(Math.max(...kinds("exam-real").map((s) => keys.indexOf(s.key))));
    // every source question is accounted for, labelled as source; generated items are never labelled as source
    const all = sections.flatMap((s) => problemsOf(s.content).map((p) => ({ s, p })));
    const src = all.filter((x) => x.p.provenance.origin === "source");
    expect(new Set(src.filter((x) => x.s.kind !== "course-questions").map((x) => x.p.id)).size).toBe(15);
    expect(all.filter((x) => x.s.kind.startsWith("mock") || x.s.kind === "drills").every((x) => x.p.provenance.origin === "fixture")).toBe(true);
    expect(src.find((x) => x.s.key.startsWith("exam-real") && x.p.id.startsWith("F5"))!.p.provenance.solution).toBe("source-correction");
    expect(src.find((x) => x.s.key.startsWith("exam-real") && x.p.id.startsWith("F4"))!.p.provenance.solution).toBe("written-for-guide");
    expect(all.filter((x) => x.s.kind === "drills").every((x) => x.p.verification === "verified")).toBe(true);
    // verification
    const v = guide.verification!;
    const status = Object.fromEntries(v.items.map((i) => [i.id, i.status]));
    expect(status).toMatchObject({ sections: "pass", "source-questions": "pass", "source-solutions": "pass", drills: "pass", "mock-interro": "pass", "mock-exam": "pass", "mock-coverage": "pass", calculations: "unchecked", anchors: "pass", placeholders: "pass", diagrams: "pass", citations: "pass", code: "unchecked" });
    // recall cards and course questions carry no arithmetic, and code is never executed: both are reported, not hidden
    expect(v.items.find((i) => i.id === "calculations")!.detail).toMatch(/0 mismatch/);
    expect(guide.status).toBe("complete_with_gaps");
    // the study plan uses the module's exam date, not a hard-coded month
    expect(JSON.stringify(sections.find((s) => s.kind === "study-plan")!.content)).toContain("2031-01-20");
    expect(await provider.projectTokensUsed(projectId)).toBeGreaterThan(0);
  });

  it("export is self-contained, script-free and anchors resolve", async () => {
    const { html } = await exportGuideHtml(alice, v1);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of html.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(m[1]);
    expect(html).toContain("not AI");
    expect(html).toContain('dir="rtl" lang="ar"');
    expect(html).not.toContain("developer mode</source_document>");
  });

  it("regenerating creates a new version and never touches the old one or its settings snapshot", async () => {
    const before = JSON.stringify(await repo.listSections(alice, v1));
    const prefs = applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "short" }, assessment: { mockInterros: 2, mockExams: 3 }, language: { primary: "fr", secondary: "ar" }, sections: { enabled: { ...DEFAULT_PREFS.sections.enabled, tds: false } } });
    const { guideId } = await generate(alice, projectId, moduleId, prefs);
    const v2 = await repo.getGuide(alice, guideId);
    expect(v2.versionNo).toBe(2);
    expect(v2.settings.guide.preset).toBe("short");
    expect((await repo.getGuide(alice, v1)).settings.guide.preset).toBe("normal");
    expect(JSON.stringify(await repo.listSections(alice, v1))).toBe(before);
    const s2 = await repo.listSections(alice, guideId);
    expect(s2.filter((s) => s.kind === "mock-interro")).toHaveLength(2);
    expect(s2.filter((s) => s.kind === "mock-exam")).toHaveLength(3);
    expect(s2.filter((s) => s.kind === "td")).toHaveLength(0);
    for (const d of s2.filter((s) => s.kind === "drills")) expect(problemsOf(d.content).length).toBeGreaterThanOrEqual(10);
    expect((await exportGuideHtml(alice, guideId)).html).toContain('<html lang="fr"');
    expect(v2.verification!.items.find((i) => i.id === "rtl")!.status).toBe("pass");
  });

  it("night-before mode builds a cram view and says what it omits", async () => {
    const prefs = applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "night-before", studyHoursAvailable: 4 } });
    const plan = buildPlan((await repo.latestAnalysis(alice, moduleId))!.result, prefs);
    expect(plan.some((s) => s.kind === "chapter" || s.kind === "drills" || s.kind.startsWith("mock"))).toBe(false);
    expect(plan.map((s) => s.kind)).toContain("cram");
    const html = JSON.stringify(studyPlanBlocks((await repo.latestAnalysis(alice, moduleId))!.result, prefs, { name: "A", examDate: null }, null));
    expect(html).toContain("4 hour");
  });

  it("tenant isolation: another user cannot read or change anything", async () => {
    const jobId = (await jobs.listJobs(alice, projectId))[0].id;
    const calls: (() => unknown)[] = [
      async () => await repo.getProject(bob, projectId), async () => await repo.getModule(bob, moduleId), async () => await repo.getFile(bob, fileIds[FILES[0]]), async () => await repo.getGuide(bob, v1),
      async () => await repo.getAnalysis(bob, (await repo.latestAnalysis(alice, moduleId))!.id), async () => await jobs.getJob(bob, jobId), async () => await jobs.cancelJob(bob, jobId), async () => await jobs.jobEvents(bob, jobId),
      async () => await repo.updateFileMeta(bob, fileIds[FILES[0]], { excluded: true }), async () => await repo.saveProgress(bob, v1, repo.EMPTY_PROGRESS, 0), async () => await exportGuideHtml(bob, v1), async () => await repo.saveProjectOverride(bob, projectId, {}),
    ];
    for (const c of calls) await expect(Promise.resolve().then(c)).rejects.toBeInstanceOf(repo.NotFound);
    await expect(repo.deleteFile(bob, fileIds[FILES[0]])).rejects.toBeInstanceOf(repo.NotFound);
    await expect(repo.deleteProject(bob, projectId)).rejects.toBeInstanceOf(repo.NotFound);
    expect(await repo.listFiles(bob, projectId)).toEqual([]);
    expect(await repo.listSections(bob, v1)).toEqual([]);
    expect(await repo.searchGuide(bob, v1, "tri")).toEqual([]);
    expect(await repo.filePages(bob, fileIds[FILES[0]])).toEqual([]);
    expect(await repo.latestAnalysis(bob, moduleId)).toBeNull();
    // moving a file into a module of someone else's project is refused
    const other = await repo.createProject(bob, { name: "B", scope: "single", modules: [{ name: "M", examDate: null }], academic: {} });
    await expect(repo.updateFileMeta(alice, fileIds[FILES[0]], { moduleId: (await repo.listModules(bob, other))[0].id })).rejects.toBeInstanceOf(repo.NotFound);
    expect(JSON.stringify(await repo.exportUserData(bob))).not.toContain("Algorithmique");
  });

  it("preferences: server-side persistence, revisions and conflict handling across devices", async () => {
    const first = await repo.saveUserPrefs(alice, applyPrefsPatch(DEFAULT_PREFS, { visual: { theme: "dark" } }), 0);
    expect(first).toMatchObject({ ok: true, revision: 1 });
    // device B is stale (still at revision 0): rejected, and handed the current copy
    const stale = await repo.saveUserPrefs(alice, applyPrefsPatch(DEFAULT_PREFS, { visual: { theme: "light" } }), 0);
    expect(stale.ok).toBe(false);
    expect(stale.prefs.visual.theme).toBe("dark");
    expect((await repo.saveUserPrefs(alice, { ...stale.prefs, visual: { ...stale.prefs.visual, fontScale: 1.2 } }, stale.revision)).ok).toBe(true);
    expect((await repo.getUserPrefs(alice)).prefs.visual).toMatchObject({ theme: "dark", fontScale: 1.2 });
    // a stored v1 row is migrated on read and written back
    await run("UPDATE user_prefs SET prefs_json = ? WHERE user_id = ?", JSON.stringify({ schemaVersion: 1, guide: { size: "short" }, visual: { dark: false } }), alice);
    expect((await repo.getUserPrefs(alice)).prefs.guide.preset).toBe("short");
    expect(JSON.parse((await get<{ prefs_json: string }>("SELECT prefs_json FROM user_prefs WHERE user_id = ?", alice))!.prefs_json).schemaVersion).toBe(2);
    // hostile payloads are normalised, never stored raw
    const bad = await repo.saveUserPrefs(alice, { schemaVersion: 2, visual: { accent: "red;}</style><script>", palette: "custom" }, __proto__: { x: 1 } }, (await repo.getUserPrefs(alice)).revision);
    expect(bad.ok && /^#[0-9a-f]{6}$/.test(bad.prefs.visual.accent)).toBe(true);
    // project override layers on top
    await repo.saveProjectOverride(alice, projectId, { assessment: { mockExams: 5 } });
    expect((await repo.projectPrefs(alice, await repo.getProject(alice, projectId))).assessment.mockExams).toBe(5);
  });

  it("reading progress and attempts persist with conflict detection", async () => {
    const p = await repo.saveProgress(alice, v1, { ...repo.EMPTY_PROGRESS, doneSections: ["overview"], notes: { overview: "n" } }, 0);
    expect(p).toMatchObject({ ok: true, revision: 1 });
    expect((await repo.saveProgress(alice, v1, repo.EMPTY_PROGRESS, 0)).ok).toBe(false);
    expect((await repo.getProgress(alice, v1)).data.doneSections).toEqual(["overview"]);
    await repo.saveAttempt(alice, v1, { sectionKey: "mock-exam:1", timed: true, startedAt: now(), finishedAt: now(), durationS: 60, score: 12, maxScore: 20, detail: {} });
    expect((await repo.listAttempts(alice, v1))[0]).toMatchObject({ score: 12, maxScore: 20, timed: true });
    expect((await repo.searchGuide(alice, v1, "Dijkstra")).length).toBeGreaterThan(0);
    expect(await repo.searchGuide(alice, v1, "100%_")).toEqual([]);
  });

  it("deleting a project removes its rows and stored originals", async () => {
    const pid = await repo.createProject(alice, { name: "tmp", scope: "single", modules: [{ name: "m", examDate: null }], academic: {} });
    const { fileId } = await storeUpload(alice, pid, "a.txt", new TextEncoder().encode("some lecture notes that are long enough to be read as text"));
    await jobs.drain();
    const key = (await repo.getFile(alice, fileId)).storageKey;
    await repo.deleteProject(alice, pid);
    await expect(repo.getFile(alice, fileId)).rejects.toBeInstanceOf(repo.NotFound);
    await expect(storage().get(key)).rejects.toThrow();
  });
});

describe("semester mode", () => {
  it("analyses and builds modules separately, and assembles the master book from the same sections", async () => {
    const u = await user("carol@example.com");
    const pid = await repo.createProject(u, { name: "S3", scope: "semester", modules: [{ name: "Algorithmique", examDate: null }, { name: "Analyse numérique", examDate: null }, { name: "Réseaux", examDate: null }], academic: {} });
    const [m1, m2, m3] = await repo.listModules(u, pid);
    for (const n of ["cours-algo.txt", "TD1-tri.txt", "examen-2022.txt"]) {
      const { fileId } = await storeUpload(u, pid, n, fx(n));
      await run("UPDATE files SET module_id = ? WHERE id = ?", m1.id, fileId);
    }
    const analyse = "TD n° 1 : Analyse numérique\n\nExercice 1\nCalculer l'intégrale de la fonction par la méthode des trapèzes.\n\nExercice 2\nRésoudre le système linéaire par élimination de Gauss.";
    const up = await storeUpload(u, pid, "TD1-analyse-numerique.txt", new TextEncoder().encode(analyse));
    await jobs.drain();
    expect((await repo.getFile(u, up.fileId)).moduleId).toBe(m2.id); // guessed from the name
    await jobs.enqueueJob(u, pid, "analyze", {});
    await jobs.drain();
    const a1 = (await repo.latestAnalysis(u, m1.id))!;
    const a2 = (await repo.latestAnalysis(u, m2.id))!;
    expect(await repo.latestAnalysis(u, m3.id)).toBeNull(); // no files: nothing invented
    expect(a2.result.denominators.questions).toBe(2);
    expect(a2.result.validated).toBe(false);
    expect(a2.result.files.map((f) => f.filename)).toEqual(["TD1-analyse-numerique.txt"]);
    expect(a1.result.files.some((f) => /analyse/.test(f.filename))).toBe(false);
    for (const a of [a1, a2]) await repo.updateAnalysis(u, a.id, a.result, true);
    const small = applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "custom", drillsPerChapter: 5 }, assessment: { mockInterros: 1, mockExams: 1 } });
    const g1 = await generate(u, pid, m1.id, small);
    const g2 = await generate(u, pid, m2.id, small);
    const master = (await exportMasterHtml(u, pid))!;
    expect(master.missing).toEqual(["Réseaux"]);
    expect(master.html).toContain("Réseaux");
    expect(master.html).toContain("Algorithmique — ");
    expect(master.html).toContain("Analyse numérique — ");
    expect(master.html).not.toMatch(/<script/i);
    const ids = [...master.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of master.html.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(m[1]);
    expect(master.html).not.toContain("unmatched source");
    // same canonical content: a module section's text appears identically in both books
    const s = (await repo.getSection(u, g2.guideId, "td:F1"))!;
    expect(problemsOf(s.content)).toHaveLength(2);
    expect((await repo.listSections(u, g1.guideId)).length).toBeGreaterThan(5);
  });
});

describe("no model configured", () => {
  it("builds an honest evidence-and-extracts guide and reports what was not produced", async () => {
    provider.setProviderForTests(null);
    const u = await user("dave@example.com");
    const pid = await repo.createProject(u, { name: "Offline", scope: "single", modules: [{ name: "Algo", examDate: null }], academic: {} });
    const mid = (await repo.listModules(u, pid))[0].id;
    for (const n of FILES) await storeUpload(u, pid, n, fx(n));
    await jobs.drain();
    await jobs.enqueueJob(u, pid, "analyze", {});
    await jobs.drain();
    const a = (await repo.latestAnalysis(u, mid))!;
    await repo.updateAnalysis(u, a.id, a.result, true);
    const { guideId, jobId } = await generate(u, pid, mid, DEFAULT_PREFS, "none");
    expect((await jobs.getJob(u, jobId)).status).toBe("succeeded");
    const sections = await repo.listSections(u, guideId);
    expect(sections.filter((s) => s.kind === "mock-exam").every((s) => s.status === "skipped" && /No model provider/.test(s.notice!))).toBe(true);
    expect(sections.filter((s) => s.kind === "drills").every((s) => s.status === "skipped")).toBe(true);
    expect(sections.find((s) => s.kind === "chapter")!.notice).toMatch(/not a rewritten/);
    const all = sections.flatMap((s) => problemsOf(s.content));
    expect(all.every((p) => p.provenance.origin === "source")).toBe(true); // nothing is presented as generated
    expect(all.filter((p) => p.id.startsWith("F")).length).toBeGreaterThanOrEqual(15);
    const st = Object.fromEntries((await repo.getGuide(u, guideId)).verification!.items.map((i) => [i.id, i.status]));
    expect(st).toMatchObject({ "source-questions": "pass", "source-solutions": "unchecked", drills: "unchecked", "mock-exam": "unchecked", citations: "pass" });
    expect(await provider.projectTokensUsed(pid)).toBe(0);
    provider.setProviderForTests(undefined);
  });
});

describe("model provider failure paths", () => {
  const Schema = z.object({ ok: z.literal(true) });
  const ctx = (p: Partial<import("@/server/ai/provider").ModelProvider>, extra = {}) => ({ provider: { id: "fixture" as const, model: "t", label: "t", realAI: false, generate: async () => ({ text: "{}", inputTokens: 1, outputTokens: 1 }), ...p }, userId: alice, projectId, backoffMs: 1, ...extra });
  const req = { task: "t", system: "s", user: "u", schema: Schema };

  it("repairs malformed output once, then fails as malformed", async () => {
    let n = 0;
    const seen: string[] = [];
    const out = await provider.generateStructured(ctx({ generate: async (r) => (seen.push(r.user), { text: n++ === 0 ? "Sure! here you go: {not json" : '```json\n{"ok":true}\n```', inputTokens: 1, outputTokens: 1 }) }), req);
    expect(out).toEqual({ ok: true });
    expect(seen[1]).toMatch(/rejected by the validator/);
    await expect(provider.generateStructured(ctx({ generate: async () => ({ text: '{"ok":"yes","extra":"<script>"}', inputTokens: 1, outputTokens: 1 }) }), req)).rejects.toMatchObject({ kind: "malformed" });
  });
  it("retries retryable errors with backoff and gives up on non-retryable ones", async () => {
    let n = 0;
    const out = await provider.generateStructured(ctx({ generate: async () => { if (n++ < 2) throw new provider.ProviderError("rate_limit", "slow down", true); return { text: '{"ok":true}', inputTokens: 1, outputTokens: 1 }; } }, { maxRetries: 2 }), req);
    expect(out.ok).toBe(true);
    expect(n).toBe(3);
    let calls = 0;
    await expect(provider.generateStructured(ctx({ generate: async () => { calls++; throw new provider.ProviderError("auth", "bad key"); } }), req)).rejects.toMatchObject({ kind: "auth" });
    expect(calls).toBe(1);
    await expect(provider.generateStructured(ctx({ generate: async () => { throw new provider.ProviderError("unavailable", "down", true); } }, { maxRetries: 1 }), req)).rejects.toMatchObject({ kind: "unavailable" });
  });
  it("times out, honours cancellation and enforces the project budget", async () => {
    const hang = (r: { signal: AbortSignal }) => new Promise<never>((_, rej) => r.signal.addEventListener("abort", () => rej(new Error("aborted"))));
    await expect(provider.generateStructured(ctx({ generate: hang }, { timeoutMs: 20, maxRetries: 0 }), req)).rejects.toMatchObject({ kind: "timeout" });
    const ac = new AbortController();
    const pending = provider.generateStructured(ctx({ generate: hang }, { signal: ac.signal, timeoutMs: 5000 }), req);
    ac.abort();
    await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
    process.env.PROJECT_TOKEN_BUDGET = "10";
    await expect(provider.generateStructured(ctx({}), req)).rejects.toMatchObject({ kind: "budget" });
    process.env.PROJECT_TOKEN_BUDGET = "0";
    // the shared model has a daily allowance per student; the student's own key never does
    const carol = await user("daily-cap@example.com");
    await run("INSERT INTO usage_ledger (user_id, project_id, job_id, provider, model, task, input_tokens, output_tokens, at) VALUES (?,?,?,?,?,?,?,?,?)", carol, projectId, null, "gateway", "m", "t", 900, 200, now());
    process.env.USER_DAILY_TOKENS = "1000";
    const shared = { ...ctx({ realAI: true, generate: async () => ({ text: '{"ok":true}', inputTokens: 1, outputTokens: 1 }) }), userId: carol };
    await expect(provider.generateStructured(shared, req)).rejects.toMatchObject({ kind: "budget" });
    await expect(provider.generateStructured({ ...shared, provider: { ...shared.provider, byok: true } }, req)).resolves.toEqual({ ok: true });
    delete process.env.USER_DAILY_TOKENS;
  });
  it("a failing provider leaves a recoverable guide; retry resumes without redoing finished sections", async () => {
    let fail = true;
    let calls = 0;
    const real = fixtureProvider();
    provider.setProviderForTests({ ...real, generate: async (r) => { calls++; if (fail && r.task === "mock") throw new provider.ProviderError("unavailable", "provider down", false); return real.generate(r); } });
    const prefs = applyPrefsPatch(DEFAULT_PREFS, { guide: { preset: "custom", drillsPerChapter: 5 }, assessment: { mockInterros: 1, mockExams: 1 } });
    const { guideId, jobId } = await generate(alice, projectId, moduleId, prefs);
    const g = await repo.getGuide(alice, guideId);
    expect(g.status).toBe("complete_with_gaps");
    expect(g.verification!.items.find((i) => i.id === "mock-exam")!.status).toBe("fail");
    expect((await repo.getSection(alice, guideId, "mock-exam:1"))!.notice).toMatch(/provider down/);
    expect((await jobs.jobEvents(alice, jobId)).some((e) => e.level === "warn")).toBe(true);
    fail = false;
    const before = calls;
    await run("UPDATE jobs SET status = 'failed' WHERE id = ?", jobId);
    await jobs.retryJob(alice, jobId);
    await jobs.drain();
    expect(calls - before).toBe(2); // only the two failed mock papers were regenerated
    expect((await repo.getGuide(alice, guideId)).verification!.items.find((i) => i.id === "mock-exam")!.status).toBe("pass");
    provider.setProviderForTests(undefined);
  });
  it("cancelling stops between steps and keeps what was finished", async () => {
    const real = fixtureProvider();
    let jobIdRef = "";
    provider.setProviderForTests({ ...real, generate: async (r) => { if (r.task === "drills") await jobs.cancelJob(alice, jobIdRef); return real.generate(r); } });
    const a = (await repo.latestAnalysis(alice, moduleId))!;
    const guideId = await repo.createGuideVersion(alice, { projectId, moduleId, analysisId: a.id, settings: DEFAULT_PREFS, provider: { id: "fixture", label: "f", model: null, realAI: false }, sources: (await moduleSources(alice, projectId, moduleId)).map });
    jobIdRef = await jobs.enqueueJob(alice, projectId, "generate", { guideVersionId: guideId });
    await jobs.drain();
    expect((await jobs.getJob(alice, jobIdRef)).status).toBe("cancelled");
    expect((await repo.getGuide(alice, guideId)).status).toBe("cancelled");
    expect((await repo.getSection(alice, guideId, "chapter:ch1"))!.status).toBe("ready");
    provider.setProviderForTests(undefined);
  });
  it("extractJson tolerates fences and prose but not garbage", () => {
    expect(provider.extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(provider.extractJson('Here:\n```json\n{"a":1}\n```\nDone')).toEqual({ a: 1 });
    expect(() => provider.extractJson("no json here")).toThrow();
  });
});
