/**
 * The film's world: a graphite dome with faint topographic contours (the "terrain of the exam"),
 * and a ground plane whose contours bloom around the examined topics as they rise.
 * Colours are LINEAR (the OutputPass tone-maps and converts to sRGB).
 */
import * as THREE from "three";

const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * noise3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  float iso(float c) { float w = fwidth(c); return 1.0 - smoothstep(0.0, w * 1.25, abs(fract(c + 0.5) - 0.5)); }
`;

export function createSky({ light = false, playful = false } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    defines: playful ? { OCT: light ? 3 : 4, PLAYFUL: 1 } : { OCT: light ? 3 : 4 },
    uniforms: { uGlow: { value: new THREE.Vector3(0, 0, -1) }, uTime: { value: 0 }, uAccent: { value: new THREE.Vector3(0.014, 0.0042, 0.0022) } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlow; uniform float uTime; uniform vec3 uAccent;
      varying vec3 vDir;
      ${NOISE}
      float pattern(vec3 d) {
        vec3 q = d * 2.2 + vec3(0.0, uTime * 0.010, uTime * 0.006);
        float c = fbm3(q) * 15.0;
        return iso(c) * 0.55 + iso(c / 4.0) * 0.45;
      }
      void main() {
        vec3 d = normalize(vDir);
        #ifdef PLAYFUL
        vec3 col = mix(vec3(1.0, 0.86, 0.70), vec3(1.0, 0.92, 0.80), smoothstep(-0.1, 0.7, d.y));
        float g = max(dot(d, normalize(uGlow)), 0.0);
        col = mix(col, vec3(1.0, 0.96, 0.90), pow(g, 3.0) * 0.8);
        col = mix(col, vec3(0.48, 0.38, 1.0), pattern(d) * 0.22);
        #else
        vec3 col = mix(vec3(0.0024, 0.0026, 0.0030), vec3(0.0009, 0.0010, 0.0013), smoothstep(-0.05, 0.8, d.y));
        col = mix(col, vec3(0.0006, 0.0007, 0.0009), smoothstep(-0.05, -0.6, d.y));
        float g = max(dot(d, normalize(uGlow)), 0.0);
        col += uAccent * pow(g, 14.0) + uAccent * 0.2 * pow(g, 3.5);
        col += uAccent * 0.5 * pattern(d) * (0.3 + pow(g, 3.0));
        #endif
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    follow(camera: THREE.Camera, target: THREE.Vector3, time: number) {
      mesh.position.copy(camera.position);
      mat.uniforms.uGlow.value.subVectors(target, camera.position).normalize();
      mat.uniforms.uTime.value = time;
    },
  };
}

/** Ground with contour lines. `uRise` lifts three peaks (x, z, height) so the map "grows" where topics are examined. */
export function createGround({ size = 46, playful = false } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: playful ? { OCT: 4, PLAYFUL: 1 } : { OCT: 4 },
    uniforms: { uFade: { value: 0 }, uRise: { value: 0 }, uPk: { value: [new THREE.Vector3(-2.7, 0, 3.1), new THREE.Vector3(0, 0, 1.9), new THREE.Vector3(2.7, 0, 0.7)] } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uFade; uniform float uRise; uniform vec3 uPk[3];
      varying vec3 vW;
      ${NOISE}
      void main() {
        float c = fbm3(vec3(vW.xz * 0.2 + vec2(3.7, 1.9), 0.5)) * 14.0;
        for (int i = 0; i < 3; i++) { vec2 d = vW.xz - uPk[i].xy; c += uRise * uPk[i].z * 3.2 * exp(-dot(d, d) / 5.5); }
        float line = iso(c), index = iso(c / 5.0);
        float fade = 1.0 - smoothstep(0.1, 1.0, length(vW.xz) / 15.0);
        #ifdef PLAYFUL
        vec3 col = mix(vec3(0.48, 0.38, 1.0), vec3(1.0, 0.10, 0.04), index);
        gl_FragColor = vec4(col, fade * max(line * 0.55, index * 0.9) * uFade);
        #else
        vec3 col = vec3(0.008, 0.009, 0.011) + vec3(0.040, 0.013, 0.008) * line + vec3(0.085, 0.026, 0.014) * index;
        gl_FragColor = vec4(col, fade * (0.5 + max(line, index) * 0.5) * uFade);
        #endif
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, mat };
}
