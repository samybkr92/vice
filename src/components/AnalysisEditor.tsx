"use client";

import { useState, useTransition } from "react";
import { saveAnalysisAction } from "@/app/actions";
import type { AnalysisEdits, AnalysisResult, Priority } from "@/server/analysis";

const PRIORITY: Record<Priority, string> = { must: "Must-Master", high: "High Probability", low: "Low Yield" };
const FORMAT: Record<string, string> = { computation: "Computation", proof: "Proof", derivation: "Derivation", code: "Code", trace: "Trace by hand", drawing: "Drawing", "course-question": "Course question", analysis: "Analysis", other: "Other" };
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function AnalysisEditor({ analysisId, result, approvedAt, moduleName }: { analysisId: string; result: AnalysisResult; approvedAt: string | null; moduleName: string }) {
  const [chapters, setChapters] = useState(() => result.chapters.map((c) => ({ key: c.key, title: c.title, excluded: !!c.excluded, priority: result.topics.find((t) => t.key === c.key)!.priority })));
  const [qTopics, setQTopics] = useState<Record<string, string | null>>({});
  const [ack, setAck] = useState(result.validated);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  const [dirty, setDirty] = useState(false);
  const d = result.denominators;
  const fileOf = (id: string) => result.files.find((f) => f.id === id);

  const edit = (key: string, patch: Partial<(typeof chapters)[number]>) => {
    setChapters((cur) => cur.map((c) => (c.key === key ? { ...c, ...patch } : c)));
    setDirty(true);
  };
  const move = (i: number, dir: -1 | 1) => {
    setChapters((cur) => {
      const next = [...cur];
      const j = i + dir;
      if (j < 0 || j >= next.length) return cur;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  };
  const submit = (approve: boolean) =>
    start(async () => {
      const edits: AnalysisEdits = dirty
        ? {
            chapters: chapters.map((c) => {
              const orig = result.topics.find((t) => t.key === c.key)!;
              return { key: c.key, title: c.title, excluded: c.excluded, priority: c.priority !== orig.priority ? c.priority : undefined };
            }),
            order: chapters.map((c) => c.key),
            questionTopics: qTopics,
          }
        : {};
      const res = await saveAnalysisAction(analysisId, edits, approve);
      setMsg(res);
      if (res.ok) {
        setDirty(false);
        setQTopics({});
      }
    });

  return (
    <div className="stack">
      {result.flags.map((f, i) => (
        <p key={i} className={`note ${f.level === "warn" ? "note-warn" : ""}`}>{f.text}</p>
      ))}

      <div className="grid3">
        <div className="card"><p className="label muted">Read in full</p><p style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0 }}>{d.questions} questions</p><p className="small muted" style={{ margin: 0 }}>from {d.assessmentFiles} assessment file(s): {d.exams} exam, {d.interros} interro, {d.tds} TD, {d.tps} TP</p></div>
        <div className="card"><p className="label muted">Evidence</p><p style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0 }}>{result.validated ? "Validated by papers" : "Unvalidated"}</p><p className="small muted" style={{ margin: 0 }}>{result.validated ? `${d.examQuestions} exam/interro question(s) weigh the priorities.` : "No past exam or interro for this module."}</p></div>
        <div className="card"><p className="label muted">Method</p><p style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0 }}>{result.engine === "model-assisted" ? "Rules + model labels" : "Rule-based"}</p><p className="small muted" style={{ margin: 0 }}>Counts and shares are always computed from the question records, never estimated by a model.</p></div>
      </div>

      <section aria-labelledby="pm-h">
        <h3 id="pm-h">Chapter outline and Strategic Priority Matrix</h3>
        <p className="small muted">Rename, reorder, re-rank or leave out chapters. Priority changes how much exam apparatus a chapter gets; every included chapter is still explained in full.</p>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th scope="col">Order</th><th scope="col">Chapter</th><th scope="col">Priority</th><th scope="col" className="num">Questions</th><th scope="col">Exam · Interro · TD · TP</th><th scope="col">Evidence</th><th scope="col">Include</th></tr></thead>
            <tbody>
              {chapters.map((c, i) => {
                const t = result.topics.find((x) => x.key === c.key)!;
                return (
                  <tr key={c.key} style={c.excluded ? { opacity: 0.55 } : undefined}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${c.title} up`}>↑</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => move(i, 1)} disabled={i === chapters.length - 1} aria-label={`Move ${c.title} down`}>↓</button>
                    </td>
                    <td style={{ minWidth: "13rem" }}><label className="sr-only" htmlFor={`ct-${c.key}`}>Chapter title</label><input id={`ct-${c.key}`} type="text" value={c.title} maxLength={120} onChange={(e) => edit(c.key, { title: e.target.value })} /></td>
                    <td>
                      <label className="sr-only" htmlFor={`cp-${c.key}`}>Priority of {c.title}</label>
                      <select id={`cp-${c.key}`} value={c.priority} onChange={(e) => edit(c.key, { priority: e.target.value as Priority })} style={{ minWidth: "9.5rem" }}>
                        {(Object.keys(PRIORITY) as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY[p]}</option>)}
                      </select>
                      {(t.editedByStudent || c.priority !== t.priority) && <span className="hint" style={{ display: "block" }}>Set by you</span>}
                    </td>
                    <td className="num">{t.questionCount} / {d.questions}<div className="bar" aria-hidden="true"><span style={{ width: pct(t.share) }} /></div></td>
                    <td className="mono">{t.byKind.exam} · {t.byKind.interro} · {t.byKind.td} · {t.byKind.tp}</td>
                    <td className="small" style={{ maxWidth: "20rem" }}>
                      <span className={`pill ${t.confidence === "evidence" ? "pill-ok" : t.confidence === "weak" ? "pill-warn" : "pill-muted"}`}>{t.confidence === "evidence" ? "Evidence" : t.confidence === "weak" ? "Thin evidence" : "Unvalidated"}</span>
                      <span style={{ display: "block", marginTop: "0.25rem" }}>{t.priorityReason}</span>
                      {t.years.length > 0 && <span className="hint">Years: {t.years.join(", ")}</span>}
                    </td>
                    <td><label className="check" style={{ margin: 0 }}><input type="checkbox" checked={!c.excluded} onChange={(e) => edit(c.key, { excluded: !e.target.checked })} /><span className="sr-only">Include {c.title}</span></label></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid2">
        <section className="card" aria-labelledby="dna-h">
          <h3 id="dna-h">Assessment DNA</h3>
          <table className="data">
            <thead><tr><th scope="col">Paper</th><th scope="col" className="num">Supplied</th><th scope="col">Duration</th><th scope="col">Marks</th><th scope="col" className="num">Questions / paper</th></tr></thead>
            <tbody>
              {(["exam", "interro"] as const).map((k) => {
                const p = result.examProfile[k];
                return <tr key={k}><th scope="row" style={{ textTransform: "capitalize", font: "600 0.9rem var(--sans)", letterSpacing: 0, color: "var(--ink)" }}>{k}s</th><td className="num">{p.papers}</td><td>{p.durationMin ? `${p.durationMin} min` : p.papers ? "not stated" : "–"}</td><td>{p.totalMarks ?? (p.papers ? "not readable" : "–")}</td><td className="num">{p.avgQuestions ?? "–"}</td></tr>;
              })}
            </tbody>
          </table>
          <p className="small" style={{ marginTop: "0.8rem" }}><strong>Course-question track:</strong> {result.courseQuestionTrack.note}</p>
          {[result.examProfile.allowedMaterials, ...result.examProfile.notes].filter(Boolean).map((n) => <p key={n} className="small muted" style={{ margin: 0 }}>{n}</p>)}
        </section>
        <section className="card" aria-labelledby="fmt-h">
          <h3 id="fmt-h">How questions are framed</h3>
          {result.formats.length ? (
            <table className="data">
              <thead><tr><th scope="col">Format</th><th scope="col" className="num">Count</th><th scope="col" className="num">Share of {d.questions}</th></tr></thead>
              <tbody>{result.formats.map((f) => <tr key={f.format}><td>{FORMAT[f.format]}</td><td className="num">{f.count}</td><td className="num">{pct(f.share)}</td></tr>)}</tbody>
            </table>
          ) : <p className="muted small">No assessment questions to classify.</p>}
          {result.yearTrend.length > 1 && <p className="small muted" style={{ marginTop: "0.8rem" }}>Years covered: {result.yearTrend.map((y) => y.year).join(", ")}. The guide overview shows the per-year table.</p>}
        </section>
      </div>

      <details className="card">
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Source evidence: all {result.questions.length} question(s), with the chapter each was matched to</summary>
        <p className="small muted" style={{ marginTop: "0.6rem" }}>Low-confidence matches are marked. Reassign a question and save: every number is recomputed.</p>
        <div className="table-scroll" style={{ maxHeight: "30rem", overflowY: "auto" }}>
          <table className="data">
            <thead><tr><th scope="col">Id</th><th scope="col">Source</th><th scope="col">Question (start)</th><th scope="col">Format</th><th scope="col" className="num">Marks</th><th scope="col">Chapter</th></tr></thead>
            <tbody>
              {result.questions.map((q) => {
                const f = fileOf(q.fileId);
                const cur = q.id in qTopics ? qTopics[q.id] : q.topicKey;
                return (
                  <tr key={q.id}>
                    <td className="mono">{q.id}</td>
                    <td className="small">{f?.filename}{f?.year ? ` (${f.year})` : ""}, p. {q.pageNo}</td>
                    <td className="small" style={{ maxWidth: "24rem" }} dir="auto">{q.text.slice(0, 180)}{q.text.length > 180 ? "…" : ""}</td>
                    <td className="small">{FORMAT[q.format]}</td>
                    <td className="num">{q.marks ?? "–"}</td>
                    <td>
                      <label className="sr-only" htmlFor={`qt-${q.id}`}>Chapter for {q.id}</label>
                      <select id={`qt-${q.id}`} value={cur ?? ""} onChange={(e) => { setQTopics((m) => ({ ...m, [q.id]: e.target.value || null })); setDirty(true); }} style={{ minWidth: "10rem", borderColor: !cur ? "var(--bad)" : undefined }}>
                        <option value="">Unmatched</option>
                        {result.chapters.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
                      </select>
                      {q.confidence < 0.5 && !(q.id in qTopics) && <span className="hint" style={{ display: "block", color: "var(--warn)" }}>Low-confidence match</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      <section className="card" aria-labelledby="ap-h">
        <h3 id="ap-h">Approve before generating</h3>
        {!result.validated && (
          <label className="check" style={{ marginBottom: "0.8rem" }}>
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I understand that {moduleName} has no past exams or interros, so this will be a <strong>content-first guide with unvalidated priorities</strong>. (You can instead wait and upload past papers, then re-run the analysis.)</span>
          </label>
        )}
        {msg.error && <p className="note note-bad" role="alert">{msg.error}</p>}
        {msg.ok && <p className="note note-ok" role="status">{msg.ok}</p>}
        {!msg.ok && !dirty && approvedAt && <p className="note note-ok" role="status">Analysis approved on {approvedAt.slice(0, 10)}. You can generate, or keep editing and approve again.</p>}
        {!msg.ok && !dirty && !approvedAt && result.edited && <p className="note" role="status">Your changes are saved and every number was recomputed. Approve when it looks right.</p>}
        <div className="row">
          <button type="button" className="btn" disabled={pending || !dirty} onClick={() => submit(false)}>Save changes</button>
          <button type="button" className="btn btn-primary" disabled={pending || !ack} onClick={() => submit(true)}>{approvedAt && !dirty ? "Approved ✓ — approve again" : dirty ? "Save and approve" : "Approve analysis"}</button>
          {approvedAt && !dirty && <span className="small muted">Approved {approvedAt.slice(0, 10)}</span>}
        </div>
      </section>
    </div>
  );
}
