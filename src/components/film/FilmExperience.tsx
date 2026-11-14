"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FilmPlayer, useFilmAutoplay } from "./FilmPlayer";
import { Preloader } from "./Preloader";
import { SplitText } from "./SplitText";
import type { Pick } from "./engine";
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
      lenis = new L({ lerp: 0.075, smoothWheel: true, wheelMultiplier: 0.9 });
      lenisRef.current = lenis;
      lenis.on("scroll", ScrollTrigger.update);
      tick = (t: number) => lenis!.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    })();
    return () => { alive = false; if (tick) gsap.ticker.remove(tick); lenis?.destroy(); lenisRef.current = null; };
  }, [enabled]);

  const film = useScrollFilm({ windows: WINDOWS, load, getLenis, enabled });
  const { canvasRef, trackRef, barRef, filmRef, progress, failed, active, pNow, jumpTo, scrollToP } = film;

  const holds = useMemo(() => ({ board: 4200, app: 4200, city: 4200, book: 3600, practice: 3600, start: 0 }), []);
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

  // clicks in the 3D room: an info card for papers/notes/towers, a new line when Kubo is poked
  const [pick, setPick] = useState<Pick | null>(null);
  const [poked, setPoked] = useState<string | null>(null);
  const [clicked, setClicked] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    const f = filmRef.current;
    if (!f) return undefined;
    let t: ReturnType<typeof setTimeout> | undefined;
    f.bus.onPick = (p) => { setPick(p); if (p) setClicked(true); };
    f.bus.onKubo = (line) => { setPoked(line); setClicked(true); if (t) clearTimeout(t); t = setTimeout(() => setPoked(null), 3200); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPick(null); };
    window.addEventListener("keydown", esc);
    return () => { f.bus.onPick = null; f.bus.onKubo = null; window.removeEventListener("keydown", esc); if (t) clearTimeout(t); };
  }, [ready, filmRef]);
  useEffect(() => { setPick(null); }, [active]);

  // Kubo's speech bubble follows the 3D owl's head (the scene publishes its screen position each frame)
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let raf = 0;
    const loop = () => {
      const hud = filmRef.current?.hud;
      const el = bubbleRef.current;
      if (el && hud) {
        const vis = (hud.kv ?? 0) > 0 && el.dataset.on === "1";
        el.style.transform = `translate3d(${Math.round(hud.kx ?? 0)}px, ${Math.round(hud.ky ?? 0)}px, 0)`;
        el.classList.toggle("is-on", vis);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [enabled, filmRef]);

  if (!enabled) return null;
  return (
    <div className="film-root">
      {!ready && <Preloader progress={progress} onDone={() => setReady(true)} />}
      <canvas ref={canvasRef} className="film-canvas" aria-hidden="true" />
      <div className="film-shade" aria-hidden="true" />
      <section ref={trackRef} className="film-track" aria-label="How Vice works">
        <div className="film-stage">
          {CHAPTERS.map((ch) => {
            const on = ch.id === "hero" ? ready && (active === "hero") : active === ch.id;
            return (
              <article key={ch.id} className={`film-ch ch-${ch.id}${on ? " is-in" : ""}`} aria-labelledby={`fc-${ch.id}`}>
                <p className="film-kicker rise" style={{ "--d": "0ms" } as React.CSSProperties}><b>{ch.n}</b> {ch.rail}</p>
                <SplitText as={ch.id === "hero" ? "h1" : "h2"} lines={ch.title} active={on} delay={ch.id === "hero" ? 250 : 0} />
                {ch.note && <p className="film-note rise" style={{ "--d": "650ms" } as React.CSSProperties} aria-hidden="true"><svg viewBox="0 0 60 30" width="46" height="23"><path d="M4 22 C 18 4, 36 4, 52 14 M44 6 L53 14 L42 19" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>{ch.note}</p>}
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
          {pick && (
            <div className="film-pick" role="dialog" aria-label={pick.title} style={{ left: Math.min(pick.x + 16, (typeof window !== "undefined" ? window.innerWidth : 1200) - 340), top: Math.max(80, Math.min(pick.y - 40, (typeof window !== "undefined" ? window.innerHeight : 800) - 300)) }}>
              {pick.tag && <p className="film-pick-tag">{pick.tag}</p>}
              <h3>{pick.title}</h3>
              {pick.sub && <p className="film-pick-sub">{pick.sub}</p>}
              {pick.body && <ul>{pick.body.map((b, i) => <li key={i}>{b}</li>)}</ul>}
              <button type="button" className="film-pick-x" onClick={() => setPick(null)} aria-label="Close">×</button>
            </div>
          )}
          {ready && !clicked && <p className="film-hint" aria-hidden="true">psst… you can click things in the room ✦</p>}
          <div ref={bubbleRef} className="kubo-bubble" data-on={ready && (current || poked) ? "1" : "0"} aria-hidden="true">
            <span key={poked ?? current?.id ?? "none"}>{poked ?? current?.kubo}</span>
          </div>
          <FilmPlayer player={player} chapterLabel={current ? `${current.n} · ${current.rail}` : "Vice"} barRef={playerBarRef} />
          <div className="film-progress" aria-hidden="true"><i ref={barRef as React.RefObject<HTMLElement>} /></div>
        </div>
      </section>
    </div>
  );
}
