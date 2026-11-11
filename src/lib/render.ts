/**
 * The only place guide markup is produced.
 *
 * Input is the typed AST (ast.ts). Every string is escaped; inline markup is parsed by a small
 * tokenizer that can only emit <strong>, <em>, <code>, MathML and citation links. No raw HTML
 * from uploads or models ever reaches the page, so the output is safe to embed and to export.
 */
import katex from "katex";
import type { Block, GuideSection, Problem, SimpleBlock } from "./ast";
import { PART_OF_KIND } from "./ast";
import { renderDiagramSvg } from "./diagram";
import { esc } from "./escape";
import { guideCss, themeCss } from "./guide-css";
import type { Prefs } from "./prefs";
import { PRESET_INFO, isRtl } from "./prefs";

export interface SourceRef {
  label: string;
  /** Optional in-app link to the original file. Omitted in exports. */
  href?: string;
}

export interface RenderOptions {
  prefs: Prefs;
  sources: Record<string, SourceRef>;
  /** Exported files cannot link back into the app. */
  forExport?: boolean;
}

function math(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { output: "mathml", displayMode: display, throwOnError: true, trust: false, strict: "ignore", maxExpand: 300, maxSize: 20 });
  } catch {
    return `<code class="math-fallback" dir="ltr" title="This formula could not be typeset">${esc(tex)}</code>`;
  }
}

function citation(ref: string, opts: RenderOptions): string {
  const style = opts.prefs.organization.citationStyle;
  if (style === "hidden") return "";
  const [fileRef, page] = ref.split(":");
  const src = opts.sources[fileRef];
  if (!src) return `<span class="cite cite-missing" title="This citation does not match an uploaded file">[unmatched source]</span>`;
  const label = `${src.label}${page ? ", " + page.replace(/^p/, "p. ") : ""}`;
  const inner = style === "footnote" ? `<sup>${esc(fileRef)}</sup>` : esc(label);
  return src.href && !opts.forExport
    ? `<a class="cite" href="${esc(src.href)}" title="${esc(label)}">${inner}</a>`
    : `<span class="cite" title="${esc(label)}">${inner}</span>`;
}

/** Inline markup: **bold**, *em*, `code`, $tex$, [[src:REF]]. Anything else is literal text. */
export function renderInline(src: string, opts: RenderOptions): string {
  let out = "";
  let i = 0;
  let buf = "";
  const flush = () => {
    out += esc(buf);
    buf = "";
  };
  const closeIdx = (token: string, from: number) => {
    const j = src.indexOf(token, from);
    return j === -1 || src.slice(from, j).includes("\n\n") ? -1 : j;
  };
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length && "*`$[\\".includes(src[i + 1])) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === "`") {
      const j = closeIdx("`", i + 1);
      if (j > i) {
        flush();
        out += `<code dir="ltr">${esc(src.slice(i + 1, j))}</code>`;
        i = j + 1;
        continue;
      }
    }
    if (ch === "$") {
      const j = closeIdx("$", i + 1);
      if (j > i + 1) {
        flush();
        out += `<span class="math-inline" dir="ltr">${math(src.slice(i + 1, j), false)}</span>`;
        i = j + 1;
        continue;
      }
    }
    if (src.startsWith("[[src:", i)) {
      const j = src.indexOf("]]", i);
      if (j > i) {
        flush();
        out += citation(src.slice(i + 6, j).trim(), opts);
        i = j + 2;
        continue;
      }
    }
    if (src.startsWith("**", i)) {
      const j = closeIdx("**", i + 2);
      if (j > i + 2) {
        flush();
        out += `<strong>${renderInline(src.slice(i + 2, j), opts)}</strong>`;
        i = j + 2;
        continue;
      }
    }
    if (ch === "*" && src[i + 1] !== " " && src[i + 1] !== "*") {
      const j = closeIdx("*", i + 1);
      if (j > i + 1) {
        flush();
        out += `<em>${renderInline(src.slice(i + 1, j), opts)}</em>`;
        i = j + 1;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out.replace(/\n/g, "<br>");
}

const CALLOUT_LABEL: Record<string, string> = {
  definition: "Definition",
  theorem: "Theorem",
  exam: "Exam framing",
  pitfall: "Pitfall",
  intuition: "Intuition",
  note: "Note",
  warning: "Check this",
  arabic: "بالعربية",
  method: "Method",
};

function renderSimple(b: SimpleBlock, opts: RenderOptions, idPrefix: string, used: Set<string>): string {
  switch (b.t) {
    case "h": {
      const id = uniqueId(idPrefix + "-" + (b.id ?? slugify(b.text)), used);
      const tag = `h${b.level + 1}`;
      return `<${tag} id="${esc(id)}" dir="auto">${renderInline(b.text, opts)}</${tag}>`;
    }
    case "p":
      return `<p dir="auto">${renderInline(b.text, opts)}</p>`;
    case "list": {
      const tag = b.ordered ? "ol" : "ul";
      return `<${tag}>${b.items.map((it) => `<li dir="auto">${renderInline(it, opts)}</li>`).join("")}</${tag}>`;
    }
    case "callout": {
      const rtl = b.kind === "arabic" || b.lang === "ar";
      const attrs = rtl ? ` dir="rtl" lang="ar"` : b.lang ? ` lang="${b.lang}" dir="auto"` : ` dir="auto"`;
      return (
        `<aside class="callout callout-${b.kind}"${attrs}>` +
        `<p class="callout-title"><span class="callout-kind">${esc(CALLOUT_LABEL[b.kind])}</span>${b.title ? " " + renderInline(b.title, opts) : ""}</p>` +
        `<p>${renderInline(b.text, opts)}</p></aside>`
      );
    }
    case "math":
      return `<div class="math-block" dir="ltr">${math(b.tex, true)}</div>`;
    case "code":
      return `<pre class="code" dir="ltr" tabindex="0"${b.lang ? ` data-lang="${esc(b.lang)}"` : ""}><code>${esc(b.code)}</code></pre>`;
    case "table":
      return (
        `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(b.caption ?? "Table")}"><table>` +
        (b.caption ? `<caption>${renderInline(b.caption, opts)}</caption>` : "") +
        `<thead><tr>${b.head.map((h) => `<th scope="col" dir="auto">${renderInline(h, opts)}</th>`).join("")}</tr></thead>` +
        `<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td dir="auto">${renderInline(c, opts)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
      );
    case "quote":
      return `<blockquote class="source-quote" dir="auto"><p>${renderInline(b.text, opts)}</p><footer>${citation(b.ref, { ...opts, prefs: { ...opts.prefs, organization: { ...opts.prefs.organization, citationStyle: "inline" } } })}</footer></blockquote>`;
    case "diagram":
      if (!opts.prefs.sections.enabled.diagrams) return `<p class="diagram-text"><strong>${esc(b.title)}.</strong> ${esc(b.alt)}</p>`;
      return `<figure class="diagram"><div class="diagram-scroll" tabindex="0">${renderDiagramSvg(b, uniqueId(idPrefix + "-fig", used))}</div><figcaption><strong>${esc(b.title)}.</strong> ${esc(b.alt)}</figcaption></figure>`;
  }
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "h";

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

export function provenanceLabel(p: Problem["provenance"], opts: RenderOptions): { cls: string; text: string } {
  if (p.origin === "source") {
    const src = p.ref ? opts.sources[p.ref.split(":")[0]] : undefined;
    return { cls: "source", text: `From your files${src ? " · " + src.label : ""}` };
  }
  if (p.origin === "fixture") return { cls: "fixture", text: "Fixture test data · not AI, not from your teacher" };
  return { cls: "generated", text: `Generated practice${p.inspiredBy ? " · modelled on " + p.inspiredBy : ""}` };
}

const SOLUTION_LABEL: Record<string, string> = {
  "source-correction": "from the supplied correction",
  "written-for-guide": "written for this guide, not by your teacher",
  none: "",
};

function renderProblem(p: Problem, opts: RenderOptions, sectionKey: string, used: Set<string>): string {
  const id = uniqueId(`${sectionKey}-${slugify(p.id)}`, used);
  const prov = provenanceLabel(p.provenance, opts);
  const inner = (blocks: SimpleBlock[]) => blocks.map((b) => renderSimple(b, opts, id, used)).join("");
  const reveal = opts.prefs.assessment.answerReveal;
  const verification =
    p.verification === "verified"
      ? `<span class="badge badge-ok" title="Numeric claims re-computed">numbers checked</span>`
      : p.verification === "failed"
        ? `<span class="badge badge-bad" title="A numeric claim did not match on re-computation. Treat this solution with care.">check failed</span>`
        : "";
  let html =
    `<article class="problem" id="${esc(id)}" data-problem="${esc(id)}"${p.tier ? ` data-tier="${p.tier}"` : ""}>` +
    `<header class="problem-head"><h4 class="problem-label" dir="auto">${esc(p.label)}</h4>` +
    `<span class="badge badge-${prov.cls}">${esc(prov.text)}</span>` +
    (p.marks != null ? `<span class="marks">${p.marks} pts</span>` : "") +
    verification +
    `</header><div class="statement">${inner(p.statement)}</div>`;
  if (p.hint && opts.prefs.assessment.hints) html += `<details class="hint"><summary>Hint</summary><p dir="auto">${renderInline(p.hint, opts)}</p></details>`;
  if (p.solution.length) {
    const who = SOLUTION_LABEL[p.provenance.solution ?? (p.provenance.origin === "source" ? "written-for-guide" : "none")];
    const scheme =
      p.markingScheme?.length && opts.prefs.assessment.showMarkingScheme
        ? `<table class="scheme"><caption>Marking scheme</caption><tbody>${p.markingScheme.map((m) => `<tr><td dir="auto">${renderInline(m.step, opts)}</td><td class="num">${m.marks}</td></tr>`).join("")}</tbody></table>`
        : "";
    html += `<details class="solution"${reveal === "always-visible" ? " open" : ""}><summary>Solution${who ? ` <span class="solution-who">(${esc(who)})</span>` : ""}</summary><div class="solution-body">${inner(p.solution)}${scheme}</div></details>`;
  } else {
    html += `<p class="no-solution">No solution is included for this item.</p>`;
  }
  return html + `</article>`;
}

export interface RenderedSection {
  html: string;
  headings: { id: string; text: string; level: number }[];
  words: number;
}

export function renderSection(section: GuideSection, opts: RenderOptions): RenderedSection {
  const used = new Set<string>();
  const key = slugify(section.key);
  const headings: RenderedSection["headings"] = [];
  let html = "";
  if (section.notice) html += `<aside class="callout callout-warning" role="note"><p class="callout-title"><span class="callout-kind">Please note</span></p><p>${esc(section.notice)}</p></aside>`;
  const paper = section.content.paper;
  if (paper) {
    const bits = [paper.durationMin ? `${paper.durationMin} min` : null, paper.totalMarks ? `${paper.totalMarks} marks` : null].filter(Boolean);
    if (bits.length) html += `<p class="paper-meta">${esc(bits.join(" · "))}</p>`;
    if (paper.timePlan?.length)
      html += `<div class="table-wrap"><table class="compact"><caption>Suggested time plan</caption><tbody>${paper.timePlan.map((t) => `<tr><td>${esc(t.part)}</td><td class="num">${t.minutes} min</td></tr>`).join("")}</tbody></table></div>`;
  }
  for (const b of section.content.blocks as Block[]) {
    if (b.t === "problem") html += renderProblem(b, opts, key, used);
    else {
      const before = used.size;
      const piece = renderSimple(b, opts, key, used);
      if (b.t === "h" && used.size > before) headings.push({ id: [...used].pop()!, text: b.text, level: b.level });
      html += piece;
    }
  }
  if (paper?.coverage?.length)
    html += `<div class="table-wrap"><table class="compact"><caption>Topic coverage</caption><thead><tr><th scope="col">Topic</th><th scope="col">Questions</th></tr></thead><tbody>${paper.coverage.map((c) => `<tr><td dir="auto">${esc(c.topic)}</td><td>${esc(c.questions.join(", "))}</td></tr>`).join("")}</tbody></table></div>`;
  const words = html.replace(/<[^>]+>/g, " ").split(/\s+/).length;
  return { html, headings, words };
}

export interface GuideDocMeta {
  title: string;
  subtitle: string;
  versionLabel: string;
  generatedAt: string;
  providerLabel: string;
  verificationSummary: string;
  scopeNote?: string;
}

export const readMinutes = (words: number) => Math.max(1, Math.round(words / 200));

/** Standalone, script-free HTML document. Used for export/print and for the semester master book. */
export function renderGuideDocument(meta: GuideDocMeta, sections: GuideSection[], opts: RenderOptions): string {
  const o = { ...opts, forExport: true };
  const prefs = opts.prefs;
  const rendered = sections.map((s) => ({ s, r: renderSection(s, o), id: "s-" + slugify(s.key) }));
  let toc = "";
  let part = "";
  for (const { s, r, id } of rendered) {
    const p = PART_OF_KIND[s.kind];
    if (p !== part) {
      toc += `${part ? "</ol>" : ""}<p class="toc-part">${esc(p)}</p><ol>`;
      part = p;
    }
    toc += `<li><a href="#${id}">${esc(s.title)}</a>${prefs.organization.showReadTime ? ` <span class="toc-time">${readMinutes(r.words)} min</span>` : ""}`;
    if (prefs.organization.tocDepth > 1 && r.headings.length)
      toc += `<ol>${r.headings.filter((h) => h.level <= prefs.organization.tocDepth + 1 && h.level === 2).map((h) => `<li><a href="#${esc(h.id)}">${esc(h.text.replace(/[*`$]/g, ""))}</a></li>`).join("")}</ol>`;
    toc += `</li>`;
  }
  if (part) toc += "</ol>";
  const disclosure = PRESET_INFO[prefs.guide.preset].disclosure;
  const body = rendered.map(({ s, r, id }) => `<section class="guide-section" id="${id}" data-kind="${s.kind}"><h2 dir="auto">${esc(s.title)}</h2>${r.html}</section>`).join("\n");
  const dir = isRtl(prefs.language.primary) ? "rtl" : "ltr";
  return `<!doctype html>
<html lang="${prefs.language.primary}" dir="${dir}"${prefs.visual.theme !== "system" ? ` data-theme="${prefs.visual.theme}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="generator" content="Study Grid">
<title>${esc(meta.title)}</title>
<style>${themeCss(prefs, ":root")}${guideCss}
body{margin:0;background:var(--g-bg);color:var(--g-ink)}
.doc{max-width:var(--g-width);margin:0 auto;padding:2.5rem 1.25rem 5rem}
</style>
</head>
<body class="guide">
<main class="doc">
<header class="doc-head">
<p class="eyebrow">Study Grid · ${esc(meta.versionLabel)}</p>
<h1 dir="auto">${esc(meta.title)}</h1>
<p class="doc-sub" dir="auto">${esc(meta.subtitle)}</p>
<p class="doc-meta">Generated ${esc(meta.generatedAt)} · ${esc(meta.providerLabel)} · ${esc(meta.verificationSummary)}</p>
${meta.scopeNote ? `<p class="doc-meta">${esc(meta.scopeNote)}</p>` : ""}
${disclosure ? `<aside class="callout callout-warning"><p class="callout-title"><span class="callout-kind">${esc(PRESET_INFO[prefs.guide.preset].label)} mode</span></p><p>${esc(disclosure)}</p></aside>` : ""}
</header>
<nav class="doc-toc" aria-label="Table of contents"><h2>Contents</h2>${toc}</nav>
${body}
<footer class="doc-foot"><p>Items marked “Generated” were written by a model for practice and are not teacher-authored papers. Items marked “From your files” are transcribed from the documents you uploaded.</p></footer>
</main>
</body>
</html>`;
}

export interface ProblemParts {
  id: string;
  label: string;
  marks: number;
  badge: { cls: string; text: string };
  statementHtml: string;
  hintHtml: string | null;
  solutionHtml: string;
  scheme: { step: string; marks: number }[];
}

/** Problems of one section split into parts, for practice mode (statement first, solution on reveal). */
export function renderProblemParts(section: GuideSection, opts: RenderOptions): ProblemParts[] {
  const used = new Set<string>();
  return section.content.blocks
    .filter((b): b is Problem => b.t === "problem")
    .map((p) => ({
      id: p.id,
      label: p.label,
      marks: p.marks ?? 1,
      badge: provenanceLabel(p.provenance, opts),
      statementHtml: p.statement.map((b) => renderSimple(b, opts, "pr-" + slugify(p.id), used)).join(""),
      hintHtml: p.hint && opts.prefs.assessment.hints ? `<p dir="auto">${renderInline(p.hint, opts)}</p>` : null,
      solutionHtml: p.solution.length ? p.solution.map((b) => renderSimple(b, opts, "prs-" + slugify(p.id), used)).join("") : `<p class="no-solution">No solution is included for this item.</p>`,
      scheme: (p.markingScheme ?? []).map((m) => ({ step: m.step.replace(/[*`$]/g, ""), marks: m.marks })),
    }));
}
