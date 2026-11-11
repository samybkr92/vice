/**
 * Typed content AST for guides.
 *
 * Model output is never trusted HTML. Providers return JSON that must validate against these
 * schemas; the renderer (render.ts) is the only code that produces markup and it escapes every
 * string. Inline formatting is a tiny markup inside plain strings:
 *   **bold**  *emphasis*  `code`  $tex$  [[src:REF]]
 */
import { z } from "zod";

const text = z.string().max(20000);
const short = z.string().max(600);

export const DiagramSchema = z.discriminatedUnion("kind", [
  z.object({
    t: z.literal("diagram"),
    kind: z.literal("flow"),
    title: short,
    alt: text,
    nodes: z.array(z.object({ id: z.string().max(40), label: short, shape: z.enum(["box", "decision", "terminal"]).optional() })).min(1).max(24),
    edges: z.array(z.object({ from: z.string().max(40), to: z.string().max(40), label: short.optional() })).max(48),
  }),
  z.object({
    t: z.literal("diagram"),
    kind: z.literal("tree"),
    title: short,
    alt: text,
    nodes: z.array(z.object({ id: z.string().max(40), label: short, parent: z.string().max(40).nullable() })).min(1).max(40),
  }),
  z.object({
    t: z.literal("diagram"),
    kind: z.literal("sequence"),
    title: short,
    alt: text,
    actors: z.array(short).min(2).max(6),
    messages: z.array(z.object({ from: z.number().int().min(0), to: z.number().int().min(0), label: short })).min(1).max(24),
  }),
  z.object({
    t: z.literal("diagram"),
    kind: z.literal("bars"),
    title: short,
    alt: text,
    unit: z.string().max(20).optional(),
    bars: z.array(z.object({ label: short, value: z.number().min(0), note: short.optional() })).min(1).max(16),
  }),
]);
export type Diagram = z.infer<typeof DiagramSchema>;

export const CALLOUT_KINDS = ["definition", "theorem", "exam", "pitfall", "intuition", "note", "warning", "arabic", "method"] as const;

export const SimpleBlockSchema = z.union([
  z.object({ t: z.literal("h"), level: z.union([z.literal(2), z.literal(3), z.literal(4)]), text: short, id: z.string().max(80).optional() }),
  z.object({ t: z.literal("p"), text }),
  z.object({ t: z.literal("list"), ordered: z.boolean().optional(), items: z.array(text).max(60) }),
  z.object({ t: z.literal("callout"), kind: z.enum(CALLOUT_KINDS), title: short.optional(), text, lang: z.enum(["en", "fr", "ar"]).optional() }),
  z.object({ t: z.literal("math"), tex: z.string().max(4000) }),
  z.object({ t: z.literal("code"), lang: z.string().max(24).optional(), code: z.string().max(12000) }),
  z.object({ t: z.literal("table"), caption: short.optional(), head: z.array(short).max(8), rows: z.array(z.array(text).max(8)).max(60) }),
  z.object({ t: z.literal("quote"), text, ref: z.string().max(80) }),
  DiagramSchema,
]);
export type SimpleBlock = z.infer<typeof SimpleBlockSchema>;

export const ProvenanceSchema = z.object({
  /** source = transcribed from an uploaded file; generated = written by the model; fixture = test data. */
  origin: z.enum(["source", "generated", "fixture"]),
  /** For source items: the source ref (file/page). For generated items: the pattern that inspired it. */
  ref: z.string().max(80).optional(),
  inspiredBy: short.optional(),
  /** Who wrote the solution shown. */
  solution: z.enum(["source-correction", "written-for-guide", "none"]).optional(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const ProblemSchema = z.object({
  t: z.literal("problem"),
  id: z.string().max(80),
  label: short,
  tier: z.enum(["core", "exam", "hard"]).optional(),
  topic: short.optional(),
  marks: z.number().min(0).max(100).optional(),
  statement: z.array(SimpleBlockSchema).min(1).max(30),
  hint: text.optional(),
  solution: z.array(SimpleBlockSchema).max(60),
  markingScheme: z.array(z.object({ step: short, marks: z.number().min(0).max(100) })).max(20).optional(),
  provenance: ProvenanceSchema,
  /** Arithmetic the model claims is true; evaluated by safeEval, never executed as code. */
  checks: z.array(z.object({ expr: z.string().max(200), expected: z.number() })).max(8).optional(),
  verification: z.enum(["verified", "failed", "unverified"]).optional(),
});
export type Problem = z.infer<typeof ProblemSchema>;

export const BlockSchema = z.union([SimpleBlockSchema, ProblemSchema]);
export type Block = z.infer<typeof BlockSchema>;

export const SectionContentSchema = z.object({
  blocks: z.array(BlockSchema).max(400),
  /** Present on papers (real or mock). */
  paper: z
    .object({
      durationMin: z.number().min(0).max(600).nullable(),
      totalMarks: z.number().min(0).max(400).nullable(),
      coverage: z.array(z.object({ topic: short, questions: z.array(z.string().max(80)).max(40) })).max(40).optional(),
      timePlan: z.array(z.object({ part: short, minutes: z.number().min(0).max(600) })).max(20).optional(),
    })
    .optional(),
});
export type SectionContent = z.infer<typeof SectionContentSchema>;

export type SectionKind =
  | "overview"
  | "cram"
  | "chapter"
  | "drills"
  | "td"
  | "interro-real"
  | "mock-interro"
  | "exam-real"
  | "mock-exam"
  | "course-questions"
  | "tips"
  | "study-plan"
  | "tp"
  | "sources";

export const PART_OF_KIND: Record<SectionKind, string> = {
  overview: "Start here",
  cram: "Start here",
  chapter: "Course",
  drills: "Course",
  td: "TDs",
  "interro-real": "Interros",
  "mock-interro": "Interros",
  "exam-real": "Exams",
  "mock-exam": "Exams",
  "course-questions": "Course questions",
  tips: "Strategy",
  "study-plan": "Strategy",
  tp: "TPs",
  sources: "Sources",
};

export interface GuideSection {
  key: string;
  kind: SectionKind;
  title: string;
  position: number;
  status: "ready" | "skipped" | "failed";
  /** Why a section is skipped/failed or what is missing; shown to the student. */
  notice?: string;
  content: SectionContent;
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "x";

export function problemsOf(content: SectionContent): Problem[] {
  return content.blocks.filter((b): b is Problem => b.t === "problem");
}

/** Plain text of a section, for search and read-time estimates. */
export function plainText(content: SectionContent): string {
  const out: string[] = [];
  const walk = (b: Block) => {
    switch (b.t) {
      case "h":
      case "p":
      case "quote":
        out.push(b.text);
        break;
      case "callout":
        out.push(b.title ?? "", b.text);
        break;
      case "list":
        out.push(...b.items);
        break;
      case "math":
        out.push(b.tex);
        break;
      case "code":
        out.push(b.code);
        break;
      case "table":
        out.push(b.head.join(" "), ...b.rows.map((r) => r.join(" ")));
        break;
      case "diagram":
        out.push(b.title, b.alt);
        break;
      case "problem":
        out.push(b.label);
        b.statement.forEach(walk);
        b.solution.forEach(walk);
        break;
    }
  };
  content.blocks.forEach(walk);
  return out.join("\n");
}
