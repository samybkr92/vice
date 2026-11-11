"use client";

import { useState, useTransition } from "react";
import { deleteFileAction, updateFileAction } from "@/app/actions";

export interface InvFile {
  id: string;
  filename: string;
  kind: string;
  kindSource: string;
  kindReason: string | null;
  moduleId: string | null;
  year: string | null;
  series: string | null;
  pageCount: number | null;
  readability: number | null;
  confidence: number | null;
  status: string;
  statusReason: string | null;
  excluded: boolean;
  flags: string[];
  size: number;
}

const STATUS: Record<string, [string, string]> = { pending: ["Queued", "pill-muted"], processing: ["Reading", "pill-accent"], ready: ["Readable", "pill-ok"], unreadable: ["Unreadable", "pill-bad"], duplicate: ["Duplicate", "pill-warn"], error: ["Error", "pill-bad"] };

export function InventoryTable({ files, modules, kinds }: { files: InvFile[]; modules: { id: string; name: string }[]; kinds: [string, string][] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const save = (id: string, patch: Parameters<typeof updateFileAction>[1]) =>
    start(async () => {
      setError("");
      try {
        await updateFileAction(id, patch);
      } catch {
        setError("That change could not be saved. Reload and try again.");
      }
    });
  if (!files.length) return <p className="empty">No files yet. Upload your course material above to build the inventory.</p>;
  return (
    <div>
      {error && <p className="note note-bad" role="alert">{error}</p>}
      <p className="small muted" aria-live="polite">{pending ? "Saving…" : "Types are detected from the content of each file. Correct anything that is wrong; your choices are kept."}</p>
      <div className="table-scroll">
        <table className="data">
          <thead>
            <tr>
              <th scope="col">File</th><th scope="col">Type</th>{modules.length > 1 && <th scope="col">Module</th>}<th scope="col">Year</th><th scope="col">Series</th><th scope="col" className="num">Pages</th><th scope="col">Status</th><th scope="col">Use</th><th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {files.map((f) => {
              const busy = f.status === "pending" || f.status === "processing";
              const usable = f.status === "ready" || f.status === "duplicate";
              return (
                <tr key={f.id} style={f.excluded ? { opacity: 0.62 } : undefined}>
                  <th scope="row" style={{ fontWeight: 600, maxWidth: "16rem", overflowWrap: "anywhere", textTransform: "none", letterSpacing: 0, font: "600 0.9rem var(--sans)", color: "var(--ink)" }}>
                    <a href={`/api/files/${f.id}`} title="Download the original">{f.filename}</a>
                    <span className="hint" style={{ display: "block", fontWeight: 400 }}>
                      {(f.size / 1024).toFixed(0)} KB
                      {f.flags.includes("uncertain-ocr") && " · OCR has uncertain readings: check values"}
                      {f.flags.includes("ocr") && !f.flags.includes("uncertain-ocr") && " · read by OCR"}
                      {f.flags.includes("some-pages-unreadable") && " · some pages have no readable text"}
                      {f.flags.includes("truncated") && " · page limit reached, later pages not read"}
                    </span>
                  </th>
                  <td>
                    <label className="sr-only" htmlFor={`k-${f.id}`}>Type of {f.filename}</label>
                    <select id={`k-${f.id}`} value={f.kind} disabled={busy} onChange={(e) => save(f.id, { kind: e.target.value })} style={{ minWidth: "9.5rem" }}>
                      {kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    {f.status === "ready" && (
                      <span className="hint" style={{ display: "block" }}>
                        {f.kindSource === "user" ? "Set by you" : `${f.confidence != null && f.confidence < 0.6 ? "Low confidence. " : ""}${f.kindReason ?? ""}`}
                      </span>
                    )}
                  </td>
                  {modules.length > 1 && (
                    <td>
                      <label className="sr-only" htmlFor={`m-${f.id}`}>Module of {f.filename}</label>
                      <select id={`m-${f.id}`} value={f.moduleId ?? ""} disabled={busy} onChange={(e) => save(f.id, { moduleId: e.target.value || null })} style={{ minWidth: "8rem", borderColor: !f.moduleId && !f.excluded && usable ? "var(--bad)" : undefined }}>
                        <option value="">Unassigned</option>
                        {modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </td>
                  )}
                  <td><label className="sr-only" htmlFor={`y-${f.id}`}>Year</label><input id={`y-${f.id}`} type="text" defaultValue={f.year ?? ""} key={f.year ?? ""} placeholder="–" disabled={busy} style={{ width: "6.2rem" }} maxLength={9} onBlur={(e) => e.target.value !== (f.year ?? "") && save(f.id, { year: e.target.value || null })} /></td>
                  <td><label className="sr-only" htmlFor={`s-${f.id}`}>Series number</label><input id={`s-${f.id}`} type="text" defaultValue={f.series ?? ""} key={f.series ?? ""} placeholder="–" disabled={busy} style={{ width: "3.6rem" }} maxLength={3} onBlur={(e) => e.target.value !== (f.series ?? "") && save(f.id, { series: e.target.value || null })} /></td>
                  <td className="num">{f.pageCount ?? "–"}</td>
                  <td>
                    <span className={`pill ${STATUS[f.status]?.[1] ?? "pill-muted"}`}>{STATUS[f.status]?.[0] ?? f.status}</span>
                    {f.statusReason && <span className="hint" style={{ display: "block", maxWidth: "15rem" }}>{f.statusReason}</span>}
                  </td>
                  <td>
                    <label className="check" style={{ margin: 0 }}>
                      <input type="checkbox" checked={!f.excluded} disabled={!usable} onChange={(e) => save(f.id, { excluded: !e.target.checked })} />
                      <span className="small">{f.excluded ? "Excluded" : "Included"}</span>
                    </label>
                  </td>
                  <td>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => confirm(`Delete "${f.filename}" from this project? The stored original is removed.`) && start(() => deleteFileAction(f.id))}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
