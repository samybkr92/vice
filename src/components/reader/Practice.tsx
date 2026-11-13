"use client";

import { KuboSay, scoreLine } from "@/components/shared/Kubo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ProblemParts } from "@/lib/render";

type Phase = "setup" | "running" | "marking" | "done";
const fmt = (s: number) => `${String(Math.floor(Math.abs(s) / 60)).padStart(2, "0")}:${String(Math.abs(s) % 60).padStart(2, "0")}`;

export function Practice({ guideId, sectionKey, title, problems, durationMin, timedDefault, reveal, strictness, generated }: {
  guideId: string; sectionKey: string; title: string; problems: ProblemParts[]; durationMin: number | null; timedDefault: boolean;
  reveal: "after-attempt" | "per-question" | "always-visible"; strictness: "lenient" | "standard" | "strict"; generated: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("setup");
  const [timed, setTimed] = useState(timedDefault);
  const [minutes, setMinutes] = useState(durationMin ?? Math.max(10, problems.length * 8));
  const [elapsed, setElapsed] = useState(0);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [steps, setSteps] = useState<Record<string, boolean[]>>({});
  const [result, setResult] = useState<{ score: number; maxScore: number } | null>(null);
  const [error, setError] = useState("");
  const [announced, setAnnounced] = useState("");
  const startedAt = useRef("");
  const t0 = useRef(0);
  const max = problems.reduce((s, p) => s + p.marks, 0);

  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0.current) / 1000)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const remaining = minutes * 60 - elapsed;
  useEffect(() => {
    if (phase === "running" && timed && remaining === 300) setAnnounced("Five minutes left.");
    if (phase === "running" && timed && remaining === 0) setAnnounced("Time is up. Finish your current answer, then mark your work.");
  }, [remaining, phase, timed]);

  const start = () => {
    startedAt.current = new Date().toISOString();
    t0.current = Date.now();
    setElapsed(0);
    setPhase("running");
  };
  const setMark = (id: string, v: number, cap: number) => setMarks((m) => ({ ...m, [id]: Math.max(0, Math.min(cap, Number.isFinite(v) ? v : 0)) }));

  async function submit() {
    setError("");
    try {
      const r = await fetch(`/api/guides/${guideId}/attempts`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sectionKey, timed, startedAt: startedAt.current, durationS: elapsed, marks }) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setResult(body);
      setPhase("done");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Your score could not be saved. Check your connection and try again; your marks are still on this page.");
    }
  }

  const showSolution = (id: string) => phase === "marking" || phase === "done" || reveal === "always-visible" || revealed.has(id);

  return (
    <div className="stack">
      {generated && <p className="note">This is a <strong>generated</strong> practice paper, not a paper written by your teacher.</p>}
      {phase === "setup" && (
        <section className="card" aria-labelledby="ps-h">
          <h2 id="ps-h">Before you start</h2>
          <p className="muted small">{problems.length} question(s), {max} mark(s){durationMin ? `. The paper states ${durationMin} minutes.` : ". No duration is stated; a suggested time is filled in."}</p>
          <label className="check"><input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} /><span>Time this attempt</span></label>
          {timed && <div className="field" style={{ maxWidth: "12rem", marginTop: "0.6rem" }}><label htmlFor="mins">Minutes</label><input id="mins" type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(Math.max(1, Math.min(600, Number(e.target.value) || 1)))} /></div>}
          <p className="small muted">Work on paper. {reveal === "per-question" ? "You can reveal one solution at a time." : reveal === "always-visible" ? "Solutions are shown from the start (change this in Settings → Assessment)." : "Solutions stay hidden until you finish."} You then mark yourself against the solution{strictness === "strict" ? " (strict: full marks or zero)" : strictness === "lenient" ? " (lenient: half marks allowed)" : " (per marking-scheme step where one exists)"}. The timer never submits for you.</p>
          <button type="button" className="btn btn-primary" onClick={start}>Start</button>
        </section>
      )}

      {phase !== "setup" && (
        <div className="card row spread no-print" style={{ position: "sticky", top: "4rem", zIndex: 5 }}>
          <div>
            <span className="label muted">{phase === "running" ? (timed ? "Time left" : "Elapsed") : "Time used"}</span>
            <div className={`timer${phase === "running" && timed && remaining <= 300 ? " low" : ""}`} aria-hidden="true">{phase === "running" && timed ? (remaining < 0 ? "+" : "") + fmt(remaining) : fmt(elapsed)}</div>
            <span className="sr-only" role="status" aria-live="assertive">{announced}</span>
          </div>
          {phase === "running" && <button type="button" className="btn btn-primary" onClick={() => setPhase("marking")}>Finish and mark my work</button>}
          {phase === "marking" && <div style={{ textAlign: "right" }}><span className="label muted">Your marks</span><div className="timer">{Object.values(marks).reduce((s, v) => s + v, 0)} / {max}</div></div>}
          {phase === "done" && result && <div style={{ textAlign: "right" }}><span className="label muted">Score saved</span><div className="timer">{result.score} / {result.maxScore}</div></div>}
          {phase === "done" && result && (() => { const k = scoreLine(result.score, result.maxScore); return <div className="practice-kubo"><KuboSay mood={k.mood} size={84}>{k.text}</KuboSay></div>; })()}
        </div>
      )}
      {phase === "running" && timed && remaining <= 0 && <p className="note note-warn" role="alert">Time is up. Finish your sentence, then choose “Finish and mark my work”.</p>}

      {phase !== "setup" && problems.map((p) => {
        const stepState = steps[p.id] ?? p.scheme.map(() => false);
        const useSteps = strictness === "standard" && p.scheme.length > 0;
        return (
          <article key={p.id} className="problem">
            <header className="problem-head">
              <h3 className="problem-label" dir="auto">{p.label}</h3>
              <span className={`badge badge-${p.badge.cls}`}>{p.badge.text}</span>
              <span className="marks">{p.marks} pts</span>
            </header>
            <div className="statement" dangerouslySetInnerHTML={{ __html: p.statementHtml }} />
            {p.hintHtml && phase === "running" && <details className="hint"><summary>Hint</summary><div dangerouslySetInnerHTML={{ __html: p.hintHtml }} /></details>}
            {phase === "running" && reveal === "per-question" && !revealed.has(p.id) && <button type="button" className="btn btn-sm" style={{ marginTop: "0.6rem" }} onClick={() => setRevealed((s) => new Set(s).add(p.id))}>Reveal this solution</button>}
            {showSolution(p.id) && (
              <div style={{ borderTop: "1px dashed var(--g-line)", marginTop: "0.8rem", paddingTop: "0.8rem" }}>
                <p className="callout-kind" style={{ margin: "0 0 0.4rem", color: "var(--g-accent)" }}>Solution</p>
                <div dangerouslySetInnerHTML={{ __html: p.solutionHtml }} />
              </div>
            )}
            {phase === "marking" && (
              <fieldset style={{ marginTop: "0.9rem", fontFamily: "var(--sans)" }}>
                <legend>Mark yourself</legend>
                {strictness === "strict" ? (
                  <div className="row">
                    <label className="check"><input type="radio" name={`m-${p.id}`} checked={(marks[p.id] ?? 0) === p.marks} onChange={() => setMark(p.id, p.marks, p.marks)} />Fully correct ({p.marks})</label>
                    <label className="check"><input type="radio" name={`m-${p.id}`} checked={(marks[p.id] ?? 0) === 0} onChange={() => setMark(p.id, 0, p.marks)} />Not fully correct (0)</label>
                  </div>
                ) : useSteps ? (
                  p.scheme.map((s, i) => (
                    <label key={i} className="check">
                      <input type="checkbox" checked={stepState[i]} onChange={(e) => { const next = [...stepState]; next[i] = e.target.checked; setSteps((x) => ({ ...x, [p.id]: next })); setMark(p.id, p.scheme.reduce((sum, st, k) => sum + (next[k] ? st.marks : 0), 0), p.marks); }} />
                      <span>{s.step} <span className="muted">({s.marks})</span></span>
                    </label>
                  ))
                ) : (
                  <div className="row"><label htmlFor={`mk-${p.id}`} style={{ margin: 0 }}>Marks out of {p.marks}</label><input id={`mk-${p.id}`} type="number" min={0} max={p.marks} step={strictness === "lenient" ? 0.5 : 0.25} value={marks[p.id] ?? 0} onChange={(e) => setMark(p.id, Number(e.target.value), p.marks)} style={{ width: "6rem" }} /></div>
                )}
              </fieldset>
            )}
            {phase === "done" && <p className="small" style={{ fontFamily: "var(--sans)", marginTop: "0.6rem" }}>You gave yourself <strong>{marks[p.id] ?? 0} / {p.marks}</strong>.</p>}
          </article>
        );
      })}

      {phase === "marking" && (
        <div className="card">
          {error && <p className="note note-bad" role="alert">{error}</p>}
          <p className="small muted">Scores are self-assessed against the solution shown. They are for your own tracking and are not a prediction of an exam mark.</p>
          <button type="button" className="btn btn-primary" onClick={() => void submit()}>Save my score</button>
        </div>
      )}
      {phase === "done" && (
        <div className="row">
          <button type="button" className="btn" onClick={() => { setPhase("setup"); setMarks({}); setSteps({}); setRevealed(new Set()); setResult(null); }}>Try again</button>
          <Link className="btn btn-primary" href={`/app/guides/${guideId}/practice`}>Choose another paper</Link>
        </div>
      )}
    </div>
  );
}
