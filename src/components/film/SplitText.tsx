import React from "react";

/** Titles that rise from under a mask. Each WORD is its own mask, so a wrapping line never shows the next line's ascenders. */
export function SplitText({ lines, as: Tag = "h2", active = true, step = 16, delay = 0 }: { lines: string[]; as?: "h1" | "h2"; active?: boolean; step?: number; delay?: number }) {
  let i = 0;
  return (
    <Tag className={`st ${active ? "is-in" : ""}`} style={{ "--st-d": `${delay}ms`, "--st-s": `${step}ms` } as React.CSSProperties} aria-label={lines.join(" ")}>
      {lines.map((line, li) => (
        <span className="st-line" key={li} aria-hidden="true">
          {line.split(/\s+/).filter(Boolean).map((word, wi, words) => (
            <React.Fragment key={wi}>
              <span className="st-w">{Array.from(word).map((ch, ci) => <span key={ci} className="st-ch" style={{ "--i": i++ } as React.CSSProperties}>{ch}</span>)}</span>
              {wi < words.length - 1 && " "}
            </React.Fragment>
          ))}
        </span>
      ))}
    </Tag>
  );
}
