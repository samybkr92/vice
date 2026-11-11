/**
 * Typed, versioned preference schema.
 *
 * - `Prefs` is the current shape (schemaVersion 2).
 * - `migratePrefs` upgrades any older or partial payload and never throws: unknown or invalid
 *   values fall back to defaults so a stale client cannot corrupt stored settings.
 * - `effectivePrefs` layers defaults <- user prefs <- project overrides.
 * - Every field is tagged in PREF_META with what it affects, so the UI can label reader-only
 *   options honestly.
 */
import { z } from "zod";
import { ensureReadable } from "./contrast";

export const PREFS_VERSION = 2;

export const SECTION_KEYS = [
  "overview",
  "course",
  "prerequisites",
  "diagrams",
  "drills",
  "tds",
  "tps",
  "interros",
  "exams",
  "mocks",
  "courseQuestions",
  "tips",
  "formulaSheet",
  "glossary",
  "recall",
  "studyPlan",
  "sources",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LABELS: Record<SectionKey, string> = {
  overview: "Overview & exam profile",
  course: "Course chapters",
  prerequisites: "Prerequisites",
  diagrams: "Diagrams",
  drills: "Per-chapter drill banks",
  tds: "TDs with solutions",
  tps: "TPs / labs",
  interros: "Real interros",
  exams: "Real exams",
  mocks: "Generated mock papers",
  courseQuestions: "Course questions",
  tips: "Tips & strategy",
  formulaSheet: "Formula & definition sheet",
  glossary: "Glossary",
  recall: "Recall cards",
  studyPlan: "Study plan",
  sources: "Sources & provenance",
};

/** Sections whose removal makes the guide less complete; the UI warns before disabling. */
export const CORE_SECTIONS: SectionKey[] = ["course", "drills", "tds", "interros", "exams", "mocks"];

export const GUIDE_PRESETS = ["detailed", "normal", "medium", "short", "night-before", "custom"] as const;
export type GuidePreset = (typeof GUIDE_PRESETS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const lang = z.enum(["en", "fr", "ar"]);

const sectionsEnabledDefault = Object.fromEntries(SECTION_KEYS.map((k) => [k, true])) as Record<SectionKey, boolean>;

export const PrefsSchema = z.object({
  schemaVersion: z.literal(PREFS_VERSION),
  guide: z.object({
    preset: z.enum(GUIDE_PRESETS),
    explanationDepth: z.number().int().min(1).max(5),
    examplesPerConcept: z.number().int().min(0).max(5),
    drillsPerChapter: z.number().int().min(0).max(60),
    solutionDetail: z.enum(["full", "standard", "brief"]),
    studyHoursAvailable: z.number().min(0).max(2000).nullable(),
  }),
  language: z.object({
    primary: lang,
    secondary: z.enum(["none", "en", "fr", "ar"]),
    keepSourceTerms: z.boolean(),
  }),
  learning: z.object({
    style: z.enum(["balanced", "examples-first", "intuition-first", "formal-first", "visual", "step-by-step", "concise-reference"]),
  }),
  sections: z.object({
    order: z.array(z.enum(SECTION_KEYS)),
    enabled: z.record(z.enum(SECTION_KEYS), z.boolean()),
  }),
  assessment: z.object({
    difficulty: z.enum(["match", "slightly-harder", "harder"]),
    challengeRatio: z.number().min(0).max(0.5),
    mockInterros: z.number().int().min(0).max(12),
    mockExams: z.number().int().min(0).max(20),
    timed: z.boolean(),
    answerReveal: z.enum(["after-attempt", "per-question", "always-visible"]),
    gradingStrictness: z.enum(["lenient", "standard", "strict"]),
    hints: z.boolean(),
    showMarkingScheme: z.boolean(),
    questionFormats: z.enum(["match-source", "more-proofs", "more-computation", "more-code"]),
  }),
  visual: z.object({
    theme: z.enum(["system", "light", "dark"]),
    palette: z.enum(["grid", "sand", "forest", "plum", "custom"]),
    accent: hex,
    background: hex.nullable(),
    fontFamily: z.enum(["serif", "sans", "mono", "readable"]),
    fontScale: z.number().min(0.85).max(1.5),
    lineHeight: z.number().min(1.3).max(2.1),
    density: z.enum(["comfortable", "compact"]),
    contentWidth: z.enum(["narrow", "medium", "wide"]),
    cardShape: z.enum(["soft", "sharp", "round"]),
    diagramPalette: z.enum(["theme", "mono", "vivid"]),
    syntaxTheme: z.enum(["theme", "light", "dark"]),
    printFriendly: z.boolean(),
  }),
  organization: z.object({
    citationStyle: z.enum(["inline", "footnote", "hidden"]),
    tocDepth: z.number().int().min(1).max(3),
    showReadTime: z.boolean(),
    standaloneModuleFiles: z.boolean(),
    exportFormat: z.enum(["html"]),
  }),
  reading: z.object({
    reducedMotion: z.enum(["system", "on", "off"]),
    focusMode: z.boolean(),
  }),
});
export type Prefs = z.infer<typeof PrefsSchema>;

export const DEFAULT_PREFS: Prefs = {
  schemaVersion: PREFS_VERSION,
  guide: { preset: "normal", explanationDepth: 3, examplesPerConcept: 2, drillsPerChapter: 20, solutionDetail: "full", studyHoursAvailable: null },
  language: { primary: "en", secondary: "none", keepSourceTerms: true },
  learning: { style: "balanced" },
  sections: { order: [...SECTION_KEYS], enabled: sectionsEnabledDefault },
  assessment: {
    difficulty: "match",
    challengeRatio: 0.2,
    mockInterros: 6,
    mockExams: 10,
    timed: true,
    answerReveal: "after-attempt",
    gradingStrictness: "standard",
    hints: true,
    showMarkingScheme: true,
    questionFormats: "match-source",
  },
  visual: {
    theme: "system",
    palette: "grid",
    accent: "#c8391f",
    background: null,
    fontFamily: "serif",
    fontScale: 1,
    lineHeight: 1.65,
    density: "comfortable",
    contentWidth: "medium",
    cardShape: "soft",
    diagramPalette: "theme",
    syntaxTheme: "theme",
    printFriendly: true,
  },
  organization: { citationStyle: "inline", tocDepth: 2, showReadTime: true, standaloneModuleFiles: true, exportFormat: "html" },
  reading: { reducedMotion: "system", focusMode: false },
};

/** What each preset means for generation. `custom` keeps whatever the granular controls say. */
export const PRESET_INFO: Record<
  GuidePreset,
  { label: string; blurb: string; disclosure?: string; values?: Pick<Prefs["guide"], "explanationDepth" | "examplesPerConcept" | "drillsPerChapter" | "solutionDetail"> }
> = {
  detailed: {
    label: "Detailed",
    blurb: "Full derivations, several worked examples per concept, expanded solutions and the broadest practice.",
    values: { explanationDepth: 5, examplesPerConcept: 3, drillsPerChapter: 30, solutionDetail: "full" },
  },
  normal: {
    label: "Normal",
    blurb: "A complete, self-sufficient course with balanced examples and full exam coverage.",
    values: { explanationDepth: 3, examplesPerConcept: 2, drillsPerChapter: 20, solutionDetail: "full" },
  },
  medium: {
    label: "Medium",
    blurb: "Tighter wording and fewer repeated examples. Every definition, method and prerequisite is kept.",
    disclosure: "Medium trims repeated examples and narrative. Nothing exam-relevant is dropped.",
    values: { explanationDepth: 2, examplesPerConcept: 1, drillsPerChapter: 20, solutionDetail: "standard" },
  },
  short: {
    label: "Short",
    blurb: "High-density revision: key concepts, formulas, methods and one representative example each.",
    disclosure: "Short is a revision guide, not a full textbook. Derivations, extra examples and long explanations are left out. Regenerate as Normal or Detailed for the complete course.",
    values: { explanationDepth: 1, examplesPerConcept: 1, drillsPerChapter: 10, solutionDetail: "brief" },
  },
  "night-before": {
    label: "Night Before the Exam",
    blurb: "Cram sheet built from the evidence: priority order, likely question forms, formulas, traps, a time-boxed plan and a short diagnostic set.",
    disclosure:
      "Night Before is a cram view. It cannot guarantee a pass, and low-priority topics can still appear on the paper. Full chapters, drill banks and mock papers are omitted from this version.",
    values: { explanationDepth: 1, examplesPerConcept: 1, drillsPerChapter: 0, solutionDetail: "brief" },
  },
  custom: { label: "Custom", blurb: "Set depth, examples, drills and solution detail yourself." },
};

export type PrefEffect = "generation" | "rendering" | "reader";
/** Where a preference takes effect. Reader-only options never change the generated artifact. */
export const PREF_META: Record<string, PrefEffect> = {
  guide: "generation",
  language: "generation",
  learning: "generation",
  sections: "generation",
  "assessment.difficulty": "generation",
  "assessment.challengeRatio": "generation",
  "assessment.mockInterros": "generation",
  "assessment.mockExams": "generation",
  "assessment.questionFormats": "generation",
  "assessment.timed": "reader",
  "assessment.answerReveal": "reader",
  "assessment.gradingStrictness": "reader",
  "assessment.hints": "rendering",
  "assessment.showMarkingScheme": "rendering",
  visual: "rendering",
  organization: "rendering",
  reading: "reader",
};

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** v1 -> v2: `guide.size` became `guide.preset`; `visual.dark` became `visual.theme`; sections were a flat list. */
function migrateV1toV2(v1: Json): Json {
  const out: Json = { ...v1, schemaVersion: 2 };
  const guide = isObj(v1.guide) ? { ...v1.guide } : {};
  if (typeof guide.size === "string" && guide.preset === undefined) {
    guide.preset = guide.size === "long" ? "detailed" : guide.size;
    delete guide.size;
  }
  out.guide = guide;
  const visual = isObj(v1.visual) ? { ...v1.visual } : {};
  if (typeof visual.dark === "boolean" && visual.theme === undefined) {
    visual.theme = visual.dark ? "dark" : "light";
    delete visual.dark;
  }
  out.visual = visual;
  if (Array.isArray(v1.sections)) {
    const listed = v1.sections.filter((s): s is SectionKey => (SECTION_KEYS as readonly string[]).includes(s as string));
    out.sections = { order: [...SECTION_KEYS], enabled: Object.fromEntries(SECTION_KEYS.map((k) => [k, listed.includes(k)])) };
  }
  return out;
}

const MIGRATIONS: Record<number, (p: Json) => Json> = { 1: migrateV1toV2 };

/** Deep-merge `patch` onto `base`, keeping only keys that exist in `base` and pass that leaf's validation. */
function mergeValid<T>(base: T, patch: unknown, schema: z.ZodType): T {
  if (!isObj(base) || !isObj(patch)) {
    const r = schema.safeParse(patch);
    return r.success ? (r.data as T) : base;
  }
  const shape = (schema as unknown as { shape?: Record<string, z.ZodType> }).shape;
  if (!shape) {
    const r = schema.safeParse({ ...(base as Json), ...patch });
    return r.success ? (r.data as T) : base;
  }
  const out: Json = { ...(base as Json) };
  for (const key of Object.keys(shape)) {
    if (key in patch) out[key] = mergeValid((base as Json)[key], patch[key], shape[key]);
  }
  return out as T;
}

export interface MigrationResult {
  prefs: Prefs;
  migratedFrom: number | null;
  notes: string[];
}

/** Upgrade any stored or client-supplied payload to the current schema. Never throws. */
export function migratePrefs(raw: unknown): MigrationResult {
  const notes: string[] = [];
  if (!isObj(raw)) return { prefs: structuredClone(DEFAULT_PREFS), migratedFrom: null, notes: ["No stored preferences; defaults applied."] };
  let cur: Json = raw;
  const startVersion = typeof cur.schemaVersion === "number" ? cur.schemaVersion : 1;
  let version = startVersion;
  if (version > PREFS_VERSION) {
    notes.push(`Preferences were written by a newer version (v${version}); unknown fields were ignored.`);
    version = PREFS_VERSION;
  }
  while (version < PREFS_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    cur = step(cur);
    version += 1;
  }
  let prefs = mergeValid(structuredClone(DEFAULT_PREFS), { ...cur, schemaVersion: PREFS_VERSION }, PrefsSchema);
  prefs = normalizePrefs(prefs, notes);
  const final = PrefsSchema.safeParse(prefs);
  if (!final.success) {
    notes.push("Stored preferences were invalid; defaults applied.");
    return { prefs: structuredClone(DEFAULT_PREFS), migratedFrom: startVersion, notes };
  }
  return { prefs: final.data, migratedFrom: startVersion < PREFS_VERSION ? startVersion : null, notes };
}

/** Cross-field rules: preset values, complete section order, readable colours. */
export function normalizePrefs(input: Prefs, notes: string[] = []): Prefs {
  const prefs = structuredClone(input);
  const preset = PRESET_INFO[prefs.guide.preset].values;
  if (preset) Object.assign(prefs.guide, preset);
  const seen = new Set<SectionKey>();
  const order = prefs.sections.order.filter((k) => (seen.has(k) ? false : (seen.add(k), true)));
  for (const k of SECTION_KEYS) if (!seen.has(k)) order.push(k);
  prefs.sections.order = order;
  for (const k of SECTION_KEYS) if (typeof prefs.sections.enabled[k] !== "boolean") prefs.sections.enabled[k] = true;
  if (prefs.language.secondary === prefs.language.primary) prefs.language.secondary = "none";
  if (prefs.visual.palette === "custom") {
    const fixed = ensureReadable({ accent: prefs.visual.accent, background: prefs.visual.background });
    if (fixed.changed) {
      prefs.visual.accent = fixed.accent;
      prefs.visual.background = fixed.background;
      notes.push(...fixed.notes);
    }
  } else {
    prefs.visual.background = null;
    prefs.visual.accent = PALETTES[prefs.visual.palette].accent;
  }
  return prefs;
}

export const PALETTES: Record<Exclude<Prefs["visual"]["palette"], "custom">, { label: string; accent: string; light: string; dark: string }> = {
  grid: { label: "Grid (vermilion on paper)", accent: "#c8391f", light: "#f7f4ee", dark: "#121417" },
  sand: { label: "Sand (ochre)", accent: "#8a5a00", light: "#f8f3e6", dark: "#17140e" },
  forest: { label: "Forest (green)", accent: "#1f6f4a", light: "#f2f6f1", dark: "#0f1512" },
  plum: { label: "Plum (violet)", accent: "#7a3b8f", light: "#f6f2f7", dark: "#151117" },
};

/** Project overrides are a sparse patch; only valid leaves survive. */
export function effectivePrefs(userPrefs: unknown, projectOverride?: unknown): Prefs {
  const base = migratePrefs(userPrefs).prefs;
  if (!isObj(projectOverride)) return base;
  return normalizePrefs(mergeValid(base, projectOverride, PrefsSchema));
}

/** Apply a sparse patch from a settings form and return a fully valid Prefs. */
export function applyPrefsPatch(current: Prefs, patch: unknown): Prefs {
  return normalizePrefs(mergeValid(structuredClone(current), patch, PrefsSchema));
}

export function sectionEnabled(prefs: Prefs, key: SectionKey): boolean {
  return prefs.sections.enabled[key] !== false;
}

export const LANGUAGE_LABELS: Record<"en" | "fr" | "ar", string> = { en: "English", fr: "Français", ar: "العربية" };
export const isRtl = (l: string) => l === "ar";
