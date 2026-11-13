/**
 * Scrapbook / collage drawings for the film, all Canvas 2D (no image downloads): sticky notes, polaroids,
 * tape, cut-out "ransom" letters, notebook pages, paper flags, a phone lock screen and red-pen marks.
 * Every function draws into a canvas of any size; units are relative to the canvas width.
 */
import { rr } from "./canvasUi";

export const HL = { yellow: "#f7ff4a", pink: "#ff4fa3", green: "#5cff8a", blue: "#4fd8ff", orange: "#ff9a3c" } as const;
export const INK = "#1d1a24";
export const RED = "#e63a2e";

const F = {
  marker: '"Permanent Marker", "Comic Sans MS", cursive',
  hand: '"Caveat", "Comic Sans MS", cursive',
  poster: 'Anton, Impact, "Arial Narrow", sans-serif',
  type: '"Special Elite", "Courier New", monospace',
  cutA: '"Abril Fatface", Georgia, serif',
  cutB: 'Bungee, Impact, sans-serif',
  serif: '"Instrument Serif", Georgia, serif',
  sans: '"Instrument Sans", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};
/** Resolve next/font's hashed family names from the CSS variables on <html>, and wait for the faces. */
export async function initCollageFonts() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => { const x = cs.getPropertyValue(n).trim(); return x ? `${x}, ${fb}` : fb; };
  F.marker = v("--f-marker", F.marker); F.hand = v("--f-hand", F.hand); F.poster = v("--f-poster", F.poster);
  F.type = v("--f-type", F.type); F.cutA = v("--f-cut-a", F.cutA); F.cutB = v("--f-cut-b", F.cutB);
  F.serif = v("--f-accent", F.serif); F.sans = v("--f-body", F.sans); F.mono = v("--f-mono", F.mono);
  await Promise.all([F.marker, F.hand, F.poster, F.type, F.cutA, F.cutB].map((f) => document.fonts.load(`400 40px ${f}`).catch(() => [])));
}

/** Deterministic pseudo-random so textures look hand-made but never change between frames. */
export function rng(seed: number) {
  let t = seed >>> 0;
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

function grain(g: CanvasRenderingContext2D, W: number, H: number, a = 0.06, seed = 1) {
  const r = rng(seed);
  g.save();
  for (let i = 0; i < (W * H) / 900; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * r()})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  g.restore();
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(" ")) {
      const t = line ? line + " " + w : w;
      if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

/* ------------------------------------------------------------------ sticky note */
export interface StickyState { text: string; color: string; seed?: number; underline?: boolean }
export function drawSticky(g: CanvasRenderingContext2D, W: number, H: number, s: StickyState) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, s.color);
  grd.addColorStop(1, shade(s.color, -0.12));
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // glue strip + curl shadow at the bottom
  g.fillStyle = "rgba(0,0,0,0.05)"; g.fillRect(0, 0, W, 14 * u);
  const c = g.createLinearGradient(0, H * 0.82, 0, H);
  c.addColorStop(0, "rgba(0,0,0,0)"); c.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = c; g.fillRect(0, H * 0.82, W, H * 0.18);
  grain(g, W, H, 0.08, s.seed ?? 3);
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
  let size = 15 * u;
  g.font = `400 ${size}px ${F.marker}`;
  let lines = wrap(g, s.text, 84 * u);
  while (lines.length * size * 1.15 > 78 * u && size > 7 * u) { size *= 0.9; g.font = `400 ${size}px ${F.marker}`; lines = wrap(g, s.text, 84 * u); }
  const y0 = H / 2 - ((lines.length - 1) * size * 1.15) / 2 + 3 * u;
  lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * size * 1.15, 90 * u));
  if (s.underline) scribbleLine(g, 18 * u, y0 + (lines.length - 1) * size * 1.15 + size * 0.62, 82 * u, RED, 1.6 * u, s.seed ?? 3);
}

/* ------------------------------------------------------------------ polaroid with a chalk doodle */
export interface PolaroidState { caption: string; doodle: "graph" | "tree" | "sort" | "formula" | "owl"; seed?: number }
export function drawPolaroid(g: CanvasRenderingContext2D, W: number, H: number, s: PolaroidState) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, W, H);
  grain(g, W, H, 0.05, s.seed ?? 7);
  const px = 7 * u, py = 7 * u, pw = W - 14 * u, ph = pw * 0.92;
  const bg = g.createLinearGradient(0, py, 0, py + ph);
  bg.addColorStop(0, "#23202e"); bg.addColorStop(1, "#14121b");
  g.fillStyle = bg; g.fillRect(px, py, pw, ph);
  g.save();
  g.beginPath(); g.rect(px, py, pw, ph); g.clip();
  g.translate(px, py);
  doodle(g, pw, ph, s.doodle, s.seed ?? 7);
  g.restore();
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `400 ${10 * u}px ${F.marker}`;
  g.fillText(s.caption, W / 2, py + ph + (H - py - ph) / 2, 88 * u);
}

function doodle(g: CanvasRenderingContext2D, W: number, H: number, kind: PolaroidState["doodle"], seed: number) {
  const r = rng(seed);
  const chalk = (c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; };
  if (kind === "graph") {
    const pts = [[0.2, 0.3], [0.5, 0.18], [0.8, 0.32], [0.3, 0.7], [0.62, 0.62], [0.82, 0.78]].map(([x, y]) => [x * W + (r() - 0.5) * 8, y * H + (r() - 0.5) * 8]);
    chalk("rgba(240,240,255,0.75)", W * 0.012);
    [[0, 1], [1, 2], [0, 3], [1, 4], [3, 4], [4, 5], [2, 5]].forEach(([a, b]) => { g.beginPath(); g.moveTo(pts[a][0], pts[a][1]); g.lineTo(pts[b][0], pts[b][1]); g.stroke(); });
    pts.forEach(([x, y], i) => { g.beginPath(); g.arc(x, y, W * 0.05, 0, 7); g.fillStyle = i === 4 ? HL.pink : i === 0 ? HL.green : "#2c2838"; g.fill(); chalk("rgba(255,255,255,0.85)", W * 0.01); g.stroke(); });
    g.fillStyle = HL.yellow; g.font = `400 ${W * 0.09}px ${F.hand}`; g.fillText("A → F ?", W * 0.12, H * 0.92);
  } else if (kind === "tree") {
    chalk("rgba(240,240,255,0.8)", W * 0.012);
    const node = (x: number, y: number, d: number) => {
      if (d < 3) { [-1, 1].forEach((k) => { const nx = x + k * W * 0.2 / (d + 1), ny = y + H * 0.24; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); node(nx, ny, d + 1); }); }
      g.beginPath(); g.arc(x, y, W * 0.04, 0, 7); g.fillStyle = d === 0 ? HL.yellow : "#2c2838"; g.fill(); g.stroke();
    };
    node(W * 0.5, H * 0.16, 0);
  } else if (kind === "sort") {
    const vals = [5, 2, 8, 1, 9, 3, 6];
    vals.forEach((v, i) => { const bw = W / 9; g.fillStyle = [HL.pink, HL.yellow, HL.green, HL.blue][i % 4]; g.globalAlpha = 0.85; g.fillRect(bw * (i + 1) - bw * 0.35, H * 0.85 - v * H * 0.08, bw * 0.7, v * H * 0.08); });
    g.globalAlpha = 1;
    g.fillStyle = "#fff"; g.font = `400 ${W * 0.1}px ${F.hand}`; g.fillText("O(n log n)", W * 0.12, H * 0.2);
  } else if (kind === "formula") {
    g.fillStyle = "#f2efe6"; g.font = `400 ${W * 0.13}px ${F.hand}`;
    g.fillText("d(v) ≤ d(u) + w", W * 0.06, H * 0.38);
    g.fillStyle = HL.yellow; g.fillText("Σ deg = 2|E|", W * 0.08, H * 0.7);
  } else {
    g.fillStyle = "#6f55d9"; g.beginPath(); g.ellipse(W * 0.5, H * 0.58, W * 0.24, H * 0.3, 0, 0, 7); g.fill();
    g.fillStyle = "#fff"; [0.4, 0.6].forEach((x) => { g.beginPath(); g.arc(W * x, H * 0.48, W * 0.07, 0, 7); g.fill(); });
    g.fillStyle = INK; [0.41, 0.61].forEach((x) => { g.beginPath(); g.arc(W * x, H * 0.49, W * 0.035, 0, 7); g.fill(); });
    g.strokeStyle = HL.pink; g.lineWidth = W * 0.02; [0.4, 0.6].forEach((x) => { g.beginPath(); g.arc(W * x, H * 0.48, W * 0.085, 0, 7); g.stroke(); });
  }
}

/* ------------------------------------------------------------------ tape strip (translucent) */
export function drawTape(g: CanvasRenderingContext2D, W: number, H: number, s: { seed?: number; tint?: string }) {
  g.clearRect(0, 0, W, H);
  const r = rng(s.seed ?? 11);
  g.beginPath();
  g.moveTo(0, 0);
  for (let x = 0; x <= W; x += W / 18) g.lineTo(x, r() * H * 0.06);
  for (let y = 0; y <= H; y += H / 6) g.lineTo(W - r() * W * 0.04, y);
  for (let x = W; x >= 0; x -= W / 18) g.lineTo(x, H - r() * H * 0.06);
  for (let y = H; y >= 0; y -= H / 6) g.lineTo(r() * W * 0.04, y);
  g.closePath();
  g.fillStyle = s.tint ?? "rgba(236,226,196,0.72)";
  g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.12 * r()})`; g.fillRect(r() * W, 0, 1 + r() * 3, H); }
  g.restore();
}

/* ------------------------------------------------------------------ cut-out "ransom note" letter */
export interface LetterState { ch: string; seed: number }
const LETTER_STYLES = [
  { bg: "#f3ede0", fg: INK, f: () => F.cutA },
  { bg: HL.yellow, fg: INK, f: () => F.poster },
  { bg: "#1d1a24", fg: "#f3ede0", f: () => F.cutB },
  { bg: HL.pink, fg: "#fff", f: () => F.cutA },
  { bg: "#c9a57b", fg: INK, f: () => F.type },
  { bg: HL.blue, fg: INK, f: () => F.cutB },
  { bg: "#fff", fg: RED, f: () => F.poster },
  { bg: HL.green, fg: INK, f: () => F.serif },
];
export function drawLetter(g: CanvasRenderingContext2D, W: number, H: number, s: LetterState) {
  const r = rng(s.seed * 97 + 13);
  const st = LETTER_STYLES[s.seed % LETTER_STYLES.length];
  g.clearRect(0, 0, W, H);
  const j = (k: number) => (r() - 0.5) * k;
  g.beginPath();
  g.moveTo(W * 0.06 + j(W * 0.08), H * 0.06 + j(H * 0.08));
  g.lineTo(W * 0.94 + j(W * 0.08), H * 0.05 + j(H * 0.08));
  g.lineTo(W * 0.95 + j(W * 0.08), H * 0.95 + j(H * 0.08));
  g.lineTo(W * 0.05 + j(W * 0.08), H * 0.94 + j(H * 0.08));
  g.closePath();
  g.fillStyle = st.bg; g.fill();
  g.save(); g.clip(); grain(g, W, H, 0.08, s.seed); g.restore();
  g.fillStyle = st.fg; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `400 ${H * (st.f() === F.poster ? 0.78 : 0.66)}px ${st.f()}`;
  g.fillText(s.ch, W / 2, H * 0.54, W * 0.86);
}

/* ------------------------------------------------------------------ notebook page (lined, handwritten, highlighted) */
export interface PageState { title: string; lines: string[]; hl: number; seed?: number; doodle?: PolaroidState["doodle"] }
export function drawPage(g: CanvasRenderingContext2D, W: number, H: number, s: PageState) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#f6f1e4"; g.fillRect(0, 0, W, H);
  grain(g, W, H, 0.05, s.seed ?? 5);
  g.strokeStyle = "rgba(79,140,255,0.22)"; g.lineWidth = 0.25 * u;
  for (let y = 20 * u; y < H - 4 * u; y += 7 * u) { g.beginPath(); g.moveTo(4 * u, y); g.lineTo(W - 4 * u, y); g.stroke(); }
  g.strokeStyle = "rgba(230,58,46,0.35)"; g.beginPath(); g.moveTo(12 * u, 0); g.lineTo(12 * u, H); g.stroke();
  // binder holes
  g.fillStyle = "#0e0d12"; [0.15, 0.5, 0.85].forEach((y) => { g.beginPath(); g.arc(5 * u, H * y, 1.8 * u, 0, 7); g.fill(); });
  g.fillStyle = INK; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.font = `400 ${8 * u}px ${F.marker}`;
  g.fillText(s.title, 15 * u, 15 * u, 80 * u);
  g.font = `400 ${6.4 * u}px ${F.hand}`;
  const cols = [HL.yellow, HL.pink, HL.green, HL.blue];
  s.lines.forEach((l, i) => {
    const y = 26 * u + i * 7 * u;
    if (i < Math.round(s.hl * s.lines.length) && i % 2 === 0) {
      g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = cols[i % 4]; g.globalAlpha = 0.8;
      g.fillRect(14 * u, y - 5 * u, Math.min(80 * u, g.measureText(l).width + 2 * u), 6 * u); g.restore();
    }
    g.fillStyle = "#2a2433"; g.fillText(l, 15 * u, y, 82 * u);
  });
  if (s.doodle) {
    const dw = 40 * u, dh = 32 * u;
    g.save(); g.translate(W - dw - 6 * u, H - dh - 6 * u);
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, dw, dh);
    doodle(g, dw, dh, s.doodle, s.seed ?? 5);
    g.restore();
  }
}

/* ------------------------------------------------------------------ paper flag for a topic tower */
export interface FlagState { name: string; pct: string; tag: string; color: string }
export function drawFlag(g: CanvasRenderingContext2D, W: number, H: number, s: FlagState) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#f3ede0";
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W * 0.9, H / 2); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
  grain(g, W, H, 0.06, s.name.length);
  g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = s.color; g.globalAlpha = 0.9;
  g.fillRect(4 * u, H * 0.56, 70 * u, H * 0.3); g.restore();
  g.fillStyle = INK; g.textBaseline = "alphabetic"; g.textAlign = "left";
  g.font = `400 ${H * 0.46}px ${F.poster}`;
  g.fillText(s.pct, 5 * u, H * 0.5);
  const pw = g.measureText(s.pct).width;
  g.font = `400 ${H * 0.2}px ${F.type}`;
  g.fillText(s.name, 9 * u + pw, H * 0.36, W * 0.9 - pw - 12 * u);
  g.font = `400 ${H * 0.2}px ${F.marker}`;
  g.fillText(s.tag, 6 * u, H * 0.8, 80 * u);
}

/* ------------------------------------------------------------------ scrapbook cover with cut-out title and stickers */
export interface CoverState2 { title: string; stickers: { text: string; color: string; a: number }[]; seed?: number }
export function drawScrapCover(g: CanvasRenderingContext2D, W: number, H: number, s: CoverState2) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#2a2433"; g.fillRect(0, 0, W, H);
  // kraft panel with a torn edge
  const r = rng(s.seed ?? 21);
  g.beginPath(); g.moveTo(6 * u, 8 * u);
  for (let x = 6; x <= 94; x += 2) g.lineTo(x * u, (8 + (r() - 0.5) * 1.6) * u);
  g.lineTo(94 * u, 62 * u);
  for (let x = 94; x >= 6; x -= 2) g.lineTo(x * u, (62 + (r() - 0.5) * 2.4) * u);
  g.closePath(); g.fillStyle = "#c9a57b"; g.fill();
  g.save(); g.clip(); grain(g, W, H, 0.12, 9); g.restore();
  // cut-out title letters
  const letters = s.title.split("");
  const lw = Math.min(14 * u, 82 * u / Math.max(6, letters.length));
  const [c2, g2] = [document.createElement("canvas"), null as unknown as CanvasRenderingContext2D];
  void g2;
  c2.width = 120; c2.height = 150;
  const lg = c2.getContext("2d")!;
  letters.forEach((ch, i) => {
    if (ch === " ") return;
    drawLetter(lg, 120, 150, { ch, seed: i * 3 + 1 });
    g.save();
    const x = 10 * u + i * lw * 1.02 + lw / 2, y = 24 * u + (i % 2) * 3 * u;
    g.translate(x, y); g.rotate((r() - 0.5) * 0.25);
    g.drawImage(c2, -lw / 2, -lw * 0.62, lw, lw * 1.25);
    g.restore();
  });
  g.fillStyle = INK; g.font = `400 ${4 * u}px ${F.type}`; g.textAlign = "left";
  g.fillText("study guide · built from your own papers", 10 * u, 48 * u);
  g.font = `400 ${5 * u}px ${F.marker}`; g.fillStyle = RED;
  g.fillText("12 / 12 checks ✓", 10 * u, 57 * u);
  // stickers (fade in one by one)
  const spots = [[20, 74, -0.12], [56, 72, 0.1], [32, 88, 0.06], [72, 88, -0.08]];
  s.stickers.forEach((st, i) => {
    if (st.a <= 0.01) return;
    const [sx, sy, rot] = spots[i % spots.length];
    g.save(); g.globalAlpha = Math.min(1, st.a);
    g.translate(sx * u, sy * u); g.rotate(rot); g.scale(0.6 + 0.4 * Math.min(1, st.a), 0.6 + 0.4 * Math.min(1, st.a));
    g.font = `400 ${5.6 * u}px ${F.poster}`;
    const tw = g.measureText(st.text).width + 7 * u;
    rr(g, -tw / 2 + 0.8 * u, -4.4 * u + 0.8 * u, tw, 8.8 * u, 4.4 * u); g.fillStyle = "rgba(0,0,0,0.45)"; g.fill();
    rr(g, -tw / 2, -4.4 * u, tw, 8.8 * u, 4.4 * u); g.fillStyle = st.color; g.fill();
    g.lineWidth = 0.7 * u; g.strokeStyle = "#fff"; g.stroke();
    g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(st.text, 0, 0.3 * u);
    g.restore();
  });
}

/* ------------------------------------------------------------------ phone lock screen */
export function drawPhone(g: CanvasRenderingContext2D, W: number, H: number, s: { time: string; date: string; notes: { app: string; text: string }[] }) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  rr(g, 0, 0, W, H, 12 * u); g.fillStyle = "#08070b"; g.fill();
  rr(g, 3 * u, 3 * u, W - 6 * u, H - 6 * u, 10 * u);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#2b1f4f"); bg.addColorStop(1, "#0f0c1a");
  g.fillStyle = bg; g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.font = `400 ${8 * u}px ${F.sans}`; g.globalAlpha = 0.8; g.fillText(s.date, W / 2, 26 * u); g.globalAlpha = 1;
  g.font = `400 ${36 * u}px ${F.poster}`; g.fillText(s.time, W / 2, 62 * u);
  s.notes.forEach((n, i) => {
    const y = 80 * u + i * 30 * u;
    rr(g, 7 * u, y, W - 14 * u, 26 * u, 6 * u); g.fillStyle = "rgba(255,255,255,0.16)"; g.fill();
    g.textAlign = "left"; g.fillStyle = i === 0 ? HL.yellow : HL.pink; g.font = `700 ${5.2 * u}px ${F.sans}`; g.fillText(n.app, 12 * u, y + 9 * u);
    g.fillStyle = "#fff"; g.font = `500 ${5.6 * u}px ${F.sans}`;
    wrap(g, n.text, W - 26 * u).slice(0, 2).forEach((l, k) => g.fillText(l, 12 * u, y + 16 * u + k * 6.4 * u));
  });
}

/* ------------------------------------------------------------------ red pen marks over a practice paper */
export function drawMarks(g: CanvasRenderingContext2D, W: number, H: number, s: { n: number; score: string; a: number }) {
  const u = W / 100;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = RED; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = 1.4 * u;
  for (let j = 0; j < 3; j++) {
    const k = Math.max(0, Math.min(1, s.n - j));
    if (k <= 0) continue;
    const y0 = 38.5 * u + j * 22.7 * u + 6 * u, x0 = 84 * u;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + 3 * u * Math.min(1, k * 2), y0 + 4 * u * Math.min(1, k * 2));
    if (k > 0.5) g.lineTo(x0 + 3 * u + 7 * u * (k - 0.5) * 2, y0 + 4 * u - 10 * u * (k - 0.5) * 2);
    g.stroke();
  }
  if (s.a > 0.01) {
    g.save(); g.globalAlpha = s.a; g.translate(78 * u, 88 * u); g.rotate(-0.15);
    g.beginPath(); g.ellipse(0, 0, 15 * u, 8 * u, 0, 0, 7); g.lineWidth = 1.2 * u; g.stroke();
    g.fillStyle = RED; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `400 ${8 * u}px ${F.marker}`; g.fillText(s.score, 0, 0.5 * u);
    g.restore();
  }
}

/* ------------------------------------------------------------------ helpers */
export function scribbleLine(g: CanvasRenderingContext2D, x0: number, y: number, x1: number, color: string, w: number, seed = 1) {
  const r = rng(seed);
  g.strokeStyle = color; g.lineWidth = w; g.lineCap = "round";
  g.beginPath(); g.moveTo(x0, y);
  for (let x = x0; x <= x1; x += (x1 - x0) / 8) g.lineTo(x, y + (r() - 0.5) * w * 1.5);
  g.stroke();
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + c * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
