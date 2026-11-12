"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FilmPlayer, useFilmAutoplay } from "./FilmPlayer";
import { Preloader } from "./Preloader";
import { SplitText } from "./SplitText";
import { CHAPTERS, WINDOWS } from "./shots";
import { useScrollFilm } from "./useScrollFilm";

gsap.registerPlugin(ScrollTrigger);

const load = () => import("./scene");

/**
 * The scroll film. Progressive enhancement: a tiny script in the page sets `js-film` on <html> only when WebGL
 * works and motion is allowed; otherwise the static story is shown and this renders nothing visible.
 */
export function FilmExperience({ signedIn }: { signedIn: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const lenisRef = useRef<Lenis | null>(null);
  const getLenis = useCallback(() => lenisRef.current, []);
  const playerBarRef = useRef<HTMLElement | null>(null);

  useEffect(() => { setEnabled(document.documentElement.classList.contains("js-film")); }, []);

  // smooth scroll, in step with GSAP's ticker
  useEffect(() => {
    if (!enabled) return undefined;
    let lenis: Lenis | undefined;
    let tick: ((t: number) => void) | undefined;
    let alive = true;
    (async () => {
      const L = (await import("lenis")).default;
      if (!alive) return;
      lenis = new L({ lerp: 0.1, smoothWheel: true });
      lenisRef.current = lenis;
      lenis.on("scroll", ScrollTrigger.update);
      tick = (t: number) => lenis!.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    })();
    return () => { alive = false; if (tick) gsap.ticker.remove(tick); lenis?.destroy(); lenisRef.current = null; };
  }, [enabled]);

  const film = useScrollFilm({ windows: WINDOWS, load, getLenis, enabled });
  const { canvasRef, trackRef, barRef, progress, failed, active, pNow, jumpTo, scrollToP } = film;

  const holds = useMemo(() => ({ evidence: 4200, practice: 3600, start: 0 }), []);
  const player = useFilmAutoplay({ windows: WINDOWS, pNow, jumpTo, holds });

  useEffect(() => {
    if (failed) document.documentElement.classList.remove("js-film"); // show the static page instead
  }, [failed]);

  // the player's own progress line mirrors the film's
  useEffect(() => {
    if (!enabled) return undefined;
    const st = ScrollTrigger.create({ trigger: trackRef.current, start: "top top", end: "bottom bottom", onUpdate: (s) => { if (playerBarRef.current) playerBarRef.current.style.transform = `scaleX(${s.progress})`; } });
    return () => st.kill();
  }, [enabled, trackRef]);

  const goChapter = (id: string) => {
    const w = WINDOWS.find(([k]) => k === id);
    if (!w) return;
    player.pause();
    scrollToP((w[1] + w[2]) / 2);
  };
  const watch = () => {
    if (pNow() > 0.9) jumpTo(0);
    player.play();
  };
  const current = CHAPTERS.find((c) => c.id === active);

  if (!enabled) return null;
  return (
    <div className="film-root">
      {!ready && <Preloader progress={progress} onDone={() => setReady(true)} />}
      <canvas ref={canvasRef} className="film-canvas" aria-hidden="true" />
      <div className="film-shade" aria-hidden="true" />
      <section ref={trackRef} className="film-track" aria-label="How Study Grid works">
        <div className="film-stage">
          {CHAPTERS.map((ch) => {
            const on = ch.id === "hero" ? ready && (active === "hero") : active === ch.id;
            return (
              <article key={ch.id} className={`film-ch ch-${ch.id}${on ? " is-in" : ""}`} aria-labelledby={`fc-${ch.id}`}>
                <p className="film-kicker rise" style={{ "--d": "0ms" } as React.CSSProperties}><b>{ch.n}</b> {ch.rail}</p>
                <SplitText as={ch.id === "hero" ? "h1" : "h2"} lines={ch.title} active={on} delay={ch.id === "hero" ? 250 : 0} />
                <p className="film-text rise" style={{ "--d": "380ms" } as React.CSSProperties} id={`fc-${ch.id}`}>{ch.text}</p>
                {ch.fine && <p className="film-fine rise" style={{ "--d": "460ms" } as React.CSSProperties}>{ch.fine}</p>}
                {(ch.id === "hero" || ch.id === "start") && (
                  <div className="film-cta rise" style={{ "--d": "520ms" } as React.CSSProperties}>
                    <Link className="btn btn-accent btn-lg" href={signedIn ? "/app" : "/signup"}>{signedIn ? "Open your workspace" : ch.id === "hero" ? "Start with one module" : "Create a free account"}</Link>
                    {ch.id === "hero" ? <button type="button" className="btn btn-ghost-light btn-lg" onClick={watch}>▶ Watch the film</button> : <Link className="btn btn-ghost-light btn-lg" href="/sample">Try the settings</Link>}
                  </div>
                )}
                {ch.id === "hero" && <p className="film-scrollhint rise" style={{ "--d": "800ms" } as React.CSSProperties} aria-hidden="true">Scroll to begin <span /></p>}
              </article>
            );
          })}
          <nav className="film-rail" aria-label="Chapters">
            {CHAPTERS.map((ch) => (
              <button key={ch.id} type="button" className={active === ch.id ? "is-on" : ""} onClick={() => goChapter(ch.id)} aria-current={active === ch.id ? "step" : undefined}>
                <span>{ch.rail}</span><i />
              </button>
            ))}
          </nav>
          <FilmPlayer player={player} chapterLabel={current ? `${current.n} · ${current.rail}` : "Study Grid"} barRef={playerBarRef} />
          <div className="film-progress" aria-hidden="true"><i ref={barRef as React.RefObject<HTMLElement>} /></div>
        </div>
      </section>
    </div>
  );
}
