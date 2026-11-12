import "server-only";
import { plainText, problemsOf, type Block, type GuideSection, type Problem, type SectionKind, type SimpleBlock } from "@/lib/ast";
import { diagramIssues } from "@/lib/diagram";
import { PRESET_INFO, sectionEnabled, type Prefs, type SectionKey } from "@/lib/prefs";
import { renderSection } from "@/lib/render";
import { checkClaim } from "@/lib/safe-eval";
import { chapterPrompt, courseQuestionsPrompt, cramPrompt, drillsPrompt, mockPrompt, solvePrompt, tipsPrompt, wrapSource, type GenProblemT } from "../ai/prompts";
import { ProviderError, estimateTokens, generateStructured, getProvider, type AiContext, type ModelProvider } from "../ai/provider";
import { FORMAT_LABELS, PRIORITY_LABELS, chapterPages, type AnalysisResult, type Chapter, type Question, type TopicStat } from "../analysis";
import { KIND_LABELS } from "../inventory";
import type { JobCtx } from "../jobs";
import { getAnalysis, getGuide, setGuideProvider, getModule, getSection, listSections, setGuideStatus, upsertSection, type GuideVersion, type Module, type VerificationItem, type VerificationReport } from "../repo";
import { moduleSources } from "./analyze";
import type { SourceFile } from "../analysis";

// ---- plan ---------------------------------------------------------------------------------

export interface PlanStep {
  key: string;
  kind: SectionKind;
  title: string;
  /** True when the step has nothing useful to produce without a model. */
  needsModel: boolean;
  estIn: number;
  estOut: number;
}

export function drillTarget(prefs: Prefs, topic: TopicStat): number {
  const base = prefs.guide.drillsPerChapter;
  if (base === 0) return 0;
  // High-weight chapters get more practice, never less than the base.
  return topic.priority === "must" ? Math.round(base * 1.25) : base;
}

const fileTitle = (a: AnalysisResult, fileId: string) => {
  const f = a.files.find((x) => x.id === fileId)!;
  const base = KIND_LABELS[f.kind].split(" / ")[0];
  return `${base}${f.series ? " " + f.series : ""}${f.year ? " · " + f.year : ""} — ${f.filename}`;
};

export function buildPlan(a: AnalysisResult, prefs: Prefs): PlanStep[] {
  const steps: PlanStep[] = [];
  const add = (key: string, kind: SectionKind, title: string, needsModel: boolean, estIn = 0, estOut = 0) => steps.push({ key, kind, title, needsModel, estIn, estOut });
  const chapters = a.chapters.filter((c) => !c.excluded);
  const topicOf = (c: Chapter) => a.topics.find((t) => t.key === c.key)!;
  const filesOf = (kind: string) => a.files.filter((f) => f.kind === kind);
  const qCount = (fileId: string) => a.questions.filter((q) => q.fileId === fileId).length;
  const srcTokens = (c: Chapter) => estimateTokens(c.sources.reduce((s, x) => s + x.pages.length * 2600, 0));
  const cram = prefs.guide.preset === "night-before";
  const depth = prefs.guide.explanationDepth;

  const groups: Record<SectionKey, () => void> = {
    overview: () => add("overview", "overview", "Overview, exam profile and priorities", false),
    course: () => {
      if (cram) return add("cram", "cram", "Night-before cram sheet", true, 9000, 9000);
      chapters.forEach((c, i) => {
        add(`chapter:${c.key}`, "chapter", `Chapter ${i + 1} — ${c.title}`, false, Math.min(srcTokens(c), 60000) + 2500, 3500 + depth * 2500);
        const n = drillTarget(prefs, topicOf(c));
        if (n > 0 && sectionEnabled(prefs, "drills")) add(`drills:${c.key}`, "drills", `Chapter ${i + 1} — Drill bank`, true, Math.ceil(n / 6) * 3500, n * 900);
      });
    },
    tds: () => filesOf("td").forEach((f) => add(`td:${f.ref}`, "td", fileTitle(a, f.id), false, qCount(f.id) * 500 + 1500, qCount(f.id) * 1100)),
    interros: () => {
      filesOf("interro").forEach((f) => add(`interro-real:${f.ref}`, "interro-real", fileTitle(a, f.id), false, qCount(f.id) * 500 + 1500, qCount(f.id) * 1200));
      if (!cram && sectionEnabled(prefs, "mocks")) for (let i = 1; i <= prefs.assessment.mockInterros; i++) add(`mock-interro:${i}`, "mock-interro", `Mock interro ${i} (generated)`, true, 4500, 3500);
    },
    exams: () => {
      filesOf("exam").forEach((f) => add(`exam-real:${f.ref}`, "exam-real", fileTitle(a, f.id), false, qCount(f.id) * 500 + 1500, qCount(f.id) * 1300));
      if (!cram && sectionEnabled(prefs, "mocks")) for (let i = 1; i <= prefs.assessment.mockExams; i++) add(`mock-exam:${i}`, "mock-exam", `Mock exam ${i} (generated)`, true, 5000, 7000);
    },
    courseQuestions: () => {
      if (a.courseQuestionTrack.exists) add("course-questions", "course-questions", "Course questions", true, 4000, 6000);
    },
    tips: () => add("tips", "tips", "Tips, traps and formula sheet", false, 9000, 4500),
    studyPlan: () => add("study-plan", "study-plan", "Study plan", false),
    tps: () => filesOf("tp").forEach((f) => add(`tp:${f.ref}`, "tp", fileTitle(a, f.id), false, qCount(f.id) * 700 + 1500, qCount(f.id) * 1400)),
    sources: () => add("sources", "sources", "Sources and provenance", false),
    // These are rendered inside other sections (chapters, tips); they are toggles, not steps.
    prerequisites: () => {},
    diagrams: () => {},
    drills: () => {},
    mocks: () => {},
    formulaSheet: () => {},
    glossary: () => {},
    recall: () => {},
  };
  for (const key of prefs.sections.order) {
    if (!sectionEnabled(prefs, key)) continue;
    if (cram && (key === "tds" || key === "tps" || key === "courseQuestions")) continue;
    groups[key]();
  }
  return steps;
}

export function estimatePlan(plan: PlanStep[], hasModel: boolean) {
  const model = plan.filter((s) => hasModel && (s.estIn || s.estOut));
  return { steps: plan.length, modelSteps: model.length, inputTokens: model.reduce((s, x) => s + x.estIn, 0), outputTokens: model.reduce((s, x) => s + x.estOut, 0) };
}

// ---- helpers ------------------------------------------------------------------------------

const p = (text: string): SimpleBlock => ({ t: "p", text });
const h = (level: 2 | 3 | 4, text: string): SimpleBlock => ({ t: "h", level, text });
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Escape our inline markup so raw source text is shown literally. */
const lit = (s: string) => s.replace(/([\\*`$])/g, "\\$1").replace(/\[\[/g, "[\\[");

function rawBlocks(text: string): SimpleBlock[] {
  const paras = text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  return (paras.length ? paras : [text]).slice(0, 28).map((x) => p(lit(x.slice(0, 6000))));
}

interface Gen {
  ctx: JobCtx;
  ai: AiContext | null;
  provider: ModelProvider | null;
  analysis: AnalysisResult;
  prefs: Prefs;
  module: Module;
  files: SourceFile[];
  guide: GuideVersion;
}

function chapterSources(g: Gen, chapter: Chapter, budgetChars: number): string {
  const out: string[] = [];
  let used = 0;
  for (const page of chapterPages(chapter, g.files)) {
    if (used + page.text.length > budgetChars) return out.join("\n") + `\n(Further pages of this chapter were not included because of length.)`;
    out.push(wrapSource(`${page.ref}:p${page.pageNo}`, `${page.filename}, page ${page.pageNo}`, page.text));
    used += page.text.length;
  }
  return out.join("\n");
}

function finishProblem(gp: GenProblemT, id: string, g: Gen, inspiredFallback?: string): Problem {
  const checks = gp.checks ?? [];
  const results = checks.map((c) => checkClaim(c.expr, c.expected));
  const verification = !checks.length ? "unverified" : results.includes("failed") ? "failed" : results.every((r) => r === "verified") ? "verified" : "unverified";
  return {
    t: "problem",
    id,
    label: gp.label,
    tier: gp.tier,
    topic: gp.topic,
    marks: gp.marks,
    statement: gp.statement,
    hint: gp.hint,
    solution: gp.solution,
    markingScheme: gp.markingScheme,
    checks,
    verification,
    provenance: { origin: g.provider?.realAI ? "generated" : "fixture", inspiredBy: gp.inspiredBy ?? inspiredFallback, solution: "written-for-guide" },
  };
}

const NO_MODEL = "No model provider is configured on this Study Grid instance, so this part could not be written. What you see below comes straight from your files.";
const errText = (e: unknown) => (e instanceof Error ? e.message : "unexpected error");

// ---- section builders -----------------------------------------------------------------------

function overviewSection(g: Gen): GuideSection["content"] {
  const a = g.analysis;
  const d = a.denominators;
  const blocks: Block[] = [];
  blocks.push(h(2, "What this guide is built from"));
  blocks.push(
    p(
      `This guide for **${lit(g.module.name)}** was built from ${d.files} of your files: ${d.exams} exam(s), ${d.interros} interro(s), ${d.tds} TD sheet(s), ${d.tps} TP(s) and course material. ` +
        `Every one of the ${d.questions} assessment question(s) in those files was read and counted; nothing was sampled.`,
    ),
  );
  if (!a.validated) blocks.push({ t: "callout", kind: "warning", title: "Unvalidated priorities", text: "No past exam or interro was supplied for this module. Priorities and paper structure below are estimates from TDs and course material, not evidence from real papers. Add past papers and regenerate to validate them." });
  for (const f of a.flags.filter((x) => x.level === "warn")) blocks.push({ t: "callout", kind: "warning", text: f.text });

  blocks.push(h(2, "Exam profile"));
  const prof = (label: string, pr: AnalysisResult["examProfile"]["exam"]) =>
    pr.papers
      ? [label, String(pr.papers), pr.durationMin ? `${pr.durationMin} min` : "not stated", pr.totalMarks ? String(pr.totalMarks) : "not readable", pr.avgQuestions ? String(pr.avgQuestions) : "–", pr.formats.slice(0, 3).map((x) => `${FORMAT_LABELS[x.format]} ×${x.count}`).join(", ")]
      : [label, "0", "–", "–", "–", "none supplied"];
  blocks.push({ t: "table", caption: "Structure of the papers you supplied", head: ["Paper", "Supplied", "Duration", "Total marks", "Questions per paper", "Most common formats"], rows: [prof("Exams", a.examProfile.exam), prof("Interros", a.examProfile.interro)] });
  const notes = [a.examProfile.allowedMaterials, ...a.examProfile.notes].filter(Boolean) as string[];
  if (notes.length) blocks.push({ t: "list", items: notes });
  blocks.push(p(`**Course-question track:** ${a.courseQuestionTrack.note}`));

  blocks.push(h(2, "Strategic priority matrix"));
  blocks.push(p(`Weights are computed over ${d.examQuestions} exam/interro question(s) and ${d.questions - d.examQuestions} TD/TP question(s). Priority changes how much exam apparatus a chapter gets. It never decides whether a chapter is explained: every chapter is taught in full.`));
  const active = a.topics.filter((t) => !a.chapters.find((c) => c.key === t.key)?.excluded);
  blocks.push({
    t: "table",
    caption: "Evidence per chapter",
    head: ["Chapter", "Priority", "Questions", "In papers", "Years", "Evidence"],
    rows: active.map((t) => [lit(t.title), `**${PRIORITY_LABELS[t.priority]}**${t.editedByStudent ? " (set by you)" : ""}`, `${t.questionCount} of ${d.questions}`, `${t.papersWithTopic} of ${d.exams + d.interros}`, t.years.join(", ") || "–", lit(t.priorityReason)]),
  });
  if (active.some((t) => t.questionCount > 0))
    blocks.push({ t: "diagram", kind: "bars", title: "Share of assessment questions per chapter", alt: active.map((t) => `${t.title}: ${t.questionCount} question(s), ${pct(t.share)}`).join("; ") + ".", unit: "", bars: active.map((t) => ({ label: t.title, value: t.questionCount, note: pct(t.share) })) });
  if (a.formats.length) {
    blocks.push(h(2, "How questions are framed"));
    blocks.push({ t: "table", caption: `Question formats across all ${d.questions} question(s)`, head: ["Format", "Count", "Share", "Examples"], rows: a.formats.map((f) => [FORMAT_LABELS[f.format], String(f.count), pct(f.share), f.examples.join(", ")]) });
  }
  if (a.yearTrend.length > 1) {
    blocks.push(h(3, "Change by year"));
    blocks.push({ t: "table", head: ["Year", ...active.map((t) => lit(t.title))], rows: a.yearTrend.map((y) => [y.year, ...active.map((t) => String(y.counts[t.key] ?? 0))]) });
  }
  blocks.push(h(2, "How to use this guide"));
  blocks.push({
    t: "list",
    ordered: true,
    items: [
      "Work through the chapters in order; each one ends with its own drill bank.",
      "Do the real TDs, interros and exams next. Items marked **From your files** are transcribed from your documents.",
      "Use the mock papers under timed conditions. Items marked **Generated** were written for practice and are not teacher-authored.",
      "Finish with the tips and the study plan.",
    ],
  });
  const disclosure = PRESET_INFO[g.prefs.guide.preset].disclosure;
  if (disclosure) blocks.push({ t: "callout", kind: "note", title: `${PRESET_INFO[g.prefs.guide.preset].label} mode`, text: disclosure });
  return { blocks };
}

async function chapterSection(g: Gen, chapter: Chapter, topic: TopicStat): Promise<Pick<GuideSection, "content" | "notice" | "status">> {
  const head: Block[] = [{ t: "callout", kind: "exam", title: PRIORITY_LABELS[topic.priority], text: lit(topic.priorityReason) }];
  if (g.ai) {
    try {
      const out = await generateStructured(g.ai, chapterPrompt(g.analysis, chapter, topic, chapterSources(g, chapter, 180_000), g.prefs, g.module.name));
      return { status: "ready", content: { blocks: [...head, ...out.blocks] } };
    } catch (e) {
      if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
      await g.ctx.log(`Chapter "${chapter.title}" could not be written: ${errText(e)}. Falling back to source extracts.`, "warn");
      return { status: "failed", notice: `This chapter could not be written (${errText(e)}). The extracts below are from your course files. Retry the job to try again.`, content: { blocks: [...head, ...extractBlocks(g, chapter)] } };
    }
  }
  return { status: "ready", notice: `${NO_MODEL} This chapter shows the matching pages of your course material in order; it is not a rewritten, self-sufficient explanation.`, content: { blocks: [...head, ...extractBlocks(g, chapter)] } };
}

function extractBlocks(g: Gen, chapter: Chapter): Block[] {
  const blocks: Block[] = [];
  let file = "";
  for (const page of chapterPages(chapter, g.files).slice(0, 80)) {
    if (page.filename !== file) blocks.push(h(2, lit((file = page.filename))));
    blocks.push({ t: "quote", text: lit(page.text.slice(0, 5000)), ref: `${page.ref}:p${page.pageNo}` });
  }
  if (!blocks.length) blocks.push(p("No course pages were matched to this chapter."));
  return blocks;
}

async function drillsSection(g: Gen, chapter: Chapter, topic: TopicStat, key: string): Promise<Pick<GuideSection, "content" | "notice" | "status">> {
  const target = drillTarget(g.prefs, topic);
  if (!g.ai) return { status: "skipped", notice: `${NO_MODEL} The target for this chapter is ${target} new problems with full solutions.`, content: { blocks: [] } };
  // Reuse problems from an interrupted run.
  const existing = await getSection(g.ctx.job.userId, g.guide.id, key);
  const problems: Problem[] = existing ? problemsOf(existing.content) : [];
  const hardN = Math.max(1, Math.round(target * g.prefs.assessment.challengeRatio));
  const coreN = Math.max(1, Math.round(target * 0.3));
  const quota: Record<"core" | "exam" | "hard", number> = { core: coreN, exam: Math.max(1, target - coreN - hardN), hard: hardN };
  let failure: string | null = null;
  for (const tier of ["core", "exam", "hard"] as const) {
    let guard = 0;
    while (problems.filter((x) => x.tier === tier).length < quota[tier] && guard++ < 12) {
      await g.ctx.checkpoint();
      const count = Math.min(6, quota[tier] - problems.filter((x) => x.tier === tier).length);
      try {
        const out = await generateStructured(g.ai, drillsPrompt(g.analysis, chapter, topic, g.prefs, { count, tier, startIndex: problems.length + 1, already: problems.map((x) => x.label) }));
        for (const gp of out.problems.slice(0, count)) problems.push(finishProblem({ ...gp, tier }, `${chapter.key}-d${problems.length + 1}`, g));
        // Save after every batch so a restart never repeats paid work.
        await upsertSection(g.ctx.job.userId, g.guide.id, { key, kind: "drills", title: existing?.title ?? "", position: existing?.position ?? 0, status: "ready", content: { blocks: problems } }, "");
      } catch (e) {
        if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
        failure = errText(e);
        break;
      }
    }
    if (failure) break;
  }
  const intro: Block[] = [p(`${problems.length} new practice problems, from single-skill mechanics up to multi-concept questions. They are modelled on the style of your TDs and papers but use new values and scenarios.`)];
  return {
    status: problems.length >= target ? "ready" : "failed",
    notice: problems.length >= target ? undefined : `Only ${problems.length} of the ${target} planned problems were written${failure ? ` (${failure})` : ""}. Retry the job to complete the bank.`,
    content: { blocks: [...intro, ...problems] },
  };
}

/** Real TDs, interros, exams and TPs: every source question is represented, with or without a model. */
async function sourcePaperSection(g: Gen, kind: "td" | "interro-real" | "exam-real" | "tp", fileId: string): Promise<Pick<GuideSection, "content" | "notice" | "status">> {
  const a = g.analysis;
  const meta = a.files.find((f) => f.id === fileId)!;
  const questions = a.questions.filter((q) => q.fileId === fileId);
  const { corrections } = await moduleSources(g.ctx.job.userId, g.guide.projectId, g.module.id);
  const match = corrections.find((c) => (kind === "td" || kind === "tp" ? c.series && c.series === meta.series : c.year && c.year === meta.year));
  const correctionFile = match ? g.files.find((f) => f.id === match.id) : undefined;
  const correctionText = correctionFile ? wrapSource(correctionFile.ref, correctionFile.filename, correctionFile.pages.map((x) => x.text).join("\n\n").slice(0, 60_000)) : null;
  const topicTitle = (q: Question) => a.chapters.find((c) => c.key === q.topicKey)?.title;
  const base = (q: Question): Problem => ({
    t: "problem", id: q.id, label: q.label, topic: topicTitle(q), marks: q.marks ?? undefined, statement: rawBlocks(q.text), solution: [],
    provenance: { origin: "source", ref: `${meta.ref}:p${q.pageNo}`, solution: "none" },
  });
  const problems = new Map<string, Problem>(questions.map((q) => [q.id, base(q)]));
  const trains = new Map<string, string>();
  let notice: string | undefined;
  let status: GuideSection["status"] = "ready";

  if (g.ai) {
    for (let i = 0; i < questions.length; i += 5) {
      await g.ctx.checkpoint();
      const batch = questions.slice(i, i + 5);
      try {
        const out = await generateStructured(g.ai, solvePrompt(kind === "td" ? "td" : kind === "tp" ? "tp" : kind, meta.filename, batch, correctionText, g.prefs));
        for (const it of out.items) {
          const q = batch.find((x) => x.id === it.questionId);
          if (!q) continue; // the model answered a question that was not asked: ignore
          problems.set(q.id, { ...base(q), statement: it.statement, solution: it.solution, markingScheme: it.markingScheme, provenance: { origin: "source", ref: `${meta.ref}:p${q.pageNo}`, solution: correctionText && it.solutionFrom === "source-correction" ? "source-correction" : "written-for-guide" } });
          if (it.trains) trains.set(q.id, it.trains);
        }
      } catch (e) {
        if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
        status = "failed";
        notice = `Some solutions could not be written (${errText(e)}). The questions are still shown exactly as extracted. Retry the job to complete them.`;
      }
    }
  } else {
    notice = `${NO_MODEL} Questions are shown as extracted from "${meta.filename}", without step-by-step solutions.`;
  }

  const blocks: Block[] = [];
  blocks.push(p(`Source: **${lit(meta.filename)}**${meta.year ? `, ${meta.year}` : ""}. ${questions.length} question(s), all represented below.${correctionFile ? ` A correction was supplied ([[src:${correctionFile.ref}]]).` : " No correction was supplied; any solution here was written for this guide."}`));
  for (const q of questions) {
    blocks.push(problems.get(q.id)!);
    const t = trains.get(q.id);
    const linked = topicTitle(q);
    if (t || linked) blocks.push({ t: "callout", kind: "note", title: "What this trains", text: `${t ?? ""}${linked ? ` Linked chapter: **${lit(linked)}**.` : ""}`.trim() });
  }
  if (!g.ai && correctionFile) {
    blocks.push(h(3, "Supplied correction (as extracted)"));
    for (const page of correctionFile.pages.slice(0, 30)) blocks.push({ t: "quote", text: lit(page.text.slice(0, 5000)), ref: `${correctionFile.ref}:p${page.pageNo}` });
  }
  if (kind === "tp") blocks.push({ t: "callout", kind: "note", title: "About program output", text: "No code from this TP was executed by Study Grid, so no run output is shown. Run it yourself to confirm behaviour." });
  const total = questions.every((q) => q.marks != null) && questions.length ? questions.reduce((s, q) => s + q.marks!, 0) : null;
  return { status, notice, content: { blocks, paper: kind === "td" || kind === "tp" ? undefined : { durationMin: meta.durationMin, totalMarks: total } } };
}

/** Rotate emphasis so the mock series covers every active topic. */
export function mockEmphasis(topics: TopicStat[], index: number, perPaper: number): TopicStat[] {
  if (!topics.length) return [];
  const ranked = [...topics].sort((x, y) => ({ must: 0, high: 1, low: 2 })[x.priority] - { must: 0, high: 1, low: 2 }[y.priority]);
  const out: TopicStat[] = [];
  for (let k = 0; k < Math.min(perPaper, ranked.length); k++) out.push(ranked[(index - 1 + k * Math.max(1, Math.floor(ranked.length / perPaper))) % ranked.length]);
  return [...new Set(out)];
}

async function mockSection(g: Gen, kind: "interro" | "exam", index: number, total: number): Promise<Pick<GuideSection, "content" | "notice" | "status" | "title">> {
  const title = `Mock ${kind} ${index} (generated)`;
  if (!g.ai) return { title, status: "skipped", notice: `${NO_MODEL} Mock papers need a model.`, content: { blocks: [] } };
  const a = g.analysis;
  const active = a.topics.filter((t) => !a.chapters.find((c) => c.key === t.key)?.excluded);
  const emphasis = mockEmphasis(active, index, kind === "exam" ? Math.min(4, active.length) : Math.min(2, active.length));
  // The last third of the series is modestly harder.
  const harder = g.prefs.assessment.difficulty !== "match" || index > Math.ceil((total * 2) / 3);
  try {
    const out = await generateStructured(g.ai, mockPrompt(a, kind, index, total, emphasis, harder, g.prefs, g.module.name));
    const problems = out.problems.map((gp, i) => finishProblem(gp, `m${kind[0]}${index}-q${i + 1}`, g, `the real ${kind}s of this module`));
    const byTopic = new Map<string, string[]>();
    for (const pr of problems) (byTopic.get(pr.topic ?? "Unlabelled") ?? byTopic.set(pr.topic ?? "Unlabelled", []).get(pr.topic ?? "Unlabelled")!).push(pr.label);
    const profile = kind === "exam" ? a.examProfile.exam : a.examProfile.interro;
    const intro: Block[] = [
      { t: "callout", kind: "note", title: "Generated practice paper", text: `Written by ${g.provider!.label} for practice. It is not a paper from your teacher.${profile.papers ? ` Structure modelled on the ${profile.papers} real ${kind}(s) you supplied.` : ` No real ${kind} was supplied, so its structure is not validated.`}${harder ? " This one is set modestly harder than the real papers." : ""}` },
    ];
    return {
      title: `Mock ${kind} ${index} (generated)${harder ? " · harder" : ""}`,
      status: "ready",
      content: { blocks: [...intro, ...problems], paper: { durationMin: out.durationMin, totalMarks: out.totalMarks, timePlan: out.timePlan, coverage: [...byTopic.entries()].map(([topic, questions]) => ({ topic, questions })) } },
    };
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
    return { title, status: "failed", notice: `This mock paper could not be written (${errText(e)}). Retry the job to try again.`, content: { blocks: [] } };
  }
}

async function courseQuestionsSection(g: Gen): Promise<Pick<GuideSection, "content" | "notice" | "status">> {
  const a = g.analysis;
  const asked = a.questions.filter((q) => a.courseQuestionTrack.evidence.includes(q.id));
  const fileOf = (q: Question) => a.files.find((f) => f.id === q.fileId)!;
  const blocks: Block[] = [p(`${a.courseQuestionTrack.note} Asked questions are listed with the paper they come from. Variants are generated and labelled.`)];
  if (!g.ai) {
    for (const q of asked) blocks.push({ t: "problem", id: q.id, label: `${q.label} — ${fileOf(q).year ?? fileOf(q).filename}`, statement: rawBlocks(q.text), solution: [], provenance: { origin: "source", ref: `${fileOf(q).ref}:p${q.pageNo}`, solution: "none" } });
    return { status: "ready", notice: `${NO_MODEL} Asked course questions are listed without model answers.`, content: { blocks } };
  }
  try {
    const out = await generateStructured(g.ai, courseQuestionsPrompt(a, g.prefs, g.module.name));
    const covered = new Set<string>();
    out.items.forEach((it, i) => {
      const q = it.askedIn ? asked.find((x) => x.id === it.askedIn) : undefined;
      if (q) covered.add(q.id);
      const solution: SimpleBlock[] = [{ t: "callout", kind: "intuition", title: "In plain words", text: it.simple }, { t: "callout", kind: "definition", title: "Exam-ready answer", text: it.examAnswer }];
      if (it.arabicHook && (g.prefs.language.primary === "ar" || g.prefs.language.secondary === "ar")) solution.push({ t: "callout", kind: "arabic", text: it.arabicHook });
      blocks.push({
        t: "problem", id: q ? q.id : `cq-gen-${i + 1}`, label: q ? `Asked: ${q.label} — ${fileOf(q).year ?? fileOf(q).filename}` : `Likely variant ${i + 1}`,
        statement: q ? rawBlocks(q.text) : [p(it.question)], solution,
        provenance: q ? { origin: "source", ref: `${fileOf(q).ref}:p${q.pageNo}`, solution: "written-for-guide" } : { origin: g.provider!.realAI ? "generated" : "fixture", inspiredBy: "recall questions in your papers", solution: "written-for-guide" },
      });
    });
    // Any asked question the model skipped is still listed.
    for (const q of asked) if (!covered.has(q.id)) blocks.push({ t: "problem", id: q.id, label: `Asked: ${q.label}`, statement: rawBlocks(q.text), solution: [], provenance: { origin: "source", ref: `${fileOf(q).ref}:p${q.pageNo}`, solution: "none" } });
    return { status: "ready", content: { blocks } };
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
    return { status: "failed", notice: `The course-question bank could not be written (${errText(e)}).`, content: { blocks } };
  }
}

async function tipsSection(g: Gen): Promise<Pick<GuideSection, "content" | "notice" | "status">> {
  const a = g.analysis;
  const active = a.topics.filter((t) => !a.chapters.find((c) => c.key === t.key)?.excluded);
  const order = [...active].sort((x, y) => ({ must: 0, high: 1, low: 2 })[x.priority] - { must: 0, high: 1, low: 2 }[y.priority] || y.questionCount - x.questionCount);
  const blocks: Block[] = [];
  blocks.push(h(2, "Question patterns in this module"));
  blocks.push({ t: "list", items: a.formats.length ? a.formats.map((f) => `**${FORMAT_LABELS[f.format]}** — ${f.count} of ${a.denominators.questions} questions (${pct(f.share)}). Examples: ${f.examples.join(", ")}.`) : ["No assessment questions were supplied, so no pattern can be reported."] });
  blocks.push(h(2, "Priority order"));
  blocks.push({ t: "list", ordered: true, items: order.map((t) => `**${lit(t.title)}** — ${PRIORITY_LABELS[t.priority]}. ${lit(t.priorityReason)}`) });
  const ep = a.examProfile.exam;
  if (ep.papers && ep.durationMin && ep.totalMarks) {
    blocks.push(h(2, "Time management"));
    blocks.push(p(`The supplied exams run ${ep.durationMin} minutes for ${ep.totalMarks} marks: about **${(ep.durationMin / ep.totalMarks).toFixed(1)} minutes per mark**. Keep roughly 10% of the time for a final check.`));
  }
  let notice: string | undefined;
  let status: GuideSection["status"] = "ready";
  if (g.ai) {
    try {
      const src = a.chapters.filter((c) => !c.excluded).map((c) => chapterSources(g, c, 20_000)).join("\n").slice(0, 120_000);
      const out = await generateStructured(g.ai, tipsPrompt(a, src, g.prefs, g.module.name));
      if (out.traps.length) blocks.push(h(2, "Recurring traps"), { t: "list", items: out.traps });
      if (out.answerStructure.length) blocks.push(h(2, "How to structure an answer"), { t: "list", ordered: true, items: out.answerStructure });
      if (sectionEnabled(g.prefs, "formulaSheet") && out.formulaSheet.length) {
        blocks.push(h(2, "Formula and definition sheet"));
        blocks.push({ t: "table", head: ["Name", "Formula / statement", "Note"], rows: out.formulaSheet.map((f) => [f.name, f.tex ? `$${f.tex.replace(/\$/g, "")}$` : "", f.note ?? ""]) });
      }
      if (sectionEnabled(g.prefs, "glossary") && out.glossary?.length) blocks.push(h(2, "Glossary"), { t: "table", head: ["Term", "Meaning"], rows: out.glossary.map((x) => [`**${x.term}**`, x.meaning]) });
      if (sectionEnabled(g.prefs, "recall") && out.recall?.length) {
        blocks.push(h(2, "Recall cards"));
        out.recall.forEach((c, i) => blocks.push({ t: "problem", id: `recall-${i + 1}`, label: `Card ${i + 1}`, statement: [p(c.front)], solution: [p(c.back)], provenance: { origin: g.provider!.realAI ? "generated" : "fixture", solution: "written-for-guide" } }));
      }
    } catch (e) {
      if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
      status = "failed";
      notice = `Traps, answer structure and the formula sheet could not be written (${errText(e)}).`;
    }
  } else notice = `${NO_MODEL} Traps, answer structure, the formula sheet, glossary and recall cards need a model. The evidence-based parts are below.`;
  blocks.push(h(2, "Last 24 hours"));
  blocks.push({
    t: "list",
    items: [
      `Re-do one real paper under time${ep.durationMin ? ` (${ep.durationMin} min)` : ""} rather than re-reading notes.`,
      `Go through the ${PRIORITY_LABELS.must} chapters first: ${order.filter((t) => t.priority === "must").map((t) => lit(t.title)).join(", ") || "none ranked"}.`,
      "Skim the low-yield chapters once. They are less frequent in your papers, not excluded from the exam.",
      ...(a.examProfile.allowedMaterials ? [a.examProfile.allowedMaterials + "."] : []),
    ],
  });
  return { status, notice, content: { blocks } };
}

/** Deterministic plan from the exam date, weekly hours and the priority matrix. */
export function studyPlanBlocks(a: AnalysisResult, prefs: Prefs, module: Pick<Module, "examDate" | "name">, weeklyHours: number | null, today = new Date()): Block[] {
  const active = a.topics.filter((t) => !a.chapters.find((c) => c.key === t.key)?.excluded);
  const weight = { must: 3, high: 2, low: 1 } as const;
  const units = active.reduce((s, t) => s + weight[t.priority], 0) || 1;
  const blocks: Block[] = [];
  if (prefs.guide.preset === "night-before") {
    const hours = prefs.guide.studyHoursAvailable ?? 5;
    const mins = hours * 60;
    const rows: string[][] = [];
    const forTopics = Math.round(mins * 0.6);
    for (const t of [...active].sort((x, y) => weight[y.priority] - weight[x.priority])) rows.push([lit(t.title), PRIORITY_LABELS[t.priority], `${Math.max(5, Math.round((forTopics * weight[t.priority]) / units))} min`]);
    rows.push(["Diagnostic set and corrections", "–", `${Math.round(mins * 0.25)} min`], ["Formula sheet, then stop", "–", `${Math.round(mins * 0.15)} min`]);
    blocks.push(p(`Time-boxed plan for about ${hours} hour(s). Sleep matters more than the last topic.`), { t: "table", head: ["Block", "Priority", "Time"], rows });
    return blocks;
  }
  const exam = module.examDate ? new Date(module.examDate + "T00:00:00") : null;
  const days = exam ? Math.ceil((exam.getTime() - today.getTime()) / 864e5) : null;
  const totalHours = prefs.guide.studyHoursAvailable ?? (days && weeklyHours ? Math.round((days / 7) * weeklyHours) : null);
  if (exam && days !== null && days <= 0) blocks.push({ t: "callout", kind: "warning", text: `The exam date set for this module (${module.examDate}) has passed. Update it in the project to get a dated plan.` });
  if (!exam) blocks.push({ t: "callout", kind: "note", text: "No exam date is set for this module, so the plan is given as proportions. Add the date in the project to get calendar dates." });
  const sessions = active.map((t) => ({ t, share: (0.7 * weight[t.priority]) / units }));
  const rows = sessions.map(({ t, share }, i) => {
    const when =
      exam && days && days > 0
        ? (() => {
            const start = new Date(today.getTime() + Math.floor(days * 0.7 * sessions.slice(0, i).reduce((s, x) => s + x.share / 0.7, 0)) * 864e5);
            return start.toISOString().slice(0, 10);
          })()
        : `Step ${i + 1}`;
    return [when, `${lit(t.title)}: chapter, then its drill bank`, PRIORITY_LABELS[t.priority], totalHours ? `${Math.max(1, Math.round(totalHours * share))} h` : pct(share)];
  });
  const tail = (label: string, share: number, offset: number) => [exam && days && days > 0 ? new Date(today.getTime() + Math.floor(days * offset) * 864e5).toISOString().slice(0, 10) : "Then", label, "–", totalHours ? `${Math.max(1, Math.round(totalHours * share))} h` : pct(share)];
  rows.push(tail("Real TDs, interros and exams", 0.15, 0.7), tail("Mock papers under time, then review mistakes", 0.15, 0.85));
  blocks.push(p(`${days && days > 0 ? `${days} day(s) until the exam on ${module.examDate}.` : ""}${totalHours ? ` About ${totalHours} study hour(s) to distribute.` : " Set your weekly availability or total hours in the settings to turn shares into hours."} Chapters are weighted by priority (3 : 2 : 1).`.trim()));
  blocks.push({ t: "table", head: [exam && days && days > 0 ? "Start" : "Order", "What", "Priority", totalHours ? "Hours" : "Share of time"], rows });
  return blocks;
}

function sourcesSection(g: Gen, sections: GuideSection[]): GuideSection["content"] {
  const a = g.analysis;
  const cited = new Set<string>();
  for (const s of sections) for (const m of JSON.stringify(s.content).matchAll(/\[\[src:(F\d+)/g)) cited.add(m[1]);
  for (const s of sections) for (const pr of problemsOf(s.content)) if (pr.provenance.ref) cited.add(pr.provenance.ref.split(":")[0]);
  for (const s of sections) for (const b of s.content.blocks) if (b.t === "quote") cited.add(b.ref.split(":")[0]);
  const gen = sections.flatMap((s) => problemsOf(s.content)).filter((x) => x.provenance.origin !== "source").length;
  const src = sections.flatMap((s) => problemsOf(s.content)).filter((x) => x.provenance.origin === "source").length;
  return {
    blocks: [
      p(`This guide contains ${src} item(s) transcribed from your files and ${gen} generated item(s). Generated items were written by: **${lit(g.guide.provider.label)}**.`),
      { t: "table", caption: "Files used for this module", head: ["Ref", "File", "Type", "Year", "Pages read", "Questions found", "Cited in guide"], rows: a.files.map((f) => [f.ref, lit(f.filename), KIND_LABELS[f.kind], f.year ?? "–", String(f.pages), String(a.questions.filter((q) => q.fileId === f.id).length), cited.has(f.ref) ? "yes" : "no"]) },
      { t: "callout", kind: "note", title: "How to read the labels", text: "**From your files**: transcribed from an uploaded document. **Generated**: new practice written by a model, never a teacher-authored paper. A solution marked *written for this guide* did not come from your teacher's correction." },
    ],
  };
}

// ---- verification ---------------------------------------------------------------------------

export function verifyGuide(a: AnalysisResult, prefs: Prefs, plan: PlanStep[], sections: GuideSection[], sourceRefs: string[], hasModel: boolean): VerificationReport {
  const items: VerificationItem[] = [];
  const add = (id: string, label: string, status: VerificationItem["status"], detail: string) => items.push({ id, label, status, detail });
  const byKey = new Map(sections.map((s) => [s.key, s]));
  const allProblems = sections.flatMap((s) => problemsOf(s.content).map((pr) => ({ s, pr })));

  const missing = plan.filter((st) => !byKey.has(st.key));
  const failed = sections.filter((s) => s.status === "failed");
  const skipped = sections.filter((s) => s.status === "skipped");
  add("sections", "Every planned section was produced", missing.length || failed.length ? "fail" : skipped.length ? "unchecked" : "pass",
    missing.length || failed.length || skipped.length ? `${sections.length - failed.length - skipped.length} of ${plan.length} complete; ${failed.length} failed, ${skipped.length} skipped (no model), ${missing.length} missing.` : `${plan.length} of ${plan.length} sections.`);

  // Every source question must be accounted for in the guide.
  const paperKinds = new Set(["td", "interro-real", "exam-real", "tp"]);
  const enabledFiles = new Set(plan.filter((st) => paperKinds.has(st.kind)).map((st) => st.key.split(":")[1]));
  const expected = a.questions.filter((q) => enabledFiles.has(a.files.find((f) => f.id === q.fileId)!.ref));
  const present = new Set(allProblems.filter((x) => x.pr.provenance.origin === "source").map((x) => x.pr.id));
  const lost = expected.filter((q) => !present.has(q.id));
  add("source-questions", "All source questions accounted for", lost.length ? "fail" : "pass", lost.length ? `Missing: ${lost.slice(0, 8).map((q) => q.id).join(", ")}` : `${expected.length} of ${expected.length} questions from your TDs, interros, exams and TPs appear in the guide.`);
  const unsolved = allProblems.filter((x) => x.pr.provenance.origin === "source" && !x.pr.solution.length && x.s.kind !== "course-questions");
  add("source-solutions", "Every source question has a full solution", unsolved.length ? (hasModel ? "fail" : "unchecked") : "pass", unsolved.length ? `${unsolved.length} source question(s) have no solution${hasModel ? "" : " because no model is configured"}.` : "All solved.");

  // Counts.
  const drillSteps = plan.filter((st) => st.kind === "drills");
  if (drillSteps.length) {
    const short: string[] = [];
    for (const st of drillSteps) {
      const topic = a.topics.find((t) => t.key === st.key.split(":")[1])!;
      const target = drillTarget(prefs, topic);
      const got = problemsOf(byKey.get(st.key)?.content ?? { blocks: [] }).length;
      if (got < target) short.push(`${topic.title}: ${got}/${target}`);
    }
    add("drills", `Drill banks meet their targets (${prefs.guide.drillsPerChapter}+ per chapter)`, short.length ? (hasModel ? "fail" : "unchecked") : "pass", short.length ? short.join("; ") : `${drillSteps.length} chapter(s) at or above target.`);
  }
  for (const [kind, want] of [["mock-interro", prefs.assessment.mockInterros], ["mock-exam", prefs.assessment.mockExams]] as const) {
    if (!plan.some((st) => st.kind === kind)) continue;
    const got = sections.filter((s) => s.kind === kind && s.status === "ready" && problemsOf(s.content).length > 0).length;
    add(kind, `Exactly ${want} ${kind === "mock-exam" ? "mock exams" : "mock interros"}`, got === want ? "pass" : hasModel ? "fail" : "unchecked", `${got} of ${want} written.`);
  }
  const mocks = sections.filter((s) => (s.kind === "mock-exam" || s.kind === "mock-interro") && s.status === "ready");
  if (mocks.length) {
    const covered = new Set(mocks.flatMap((s) => s.content.paper?.coverage?.map((c) => c.topic.toLowerCase()) ?? []));
    const active = a.topics.filter((t) => !a.chapters.find((c) => c.key === t.key)?.excluded);
    const uncovered = active.filter((t) => !covered.has(t.title.toLowerCase()));
    add("mock-coverage", "Mock papers cover every chapter", uncovered.length ? "fail" : "pass", uncovered.length ? `Not covered by any mock: ${uncovered.map((t) => t.title).join(", ")}.` : `All ${active.length} chapter(s) appear in at least one mock.`);
  }

  // Calculations.
  const checked = allProblems.filter((x) => x.pr.checks?.length);
  const bad = checked.filter((x) => x.pr.verification === "failed");
  const generated = allProblems.filter((x) => x.pr.provenance.origin !== "source");
  if (generated.length)
    add("calculations", "Numeric results re-computed", bad.length ? "fail" : checked.length ? (checked.length < generated.length ? "unchecked" : "pass") : "unchecked",
      `${checked.length - bad.length} of ${generated.length} generated problems had arithmetic re-computed successfully; ${bad.length} mismatch(es)${bad.length ? ": " + bad.slice(0, 5).map((x) => x.pr.label).join(", ") : ""}. Proofs, derivations and code are not machine-checked.`);
  add("code", "Code in solutions was executed", "unchecked", "Study Grid does not execute generated or source code. Treat code as unrun.");

  // Structure: anchors, placeholders, diagrams, citations, RTL.
  const ids = new Set<string>();
  const dupIds: string[] = [];
  let diagrams = 0;
  const diagramProblems: string[] = [];
  const badRefs = new Set<string>();
  let placeholders = 0;
  const refOk = new Set(sourceRefs);
  const opts = { prefs, sources: Object.fromEntries(sourceRefs.map((r) => [r, { label: r }])) };
  let renderErrors = 0;
  for (const s of sections) {
    for (const pr of problemsOf(s.content)) {
      const id = `${s.key}/${pr.id}`;
      if (ids.has(id)) dupIds.push(id);
      ids.add(id);
    }
    const walk = (b: Block) => {
      if (b.t === "diagram") {
        diagrams++;
        const issues = diagramIssues(b);
        if (issues.length) diagramProblems.push(`${s.title}: ${issues[0]}`);
      }
      if (b.t === "problem") [...b.statement, ...b.solution].forEach(walk);
    };
    s.content.blocks.forEach(walk);
    const text = plainText(s.content);
    for (const m of JSON.stringify(s.content).matchAll(/\[\[src:([^\]:]+)/g)) if (!refOk.has(m[1]) && !/^F\d+-Q\d+$/.test(m[1])) badRefs.add(m[1]);
    if (/\b(TODO|TBD|lorem ipsum|as seen in class|left as an exercise)\b|\[\.\.\.\]|\[insert/i.test(text)) placeholders++;
    try {
      renderSection(s, opts);
    } catch {
      renderErrors++;
    }
  }
  add("anchors", "Navigation anchors are unique and sections render", dupIds.length || renderErrors ? "fail" : "pass", dupIds.length ? `Duplicate ids: ${dupIds.slice(0, 5).join(", ")}` : renderErrors ? `${renderErrors} section(s) failed to render.` : `${sections.length} sections rendered; ${ids.size} problem anchors unique.`);
  add("placeholders", "No placeholders left in the text", placeholders ? "fail" : "pass", placeholders ? `${placeholders} section(s) contain placeholder wording.` : "None found.");
  add("diagrams", "Diagrams are well-formed and described", diagramProblems.length ? "fail" : "pass", diagramProblems.length ? diagramProblems.slice(0, 4).join("; ") : `${diagrams} diagram(s), each with a text description.`);
  add("citations", "Citations point at your uploaded files", badRefs.size ? "fail" : "pass", badRefs.size ? `Unmatched references: ${[...badRefs].slice(0, 6).join(", ")}` : "All citations resolve.");
  if (prefs.language.primary === "ar" || prefs.language.secondary === "ar") {
    const hasAr = sections.some((s) => /[؀-ۿ]/.test(plainText(s.content)));
    add("rtl", "Arabic content present and marked right-to-left", hasAr ? "pass" : hasModel ? "fail" : "unchecked", hasAr ? "Arabic blocks carry dir=rtl; formulas and code stay left-to-right." : "Arabic was requested but no Arabic text was produced.");
  }
  const fails = items.filter((i) => i.status === "fail").length;
  const unchecked = items.filter((i) => i.status === "unchecked").length;
  return { items, summary: fails ? `${fails} check(s) failed, ${unchecked} not verifiable` : unchecked ? `All verifiable checks passed; ${unchecked} could not be verified` : "All checks passed" };
}

// ---- the job --------------------------------------------------------------------------------

export async function generateJob(ctx: JobCtx) {
  const { userId, projectId } = ctx.job;
  const guideId = ctx.job.payload.guideVersionId as string;
  const guide = await getGuide(userId, guideId);
  const module = await getModule(userId, guide.moduleId);
  const analysis = (await getAnalysis(userId, guide.analysisId)).result;
  const prefs = guide.settings;
  const { files } = await moduleSources(userId, projectId, module.id);
  const provider = await getProvider(userId);
  const ai: AiContext | null = provider ? { provider, userId, projectId, jobId: ctx.job.id, signal: ctx.signal } : null;
  const g: Gen = { ctx, ai, provider, analysis, prefs, module, files, guide };
  const plan = buildPlan(analysis, prefs);
  const weeklyHours = Number((ctx.job.payload.weeklyHours as number | undefined) ?? 0) || null;

  // Record what actually runs (the student may have changed provider since they pressed Generate).
  if (provider) await setGuideProvider(userId, guideId, { id: provider.id, label: provider.label, model: provider.model, realAI: provider.realAI });
  await setGuideStatus(userId, guideId, "generating");
  await ctx.log(provider ? `Writing with ${provider.label}.` : "No model configured: building the evidence-based parts and source extracts only.");
  const done = new Map((await listSections(userId, guideId)).filter((s) => s.status === "ready").map((s) => [s.key, s]));
  let stageName = "";
  const STAGE: Record<SectionKind, string> = {
    overview: "Overview and priority matrix", cram: "Cram sheet", chapter: "Course chapters", drills: "Course chapters", td: "TDs", "interro-real": "Interros", "mock-interro": "Interros",
    "exam-real": "Exams", "mock-exam": "Exams", "course-questions": "Course questions", tips: "Tips and study plan", "study-plan": "Tips and study plan", tp: "TPs", sources: "Sources",
  };

  try {
    for (let i = 0; i < plan.length; i++) {
      const step = plan[i];
      await ctx.checkpoint();
      await ctx.steps(i, plan.length);
      if (STAGE[step.kind] !== stageName) await ctx.stage((stageName = STAGE[step.kind]));
      if (done.has(step.key) && step.kind !== "sources") continue; // resume: keep finished work
      let part: Pick<GuideSection, "content" | "notice" | "status"> & { title?: string };
      const chapterKey = step.key.split(":")[1];
      const chapter = analysis.chapters.find((c) => c.key === chapterKey);
      const topic = analysis.topics.find((t) => t.key === chapterKey);
      const fileId = analysis.files.find((f) => f.ref === chapterKey)?.id;
      switch (step.kind) {
        case "overview": part = { status: "ready", content: overviewSection(g) }; break;
        case "chapter": part = await chapterSection(g, chapter!, topic!); break;
        case "drills":
          await upsertSection(userId, guideId, { key: step.key, kind: "drills", title: step.title, position: i, status: "failed", content: (await getSection(userId, guideId, step.key))?.content ?? { blocks: [] } }, "");
          part = await drillsSection(g, chapter!, topic!, step.key);
          break;
        case "td": case "interro-real": case "exam-real": case "tp": part = await sourcePaperSection(g, step.kind, fileId!); break;
        case "mock-interro": part = await mockSection(g, "interro", Number(chapterKey), prefs.assessment.mockInterros); break;
        case "mock-exam": part = await mockSection(g, "exam", Number(chapterKey), prefs.assessment.mockExams); break;
        case "course-questions": part = await courseQuestionsSection(g); break;
        case "tips": part = await tipsSection(g); break;
        case "study-plan": part = { status: "ready", content: { blocks: studyPlanBlocks(analysis, prefs, module, weeklyHours) } }; break;
        case "cram": {
          if (!ai) { part = { status: "skipped", notice: `${NO_MODEL} The cram sheet needs a model. The priority matrix in the overview and the study plan are still available.`, content: { blocks: [] } }; break; }
          try {
            const src = analysis.chapters.filter((c) => !c.excluded).map((c) => chapterSources(g, c, 25_000)).join("\n").slice(0, 150_000);
            const out = await generateStructured(ai, cramPrompt(analysis, src, prefs, module.name, prefs.guide.studyHoursAvailable ?? 5));
            part = { status: "ready", content: { blocks: [{ t: "callout", kind: "warning", title: "Cram view", text: PRESET_INFO["night-before"].disclosure! }, ...out.blocks, { t: "h", level: 2, text: "Diagnostic set" }, ...out.diagnostic.map((gp, k) => finishProblem(gp, `diag-${k + 1}`, g)) ] } };
          } catch (e) {
            if (e instanceof ProviderError && (e.kind === "cancelled" || e.kind === "budget")) throw e;
            part = { status: "failed", notice: `The cram sheet could not be written (${errText(e)}).`, content: { blocks: [] } };
          }
          break;
        }
        case "sources": part = { status: "ready", content: sourcesSection(g, (await listSections(userId, guideId)).filter((s) => s.kind !== "sources")) }; break;
      }
      const section: GuideSection = { key: step.key, kind: step.kind, title: part.title ?? step.title, position: i, status: part.status, notice: part.notice, content: part.content };
      await upsertSection(userId, guideId, section, `${section.title}\n${plainText(section.content)}`.slice(0, 400_000));
      if (part.status === "failed") await ctx.log(`${step.title}: ${part.notice ?? "failed"}`, "warn");
    }
  } catch (e) {
    const cancelled = (e instanceof ProviderError && e.kind === "cancelled") || ctx.signal.aborted || (e instanceof Error && e.constructor.name === "JobCancelled");
    await setGuideStatus(userId, guideId, cancelled ? "cancelled" : "failed");
    throw e;
  }
  await ctx.steps(plan.length, plan.length);
  await ctx.stage("Verification");
  const sections = await listSections(userId, guideId);
  const report = verifyGuide(analysis, prefs, plan, sections, Object.keys(guide.sources), !!provider);
  await setGuideStatus(userId, guideId, report.items.some((x) => x.status !== "pass") ? "complete_with_gaps" : "complete", report);
  await ctx.log(`Verification: ${report.summary}.`, report.items.some((x) => x.status === "fail") ? "warn" : "info");
}
