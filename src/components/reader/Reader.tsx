"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Prefs } from "@/lib/prefs";

interface Progress {
  lastSection?: string;
  doneSections: string[];
  doneProblems: string[];
  bookmarks: { key: string; anchor?: string; label: string; at: string }[];
  notes: Record<string, string>;
}
interface TocItem {
  key: string;
  title: string;
  part: string;
  status: string;
}
interface Props {
  guideId: string;
  projectId: string;
  title: string;
  meta: string;
  toc: TocItem[];
  current: { key: string; title: string; html: string; minutes: number; headings: { id: string; text: string; level: number }[] };
  prev: { key: string; title: string } | null;
  next: { key: string; title: string } | null;
  progress: { data: Progress; revision: number };
  verification: { items: { id: string; label: string; status: string; detail: string }[]; summary: string } | null;
  disclosure: string | null;
  query: string;
  theme: Prefs["visual"]["theme"];
  fontScale: number;
  focusDefault: boolean;
  showReadTime: boolean;
  rtl: boolean;
  lang: string;
  prefsRevision: number;
  userPrefs: Prefs;
}

type Panel = null | "search" | "notes" | "bookmarks" | "display" | "checks";

export function Reader(p: Props) {
  const router = useRouter();
  const base = `/app/guides/${p.guideId}`;
  const [progress, setProgress] = useState<Progress>({ ...p.progress.data, lastSection: p.current.key });
  const rev = useRef(p.progress.revision);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [focus, setFocus] = useState(p.focusDefault);
  const [tocOpen, setTocOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [results, setResults] = useState<{ key: string; title: string; snippet: string }[] | null>(null);
  const [q, setQ] = useState(p.query);
  const content = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Progress | null>(null);
  const prefsRev = useRef(p.prefsRevision);

  // ---- progress autosave (optimistic concurrency; merges with another device on conflict) ----
  const flush = useCallback(async () => {
    const data = pending.current;
    if (!data) return;
    pending.current = null;
    setSaveState("saving");
    try {
      let r = await fetch(`/api/guides/${p.guideId}/progress`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data, baseRevision: rev.current }) });
      let body = await r.json();
      if (r.status === 409) {
        const s = body.data as Progress;
        const merged: Progress = {
          lastSection: data.lastSection,
          doneSections: [...new Set([...s.doneSections, ...data.doneSections])],
          doneProblems: [...new Set([...s.doneProblems, ...data.doneProblems])],
          bookmarks: [...data.bookmarks, ...s.bookmarks.filter((b) => !data.bookmarks.some((x) => x.key === b.key && x.anchor === b.anchor))],
          notes: { ...s.notes, ...data.notes },
        };
        r = await fetch(`/api/guides/${p.guideId}/progress`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: merged, baseRevision: body.revision }) });
        body = await r.json();
        if (r.ok) setProgress(merged);
      }
      if (!r.ok) throw new Error();
      rev.current = body.revision;
      setSaveState("saved");
    } catch {
      pending.current = pending.current ?? data;
      setSaveState("error");
    }
  }, [p.guideId]);

  const commit = useCallback(
    (next: Progress, delay = 500) => {
      setProgress(next);
      pending.current = next;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delay);
    },
    [flush],
  );

  // Remember where the reader is.
  useEffect(() => {
    if (p.progress.data.lastSection !== p.current.key) commit({ ...p.progress.data, lastSection: p.current.key }, 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.current.key]);
  useEffect(() => {
    const onHide = () => {
      if (pending.current) {
        if (timer.current) clearTimeout(timer.current);
        void flush();
      }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [flush]);

  // ---- enhance the rendered section: done toggles on problems, search highlight ----
  const doneSet = useMemo(() => new Set(progress.doneProblems), [progress.doneProblems]);
  useEffect(() => {
    const root = content.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>("article.problem").forEach((el) => {
      const id = `${p.current.key}/${el.dataset.problem}`;
      let btn = el.querySelector<HTMLButtonElement>("button.done-toggle");
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-sm done-toggle";
        btn.style.marginTop = "0.7rem";
        btn.dataset.id = id;
        el.appendChild(btn);
      }
      const done = doneSet.has(id);
      btn.textContent = done ? "✓ Done — undo" : "Mark as done";
      btn.setAttribute("aria-pressed", String(done));
      el.style.borderInlineStartWidth = done ? "4px" : "";
      el.style.borderInlineStartColor = done ? "var(--g-ok)" : "";
    });
  }, [doneSet, p.current.key, p.current.html]);

  useEffect(() => {
    const root = content.current;
    const term = p.query.trim().toLowerCase();
    if (!root || term.length < 2) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits: Text[] = [];
    while (walker.nextNode()) {
      const n = walker.currentNode as Text;
      if (n.parentElement?.closest("math, svg, button, summary")) continue;
      if (n.data.toLowerCase().includes(term)) hits.push(n);
    }
    let first: HTMLElement | null = null;
    for (const n of hits.slice(0, 200)) {
      const i = n.data.toLowerCase().indexOf(term);
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + term.length);
      const mark = document.createElement("mark");
      try {
        range.surroundContents(mark);
        first ??= mark;
      } catch {
        /* match spans nodes: skip */
      }
    }
    if (first) {
      first.closest("details")?.setAttribute("open", "");
      first.scrollIntoView({ block: "center" });
    }
  }, [p.query, p.current.html]);

  const onContentClick = (e: React.MouseEvent) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button.done-toggle");
    if (!btn?.dataset.id) return;
    const id = btn.dataset.id;
    commit({ ...progress, doneProblems: doneSet.has(id) ? progress.doneProblems.filter((x) => x !== id) : [...progress.doneProblems, id] });
  };

  const sectionDone = progress.doneSections.includes(p.current.key);
  const toggleSection = () => commit({ ...progress, doneSections: sectionDone ? progress.doneSections.filter((k) => k !== p.current.key) : [...progress.doneSections, p.current.key] });
  const bookmarked = progress.bookmarks.some((b) => b.key === p.current.key && !b.anchor);
  const toggleBookmark = useCallback(
    () => commit({ ...progress, bookmarks: bookmarked ? progress.bookmarks.filter((b) => !(b.key === p.current.key && !b.anchor)) : [{ key: p.current.key, label: p.current.title, at: new Date().toISOString() }, ...progress.bookmarks] }),
    [bookmarked, commit, progress, p.current.key, p.current.title],
  );

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        setPanel(null);
        setTocOpen(false);
        return;
      }
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowRight" && p.next) router.push(`${base}?s=${encodeURIComponent(p.next.key)}`);
      else if (e.key === "ArrowLeft" && p.prev) router.push(`${base}?s=${encodeURIComponent(p.prev.key)}`);
      else if (e.key === "/") {
        e.preventDefault();
        setPanel("search");
      } else if (e.key.toLowerCase() === "f") setFocus((f) => !f);
      else if (e.key.toLowerCase() === "b") toggleBookmark();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [base, p.next, p.prev, router, toggleBookmark]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return setResults([]);
    const r = await fetch(`/api/guides/${p.guideId}/search?q=${encodeURIComponent(q)}`);
    setResults(r.ok ? (await r.json()).results : []);
  }

  // Display changes are saved to the account (they are preferences, not part of the guide).
  async function saveDisplay(patch: Partial<Prefs["visual"]>) {
    const prefs = { ...p.userPrefs, visual: { ...p.userPrefs.visual, ...patch } };
    const r = await fetch("/api/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefs, baseRevision: prefsRev.current }) });
    const body = await r.json().catch(() => null);
    if (body?.revision != null) prefsRev.current = body.revision;
    router.refresh();
  }

  const doneCount = p.toc.filter((t) => progress.doneSections.includes(t.key)).length;
  const parts: { part: string; items: TocItem[] }[] = [];
  for (const t of p.toc) (parts[parts.length - 1]?.part === t.part ? parts[parts.length - 1] : parts[parts.push({ part: t.part, items: [] }) - 1]).items.push(t);
  const fails = p.verification?.items.filter((i) => i.status === "fail").length ?? 0;

  return (
    <div className={`reader${focus ? " focus" : ""}${tocOpen ? " toc-open" : ""}`}>
      <aside className="reader-side" aria-label="Contents">
        <p className="label muted" style={{ margin: 0 }}>{p.meta}</p>
        <h2 style={{ margin: "0.3rem 0 0.6rem" }}>{p.title}</h2>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={p.toc.length} aria-valuenow={doneCount} aria-label="Sections completed"><span style={{ width: `${(doneCount / p.toc.length) * 100}%` }} /></div>
        <p className="small muted" style={{ margin: "0.3rem 0 0" }}>{doneCount} of {p.toc.length} sections done · {progress.doneProblems.length} exercise{progress.doneProblems.length === 1 ? "" : "s"} done</p>
        <nav aria-label="Table of contents">
          {parts.map((g, gi) => (
            <div key={gi}>
              <p className="part">{g.part}</p>
              <ul className="toc">
                {g.items.map((t) => (
                  <li key={t.key}>
                    <Link href={`${base}?s=${encodeURIComponent(t.key)}`} aria-current={t.key === p.current.key ? "page" : undefined} onClick={() => setTocOpen(false)}>
                      <span className={`tick ${progress.doneSections.includes(t.key) ? "done" : t.status !== "ready" ? "gap" : ""}`} aria-hidden="true" />
                      <span>{t.title}{t.status !== "ready" && <span className="sr-only"> (incomplete)</span>}{progress.doneSections.includes(t.key) && <span className="sr-only"> (done)</span>}</span>
                    </Link>
                    {t.key === p.current.key && p.current.headings.length > 0 && (
                      <ul className="toc" style={{ paddingLeft: "1.3rem" }}>
                        {p.current.headings.map((h) => <li key={h.id}><a href={`#${h.id}`} onClick={() => setTocOpen(false)} style={{ fontSize: "0.8rem" }}>{h.text.replace(/[*`$]/g, "")}</a></li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p style={{ marginTop: "1.2rem" }}><Link className="btn btn-sm" href={`/app/projects/${p.projectId}/guides`}>All versions</Link></p>
      </aside>

      <main id="main" className="reader-main guide" data-theme={p.theme === "system" ? undefined : p.theme} lang={p.lang} dir={p.rtl ? "rtl" : "ltr"}>
        <div className="reader-col">
          <div className="reader-bar no-print" dir="ltr">
            <button type="button" className="btn btn-sm toc-toggle" onClick={() => setTocOpen((o) => !o)} aria-expanded={tocOpen}>Contents</button>
            <button type="button" className="btn btn-sm" onClick={() => setPanel(panel === "search" ? null : "search")} aria-expanded={panel === "search"}>Search</button>
            <button type="button" className="btn btn-sm" onClick={toggleBookmark} aria-pressed={bookmarked}>{bookmarked ? "★ Bookmarked" : "☆ Bookmark"}</button>
            <button type="button" className="btn btn-sm" onClick={() => setPanel(panel === "notes" ? null : "notes")} aria-expanded={panel === "notes"}>Notes{progress.notes[p.current.key] ? " •" : ""}</button>
            <button type="button" className="btn btn-sm" onClick={() => setPanel(panel === "bookmarks" ? null : "bookmarks")} aria-expanded={panel === "bookmarks"}>Saved ({progress.bookmarks.length})</button>
            <button type="button" className="btn btn-sm" onClick={() => setPanel(panel === "display" ? null : "display")} aria-expanded={panel === "display"}>Display</button>
            <button type="button" className="btn btn-sm" onClick={() => setFocus((f) => !f)} aria-pressed={focus}>Focus</button>
            <Link className="btn btn-sm" href={`${base}/practice`}>Practice</Link>
            {p.verification && <button type="button" className="btn btn-sm" onClick={() => setPanel(panel === "checks" ? null : "checks")} aria-expanded={panel === "checks"}>Checks{fails ? ` (${fails} failed)` : ""}</button>}
            <span className="small" role="status" aria-live="polite" style={{ color: saveState === "error" ? "var(--g-bad)" : "var(--g-muted)", marginInlineStart: "auto" }}>
              {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Progress saved" : saveState === "error" ? "Progress not saved — will retry on your next action" : ""}
            </span>
          </div>

          {p.disclosure && <aside className="callout callout-warning"><p>{p.disclosure} <Link href={`/app/projects/${p.projectId}/generate`}>Regenerate with a fuller size</Link> to expand to the complete version; this one is kept.</p></aside>}
          <p className="eyebrow">{p.toc.find((t) => t.key === p.current.key)?.part}{p.showReadTime ? ` · about ${p.current.minutes} min` : ""}</p>
          <h1 dir="auto">{p.current.title}</h1>
          <div ref={content} onClick={onContentClick} dangerouslySetInnerHTML={{ __html: p.current.html }} />

          <div className="reader-nav no-print" dir="ltr">
            {p.prev ? <Link className="btn" href={`${base}?s=${encodeURIComponent(p.prev.key)}`} rel="prev">← {p.prev.title.slice(0, 38)}</Link> : <span />}
            <button type="button" className={`btn ${sectionDone ? "" : "btn-primary"}`} onClick={toggleSection} aria-pressed={sectionDone}>{sectionDone ? "✓ Section done" : "Mark section done"}</button>
            {p.next ? <Link className="btn" href={`${base}?s=${encodeURIComponent(p.next.key)}`} rel="next">{p.next.title.slice(0, 38)} →</Link> : <span />}
          </div>
        </div>
      </main>

      {panel && (
        <aside className="panel no-print" role="dialog" aria-label={panel} aria-modal="false">
          <div className="row spread" style={{ marginBottom: "0.8rem" }}>
            <h2 style={{ margin: 0, textTransform: "capitalize" }}>{panel === "checks" ? "Verification report" : panel === "bookmarks" ? "Bookmarks" : panel}</h2>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPanel(null)}>Close</button>
          </div>
          {panel === "search" && (
            <>
              <form onSubmit={search} role="search">
                <label htmlFor="rq">Search this guide</label>
                <div className="row" style={{ flexWrap: "nowrap" }}><input id="rq" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus minLength={2} /><button className="btn btn-primary">Go</button></div>
              </form>
              <div aria-live="polite" style={{ marginTop: "0.8rem" }}>
                {results && !results.length && <p className="muted">No section contains “{q}”.</p>}
                {results?.map((r) => (
                  <Link key={r.key} href={`${base}?s=${encodeURIComponent(r.key)}&q=${encodeURIComponent(q)}`} className="card card-link" style={{ marginBottom: "0.5rem", padding: "0.6rem 0.8rem" }} onClick={() => setPanel(null)}>
                    <strong>{r.title}</strong><span className="small muted" style={{ display: "block" }} dir="auto">…{r.snippet}…</span>
                  </Link>
                ))}
              </div>
            </>
          )}
          {panel === "notes" && (
            <>
              <label htmlFor="rn">Your notes for “{p.current.title}”</label>
              <textarea id="rn" rows={14} dir="auto" value={progress.notes[p.current.key] ?? ""} maxLength={8000} onChange={(e) => commit({ ...progress, notes: { ...progress.notes, [p.current.key]: e.target.value } }, 900)} />
              <p className="hint">Saved automatically to your account. Private to you.</p>
            </>
          )}
          {panel === "bookmarks" && (progress.bookmarks.length ? (
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {progress.bookmarks.map((b, i) => (
                <li key={i} className="row spread" style={{ borderBottom: "1px solid var(--line)", padding: "0.5rem 0", flexWrap: "nowrap" }}>
                  <Link href={`${base}?s=${encodeURIComponent(b.key)}`} onClick={() => setPanel(null)}>{b.label}</Link>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => commit({ ...progress, bookmarks: progress.bookmarks.filter((_, k) => k !== i) })} aria-label={`Remove bookmark ${b.label}`}>Remove</button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No bookmarks yet. Press B or use the Bookmark button on any section.</p>)}
          {panel === "display" && (
            <div className="stack">
              <div><p style={{ fontWeight: 600, margin: "0 0 0.4rem" }}>Theme</p><div className="row">{(["system", "light", "dark"] as const).map((t) => <button key={t} type="button" className={`btn btn-sm ${p.theme === t ? "btn-primary" : ""}`} aria-pressed={p.theme === t} onClick={() => void saveDisplay({ theme: t })} style={{ textTransform: "capitalize" }}>{t}</button>)}</div></div>
              <div><p style={{ fontWeight: 600, margin: "0 0 0.4rem" }}>Text size: {Math.round(p.fontScale * 100)}%</p><div className="row"><button type="button" className="btn btn-sm" disabled={p.fontScale <= 0.85} onClick={() => void saveDisplay({ fontScale: Math.max(0.85, Math.round((p.fontScale - 0.1) * 100) / 100) })} aria-label="Smaller text">A−</button><button type="button" className="btn btn-sm" disabled={p.fontScale >= 1.5} onClick={() => void saveDisplay({ fontScale: Math.min(1.5, Math.round((p.fontScale + 0.1) * 100) / 100) })} aria-label="Larger text">A+</button></div></div>
              <p className="small muted">Fonts, colours, spacing, width, citations and motion are in <Link href="/app/settings/guide">Settings</Link>. Display settings apply to every guide and do not change its content.</p>
              <p className="small muted">Keyboard: ← → sections · / search · F focus · B bookmark · Esc close.</p>
              <a className="btn btn-sm" href={`/api/guides/${p.guideId}/export?view=1`} target="_blank" rel="noopener">Open print / export view</a>
            </div>
          )}
          {panel === "checks" && p.verification && (
            <>
              <p className="small muted">{p.verification.summary}. “Not verifiable” means Study Grid could not check it automatically, not that it is wrong.</p>
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {p.verification.items.map((it) => (
                  <li key={it.id} style={{ borderBottom: "1px solid var(--line)", padding: "0.55rem 0" }}>
                    <span className={`pill ${it.status === "pass" ? "pill-ok" : it.status === "fail" ? "pill-bad" : "pill-muted"}`}>{it.status === "pass" ? "Pass" : it.status === "fail" ? "Fail" : "Not verifiable"}</span> <strong>{it.label}</strong>
                    <span className="small muted" style={{ display: "block" }}>{it.detail}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
