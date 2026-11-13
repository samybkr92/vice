/** Canvas drawings for the film: exam pages, the guide cover, chips and labels. Units: u = width / 100. */
import { rr } from "./canvasUi";

export type Kind = "course" | "td" | "interro" | "exam" | "correction" | "generated";
export const KIND_COLOR: Record<Kind, string> = { course: "#5aa7d6", td: "#e0a030", interro: "#6dbb6a", exam: "#e8472b", correction: "#2f9e6a", generated: "#4a78d8" };
export const KIND_LABEL: Record<Kind, string> = { course: "Course", td: "TD", interro: "Interro", exam: "Exam", correction: "Correction", generated: "Generated" };

export interface Block { label: string; marks?: string; text: string }
export interface PaperState {
  kind: Kind;
  title: string;
  sub: string;
  year?: string;
  blocks: Block[];
  /** 0..1: how many question blocks are highlighted ("read") */
  hl: number;
  stamp?: { text: string; color: string; a: number };
  footer: string;
  timer?: string;
}

let SANS = '"Instrument Sans", ui-sans-serif, system-ui, sans-serif';
let SERIF = '"Instrument Serif", Georgia, serif';
let MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
/** Resolve the page's next/font families (hashed names live in CSS variables) and wait until they are usable. */
export async function initPaperFonts(): Promise<void> {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => { const x = cs.getPropertyValue(n).trim(); return x ? `${x}, ${fb}` : fb; };
  SANS = v("--f-body", SANS); SERIF = v("--f-accent", SERIF); MONO = v("--f-mono", MONO);
  const display = v("--f-display", SANS);
  await Promise.all([`600 32px ${SANS}`, `400 32px ${SERIF}`, `700 20px ${MONO}`, `700 32px ${display}`].map((f) => document.fonts.load(f).catch(() => [])));
}
const ACCENT = "#ff5a36";
const HL = ["#f7ff4a", "#ff7ec0", "#7dffa6", "#7fe3ff"];
const INK = "#1c1433";

export function drawPaper(g: CanvasRenderingContext2D, W: number, H: number, s: PaperState) {
  const u = W / 100;
  const col = KIND_COLOR[s.kind];
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#ece6d8";
  g.fillRect(0, 0, W, H);
  // faint ruled grid, as on exam paper
  g.strokeStyle = "rgba(60,50,30,0.045)";
  g.lineWidth = Math.max(1, u * 0.12);
  for (let y = 36 * u; y < H - 12 * u; y += 4.6 * u) { g.beginPath(); g.moveTo(6 * u, y); g.lineTo(94 * u, y); g.stroke(); }
  // margin line
  g.strokeStyle = "rgba(220,70,40,0.28)";
  g.beginPath(); g.moveTo(11 * u, 4 * u); g.lineTo(11 * u, H - 4 * u); g.stroke();

  // kind tag
  g.font = `700 ${2.5 * u}px ${MONO}`;
  const tag = KIND_LABEL[s.kind].toUpperCase();
  const tw = g.measureText(tag).width + 7.5 * u;
  rr(g, 6.5 * u, 6 * u, tw, 5.4 * u, 2.7 * u);
  g.fillStyle = col + "26"; g.fill();
  g.strokeStyle = col; g.lineWidth = 0.22 * u; g.stroke();
  g.fillStyle = col; g.beginPath(); g.arc(9.6 * u, 8.7 * u, 0.95 * u, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#22201b"; g.textBaseline = "middle"; g.textAlign = "left";
  g.fillText(tag, 11.6 * u, 8.8 * u);
  if (s.year) { g.textAlign = "right"; g.fillStyle = "#6a6558"; g.font = `600 ${2.7 * u}px ${MONO}`; g.fillText(s.year, 93.5 * u, 8.8 * u); }
  if (s.timer) {
    g.font = `700 ${3.4 * u}px ${MONO}`;
    const t = g.measureText(s.timer).width + 6 * u;
    rr(g, 93.5 * u - t, 13 * u, t, 6.6 * u, 3.3 * u);
    g.fillStyle = "#15171b"; g.fill();
    g.fillStyle = "#ffd9cf"; g.textAlign = "center"; g.fillText(s.timer, 93.5 * u - t / 2, 16.4 * u);
  }

  // title
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "#1c1a16"; g.font = `400 ${8.6 * u}px ${SERIF}`;
  g.fillText(s.title, 12.5 * u, 25 * u);
  g.fillStyle = "#6a6558"; g.font = `500 ${3.1 * u}px ${SANS}`;
  g.fillText(s.sub, 12.5 * u, 31 * u);
  g.strokeStyle = "rgba(30,26,18,0.55)"; g.lineWidth = 0.35 * u;
  g.beginPath(); g.moveTo(12.5 * u, 34 * u); g.lineTo(93.5 * u, 34 * u); g.stroke();

  // question blocks
  const n = s.blocks.length;
  const bh = 19.5 * u;
  s.blocks.forEach((b, j) => {
    const y0 = 38.5 * u + j * (bh + 3.2 * u);
    const a = Math.max(0, Math.min(1, s.hl * n - j));
    if (a > 0) {
      // fluorescent highlighter swipe across the question, drawn as it is "read"
      const hc = HL[j % HL.length];
      g.save();
      g.globalCompositeOperation = "multiply";
      g.fillStyle = hc;
      g.globalAlpha = 0.85;
      const w = 78 * u * a;
      g.beginPath();
      g.moveTo(14 * u, y0 + 4.6 * u);
      g.quadraticCurveTo(14 * u + w / 2, y0 + 3.9 * u, 14 * u + w, y0 + 4.8 * u);
      g.lineTo(14 * u + w - 0.6 * u, y0 + 10.6 * u);
      g.quadraticCurveTo(14 * u + w / 2, y0 + 11.2 * u, 14.4 * u, y0 + 10.4 * u);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.fillStyle = "#1c1a16"; g.font = `700 ${3.5 * u}px ${SANS}`; g.textAlign = "left";
    g.fillText(b.label, 15.5 * u, y0 + 3 * u);
    if (b.marks) {
      g.font = `700 ${2.6 * u}px ${MONO}`;
      const mw = g.measureText(b.marks).width + 4 * u;
      rr(g, 92 * u - mw, y0 - 0.6 * u, mw, 4.6 * u, 2.3 * u);
      g.fillStyle = a > 0.5 ? ACCENT : "#e3dccd"; g.fill();
      g.fillStyle = a > 0.5 ? "#fff" : "#5c5648"; g.textAlign = "center";
      g.fillText(b.marks, 92 * u - mw / 2, y0 + 2.7 * u);
      g.textAlign = "left";
    }
    g.fillStyle = "#3b372e"; g.font = `500 ${3 * u}px ${SANS}`;
    g.fillText(b.text, 15.5 * u, y0 + 9 * u, 76 * u);
    // skeleton lines for the rest of the question
    for (let k = 0; k < 2; k++) {
      const w = (k === 1 ? 46 : 70) - ((j * 7 + k * 13) % 14);
      rr(g, 15.5 * u, y0 + 12.4 * u + k * 3.3 * u, w * u, 1.45 * u, 0.7 * u);
      g.fillStyle = "rgba(60,54,40,0.16)"; g.fill();
    }
  });

  g.fillStyle = "#8c8574"; g.font = `500 ${2.4 * u}px ${MONO}`; g.textAlign = "left";
  g.fillText(s.footer, 12.5 * u, H - 6 * u);
  g.textAlign = "right"; g.fillText("1 / 2", 93.5 * u, H - 6 * u);

  if (s.stamp && s.stamp.a > 0.01) {
    g.save();
    g.globalAlpha = s.stamp.a;
    g.translate(W * 0.54, H * 0.56); g.rotate(-0.32);
    g.font = `800 ${9 * u}px ${MONO}`;
    const w = g.measureText(s.stamp.text).width + 8 * u;
    g.strokeStyle = s.stamp.color; g.lineWidth = 0.9 * u;
    rr(g, -w / 2, -7.5 * u, w, 15 * u, 2 * u); g.stroke();
    g.fillStyle = s.stamp.color; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(s.stamp.text, 0, 0.6 * u);
    g.restore();
  }
}

export interface CoverState { title: string; sub: string; chips: string[]; check: string }
export function drawCover(g: CanvasRenderingContext2D, W: number, H: number, s: CoverState) {
  const u = W / 100;
  const grd = g.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, "#e24a2c"); grd.addColorStop(1, "#a82d18");
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,0.09)"; g.lineWidth = 0.25 * u;
  for (let x = 0; x <= 100; x += 10) { g.beginPath(); g.moveTo(x * u, 0); g.lineTo(x * u, H); g.stroke(); }
  for (let y = 0; y <= H / u; y += 10) { g.beginPath(); g.moveTo(0, y * u); g.lineTo(W, y * u); g.stroke(); }
  // brand mark
  for (let i = 0; i < 9; i++) {
    g.fillStyle = i === 4 ? "#fff" : "rgba(255,255,255,0.45)";
    g.fillRect((9 + (i % 3) * 3.2) * u, (9 + Math.floor(i / 3) * 3.2) * u, 2.4 * u, 2.4 * u);
  }
  g.fillStyle = "rgba(255,255,255,0.9)"; g.font = `700 ${2.7 * u}px ${MONO}`; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillText("STUDY GRID · STUDY GUIDE", 21.5 * u, 14.2 * u);
  g.fillStyle = "#fff"; g.font = `400 ${14.5 * u}px ${SERIF}`;
  g.fillText(s.title, 9 * u, 58 * u, 84 * u);
  g.font = `500 ${3.6 * u}px ${SANS}`; g.fillStyle = "rgba(255,255,255,0.88)";
  g.fillText(s.sub, 9 * u, 66 * u, 84 * u);
  let x = 9 * u;
  const y = H - 26 * u;
  g.font = `700 ${2.6 * u}px ${MONO}`;
  s.chips.forEach((c) => {
    const w = g.measureText(c).width + 6 * u;
    rr(g, x, y, w, 6 * u, 3 * u); g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = 0.3 * u; g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(c, x + w / 2, y + 3.9 * u);
    x += w + 2.4 * u;
    g.textAlign = "left";
  });
  g.fillStyle = "rgba(255,255,255,0.9)"; g.font = `600 ${2.8 * u}px ${MONO}`;
  g.fillText("✓ " + s.check, 9 * u, H - 9 * u);
}

export interface ChipState { text: string; sub?: string; accent?: string; big?: string }
/** Dark glass pill used for counters, setting chips and column labels. */
export function drawChip(g: CanvasRenderingContext2D, W: number, H: number, s: ChipState) {
  g.clearRect(0, 0, W, H);
  const r = H / 2;
  // sticker: ink offset shadow, candy fill, thick ink outline
  const lw = Math.max(3, H * 0.05), off = H * 0.07;
  rr(g, lw + off, lw + off, W - 2 * lw - off, H - 2 * lw - off, r - lw); g.fillStyle = INK; g.fill();
  rr(g, lw, lw, W - 2 * lw - off, H - 2 * lw - off, r - lw); g.fillStyle = s.accent ?? "#ffffff"; g.fill();
  g.strokeStyle = INK; g.lineWidth = lw; g.stroke();
  g.textBaseline = "middle"; g.textAlign = "left";
  const pad = H * 0.42;
  if (s.big) {
    g.fillStyle = INK; g.font = `800 ${H * 0.46}px ${SANS}`;
    g.fillText(s.big, pad, H * 0.47);
    const bw = g.measureText(s.big).width;
    g.font = `700 ${H * 0.24}px ${SANS}`;
    g.fillText(s.text, pad + bw + H * 0.2, H * 0.36);
    if (s.sub) { g.globalAlpha = 0.75; g.font = `700 ${H * 0.18}px ${MONO}`; g.fillText(s.sub, pad + bw + H * 0.2, H * 0.62); g.globalAlpha = 1; }
  } else {
    g.fillStyle = INK; g.font = `800 ${H * 0.34}px ${SANS}`;
    g.fillText(s.text, pad, s.sub ? H * 0.36 : H * 0.47);
    if (s.sub) { g.globalAlpha = 0.75; g.font = `700 ${H * 0.18}px ${MONO}`; g.fillText(s.sub, pad, H * 0.66); g.globalAlpha = 1; }
  }
}
