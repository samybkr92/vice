/** Guide typography and theme variables, shared by the in-app reader and the exported file. */
import { accentOn, inkFor, isDark } from "./contrast";
import type { Prefs } from "./prefs";
import { PALETTES } from "./prefs";

const FONTS: Record<Prefs["visual"]["fontFamily"], string> = {
  serif: `"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,"Noto Naskh Arabic","Geeza Pro",serif`,
  sans: `ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic","Geeza Pro",sans-serif`,
  mono: `ui-monospace,"SF Mono","Cascadia Code",Menlo,Consolas,"Noto Sans Arabic",monospace`,
  readable: `Verdana,"Trebuchet MS","Atkinson Hyperlegible","Noto Sans Arabic",Tahoma,sans-serif`,
};
const WIDTH = { narrow: "38rem", medium: "46rem", wide: "58rem" };
const RADIUS = { soft: "8px", sharp: "2px", round: "16px" };

function vars(bg: string, accentRaw: string, prefs: Prefs): string {
  const dark = isDark(bg);
  const ink = inkFor(bg);
  const accent = accentOn(accentRaw, bg);
  const mono = prefs.visual.diagramPalette === "mono";
  const vivid = prefs.visual.diagramPalette === "vivid";
  const codeDark = prefs.visual.syntaxTheme === "dark" || (prefs.visual.syntaxTheme === "theme" && dark);
  return [
    `--g-bg:${bg}`,
    `--g-ink:${ink}`,
    `--g-muted:${dark ? "#a9a69e" : "#5a5f69"}`,
    `--g-line:${dark ? "#33373e" : "#d9d4c8"}`,
    `--g-surface:${dark ? "#1b1e23" : "#fffdf8"}`,
    `--g-accent:${accent}`,
    `--g-accent-soft:color-mix(in srgb, ${accent} 12%, ${bg})`,
    `--g-ok:${dark ? "#6fcf97" : "#1b6e45"}`,
    `--g-bad:${dark ? "#ff8f7d" : "#a4271a"}`,
    `--g-gen:${dark ? "#8fb4ff" : "#1f4fbf"}`,
    `--g-code-bg:${codeDark ? "#14161a" : "#f1ede3"}`,
    `--g-code-ink:${codeDark ? "#e8e4da" : "#1c2026"}`,
    `--d-bg:${bg}`,
    `--d-ink:${ink}`,
    `--d-muted:${dark ? "#a9a69e" : "#5a5f69"}`,
    `--d-line:${dark ? "#8a8f99" : "#4a4f59"}`,
    `--d-fill:${dark ? "#1b1e23" : "#fffdf8"}`,
    `--d-accent:${mono ? ink : vivid ? (dark ? "#5aa9ff" : "#1f4fbf") : accent}`,
    `--d-accent-soft:color-mix(in srgb, ${mono ? ink : accent} 14%, ${bg})`,
  ].join(";");
}

/** `scope` is ":root" for exports and ".guide" for the in-app reader. */
export function themeCss(prefs: Prefs, scope: string): string {
  const v = prefs.visual;
  const pal = v.palette === "custom" ? null : PALETTES[v.palette];
  const custom = v.palette === "custom" && v.background ? v.background : null;
  const light = custom && !isDark(custom) ? custom : (pal?.light ?? "#f7f4ee");
  const dark = custom && isDark(custom) ? custom : (pal?.dark ?? "#121417");
  const base =
    `--g-font:${FONTS[v.fontFamily]};--g-scale:${v.fontScale};--g-lh:${v.lineHeight};--g-width:${WIDTH[v.contentWidth]};` +
    `--g-radius:${RADIUS[v.cardShape]};--g-gap:${v.density === "compact" ? "0.7rem" : "1.15rem"}`;
  // A custom background fixes the mode: a dark custom page stays dark even in light system theme.
  const forced = custom ? (isDark(custom) ? "dark" : "light") : v.theme === "system" ? null : v.theme;
  if (forced) return `${scope}{${base};${vars(forced === "dark" ? dark : light, v.accent, prefs)};color-scheme:${forced}}`;
  return (
    `${scope}{${base};${vars(light, v.accent, prefs)};color-scheme:light dark}` +
    `@media (prefers-color-scheme:dark){${scope}:not([data-theme=light]){${vars(dark, v.accent, prefs)}}}` +
    `${scope}[data-theme=dark]{${vars(dark, v.accent, prefs)}}` +
    (v.printFriendly ? `@media print{${scope},${scope}:not([data-theme=light]),${scope}[data-theme=dark]{${vars("#ffffff", v.accent, { ...prefs, visual: { ...v, syntaxTheme: "light" } })}}}` : "")
  );
}

export const guideCss = `
.guide{font-family:var(--g-font);font-size:calc(1.0625rem * var(--g-scale));line-height:var(--g-lh);color:var(--g-ink);text-rendering:optimizeLegibility;overflow-wrap:break-word}
.guide h1{font-size:2.3em;line-height:1.12;letter-spacing:-0.015em;margin:.2em 0 .3em;text-wrap:balance}
.guide h2{font-size:1.65em;line-height:1.2;margin:2.2em 0 .6em;letter-spacing:-0.01em;text-wrap:balance}
.guide h3{font-size:1.3em;line-height:1.25;margin:1.9em 0 .5em;padding-top:.5em;border-top:1px solid var(--g-line)}
.guide h4{font-size:1.1em;margin:1.5em 0 .4em}
.guide h5{font-size:1em;margin:1.2em 0 .3em}
.guide p,.guide ul,.guide ol,.guide pre,.guide figure,.guide aside,.guide blockquote,.guide .table-wrap,.guide .math-block{margin:0 0 var(--g-gap)}
.guide ul,.guide ol{padding-inline-start:1.4em}
.guide li{margin:.25em 0}
.guide a{color:var(--g-accent);text-underline-offset:.15em}
.guide :focus-visible{outline:2px solid var(--g-accent);outline-offset:2px}
.guide code{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:.88em;background:var(--g-code-bg);color:var(--g-code-ink);padding:.1em .35em;border-radius:4px;unicode-bidi:isolate}
.guide pre.code{background:var(--g-code-bg);color:var(--g-code-ink);padding:1em 1.1em;border-radius:var(--g-radius);overflow-x:auto;line-height:1.5;font-size:.86em;position:relative}
.guide pre.code code{background:none;padding:0;font-size:1em}
.guide pre.code[data-lang]::before{content:attr(data-lang);position:absolute;top:.3em;right:.7em;font:600 .68rem/1 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em;opacity:.6}
.guide .math-block{overflow-x:auto;padding:.3em 0;text-align:center;font-size:1.12em}
.guide .math-inline{unicode-bidi:isolate;white-space:nowrap}
.guide math{font-family:"STIX Two Math","Cambria Math","Latin Modern Math",math,serif}
.guide .eyebrow,.guide .callout-kind,.guide .badge,.guide .marks,.guide .toc-part,.guide .paper-meta,.guide caption{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:.72rem;letter-spacing:.07em;text-transform:uppercase}
.guide .eyebrow{color:var(--g-accent);margin:0}
.guide .doc-sub{font-size:1.15em;color:var(--g-muted)}
.guide .doc-meta,.guide .paper-meta{color:var(--g-muted);font-size:.8rem}
.guide .callout{border:1px solid var(--g-line);border-inline-start:4px solid var(--g-accent);background:var(--g-surface);padding:.85em 1.1em;border-radius:var(--g-radius);break-inside:avoid}
.guide .callout p{margin:0}
.guide .callout-title{margin-bottom:.3em!important;font-weight:600}
.guide .callout-kind{color:var(--g-accent);margin-inline-end:.4em}
.guide .callout-pitfall,.guide .callout-warning{border-inline-start-color:var(--g-bad)}
.guide .callout-pitfall .callout-kind,.guide .callout-warning .callout-kind{color:var(--g-bad)}
.guide .callout-exam{border-inline-start-color:var(--g-gen)}
.guide .callout-exam .callout-kind{color:var(--g-gen)}
.guide .callout-intuition,.guide .callout-arabic{background:var(--g-accent-soft)}
.guide .callout-arabic{font-size:1.08em;line-height:1.9}
.guide .callout-arabic .callout-kind{letter-spacing:0;font-size:.85rem;font-family:inherit}
.guide .table-wrap{overflow-x:auto}
.guide table{border-collapse:collapse;width:100%;font-size:.93em}
.guide th,.guide td{border-bottom:1px solid var(--g-line);padding:.5em .7em;text-align:start;vertical-align:top}
.guide th{font-weight:600;border-bottom:2px solid var(--g-ink)}
.guide caption{text-align:start;color:var(--g-muted);padding-bottom:.4em;caption-side:top}
.guide td.num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.guide table.compact{width:auto;min-width:50%}
.guide .diagram{border:1px solid var(--g-line);border-radius:var(--g-radius);padding:1em;background:var(--g-bg);break-inside:avoid}
.guide .diagram-scroll{overflow-x:auto}
.guide .diagram-svg{max-width:100%;height:auto;display:block;margin:0 auto;font-family:ui-sans-serif,system-ui,sans-serif}
.guide figcaption{font-size:.86em;color:var(--g-muted);margin-top:.7em}
.guide blockquote.source-quote{border-inline-start:3px solid var(--g-line);padding:.2em 1em;color:var(--g-ink);font-size:.96em}
.guide blockquote footer{font-size:.8em;color:var(--g-muted)}
.guide .cite{font-size:.78em;color:var(--g-muted);border:1px solid var(--g-line);border-radius:999px;padding:.05em .55em;white-space:nowrap;text-decoration:none;margin-inline-start:.2em;font-family:ui-sans-serif,system-ui,sans-serif}
.guide a.cite:hover{color:var(--g-accent);border-color:var(--g-accent)}
.guide .cite-missing{color:var(--g-bad);border-color:var(--g-bad)}
.guide .problem{border:1px solid var(--g-line);border-radius:var(--g-radius);padding:1em 1.15em;margin:0 0 var(--g-gap);background:var(--g-surface);scroll-margin-top:5rem}
.guide .problem-head{display:flex;flex-wrap:wrap;align-items:center;gap:.5em .7em;margin-bottom:.6em}
.guide .problem-label{margin:0;font-size:1em;flex:1 1 12em}
.guide .badge{border:1px solid currentColor;border-radius:999px;padding:.25em .7em;font-size:.64rem;white-space:normal}
.guide .badge-source{color:var(--g-ok)}
.guide .badge-generated{color:var(--g-gen)}
.guide .badge-fixture{color:var(--g-bad)}
.guide .badge-ok{color:var(--g-ok)}
.guide .badge-bad{color:var(--g-bad)}
.guide .marks{color:var(--g-muted)}
.guide details{border-top:1px dashed var(--g-line);padding-top:.6em;margin-top:.6em}
.guide summary{cursor:pointer;font-weight:600;font-family:ui-sans-serif,system-ui,sans-serif;font-size:.9em;padding:.3em 0;min-height:1.8em}
.guide .solution-who{font-weight:400;color:var(--g-muted)}
.guide .solution-body{padding-top:.6em}
.guide .no-solution{color:var(--g-muted);font-size:.88em;margin:.6em 0 0}
.guide table.scheme{margin-top:.8em;font-size:.88em}
.guide .doc-toc{border:1px solid var(--g-line);border-radius:var(--g-radius);padding:1em 1.4em;margin:2em 0;background:var(--g-surface)}
.guide .doc-toc h2{margin:.2em 0 .4em;font-size:1.2em}
.guide .doc-toc ol{margin:0 0 .6em}
.guide .toc-part{color:var(--g-accent);margin:.9em 0 .2em}
.guide .toc-time{color:var(--g-muted);font-size:.78em}
.guide .guide-section{scroll-margin-top:4rem}
.guide .doc-foot{margin-top:4em;border-top:1px solid var(--g-line);padding-top:1em;color:var(--g-muted);font-size:.85em}
.guide mark{background:color-mix(in srgb,var(--g-accent) 30%,transparent);color:inherit}
@media print{
  .guide{font-size:10.5pt}
  .guide details{display:block}
  .guide details>summary{list-style:none}
  .guide details:not([open])>*:not(summary){display:block}
  .guide .guide-section{break-before:page}
  .guide .problem,.guide .callout{break-inside:avoid}
  .guide a{color:inherit;text-decoration:none}
}
`;
