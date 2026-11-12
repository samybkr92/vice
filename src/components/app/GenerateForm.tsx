"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startGenerationAction } from "@/app/actions";

export interface ModulePlan {
  id: string;
  name: string;
  approved: boolean;
  hasAnalysis: boolean;
  validated: boolean;
  steps: number;
  modelSteps: number;
  inputTokens: number;
  outputTokens: number;
  cost: number | null;
  summary: string[];
  existing: number;
}

export function GenerateForm({ projectId, modules, hasModel, priceKnown, byokLabel }: { projectId: string; modules: ModulePlan[]; hasModel: boolean; priceKnown: boolean; byokLabel?: string }) {
  const [picked, setPicked] = useState(() => new Set(modules.filter((m) => m.approved).map((m) => m.id)));
  const [state, setState] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const chosen = modules.filter((m) => picked.has(m.id));
  const tokens = chosen.reduce((s, m) => s + m.inputTokens + m.outputTokens, 0);
  const cost = chosen.reduce((s, m) => s + (m.cost ?? 0), 0);
  return (
    <div className="stack">
      <div className="table-scroll">
        <table className="data">
          <thead><tr><th scope="col">Build</th><th scope="col">Module</th><th scope="col">What will be built</th><th scope="col" className="num">Sections</th><th scope="col" className="num">Model calls needed for</th><th scope="col" className="num">Est. tokens</th></tr></thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m.id}>
                <td><label className="check" style={{ margin: 0 }}><input type="checkbox" disabled={!m.approved} checked={picked.has(m.id)} onChange={(e) => setPicked((cur) => { const n = new Set(cur); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} /><span className="sr-only">Build {m.name}</span></label></td>
                <th scope="row" style={{ font: "600 0.9rem var(--sans)", letterSpacing: 0, textTransform: "none", color: "var(--ink)" }}>
                  {m.name}
                  <span className="hint" style={{ display: "block", fontWeight: 400 }}>
                    {!m.hasAnalysis ? "No analysis yet" : !m.approved ? "Analysis not approved yet" : m.validated ? "Evidence-backed" : "Content-first, unvalidated priorities"}
                    {m.existing > 0 && ` · ${m.existing} earlier version(s) are kept`}
                  </span>
                </th>
                <td className="small">{m.summary.join(" · ") || "–"}</td>
                <td className="num">{m.steps || "–"}</td>
                <td className="num">{hasModel ? `${m.modelSteps} sections` : "none (no model)"}</td>
                <td className="num">{hasModel && m.steps ? `~${Math.round((m.inputTokens + m.outputTokens) / 1000)}k` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasModel && byokLabel ? (
        <p className="note">
          Using <strong>{byokLabel}</strong>. Rough usage for the selected module(s): about <strong>{Math.round(tokens / 1000)}k tokens</strong> across {chosen.reduce((s, m) => s + m.modelSteps, 0)} model-written section(s). That counts against your own provider account: compare it with your free-tier or paid limits first. If a limit is hit, generation stops, finished sections are kept, and you can retry later. Calls are spaced to respect typical per-minute limits, so a free tier can be slow.
        </p>
      ) : hasModel ? (
        <p className="note">
          Rough usage for the selected module(s): about <strong>{Math.round(tokens / 1000)}k tokens</strong>
          {priceKnown ? <> , roughly <strong>${cost.toFixed(2)}</strong> at the configured price</> : <> . No price is configured on this instance, so no cost figure is shown</>}. This is an estimate from page counts and section counts, not a quote. Generation stops if the project budget is reached, and finished sections are kept.
        </p>
      ) : (
        <p className="note note-warn">No model is configured, so nothing here costs anything. The guide will contain the evidence analysis, your real TDs and papers as extracted, source extracts per chapter, tips from the evidence and a study plan. Written explanations, solutions, drills and mock papers will be marked as not produced.</p>
      )}
      {state.error && <p className="note note-bad" role="alert">{state.error}</p>}
      <div className="row">
        <button type="button" className="btn btn-accent" disabled={pending || !chosen.length} onClick={() => start(async () => { const res = await startGenerationAction(projectId, [...picked]); setState(res); router.refresh(); })}>
          {pending ? "Starting…" : `Generate ${chosen.length > 1 ? `${chosen.length} module guides` : "guide"}`}
        </button>
        <span className="small muted">Creates a new version each time. Earlier versions and their settings are never overwritten.</span>
      </div>
    </div>
  );
}
