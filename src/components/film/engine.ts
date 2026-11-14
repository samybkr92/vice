/**
 * Scroll-film engine (three.js), adapted from the cinematic-scroll-film skill.
 * Two passes: `scene` goes through the composer (MSAA + bloom); `overlay` is drawn on top without bloom
 * so product UI textures stay razor sharp. Everything visual is a pure function of progress p, time and pointer.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createSky } from "./sky";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const sstep = (p: number, a: number, b: number) => smooth(seg(p, a, b));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const V = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);

/** [progress, camera xyz, target xyz, horizontal view offset as a fraction of width (negative pushes the subject right)] */
export type CameraKey = [number, [number, number, number], [number, number, number], number];

export interface FilmState { p: number; pt: number; mx: number; my: number }
export interface FilmCtx {
  scene: THREE.Scene;
  overlay: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  envTex: THREE.Texture;
  light: boolean;
  rtl: boolean;
  reduced: boolean;
  state: FilmState;
  p: number;
  dt: number;
  time: number;
  idle: number;
  tall: boolean;
  /** 0..1: how far the camera is pulled back for portrait screens (for scale-sensitive effects) */
  focus: THREE.Vector3;
  /** Values the scene publishes for the HTML layer each frame (e.g. a mascot's screen position). */
  hud: Record<string, number>;
  bus: FilmBus;
  W: number;
  H: number;
}
export interface FilmOptions<T> {
  keys: CameraKey[];
  build: (ctx: FilmCtx) => Promise<T> | T;
  update: (ctx: FilmCtx, objs: T) => void;
  light?: boolean;
  rtl?: boolean;
  reduced?: boolean;
  fonts?: string[];
  onProgress?: (k: number) => void;
  background?: string;
  bloom?: { strength: number; radius: number; threshold: number } | null;
  /** "flat": no tone mapping (illustration look); default filmic. */
  look?: "filmic" | "flat";
  /** false: no procedural sky dome (the scene brings its own room). */
  sky?: boolean;
  shadows?: boolean;
  exposure?: number;
  /** depth of field focused on the camera target (skipped on light devices) */
  dof?: { aperture: number; maxblur: number } | null;
  /** film grain + vignette strength (0 = off) */
  grain?: number;
}
/** Something the viewer clicked in the 3D world. */
export interface Pick { kind: string; title: string; sub?: string; body?: string[]; tag?: string; x: number; y: number }
export interface FilmBus { onPick: ((p: Pick | null) => void) | null; onKubo: ((line: string) => void) | null }
export interface Film {
  state: FilmState;
  camera: THREE.PerspectiveCamera;
  start(): void;
  stop(): void;
  resize(): void;
  setVisible(v: boolean): void;
  renderOnce(): void;
  dispose(): void;
  hud: Record<string, number>;
  bus: FilmBus;
  cleanup?: () => void;
}

export async function createFilm<T>(canvas: HTMLCanvasElement, o: FilmOptions<T>): Promise<Film> {
  const { keys, build, update, light = false, rtl = false, reduced = false, fonts = [], onProgress = () => {}, background = "#07080a" } = o;
  const bloomOpts = o.bloom === null ? null : (o.bloom ?? { strength: 0.5, radius: 0.55, threshold: 0.9 });
  await Promise.all(fonts.map((f) => document.fonts.load(f).catch(() => {})));
  onProgress(0.25);

  // Safari can refuse some attribute combinations on a given canvas: try a few before giving up
  const tries: WebGLContextAttributes[] = [
    { antialias: !light, alpha: false, depth: true, stencil: false, powerPreference: "high-performance" },
    { antialias: !light, alpha: false, depth: true, stencil: false },
    { antialias: false, alpha: false },
    {},
  ];
  let gl: WebGL2RenderingContext | null = null;
  for (const t of tries) { gl = canvas.getContext("webgl2", t) as WebGL2RenderingContext | null; if (gl) break; }
  if (!gl) throw new Error("webgl2 context unavailable on this canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: !light, alpha: false });
  renderer.setClearColor(background, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = o.look === "flat" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure ?? 1.0;
  if (o.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(background, 12, 38);
  const overlay = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const flat = o.look === "flat";
  scene.add(new THREE.HemisphereLight(flat ? "#ffffff" : "#d9d4ca", flat ? "#ffd9b8" : "#08090b", flat ? 1.6 : 0.5));
  const key = new THREE.DirectionalLight("#fff4e6", flat ? 1.6 : 1.35);
  key.position.set(-4, 9, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(flat ? "#b9a6ff" : "#ff6a45", flat ? 0.6 : 1.1);
  rim.position.set(5, 3, -6);
  scene.add(rim);

  const sky = o.sky === false ? null : createSky({ light, playful: o.look === "flat" });
  if (sky) scene.add(sky.mesh);

  const state: FilmState = { p: 0, pt: 0, mx: 0, my: 0 };
  const focus = new THREE.Vector3();
  const ctx: FilmCtx = { scene, overlay, camera, renderer, envTex, light, rtl, reduced, state, p: 0, dt: 0, time: 0, idle: 1, tall: false, focus, hud: {}, bus: { onPick: null, onKubo: null }, W: 1, H: 1 };
  const objs = await build(ctx);
  onProgress(0.8);

  // the composer renders off-screen where canvas antialias does not apply: give it an MSAA target
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = bloomOpts ? new UnrealBloomPass(new THREE.Vector2(1, 1), bloomOpts.strength, bloomOpts.radius, bloomOpts.threshold) : null;
  if (bloom) composer.addPass(bloom);
  const bokeh = o.dof && !light ? new BokehPass(scene, camera, { focus: 5, aperture: o.dof.aperture, maxblur: o.dof.maxblur }) : null;
  if (bokeh) composer.addPass(bokeh);
  composer.addPass(new OutputPass());
  // film grain + vignette, after tone mapping (cheap, one full-screen pass)
  const grainPass = o.grain ? new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uG: { value: o.grain } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT; uniform float uG; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        float n = h(vUv * 1000.0 + uT) - 0.5;
        float v = smoothstep(1.15, 0.35, length(vUv - 0.5) * 1.35);
        c.rgb = c.rgb * mix(0.72, 1.0, v) + n * uG;
        gl_FragColor = c; }`,
  }) : null;
  if (grainPass) composer.addPass(grainPass);

  const posCurve = new THREE.CatmullRomCurve3(keys.map((k) => V(k[1])), false, "centripetal");
  const tgtCurve = new THREE.CatmullRomCurve3(keys.map((k) => V(k[2])), false, "centripetal");
  const pos = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  function camAt(p: number) {
    let i = 0;
    while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
    const k = seg(p, keys[i][0], keys[i + 1][0]);
    const t = mix(k, easeSine(k), 0.55); // a gentle settle at each key, never a full stop
    const u = (i + t) / (keys.length - 1);
    posCurve.getPoint(u, pos);
    tgtCurve.getPoint(u, tgt);
    return mix(keys[i][3], keys[i + 1][3], t);
  }

  const sm = { x: 0, y: 0 };
  let W = 1, H = 1, tall = false, raf = 0, running = false, visible = true, last = performance.now(), time = 0;
  let maxDpr = light ? 1.5 : 1.75; // sharp enough, much lighter than full retina
  let fpsT = 0, fpsN = 0;
  function resize() {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    tall = W / H < 0.9;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr);
    composer.setSize(W, H);
    const b = light ? 0.35 : 0.5;
    bloom?.resolution.set(W * dpr * b, H * dpr * b);
    camera.aspect = W / H;
    camera.fov = tall ? 46 : 34;
    camera.updateProjectionMatrix();
  }

  function frameUpdate(dt: number) {
    time += dt;
    state.p += (state.pt - state.p) * (reduced ? 1 : 1 - Math.exp(-dt * 4.5)); // inertia: smooth but responsive
    const p = state.p;
    ctx.p = p; ctx.dt = dt; ctx.time = time; ctx.tall = tall; ctx.W = W; ctx.H = H;
    // smoothed pointer for a gentle, always-on parallax
    sm.x += (state.mx - sm.x) * (1 - Math.exp(-dt * 3));
    sm.y += (state.my - sm.y) * (1 - Math.exp(-dt * 3));
    ctx.idle = 1 - sstep(p, 0.02, 0.1);

    let offX = camAt(p) * (rtl ? -1 : 1);
    if (tall) {
      // portrait: pull back to fit and lift the subject; words live in the bottom third
      tmp.subVectors(pos, tgt).multiplyScalar(1 + clamp((0.9 - W / H) / 0.44) * 0.55);
      pos.copy(tgt).add(tmp);
      offX = 0;
    }
    focus.copy(tgt);
    // pointer/tilt parallax + a tiny handheld drift
    camera.position.set(
      pos.x + (reduced ? 0 : sm.x * (0.16 + 0.14 * ctx.idle) + Math.sin(time * 0.37) * 0.018),
      pos.y - (reduced ? 0 : sm.y * (0.1 + 0.08 * ctx.idle) - Math.sin(time * 0.53 + 1.3) * 0.012),
      pos.z + (reduced ? 0 : Math.sin(time * 0.29 + 0.4) * 0.015),
    );
    camera.lookAt(tgt);
    if (tall) camera.setViewOffset(W, H, 0, H * 0.13, W, H);
    else if (offX) camera.setViewOffset(W, H, offX * W, 0, W, H);
    else camera.clearViewOffset();

    sky?.follow(camera, tgt, time);
    if (bokeh) (bokeh.uniforms as unknown as Record<string, { value: number }>).focus.value = camera.position.distanceTo(tgt);
    if (grainPass) grainPass.uniforms.uT.value = (time * 60) % 1000;
    update(ctx, objs);
  }

  function render() {
    composer.render();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(overlay, camera); // crisp UI, no bloom
    renderer.autoClear = true;
  }

  function frame(now: number) {
    if (!running) return;
    const raw = (now - last) / 1000;
    last = now;
    if (raw < 0.25) { fpsT += raw; fpsN += 1; }
    if (fpsT > 2) {
      const fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
      const cur = Math.min(window.devicePixelRatio || 1, maxDpr);
      if (time > 3 && fps < 45 && cur > 1) { maxDpr = Math.max(1, cur - 0.25); resize(); } // measured, never sniffed
      if (time > 6 && fps < 30 && bloom && bloom.enabled) bloom.enabled = false; // still struggling: drop the glow
    }
    frameUpdate(Math.min(0.05, raw));
    render();
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (running || !visible) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };

  const onPointer = (e: PointerEvent) => { state.mx = (e.clientX / window.innerWidth) * 2 - 1; state.my = (e.clientY / window.innerHeight) * 2 - 1; };
  window.addEventListener("pointermove", onPointer, { passive: true });
  // phones: tilt drives the same parallax (Android; iOS needs a permission prompt we do not show)
  const onTilt = (e: DeviceOrientationEvent) => { if (e.gamma == null || e.beta == null) return; state.mx = clamp(e.gamma / 25, -1, 1); state.my = clamp((e.beta - 45) / 25, -1, 1); };
  window.addEventListener("deviceorientation", onTilt, { passive: true });

  resize();
  frameUpdate(0);
  render();
  onProgress(1);

  return {
    state, camera, start, stop, resize, hud: ctx.hud, bus: ctx.bus,
    setVisible(v) { visible = v; if (v) start(); else stop(); },
    renderOnce() { frameUpdate(0); render(); },
    dispose() {
      stop();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("deviceorientation", onTilt);
      [scene, overlay].forEach((sc) => sc.traverse((obj) => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
        mats.forEach((mm) => { (mm as THREE.MeshBasicMaterial).map?.dispose(); mm.dispose(); });
      }));
      envTex.dispose(); pmrem.dispose(); target.dispose(); composer.dispose(); renderer.dispose();
    },
  };
}

/** A paper-like slab with softly rounded edges. Groups: 0 = faces, 1 = sides. */
export function slab(w: number, h: number, d: number, r: number, edge = 0.008) {
  const s = new THREE.Shape();
  const rw = w - edge * 2, rh = h - edge * 2, rr = Math.max(0.001, r - edge);
  const x = -rw / 2, y = -rh / 2;
  s.moveTo(x + rr, y);
  s.lineTo(x + rw - rr, y); s.absarc(x + rw - rr, y + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(x + rw, y + rh - rr); s.absarc(x + rw - rr, y + rh - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(x + rr, y + rh); s.absarc(x + rr, y + rh - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + rr); s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - edge * 2, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -(d - edge * 2) / 2);
  return g;
}

/** Keep a crisp overlay plane glued to a 3D object (position, rotation and scale). */
const _o = new THREE.Vector3();
export function follow(plane: THREE.Object3D, parent: THREE.Object3D, z = 0) {
  plane.position.copy(parent.position).add(_o.set(0, 0, z).multiply(parent.scale).applyQuaternion(parent.quaternion));
  plane.quaternion.copy(parent.quaternion);
  plane.scale.copy(parent.scale);
  plane.visible = parent.visible;
}
