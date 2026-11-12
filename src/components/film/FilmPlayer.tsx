"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const ease = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** "Watch the film": plays every chapter by itself. Any scroll, swipe or navigation key hands control back. */
export function useFilmAutoplay({ windows, pNow, jumpTo, holds = {}, hold = 3200, speed = 17000 }: { windows: readonly (readonly [string, number, number])[]; pNow: () => number; jumpTo: (p: number) => void; holds?: Record<string, number>; hold?: number; speed?: number }) {
  const [status, setStatus] = useState<"off" | "on" | "paused">("off");
  const run = useRef(0);

  const play = useCallback(() => {
    const id = ++run.current;
    setStatus("on");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stops = windows.slice(1).map(([key, a, b]) => ({ p: (a + b) / 2, hold: holds[key] ?? hold }));
    stops.push({ p: 1, hold: 0 });
    const queue = stops.filter((s) => s.p > pNow() + 0.004);
    const step = () => {
      if (id !== run.current) return;
      const next = queue.shift();
      if (!next) { setStatus("off"); return; }
      const p0 = pNow();
      const dur = reduced ? 0 : Math.max(1400, Math.abs(next.p - p0) * speed);
      const t0 = performance.now();
      const travel = (now: number) => {
        if (id !== run.current) return;
        const k = dur ? Math.min(1, (now - t0) / dur) : 1;
        jumpTo(p0 + (next.p - p0) * ease(k));
        if (k < 1) requestAnimationFrame(travel);
        else if (!queue.length) setStatus("off");
        else setTimeout(step, reduced ? next.hold + 800 : next.hold);
      };
      requestAnimationFrame(travel);
    };
    step();
  }, [windows, pNow, jumpTo, holds, hold, speed]);
  const pause = useCallback(() => { run.current += 1; setStatus((s) => (s === "off" ? "off" : "paused")); }, []);
  const stop = useCallback(() => { run.current += 1; setStatus("off"); }, []);

  useEffect(() => {
    if (status !== "on") return undefined;
    const take = (e: Event) => {
      const ke = e as KeyboardEvent;
      if (e.type === "keydown" && !["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(ke.key)) return;
      if ((e.target as HTMLElement | null)?.closest?.(".film-player")) return;
      pause();
    };
    window.addEventListener("wheel", take, { passive: true });
    window.addEventListener("touchstart", take, { passive: true });
    window.addEventListener("keydown", take);
    return () => { window.removeEventListener("wheel", take); window.removeEventListener("touchstart", take); window.removeEventListener("keydown", take); };
  }, [status, pause]);
  useEffect(() => () => { run.current += 1; }, []);

  return { status, play, pause, stop };
}
export type Autoplay = ReturnType<typeof useFilmAutoplay>;

export function FilmPlayer({ player, chapterLabel, barRef }: { player: Autoplay; chapterLabel: string; barRef: React.RefObject<HTMLElement | null> }) {
  const on = player.status !== "off";
  return (
    <div className={`film-player${on ? " is-on" : ""}`} role="group" aria-label="Film player" aria-hidden={!on}>
      <button type="button" className="film-player-pp" onClick={player.status === "on" ? player.pause : player.play} aria-label={player.status === "on" ? "Pause" : "Resume"} tabIndex={on ? 0 : -1}>
        {player.status === "on"
          ? <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" fill="currentColor" /></svg>
          : <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z" fill="currentColor" /></svg>}
      </button>
      <div className="film-player-meta">
        <span>{player.status === "on" ? "Now playing" : "Paused"}</span>
        <b>{chapterLabel}</b>
        <i><em ref={barRef as React.RefObject<HTMLElement>} /></i>
      </div>
      <button type="button" className="film-player-x" onClick={player.stop} aria-label="Close player" tabIndex={on ? 0 : -1}>
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}
