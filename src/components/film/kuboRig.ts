/**
 * Kubo, the clay owl, driven from the film timeline. The GLB (made in Blender, see assets-src/kubo.blender.py)
 * has separate nodes for the wings, eyes, pupils and a highlighter pen, so poses are just rotations/scales:
 * everything eases toward the current mood's target, plus blinking, breathing, flapping and a wave cycle.
 */
import * as THREE from "three";

export type KuboMood = "sleepy" | "wow" | "happy" | "wave" | "fly" | "think" | "cheer" | "study";

interface Target { wl: number; wr: number; wlx: number; wrx: number; eye: number; tilt: number; pen: number; wave: number; flap: number }
const MOODS: Record<KuboMood, Target> = {
  sleepy: { wl: 0, wr: 0, wlx: 0, wrx: 0, eye: 0.1, tilt: 0.14, pen: 0, wave: 0, flap: 0 },
  wow: { wl: -0.5, wr: 0.5, wlx: 0, wrx: 0, eye: 1.15, tilt: 0, pen: 0, wave: 0, flap: 0 },
  happy: { wl: -0.15, wr: 0.15, wlx: 0, wrx: 0, eye: 1, tilt: 0, pen: 0, wave: 0, flap: 0 },
  wave: { wl: -0.1, wr: 2.5, wlx: 0, wrx: -0.3, eye: 1, tilt: -0.06, pen: 0, wave: 1, flap: 0 },
  fly: { wl: -1.5, wr: 1.5, wlx: 0, wrx: 0, eye: 1, tilt: 0, pen: 1, wave: 0, flap: 1 },
  think: { wl: -0.1, wr: 0.6, wlx: 0, wrx: -1.9, eye: 1, tilt: 0.1, pen: 0, wave: 0, flap: 0 },
  cheer: { wl: -2.6, wr: 2.6, wlx: -0.25, wrx: -0.25, eye: 1.12, tilt: 0, pen: 0, wave: 0.6, flap: 0 },
  study: { wl: -0.15, wr: 0.95, wlx: 0, wrx: -0.9, eye: 1, tilt: 0.12, pen: 1, wave: 0, flap: 0 },
};

export class KuboRig {
  readonly root = new THREE.Group();
  private model: THREE.Object3D;
  private wingL?: THREE.Object3D;
  private wingR?: THREE.Object3D;
  private eyes: THREE.Object3D[] = [];
  private pupils: { o: THREE.Object3D; base: THREE.Vector3 }[] = [];
  private pen?: THREE.Object3D;
  private cur: Target = { ...MOODS.sleepy };
  private blinkAt = 2;
  private blinkT = 1;
  /** world-space head point used for the speech bubble */
  readonly head = new THREE.Vector3();

  constructor(gltfScene: THREE.Object3D) {
    this.model = gltfScene;
    this.root.add(gltfScene);
    gltfScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        const mat = m.material as THREE.MeshStandardMaterial;
        // clay: soft, slightly waxy, never glossy-plastic
        if (mat && "roughness" in mat) { mat.roughness = Math.max(0.55, mat.roughness); mat.envMapIntensity = 0.55; }
      }
    });
    this.wingL = gltfScene.getObjectByName("wing_L") ?? undefined;
    this.wingR = gltfScene.getObjectByName("wing_R") ?? undefined;
    for (const s of ["L", "R"]) {
      const e = gltfScene.getObjectByName(`eye_${s}`);
      const p = gltfScene.getObjectByName(`pupil_${s}`);
      if (e) this.eyes.push(e);
      if (p) this.pupils.push({ o: p, base: p.position.clone() });
    }
    this.pen = gltfScene.getObjectByName("pen") ?? undefined;
  }

  /**
   * @param mood target pose
   * @param look -1..1 where the pupils point (x right, y up)
   * @param hop 0..1 vertical hop/squash impulse (e.g. landing)
   */
  update(dt: number, time: number, mood: KuboMood, look: { x: number; y: number } = { x: 0, y: 0 }, hop = 0) {
    const t = MOODS[mood];
    const k = 1 - Math.exp(-dt * 7);
    (Object.keys(t) as (keyof Target)[]).forEach((key) => { this.cur[key] += (t[key] - this.cur[key]) * k; });
    const c = this.cur;

    const wave = Math.sin(time * 9) * 0.35 * c.wave;
    const flap = Math.sin(time * 22) * 0.9 * c.flap;
    if (this.wingL) { this.wingL.rotation.set(c.wlx, 0, c.wl - flap - wave * 0.4); }
    if (this.wingR) { this.wingR.rotation.set(c.wrx, 0, c.wr + flap + wave); }

    // blink every few seconds (unless asleep or squinting already)
    this.blinkAt -= dt;
    if (this.blinkAt <= 0) { this.blinkT = 0; this.blinkAt = 2 + ((time * 7.31) % 3.2); }
    this.blinkT = Math.min(1, this.blinkT + dt / 0.16);
    const blink = this.blinkT < 1 ? Math.abs(this.blinkT * 2 - 1) : 1;
    const eyeY = Math.min(c.eye, c.eye < 0.5 ? c.eye : blink * c.eye);
    this.eyes.forEach((e) => e.scale.set(c.eye > 1 ? c.eye : 1, Math.max(0.06, eyeY), 1));
    this.pupils.forEach(({ o, base }) => o.position.set(base.x + look.x * 0.025, base.y + look.y * 0.025, base.z));
    if (this.pen) { this.pen.visible = c.pen > 0.5; this.pen.scale.setScalar(Math.max(0.001, c.pen)); }

    // breathing + squash on hops; a sleepy head tilt
    const breathe = Math.sin(time * 2.1) * 0.012;
    const squash = Math.sin(Math.min(1, hop) * Math.PI) * 0.12;
    this.model.scale.set(1 + squash * 0.5, 1 + breathe - squash, 1 + squash * 0.5);
    this.model.rotation.z = c.tilt * Math.sin(time * 0.7) * 0.6 + c.tilt * 0.4;
    this.model.position.y = Math.max(0, Math.sin(Math.min(1, hop) * Math.PI)) * 0.18 + c.flap * Math.sin(time * 22 + 1) * 0.03;

    this.root.updateMatrixWorld();
    this.head.set(0, 1.55, 0).applyMatrix4(this.root.matrixWorld);
  }
}
