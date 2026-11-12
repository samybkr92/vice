/** Product UI drawn with Canvas 2D and shown as textures in the overlay pass. */
import * as THREE from "three";

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}

export function toTexture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** A surface that redraws only when its state changes, at most `fps` times a second. */
export function surface<S>(w: number, h: number, renderer: THREE.WebGLRenderer, draw: (g: CanvasRenderingContext2D, w: number, h: number, s: S) => void, fps = 25) {
  const [c, g] = makeCanvas(w, h);
  const tex = toTexture(c, renderer);
  let key = "";
  let at = 0;
  return {
    canvas: c, tex,
    set(s: S, force = false) {
      const k = JSON.stringify(s);
      if (k === key) return;
      const now = performance.now();
      if (!force && now - at < 1000 / fps) return;
      key = k; at = now;
      draw(g, w, h, s);
      tex.needsUpdate = true;
    },
  };
}

export function glowTexture(size = 128) {
  const [c, g] = makeCanvas(size, size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.25, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
