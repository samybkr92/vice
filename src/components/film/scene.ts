/**
 * The Study Grid film. One continuous object carries the viewer: a pile of papers that fans out,
 * is read question by question, recedes while the "terrain of the exam" rises where topics are examined,
 * converges into a book, and releases a mock exam.
 */
import * as THREE from "three";
import { createFilm, follow as _follow, mix, seg, slab, sstep, type FilmCtx, type Film } from "./engine";
import { glowTexture, surface } from "./canvasUi";
import { drawChip, drawCover, drawPaper, type Block, type ChipState, type PaperState } from "./papers";
import { createGround } from "./sky";
import { KEYS } from "./shots";

void _follow;

const SW = 2.1, SH = 2.97, SD = 0.035;
const ACCENT = "#ff5a36";
const rad = THREE.MathUtils.degToRad;

type SheetDef = { kind: PaperState["kind"]; title: string; sub: string; year?: string; footer: string; blocks: Block[]; stamp?: PaperState["stamp"] };
const SHEETS: SheetDef[] = [
  { kind: "course", title: "Graphes et parcours", sub: "Chapitre 2 · 48 pages", footer: "cours-graphes.pdf", blocks: [{ label: "Définition", text: "Un graphe est un couple (S, A) où S est un ensemble de sommets…" }, { label: "Propriété", text: "La somme des degrés est égale à deux fois le nombre d'arêtes." }, { label: "Algorithme", text: "Le parcours en largeur explore les sommets par niveaux…" }] },
  { kind: "td", title: "TD n°1", sub: "Algorithmes de tri · 2023/2024", year: "2023", footer: "TD1-tri.pdf", blocks: [{ label: "Exercice 1", text: "Dérouler le tri par insertion sur [5, 2, 9, 1, 6]." }, { label: "Exercice 2", text: "Écrire un tri fusion et calculer sa complexité." }, { label: "Exercice 3", text: "Montrer que le tri par insertion est stable." }] },
  { kind: "td", title: "TD n°2", sub: "Graphes et parcours · 2023/2024", year: "2023", footer: "TD2-graphes.pdf", blocks: [{ label: "Exercice 1", text: "Calculer le degré de chaque sommet du graphe." }, { label: "Exercice 2", text: "Dérouler le parcours en largeur depuis le sommet A." }, { label: "Exercice 3", text: "Appliquer l'algorithme de Dijkstra depuis S." }, { label: "Exercice 4", text: "Écrire un parcours en profondeur récursif." }] },
  { kind: "td", title: "TD n°2", sub: "Graphes et parcours · copie", year: "2023", footer: "copie de TD2.pdf", blocks: [{ label: "Exercice 1", text: "Calculer le degré de chaque sommet du graphe." }, { label: "Exercice 2", text: "Dérouler le parcours en largeur depuis le sommet A." }, { label: "Exercice 3", text: "Appliquer l'algorithme de Dijkstra depuis S." }], stamp: { text: "DUPLICATE", color: "#b8321c", a: 0 } },
  { kind: "interro", title: "Interrogation n°1", sub: "Durée : 30 min", year: "2023", footer: "interro-2023.pdf", blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri par insertion sur [4, 7, 1, 3]." }, { label: "Exercice 2", marks: "5 pts", text: "Degré de chaque sommet (matrice d'adjacence)." }] },
  { kind: "exam", title: "Examen final", sub: "Durée : 1h30 · documents non autorisés", year: "2021/22", footer: "examen-2022.pdf", blocks: [{ label: "Exercice 1", marks: "4 pts", text: "Questions de cours : définir un tri stable." }, { label: "Exercice 2", marks: "8 pts", text: "Appliquer Dijkstra depuis le sommet A." }, { label: "Exercice 3", marks: "8 pts", text: "Parcours en largeur puis en profondeur." }] },
  { kind: "correction", title: "Corrigé type", sub: "Examen final 2022/2023", year: "2022/23", footer: "corrige-examen-2023.pdf", blocks: [{ label: "Exercice 1", text: "Le tri fusion divise [8, 3, 5] et [1, 9, 2]…" }, { label: "Exercice 2", text: "Arbre couvrant minimal de poids 14 (Kruskal)." }, { label: "Exercice 3", text: "Distances depuis le sommet 1 : 0, 2, 5, 6, 9, 11." }] },
  { kind: "exam", title: "Examen final", sub: "Durée : 1h30 · documents non autorisés", year: "2022/23", footer: "examen-2023.pdf", blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri fusion sur [8, 3, 5, 1, 9, 2]." }, { label: "Exercice 2", marks: "7 pts", text: "Calculer un arbre couvrant minimal du graphe." }, { label: "Exercice 3", marks: "8 pts", text: "Appliquer Dijkstra depuis le sommet 1." }] },
];
const HERO = SHEETS.length - 1;
const DUP = 3;

interface Pose { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }
const pile = (i: number): Pose => ({ x: Math.sin(i * 2.1) * 0.035, y: 1.6 + Math.cos(i * 1.7) * 0.02, z: -0.07 * (HERO - i), rx: -0.05, ry: -0.4, rz: Math.sin(i * 1.3) * 0.02, s: 1 });
const fan = (i: number): Pose => { const d = i - 3.5; return { x: d * 0.5, y: 1.72 + Math.cos(d * 0.5) * 0.08, z: -Math.abs(d) * 0.2 + i * 0.012, rx: -0.03, ry: -d * 0.1 - 0.12, rz: d * 0.018, s: 0.7 }; };
const wall = (i: number): Pose => ({ x: ((i % 4) - 1.5) * 1.3, y: 3.6 - Math.floor(i / 4) * 1.5, z: -6.4, rx: 0, ry: 0, rz: 0, s: 0.52 });
const flat = (i: number): Pose => ({ x: Math.sin(i * 2.3) * 0.018, y: 0.05 + SD * i, z: Math.cos(i * 1.9) * 0.018, rx: -Math.PI / 2, ry: 0, rz: Math.sin(i * 1.1) * 0.012, s: 1 });
const lerpPose = (a: Pose, b: Pose, t: number): Pose => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), rx: mix(a.rx, b.rx, t), ry: mix(a.ry, b.ry, t), rz: mix(a.rz, b.rz, t), s: mix(a.s, b.s, t) });

const PAPER_DIM = (i: number): [number, number] => (i === HERO ? [1024, 1448] : [768, 1086]);

export async function createScene(canvas: HTMLCanvasElement, opts: { light: boolean; reduced: boolean; rtl?: boolean; onProgress?: (k: number) => void }): Promise<Film> {
  return createFilm(canvas, {
    keys: KEYS, light: opts.light, reduced: opts.reduced, rtl: opts.rtl, onProgress: opts.onProgress,
    fonts: ['700 32px "Inter"', '500 20px "Inter"'],
    background: "#07080a",
    bloom: { strength: 0.55, radius: 0.5, threshold: 1.1 },
    build: (ctx) => build(ctx),
    update: (ctx, o) => update(ctx, o),
  });
}

function build(ctx: FilmCtx) {
  const { scene, overlay, renderer, light } = ctx;

  /* ---- ground that grows contours around the examined topics ---- */
  const ground = createGround();
  ground.mesh.position.y = 0;
  scene.add(ground.mesh);

  /* ---- papers ---- */
  const paperMat = new THREE.MeshStandardMaterial({ color: "#d9d3c4", roughness: 0.95, metalness: 0 });
  const sheets = SHEETS.map((def, i) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(slab(SW, SH, SD, 0.04), paperMat);
    g.add(body);
    const [tw, th] = PAPER_DIM(i);
    const state: PaperState = { kind: def.kind, title: def.title, sub: def.sub, year: def.year, blocks: def.blocks, hl: 0, stamp: def.stamp, footer: def.footer };
    const surf = surface<PaperState>(tw, th, renderer, drawPaper, 20);
    surf.set(state, true);
    const mat = new THREE.MeshBasicMaterial({ map: surf.tex, transparent: true, color: new THREE.Color(0.92, 0.92, 0.92) });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.02, SH - 0.02), mat);
    face.position.z = SD / 2 + 0.0015;
    g.add(face);
    // the back is plain paper; a second plane would only cost fill rate
    scene.add(g);
    return { g, mat, surf, state, def };
  });

  /* ---- mock exam (generated) ---- */
  const mockState: PaperState = {
    kind: "generated", title: "Mock exam 3", sub: "Generated practice · modelled on your papers", footer: "generated · not a teacher-authored paper", hl: 0, timer: "01:30:00",
    blocks: [{ label: "Exercice 1", marks: "5 pts", text: "Dérouler le tri fusion sur [7, 2, 9, 4, 1, 8]." }, { label: "Exercice 2", marks: "7 pts", text: "Arbre couvrant minimal (Prim) depuis le sommet 1." }, { label: "Exercice 3", marks: "8 pts", text: "Dijkstra depuis S, avec arêtes pondérées." }],
    stamp: { text: "GENERATED", color: "#3a63c9", a: 0.5 },
  };
  const mockSurf = surface<PaperState>(1024, 1448, renderer, drawPaper, 10);
  mockSurf.set(mockState, true);
  const mock = new THREE.Group();
  mock.add(new THREE.Mesh(slab(SW, SH, SD, 0.04), paperMat));
  const mockFace = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.02, SH - 0.02), new THREE.MeshBasicMaterial({ map: mockSurf.tex, transparent: true, color: new THREE.Color(0.92, 0.92, 0.92) }));
  mockFace.position.z = SD / 2 + 0.0015;
  mock.add(mockFace);
  scene.add(mock);

  /* ---- guide cover (the book) ---- */
  const coverSurf = surface(1024, 1448, renderer, (g, w, h, s: { v: number }) => { void s; drawCover(g, w, h, { title: "Algorithmique", sub: "Study guide · evidence-based · v1", chips: ["Detailed", "EN + عربى"], check: "12 of 12 checks" }); }, 5);
  coverSurf.set({ v: 1 }, true);
  const cover = new THREE.Group();
  const coverBody = new THREE.Mesh(slab(SW + 0.1, SH + 0.1, 0.07, 0.05), new THREE.MeshStandardMaterial({ color: "#c93a1f", roughness: 0.55, metalness: 0.1 }));
  cover.add(coverBody);
  const coverFace = new THREE.Mesh(new THREE.PlaneGeometry(SW + 0.09, SH + 0.09), new THREE.MeshBasicMaterial({ map: coverSurf.tex }));
  coverFace.position.z = 0.0355;
  cover.add(coverFace);
  scene.add(cover);

  /* ---- priority columns ---- */
  const colDefs = [
    { x: -1.9, h: 3.3, pct: "52%", name: "Chapter A", tag: "MUST-MASTER", color: ACCENT, em: 1.9 },
    { x: 0, h: 1.9, pct: "31%", name: "Chapter B", tag: "HIGH PROBABILITY", color: "#ffb347", em: 1.2 },
    { x: 1.9, h: 0.7, pct: "17%", name: "Chapter C", tag: "LOW YIELD", color: "#8a929c", em: 0.5 },
  ];
  const columns = colDefs.map((c) => {
    const mat = new THREE.MeshStandardMaterial({ color: "#14161a", roughness: 0.4, metalness: 0.2, emissive: new THREE.Color(c.color), emissiveIntensity: c.em * 0.55 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1, 1.05), mat);
    mesh.position.set(c.x, 0, 0);
    scene.add(mesh);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.07, 0.04, 1.07), new THREE.MeshBasicMaterial({ color: new THREE.Color(c.color).multiplyScalar(1.5), toneMapped: false }));
    scene.add(top);
    const lab = surface<ChipState>(640, 200, renderer, drawChip, 5);
    lab.set({ text: c.name, big: c.pct, sub: c.tag, accent: c.color }, true);
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.72), new THREE.MeshBasicMaterial({ map: lab.tex, transparent: true, opacity: 0, depthTest: false }));
    lm.renderOrder = 5;
    overlay.add(lm);
    return { mesh, top, mat, lm, def: c };
  });

  /* ---- floating chips (overlay: always crisp, never occluded) ---- */
  const mkChip = (state: ChipState, w: number, h = 0.52) => {
    const s = surface<ChipState>(Math.round(w * 280), Math.round(h * 280), renderer, drawChip, 5);
    s.set(state, true);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: s.tex, transparent: true, opacity: 0, depthTest: false }));
    m.renderOrder = 6;
    overlay.add(m);
    return m;
  };
  const counter = surface<ChipState>(900, 260, renderer, drawChip, 12);
  counter.set({ text: "questions read", big: "0 / 15", sub: "SOURCE · PAGE · MARKS · FORMAT", accent: ACCENT }, true);
  const counterMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.9), new THREE.MeshBasicMaterial({ map: counter.tex, transparent: true, opacity: 0, depthTest: false }));
  counterMesh.renderOrder = 6;
  overlay.add(counterMesh);

  const settingChips = [
    { m: mkChip({ text: "Detailed", sub: "SIZE", accent: ACCENT }, 1.55), ang: 0.25, y: 2.0 },
    { m: mkChip({ text: "Night before", sub: "SIZE", accent: "#ffb347" }, 2.0), ang: 1.15, y: 2.65 },
    { m: mkChip({ text: "EN · FR · عربى", sub: "LANGUAGE", accent: "#5fd4ff" }, 2.2), ang: 2.1, y: 1.7 },
    { m: mkChip({ text: "Live preview", sub: "EVERY SETTING", accent: "#8fe388" }, 2.0), ang: 3.0, y: 2.4 },
  ];
  const mockChips = [
    mkChip({ text: "Timed · self-marked", sub: "PRACTICE", accent: "#ffd9cf" }, 2.3),
    mkChip({ text: "Generated", sub: "NEVER PASSED OFF AS YOURS", accent: "#7aa2ff" }, 2.9),
  ];

  /* ---- scanner beam ---- */
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(0.05, 3.7),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(ACCENT).multiplyScalar(2.6), transparent: true, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  scene.add(beam);
  const beamGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(ACCENT), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  beamGlow.scale.set(0.9, 4.2, 1);
  scene.add(beamGlow);

  /* ---- dust ---- */
  const N = light ? 70 : 170;
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: N * 3 }, (_, k) => (k % 3 === 0 ? (Math.random() - 0.5) * 22 : k % 3 === 1 ? Math.random() * 7 : (Math.random() - 0.5) * 16))), 3)),
    new THREE.PointsMaterial({ map: glowTexture(), size: 0.09, color: "#ffb9a6", transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
  );
  scene.add(dust);

  return { sheets, mock, mockSurf, mockState, cover, columns, ground, counter, counterMesh, settingChips, mockChips, beam, beamGlow, dust };
}

type Objs = ReturnType<typeof build>;
const _q = new THREE.Euler();

function setPose(g: THREE.Object3D, p: Pose) {
  g.position.set(p.x, p.y, p.z);
  _q.set(p.rx, p.ry, p.rz, "YXZ");
  g.quaternion.setFromEuler(_q);
  g.scale.setScalar(p.s);
}

function update(ctx: FilmCtx, o: Objs) {
  const { p, time, camera, idle } = ctx;

  /* sheet poses: pile -> fan -> wall -> flat stack */
  const tFan = sstep(p, 0.075, 0.165);
  const tWall = sstep(p, 0.435, 0.52);
  const tFlat = sstep(p, 0.635, 0.735);
  const read = seg(p, 0.3, 0.42);
  const dupOut = sstep(p, 0.4, 0.46);
  o.sheets.forEach((s, i) => {
    let pose = lerpPose(pile(i), fan(i), tFan);
    pose = lerpPose(pose, wall(i), tWall);
    pose = lerpPose(pose, flat(i), tFlat);
    if (i === HERO && idle > 0) { pose.y += Math.sin(time * 0.9) * 0.05 * idle; pose.ry += Math.sin(time * 0.5) * 0.06 * idle; }
    // the duplicate slips out of the fan while the others are read
    if (i === DUP) { pose.y -= dupOut * 1.4; pose.z += dupOut * 0.6; }
    setPose(s.g, pose);
    s.g.visible = !(i === DUP && dupOut > 0.98) && !(tFlat > 0.99 && p > 0.8 && false);
    // highlight: sweeping across the fan left to right
    const x0 = i / SHEETS.length;
    const hl = i === DUP ? 0 : Math.max(0, Math.min(1, (read - x0 * 0.78) / 0.22));
    const stamp = s.def.stamp ? { ...s.def.stamp, a: sstep(p, 0.14, 0.2) * (1 - dupOut) } : undefined;
    s.surf.set({ ...s.state, hl: Math.round(hl * 12) / 12, stamp }, false);
  });

  /* scanner */
  const beamOn = sstep(p, 0.285, 0.31) * (1 - sstep(p, 0.415, 0.44));
  const bx = mix(-3.6, 3.6, read);
  o.beam.position.set(bx, 1.8, 0.5);
  (o.beam.material as THREE.MeshBasicMaterial).opacity = beamOn * 0.8;
  o.beamGlow.position.set(bx, 1.8, 0.4);
  (o.beamGlow.material as THREE.SpriteMaterial).opacity = beamOn * 0.24;
  o.beam.visible = o.beamGlow.visible = beamOn > 0.01;

  /* counter chip */
  const cOn = sstep(p, 0.29, 0.325) * (1 - sstep(p, 0.435, 0.47));
  const n = Math.min(15, Math.round(read * 15));
  o.counter.set({ text: "questions read", big: `${n} / 15`, sub: "SOURCE · PAGE · MARKS · FORMAT", accent: ACCENT });
  (o.counterMesh.material as THREE.MeshBasicMaterial).opacity = cOn;
  o.counterMesh.position.set(0.5, 3.75, 0.8);
  o.counterMesh.quaternion.copy(camera.quaternion);
  o.counterMesh.visible = cOn > 0.01;

  /* terrain + priority columns */
  const gFade = sstep(p, 0.45, 0.53) * (1 - sstep(p, 0.74, 0.8) * 0.0);
  o.ground.mat.uniforms.uFade.value = gFade;
  const rise = sstep(p, 0.5, 0.6) * (1 - sstep(p, 0.63, 0.7));
  o.ground.mat.uniforms.uRise.value = rise;
  o.columns.forEach((c, i) => {
    const t = Math.max(0, sstep(p, 0.5 + i * 0.022, 0.585 + i * 0.022)) * (1 - sstep(p, 0.63, 0.7));
    const h = Math.max(0.001, c.def.h * t);
    c.mesh.scale.y = h;
    c.mesh.position.y = h / 2;
    c.top.position.set(c.def.x, h + 0.02, 0);
    c.mesh.visible = c.top.visible = t > 0.002;
    const lt = sstep(p, 0.565 + i * 0.012, 0.6 + i * 0.012) * (1 - sstep(p, 0.625, 0.655));
    (c.lm.material as THREE.MeshBasicMaterial).opacity = lt;
    c.lm.position.set(c.def.x, h + 0.9, 0.2);
    c.lm.quaternion.copy(camera.quaternion);
    c.lm.visible = lt > 0.01;
  });
  o.ground.mat.uniforms.uPk.value.forEach((v: THREE.Vector3, i: number) => v.set(o.columns[i].def.x, 0, o.columns[i].def.h));

  /* the book: cover drops on the stack */
  const coverT = sstep(p, 0.725, 0.775);
  const stackTop = 0.05 + SD * (SHEETS.length - 1) + SD / 2 + 0.05;
  o.cover.position.set(0, stackTop + (1 - coverT) * 1.6, 0);
  o.cover.rotation.set(-Math.PI / 2, 0, 0.012);
  o.cover.visible = coverT > 0.002;
  o.cover.rotation.z += Math.sin(time * 0.35) * 0.004;

  /* setting chips orbit the book */
  const chipOn = sstep(p, 0.745, 0.785) * (1 - sstep(p, 0.815, 0.845));
  o.settingChips.forEach((c, i) => {
    const a = c.ang + time * 0.12;
    c.m.position.set(Math.cos(a) * 2.45, c.y + Math.sin(time * 0.8 + i) * 0.05, Math.sin(a) * 1.5);
    c.m.quaternion.copy(camera.quaternion);
    (c.m.material as THREE.MeshBasicMaterial).opacity = chipOn;
    c.m.visible = chipOn > 0.01;
  });

  /* mock exam rises from the book */
  const mt = sstep(p, 0.825, 0.9);
  const from: Pose = { x: 0, y: stackTop + 0.06, z: 0, rx: -Math.PI / 2, ry: 0, rz: 0, s: 0.98 };
  const to: Pose = { x: 1.05, y: 2.2, z: 0.3, rx: -0.04, ry: -0.3, rz: 0.01, s: 0.92 };
  const mp = lerpPose(from, to, mt);
  mp.y += Math.sin(time * 0.9) * 0.04 * mt;
  setPose(o.mock, mp);
  o.mock.visible = mt > 0.002;
  const left = Math.round((1 - seg(p, 0.87, 0.96)) * 5400);
  const tm = `${String(Math.floor(left / 3600)).padStart(2, "0")}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  o.mockSurf.set({ ...o.mockState, timer: tm, hl: Math.round(seg(p, 0.9, 0.95) * 6) / 6 });
  o.mockChips.forEach((c, i) => {
    const t = sstep(p, 0.88 + i * 0.02, 0.92 + i * 0.02);
    (c.material as THREE.MeshBasicMaterial).opacity = t;
    c.position.set(1.15 + i * 0.25, 0.55 - i * 0.42, 1.9);
    c.scale.setScalar(0.62);
    c.quaternion.copy(camera.quaternion);
    c.visible = t > 0.01;
  });

  /* world */
  o.dust.rotation.y = time * 0.01;
  o.dust.position.y = Math.sin(time * 0.2) * 0.1;
}
