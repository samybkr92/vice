"use client";

import { useActionState, useState } from "react";
import { createProjectAction } from "@/app/actions";

export function NewProjectForm() {
  const [state, action, pending] = useActionState(createProjectAction, {});
  const [scope, setScope] = useState<"single" | "semester">("single");
  const [rows, setRows] = useState([0]);
  const [next, setNext] = useState(1);
  const shown = scope === "single" ? rows.slice(0, 1) : rows;
  return (
    <form action={action} className="stack">
      {state.error && <p className="note note-bad" role="alert">{state.error}</p>}
      <fieldset>
        <legend>1 · Scope</legend>
        <div className="choice-grid">
          <label className="choice"><input type="radio" name="scope" value="single" checked={scope === "single"} onChange={() => setScope("single")} /><strong>Single module</strong><span>One subject, one complete guide.</span></label>
          <label className="choice"><input type="radio" name="scope" value="semester" checked={scope === "semester"} onChange={() => setScope("semester")} /><strong>Whole semester</strong><span>A standalone book per module plus a master book. Each module is analysed on its own evidence.</span></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>2 · {scope === "single" ? "Module" : "Modules"}</legend>
        {shown.map((id, i) => (
          <div key={id} className="row" style={{ alignItems: "flex-end", marginBottom: "0.75rem" }}>
            <div style={{ flex: "2 1 14rem" }}><label htmlFor={`mn-${id}`}>Module name</label><input id={`mn-${id}`} name="moduleName" type="text" maxLength={120} required={i === 0} placeholder="e.g. Algorithms and Data Structures" /></div>
            <div style={{ flex: "1 1 9rem" }}><label htmlFor={`md-${id}`}>Exam date <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label><input id={`md-${id}`} name="moduleExamDate" type="date" /></div>
            {scope === "semester" && rows.length > 1 && <button type="button" className="btn btn-ghost" onClick={() => setRows((r) => r.filter((x) => x !== id))} aria-label={`Remove module ${i + 1}`}>Remove</button>}
          </div>
        ))}
        {scope === "semester" && rows.length < 12 && <button type="button" className="btn btn-sm" onClick={() => { setRows((r) => [...r, next]); setNext((n) => n + 1); }}>Add module</button>}
        <p className="hint">The exam date drives the study plan. You can add or change it later.</p>
      </fieldset>
      <fieldset>
        <legend>3 · Details <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></legend>
        <div className="grid2">
          <div className="field"><label htmlFor="name">Project name</label><input id="name" name="name" type="text" maxLength={120} placeholder={scope === "single" ? "Defaults to the module name" : "e.g. Semester 3"} /></div>
          <div className="field"><label htmlFor="instructor">Instructor label</label><input id="instructor" name="instructor" type="text" maxLength={80} placeholder="Shown on the guide cover only" /></div>
        </div>
      </fieldset>
      <div className="row"><button className="btn btn-primary" disabled={pending}>{pending ? "Creating…" : "Create project and upload files"}</button></div>
    </form>
  );
}
