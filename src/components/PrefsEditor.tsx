"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveProjectPrefsAction } from "@/app/actions";
import { contrastRatio } from "@/lib/contrast";
import {
  CORE_SECTIONS, DEFAULT_PREFS, GUIDE_PRESETS, LANGUAGE_LABELS, PALETTES, PRESET_INFO, SECTION_LABELS, applyPrefsPatch, migratePrefs, type Prefs, type SectionKey,
} from "@/lib/prefs";
import { GUEST_PREFS_KEY } from "./GuestPrefsMigrator";

const Preview = dynamic(() => import("./PrefsPreview"), { ssr: false, loading: () => <p className="muted small">Loading preview…</p> });

type Mode = "account" | "project" | "guest";
type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";
type Patch = { [K in keyof Prefs]?: Partial<Prefs[K]> };

const TABS = ["Guide size", "Language & style", "Sections", "Assessment", "Look", "Organisation", "Reading"] as const;
const TAB_KEYS: (keyof Prefs)[][] = [["guide"], ["language", "learning"], ["sections"], ["assessment"], ["visual"], ["organization"], ["reading"]];

const Effect = ({ kind }: { kind: "generation" | "rendering" | "reader" }) => (
  <span className="effect" title={kind === "generation" ? "Changes what is written. Applies to the next guide you generate." : kind === "rendering" ? "Changes how a guide is displayed and exported. Applies immediately." : "Reader-only preference. Does not change the guide itself."}>
    {kind === "generation" ? "next guide" : kind === "rendering" ? "display" : "reader only"}
  </span>
);

export function PrefsEditor({ initial, revision, mode, projectId, onChange }: { initial: Prefs; revision: number; mode: Mode; projectId?: string; onChange?: (p: Prefs) => void }) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [tab, setTab] = useState(0);
  const [state, setState] = useState<SaveState>("idle");
  const [message, setMessage] = useState("");
  const rev = useRef(revision);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(prefs);
  const dirty = useRef(false);
  const router = useRouter();

  // Guests: load what this browser saved earlier.
  useEffect(() => {
    if (mode !== "guest") return;
    try {
      const raw = localStorage.getItem(GUEST_PREFS_KEY);
      if (raw) setPrefs(migratePrefs(JSON.parse(raw)).prefs);
    } catch {
      /* storage unavailable: keep defaults */
    }
  }, [mode]);

  const save = useCallback(async () => {
    const p = latest.current;
    dirty.current = false;
    setState("saving");
    try {
      if (mode === "guest") {
        localStorage.setItem(GUEST_PREFS_KEY, JSON.stringify(p));
        setState("saved");
        setMessage("Saved in this browser. Sign up to keep it across devices.");
      } else if (mode === "project") {
        const res = await saveProjectPrefsAction(projectId!, p);
        if (res.error) throw new Error(res.error);
        setState("saved");
        setMessage("Saved for this project.");
        router.refresh(); // the plan and cost estimate depend on these settings
      } else {
        const r = await fetch("/api/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefs: p, baseRevision: rev.current }) });
        const body = await r.json();
        if (r.status === 409) {
          // Another device saved first. Take its copy rather than silently overwriting it.
          rev.current = body.revision;
          latest.current = body.prefs;
          setPrefs(body.prefs);
          setState("conflict");
          setMessage("These settings were changed on another device. The latest version has been loaded; redo your last change if needed.");
          return;
        }
        if (!r.ok) throw new Error(body.error ?? "Could not save.");
        rev.current = body.revision;
        setState("saved");
        setMessage((body.notes as string[] | undefined)?.join(" ") || "Saved to your account.");
        router.refresh(); // theme and motion apply across the app straight away
      }
    } catch (e) {
      dirty.current = true;
      setState("error");
      setMessage(e instanceof Error ? e.message : "Could not save. Your changes are kept on this page; retry.");
    }
  }, [mode, projectId, router]);

  const update = useCallback(
    (patch: Patch) => {
      setPrefs((cur) => {
        const next = applyPrefsPatch(cur, patch);
        latest.current = next;
        onChange?.(next);
        return next;
      });
      dirty.current = true;
      setState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(save, 600);
    },
    [save, onChange],
  );

  // Flush a pending save when leaving the page.
  useEffect(() => {
    const flush = () => {
      if (dirty.current && timer.current) {
        clearTimeout(timer.current);
        void save();
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [save]);

  const resetTab = () => update(Object.fromEntries(TAB_KEYS[tab].map((k) => [k, DEFAULT_PREFS[k]])) as Patch);
  const g = prefs.guide;
  const v = prefs.visual;
  const custom = g.preset === "custom";
  const accentContrast = v.background ? contrastRatio(v.accent, v.background) : null;

  const radio = <K extends string>(name: string, value: K, options: readonly (readonly [K, string, string?])[], set: (x: K) => void) => (
    <div className="choice-grid" role="radiogroup" aria-label={name}>
      {options.map(([val, label, blurb]) => (
        <label key={val} className="choice">
          <input type="radio" name={name} checked={value === val} onChange={() => set(val)} />
          <strong>{label}</strong>
          {blurb && <span>{blurb}</span>}
        </label>
      ))}
    </div>
  );
  const select = <K extends string>(id: string, label: string, value: K, options: readonly (readonly [K, string])[], set: (x: K) => void, effect?: "generation" | "rendering" | "reader", hint?: string) => (
    <div className="field">
      <label htmlFor={id} style={{ display: "inline-block" }}>{label}</label>
      {effect && <Effect kind={effect} />}
      <select id={id} value={value} onChange={(e) => set(e.target.value as K)}>
        {options.map(([val, l]) => (
          <option key={val} value={val}>
            {l}
          </option>
        ))}
      </select>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
  const range = (id: string, label: string, value: number, min: number, max: number, step: number, set: (n: number) => void, fmt: (n: number) => string, disabled = false, effect?: "generation" | "rendering") => (
    <div className="field">
      <label htmlFor={id} style={{ display: "inline-block" }}>
        {label}: <span className="mono">{fmt(value)}</span>
      </label>
      {effect && <Effect kind={effect} />}
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => set(Number(e.target.value))} />
    </div>
  );
  const toggle = (id: string, label: string, checked: boolean, set: (b: boolean) => void, effect?: "generation" | "rendering" | "reader", hint?: string) => (
    <div className="field">
      <label className="check" htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
        <span>
          {label}
          {effect && <Effect kind={effect} />}
          {hint && <span className="hint" style={{ display: "block" }}>{hint}</span>}
        </span>
      </label>
    </div>
  );

  const moveSection = (key: SectionKey, dir: -1 | 1) => {
    const order = [...prefs.sections.order];
    const i = order.indexOf(key);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    update({ sections: { order } });
  };

  return (
    <div className="prefs">
      <div className="row spread" style={{ marginBottom: "0.75rem" }}>
        <p className={`savestate ${state === "conflict" ? "error" : state}`} role="status" aria-live="polite" style={{ margin: 0 }}>
          {state === "idle" ? (mode === "guest" ? "Guest · stored in this browser" : "All changes saved") : state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "conflict" ? "Updated elsewhere" : "Not saved"}
          {message && state !== "saving" && <span className="muted" style={{ textTransform: "none", letterSpacing: 0, fontFamily: "var(--sans)", fontWeight: 400 }}> — {message}</span>}
        </p>
        <div className="row">
          {state === "error" && (
            <button type="button" className="btn btn-sm" onClick={() => void save()}>
              Retry save
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={resetTab}>
            Reset this tab
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => update(DEFAULT_PREFS as unknown as Patch)}>
            Reset everything
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((t, i) => (
          <button key={t} type="button" role="tab" id={`pt-${i}`} aria-selected={tab === i} aria-controls="prefs-panel" tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const n = (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
                setTab(n);
                document.getElementById(`pt-${n}`)?.focus();
              }
            }}>
            {t}
          </button>
        ))}
      </div>

      <div className="grid2" style={{ alignItems: "start", gridTemplateColumns: "repeat(auto-fit, minmax(19rem, 1fr))" }}>
        <div id="prefs-panel" role="tabpanel" aria-labelledby={`pt-${tab}`}>
          {tab === 0 && (
            <>
              <p className="small muted">How much the guide says. <Effect kind="generation" /></p>
              {radio("Guide size", g.preset, GUIDE_PRESETS.map((p) => [p, PRESET_INFO[p].label, PRESET_INFO[p].blurb] as const), (preset) => update({ guide: { preset } }))}
              {PRESET_INFO[g.preset].disclosure && <p className="note note-warn" style={{ marginTop: "1rem" }}>{PRESET_INFO[g.preset].disclosure}</p>}
              <fieldset style={{ marginTop: "1rem" }} disabled={!custom}>
                <legend>Fine control {custom ? "" : "(choose Custom to edit)"}</legend>
                {range("depth", "Explanation depth", g.explanationDepth, 1, 5, 1, (n) => update({ guide: { explanationDepth: n } }), (n) => ["", "revision", "concise", "full", "extended", "maximum"][n], !custom)}
                {range("examples", "Worked examples per concept", g.examplesPerConcept, 0, 5, 1, (n) => update({ guide: { examplesPerConcept: n } }), String, !custom)}
                {range("drills", "New drills per chapter", g.drillsPerChapter, 0, 60, 5, (n) => update({ guide: { drillsPerChapter: n } }), (n) => (n === 0 ? "none" : String(n)), !custom)}
                {g.drillsPerChapter < 20 && g.preset !== "night-before" && <p className="hint">Below 20 per chapter is thinner than the standard practice bank.</p>}
                {select("soldetail", "Solution detail", g.solutionDetail, [["full", "Full: every step with its reason"], ["standard", "Standard"], ["brief", "Brief: key steps only"]], (x) => update({ guide: { solutionDetail: x } }))}
              </fieldset>
              <div className="field">
                <label htmlFor="hours" style={{ display: "inline-block" }}>Total study time available (hours)</label><Effect kind="generation" />
                <input id="hours" type="number" min={0} max={2000} value={g.studyHoursAvailable ?? ""} placeholder="Leave empty to derive from exam date and weekly hours" onChange={(e) => update({ guide: { studyHoursAvailable: e.target.value === "" ? null : Number(e.target.value) } })} />
                <p className="hint">Used by the study plan and the night-before time boxes.</p>
              </div>
            </>
          )}

          {tab === 1 && (
            <>
              {select("lang1", "Main language", prefs.language.primary, (["en", "fr", "ar"] as const).map((l) => [l, LANGUAGE_LABELS[l]] as const), (x) => update({ language: { primary: x } }), "generation")}
              {select("lang2", "Second language", prefs.language.secondary, [["none", "None"], ...(["en", "fr", "ar"] as const).filter((l) => l !== prefs.language.primary).map((l) => [l, LANGUAGE_LABELS[l]] as const)], (x) => update({ language: { secondary: x } }), "generation",
                prefs.language.secondary === "ar" ? "Arabic blocks give a real intuition or memory hook, not a literal translation. They render right-to-left; formulas and code stay left-to-right." : "Adds short recaps in the second language after each concept.")}
              {toggle("srcterms", "Keep the source's technical terms next to mine", prefs.language.keepSourceTerms, (b) => update({ language: { keepSourceTerms: b } }), "generation", "For example, keep the French term used in your course so you recognise exam wording.")}
              <p style={{ fontWeight: 600, marginBottom: "0.4rem" }}>Presentation style <Effect kind="generation" /></p>
              <p className="hint" style={{ marginTop: 0 }}>A presentation preference for this guide, not a label about how you learn.</p>
              {radio("Presentation style", prefs.learning.style, [["balanced", "Balanced"], ["examples-first", "Examples first"], ["intuition-first", "Intuition first"], ["formal-first", "Formal first"], ["visual", "Diagram-heavy"], ["step-by-step", "Step by step"], ["concise-reference", "Concise reference"]] as const, (style) => update({ learning: { style } }))}
            </>
          )}

          {tab === 2 && (
            <>
              <p className="small muted">Choose which parts are built and in what order. <Effect kind="generation" /> Parts that depend on evidence (TPs, course questions) only appear when your files contain them.</p>
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {prefs.sections.order.map((key, i) => {
                  const on = prefs.sections.enabled[key] !== false;
                  return (
                    <li key={key} className="row" style={{ padding: "0.35rem 0", borderBottom: "1px solid var(--line)", flexWrap: "nowrap" }}>
                      <label className="check" style={{ flex: 1, margin: 0 }}>
                        <input type="checkbox" checked={on} onChange={(e) => update({ sections: { enabled: { ...prefs.sections.enabled, [key]: e.target.checked } } })} />
                        <span>
                          {SECTION_LABELS[key]}
                          {!on && CORE_SECTIONS.includes(key) && <span className="hint" style={{ display: "block", color: "var(--warn)" }}>Turning this off makes the guide less complete.</span>}
                        </span>
                      </label>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => moveSection(key, -1)} disabled={i === 0} aria-label={`Move ${SECTION_LABELS[key]} up`}>↑</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => moveSection(key, 1)} disabled={i === prefs.sections.order.length - 1} aria-label={`Move ${SECTION_LABELS[key]} down`}>↓</button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {tab === 3 && (
            <>
              {select("diff", "Difficulty of generated papers", prefs.assessment.difficulty, [["match", "Match the real papers"], ["slightly-harder", "Slightly harder"], ["harder", "Harder"]], (x) => update({ assessment: { difficulty: x } }), "generation")}
              {range("challenge", "Share of hard/bonus drills", prefs.assessment.challengeRatio, 0, 0.5, 0.05, (n) => update({ assessment: { challengeRatio: n } }), (n) => `${Math.round(n * 100)}%`, false, "generation")}
              {range("mi", "Mock interros", prefs.assessment.mockInterros, 0, 12, 1, (n) => update({ assessment: { mockInterros: n } }), String, false, "generation")}
              {range("me", "Mock exams", prefs.assessment.mockExams, 0, 20, 1, (n) => update({ assessment: { mockExams: n } }), String, false, "generation")}
              {(prefs.assessment.mockInterros !== 6 || prefs.assessment.mockExams !== 10) && <p className="hint">The standard set is 6 mock interros and 10 mock exams.</p>}
              {select("qf", "Question formats", prefs.assessment.questionFormats, [["match-source", "Match my papers"], ["more-proofs", "More proofs"], ["more-computation", "More computation"], ["more-code", "More code"]], (x) => update({ assessment: { questionFormats: x } }), "generation")}
              {toggle("hints", "Show hints", prefs.assessment.hints, (b) => update({ assessment: { hints: b } }), "rendering")}
              {toggle("scheme", "Show marking schemes", prefs.assessment.showMarkingScheme, (b) => update({ assessment: { showMarkingScheme: b } }), "rendering")}
              {select("reveal", "Answers in the reader", prefs.assessment.answerReveal, [["after-attempt", "Hidden until I open them"], ["per-question", "Reveal one at a time in practice"], ["always-visible", "Always open"]], (x) => update({ assessment: { answerReveal: x } }), "reader")}
              {toggle("timed", "Time practice papers by default", prefs.assessment.timed, (b) => update({ assessment: { timed: b } }), "reader")}
              {select("strict", "Self-marking strictness", prefs.assessment.gradingStrictness, [["lenient", "Lenient: half marks allowed everywhere"], ["standard", "Standard: per marking-scheme step"], ["strict", "Strict: full marks or zero"]], (x) => update({ assessment: { gradingStrictness: x } }), "reader")}
            </>
          )}

          {tab === 4 && (
            <>
              {select("theme", "Theme", v.theme, [["system", "Follow my device"], ["light", "Light"], ["dark", "Dark"]], (x) => update({ visual: { theme: x } }), "rendering")}
              {select("palette", "Colour theme", v.palette, [...(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((k) => [k, PALETTES[k].label] as const), ["custom", "Custom colours"] as const], (x) => update({ visual: { palette: x } }), "rendering")}
              {v.palette === "custom" && (
                <fieldset>
                  <legend>Custom colours</legend>
                  <div className="row">
                    <div><label htmlFor="accent">Accent</label><input id="accent" type="color" value={v.accent} onChange={(e) => update({ visual: { accent: e.target.value } })} /></div>
                    <div><label htmlFor="bg">Page background</label><input id="bg" type="color" value={v.background ?? "#f7f4ee"} onChange={(e) => update({ visual: { background: e.target.value } })} /></div>
                    {v.background && <button type="button" className="btn btn-sm" onClick={() => update({ visual: { background: null } })}>Use theme background</button>}
                  </div>
                  <p className="hint">Colours are checked for contrast as you pick. If a combination would be hard to read, it is adjusted to the nearest readable shade and you are told.{accentContrast ? ` Accent contrast on this background: ${accentContrast.toFixed(1)}:1.` : ""}</p>
                </fieldset>
              )}
              {select("font", "Typeface", v.fontFamily, [["serif", "Serif (book)"], ["sans", "Sans-serif"], ["readable", "High-legibility sans"], ["mono", "Monospace"]], (x) => update({ visual: { fontFamily: x } }), "rendering")}
              {range("scale", "Text size", v.fontScale, 0.85, 1.5, 0.05, (n) => update({ visual: { fontScale: n } }), (n) => `${Math.round(n * 100)}%`)}
              {range("lh", "Line spacing", v.lineHeight, 1.3, 2.1, 0.05, (n) => update({ visual: { lineHeight: n } }), (n) => n.toFixed(2))}
              {select("density", "Density", v.density, [["comfortable", "Comfortable"], ["compact", "Compact"]], (x) => update({ visual: { density: x } }))}
              {select("width", "Content width", v.contentWidth, [["narrow", "Narrow"], ["medium", "Medium"], ["wide", "Wide"]], (x) => update({ visual: { contentWidth: x } }))}
              {select("shape", "Card shape", v.cardShape, [["soft", "Soft corners"], ["sharp", "Sharp corners"], ["round", "Round corners"]], (x) => update({ visual: { cardShape: x } }))}
              {select("dpal", "Diagram colours", v.diagramPalette, [["theme", "Follow the theme"], ["mono", "Monochrome"], ["vivid", "High-contrast blue"]], (x) => update({ visual: { diagramPalette: x } }))}
              {select("syntax", "Code blocks", v.syntaxTheme, [["theme", "Follow the theme"], ["light", "Always light"], ["dark", "Always dark"]], (x) => update({ visual: { syntaxTheme: x } }))}
              {toggle("print", "Print on white regardless of theme", v.printFriendly, (b) => update({ visual: { printFriendly: b } }), "rendering")}
            </>
          )}

          {tab === 5 && (
            <>
              {select("cite", "Source citations", prefs.organization.citationStyle, [["inline", "Inline: file and page"], ["footnote", "Compact superscript"], ["hidden", "Hidden"]], (x) => update({ organization: { citationStyle: x } }), "rendering", "Hiding citations does not remove the Sources section or the From-your-files / Generated labels.")}
              {range("toc", "Table of contents depth", prefs.organization.tocDepth, 1, 3, 1, (n) => update({ organization: { tocDepth: n } }), String, false, "rendering")}
              {toggle("readtime", "Show estimated reading time", prefs.organization.showReadTime, (b) => update({ organization: { showReadTime: b } }), "rendering")}
              {toggle("standalone", "Offer a standalone file per module", prefs.organization.standaloneModuleFiles, (b) => update({ organization: { standaloneModuleFiles: b } }), "rendering", "In a semester project each module book can be exported on its own, next to the master book.")}
              <p className="small muted">Export format: self-contained HTML (prints to PDF from your browser). Other formats are not available yet.</p>
            </>
          )}

          {tab === 6 && (
            <>
              <p className="small muted">These only change your reading experience. <Effect kind="reader" /></p>
              {select("motion", "Motion", prefs.reading.reducedMotion, [["system", "Follow my device setting"], ["on", "Reduce motion"], ["off", "Allow motion"]], (x) => update({ reading: { reducedMotion: x } }))}
              {toggle("focus", "Open guides in focus mode", prefs.reading.focusMode, (b) => update({ reading: { focusMode: b } }), undefined, "Hides the contents sidebar. Press F in the reader to toggle.")}
              <p className="small muted">Bookmarks, notes, progress and completed exercises are saved per guide from inside the reader. Keyboard: ← → previous/next section, / search, F focus mode, B bookmark.</p>
            </>
          )}
        </div>
        <Preview prefs={prefs} />
      </div>
    </div>
  );
}
