"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

interface Item {
  name: string;
  size: number;
  state: "waiting" | "uploading" | "done" | "error";
  error?: string;
}

export function UploadZone({ projectId, maxMb }: { projectId: string; maxMb: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function upload(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    const start = items.length;
    setItems((cur) => [...cur, ...files.map((f) => ({ name: f.name, size: f.size, state: "waiting" as const }))]);
    const patch = (i: number, p: Partial<Item>) => setItems((cur) => cur.map((it, k) => (k === start + i ? { ...it, ...p } : it)));
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.size > maxMb * 1048576) {
        patch(i, { state: "error", error: `Larger than ${maxMb} MB.` });
        continue;
      }
      patch(i, { state: "uploading" });
      try {
        const fd = new FormData();
        fd.set("file", f);
        const r = await fetch(`/api/projects/${projectId}/files`, { method: "POST", body: fd });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) patch(i, { state: "error", error: body.error ?? "Upload failed." });
        else patch(i, { state: "done" });
      } catch {
        patch(i, { state: "error", error: "Network error. Check your connection and try again." });
      }
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <div
        className={`dropzone${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload([...e.dataTransfer.files]);
        }}
      >
        <p style={{ fontWeight: 700, fontSize: "1.05rem", marginBottom: "0.3rem" }}>Drop your course files here</p>
        <p className="muted small">Lectures, slides, TDs, TPs, interros, past exams, corrections, syllabus. PDF, DOCX, PPTX, images or text, up to {maxMb} MB each.</p>
        <input ref={input} id="file-input" type="file" multiple className="sr-only" accept=".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <label htmlFor="file-input" className="btn btn-primary" style={{ display: "inline-flex" }} aria-disabled={busy}>
          {busy ? "Uploading…" : "Choose files"}
        </label>
        <p className="hint">Originals are stored privately and never modified. Add everything you have: nothing is used until you approve the inventory.</p>
      </div>
      {items.length > 0 && (
        <ul className="log" style={{ marginTop: "0.75rem" }} aria-live="polite" aria-label="Upload status">
          {items.map((it, i) => (
            <li key={i} className={it.state === "error" ? "error" : ""}>
              {it.state === "done" ? "✓" : it.state === "error" ? "✕" : it.state === "uploading" ? "↑" : "·"} {it.name} — {it.state === "error" ? it.error : it.state === "done" ? "received, being read" : it.state}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
