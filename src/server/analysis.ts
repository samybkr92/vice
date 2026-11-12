/**
 * Stage 1 — exhaustive assessment analysis for ONE module.
 *
 * Pure and deterministic. Every question in every supplied paper is segmented and counted;
 * nothing is sampled. All frequencies are computed here from question records (never by a
 * model), and every claim carries its denominator and the question ids that support it.
 */
import { stripAccents, type FileKind } from "./inventory";

export const QUESTION_FORMATS = ["computation", "proof", "derivation", "code", "trace", "drawing", "course-question", "analysis", "other"] as const;
export type QuestionFormat = (typeof QUESTION_FORMATS)[number];
export const FORMAT_LABELS: Record<QuestionFormat, string> = {
  computation: "Computation / application",
  proof: "Proof",
  derivation: "Derivation",
  code: "Code / algorithm writing",
  trace: "Trace / execution by hand",
  drawing: "Drawing / diagram",
  "course-question": "Course question (recall)",
  analysis: "Analysis / discussion",
  other: "Other",
};

export interface SourcePage {
  pageNo: number;
  text: string;
}
export interface SourceFile {
  id: string;
  ref: string; // F1, F2 ...
  filename: string;
  kind: FileKind;
  year: string | null;
  series: string | null;
  pages: SourcePage[];
}
export interface Question {
  id: string;
  fileId: string;
  position: number;
  label: string;
  pageNo: number;
  text: string;
  marks: number | null;
  format: QuestionFormat;
  topicKey: string | null;
  difficulty: "core" | "standard" | "hard" | null;
  confidence: number;
}

const norm = (s: string) => stripAccents(s).toLowerCase();

// ---- question segmentation ------------------------------------------------------------

const MARKER = /^[ \t]*((?:exercice|exercise|probl[eè]me|problem|question|partie|part)\s*(?:n[°o]\s*)?(?:\d{1,2}|[IVX]{1,4})\b[^\n]{0,80})/i;
const NUMBERED = /^[ \t]*(\d{1,2})[).]\s+\S/;
const MARKS = /(?:\(|\[|\/|sur\s+)?\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:pts?|points?|marks?)\b/i;

export function detectMarks(text: string): number | null {
  const m = MARKS.exec(text.slice(0, 260));
  if (!m) return null;
  const v = Number(m[1].replace(",", "."));
  return v > 0 && v <= 40 ? v : null;
}

export function classifyFormat(text: string): QuestionFormat {
  const t = norm(text);
  const has = (re: RegExp) => re.test(t);
  if (has(/\b(ecrire|ecrivez|write|implement\w*|programme[rz]?|coder?)\b.{0,40}\b(algorithme|algorithm|fonction|function|programme|program|procedure|code|classe|class|requete|query)\b/) || has(/\b(en langage c|in c\b|python|java\b|pseudo-?code|sql)\b/)) return "code";
  if (has(/\b(derouler|deroulez|trace[rz]?|executer a la main|simuler|donner l'etat|what is the output|quelle est la sortie|qu'affiche)\b/)) return "trace";
  if (has(/\b(montrer que|montrez que|demontrer|demontrez|prouver|prouvez|prove that|show that|justify rigorously|par recurrence|by induction)\b/)) return "proof";
  if (has(/\b(etablir|deduire|en deduire|derive|deduce|obtenir l'expression|retrouver la formule)\b/)) return "derivation";
  if (has(/\b(dessiner|dessinez|tracer le graphe|representer graphiquement|schematiser|draw|sketch|diagramme|schema)\b/)) return "drawing";
  if (has(/^([\s\S]{0,90})\b(definir|definissez|donner la definition|qu'est[- ]ce qu|what is|define|enoncer|enoncez|state the|citer|citez|rappeler|list the|questions? de cours)\b/)) return "course-question";
  if (has(/\b(calculer|calculez|determiner|determinez|evaluer|resoudre|resolvez|compute|calculate|find|solve|evaluate|trouver)\b/)) return "computation";
  if (has(/\b(comparer|comparez|discuter|commenter|expliquer|expliquez|interpreter|analyser|compare|discuss|explain|analy[sz]e)\b/)) return "analysis";
  return "other";
}

/** Split one paper into its questions. Reads every page; text before the first marker is the header. */
export function segmentQuestions(file: SourceFile): Question[] {
  type Line = { page: number; text: string };
  const lines: Line[] = file.pages.flatMap((p) => p.text.split("\n").map((text) => ({ page: p.pageNo, text })));
  const hasNamed = lines.filter((l) => MARKER.test(l.text)).length >= 1;
  const isStart = (l: string) => (hasNamed ? MARKER.test(l) : NUMBERED.test(l));
  const out: Question[] = [];
  let cur: { label: string; page: number; buf: string[] } | null = null;
  const push = () => {
    if (!cur) return;
    const text = cur.buf.join("\n").trim();
    if (text.replace(/\s+/g, " ").length < 15) return;
    const position = out.length + 1;
    out.push({
      id: `${file.ref}-Q${position}`,
      fileId: file.id,
      position,
      label: cur.label,
      pageNo: cur.page,
      text,
      marks: detectMarks(text),
      format: classifyFormat(text),
      topicKey: null,
      difficulty: null,
      confidence: hasNamed ? 0.85 : 0.6,
    });
  };
  for (const l of lines) {
    if (isStart(l.text)) {
      push();
      const m = MARKER.exec(l.text);
      const label = hasNamed ? m![1].replace(/\s+/g, " ").replace(/[:.\-–(].*$/, "").trim() : `Question ${NUMBERED.exec(l.text)![1]}`;
      cur = { label: label.slice(0, 60), page: l.page, buf: [l.text] };
    } else if (cur) cur.buf.push(l.text);
  }
  push();
  if (!out.length) {
    // No structure detected: keep the whole paper as one item rather than dropping it.
    const text = file.pages.map((p) => p.text).join("\n\n").trim();
    if (text.length >= 40)
      out.push({ id: `${file.ref}-Q1`, fileId: file.id, position: 1, label: "Whole paper (no question numbering detected)", pageNo: 1, text, marks: null, format: classifyFormat(text), topicKey: null, difficulty: null, confidence: 0.3 });
  }
  return out;
}

// ---- tokens & similarity --------------------------------------------------------------

const STOP = new Set(
  "the and for that with this from are was were have has had not but can will would should which their there what when where how into than then them they you your our its also may one two each any all par les des une est sont dans pour que qui sur avec pas plus aux ces son ses leur leurs nous vous ils elle elles donc car mais comme cette cet etre avoir fait faire soit ainsi entre sans sous dont tout tous toute toutes on en et ou de du la le un au ce se si ne il y a d l exercice exercise question questions partie points pts soit donner montrer calculer determiner".split(
    " ",
  ),
);
export function tokens(text: string): string[] {
  return norm(text)
    .split(/[^a-z0-9؀-ۿ]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));
}

type Vec = Map<string, number>;
function tfidf(docs: string[][]): Vec[] {
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  return docs.map((d) => {
    const v: Vec = new Map();
    for (const t of d) v.set(t, (v.get(t) ?? 0) + 1);
    let n = 0;
    for (const [t, c] of v) {
      const w = (1 + Math.log(c)) * Math.log(1 + docs.length / (df.get(t) ?? 1));
      v.set(t, w);
      n += w * w;
    }
    n = Math.sqrt(n) || 1;
    for (const [t, w] of v) v.set(t, w / n);
    return v;
  });
}
const cosine = (a: Vec, b: Vec) => {
  let s = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [t, w] of small) s += w * (big.get(t) ?? 0);
  return s;
};

// ---- chapter outline ------------------------------------------------------------------

export interface Chapter {
  key: string;
  title: string;
  origin: "course-headings" | "td-series" | "course-files" | "single" | "student";
  /** Source pages that feed this chapter. */
  sources: { ref: string; fileId: string; pages: number[] }[];
  /** For chapters found by heading: exact start/end (page, line) so two chapters on one page do not share text. */
  span?: { fileId: string; from: [number, number]; to: [number, number] | null };
  prerequisites: string[];
  excluded?: boolean;
}

const CHAPTER_HEADING = /^[ \t]*(?:chapitre|chapter|chap\.?)\s*(\d{1,2}|[IVX]{1,4})\s*[:.\-–—]?\s*(.{3,90})$/i;

const prettyName = (filename: string) =>
  filename
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function buildOutline(files: SourceFile[]): Chapter[] {
  const course = files.filter((f) => f.kind === "course");
  const tds = files.filter((f) => f.kind === "td").sort((a, b) => Number(a.series ?? 99) - Number(b.series ?? 99));

  // 1. Explicit chapter headings inside course files.
  const found: { title: string; ref: string; fileId: string; page: number; line: number; num: string }[] = [];
  for (const f of course)
    for (const p of f.pages)
      p.text.split("\n").forEach((line, li) => {
        const m = CHAPTER_HEADING.exec(line);
        // Skip table-of-contents lines (dot leaders or a trailing page number).
        if (m && !/\.{4,}|\s\d{1,3}$/.test(line)) found.push({ title: m[2].trim().replace(/[.:]+$/, ""), ref: f.ref, fileId: f.id, page: p.pageNo, line: li, num: m[1] });
      });
  const distinct = found.filter((h, i) => found.findIndex((o) => o.num === h.num && o.fileId === h.fileId) === i);
  if (distinct.length >= 2) {
    return distinct.map((h, i) => {
      const next = distinct[i + 1];
      const file = course.find((f) => f.id === h.fileId)!;
      const sameFile = next && next.fileId === h.fileId;
      const lastPage = sameFile ? (next.line === 0 ? Math.max(h.page, next.page - 1) : next.page) : Math.max(...file.pages.map((p) => p.pageNo));
      const pages = file.pages.filter((p) => p.pageNo >= h.page && p.pageNo <= lastPage).map((p) => p.pageNo);
      return { key: `ch${i + 1}`, title: h.title, origin: "course-headings" as const, sources: [{ ref: h.ref, fileId: h.fileId, pages }], span: { fileId: h.fileId, from: [h.page, h.line] as [number, number], to: sameFile ? ([next.page, next.line] as [number, number]) : null }, prerequisites: [] };
    });
  }
  // 2. One chapter per course file (typical "one PDF per chapter").
  if (course.length >= 2 || (course.length === 1 && !tds.length)) {
    const sorted = [...course].sort((a, b) => Number(a.series ?? 99) - Number(b.series ?? 99) || a.filename.localeCompare(b.filename, undefined, { numeric: true }));
    return sorted.map((f, i) => ({ key: `ch${i + 1}`, title: titleOf(f), origin: "course-files" as const, sources: [{ ref: f.ref, fileId: f.id, pages: f.pages.map((p) => p.pageNo) }], prerequisites: [] }));
  }
  // 3. TD series define the structure.
  if (tds.length >= 2) {
    return tds.map((f, i) => ({
      key: `ch${i + 1}`,
      title: titleOf(f),
      origin: "td-series" as const,
      sources: [...course.map((c) => ({ ref: c.ref, fileId: c.id, pages: c.pages.map((p) => p.pageNo) })), { ref: f.ref, fileId: f.id, pages: f.pages.map((p) => p.pageNo) }],
      prerequisites: [],
    }));
  }
  const all = [...course, ...tds];
  return [{ key: "ch1", title: all[0] ? titleOf(all[0]) : "Course", origin: "single", sources: all.map((f) => ({ ref: f.ref, fileId: f.id, pages: f.pages.map((p) => p.pageNo) })), prerequisites: [] }];
}

function titleOf(f: SourceFile): string {
  const first = f.pages[0]?.text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8) ?? [];
  const heading = first.map((l) => CHAPTER_HEADING.exec(l)?.[2] ?? /^(?:td|s[ée]rie|tutorial)\s*(?:n[°o]\s*)?\d+\s*[:\-–—]\s*(.{3,80})$/i.exec(l)?.[1]).find(Boolean);
  return (heading ?? prettyName(f.filename)).trim().slice(0, 90);
}

/** The text that belongs to a chapter, page by page, trimmed to the chapter's span. */
export function chapterPages(chapter: Chapter, files: SourceFile[]): { ref: string; fileId: string; filename: string; pageNo: number; text: string }[] {
  const out: { ref: string; fileId: string; filename: string; pageNo: number; text: string }[] = [];
  for (const s of chapter.sources) {
    const file = files.find((f) => f.id === s.fileId);
    if (!file) continue;
    for (const page of file.pages) {
      if (!s.pages.includes(page.pageNo)) continue;
      let text = page.text;
      const sp = chapter.span && chapter.span.fileId === file.id ? chapter.span : null;
      if (sp) {
        const lines = text.split("\n");
        const start = page.pageNo === sp.from[0] ? sp.from[1] : 0;
        const end = sp.to && page.pageNo === sp.to[0] ? sp.to[1] : lines.length;
        text = lines.slice(start, end).join("\n").trim();
      }
      if (text) out.push({ ref: file.ref, fileId: file.id, filename: file.filename, pageNo: page.pageNo, text });
    }
  }
  return out;
}

// ---- the analysis ---------------------------------------------------------------------

export type Priority = "must" | "high" | "low";
export const PRIORITY_LABELS: Record<Priority, string> = { must: "Must-Master", high: "High Probability", low: "Low Yield" };

export interface TopicStat {
  key: string;
  title: string;
  questionCount: number;
  share: number;
  marks: number;
  marksShare: number | null;
  byKind: Record<"exam" | "interro" | "td" | "tp", number>;
  papersWithTopic: number;
  years: string[];
  priority: Priority;
  priorityReason: string;
  confidence: "evidence" | "weak" | "unvalidated";
  evidence: string[];
  editedByStudent?: boolean;
}

export interface PaperProfile {
  papers: number;
  durationMin: number | null;
  totalMarks: number | null;
  avgQuestions: number | null;
  marksKnownFor: number;
  formats: { format: QuestionFormat; count: number }[];
}

/** What the statistics need to know about a file, kept in the result so edits can recompute without re-reading files. */
export interface FileMeta {
  id: string;
  ref: string;
  filename: string;
  kind: FileKind;
  year: string | null;
  series: string | null;
  pages: number;
  durationMin: number | null;
  materials: string | null;
  calculator: string | null;
}

export interface AnalysisResult {
  version: 1;
  engine: "heuristic" | "model-assisted";
  /** False when there are no exams or interros: pattern claims are then unvalidated. */
  validated: boolean;
  denominators: { files: number; assessmentFiles: number; questions: number; examQuestions: number; totalMarksKnown: number; exams: number; interros: number; tds: number; tps: number };
  files: FileMeta[];
  chapters: Chapter[];
  topics: TopicStat[];
  formats: { format: QuestionFormat; count: number; share: number; examples: string[] }[];
  courseQuestionTrack: { exists: boolean; count: number; evidence: string[]; note: string };
  examProfile: { exam: PaperProfile; interro: PaperProfile; allowedMaterials: string | null; notes: string[] };
  yearTrend: { year: string; counts: Record<string, number> }[];
  flags: { level: "warn" | "info"; text: string }[];
  questions: Question[];
  edited?: boolean;
}

export function fileMeta(f: SourceFile): FileMeta {
  const head = norm(f.pages[0]?.text.slice(0, 1500) ?? "");
  const d = /duree\s*:?\s*(\d{1,2})\s*h\s*(\d{1,2})?|duration\s*:?\s*(\d{1,2})\s*h(?:ours?)?\s*(\d{1,2})?|(?:duree|duration|time)\s*:?\s*(\d{2,3})\s*min/.exec(head);
  return {
    id: f.id,
    ref: f.ref,
    filename: f.filename,
    kind: f.kind,
    year: f.year,
    series: f.series,
    pages: f.pages.length,
    durationMin: d ? (d[5] ? Number(d[5]) : Number(d[1] ?? d[3]) * 60 + Number(d[2] ?? d[4] ?? 0)) : null,
    materials: /documents? non autorises?|closed[- ]book|sans documents?/.test(head) ? "Documents not allowed (stated on a paper)" : /documents? autorises?|open[- ]book/.test(head) ? "Documents allowed (stated on a paper)" : null,
    calculator: /calculatrices? (non autorisees?|interdites?)/.test(head) ? "Calculator not allowed." : /calculatrices? autorisees?/.test(head) ? "Calculator allowed." : null,
  };
}

function paperProfile(files: FileMeta[], qs: Question[]): PaperProfile {
  const durations = files.map((f) => f.durationMin).filter((d): d is number => d != null);
  const totals: number[] = [];
  for (const f of files) {
    const mine = qs.filter((q) => q.fileId === f.id);
    if (mine.length && mine.every((q) => q.marks != null)) totals.push(mine.reduce((s, q) => s + q.marks!, 0));
  }
  const mode = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => xs.filter((v) => v === b).length - xs.filter((v) => v === a).length)[0] : null);
  const counts = new Map<QuestionFormat, number>();
  for (const q of qs) counts.set(q.format, (counts.get(q.format) ?? 0) + 1);
  return {
    papers: files.length,
    durationMin: mode(durations),
    totalMarks: mode(totals),
    avgQuestions: files.length ? Number((qs.length / files.length).toFixed(1)) : null,
    marksKnownFor: totals.length,
    formats: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([format, count]) => ({ format, count })),
  };
}

export type QuestionOverride = Partial<Pick<Question, "topicKey" | "format" | "difficulty">>;

/** Segment every paper and match every question to a chapter. */
export function assignQuestions(files: SourceFile[], chapters: Chapter[]): Question[] {
  const assess = files.filter((f) => ["exam", "interro", "td", "tp"].includes(f.kind));
  const questions = assess.flatMap((f) => segmentQuestions(f));
  const fileOf = new Map(files.map((f) => [f.id, f]));
  const chapterText = chapters.map((c) => tokens(c.title + " " + c.title + " " + chapterPages(c, files).map((p) => p.text).join(" ")));
  const vecs = tfidf([...chapterText, ...questions.map((q) => tokens(q.text))]);
  const chapterVecs = vecs.slice(0, chapters.length);
  questions.forEach((q, i) => {
    const file = fileOf.get(q.fileId)!;
    const sims = chapterVecs.map((cv) => cosine(cv, vecs[chapters.length + i]));
    // A TD sheet that defines a chapter belongs to it outright.
    const own = chapters.findIndex((c) => c.origin === "td-series" && c.sources.some((s) => s.fileId === file.id));
    if (own >= 0 && file.kind === "td") sims[own] += 1;
    else if (file.series && chapters.length > 1 && (file.kind === "td" || file.kind === "tp")) {
      const idx = Number(file.series) - 1;
      if (idx >= 0 && idx < chapters.length) sims[idx] += 0.15;
    }
    const ranked = sims.map((s, k) => [s, k] as const).sort((a, b) => b[0] - a[0]);
    const [best, second] = ranked;
    if (chapters.length === 1) q.topicKey = chapters[0].key;
    else if (best[0] <= 0.01) {
      q.topicKey = null;
      q.confidence = Math.min(q.confidence, 0.2);
    } else {
      q.topicKey = chapters[best[1]].key;
      const margin = second ? (best[0] - second[0]) / best[0] : 1;
      q.confidence = Number(Math.min(q.confidence, 0.4 + 0.6 * margin).toFixed(2));
    }
  });
  return questions;
}

/** All counts, shares and priorities, computed from question records. No model is involved here. */
export function computeStats(input: { engine: AnalysisResult["engine"]; files: FileMeta[]; chapters: Chapter[]; questions: Question[] }): AnalysisResult {
  const { files, chapters, questions } = input;
  const flags: AnalysisResult["flags"] = [];
  const fileOf = new Map(files.map((f) => [f.id, f]));
  const kindOf = (q: Question) => fileOf.get(q.fileId)!.kind as "exam" | "interro" | "td" | "tp";
  const assessCount = files.filter((f) => ["exam", "interro", "td", "tp"].includes(f.kind)).length;
  const exams = files.filter((f) => f.kind === "exam");
  const interros = files.filter((f) => f.kind === "interro");
  const papers = [...exams, ...interros];
  const active = new Set(chapters.filter((c) => !c.excluded).map((c) => c.key));
  const paperQs = questions.filter((q) => kindOf(q) === "exam" || kindOf(q) === "interro");
  const validated = papers.length > 0;
  const assigned = questions.filter((q) => q.topicKey && active.has(q.topicKey));
  const paperAssigned = assigned.filter((q) => kindOf(q) === "exam" || kindOf(q) === "interro");
  const marksKnown = paperAssigned.filter((q) => q.marks != null);
  const totalMarks = marksKnown.reduce((s, q) => s + q.marks!, 0);
  const useMarks = paperAssigned.length > 0 && marksKnown.length / paperAssigned.length >= 0.7;
  const tdQs = assigned.filter((q) => kindOf(q) === "td" || kindOf(q) === "tp");

  const unassigned = questions.filter((q) => !q.topicKey);
  if (unassigned.length) flags.push({ level: "warn", text: `${unassigned.length} question(s) could not be matched to a chapter and are not counted in topic weights. Assign them below.` });
  const shaky = questions.filter((q) => q.topicKey && q.confidence < 0.5).length;
  if (shaky) flags.push({ level: "info", text: `${shaky} question(s) were matched to a chapter with low confidence.` });
  if (!validated && assessCount) flags.push({ level: "warn", text: "No past exams or interros were supplied. Priorities rest on TDs and course material only and are not validated against real papers." });
  if (!assessCount) flags.push({ level: "warn", text: "No TDs, interros or exams were supplied. This is a content-first outline with no assessment evidence." });
  if (validated && !useMarks) flags.push({ level: "info", text: `Marks were readable for ${marksKnown.length} of ${paperAssigned.length} paper questions, so weighting uses question counts rather than marks.` });
  if (validated && papers.length < 2) flags.push({ level: "info", text: "Only one past paper was supplied. Recurrence across years cannot be established from a single paper." });

  const n = Math.max(1, active.size);
  const topics: TopicStat[] = chapters.map((c) => {
    const mine = assigned.filter((q) => q.topicKey === c.key);
    const inPapers = mine.filter((q) => kindOf(q) === "exam" || kindOf(q) === "interro");
    const marks = inPapers.reduce((s, q) => s + (q.marks ?? 0), 0);
    const paperShare = paperAssigned.length ? (useMarks && totalMarks ? marks / totalMarks : inPapers.length / paperAssigned.length) : 0;
    const tdShare = tdQs.length ? mine.filter((q) => kindOf(q) === "td" || kindOf(q) === "tp").length / tdQs.length : 0;
    const papersWithTopic = new Set(inPapers.map((q) => q.fileId)).size;
    const recurrence = papers.length ? papersWithTopic / papers.length : 0;
    const score = validated ? 0.65 * paperShare + 0.35 * tdShare : tdShare;
    let priority: Priority;
    let reason: string;
    if (validated) {
      const pct = `${Math.round(paperShare * 100)}% of ${useMarks ? "marks" : "questions"} across ${papers.length} paper(s)`;
      if (score >= Math.max(1.4 / n, 0.18) || (recurrence >= 0.6 && papers.length >= 2)) {
        priority = "must";
        reason = `${pct}; appears in ${papersWithTopic} of ${papers.length} papers.`;
      } else if (inPapers.length > 0 || score >= 0.5 / n) {
        priority = "high";
        reason = inPapers.length ? `${pct}; appears in ${papersWithTopic} of ${papers.length} papers.` : `Not in the supplied papers, but ${Math.round(tdShare * 100)}% of TD questions.`;
      } else {
        priority = "low";
        reason = `Absent from the ${papers.length} supplied paper(s) and light in TDs. It can still be examined.`;
      }
    } else if (tdQs.length) {
      priority = tdShare >= 1.4 / n ? "must" : tdShare >= 0.5 / n ? "high" : "low";
      reason = `Unvalidated: ${Math.round(tdShare * 100)}% of ${tdQs.length} TD/TP questions, no past papers.`;
    } else {
      priority = "high";
      reason = "Unvalidated: no assessment files, so no topic can be ranked above another.";
    }
    return {
      key: c.key,
      title: c.title,
      questionCount: mine.length,
      share: assigned.length ? mine.length / assigned.length : 0,
      marks,
      marksShare: useMarks && totalMarks ? marks / totalMarks : null,
      byKind: { exam: mine.filter((q) => kindOf(q) === "exam").length, interro: mine.filter((q) => kindOf(q) === "interro").length, td: mine.filter((q) => kindOf(q) === "td").length, tp: mine.filter((q) => kindOf(q) === "tp").length },
      papersWithTopic,
      years: [...new Set(inPapers.map((q) => fileOf.get(q.fileId)!.year).filter((y): y is string => !!y))].sort(),
      priority,
      priorityReason: reason,
      confidence: !validated ? "unvalidated" : papers.length < 2 || mine.length === 0 || mine.some((q) => q.confidence < 0.5) ? "weak" : "evidence",
      evidence: mine.map((q) => q.id),
    };
  });

  const fmt = new Map<QuestionFormat, string[]>();
  for (const q of questions) (fmt.get(q.format) ?? fmt.set(q.format, []).get(q.format)!).push(q.id);
  const formats = [...fmt.entries()].sort((a, b) => b[1].length - a[1].length).map(([format, ids]) => ({ format, count: ids.length, share: ids.length / questions.length, examples: ids.slice(0, 5) }));
  const cq = paperQs.filter((q) => q.format === "course-question");
  const years = [...new Set(papers.map((f) => f.year).filter((y): y is string => !!y))].sort();
  const yearTrend = years.map((year) => {
    const counts: Record<string, number> = {};
    for (const q of paperAssigned) if (fileOf.get(q.fileId)!.year === year) counts[q.topicKey!] = (counts[q.topicKey!] ?? 0) + 1;
    return { year, counts };
  });

  return {
    version: 1,
    engine: input.engine,
    validated,
    denominators: { files: files.length, assessmentFiles: assessCount, questions: questions.length, examQuestions: paperQs.length, totalMarksKnown: totalMarks, exams: exams.length, interros: interros.length, tds: files.filter((f) => f.kind === "td").length, tps: files.filter((f) => f.kind === "tp").length },
    files,
    chapters,
    topics,
    formats,
    courseQuestionTrack: {
      exists: cq.length > 0,
      count: cq.length,
      evidence: cq.map((q) => q.id),
      note: cq.length
        ? `${cq.length} recall-style question(s) found in ${new Set(cq.map((q) => q.fileId)).size} of ${papers.length} paper(s).`
        : validated
          ? `No recall-style course question found in the ${papers.length} supplied paper(s), so the course-question part is left out.`
          : "Cannot tell without past papers.",
    },
    examProfile: {
      exam: paperProfile(exams, questions.filter((q) => kindOf(q) === "exam")),
      interro: paperProfile(interros, questions.filter((q) => kindOf(q) === "interro")),
      allowedMaterials: papers.map((f) => f.materials).find(Boolean) ?? null,
      notes: [...new Set(papers.map((f) => f.calculator).filter((x): x is string => !!x))],
    },
    yearTrend,
    flags,
    questions,
  };
}

export function analyzeModule(files: SourceFile[], overrides: Record<string, QuestionOverride> = {}, engine: AnalysisResult["engine"] = "heuristic"): AnalysisResult {
  const chapters = buildOutline(files);
  const questions = assignQuestions(files, chapters);
  const keys = new Set(chapters.map((c) => c.key));
  for (const q of questions) {
    const o = overrides[q.id];
    if (!o) continue;
    // A model may refine a label but can never point at a chapter that does not exist.
    if (o.topicKey && keys.has(o.topicKey)) {
      q.topicKey = o.topicKey;
      q.confidence = Math.max(q.confidence, 0.7);
    }
    if (o.format) q.format = o.format;
    if (o.difficulty) q.difficulty = o.difficulty;
  }
  return computeStats({ engine, files: files.map(fileMeta), chapters, questions });
}

/** Student corrections applied on top of a computed analysis. All numbers are recomputed. */
export interface AnalysisEdits {
  chapters?: { key: string; title?: string; excluded?: boolean; priority?: Priority }[];
  order?: string[];
  questionTopics?: Record<string, string | null>;
}

export function applyEdits(result: AnalysisResult, edits: AnalysisEdits): AnalysisResult {
  const chapters = structuredClone(result.chapters);
  const questions = structuredClone(result.questions);
  const keys = new Set(chapters.map((c) => c.key));
  for (const [qid, topic] of Object.entries(edits.questionTopics ?? {})) {
    const q = questions.find((x) => x.id === qid);
    if (q && (topic === null || keys.has(topic))) {
      q.topicKey = topic;
      q.confidence = 1;
    }
  }
  for (const e of edits.chapters ?? []) {
    const c = chapters.find((x) => x.key === e.key);
    if (!c) continue;
    if (e.title?.trim()) c.title = e.title.trim().slice(0, 120);
    if (typeof e.excluded === "boolean") c.excluded = e.excluded;
  }
  if (edits.order?.length) {
    const pos = new Map(edits.order.map((k, i) => [k, i]));
    chapters.sort((a, b) => (pos.get(a.key) ?? 999) - (pos.get(b.key) ?? 999));
  }
  const out = computeStats({ engine: result.engine, files: result.files, chapters, questions });
  // Carry earlier manual priorities forward, then apply new ones.
  const manual = new Map(result.topics.filter((t) => t.editedByStudent).map((t) => [t.key, t.priority]));
  for (const e of edits.chapters ?? []) if (e.priority) manual.set(e.key, e.priority);
  for (const t of out.topics) {
    const p = manual.get(t.key);
    if (p && p !== t.priority) {
      t.priorityReason = `Set by you. Computed from evidence: ${PRIORITY_LABELS[t.priority]} — ${t.priorityReason}`;
      t.priority = p;
      t.editedByStudent = true;
    }
  }
  out.edited = true;
  return out;
}
