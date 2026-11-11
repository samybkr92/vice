import "server-only";
import type { GenerateRequest, GenerateResult, ModelProvider } from "./provider";

/**
 * Deterministic stand-in for a model, used by automated tests and the e2e run.
 * It returns schema-valid placeholder content that is plainly labelled as fixture data.
 * It is NOT AI and its output has no study value.
 */
const p = (text: string) => ({ t: "p", text });

function problem(i: number, tier: string, topic: string, marks = 4) {
  const a = 3 + i;
  const b = 2 + (i % 5);
  return {
    label: `Fixture problem ${i}`,
    tier,
    topic,
    marks,
    statement: [p(`[Fixture] Compute $${a} \\times ${b} + ${i}$ and state the result. Topic: ${topic}.`)],
    hint: "Multiply first, then add.",
    solution: [p(`Multiply: $${a} \\times ${b} = ${a * b}$.`), p(`Add ${i}: the result is **${a * b + i}**.`)],
    markingScheme: [
      { step: "Product", marks: marks / 2 },
      { step: "Sum", marks: marks / 2 },
    ],
    checks: [{ expr: `${a}*${b}+${i}`, expected: a * b + i }],
    inspiredBy: "fixture pattern",
  };
}

function reply(req: GenerateRequest): unknown {
  const m = (req.meta ?? {}) as Record<string, any>;
  switch (req.task) {
    case "chapter":
      return {
        prerequisites: ["[Fixture] Basic algebra."],
        blocks: [
          { t: "h", level: 2, text: "Prerequisites" },
          p("[Fixture] This chapter text is placeholder content produced by the test provider."),
          { t: "h", level: 2, text: `Core idea of ${m.title}` },
          { t: "callout", kind: "definition", title: String(m.title), text: `[Fixture] A definition for **${m.title}** with inline math $a^2+b^2=c^2$.${m.sourceRef ? ` [[src:${m.sourceRef}]]` : ""}` },
          { t: "math", tex: "\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}" },
          { t: "diagram", kind: "flow", title: "Method outline", alt: "Read the statement, pick the method, compute, then check the result.", nodes: [{ id: "a", label: "Read statement", shape: "terminal" }, { id: "b", label: "Pick method" }, { id: "c", label: "Result plausible?", shape: "decision" }, { id: "d", label: "Write answer", shape: "terminal" }], edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "d", label: "yes" }, { from: "c", to: "b", label: "no" }] },
          { t: "callout", kind: "arabic", text: "[Fixture] ملاحظة تجريبية: الصيغة $n(n+1)/2$ تحسب مجموع الأعداد." },
          { t: "code", lang: "python", code: "def total(n):\n    return n * (n + 1) // 2" },
          { t: "callout", kind: "pitfall", text: "[Fixture] Forgetting the base case." },
        ],
      };
    case "drills":
      return { problems: Array.from({ length: m.count as number }, (_, k) => problem((m.startIndex as number) + k, m.tier, m.topic)) };
    case "solve":
      return {
        items: (m.questionIds as string[]).map((id) => ({
          questionId: id,
          statement: [p(String(m.texts?.[id] ?? "[Fixture] statement"))],
          solution: [p("[Fixture] Step 1: restate the data."), p("[Fixture] Step 2: apply the method and conclude.")],
          solutionFrom: m.hasCorrection ? "source-correction" : "written-for-guide",
          trains: "[Fixture] Trains the core method.",
          markingScheme: [{ step: "Method", marks: 2 }, { step: "Result", marks: 2 }],
        })),
      };
    case "mock": {
      const topics = (m.topics as string[]).length ? (m.topics as string[]) : ["General"];
      const n = m.questions as number;
      const total = (m.totalMarks as number | null) ?? n * 5;
      return {
        title: `[Fixture] Mock ${m.kind} ${m.index}`,
        durationMin: (m.durationMin as number | null) ?? (m.kind === "exam" ? 90 : 30),
        totalMarks: total,
        problems: Array.from({ length: n }, (_, k) => problem((m.index as number) * 10 + k + 1, k === n - 1 ? "hard" : "exam", topics[k % topics.length], total / n)),
        timePlan: [{ part: "Read the whole paper", minutes: 5 }, { part: "Questions", minutes: 20 }],
      };
    }
    case "course-questions":
      return {
        items: [
          ...(m.askedIds as string[]).map((id) => ({ question: `[Fixture] Asked question ${id}`, askedIn: id, simple: "[Fixture] Plain explanation.", examAnswer: "[Fixture] Exam-ready answer.", arabicHook: "[Fixture] تذكير قصير" })),
          { question: "[Fixture] Likely variant", askedIn: null, simple: "[Fixture] Plain explanation.", examAnswer: "[Fixture] Exam-ready answer." },
        ],
      };
    case "tips":
      return {
        traps: ["[Fixture] Sign errors when expanding."],
        answerStructure: ["[Fixture] State the method, show the work, box the result."],
        formulaSheet: [{ name: "[Fixture] Sum of first n integers", tex: "\\frac{n(n+1)}{2}", note: "Fixture entry" }],
        glossary: [{ term: "[Fixture] term", meaning: "Fixture meaning" }],
        recall: [{ front: "[Fixture] front", back: "Fixture back" }],
      };
    case "cram":
      return {
        blocks: [{ t: "h", level: 2, text: "Priority order" }, p("[Fixture] Cram content."), { t: "list", items: (m.topics as string[]).map((t) => `[Fixture] ${t}`) }],
        diagnostic: Array.from({ length: 5 }, (_, k) => problem(k + 1, "exam", (m.topics as string[])[0] ?? "General")),
      };
    case "classify":
      return { items: [] };
    default:
      return {};
  }
}

export function fixtureProvider(): ModelProvider {
  return {
    id: "fixture",
    model: "fixture-1",
    label: "Fixture provider (test data, not AI)",
    realAI: false,
    async generate(req: GenerateRequest): Promise<GenerateResult> {
      if (req.signal.aborted) throw new Error("aborted");
      const text = JSON.stringify(reply(req));
      return { text, inputTokens: Math.ceil((req.system.length + req.user.length) / 4), outputTokens: Math.ceil(text.length / 4) };
    },
  };
}
