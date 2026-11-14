"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Film } from "./engine";

gsap.registerPlugin(ScrollTrigger);

type Windows = readonly (readonly [string, number, number])[];

/** Scroll drives the film: ScrollTrigger -> progress. React state changes only when the chapter changes. */
/** Send a client-side film failure to the server log (message + browser only; no personal data). */
function report(stage: string, err: unknown) {
  try {
    const e = err as { message?: string; stack?: string };
    const body = JSON.stringify({ stage, message: String(e?.message ?? err).slice(0, 400), stack: String(e?.stack ?? "").slice(0, 1200), ua: navigator.userAgent.slice(0, 300), gpu: gpuName() });
    navigator.sendBeacon?.("/api/client-log", new Blob([body], { type: "application/json" })) || fetch("/api/client-log", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  } catch { /* never let reporting break anything */ }
}
function gpuName() {
  try { const gl = document.createElement("canvas").getContext("webgl2"); const ext = gl?.getExtension("WEBGL_debug_renderer_info"); return ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).slice(0, 120) : "n/a"; } catch { return "n/a"; }
}

type SceneOpts = { light: boolean; reduced: boolean; rtl?: boolean; safe?: boolean; onProgress?: (k: number) => void };
export function useScrollFilm({ windows, load, getLenis, enabled }: { windows: Windows; load: () => Promise<{ createScene: (c: HTMLCanvasElement, o: SceneOpts) => Promise<Film> }>; getLenis: () => Lenis | null; enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const filmRef = useRef<Film | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState<string>(windows[0][0]);

  useEffect(() => {
    if (!enabled || !canvasRef.current) return;
    let alive = true;
    let film: Film | undefined;
    const light = window.matchMedia("(max-width: 760px)").matches; // phones: lighter geometry, never blurrier
    (async () => {
      try {
        setProgress(0.1);
        const { createScene } = await load();
        if (!alive) return;
        const opts: SceneOpts = { safe: location.search.includes("filmsafe"), light, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, rtl: document.dir === "rtl", onProgress: (k) => alive && setProgress(0.1 + k * 0.9) };
        // 1) full quality, 2) full quality on a fresh canvas (Safari can refuse a context on a canvas), 3) safe mode
        const freshCanvas = () => {
          const old = canvasRef.current!;
          const fresh = old.cloneNode(false) as HTMLCanvasElement;
          old.parentElement?.querySelectorAll("canvas.film-canvas").forEach((c) => ((c as HTMLCanvasElement).style.display = "none"));
          fresh.style.display = "";
          old.parentElement?.insertBefore(fresh, old.nextSibling);
          return fresh;
        };
        const attempts: [() => HTMLCanvasElement, boolean][] = [[() => canvasRef.current!, !!opts.safe], [freshCanvas, !!opts.safe], [freshCanvas, true]];
        let lastErr: unknown = null;
        for (const [pick, safe] of attempts) {
          if (!alive) return;
          try { film = await createScene(pick(), { ...opts, safe }); lastErr = null; break; } catch (err) { lastErr = err; console.warn("Film attempt failed", err); report(safe ? "safe" : "full", err); }
        }
        if (!film) throw lastErr ?? new Error("film failed");
        if (!alive) { film.dispose(); return; }
        filmRef.current = film;
        // opt-in hook for screenshot tooling: ?filmdebug lets a script set progress exactly
        if (location.search.includes("filmdebug")) (window as unknown as { __film?: Film }).__film = film;
        const onResize = () => film?.resize();
        const onVis = () => film?.setVisible(!document.hidden);
        window.addEventListener("resize", onResize);
        document.addEventListener("visibilitychange", onVis);
        film.cleanup = () => { window.removeEventListener("resize", onResize); document.removeEventListener("visibilitychange", onVis); };
        if (trackRef.current) film.state.pt = film.state.p = Math.min(1, Math.max(0, (window.scrollY - trackRef.current.offsetTop) / Math.max(1, trackRef.current.offsetHeight - window.innerHeight)));
        film.start();
      } catch (err) {
        console.warn("Film unavailable, showing the static page", err);
        if (alive) { setFailed(true); setProgress(1); }
      }
    })();
    return () => {
      alive = false;
      if (film) { film.cleanup?.(); film.dispose(); }
      filmRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !trackRef.current) return;
    let current = windows[0][0];
    const st = ScrollTrigger.create({
      trigger: trackRef.current, start: "top top", end: "bottom bottom",
      onUpdate: (self) => {
        const p = self.progress;
        if (filmRef.current) filmRef.current.state.pt = p;
        if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;
        const hit = windows.find(([, a, b]) => p >= a && p <= b);
        const id = hit ? hit[0] : "";
        if (id !== current) { current = id; setActive(id); }
      },
    });
    return () => st.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const yOf = useCallback((p: number) => { const el = trackRef.current!; return el.offsetTop + p * (el.offsetHeight - window.innerHeight); }, []);
  const pNow = useCallback(() => { const el = trackRef.current; if (!el) return 0; return Math.min(1, Math.max(0, (window.scrollY - el.offsetTop) / (el.offsetHeight - window.innerHeight))); }, []);
  const jumpTo = useCallback((p: number) => { const l = getLenis(); if (l) l.scrollTo(yOf(p), { immediate: true, force: true }); else window.scrollTo(0, yOf(p)); }, [getLenis, yOf]);
  const scrollToP = useCallback((p: number, duration = 2.2) => {
    const l = getLenis();
    if (l) l.scrollTo(yOf(p), { duration, easing: (t: number) => 1 - Math.pow(1 - t, 4) });
    else window.scrollTo({ top: yOf(p), behavior: "smooth" });
  }, [getLenis, yOf]);

  return { canvasRef, trackRef, barRef, filmRef, progress, failed, active, yOf, pNow, jumpTo, scrollToP };
}
