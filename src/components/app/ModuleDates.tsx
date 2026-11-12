"use client";

import { useTransition } from "react";
import { updateModuleAction } from "@/app/actions";

export function ModuleDates({ modules }: { modules: { id: string; name: string; examDate: string | null }[] }) {
  const [pending, start] = useTransition();
  return (
    <div className="row" aria-busy={pending}>
      {modules.map((m) => (
        <div key={m.id} style={{ flex: "1 1 12rem" }}>
          <label htmlFor={`ed-${m.id}`}>{m.name} — exam date</label>
          <input id={`ed-${m.id}`} type="date" defaultValue={m.examDate ?? ""} onChange={(e) => start(() => updateModuleAction(m.id, { examDate: e.target.value || null }))} />
        </div>
      ))}
    </div>
  );
}
