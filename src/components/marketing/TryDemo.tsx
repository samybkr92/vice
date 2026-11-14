"use client";

import { useEffect, useRef, useState } from "react";
import { Cut } from "@/components/shared/Rich";

/**
 * "Try it" demo: a sample module goes through the same steps as the app (read → priorities → guide), in the browser,
 * on clearly labelled sample data. No upload, no network, no model.
 */
type Topic = [string, number];
interface Mod { id: string; name: string; files: [string, string][]; topics: Topic[]; chapter: { title: string; lines: string[] }; mock: string[] }
const MODULES: Mod[] = [
  {
    id: "algo", name: "Algorithmique",
    files: [["examen-2023.pdf", "Exam"], ["examen-2022.pdf", "Exam"], ["interro-2023.pdf", "Interro"], ["TD1-tri.pdf", "TD"], ["TD2-graphes.pdf", "TD"], ["TD2 final (3).pdf", "Duplicate"], ["cours-graphes.pdf", "Course"]],
    topics: [["Graphes", 48], ["Tris", 34], ["Arbres", 26], ["Complexité", 20], ["Hachage", 14]],
    chapter: { title: "Chapter 1 · Graphs, the must-master", lines: ["A graph G = (V, E): V vertices, E edges.", "Sum of degrees = 2|E| (each edge counted twice).", "BFS visits by levels with a queue; DFS goes deep with a stack.", "Dijkstra needs non-negative weights: here's why, step by step."] },
    mock: ["Ex. 1 (5 pts) Run BFS from A on the graph below.", "Ex. 2 (7 pts) Minimum spanning tree with Prim from 1.", "Ex. 3 (8 pts) Dijkstra from S, show every relaxation."],
  },
  {
    id: "ana", name: "Analyse 1",
    files: [["examen-2023.pdf", "Exam"], ["rattrapage-2022.pdf", "Exam"], ["interro-1.pdf", "Interro"], ["TD3-derivees.pdf", "TD"], ["TD5-integrales.jpg", "TD"], ["poly-cours.pdf", "Course"]],
    topics: [["Limites", 34], ["Dérivées", 30], ["Intégrales", 26], ["Suites", 18], ["Séries", 10]],
    chapter: { title: "Chapter 2 · Limits you will be asked", lines: ["Indeterminate forms: 0/0, ∞/∞, ∞ − ∞, 1^∞.", "Squeeze theorem: trap f between g and h.", "Equivalents: sin x ~ x, ln(1+x) ~ x near 0.", "Worked: lim (1 + 1/n)^n = e, every step shown."] },
    mock: ["Ex. 1 (6 pts) Compute three limits with equivalents.", "Ex. 2 (7 pts) Study f(x) = x·e^(−x): variations.", "Ex. 3 (7 pts) Integrate by parts ∫ x ln x dx."],
  },
  {
    id: "net", name: "Réseaux",
    files: [["examen-2023.pdf", "Exam"], ["examen-2021.pdf", "Exam"], ["TP2-wireshark.pdf", "TP"], ["TD1-adressage.pdf", "TD"], ["slides-tcp.pptx", "Course"]],
    topics: [["Adressage IP", 30], ["TCP / UDP", 24], ["Routage", 20], ["Couche liaison", 14], ["DNS / HTTP", 8]],
    chapter: { title: "Chapter 1 · IP addressing, no panic", lines: ["CIDR: /24 = 256 addresses, 254 usable hosts.", "Subnetting a /22 into four /24s, drawn out.", "Private ranges: 10/8, 172.16/12, 192.168/16.", "Exam pattern: 'how many hosts per subnet?' every year."] },
    mock: ["Ex. 1 (6 pts) Split 192.168.4.0/22 for 4 sites.", "Ex. 2 (6 pts) TCP handshake with sequence numbers.", "Ex. 3 (8 pts) Build a routing table for 3 routers."],
  },
];
const COLORS = ["#ff4fa3", "#f7ff4a", "#5cff8a", "#4fd8ff", "#ff9a3c"];
const tagFor = (share: number) => (share >= 0.25 ? "MUST-MASTER" : share >= 0.15 ? "HIGH PROBABILITY" : share >= 0.1 ? "WORTH A LOOK" : "LOW YIELD");

type Phase = "idle" | "reading" | "matrix" | "guide";

export function TryDemo() {
  const [mod, setMod] = useState(MODULES[0]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [count, setCount] = useState(0);
  const [fileOn, setFileOn] = useState(-1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const total = mod.topics.reduce((s, [, n]) => s + n, 0);

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  const run = () => {
    clear();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setFileOn(mod.files.length); setCount(total); setPhase("guide"); return; }
    setPhase("reading"); setCount(0); setFileOn(-1);
    const at = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms));
    mod.files.forEach((_, i) => at(180 + i * 230, () => setFileOn(i)));
    const steps = 24;
    for (let k = 1; k <= steps; k++) at(200 + (k * 1500) / steps, () => setCount(Math.round((total * k) / steps)));
    at(1900, () => setPhase("matrix"));
    at(3700, () => setPhase("guide"));
  };
  const pickModule = (m: Mod) => { clear(); setMod(m); setPhase("idle"); setCount(0); setFileOn(-1); };

  const showMatrix = phase === "matrix" || phase === "guide";
  return (
    <section className="sec demo" id="demo" aria-labelledby="demo-h">
      <div className="sec-in">
        <div className="sec-head reveal">
          <p className="eyebrow-light">no sign-up, no upload</p>
          <h2 id="demo-h">Try it on a <Cut text="sample" seed={11} /> <span className="hl">module, right here.</span></h2>
          <p>Pick a module and run the analysis. It is the same pipeline as the app, on sample papers, running in your browser.</p>
        </div>

        <div className="demo-desk reveal">
          <div className="demo-left">
            <div className="demo-mods" role="radiogroup" aria-label="Sample module">
              {MODULES.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={m.id === mod.id} className={`demo-mod${m.id === mod.id ? " on" : ""}`} onClick={() => pickModule(m)}>{m.name}</button>
              ))}
            </div>
            <ul className="demo-files" aria-label={`Sample files for ${mod.name}`}>
              {mod.files.map(([f, k], i) => (
                <li key={f} className={`demo-file k-${k.toLowerCase()}${fileOn >= i ? " read" : ""}`}>
                  <span className="demo-kind">{k}</span><span className="demo-fname">{f}</span>
                  {k === "Duplicate" && fileOn >= i && <span className="demo-stamp">DUPLICATE · set aside</span>}
                </li>
              ))}
            </ul>
            <div className="demo-actions">
              <button type="button" className="btn btn-accent btn-lg" onClick={run} disabled={phase === "reading" || phase === "matrix"}>{phase === "idle" ? "Run the analysis ▶" : phase === "guide" ? "Run it again ↻" : "Reading…"}</button>
              <p className="demo-count" aria-live="polite"><strong>{count}</strong> / {total} questions read</p>
            </div>
          </div>

          <div className="demo-right">
            <ol className="demo-steps" aria-label="Pipeline">
              {["Files", "Questions", "Priorities", "Guide"].map((s, i) => {
                const on = (phase === "reading" && i <= 1) || (phase === "matrix" && i <= 2) || phase === "guide";
                return <li key={s} className={on ? "on" : ""}>{s}</li>;
              })}
            </ol>
            <div className={`demo-matrix${showMatrix ? " on" : ""}`} aria-label="Priority matrix (sample)">
              <p className="demo-label">Priority matrix · {mod.name} · sample data</p>
              {mod.topics.map(([name, n], i) => {
                const share = n / total;
                return (
                  <div className="demo-row" key={name} style={{ "--w": showMatrix ? `${(n / mod.topics[0][1]) * 100}%` : "0%", "--c": COLORS[i], "--d": `${i * 120}ms` } as React.CSSProperties}>
                    <span className="demo-topic">{name}</span>
                    <span className="demo-bar"><i /></span>
                    <span className="demo-pct">{Math.round(share * 100)}%</span>
                    <span className="demo-n">{n}/{total}</span>
                    <span className="demo-tag" style={{ background: COLORS[i] }}>{tagFor(share)}</span>
                  </div>
                );
              })}
              {!showMatrix && <p className="demo-empty">Press “Run the analysis” to count every question.</p>}
            </div>
            {phase === "guide" && (
              <div className="demo-guide">
                <article className="demo-page">
                  <p className="demo-label">Guide preview · sample</p>
                  <h3>{mod.chapter.title}</h3>
                  <ul>{mod.chapter.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                  <p className="demo-src">Source: {mod.files[0][0]}, p. 1 · From your files</p>
                </article>
                <article className="demo-mock">
                  <p className="demo-label">Mock exam 1 · generated</p>
                  <ol>{mod.mock.map((l) => <li key={l}>{l}</li>)}</ol>
                  <p className="demo-timer">01:30:00</p>
                </article>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
