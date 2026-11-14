/**
 * The Vice film, scrapbook edition. One continuous room at night:
 *   desk at 2:47 AM → papers whirl up → pinned on a detective board with red strings →
 *   topics rise as a paper city on the desk → pages fly into a scrapbook book →
 *   a mock exam under the lamp → sunrise.
 * Kubo (clay owl, Blender GLB) guides every chapter. Everything is a pure function of scroll progress + time.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createFilm, mix, seg, sstep, clamp, type FilmCtx, type Film, type Pick } from "./engine";
import { TOPIC_COUNTS, buildExtras, initExtraFonts, updateExtras } from "./extras";
import { glowTexture, makeCanvas, surface, toTexture } from "./canvasUi";
import { drawPaper, initPaperFonts, type Block, type PaperState } from "./papers";
import { HL, RED, drawFlag, drawLetter, drawMarks, drawPage, drawPhone, drawPolaroid, drawScrapCover, drawSticky, drawTape, initCollageFonts, rng, type PolaroidState } from "./collage";
import { KuboRig, type KuboMood } from "./kuboRig";
import { KEYS } from "./shots";

const rad = THREE.MathUtils.degToRad;
const SW = 2.1, SH = 2.97; // paper canvas aspect (A4-ish); world size via scale
const PS = 0.42; // paper scale on the desk/board

/* ------------------------------------------------------------------ content */
type SheetDef = { kind: PaperState["kind"]; title: string; sub: string; year?: string; footer: string; blocks: Block[]; stamp?: PaperState["stamp"] };
const SHEETS: SheetDef[] = [
  { kind: "exam", title: "Examen final", sub: "Durée : 1h30 · documents non autorisés", year: "2022/23", footer: "examen-2023.pdf", blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri fusion sur [8, 3, 5, 1, 9, 2]." }, { label: "Exercice 2", marks: "7 pts", text: "Calculer un arbre couvrant minimal du graphe." }, { label: "Exercice 3", marks: "8 pts", text: "Appliquer Dijkstra depuis le sommet 1." }] },
  { kind: "td", title: "TD n°2", sub: "Graphes et parcours · 2023/2024", year: "2023", footer: "TD2-graphes.pdf", blocks: [{ label: "Exercice 1", text: "Calculer le degré de chaque sommet du graphe." }, { label: "Exercice 2", text: "Dérouler le parcours en largeur depuis A." }, { label: "Exercice 3", text: "Appliquer l'algorithme de Dijkstra depuis S." }] },
  { kind: "interro", title: "Interrogation n°1", sub: "Durée : 30 min", year: "2023", footer: "interro-2023.pdf", blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri par insertion sur [4, 7, 1, 3]." }, { label: "Exercice 2", marks: "5 pts", text: "Degré de chaque sommet (matrice d'adjacence)." }] },
  { kind: "course", title: "Graphes", sub: "Chapitre 2 · 48 pages", footer: "cours-graphes.pdf", blocks: [{ label: "Définition", text: "Un graphe est un couple (S, A)…" }, { label: "Propriété", text: "La somme des degrés vaut 2|A|." }, { label: "Algorithme", text: "Le parcours en largeur explore par niveaux…" }] },
  { kind: "exam", title: "Examen final", sub: "Durée : 1h30", year: "2021/22", footer: "examen-2022.pdf", blocks: [{ label: "Exercice 1", marks: "4 pts", text: "Questions de cours : définir un tri stable." }, { label: "Exercice 2", marks: "8 pts", text: "Appliquer Dijkstra depuis le sommet A." }, { label: "Exercice 3", marks: "8 pts", text: "Parcours en largeur puis en profondeur." }] },
  { kind: "td", title: "TD n°2", sub: "Graphes · copie", year: "2023", footer: "TD2 final (3).pdf", blocks: [{ label: "Exercice 1", text: "Calculer le degré de chaque sommet du graphe." }, { label: "Exercice 2", text: "Dérouler le parcours en largeur depuis A." }], stamp: { text: "DUPLICATE", color: RED, a: 0 } },
  { kind: "correction", title: "Corrigé type", sub: "Examen 2022/2023", year: "2022/23", footer: "corrige-2023.pdf", blocks: [{ label: "Exercice 1", text: "Le tri fusion divise [8, 3, 5] et [1, 9, 2]…" }, { label: "Exercice 2", text: "Arbre couvrant minimal de poids 14." }] },
  { kind: "td", title: "TD n°1", sub: "Algorithmes de tri", year: "2023", footer: "TD1-tri.pdf", blocks: [{ label: "Exercice 1", text: "Dérouler le tri par insertion sur [5, 2, 9, 1]." }, { label: "Exercice 2", text: "Écrire un tri fusion et sa complexité." }, { label: "Exercice 3", text: "Montrer que l'insertion est stable." }] },
];
const DUP = 5;

const TOPICS = [
  { name: "Graphes", pct: "34%", tag: "MUST-MASTER", color: HL.pink, h: 2.3, x: -0.3, z: 0.25 },
  { name: "Tris", pct: "24%", tag: "HIGH PROBABILITY", color: HL.yellow, h: 1.65, x: 0.75, z: 0.6 },
  { name: "Arbres", pct: "18%", tag: "HIGH PROBABILITY", color: HL.green, h: 1.25, x: -1.25, z: 0.85 },
  { name: "Complexité", pct: "14%", tag: "WORTH A LOOK", color: HL.blue, h: 0.95, x: 1.55, z: 1.1 },
  { name: "Hachage", pct: "10%", tag: "LOW YIELD", color: HL.orange, h: 0.62, x: 0.35, z: 1.45 },
];

const STICKIES = [
  { text: "Dijkstra in 3 of 4 exams!!", color: HL.yellow, x: -3.0, y: 4.0, r: -0.08, underline: true },
  { text: "interro = week 6", color: HL.pink, x: 3.05, y: 4.05, r: 0.07 },
  { text: "ask prof about ex. 3?", color: HL.green, x: 3.05, y: 2.05, r: -0.05 },
  { text: "142 questions read ✓", color: HL.blue, x: -3.0, y: 1.95, r: 0.06 },
];
const POLAROIDS: { cap: string; doodle: PolaroidState["doodle"]; x: number; y: number; r: number }[] = [
  { cap: "TD3 · board pic", doodle: "graph", x: -1.65, y: 4.15, r: 0.06 },
  { cap: "trees!!", doodle: "tree", x: 1.65, y: 4.15, r: -0.07 },
  { cap: "me, 2:47 AM", doodle: "owl", x: 0.05, y: 1.75, r: 0.05 },
];
// where the 8 papers get pinned on the board
const SLOTS: [number, number, number][] = [[-2.2, 3.15, -0.05], [-0.75, 3.35, 0.04], [0.8, 3.25, -0.03], [2.15, 3.1, 0.06], [-1.45, 2.05, 0.03], [1.4, 2.05, -0.05], [-2.25, 3.0, 0.1], [2.3, 2.9, -0.08]];
// red strings between pins (indices into the pin list: 0-7 papers, 8-11 stickies, 12-14 polaroids)
const LINKS: [number, number][] = [[8, 0], [8, 4], [0, 1], [1, 5], [4, 12], [2, 13], [2, 3], [9, 3], [10, 5], [11, 4], [14, 1], [12, 0], [13, 1]];
const BOARD = { x: 0, y: 3.2, z: -2.58, w: 7.8, h: 4.3 };
const TITLE = "WHAT'S ON THE EXAM?";
const PAGES = [
  { title: "Ch.1 — Tris", lines: ["insertion: O(n²) worst", "fusion: diviser pour régner", "stable = garde l'ordre", "piège: tableau déjà trié"], doodle: "sort" as const },
  { title: "Ch.2 — Graphes", lines: ["Σ deg(v) = 2|A|", "BFS: file, par niveaux", "DFS: pile / récursif", "Dijkstra: poids ≥ 0 !"], doodle: "graph" as const },
  { title: "Ch.3 — Arbres", lines: ["hauteur h ≥ log₂(n+1)−1", "ABR: gauche < racine", "parcours infixe = trié", "équilibrage AVL"], doodle: "tree" as const },
  { title: "Exercice résolu", lines: ["1) initialiser d(s)=0", "2) extraire le min", "3) relâcher les arêtes", "→ d = 0, 2, 5, 6, 9"], doodle: "formula" as const },
  { title: "Fiche: pièges", lines: ["oublier le cas vide", "confondre BFS/DFS", "poids négatifs ≠ Dijkstra", "unités: comparaisons"] },
  { title: "Plan de révision", lines: ["J-3: graphes (34%)", "J-2: tris + arbres", "J-1: mock exam 1", "nuit: dormir 😴"] },
];

interface Pose { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }
const P = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): Pose => ({ x, y, z, rx, ry, rz, s });
const lerpPose = (a: Pose, b: Pose, t: number): Pose => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), rx: mix(a.rx, b.rx, t), ry: mix(a.ry, b.ry, t), rz: mix(a.rz, b.rz, t), s: mix(a.s, b.s, t) });
const _e = new THREE.Euler();
function setPose(o: THREE.Object3D, p: Pose) { o.position.set(p.x, p.y, p.z); _e.set(p.rx, p.ry, p.rz, "YXZ"); o.quaternion.setFromEuler(_e); o.scale.setScalar(Math.max(0.0001, p.s)); }

/* ------------------------------------------------------------------ assets */
type Assets = { kubo: THREE.Object3D; props: THREE.Object3D; wood: THREE.Texture; kraft: THREE.Texture; logo: HTMLImageElement | null };
async function loadAssets(onProgress: (k: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  const tl = new THREE.TextureLoader();
  let done = 0;
  const tick = <T,>(x: T) => { done += 1; onProgress(done / 4); return x; };
  const tex = (url: string) => tl.loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return tick(t); });
  const [kubo, props, wood, kraft] = await Promise.all([
    loader.loadAsync("/film/kubo.glb").then((g) => tick(g.scene)),
    loader.loadAsync("/film/props.glb").then((g) => tick(g.scene)),
    tex("/film/wood.jpg"), tex("/film/kraft.jpg"),
  ]);
  const logo = await new Promise<HTMLImageElement | null>((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = "/brand/vice-logo.svg"; });
  return { kubo, props, wood, kraft, logo };
}

/* ------------------------------------------------------------------ build */
/** A dark charcoal felt pinboard (drawn, no image download). */
function feltTexture(renderer: THREE.WebGLRenderer) {
  const [c, g] = makeCanvas(1024, 576);
  g.fillStyle = "#24212c"; g.fillRect(0, 0, 1024, 576);
  const r = rng(77);
  for (let i = 0; i < 26000; i++) { const v = r(); g.fillStyle = v > 0.5 ? `rgba(255,255,255,${0.025 * r()})` : `rgba(0,0,0,${0.08 * r()})`; g.fillRect(r() * 1024, r() * 576, 1 + r() * 3, 1); }
  return toTexture(c, renderer);
}

function paperMesh(map: THREE.Texture, w: number, h: number, back = "#efe8d8") {
  const side = new THREE.MeshStandardMaterial({ color: back, roughness: 0.9 });
  const front = new THREE.MeshStandardMaterial({ map, roughness: 0.82 });
  const backFace = new THREE.MeshStandardMaterial({ map, roughness: 0.85, color: "#c9c2b4" });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), [side, side, side, side, front, backFace]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function canvasPlane(w: number, h: number, cw: number, ch: number, renderer: THREE.WebGLRenderer, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, opts: { transparent?: boolean; lit?: boolean; emissive?: number } = {}) {
  const [c, g] = makeCanvas(cw, ch);
  draw(g, cw, ch);
  const tex = toTexture(c, renderer);
  const mat = opts.lit === false
    ? new THREE.MeshBasicMaterial({ map: tex, transparent: !!opts.transparent, toneMapped: false })
    : new THREE.MeshStandardMaterial({ map: tex, transparent: !!opts.transparent, roughness: 0.85, alphaTest: opts.transparent ? 0.05 : 0, ...(opts.emissive ? { emissive: new THREE.Color(1, 1, 1), emissiveMap: tex, emissiveIntensity: opts.emissive } : {}) });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.castShadow = !opts.transparent;
  m.receiveShadow = true;
  return m;
}

function build(ctx: FilmCtx, A: Assets, safe = false) {
  const { scene, renderer, light, envTex } = ctx;
  scene.background = new THREE.Color("#0e0d12");
  scene.environment = envTex;
  (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.25;
  const r = rng(42);
  const props = (name: string) => { const o = A.props.getObjectByName(name); if (!o) throw new Error("missing prop " + name); const c = o.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return c; };

  /* room: a dark notebook-grid wall and the desk */
  const wall = canvasPlane(40, 18, 1024, 512, renderer, (g, W, H) => {
    g.fillStyle = "#121018"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(140,120,200,0.09)"; g.lineWidth = 1;
    for (let x = 0; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  });
  wall.position.set(0, 5, -2.75);
  wall.castShadow = false;
  scene.add(wall);

  A.wood.wrapS = A.wood.wrapT = THREE.RepeatWrapping;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.2, 5.4), new THREE.MeshStandardMaterial({ map: A.wood, roughness: 0.62, metalness: 0.0 }));
  desk.position.set(0, -0.1, 0);
  desk.receiveShadow = true;
  scene.add(desk);

  /* lights: a warm desk lamp (shadows), cool night fill, a board light and the sunrise */
  scene.add(new THREE.HemisphereLight("#7a7fc0", "#140f12", 0.6));
  const lampSpot = new THREE.SpotLight("#ffd29a", 10, 14, rad(46), 0.65, 1.4);
  lampSpot.position.set(-2.3, 1.75, -1.55);
  lampSpot.target.position.set(0.25, 0, 0.25);
  lampSpot.castShadow = true;
  lampSpot.shadow.mapSize.set(light ? 512 : 1024, light ? 512 : 1024);
  lampSpot.shadow.bias = -0.0004;
  lampSpot.shadow.radius = 4;
  scene.add(lampSpot, lampSpot.target);
  const boardSpot = new THREE.SpotLight("#e9e4ff", 0, 12, rad(38), 0.7, 1.5);
  boardSpot.position.set(0.5, 6.5, 1.5);
  boardSpot.target.position.set(0, 3.1, -2.6);
  scene.add(boardSpot, boardSpot.target);
  const sun = new THREE.DirectionalLight("#ffb070", 0);
  sun.position.set(-6, 4, 3);
  sun.castShadow = !light;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6; sun.shadow.camera.right = 6; sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -3;
  scene.add(sun);
  const kuboFill = new THREE.PointLight("#b9a6ff", 1.2, 4, 2);
  scene.add(kuboFill);

  /* desk props */
  const lamp = props("lamp");
  lamp.position.set(-3.0, 0, -1.55); lamp.rotation.y = Math.PI + rad(8); lamp.scale.setScalar(1.45);
  scene.add(lamp);
  const bulb = lamp.getObjectByName("lamp_bulb") as THREE.Mesh | undefined;
  // light cone (soft volumetric fake)
  const coneGeo = new THREE.ConeGeometry(1.75, 2.4, 48, 1, true);
  coneGeo.translate(0, -1.2, 0);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uA: { value: 0.06 }, uC: { value: new THREE.Color("#ffcf8a") } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y; vec4 w = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-w.xyz); gl_Position = projectionMatrix*w; }`,
    fragmentShader: `uniform float uA; uniform vec3 uC; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f = smoothstep(-2.4, -0.1, vY) * (1.0 - smoothstep(-0.25, 0.0, vY)*0.6); float rim = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uC, uA * f * rim); }`,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.copy(lampSpot.position);
  cone.lookAt(lampSpot.target.position);
  cone.rotateX(-Math.PI / 2);
  scene.add(cone);

  const mug = props("mug");
  mug.position.set(2.75, 0, -0.95); mug.scale.setScalar(1.25); mug.rotation.y = rad(-30);
  scene.add(mug);
  const steamTex = glowTexture(64);
  const steam = Array.from({ length: 7 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: "#ffffff", transparent: true, opacity: 0, depthWrite: false })); scene.add(s); return s; });

  const hls = (["hl_yellow", "hl_pink", "hl_blue"] as const).map((n, i) => { const h = props(n); h.scale.setScalar(0.62); h.position.set(1.0 + i * 0.32, 0.05, 1.75 + i * 0.05); h.rotation.set(Math.PI / 2, 0, rad(70 + i * 14)); scene.add(h); return h; });
  const pencil = props("pencil"); pencil.scale.setScalar(0.6); pencil.position.set(-1.9, 0.03, 1.4); pencil.rotation.set(Math.PI / 2, 0, rad(-25)); scene.add(pencil);
  const books = props("books");
  books.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { const mm = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]; mm.forEach((q) => { q.color.multiplyScalar(0.62); q.emissiveIntensity = 0; }); } }); books.position.set(-1.25, 0, -0.65); books.rotation.y = rad(12); books.scale.setScalar(0.95); scene.add(books);

  /* phone on the desk */
  const phoneState = { time: "02:47", date: "Thursday · exam day", notes: [{ app: "CALENDAR", text: "Algorithmique exam · 09:00 · in 6 h 13 min" }, { app: "VICE", text: "142 questions read. Your guide is ready." }] };
  const phoneSurf = surface(400, 820, renderer, drawPhone, 4);
  phoneSurf.set(phoneState, true);
  const phone = new THREE.Group();
  const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 1.27), new THREE.MeshStandardMaterial({ color: "#0b0a10", roughness: 0.3, metalness: 0.5 }));
  phoneBody.castShadow = true;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.23), new THREE.MeshBasicMaterial({ map: phoneSurf.tex, toneMapped: false }));
  screen.rotation.x = -Math.PI / 2; screen.position.y = 0.019;
  phone.add(phoneBody, screen);
  phone.position.set(1.95, 0.018, 0.85); phone.rotation.y = rad(-24);
  scene.add(phone);

  /* the papers */
  const sheets = SHEETS.map((def, i) => {
    const state: PaperState = { kind: def.kind, title: def.title, sub: def.sub, year: def.year, blocks: def.blocks, hl: 0, footer: def.footer, stamp: def.stamp };
    const surf = surface<PaperState>(768, 1086, renderer, drawPaper, 12);
    surf.set(state, true);
    const m = paperMesh(surf.tex, SW, SH);
    scene.add(m);
    const deskPose = P(-0.2 + ((i % 4) - 1.5) * 0.85 + (r() - 0.5) * 0.3, 0.012 + i * 0.004, 0.35 + Math.floor(i / 4) * 0.95 + (r() - 0.5) * 0.25, -Math.PI / 2, 0, (r() - 0.5) * 0.9, PS);
    return { m, surf, state, def, deskPose, seed: r() };
  });

  /* detective board */
  const board = new THREE.Group();
  const cork = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w, BOARD.h, 0.08), new THREE.MeshStandardMaterial({ map: feltTexture(renderer), roughness: 0.95 }));
  cork.receiveShadow = true;
  board.add(cork);
  const frameMat = new THREE.MeshStandardMaterial({ color: "#3a2618", roughness: 0.6 });
  [[0, BOARD.h / 2 + 0.06, BOARD.w + 0.24, 0.14], [0, -BOARD.h / 2 - 0.06, BOARD.w + 0.24, 0.14]].forEach(([x, y, w, h]) => { const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), frameMat); f.position.set(x, y, 0.03); f.castShadow = true; board.add(f); });
  [[-BOARD.w / 2 - 0.06, 0], [BOARD.w / 2 + 0.06, 0]].forEach(([x, y]) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, BOARD.h + 0.26, 0.16), frameMat); f.position.set(x, y, 0.03); f.castShadow = true; board.add(f); });
  board.position.set(BOARD.x, BOARD.y, BOARD.z);
  scene.add(board);
  const B = (x: number, y: number) => new THREE.Vector3(x, y, BOARD.z + 0.06);

  const pinProto = props("pin");
  const makePin = () => { const p = pinProto.clone(true); p.scale.setScalar(0.55); p.rotation.x = Math.PI / 2; scene.add(p); return p; };

  const stickies = STICKIES.map((s, i) => {
    const m = canvasPlane(0.95, 0.95, 320, 320, renderer, (g, W, H) => drawSticky(g, W, H, { text: s.text, color: s.color, seed: i + 3, underline: s.underline }));
    m.position.copy(B(s.x, s.y)); m.rotation.z = s.r; scene.add(m);
    return { m, pin: makePin(), def: s };
  });
  const polaroids = POLAROIDS.map((s, i) => {
    const m = canvasPlane(0.95, 1.13, 320, 380, renderer, (g, W, H) => drawPolaroid(g, W, H, { caption: s.cap, doodle: s.doodle, seed: i + 9 }));
    m.position.copy(B(s.x, s.y)); m.rotation.z = s.r; scene.add(m);
    const tapes = [0, 1].map((k) => { const t = canvasPlane(0.42, 0.13, 256, 80, renderer, (g, W, H) => drawTape(g, W, H, { seed: i * 3 + k }), { transparent: true }); scene.add(t); return t; });
    return { m, pin: makePin(), tapes, def: s };
  });
  const paperPins = sheets.map(() => makePin());

  // cut-out letters title across the top of the board
  const letters = TITLE.split("").map((ch, i) => {
    if (ch === " ") return null;
    const m = canvasPlane(0.25, 0.31, 120, 150, renderer, (g, W, H) => drawLetter(g, W, H, { ch, seed: i * 5 + 2 }), { transparent: true });
    m.castShadow = true;
    scene.add(m);
    return { m, i, rz: (r() - 0.5) * 0.35, dy: (r() - 0.5) * 0.08 };
  }).filter(Boolean) as { m: THREE.Mesh; i: number; rz: number; dy: number }[];

  // red strings: tubes that "draw" themselves
  const stringMat = new THREE.MeshStandardMaterial({ color: RED, roughness: 0.55, emissive: new THREE.Color(RED), emissiveIntensity: 0.25 });
  const pinPoint = (k: number) => {
    if (k < 8) { const [x, y] = SLOTS[k]; return B(x, y + SH * PS * 0.42); }
    if (k < 12) { const s = STICKIES[k - 8]; return B(s.x, s.y + 0.36); }
    const s = POLAROIDS[k - 12]; return B(s.x, s.y + 0.45);
  };
  const strings = LINKS.map(([a, b]) => {
    const pa = pinPoint(a).add(new THREE.Vector3(0, 0, 0.1)), pb = pinPoint(b).add(new THREE.Vector3(0, 0, 0.1));
    const mid = pa.clone().lerp(pb, 0.5); mid.y -= 0.25 + pa.distanceTo(pb) * 0.06; mid.z += 0.04;
    const curve = new THREE.QuadraticBezierCurve3(pa, mid, pb);
    const geo = new THREE.TubeGeometry(curve, 40, 0.012, 6, false);
    const m = new THREE.Mesh(geo, stringMat);
    m.castShadow = true;
    scene.add(m);
    return { m, total: geo.index!.count };
  });

  /* paper city on the desk */
  A.kraft.wrapS = A.kraft.wrapT = THREE.RepeatWrapping;
  const kraftMat = new THREE.MeshStandardMaterial({ map: A.kraft, roughness: 0.92 });
  const paperWhite = new THREE.MeshStandardMaterial({ color: "#efe8d8", roughness: 0.9 });
  const towers = TOPICS.map((t, i) => {
    const g = new THREE.Group();
    const n = Math.round(t.h / 0.12);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.62 - (k % 3) * 0.02, 0.11, 0.5 - (k % 2) * 0.03), k % 4 === 3 ? kraftMat : paperWhite);
      s.position.set(Math.sin(k * 1.7 + i) * 0.015, 0.06 + k * 0.12, Math.cos(k * 2.3 + i) * 0.015);
      s.rotation.y = Math.sin(k * 0.9 + i) * 0.06;
      s.castShadow = true; s.receiveShadow = true;
      g.add(s);
    }
    // highlighter band near the top
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.54), new THREE.MeshStandardMaterial({ color: t.color, roughness: 0.5, emissive: new THREE.Color(t.color), emissiveIntensity: 0.45 }));
    band.position.y = n * 0.12 - 0.12;
    g.add(band);
    // flag on a toothpick
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 6), new THREE.MeshStandardMaterial({ color: "#e9d3a6" }));
    stick.position.set(0.24, n * 0.12 + 0.36, 0);
    g.add(stick);
    const flag = canvasPlane(0.95, 0.38, 512, 205, renderer, (gg, W, H) => drawFlag(gg, W, H, { name: t.name, pct: t.pct, tag: t.tag, color: t.color }), { transparent: true });
    flag.position.set(0.24 + 0.48, n * 0.12 + 0.55, 0.01);
    g.add(flag);
    g.position.set(t.x, 0, t.z);
    g.rotation.y = rad(-18 + i * 9);
    g.scale.set(1, 0.001, 1);
    scene.add(g);
    return { g, def: t, top: n * 0.12 };
  });
  // little paper houses and trees for the low-yield suburbs
  const suburb = new THREE.Group();
  for (let k = 0; k < 14; k++) {
    const a = r() * Math.PI * 2, d = 1.9 + r() * 1.2;
    const x = Math.cos(a) * d * 1.2 + 0.2, z = Math.sin(a) * d * 0.55 + 0.75;
    if (x < -2.4 || z < -0.3) continue;
    if (k % 3 === 0) {
      const tree = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 6), new THREE.MeshStandardMaterial({ color: HL.green, roughness: 0.6, emissive: new THREE.Color(HL.green), emissiveIntensity: 0.15 }));
      tree.position.set(x, 0.16, z); tree.castShadow = true; suburb.add(tree);
    } else {
      const h = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.2), r() > 0.5 ? kraftMat : paperWhite); body.position.y = 0.09; body.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 4), new THREE.MeshStandardMaterial({ color: [HL.pink, HL.yellow, HL.blue][k % 3], roughness: 0.6 })); roof.position.y = 0.25; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
      h.add(body, roof); h.position.set(x, 0, z); h.rotation.y = r() * 3; suburb.add(h);
    }
  }
  suburb.scale.set(1, 0.001, 1);
  scene.add(suburb);
  // strings from the board down to the tower tops
  const cityStrings = towers.slice(0, 3).map((t, i) => {
    const pa = pinPoint([0, 4, 7][i]).add(new THREE.Vector3(0, 0, 0.1));
    const pb = new THREE.Vector3(t.def.x, t.top + 0.1, t.def.z);
    const mid = pa.clone().lerp(pb, 0.5); mid.y += 0.6;
    const geo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(pa, mid, pb), 60, 0.014, 6, false);
    const m = new THREE.Mesh(geo, stringMat); m.castShadow = true; scene.add(m);
    return { m, total: geo.index!.count };
  });

  /* scrapbook: pages that fly into a book */
  const pages = PAGES.map((pg, i) => {
    const m = canvasPlane(0.95 * 1.6, 1.25 * 1.6, 512, 672, renderer, (g, W, H) => drawPage(g, W, H, { title: pg.title, lines: pg.lines, hl: 1, seed: i + 30, doodle: pg.doodle }));
    (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    scene.add(m);
    return { m, i };
  });
  const coverState = { title: "ALGORITHMIQUE", stickers: [{ text: "DETAILED", color: HL.pink, a: 0 }, { text: "EN · FR · عربي", color: HL.blue, a: 0 }, { text: "NIGHT-BEFORE", color: HL.yellow, a: 0 }, { text: "+ 6 MOCKS", color: HL.green, a: 0 }] };
  const coverSurf = surface(1024, 1340, renderer, drawScrapCover, 15);
  coverSurf.set(coverState, true);
  const book = new THREE.Group();
  const coverMat = new THREE.MeshStandardMaterial({ map: coverSurf.tex, roughness: 0.75 });
  const darkCover = new THREE.MeshStandardMaterial({ color: "#2a2433", roughness: 0.7 });
  const pageBlock = new THREE.MeshStandardMaterial({ color: "#efe6d2", roughness: 0.95 });
  const bookBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.88, 0.36), [pageBlock, darkCover, pageBlock, pageBlock, coverMat, darkCover]);
  bookBody.castShadow = true; bookBody.receiveShadow = true;
  book.add(bookBody);
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.92, 0.4), darkCover); spine.position.x = -1.12; book.add(spine);
  scene.add(book);

  /* practice: a generated mock exam with red-pen marks */
  const mockState: PaperState = { kind: "generated", title: "Mock exam 3", sub: "Generated practice · modelled on your papers", year: "60 min", blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri fusion sur [7, 2, 9, 4, 1, 8]." }, { label: "Exercice 2", marks: "7 pts", text: "Arbre couvrant minimal (Prim) depuis le sommet 1." }, { label: "Exercice 3", marks: "8 pts", text: "Dijkstra depuis S, avec arêtes pondérées." }], hl: 0, footer: "generated · not a teacher-authored paper", stamp: { text: "GENERATED", color: "#3a63c9", a: 0.55 }, timer: "01:00:00" };
  const mockSurf = surface<PaperState>(768, 1086, renderer, drawPaper, 10);
  mockSurf.set(mockState, true);
  const mock = paperMesh(mockSurf.tex, SW, SH);
  scene.add(mock);
  const marksSurf = surface(768, 1086, renderer, drawMarks, 15);
  marksSurf.set({ n: 0, score: "", a: 0 }, true);
  const marks = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: marksSurf.tex, transparent: true, depthWrite: false }));
  mock.add(marks);
  marks.position.z = 0.008;

  /* Kubo */
  const kubo = new KuboRig(A.kubo);
  kubo.root.scale.setScalar(0.62);
  scene.add(kubo.root);

  /* dust in the lamp light */
  const N = light ? 90 : 240;
  const dustPos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { dustPos[i * 3] = -2.4 + r() * 3.6; dustPos[i * 3 + 1] = r() * 2.0; dustPos[i * 3 + 2] = -1.6 + r() * 2.6; }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(dustPos, 3)), new THREE.PointsMaterial({ map: glowTexture(), size: 0.035, color: "#ffe2b8", transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  // desk details are optional: in safe mode (or if they fail) the film runs without them
  let extras: ReturnType<typeof buildExtras> | null = null;
  if (!safe) { try { extras = buildExtras(scene, renderer, A.logo); } catch (e) { console.warn("film extras off", e); } }

  /* things the viewer can hover and click (info is honest: sample data, labelled) */
  type Pickable = { obj: THREE.Object3D; info: Omit<Pick, "x" | "y"> };
  const pickables: Pickable[] = [
    ...sheets.map((s) => ({ obj: s.m as THREE.Object3D, info: { kind: "paper", title: `${s.def.title}${s.def.year ? ` · ${s.def.year}` : ""}`, sub: `${s.def.footer} · ${s.def.blocks.length} question${s.def.blocks.length > 1 ? "s" : ""}`, body: s.def.blocks.map((b) => `${b.label}${b.marks ? ` (${b.marks})` : ""}: ${b.text}`), tag: s.def.stamp ? "Duplicate: counted once, set aside" : s.def.kind === "course" ? "Course notes · sample" : s.def.kind === "correction" ? "Correction · sample" : "From your files · sample" } })),
    ...stickies.map((s) => ({ obj: s.m as THREE.Object3D, info: { kind: "note", title: s.def.text, body: ["A margin note from the sample analysis. Every claim links back to the papers it came from."], tag: "Sample note" } })),
    ...polaroids.map((s) => ({ obj: s.m as THREE.Object3D, info: { kind: "photo", title: s.def.cap, body: ["Photos of the board count too: Vice reads the text in images and keeps the original untouched."], tag: "Photo upload · sample" } })),
    ...towers.map((t, i) => ({ obj: t.g as THREE.Object3D, info: { kind: "topic", title: `${t.def.name}: ${t.def.pct} of questions`, sub: `${TOPIC_COUNTS[i]} of 142 questions in the sample papers`, body: [`Priority: ${t.def.tag.toLowerCase()}.`, "Counted from every question, never guessed by a model."], tag: "Computed evidence · sample" } })),
    ...(extras ? [{ obj: extras.laptop as THREE.Object3D, info: { kind: "app", title: "Vice · Evidence", body: ["The priority matrix, computed from every question in your papers.", "Each number links back to its source file and page."], tag: "The real app" } }] : []),
    { obj: book, info: { kind: "book", title: "Your study book", body: ["Chapters, worked solutions, 20+ drills per chapter and mock exams.", "Generated parts are always labelled as generated."], tag: "Sample guide" } },
    { obj: mock, info: { kind: "mock", title: "Mock exam 3 (generated)", body: ["Timed and self-marked, modelled on your real papers.", "Never passed off as one of your files."], tag: "Generated practice" } },
    { obj: mug, info: { kind: "fun", title: "Coffee, cup no. 4", body: ["Not included with Vice. Sleep is, though."], tag: "Desk" } },
    ...(extras ? [{ obj: extras.clock as THREE.Object3D, info: { kind: "fun", title: "Exam o'clock", body: ["Scroll and watch the night go by."], tag: "Desk" } }] : []),
  ];

  return { extras, pickables, poke: { at: -10 }, lampSpot, boardSpot, sun, kuboFill, bulb, cone, coneMat, steam, mug, sheets, stickies, polaroids, paperPins, letters, strings, towers, suburb, cityStrings, pages, book, coverSurf, coverState, mock, mockSurf, mockState, marksSurf, kubo, phoneSurf, phoneState, dust, hls };
}

type Objs = ReturnType<typeof build>;

/* ------------------------------------------------------------------ timeline */
const T = {
  wake: [0.03, 0.08], lift: [0.085, 0.15], swirlEnd: 0.215, pin: [0.215, 0.29], read: [0.27, 0.36], letters: [0.24, 0.31], strings: [0.29, 0.37],
  city: [0.38, 0.47], cityStr: [0.44, 0.5], cityDown: [0.53, 0.59], pagesUp: [0.52, 0.6], bind: [0.6, 0.66], stickers: [0.62, 0.69],
  bookDown: [0.69, 0.75], mockOut: [0.72, 0.78], marking: [0.78, 0.86], sunrise: [0.86, 0.96],
} as const;

/* The laptop chapter is inserted into the old timeline: scroll progress P → story progress p. */
export const LAP: [number, number] = [0.355, 0.455];
const remap = (P: number) => (P < LAP[0] ? P * (0.37 / LAP[0]) : P < LAP[1] ? 0.37 : 0.37 + (P - LAP[1]) * (0.63 / (1 - LAP[1])));

function update(ctx: FilmCtx, o: Objs) {
  const { time, dt, camera } = ctx;
  const P0 = ctx.p;
  const p = remap(P0);
  const lap = sstep(P0, LAP[0] + 0.012, LAP[1] - 0.02);
  const S = (k: readonly [number, number]) => sstep(p, k[0], k[1]);

  /* lights: night → board light → lamp off at sunrise */
  const sunrise = S(T.sunrise);
  o.lampSpot.intensity = mix(10, 4, sunrise);
  o.boardSpot.intensity = 7 * sstep(p, 0.2, 0.28) * (1 - sstep(p, 0.5, 0.58)) + 3 * sstep(p, 0.58, 0.7);
  o.sun.intensity = 2.2 * sunrise;
  o.coneMat.uniforms.uA.value = 0.06 * (1 - sunrise * 0.8);
  if (o.bulb) (o.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = mix(3, 1, sunrise);
  (ctx.scene.background as THREE.Color).setRGB(mix(0.055, 0.2, sunrise), mix(0.05, 0.11, sunrise), mix(0.07, 0.1, sunrise));
  if (ctx.scene.fog) (ctx.scene.fog as THREE.Fog).color.copy(ctx.scene.background as THREE.Color);

  /* steam */
  o.steam.forEach((s, i) => {
    const k = (time * 0.25 + i / o.steam.length) % 1;
    s.position.set(2.75 + Math.sin(time + i) * 0.08 * k, 0.6 + k * 1.1, -0.95 + Math.cos(time * 0.7 + i) * 0.05);
    s.scale.setScalar(0.18 + k * 0.5);
    (s.material as THREE.SpriteMaterial).opacity = 0.16 * Math.sin(k * Math.PI) * (1 - sunrise * 0.6);
  });

  /* papers: desk → swirl → board */
  const lift = S(T.lift), pinT = S(T.pin), read = seg(p, T.read[0], T.read[1]);
  o.sheets.forEach((s, i) => {
    const a = i / o.sheets.length * Math.PI * 2 + p * 2.4 + time * 0.06; // a slow, readable drift
    const rad2 = 1.55 + (i % 3) * 0.35;
    const swirl = P(0.3 + Math.cos(a) * rad2, 1.55 + (i % 4) * 0.38 + Math.sin(time * 0.7 + i) * 0.06, -0.4 + Math.sin(a) * rad2 * 0.55, Math.sin(a + i) * 0.16, a + Math.PI / 2 + Math.sin(time * 0.3 + i) * 0.12, Math.cos(a * 1.3) * 0.14, PS * 0.95);
    const [bx, by, br] = SLOTS[i];
    const pinned = P(bx, by, BOARD.z + 0.07 + i * 0.002, 0, 0, br, PS * 0.82);
    // stagger the arrival on the board
    const ti = clamp((pinT - i * 0.07) / (1 - 0.07 * 7));
    let pose = lerpPose(s.deskPose, swirl, lift);
    pose = lerpPose(pose, pinned, sstep(ti, 0, 1));
    if (i === DUP) { const out = sstep(p, 0.33, 0.37); pose.y -= out * 3.5; pose.rz += out * 1.2; pose.z += out * 0.8; }
    setPose(s.m, pose);
    s.m.visible = !(i === DUP && p > 0.37);
    // highlighters sweep the questions once pinned
    const hl = clamp(read * 1.4 - i * 0.06);
    const stamp = s.def.stamp ? { ...s.def.stamp, a: sstep(p, 0.29, 0.32) } : undefined;
    s.surf.set({ ...s.state, hl: Math.round(hl * 12) / 12, stamp });
    // pins pop in as each paper lands
    const pinPop = sstep(ti, 0.85, 1);
    const pin = o.paperPins[i];
    pin.position.set(bx, by + SH * PS * 0.82 * 0.42, BOARD.z + 0.12);
    pin.scale.setScalar(0.55 * pinPop + 0.0001);
    pin.visible = pinPop > 0.01 && !(i === DUP && p > 0.33);
  });

  /* board decorations fade/pop in during the board chapter */
  const boardOn = sstep(p, 0.2, 0.27);
  const popIn = (obj: THREE.Object3D, k: number, base = 1) => { obj.scale.setScalar(Math.max(0.0001, base * (k < 1 ? 1.15 * Math.sin(k * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) : 1))); obj.visible = k > 0.01; };
  o.stickies.forEach((s, i) => {
    const k = sstep(p, 0.21 + i * 0.012, 0.25 + i * 0.012);
    popIn(s.m, k);
    s.pin.position.set(s.def.x, s.def.y + 0.36, BOARD.z + 0.12);
    popIn(s.pin, k, 0.55);
  });
  o.polaroids.forEach((s, i) => {
    const k = sstep(p, 0.225 + i * 0.015, 0.265 + i * 0.015);
    popIn(s.m, k);
    s.pin.position.set(s.def.x, s.def.y + 0.45, BOARD.z + 0.12);
    popIn(s.pin, k, 0.55);
    s.tapes.forEach((t, j) => { t.position.set(s.def.x + (j ? 0.4 : -0.4), s.def.y - 0.5, BOARD.z + 0.075); t.rotation.z = (j ? -0.6 : 0.6) + s.def.r; popIn(t, k); });
  });
  const lt = S(T.letters);
  const span = TITLE.length * 0.235;
  o.letters.forEach((l) => {
    const k = clamp(lt * 1.6 - l.i * 0.03);
    l.m.position.set(-span / 2 + l.i * 0.235 + 0.12, BOARD.y + BOARD.h / 2 - 0.26 + l.dy * 0.6 + (1 - sstep(k, 0, 1)) * 0.6, BOARD.z + 0.08);
    l.m.rotation.z = l.rz + (1 - k) * 0.8;
    popIn(l.m, sstep(k, 0, 1));
  });
  const st = S(T.strings);
  o.strings.forEach((s, i) => { const k = clamp(st * 1.5 - i * 0.04); s.m.geometry.setDrawRange(0, Math.floor(s.total * k / 3) * 3); s.m.visible = k > 0.01 && boardOn > 0; });

  /* paper city */
  const cityUp = S(T.city), cityDown = S(T.cityDown);
  o.towers.forEach((t, i) => {
    const k = clamp(cityUp * 1.4 - i * 0.08);
    const up = k < 1 ? Math.sin(k * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1; // a little overshoot
    const h = Math.max(0.001, Math.min(up, 1.08) * (1 - cityDown));
    t.g.scale.set(1, h, 1);
    t.g.visible = h > 0.002;
  });
  o.suburb.scale.set(1, Math.max(0.001, sstep(p, 0.42, 0.48) * (1 - cityDown)), 1);
  o.suburb.visible = o.suburb.scale.y > 0.002;
  const cs = S(T.cityStr) * (1 - cityDown);
  o.cityStrings.forEach((s, i) => { const k = clamp(cs * 1.3 - i * 0.1); s.m.geometry.setDrawRange(0, Math.floor(s.total * k / 3) * 3); s.m.visible = k > 0.01; });

  /* scrapbook pages → book */
  const up = S(T.pagesUp), bind = S(T.bind), bookDown = S(T.bookDown);
  const bookPose = lerpPose(P(0.1, 2.55, 0.1, -0.12, -0.35 + Math.sin(time * 0.4) * 0.12, 0.04, 1), P(-0.55, 0.19, 0.55, -Math.PI / 2, 0, rad(14), 0.62), bookDown);
  if (bookDown < 1) bookPose.y += Math.sin(time * 1.1) * 0.05 * (1 - bookDown);
  o.pages.forEach((pg, i) => {
    const t = o.towers[i % o.towers.length];
    const from = P(t.def.x, 0.3, t.def.z, -Math.PI / 2, 0, 0, 0.2);
    const a = i / o.pages.length * Math.PI * 2 + time * 0.09 + p * 1.5;
    const orbit = P(0.1 + Math.cos(a) * 2.0, 2.55 + Math.sin(a * 2) * 0.35, 0.1 + Math.sin(a) * 1.1, -0.1, -a + Math.PI / 2, Math.sin(a) * 0.2, 0.62);
    let pose = lerpPose(from, orbit, up);
    pose = lerpPose(pose, { ...bookPose, s: 0.5 }, bind);
    setPose(pg.m, pose);
    pg.m.visible = up > 0.01 && bind < 0.98;
  });
  setPose(o.book, { ...bookPose, s: bookPose.s * sstep(p, 0.6, 0.64) });
  o.book.visible = p > 0.6;
  const stk = seg(p, T.stickers[0], T.stickers[1]);
  o.coverState.stickers.forEach((s, i) => { s.a = clamp(stk * 4 - i); });
  o.coverSurf.set(o.coverState);

  /* practice */
  const mo = S(T.mockOut);
  setPose(o.mock, lerpPose(P(-0.55, 0.22, 0.55, -Math.PI / 2, 0, rad(14), 0.3), P(0.55, 0.02, 0.35, -Math.PI / 2, 0, rad(-6), PS * 1.05), mo));
  o.mock.visible = mo > 0.01;
  const mk = seg(p, T.marking[0], T.marking[1]);
  const left = Math.round((1 - seg(p, 0.76, 0.9)) * 3600);
  const tm = `00:${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  o.mockSurf.set({ ...o.mockState, timer: tm, hl: Math.round(seg(p, 0.75, 0.8) * 6) / 6 });
  o.marksSurf.set({ n: Math.round(mk * 3 * 4) / 4, score: "17/20 (self-marked)", a: sstep(p, 0.85, 0.88) });

  /* phone flips to morning */
  if (sunrise > 0.5) o.phoneSurf.set({ ...o.phoneState, time: "06:58", notes: [{ app: "ALARM", text: "Exam in 2 h. You slept. Legend." }, { app: "VICE", text: "Plan done: graphs, sorts, trees, 1 mock." }] });
  else o.phoneSurf.set(o.phoneState);

  /* Kubo choreography */
  let kp: Pose; let mood: KuboMood; let look = { x: 0, y: 0 }; let hop = 0;
  const onBooks = P(-1.2, 0.51, -0.62, 0, rad(28), 0, 0.62);
  const deskC = P(-0.2, 0.0, 0.55, 0, rad(20), 0, 0.62);
  const atBoard = P(2.85, 2.25, -1.85, 0, rad(-35), 0, 0.6);
  const onTower = P(TOPICS[0].x, TOPICS[0].h + 0.02, TOPICS[0].z, 0, rad(30), 0, 0.5);
  const lookUp = P(1.7, 0.0, 0.9, 0, rad(-25), 0, 0.62);
  const marking = P(-0.8, 0.3, 0.2, 0, rad(50), 0, 0.42);
  const onBook = P(-0.55, 0.42, 0.55, 0, rad(25), 0, 0.62);
  const kHop = (a: number, b: number) => { const k = seg(p, a, b); hop = Math.max(hop, k > 0 && k < 1 ? k : 0); return sstep(p, a, b); };
  if (p < 0.1) { kp = lerpPose(onBooks, deskC, kHop(0.085, 0.1)); mood = p < 0.035 ? "sleepy" : p < 0.085 ? "wow" : "happy"; look = { x: 0.3, y: 0.2 }; }
  else if (p < 0.22) { kp = deskC; mood = "wave"; look = { x: Math.sin(time * 2) * 0.6, y: 0.6 }; }
  else if (p < 0.38) { const f = sstep(p, 0.215, 0.26); kp = lerpPose(deskC, atBoard, f); kp.y += Math.sin(f * Math.PI) * 0.8; mood = f < 0.98 ? "fly" : "study"; look = { x: -0.7, y: 0.1 }; if (f >= 0.98) { kp.y += Math.sin(time * 1.6) * 0.05; mood = "fly"; } }
  else if (p < 0.53) { const f = sstep(p, 0.39, 0.45); kp = lerpPose(atBoard, onTower, f); kp.y += Math.sin(f * Math.PI) * 1.2; kp.s = mix(0.6, 0.5, f) * (1 - sstep(p, 0.5, 0.53) * 0); mood = f < 0.95 ? "fly" : p > 0.47 ? "cheer" : "think"; look = { x: 0.2, y: -0.5 }; }
  else if (p < 0.7) { const f = sstep(p, 0.53, 0.58); kp = lerpPose(onTower, lookUp, f); kp.y = mix(onTower.y, 0, sstep(f, 0.5, 1)) + Math.sin(f * Math.PI) * 0.6; mood = f < 0.95 ? "fly" : p < 0.64 ? "wow" : "happy"; look = { x: -0.4, y: 0.9 }; }
  else if (p < 0.88) { kp = lerpPose(lookUp, marking, kHop(0.72, 0.76)); mood = p > 0.76 ? "study" : "happy"; look = { x: -0.6, y: -0.6 }; }
  else { kp = lerpPose(marking, onBook, kHop(0.88, 0.93)); mood = p > 0.93 ? "cheer" : "happy"; look = { x: 0.3, y: 0.3 }; }
  // laptop chapter: Kubo hops down and types away next to the laptop
  const atLaptop = P(2.2, 0, -0.72, 0, rad(-78), 0, 0.5);
  const inLap = sstep(P0, LAP[0] - 0.01, LAP[0] + 0.02) * (1 - sstep(P0, LAP[1] - 0.015, LAP[1] + 0.015));
  if (inLap > 0.001) { kp = lerpPose(kp, atLaptop, inLap); kp.y += Math.sin(inLap * Math.PI) * 0.6 * (inLap < 0.99 ? 1 : 0); if (inLap > 0.6) { mood = "study"; look = { x: 0.8, y: -0.2 }; } }
  // a click on Kubo makes it hop
  const pk = (time - o.poke.at) / 0.6;
  if (pk >= 0 && pk < 1) hop = Math.max(hop, pk);
  setPose(o.kubo.root, kp);
  o.kubo.root.rotation.y += Math.sin(time * 0.6) * 0.06;
  o.kubo.update(dt, time, mood, look, hop);
  o.kuboFill.position.set(kp.x + 0.8, kp.y + 0.9, kp.z + 1.0);

  // publish Kubo's head on screen for the HTML speech bubble
  const v = o.kubo.head.clone().project(camera);
  ctx.hud.kx = (v.x * 0.5 + 0.5) * ctx.W;
  ctx.hud.ky = (-v.y * 0.5 + 0.5) * ctx.H;
  ctx.hud.kv = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 ? 1 : 0;

  if (o.extras) { try { updateExtras(o.extras, P0, time, sunrise, lap); } catch { /* a detail failing must not stop the film */ } }

  /* dust drifts */
  o.dust.rotation.y = Math.sin(time * 0.05) * 0.2;
  o.dust.position.y = Math.sin(time * 0.3) * 0.05;
}

/* ------------------------------------------------------------------ entry */
export async function createScene(canvas: HTMLCanvasElement, opts: { light: boolean; reduced: boolean; rtl?: boolean; safe?: boolean; onProgress?: (k: number) => void }): Promise<Film> {
  const safe = !!opts.safe;
  const prog = opts.onProgress ?? (() => {});
  await Promise.all([initPaperFonts(), initCollageFonts(), initExtraFonts()]);
  prog(0.15);
  const A = await loadAssets((k) => prog(0.15 + k * 0.55));
  let objs: Objs | null = null;
  let fctx: FilmCtx | null = null;
  const film = await createFilm(canvas, {
    keys: KEYS, light: opts.light, reduced: opts.reduced, rtl: opts.rtl,
    onProgress: (k) => prog(0.7 + k * 0.3),
    background: "#0e0d12",
    sky: false,
    shadows: !safe && !opts.light,
    exposure: 0.95,
    bloom: safe || opts.light ? null : { strength: 0.38, radius: 0.5, threshold: 0.95 },
    grain: safe || opts.light ? 0 : 0.04,
    build: (ctx) => { fctx = ctx; objs = build(ctx, A, safe); return objs; },
    update: (ctx, o) => update(ctx, o),
  });
  try { attachPicking(film, () => objs, () => fctx); } catch (e) { console.warn("click layer off", e); }
  return film;
}

/* ------------------------------------------------------------------ hover + click on things in the room */
const KUBO_LINES = ["Hoo! That tickles.", "I'm reading, I promise.", "Coffee? No, I'm an owl.", "Ask me about Dijkstra.", "142 questions. I counted.", "Psst: click the papers."];
function attachPicking(film: Film, getObjs: () => Objs | null, getCtx: () => FilmCtx | null) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered: THREE.Object3D | null = null;
  let last = 0;
  const visible = (o: THREE.Object3D) => { for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible) return false; return true; };
  const glow = (obj: THREE.Object3D | null, on: boolean) => {
    obj?.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((mm) => {
        const q = mm as THREE.MeshStandardMaterial;
        if (!q.emissive) return;
        if (!q.userData.glow0) q.userData.glow0 = { c: q.emissive.clone(), i: q.emissiveIntensity };
        const g0 = q.userData.glow0 as { c: THREE.Color; i: number };
        if (on) { const dark = g0.c.r + g0.c.g + g0.c.b < 0.01; q.emissive.set(dark ? "#ffe7b0" : g0.c); q.emissiveIntensity = dark ? 0.08 : g0.i * 1.5; } else { q.emissive.copy(g0.c); q.emissiveIntensity = g0.i; }
      });
    });
  };
  const hit = (e: PointerEvent | MouseEvent) => {
    const o = getObjs();
    const t = e.target as Element | null;
    if (!o || !getCtx() || t?.closest?.("a, button, .film-after, .mh, .film-pick, input, select, textarea")) return null;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, film.camera);
    const targets: THREE.Object3D[] = [o.kubo.root, ...o.pickables.map((p) => p.obj)].filter(visible);
    const hits = ray.intersectObjects(targets, true).filter((h) => visible(h.object));
    if (!hits.length) return null;
    let x: THREE.Object3D | null = hits[0].object;
    while (x && x !== o.kubo.root && !o.pickables.some((p) => p.obj === x)) x = x.parent;
    return x;
  };
  const onMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - last < 40) return;
    last = now;
    const h = hit(e);
    if (h === hovered) return;
    const o = getObjs();
    if (hovered && hovered !== o?.kubo.root) glow(hovered, false);
    hovered = h;
    if (hovered && hovered !== o?.kubo.root) glow(hovered, true);
    document.documentElement.classList.toggle("film-hover", !!hovered);
  };
  const onClick = (e: MouseEvent) => {
    const o = getObjs(); const ctx = getCtx();
    const h = hit(e);
    if (!o || !ctx) return;
    if (!h) { film.bus.onPick?.(null); return; }
    if (h === o.kubo.root) { o.poke.at = ctx.time; film.bus.onKubo?.(KUBO_LINES[Math.floor(Math.random() * KUBO_LINES.length)]); return; }
    const p = o.pickables.find((q) => q.obj === h);
    if (p) film.bus.onPick?.({ ...p.info, x: e.clientX, y: e.clientY });
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("click", onClick);
  const prev = film.dispose.bind(film);
  film.dispose = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("click", onClick); document.documentElement.classList.remove("film-hover"); prev(); };
}
