"use client";

import { gsap } from "gsap";
import { useEffect, useRef, useState } from "react";

/** A counter that follows the real loading (never faster than a short beat), then lifts away. */
export function Preloader({ progress, onDone }: { progress: number; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLElement>(null);
  const shown = useRef({ v: 0 });
  const start = useRef(0);
  const [gone, setGone] = useState(false);

  useEffect(() => { start.current = performance.now(); }, []);

  useEffect(() => {
    if (gone || !root.current) return undefined;
    const paint = () => {
      const v = Math.round(shown.current.v);
      if (num.current) num.current.textContent = String(v).padStart(3, "0");
      if (bar.current) bar.current.style.transform = `scaleX(${v / 100})`;
    };
    const elapsed = performance.now() - start.current;
    const target = Math.min(progress, Math.min(1, elapsed / 1300 + 0.25)) * 100;
    const tw = gsap.to(shown.current, { v: Math.max(target, shown.current.v), duration: 0.6, ease: "power2.out", onUpdate: paint });
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (progress >= 1) {
      timer = setTimeout(() => {
        gsap.to(shown.current, {
          v: 100, duration: 0.4, ease: "power2.out", onUpdate: paint,
          onComplete: () => {
            if (!root.current) return;
            gsap.timeline({ onComplete: () => setGone(true) })
              .to(root.current.querySelector(".pl-inner"), { yPercent: -30, opacity: 0, duration: 0.7, ease: "power3.in" })
              .to(root.current, { clipPath: "inset(0 0 100% 0)", duration: 1.0, ease: "expo.inOut" }, "-=0.25")
              .add(() => onDone(), "-=0.55");
          },
        });
      }, Math.max(0, 1400 - elapsed));
    }
    return () => { tw.kill(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, gone]);

  if (gone) return null;
  return (
    <div className="pl" ref={root} role="status" aria-label="Loading the film">
      <div className="pl-inner">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pl-logo" src="/brand/vice-logo.svg" alt="Vice" width={233} height={105} />
        <p className="pl-name">sharpening pencils…</p>
        <div className="pl-row"><span className="pl-num" ref={num}>000</span><span className="pl-bar"><i ref={bar as React.RefObject<HTMLElement>} /></span></div>
      </div>
    </div>
  );
}
