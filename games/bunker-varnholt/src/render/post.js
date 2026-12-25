// Bloom, filmic tone curve, colour grade, vignette and grain. The scene is drawn
// in high dynamic range first, so lamps and muzzle flashes really are brighter
// than white and bleed into the picture around them.
import * as THREE from 'three';
import { flatCamera, fullscreen } from './surfaces.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const DOWN = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(uMap, vUv + o * uTexel).rgb, vec3(40.0));
  // Weigh down single hot pixels, or they flicker.
  if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= max(0.0, l - 0.75) / max(l, 1e-4); c /= 1.0 + l * 0.12; }
  return c;
}
void main() {
  vec3 c = tap(vec2(0.0)) * 0.25;
  c += (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
  c += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * 4.0;
  c += (texture2D(uMap, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(uMap, vUv - uTexel * vec2(1.0, 0.0)).rgb
      + texture2D(uMap, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(uMap, vUv - uTexel * vec2(0.0, 1.0)).rgb) * 2.0;
  c += texture2D(uMap, vUv + uTexel).rgb + texture2D(uMap, vUv - uTexel).rgb
     + texture2D(uMap, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const FINAL = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uBloom; uniform vec2 uTexel;
uniform float uTime; uniform float uHurt; uniform float uJam; uniform float uGrain; uniform float uBloomK; uniform float uExposure; uniform float uFxaa;
varying vec2 vUv;
vec3 aces(vec3 x) {
  const mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 b = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  x = a * x;
  x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
  return clamp(b * x, 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 grab(vec2 uv) { return texture2D(uMap, uv).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)) / (1.0 + dot(c, vec3(0.299, 0.587, 0.114))); }
vec3 scene(vec2 uv) {
  vec3 c = grab(uv);
  if (uFxaa < 0.5) return c;
  // A small edge blur where hardware antialiasing is too expensive.
  float nw = luma(grab(uv + vec2(-0.75, 0.75) * uTexel)), ne = luma(grab(uv + 0.75 * uTexel));
  float sw = luma(grab(uv - 0.75 * uTexel)), se = luma(grab(uv + vec2(0.75, -0.75) * uTexel));
  float m = luma(c), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.03, hi * 0.12)) return c;
  vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + 0.03), -6.0, 6.0) * uTexel;
  return 0.5 * (grab(uv + d * -0.167) + grab(uv + d * 0.167));
}
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float edge = dot(c, c);
  // The jammed radio tears the picture a little.
  float tear = step(0.985, hash(vec2(floor(uv.y * 90.0), floor(uTime * 14.0)))) * uJam;
  uv.x += tear * 0.012;
  vec3 col = scene(uv);
  float split = 0.0008 * uJam + 0.004 * uHurt * edge;
  if (split > 0.0) { col.r = grab(uv + vec2(split, 0.0)).r; col.b = grab(uv - vec2(split, 0.0)).b; }
  col += texture2D(uBloom, uv).rgb * uBloomK;
  col = aces(col * uExposure);
  // Cool shadows, warm highlights.
  float l = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, col * mix(vec3(0.86, 0.99, 1.10), vec3(1.06, 1.0, 0.92), smoothstep(0.05, 0.6, l)), 0.8);
  col = mix(vec3(l), col, 1.0 - 0.35 * uJam);
  col *= 1.0 - edge * 0.75;
  col = mix(col, vec3(0.55, 0.03, 0.01) * (0.3 + l), uHurt * smoothstep(0.1, 0.5, edge));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5) * (uGrain + 0.05 * uJam);
}`;

export function createPost(renderer) {
  const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = mk(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const up = mk(UP, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const u = {
    uMap: { value: null }, uBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uHurt: { value: 0 }, uJam: { value: 0 },
    uGrain: { value: 0.035 }, uBloomK: { value: 0.22 }, uExposure: { value: 1 }, uFxaa: { value: 0 },
  };
  const final = mk(FINAL, u);
  const quad = fullscreen(final);
  const scene = new THREE.Scene();
  for (const m of [down, up, final]) scene.add(new THREE.Mesh(quad.geometry, m));
  let main = null;
  let mips = [];
  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, flatCamera);
  };
  return {
    uniforms: u, scene,
    get target() { return main; },
    resize(w, h, tier) {
      main?.dispose();
      mips.forEach((m) => m.dispose());
      mips = [];
      main = null;
      if (!tier.post) return;
      const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
      main = new THREE.WebGLRenderTarget(w, h, { ...opt, samples: tier.msaa, depthBuffer: true });
      for (let i = 1; i <= tier.bloom; i++) mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { ...opt, depthBuffer: false }));
      u.uTexel.value.set(1 / w, 1 / h);
      u.uFxaa.value = tier.msaa ? 0 : 1;
    },
    render() {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      let src = main;
      mips.forEach((m, i) => {
        down.uniforms.uMap.value = src.texture;
        down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
        down.uniforms.uFirst.value = i === 0 ? 1 : 0;
        draw(down, m);
        src = m;
      });
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.uMap.value = mips[i].texture;
        up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1]);
      }
      u.uMap.value = main.texture;
      u.uBloom.value = mips[0].texture;
      draw(final, null);
      renderer.autoClear = auto;
    },
  };
}
