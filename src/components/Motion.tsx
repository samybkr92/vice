"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Scroll-linked presentation for the marketing page. It only toggles classes as elements enter
 * the viewport; scrolling itself is never intercepted. With reduced motion (or no JS) everything
 * is simply visible.
 */
export function ScrollMotion() {
  useEffect(() => {
    const reveal = [...document.querySelectorAll<HTMLElement>(".reveal")];
    const steps = [...document.querySelectorAll<HTMLElement>(".story-step")];
    const rail = [...document.querySelectorAll<HTMLElement>(".rail-list li")];
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off" || !("IntersectionObserver" in window)) {
      [...reveal, ...steps].forEach((el) => el.classList.add("on"));
      return;
    }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("on"), io.unobserve(e.target))), { rootMargin: "0px 0px -12% 0px" });
    reveal.forEach((el) => io.observe(el));
    const so = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          const i = steps.indexOf(e.target as HTMLElement);
          e.target.classList.toggle("on", e.isIntersecting);
          if (e.isIntersecting) rail.forEach((li, k) => li.classList.toggle("on", k === i));
        }),
      { rootMargin: "-40% 0px -40% 0px" },
    );
    steps.forEach((el) => so.observe(el));
    return () => {
      io.disconnect();
      so.disconnect();
    };
  }, []);
  return null;
}

/**
 * Optional hero film. No video ships with the app; when `src` is absent, or on data-saver,
 * reduced motion, or a playback error, the static children are shown instead.
 * Video is muted, inline, has controls, and pauses when scrolled out of view.
 */
export function CinematicMedia({ src, poster, width, height, label, children }: { src?: string; poster?: string; width: number; height: number; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [useVideo, setUseVideo] = useState(false);
  useEffect(() => {
    if (!src) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || /2g/.test(conn?.effectiveType ?? "")) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setUseVideo(true);
  }, [src]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !useVideo) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.35 });
    io.observe(v);
    return () => io.disconnect();
  }, [useVideo]);
  if (!useVideo) return <>{children}</>;
  return (
    <div className="media" style={{ aspectRatio: `${width} / ${height}` }}>
      <video ref={ref} src={src} poster={poster} width={width} height={height} muted playsInline loop controls preload="none" aria-label={label} onError={() => setUseVideo(false)} />
    </div>
  );
}
