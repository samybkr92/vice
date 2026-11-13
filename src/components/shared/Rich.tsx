import React from "react";

/**
 * Scrapbook title markup, used by the film and the page sections:
 *   [word]   → cut-out "ransom note" letters (each letter a paper scrap in a different face)
 *   *phrase* → a highlighter swipe behind the phrase (may contain [cut] words)
 * Everything stays real text: screen readers get the plain sentence via `plain()`.
 */
export type RichNode = { t: "text"; v: string } | { t: "cut"; v: string } | { t: "hl"; kids: RichNode[] };

export function parseRich(s: string, nested = false): RichNode[] {
  const out: RichNode[] = [];
  const re = nested ? /(\[[^\]]+\])/ : /(\*[^*]+\*|\[[^\]]+\])/;
  for (const part of s.split(re).filter(Boolean)) {
    if (!nested && part.startsWith("*") && part.endsWith("*")) out.push({ t: "hl", kids: parseRich(part.slice(1, -1), true) });
    else if (part.startsWith("[") && part.endsWith("]")) out.push({ t: "cut", v: part.slice(1, -1) });
    else out.push({ t: "text", v: part });
  }
  return out;
}

export const plain = (s: string) => s.replace(/[*[\]]/g, "");

/** Deterministic look per letter so server and client render the same scrap. */
export function cutStyle(seed: number): React.CSSProperties & Record<string, string | number> {
  const r = Math.sin(seed * 12.9898) * 43758.5453;
  const f = r - Math.floor(r);
  return { "--r": `${(f - 0.5) * 14}deg`, "--y": `${(Math.sin(seed * 3.1) * 0.06).toFixed(3)}em` };
}

export function Cut({ text, seed = 0 }: { text: string; seed?: number }) {
  return (
    <span className="cut">
      {Array.from(text).map((ch, i) => ch === " "
        ? <span key={i} className="cut-sp"> </span>
        : <span key={i} className={`cut-l c${(seed + i * 3) % 8}`} style={cutStyle(seed + i)}>{ch}</span>)}
    </span>
  );
}

function render(nodes: RichNode[], seed: number): React.ReactNode[] {
  return nodes.map((n, i) => {
    if (n.t === "text") return <React.Fragment key={i}>{n.v}</React.Fragment>;
    if (n.t === "cut") return <Cut key={i} text={n.v} seed={seed + i * 7} />;
    return <span key={i} className="hl">{render(n.kids, seed + i * 5)}</span>;
  });
}

/** Static rich title (no per-letter animation). */
export function Rich({ text, seed = 1 }: { text: string; seed?: number }) {
  return <>{render(parseRich(text), seed)}</>;
}
