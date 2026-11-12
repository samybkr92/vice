"use client";

import { useState, useTransition } from "react";
import { listModelsAction, removeAiKeyAction, saveAiKeyAction, setActiveAiAction, setAiModelAction } from "@/app/actions";
import { AI_CATALOG, type CatalogEntry } from "@/lib/ai-catalog";

interface Saved {
  provider: string;
  hint: string;
  model: string;
}
type Msg = { error?: string; ok?: string };
const TIER: Record<CatalogEntry["tier"], [string, string]> = { paid: ["Paid", "pill-muted"], "free-tier": ["Free tier", "pill-ok"], varies: ["Free credits vary", "pill-warn"] };

function Provider({ entry, saved, active }: { entry: CatalogEntry; saved?: Saved; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [model, setModel] = useState(saved?.model ?? entry.defaultModel);
  const [models, setModels] = useState<string[]>([]);
  const [msg, setMsg] = useState<Msg>({});
  const [pending, start] = useTransition();
  const id = `ai-${entry.id}`;
  const [tier, tierCls] = TIER[entry.tier];

  const run = (fn: () => Promise<Msg>, after?: (m: Msg) => void) =>
    start(async () => {
      setMsg({});
      const r = await fn();
      setMsg(r);
      after?.(r);
    });

  return (
    <article className="card" style={active ? { borderColor: "var(--accent)", boxShadow: "inset 0 0 0 1px var(--accent)" } : undefined}>
      <div className="row spread">
        <div className="row" style={{ gap: "0.6rem" }}>
          <h3 style={{ margin: 0 }}>{entry.label}</h3>
          <span className={`pill ${tierCls}`}>{tier}</span>
          {saved && <span className="pill pill-blue">Key •••• {saved.hint}</span>}
          {active && <span className="pill pill-accent">In use</span>}
        </div>
        <div className="row">
          {saved && !active && <button type="button" className="btn btn-sm btn-primary" disabled={pending} onClick={() => run(() => setActiveAiAction(entry.id))}>Use this</button>}
          <button type="button" className="btn btn-sm" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((o) => !o)}>{saved ? "Manage" : "Add key"}</button>
        </div>
      </div>
      <p className="small muted" style={{ margin: "0.4rem 0 0" }}>{entry.tierNote}{saved ? ` Model: ${saved.model}.` : ""}</p>
      {msg.error && <p className="note note-bad small" role="alert" style={{ marginTop: "0.6rem" }}>{msg.error}</p>}
      {msg.ok && <p className="note note-ok small" role="status" style={{ marginTop: "0.6rem" }}>{msg.ok}</p>}
      {open && (
        <div id={`${id}-panel`} style={{ marginTop: "0.9rem" }}>
          <p className="note small">{entry.caveat}</p>
          <div className="field">
            <label htmlFor={`${id}-key`}>API key {saved && <span className="muted" style={{ fontWeight: 400 }}>(leave empty to keep the saved one)</span>}</label>
            <input id={`${id}-key`} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={saved ? `•••• ${saved.hint}` : "Paste your key"} />
            <p className="hint">
              Get one at <a href={entry.keyUrl} target="_blank" rel="noopener noreferrer">{new URL(entry.keyUrl).host}</a>. The key is encrypted on this server, is never shown again, and is used only for your own jobs. Remove it any time.
            </p>
          </div>
          <div className="field">
            <label htmlFor={`${id}-model`}>Model</label>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input id={`${id}-model`} type="text" list={`${id}-models`} value={model} onChange={(e) => setModel(e.target.value)} placeholder={entry.modelHint} spellCheck={false} />
              <button type="button" className="btn btn-sm" disabled={pending || (!key && !saved)} onClick={() => run(async () => { const r = await listModelsAction(entry.id, key); if (r.models) { setModels(r.models); return { ok: `${r.models.length} model(s) available to this key.` }; } return { error: r.error }; })}>Load list</button>
            </div>
            <datalist id={`${id}-models`}>{(entry.id === "openrouter" ? [...models.filter((m) => m.endsWith(":free")), ...models.filter((m) => !m.endsWith(":free"))] : models).map((m) => <option key={m} value={m} />)}</datalist>
            <p className="hint">Model names change. Load the list to see what your key can use; smaller models return malformed structure more often, and a section that fails validation is marked failed rather than guessed.</p>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={pending || (!key && !saved)} onClick={() => run(() => saveAiKeyAction(entry.id, key, model), (r) => r.ok && setKey(""))}>
              {pending ? "Testing…" : key || !saved ? "Test and save" : "Re-test"}
            </button>
            {saved && model !== saved.model && !key && <button type="button" className="btn" disabled={pending} onClick={() => run(() => setAiModelAction(entry.id, model))}>Change model only</button>}
            {saved && <button type="button" className="btn btn-danger" disabled={pending} onClick={() => confirm(`Delete your ${entry.label} key from this server?`) && run(() => removeAiKeyAction(entry.id), () => setKey(""))}>Remove key</button>}
          </div>
        </div>
      )}
    </article>
  );
}

export function AiProviders({ saved, active, operatorLabel, operatorConfigured }: { saved: Saved[]; active: string; operatorLabel: string; operatorConfigured: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<Msg>({});
  return (
    <div className="stack">
      <article className="card" style={active === "operator" ? { borderColor: "var(--accent)", boxShadow: "inset 0 0 0 1px var(--accent)" } : undefined}>
        <div className="row spread">
          <div className="row" style={{ gap: "0.6rem" }}><h3 style={{ margin: 0 }}>Instance default</h3>{active === "operator" && <span className="pill pill-accent">In use</span>}</div>
          {active !== "operator" && <button type="button" className="btn btn-sm btn-primary" disabled={pending} onClick={() => start(async () => setMsg(await setActiveAiAction("operator")))}>Use this</button>}
        </div>
        <p className="small muted" style={{ margin: "0.4rem 0 0" }}>{operatorLabel}{operatorConfigured ? "" : ". Nothing is configured by the operator, so add your own key below to get written content."}</p>
        {msg.error && <p className="note note-bad small" role="alert">{msg.error}</p>}
      </article>
      {AI_CATALOG.map((e) => <Provider key={e.id} entry={e} saved={saved.find((s) => s.provider === e.id)} active={active === e.id} />)}
    </div>
  );
}
