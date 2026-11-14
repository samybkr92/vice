/**
 * Film details that make the room feel lived-in, plus the click/hover layer:
 *  - a laptop whose screen shows the real Vice evidence view (priority matrix) computing live,
 *  - a wall clock that runs from 2:47 AM to sunrise with the scroll,
 *  - a window with rain and stars that turns into dawn,
 *  - crumpled paper balls, a sticky note on the lamp.
 * Canvas UI mirrors the product's own look (same fonts, colours, numbers come from the sample topics).
 */
import * as THREE from "three";
import { makeCanvas, rr, surface, toTexture } from "./canvasUi";
import { HL, INK, drawSticky } from "./collage";

const F = { poster: "Anton, Impact, sans-serif", type: '"Courier Prime", "Courier New", monospace', marker: '"Permanent Marker", cursive', ui: '"Space Grotesk", system-ui, sans-serif' };
export function initExtraFonts() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => { const x = cs.getPropertyValue(n).trim(); return x ? `${x}, ${fb}` : fb; };
  F.poster = v("--f-poster", F.poster); F.type = v("--f-typebody", F.type); F.marker = v("--f-marker", F.marker); F.ui = v("--f-ui", F.ui);
  return Promise.all([F.poster, F.type, F.marker, F.ui].map((f) => document.fonts.load(`400 30px ${f}`).catch(() => [])));
}

export const TOPIC_COUNTS = [48, 34, 26, 20, 14]; // of 142 sample questions (34%, 24%, 18%, 14%, 10%)

/* ------------------------------------------------------------------ laptop screen: Vice evidence view */
export interface ScreenState { t: number; logo: HTMLImageElement | null }
export function drawScreen(g: CanvasRenderingContext2D, W: number, H: number, s: ScreenState) {
  const u = W / 100;
  g.fillStyle = "#121018"; g.fillRect(0, 0, W, H);
  // window chrome
  g.fillStyle = "#1b1825"; g.fillRect(0, 0, W, 5 * u);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc((2.4 + i * 2.2) * u, 2.5 * u, 0.8 * u, 0, 7); g.fill(); });
  g.fillStyle = "#8f889e"; g.font = `400 ${1.7 * u}px ${F.type}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("vice.app/app/projects/algorithmique/analysis", W / 2, 2.6 * u);
  // sidebar
  g.fillStyle = "#18161f"; g.fillRect(0, 5 * u, 18 * u, H);
  if (s.logo?.complete) g.drawImage(s.logo, 2 * u, 7.5 * u, 13 * u, 13 * u * 210 / 466);
  g.textAlign = "left";
  ["Overview", "Files", "Analysis", "Generate", "Guides"].forEach((l, i) => {
    const y = 20 * u + i * 5 * u;
    if (l === "Analysis") { g.fillStyle = HL.yellow; g.save(); g.translate(1.5 * u, y - 2.2 * u); g.rotate(-0.02); g.fillRect(0, 0, 15 * u, 4.2 * u); g.restore(); }
    g.fillStyle = l === "Analysis" ? INK : "#d9d2c6"; g.font = `600 ${1.9 * u}px ${F.ui}`; g.fillText(l, 3 * u, y);
  });
  // header
  const x0 = 22 * u;
  g.fillStyle = HL.yellow; g.font = `400 ${2 * u}px ${F.marker}`; g.fillText("Evidence", x0, 9.5 * u);
  g.fillStyle = "#f3ede0"; g.font = `400 ${5 * u}px ${F.poster}`; g.fillText("ALGORITHMIQUE", x0, 15 * u);
  const k = Math.min(1, s.t * 1.6);
  const q = Math.round(142 * k);
  g.fillStyle = "#aaa3b9"; g.font = `400 ${1.9 * u}px ${F.type}`;
  g.fillText(`${q} questions read · 9 papers · 2021–2024 · 1 duplicate set aside`, x0, 20 * u);
  // stat stickies
  [["142", "questions", HL.yellow], ["9", "papers", HL.pink], ["5", "chapters", HL.green]].forEach(([a, b, c], i) => {
    g.save(); g.translate(x0 + i * 13 * u, 23 * u); g.rotate([-0.03, 0.02, -0.015][i]);
    g.fillStyle = c; g.fillRect(0, 0, 11 * u, 8 * u);
    g.fillStyle = INK; g.font = `400 ${4 * u}px ${F.poster}`; g.fillText(i === 0 ? String(q) : a, 1.2 * u, 3.8 * u);
    g.font = `400 ${1.6 * u}px ${F.type}`; g.fillText(b, 1.2 * u, 6.6 * u); g.restore();
  });
  // priority matrix
  g.fillStyle = "#f3ede0"; g.font = `400 ${2.4 * u}px ${F.poster}`; g.fillText("PRIORITY MATRIX", x0, 34.5 * u);
  const rows = [["Graphes", 34, "MUST-MASTER", HL.pink], ["Tris", 24, "HIGH PROBABILITY", HL.yellow], ["Arbres", 18, "HIGH PROBABILITY", HL.green], ["Complexité", 14, "WORTH A LOOK", HL.blue], ["Hachage", 10, "LOW YIELD", HL.orange]] as const;
  rows.forEach(([name, pct, tag, col], i) => {
    const y = 37 * u + i * 4.6 * u; // five rows fit the 16:10 screen
    const rk = Math.max(0, Math.min(1, s.t * 1.8 - 0.25 - i * 0.12));
    g.fillStyle = "#201d2a"; rr(g, x0, y, 74 * u, 4 * u, 0.5 * u); g.fill();
    g.fillStyle = "#e4ddcf"; g.font = `700 ${1.5 * u}px ${F.type}`; g.fillText(name, x0 + 1.2 * u, y + 1.5 * u);
    g.fillStyle = "#8f889e"; g.font = `400 ${1.1 * u}px ${F.type}`; g.fillText(`${Math.round(TOPIC_COUNTS[i] * rk)} / 142 questions`, x0 + 1.2 * u, y + 3.1 * u);
    const bw = 30 * u * (pct / 34) * rk;
    g.fillStyle = col; g.fillRect(x0 + 17 * u, y + 0.9 * u, bw, 2.2 * u);
    g.fillStyle = "#f3ede0"; g.font = `400 ${1.8 * u}px ${F.poster}`; g.fillText(`${Math.round(pct * rk)}%`, x0 + 18 * u + bw, y + 2.1 * u);
    if (rk > 0.95) { g.save(); g.translate(x0 + 59 * u, y + 2 * u); g.rotate(-0.04); g.fillStyle = col; g.font = `700 ${1.15 * u}px ${F.type}`; const tw = g.measureText(tag).width + 1.4 * u; g.fillRect(-0.7 * u, -1.15 * u, tw, 2.3 * u); g.fillStyle = INK; g.fillText(tag, 0, 0.05 * u); g.restore(); }
  });
  if (s.t > 0.92) { g.fillStyle = HL.green; g.font = `400 ${1.8 * u}px ${F.marker}`; g.fillText("✓ computed from every question, sources linked", x0, H - 2 * u); }
}

/* ------------------------------------------------------------------ clock face */
function drawClock(g: CanvasRenderingContext2D, W: number) {
  const c = W / 2;
  g.clearRect(0, 0, W, W);
  g.fillStyle = "#f3ede0"; g.beginPath(); g.arc(c, c, c * 0.96, 0, 7); g.fill();
  g.lineWidth = W * 0.05; g.strokeStyle = "#16141d"; g.stroke();
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `400 ${W * 0.11}px ${F.poster}`;
  for (let h = 1; h <= 12; h++) { const a = (h / 12) * Math.PI * 2; g.fillText(String(h), c + Math.sin(a) * c * 0.72, c - Math.cos(a) * c * 0.72); }
  for (let m = 0; m < 60; m++) { const a = (m / 60) * Math.PI * 2; g.fillRect(c + Math.sin(a) * c * 0.86 - 1, c - Math.cos(a) * c * 0.86 - 1, m % 5 ? 2 : 5, m % 5 ? 2 : 5); }
  g.fillStyle = HL.pink; g.font = `400 ${W * 0.07}px ${F.marker}`; g.fillText("exam o'clock", c, c + c * 0.38);
}

/* ------------------------------------------------------------------ window: rain at night → dawn */
const windowShader = {
  uniforms: { uT: { value: 0 }, uDawn: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform float uT; uniform float uDawn; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec3 night = mix(vec3(0.02,0.025,0.07), vec3(0.06,0.07,0.17), vUv.y);
      vec3 dawn = mix(vec3(1.0,0.55,0.32), vec3(0.45,0.55,0.95), smoothstep(0.1, 1.0, vUv.y));
      vec3 col = mix(night, dawn, uDawn);
      // stars
      vec2 g = floor(vUv * vec2(60.0, 80.0)); float st = step(0.985, h(g)) * (0.5 + 0.5 * sin(uT * 2.0 + h(g) * 20.0));
      col += st * 0.9 * (1.0 - uDawn) * smoothstep(0.3, 0.8, vUv.y);
      // moon / sun
      float m = smoothstep(0.075, 0.07, distance(vUv, vec2(0.7, 0.78)));
      col = mix(col, vec3(0.95,0.93,0.82), m * (1.0 - uDawn));
      float s = smoothstep(0.16, 0.0, distance(vUv, vec2(0.35, 0.18 + uDawn * 0.12)));
      col += vec3(1.0, 0.75, 0.4) * s * uDawn * 1.4;
      // city silhouette
      float b = step(vUv.y, 0.12 + 0.08 * step(0.5, h(vec2(floor(vUv.x * 14.0), 3.0))) * h(vec2(floor(vUv.x * 14.0), 7.0)));
      col = mix(col, mix(vec3(0.01,0.01,0.02), vec3(0.18,0.1,0.12), uDawn), b);
      float win = b * step(0.86, h(floor(vUv * vec2(90.0, 120.0)))) * (1.0 - uDawn);
      col += win * vec3(1.0, 0.8, 0.4) * 0.8;
      // rain streaks (fade at dawn)
      vec2 r = vec2(vUv.x * 70.0, vUv.y * 4.0 + uT * 3.5 + h(vec2(floor(vUv.x * 70.0), 1.0)) * 10.0);
      float rain = step(0.93, h(vec2(floor(r.x), floor(r.y)))) * smoothstep(0.0, 0.5, fract(r.y));
      col += rain * 0.22 * (1.0 - uDawn * 0.9);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/* ------------------------------------------------------------------ build */
export function buildExtras(scene: THREE.Scene, renderer: THREE.WebGLRenderer, logo: HTMLImageElement | null) {
  // laptop (body + hinged screen)
  const laptop = new THREE.Group();
  const alu = new THREE.MeshStandardMaterial({ color: "#2b2833", roughness: 0.35, metalness: 0.65 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.055, 0.92), alu);
  base.position.y = 0.028; base.castShadow = true; base.receiveShadow = true;
  const keys = canvasPlaneTex(renderer, 512, 340, (g, W, H) => {
    g.fillStyle = "#1b1922"; g.fillRect(0, 0, W, H);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++) { g.fillStyle = "#2c2936"; rr(g, 14 + c * 37, 14 + r * 37, 31, 31, 4); g.fill(); }
    g.fillStyle = "#2c2936"; rr(g, 180, 210, 160, 100, 8); g.fill();
  });
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.82), new THREE.MeshStandardMaterial({ map: keys, roughness: 0.6 }));
  kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.057, 0.02);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.055, -0.46);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.86, 0.035), alu);
  lid.position.set(0, 0.43, -0.018); lid.castShadow = true;
  const screenSurf = surface<ScreenState>(1280, 800, renderer, drawScreen, 24);
  screenSurf.set({ t: 0, logo }, true);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.78), new THREE.MeshBasicMaterial({ map: screenSurf.tex, toneMapped: false }));
  screen.position.set(0, 0.43, 0.001);
  hinge.add(lid, screen);
  hinge.rotation.x = -0.2;
  laptop.add(base, kb, hinge);
  laptop.position.set(1.4, 0, -1.05);
  laptop.rotation.y = -0.35;
  scene.add(laptop);
  const screenGlow = new THREE.PointLight("#8fb4ff", 0, 2.5, 2);
  screenGlow.position.set(1.25, 0.55, -0.85);
  scene.add(screenGlow);

  // wall clock (right of the board)
  const clock = new THREE.Group();
  const faceTex = canvasPlaneTex(renderer, 512, 512, (g, W) => drawClock(g, W), true);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.55, 48), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.7 }));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.05, 12, 48), new THREE.MeshStandardMaterial({ color: "#ff4fa3", roughness: 0.45 }));
  const handMat = new THREE.MeshStandardMaterial({ color: "#16141d", roughness: 0.5 });
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.02), handMat); hourHand.geometry.translate(0, 0.12, 0);
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.02), handMat); minHand.geometry.translate(0, 0.19, 0);
  hourHand.position.z = 0.02; minHand.position.z = 0.035;
  clock.add(face, rim, hourHand, minHand);
  clock.position.set(4.75, 4.15, -2.68);
  clock.traverse((x) => { (x as THREE.Mesh).castShadow = true; });
  scene.add(clock);

  // window (left of the board)
  const win = new THREE.Group();
  const glassMat = new THREE.ShaderMaterial(windowShader);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.3), glassMat);
  win.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: "#2a2230", roughness: 0.6 });
  const bar = (w: number, h: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), frameMat); m.position.set(x, y, 0.04); m.castShadow = true; win.add(m); };
  bar(1.86, 0.1, 0, 1.18); bar(1.86, 0.1, 0, -1.18); bar(0.1, 2.46, -0.9, 0); bar(0.1, 2.46, 0.9, 0); bar(0.06, 2.3, 0, 0); bar(1.7, 0.06, 0, 0.2);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.3), frameMat); sill.position.set(0, -1.24, 0.12); sill.castShadow = true; win.add(sill);
  win.position.set(-5.25, 3.55, -2.7);
  scene.add(win);

  // crumpled paper balls
  const crumple = new THREE.IcosahedronGeometry(0.12, 3);
  const pos = crumple.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const n = Math.sin(v.x * 41) * Math.cos(v.y * 37) * Math.sin(v.z * 29); v.multiplyScalar(1 + n * 0.22); pos.setXYZ(i, v.x, v.y, v.z); }
  crumple.computeVertexNormals();
  const paperMat = new THREE.MeshStandardMaterial({ color: "#ece6d8", roughness: 0.95, flatShading: true });
  const balls = [[-2.3, 0.1, 1.2], [2.55, 0.1, 0.55], [-1.95, 0.1, 1.75], [3.3, 0.1, -0.2]].map(([x, y, z], i) => { const b = new THREE.Mesh(crumple, paperMat); b.position.set(x, y, z); b.rotation.set(i, i * 2, i * 3); b.scale.setScalar(0.85 + i * 0.1); b.castShadow = true; scene.add(b); return b; });

  // a sticky note stuck on the lamp
  const lampNote = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: canvasPlaneTex(renderer, 256, 256, (g, W, H) => drawSticky(g, W, H, { text: "sleep??", color: HL.pink, seed: 4 })), roughness: 0.8, side: THREE.DoubleSide }));
  lampNote.position.set(-2.5, 1.1, -1.45); lampNote.rotation.set(0, 0.5, -0.12); lampNote.castShadow = true;
  scene.add(lampNote);

  return { laptop, screen, screenSurf, screenGlow, clock, hourHand, minHand, glassMat, win, balls, lampNote, logo };
}

export type Extras = ReturnType<typeof buildExtras>;

/** @param P new (scroll) progress, @param sunrise 0..1 */
export function updateExtras(x: Extras, P: number, time: number, sunrise: number, lap: number) {
  // the clock runs 2:47 → 6:58 over the whole film
  const mins = 167 + P * 251;
  x.minHand.rotation.z = -((mins % 60) / 60) * Math.PI * 2;
  x.hourHand.rotation.z = -(((mins / 60) % 12) / 12) * Math.PI * 2;
  x.glassMat.uniforms.uT.value = time;
  x.glassMat.uniforms.uDawn.value = sunrise;
  x.screenSurf.set({ t: Math.round(lap * 40) / 40, logo: x.logo });
  x.screenGlow.intensity = 0.4 + lap * 1.6;
  x.balls.forEach((b, i) => { b.rotation.y += 0.0006 * (i + 1); });
}

function canvasPlaneTex(renderer: THREE.WebGLRenderer, w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, transparent = false) {
  const [c, g] = makeCanvas(w, h);
  if (transparent) g.clearRect(0, 0, w, h);
  draw(g, w, h);
  return toTexture(c, renderer);
}
