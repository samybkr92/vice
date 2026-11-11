import type { GuideSection } from "./ast";
import type { Prefs } from "./prefs";

/** Small illustrative section used for the settings preview. Clearly sample content, not from any upload. */
export function previewSection(prefs: Prefs): GuideSection {
  const depth = prefs.guide.explanationDepth;
  const blocks: GuideSection["content"]["blocks"] = [
    { t: "h", level: 2, text: "Binary search" },
    { t: "p", text: depth <= 1 ? "Halve a **sorted** array until the target is found or the range is empty. Cost: $O(\\log n)$." : "Binary search finds a value in a **sorted** array by repeatedly comparing the target with the middle element and discarding the half that cannot contain it. Each comparison halves the remaining range, so the cost grows as $O(\\log n)$ rather than $O(n)$. [[src:F1:p4]]" },
    { t: "callout", kind: "definition", title: "Invariant", text: "If the target is in the array, it lies in `a[lo..hi]`." },
  ];
  if (depth >= 3) blocks.push({ t: "math", tex: "T(n) = T(n/2) + 1 \;\\Rightarrow\; T(n) = \\lfloor \\log_2 n \\rfloor + 1" });
  if (prefs.language.secondary === "ar" || prefs.language.primary === "ar") blocks.push({ t: "callout", kind: "arabic", text: "تخيّل أنك تبحث عن كلمة في القاموس: تفتح من المنتصف ثم تُهمل النصف الذي لا يمكن أن يحتوي الكلمة. التعقيد $O(\\log n)$." });
  if (prefs.language.secondary === "fr") blocks.push({ t: "callout", kind: "note", lang: "fr", text: "Recherche dichotomique : on divise l'intervalle par deux à chaque comparaison." });
  blocks.push({ t: "diagram", kind: "flow", title: "One step of the search", alt: "Compute the middle index. If the middle element equals the target, stop. Otherwise keep the left half or the right half and repeat.", nodes: [{ id: "m", label: "mid = (lo + hi) / 2" }, { id: "c", label: "a[mid] = target?", shape: "decision" }, { id: "f", label: "Found", shape: "terminal" }, { id: "h", label: "Keep one half" }], edges: [{ from: "m", to: "c" }, { from: "c", to: "f", label: "yes" }, { from: "c", to: "h", label: "no" }] });
  blocks.push({
    t: "problem", id: "sample-1", label: "Practice 1", tier: "exam", marks: 3,
    statement: [{ t: "p", text: "How many comparisons does binary search need, at most, on a sorted array of 1000 elements?" }],
    hint: "Count how many times 1000 can be halved.",
    solution: prefs.guide.solutionDetail === "brief" ? [{ t: "p", text: "$\\lfloor \\log_2 1000 \\rfloor + 1 = 10$." }] : [{ t: "p", text: "Each comparison halves the range: 1000 → 500 → 250 → … → 1." }, { t: "p", text: "That is $\\lfloor \\log_2 1000 \\rfloor + 1 = 9 + 1 = $ **10** comparisons." }],
    markingScheme: [{ step: "Halving argument", marks: 2 }, { step: "Result", marks: 1 }],
    provenance: { origin: "generated", inspiredBy: "sample pattern", solution: "written-for-guide" },
    verification: "verified",
  });
  return { key: "preview", kind: "chapter", title: "Preview", position: 0, status: "ready", content: { blocks } };
}
