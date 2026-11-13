import React from "react";
import { cutStyle, parseRich, plain, type RichNode } from "@/components/shared/Rich";

/**
 * Film titles that rise from under a mask, with scrapbook markup ([cut] letters, *highlighter* swipes).
 * Each WORD is its own mask, so a wrapping line never shows the next line's ascenders.
 */
export function SplitText({ lines, as: Tag = "h2", active = true, step = 16, delay = 0 }: { lines: string[]; as?: "h1" | "h2"; active?: boolean; step?: number; delay?: number }) {
  let i = 0;
  const word = (w: string, cut: boolean, key: React.Key) => (
    <span className={`st-w${cut ? " st-cut" : ""}`} key={key}>
      {Array.from(w).map((ch, ci) => {
        const n = i++;
        return (
          <span key={ci} className="st-ch" style={{ "--i": n } as React.CSSProperties}>
            {cut ? <span className={`cut-l c${(n * 3) % 8}`} style={cutStyle(n + 3)}>{ch}</span> : ch}
          </span>
        );
      })}
    </span>
  );
  const words = (text: string, cut: boolean, key: string) => text.split(/(\s+)/).map((w, wi) => (/^\s+$/.test(w) ? " " : w ? word(w, cut, `${key}-${wi}`) : null));
  const nodes = (ns: RichNode[], key: string): React.ReactNode[] => ns.map((n, k) => {
    if (n.t === "text") return <React.Fragment key={k}>{words(n.v, false, `${key}${k}`)}</React.Fragment>;
    if (n.t === "cut") return <React.Fragment key={k}>{words(n.v, true, `${key}${k}`)}</React.Fragment>;
    return <span key={k} className="st-hl" style={{ "--hl-i": i } as React.CSSProperties}>{nodes(n.kids, `${key}${k}h`)}</span>;
  });
  return (
    <Tag className={`st ${active ? "is-in" : ""}`} style={{ "--st-d": `${delay}ms`, "--st-s": `${step}ms` } as React.CSSProperties} aria-label={lines.map(plain).join(" ")}>
      {lines.map((line, li) => <span className="st-line" key={li} aria-hidden="true">{nodes(parseRich(line), `l${li}-`)}</span>)}
    </Tag>
  );
}
