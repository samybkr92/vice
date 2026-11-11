/**
 * Stage 0 — inventory: classify by content, detect year/series, detect duplicates, coverage matrix.
 * Pure functions; no I/O. Everything here is heuristic and reports its own confidence so the
 * student can correct it before analysis.
 */
export const FILE_KINDS = ["course", "td", "tp", "interro", "exam", "correction", "syllabus", "other"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const KIND_LABELS: Record<FileKind, string> = {
  course: "Course / lecture",
  td: "TD / tutorial",
  tp: "TP / lab",
  interro: "Interro / quiz",
  exam: "Exam",
  correction: "Correction / solution",
  syllabus: "Syllabus",
  other: "Other",
};

export const stripAccents = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
const norm = (s: string) => stripAccents(s).toLowerCase();

interface Signal {
  kind: FileKind;
  re: RegExp;
  w: number;
  why: string;
}
const SIGNALS: Signal[] = [
  { kind: "correction", re: /\b(corrige|corriges|correction|corrige[- ]type|solutions?|answer key|model answers?)\b/, w: 5, why: "mentions a correction/solution" },
  { kind: "exam", re: /\b(examen|exam|examination|emd|epreuve finale|rattrapage|session (normale|de rattrapage)|final exam|midterm|partiel)\b/, w: 4, why: "mentions an exam" },
  { kind: "interro", re: /\b(interro|interrogation|micro[- ]?interrogation|quiz|controle continu|test n|devoir surveille|short test)\b/, w: 4, why: "mentions an interro/quiz" },
  { kind: "td", re: /\b(td|travaux diriges|serie d'?exercices|serie n|fiche de td|tutorial|exercise sheet|problem set|feuille d'?exercices)\b/, w: 4, why: "mentions a TD/tutorial series" },
  { kind: "tp", re: /\b(tp|travaux pratiques|lab|laboratory|compte[- ]rendu|practical work|manipulation)\b/, w: 4, why: "mentions a TP/lab" },
  { kind: "syllabus", re: /\b(syllabus|programme du module|plan du cours|course outline|objectifs du cours|contenu de la matiere|canevas)\b/, w: 5, why: "looks like a syllabus" },
  { kind: "course", re: /\b(chapitre|chapter|cours|lecture|lesson|lecon|introduction|definition|theoreme|theorem|proposition|rappel)\b/, w: 2, why: "reads like course material" },
];
const ASSESSMENT_HINTS = /\b(duree|duration|bareme|documents? (non )?autorises?|calculatrices?|nom\s*:|prenom|matricule|pts|points|marks)\b/g;
const QUESTION_MARKERS = /^\s*(exercice|exercise|probleme|problem|question)\s*(n[°o]\s*)?\d+/gim;

export interface Classification {
  kind: FileKind;
  confidence: number;
  reason: string;
  year: string | null;
  series: string | null;
}

export function classifyFile(filename: string, pages: string[]): Classification {
  const name = norm(filename.replace(/[_\-.]+/g, " "));
  const head = norm(pages.slice(0, 2).join("\n").slice(0, 1800));
  const body = norm(pages.join("\n").slice(0, 40000));
  const score = new Map<FileKind, number>();
  const why = new Map<FileKind, string[]>();
  const add = (k: FileKind, w: number, r: string) => {
    score.set(k, (score.get(k) ?? 0) + w);
    (why.get(k) ?? why.set(k, []).get(k)!).push(r);
  };
  for (const s of SIGNALS) {
    if (s.re.test(head)) add(s.kind, s.w, `first page ${s.why}`);
    if (s.re.test(name)) add(s.kind, s.w * 0.75, `filename ${s.why}`);
  }
  const qCount = (body.match(QUESTION_MARKERS) ?? []).length;
  const hints = (head.match(ASSESSMENT_HINTS) ?? []).length;
  const chars = body.length;
  if (qCount >= 2) {
    add("td", 1.5, `${qCount} numbered exercises`);
    if (hints >= 2) {
      add("exam", 2, "duration/marks header");
      add("interro", 1.5, "duration/marks header");
    }
  }
  if (qCount === 0 && chars > 6000) add("course", 2.5, "long text without numbered exercises");
  if ((score.get("exam") ?? 0) > 0 && (score.get("interro") ?? 0) > 0) {
    // Short papers are more likely interros.
    add(chars < 2500 ? "interro" : "exam", 0.5, "length");
  }
  // A correction of an exam is still a correction; the paired paper is found by year/series.
  const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]);
  const ys = detectYear(filename + "\n" + pages.slice(0, 1).join("\n").slice(0, 1500));
  const series = detectSeries(filename + "\n" + pages.slice(0, 1).join("\n").slice(0, 600));
  if (!ranked.length || ranked[0][1] < 2) return { kind: "other", confidence: 0.3, reason: "No clear signal in the content or filename.", year: ys, series };
  const [top, second] = ranked;
  const margin = second ? (top[1] - second[1]) / top[1] : 1;
  const confidence = Math.max(0.35, Math.min(0.97, 0.45 + 0.35 * margin + Math.min(0.2, top[1] / 40)));
  return { kind: top[0], confidence: Number(confidence.toFixed(2)), reason: [...new Set(why.get(top[0]))].slice(0, 3).join("; "), year: ys, series };
}

export function detectYear(text: string): string | null {
  const t = text.replace(/[_]/g, " ");
  const range = /\b(20\d{2})\s*[/\-–]\s*(20\d{2}|\d{2})\b/.exec(t);
  if (range) {
    const a = Number(range[1]);
    const b = range[2].length === 2 ? Number(String(a).slice(0, 2) + range[2]) : Number(range[2]);
    if (b === a + 1) return `${a}/${b}`;
  }
  const single = /(?<!\d)(20[0-4]\d)(?!\d)/.exec(t);
  return single ? single[1] : null;
}

export function detectSeries(text: string): string | null {
  const t = norm(text.replace(/[_\-.]+/g, " "));
  const m = /\b(?:td|tp|serie|series|interro|interrogation|test|fiche|sheet|chapitre|chapter)\s*(?:n[°o]?\s*)?(\d{1,2})\b/.exec(t);
  return m ? String(Number(m[1])) : null;
}

/** Which module does a file belong to, when a project has several. Null = ask the student. */
export function guessModule(filename: string, firstPage: string, modules: { id: string; name: string }[]): string | null {
  if (modules.length === 1) return modules[0].id;
  const hay = " " + norm(filename.replace(/[_\-.]+/g, " ") + " " + firstPage.slice(0, 800)) + " ";
  let best: { id: string; score: number } | null = null;
  let tie = false;
  for (const m of modules) {
    const tokens = norm(m.name).split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    const acronym = norm(m.name).split(/[^a-z0-9]+/).filter(Boolean).map((t) => t[0]).join("");
    let score = tokens.filter((t) => hay.includes(t)).length / Math.max(1, tokens.length);
    if (acronym.length >= 2 && new RegExp(`[^a-z0-9]${acronym}[^a-z0-9]`).test(hay)) score = Math.max(score, 0.8);
    if (score > 0 && (!best || score > best.score)) {
      best = { id: m.id, score };
      tie = false;
    } else if (best && score === best.score && score > 0) tie = true;
  }
  return best && best.score >= 0.5 && !tie ? best.id : null;
}

// ---- duplicates -------------------------------------------------------------------------

const SIG_SIZE = 64;
function fnv(s: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** MinHash signature over 4-word shingles of normalised text. Empty array when there is too little text. */
export function textSignature(text: string): number[] {
  const words = norm(text).split(/[^a-z0-9؀-ۿ]+/).filter(Boolean);
  if (words.length < 12) return [];
  const sig = new Array<number>(SIG_SIZE).fill(0xffffffff);
  for (let i = 0; i + 4 <= words.length; i++) {
    const sh = words.slice(i, i + 4).join(" ");
    for (let k = 0; k < SIG_SIZE; k++) {
      const h = fnv(sh, k * 0x9e3779b1);
      if (h < sig[k]) sig[k] = h;
    }
  }
  return sig;
}

export function signatureSimilarity(a: number[], b: number[]): number {
  if (a.length !== SIG_SIZE || b.length !== SIG_SIZE) return 0;
  let same = 0;
  for (let i = 0; i < SIG_SIZE; i++) if (a[i] === b[i]) same++;
  return same / SIG_SIZE;
}

export interface DupCandidate {
  id: string;
  sha256: string;
  sig: number[];
}
export interface DupResult {
  /** exact = identical bytes; near = same text (re-export, re-scan); similar = overlapping but different content, kept. */
  relation: "exact" | "near" | "similar";
  otherId: string;
  similarity: number;
}
export const NEAR_DUPLICATE = 0.92;
export const SIMILAR = 0.55;

export function findDuplicate(file: DupCandidate, earlier: DupCandidate[]): DupResult | null {
  let best: DupResult | null = null;
  for (const o of earlier) {
    if (o.sha256 === file.sha256) return { relation: "exact", otherId: o.id, similarity: 1 };
    const sim = signatureSimilarity(file.sig, o.sig);
    if (sim >= SIMILAR && (!best || sim > best.similarity)) best = { relation: sim >= NEAR_DUPLICATE ? "near" : "similar", otherId: o.id, similarity: Number(sim.toFixed(2)) };
  }
  return best;
}

// ---- coverage ---------------------------------------------------------------------------

export interface InventoryFile {
  id: string;
  moduleId: string | null;
  kind: FileKind;
  year: string | null;
  series: string | null;
  usable: boolean;
}
export interface CoverageRow {
  moduleId: string;
  counts: Record<FileKind, number>;
  examYears: string[];
  interroYears: string[];
  correctionYears: string[];
  missing: { level: "blocker" | "gap" | "info"; text: string }[];
}

export function coverageMatrix(modules: { id: string; name: string }[], files: InventoryFile[]): CoverageRow[] {
  return modules.map((m) => {
    const mine = files.filter((f) => f.moduleId === m.id && f.usable);
    const counts = Object.fromEntries(FILE_KINDS.map((k) => [k, mine.filter((f) => f.kind === k).length])) as Record<FileKind, number>;
    const years = (k: FileKind) => [...new Set(mine.filter((f) => f.kind === k && f.year).map((f) => f.year!))].sort();
    const examYears = years("exam");
    const interroYears = years("interro");
    const correctionYears = years("correction");
    const missing: CoverageRow["missing"] = [];
    if (!mine.length) missing.push({ level: "blocker", text: "No readable files yet." });
    if (!counts.course) missing.push({ level: "gap", text: "No course/lecture material. Chapters would rest on TDs and papers only." });
    if (!counts.exam && !counts.interro) missing.push({ level: "gap", text: "No past exams or interros. Exam-pattern claims would be unvalidated." });
    if (!counts.td) missing.push({ level: "gap", text: "No TDs. Question style cannot be modelled on tutorial sheets." });
    const uncorrected = examYears.filter((y) => !correctionYears.includes(y));
    if (counts.exam && uncorrected.length) missing.push({ level: "info", text: `No correction found for exam year(s) ${uncorrected.join(", ")}. Solutions would be written for the guide.` });
    const nums = examYears.map((y) => Number(y.slice(0, 4))).sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let i = 1; i < nums.length; i++) for (let y = nums[i - 1] + 1; y < nums[i]; y++) gaps.push(y);
    if (gaps.length) missing.push({ level: "info", text: `Exam years missing between the ones supplied: ${gaps.join(", ")}.` });
    if (mine.some((f) => (f.kind === "exam" || f.kind === "interro") && !f.year)) missing.push({ level: "info", text: "Some papers have no detectable year. Add it so trends by year are accurate." });
    if (!counts.tp) missing.push({ level: "info", text: "No TP files. The TP part will be left out." });
    return { moduleId: m.id, counts, examYears, interroYears, correctionYears, missing };
  });
}
