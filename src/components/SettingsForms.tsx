"use client";

import { useActionState } from "react";
import { deleteAccountAction, updateProfileAction } from "@/app/actions";

export function ProfileForm({ name, profile }: { name: string; profile: Record<string, string> }) {
  const [state, action, pending] = useActionState(updateProfileAction, {});
  const f = (id: string, label: string, type = "text", hint?: string) => (
    <div className="field"><label htmlFor={id}>{label}</label><input id={id} name={id} type={type} defaultValue={profile[id] ?? ""} maxLength={120} min={type === "number" ? 0 : undefined} max={type === "number" ? 100 : undefined} />{hint && <p className="hint">{hint}</p>}</div>
  );
  return (
    <form action={action} className="card">
      <div className="grid2">
        <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" type="text" defaultValue={name} maxLength={80} /></div>
        {f("institution", "Institution")}{f("program", "Programme")}{f("level", "Level / year")}{f("track", "Degree track")}
        {f("weeklyHours", "Study hours available per week", "number", "Turns the study plan into hours.")}
        <div className="field"><label htmlFor="familiarity">Prior familiarity</label>
          <select id="familiarity" name="familiarity" defaultValue={profile.familiarity ?? ""}><option value="">Prefer not to say</option><option value="new">Mostly new to me</option><option value="some">I have seen some of it</option><option value="review">Mostly revision</option></select>
        </div>
      </div>
      <div className="row"><button className="btn btn-primary" disabled={pending}>Save</button>{state.ok && <span role="status" className="small" style={{ color: "var(--ok)" }}>{state.ok}</span>}</div>
    </form>
  );
}

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(deleteAccountAction, {});
  return (
    <form action={action} className="card" style={{ borderColor: "var(--bad)" }}>
      <h3>Delete account</h3>
      <p className="small muted">Deletes your account, every project, all uploaded originals, extracted text, analyses, guides, notes and attempts, immediately and permanently. Download an export first if you want a copy.</p>
      {state.error && <p className="note note-bad" role="alert">{state.error}</p>}
      <div className="field"><label htmlFor="confirm">Type <strong>{email}</strong> to confirm</label><input id="confirm" name="confirm" type="text" autoComplete="off" /></div>
      <button className="btn btn-danger" disabled={pending}>Delete everything</button>
    </form>
  );
}
