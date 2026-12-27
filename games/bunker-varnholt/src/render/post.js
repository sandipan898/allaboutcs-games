// Bloom, filmic tone curve, colour grade, vignette and grain. The scene is drawn
// in high dynamic range first, so lamps and muzzle flashes really are brighter
// than white and bleed into the picture around them.
//
// The better levels first march through the mist to find how much light hangs in
// it, and how closed in each corner is, both at half size. The last step puts that
// on the picture and smears it along the camera's movement.
import * as THREE from 'three';
import { OX, ON } from '../sim/level.js';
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

// Depth to a point in front of the camera. The weapon is squeezed into the nearest
// slice of depth, so its true distance is unknown: treat it as very near.
const DEPTH = /* glsl */ `
uniform sampler2D uDepth; uniform vec4 uLens;
const float GUN = 0.081;
float deep(vec2 uv) { return textureLod(uDepth, uv, 0.0).r; }
float away(float d) { return d < GUN ? 0.3 : uLens.w / (d * 2.0 - 1.0 + uLens.z); }
// Snapped to a real pixel: a depth read half a pixel off would seem to shade a sloping wall.
vec3 viewAt(vec2 uv) { vec2 s = vec2(textureSize(uDepth, 0)); uv = (floor(clamp(uv * s, vec2(0.0), s - 1.0)) + 0.5) / s; float z = away(deep(uv)); return vec3((uv * 2.0 - 1.0) * uLens.xy * z, -z); }`;

const AIR = /* glsl */ `
precision highp sampler2DShadow;
varying vec2 vUv;
uniform mat4 uCamera; uniform vec2 uTexel; uniform float uTime; uniform float uMist; uniform float uAspect;
uniform sampler2D uRoomMap; uniform sampler2D uNoise;
uniform sampler2DShadow uShadow; uniform mat4 uShadowMat; uniform float uShadowOn;
uniform vec3 uTorchAt; uniform vec3 uTorchDir; uniform vec3 uTorchCol; uniform vec2 uCone;
uniform vec4 uLampAt[6]; uniform vec3 uNearCol[6];
uniform vec4 uFlashAt[2]; uniform vec3 uFlashCol[2];
${DEPTH}
// Light thrown forward by mist is brightest when looking toward the lamp.
float phase(float c) { return 0.34 / pow(1.36 - 1.2 * c, 1.5); }
void main() {
  // Neighbours take different samples; the blur after this puts them together.
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  int bayer = ((cell.x ^ cell.y) & 1) * 8 + (cell.y & 1) * 4 + (((cell.x ^ cell.y) >> 1) & 1) * 2 + ((cell.y >> 1) & 1);
  float jitter = (float(bayer) + 0.5) / 16.0;
  float d = deep(vUv);
  if (d < GUN) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 P = viewAt(vUv);

  // --- how open the corner is
  vec3 r1 = viewAt(vUv + vec2(uTexel.x, 0.0)) - P, l1 = P - viewAt(vUv - vec2(uTexel.x, 0.0));
  vec3 u1 = viewAt(vUv + vec2(0.0, uTexel.y)) - P, d1 = P - viewAt(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r1.z) < abs(l1.z) ? r1 : l1, abs(u1.z) < abs(d1.z) ? u1 : d1));
  const float R = 0.55;
  float reach = min(0.16, R / (-P.z * uLens.y * 2.0));
  float sum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + jitter) / float(TAPS);
    float a = (float(i) * 2.4) + jitter * 6.2832;
    vec3 v = viewAt(vUv + vec2(cos(a) / uAspect, sin(a)) * reach * (0.08 + 0.92 * k)) - P;
    float vv = dot(v, v), f = max(0.0, 1.0 - vv / (R * R));
    sum += f * f * f * max(0.0, dot(v, n) - 0.008 + P.z * 0.0015) / (vv + 0.004);
  }
  float open = clamp(1.0 - sum * R * 2.6 / float(TAPS), 0.0, 1.0);

  // --- light in the mist
  vec3 eye = uCamera[3].xyz;
  vec3 ray = mat3(uCamera) * P;
  float len = length(ray);
  ray /= len;
  float far = min(len, 26.0);
  vec3 glow = vec3(0.0);
  float before = 0.0;
  for (int i = 0; i < STEPS; i++) {
    // Shorter steps near the eye, where beams are seen best.
    float k = (float(i) + jitter) / float(STEPS);
    float t = far * k * k;
    float next = float(i + 1) / float(STEPS);
    float size = far * next * next - before;
    before += size;
    vec3 p = eye + ray * t;
    float room = texelFetch(uRoomMap, ivec2(clamp(vec2(p.x - ORIGIN_X, -p.z - ORIGIN_N), vec2(0.0), vec2(59.0, 169.0))), 0).r * 255.0;
    vec3 here = vec3(0.0);

    vec3 q = p - uTorchAt;
    float dist = length(q);
    q /= dist;
    float cone = smoothstep(uCone.x, uCone.y, dot(q, uTorchDir));
    if (cone > 0.0) {
      vec4 s = uShadowMat * vec4(p, 1.0);
      float seen = uShadowOn > 0.5 ? texture(uShadow, vec3(s.xy / s.w, s.z / s.w - 0.001)) : 1.0;
      here += uTorchCol * cone * seen * pow(max(dist, 0.6), -1.5) * phase(dot(q, -ray)) * smoothstep(0.3, 1.8, t);
    }
    for (int j = 0; j < 6; j++) {
      if (abs(floor(uLampAt[j].w) - room) > 0.5) continue;
      vec3 v = uLampAt[j].xyz - p;
      float dd = dot(v, v);
      float down = v.y * inversesqrt(dd);
      // Ceiling lamps shine down in a cone, wall lamps all around.
      float shape = fract(uLampAt[j].w) < 0.1 ? 0.05 + 1.5 * smoothstep(0.68, 0.98, down) : 0.45;
      here += uNearCol[j] * shape / (0.5 + dd * 0.35);
    }
    for (int j = 0; j < 2; j++) {
      vec3 v = uFlashAt[j].xyz - p;
      here += uFlashCol[j] * uFlashAt[j].w * 0.25 / (0.4 + dot(v, v));
    }
    // Mist drifts, and lies thicker near the floor.
    vec2 drift = vec2(uTime * 0.017, uTime * -0.011);
    float thick = texture(uNoise, p.xz * 0.09 + p.y * vec2(0.05, 0.08) + drift).r * 0.6 + texture(uNoise, p.xz * 0.23 - p.y * 0.17 - drift * 1.7).g * 0.4;
    glow += here * size * (0.35 + 1.3 * thick * thick) * exp(-uMist * t);
  }
  gl_FragColor = vec4(min(glow * uMist, vec3(8.0)), open);
}`;

const SMOOTH = /* glsl */ `
varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel; ${DEPTH}
void main() {
  float z = away(deep(vUv));
  vec4 sum = vec4(0.0); float w = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 uv = vUv + vec2(x, y) * uTexel;
    float k = max(1e-4, 1.0 - abs(away(deep(uv)) - z) / (0.05 * z + 0.02));
    sum += textureLod(uMap, uv, 0.0) * k; w += k;
  }
  gl_FragColor = sum / w;
}`;

const FINAL = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uBloom; uniform vec2 uTexel;
uniform float uTime; uniform float uHurt; uniform float uJam; uniform float uGrain; uniform float uBloomK; uniform float uExposure; uniform float uFxaa;
varying vec2 vUv;
#ifdef AIR
  uniform sampler2D uAir; uniform vec2 uAirTexel; uniform float uAirK; uniform mat4 uBack; uniform float uBlur;
  ${DEPTH}
  // Half size back to full size, without bleeding across edges.
  vec4 airAt(vec2 uv, float z) {
    vec2 p = uv / uAirTexel - 0.5, i = floor(p), f = p - i;
    vec4 sum = vec4(0.0); float w = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(k & 1, k >> 1), at = (i + o + 0.5) * uAirTexel, b = mix(1.0 - f, f, o);
      float q = b.x * b.y * max(1e-3, 1.0 - abs(away(deep(at)) - z) / (0.05 * z + 0.02)) + 1e-5;
      sum += textureLod(uAir, at, 0.0) * q; w += q;
    }
    return sum / w;
  }
#endif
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
  #ifdef AIR
    float depth = deep(uv);
    if (uBlur > 0.0 && depth >= GUN) {
      // Where this point was on the last frame. The weapon moves with the eye and stays sharp.
      vec4 was = uBack * vec4(viewAt(uv), 1.0);
      vec2 move = (uv - (was.xy / was.w * 0.5 + 0.5)) * uBlur;
      move *= min(1.0, 0.045 / max(length(move), 1e-6));
      if (was.w > 0.0 && dot(move / uTexel, move / uTexel) > 1.0) {
        float j = hash(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5, w = 1.0;
        for (int i = 0; i < 8; i++) {
          vec2 at = uv + move * ((float(i) + 0.5 + j) / 8.0 - 0.5);
          float k = step(GUN, deep(at));
          col += grab(at) * k; w += k;
        }
        col /= w;
      }
    }
  #endif
  if (split > 0.0) { vec3 mid = grab(uv); col.r = max(0.0, col.r + grab(uv + vec2(split, 0.0)).r - mid.r); col.b = max(0.0, col.b + grab(uv - vec2(split, 0.0)).b - mid.b); }
  #ifdef AIR
    if (uAirK > 0.0) {
      vec4 air = airAt(uv, away(depth));
      // Corners lose the light of the room, not the light of a lamp shining into them.
      col *= mix(air.a, 1.0, smoothstep(0.25, 1.6, max(col.r, max(col.g, col.b))));
      col += air.rgb * uAirK;
    }
  #endif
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

export function createPost(renderer, shared) {
  const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = mk(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const up = mk(UP, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const u = {
    uMap: { value: null }, uBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uHurt: { value: 0 }, uJam: { value: 0 },
    uGrain: { value: 0.035 }, uBloomK: { value: 0.22 }, uExposure: { value: 1 }, uFxaa: { value: 0 },
  };
  const lens = { value: new THREE.Vector4() };
  const depth = { value: null };
  const vec = (n, T) => ({ value: Array.from({ length: n }, () => new T()) });
  const a = {
    uDepth: depth, uLens: lens, uCamera: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uTime: u.uTime, uMist: { value: 0.03 }, uAspect: { value: 1 },
    uRoomMap: shared.uRoomMap, uNoise: shared.uNoise, uShadow: { value: null }, uShadowMat: { value: null }, uShadowOn: { value: 0 },
    uTorchAt: { value: new THREE.Vector3() }, uTorchDir: { value: new THREE.Vector3() }, uTorchCol: { value: new THREE.Vector3() }, uCone: { value: new THREE.Vector2() },
    uLampAt: vec(6, THREE.Vector4), uNearCol: shared.uNearCol, uFlashAt: vec(2, THREE.Vector4), uFlashCol: vec(2, THREE.Color),
  };
  const air = mk(AIR, a);
  air.defines = { STEPS: 8, TAPS: 8, ORIGIN_X: `${OX}.0`, ORIGIN_N: `${ON}.0` };
  const smooth = mk(SMOOTH, { uMap: { value: null }, uTexel: a.uTexel, uDepth: depth, uLens: lens });
  Object.assign(u, { uAir: { value: null }, uAirTexel: a.uTexel, uAirK: { value: 0 }, uBack: { value: new THREE.Matrix4() }, uBlur: { value: 0 }, uDepth: depth, uLens: lens });
  const final = mk(FINAL, u);
  final.defines = {};
  const quad = fullscreen(final);
  const scene = new THREE.Scene();
  for (const m of [down, up, air, smooth, final]) scene.add(new THREE.Mesh(quad.geometry, m));
  let main = null;
  let mips = [];
  let half = [];
  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, flatCamera);
  };
  return {
    uniforms: u, air: a, scene,
    get target() { return main; },
    resize(w, h, tier) {
      main?.dispose();
      mips.forEach((m) => m.dispose());
      half.forEach((m) => m.dispose());
      mips = [];
      half = [];
      main?.depthTexture?.dispose();
      main = null;
      if (!tier.post) return;
      const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
      main = new THREE.WebGLRenderTarget(w, h, { ...opt, samples: tier.msaa, depthBuffer: true });
      if (tier.air) {
        depth.value = main.depthTexture = new THREE.DepthTexture(w, h);
        const [hw, hh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
        half = [0, 1].map(() => new THREE.WebGLRenderTarget(hw, hh, { ...opt, depthBuffer: false }));
        a.uTexel.value.set(1 / hw, 1 / hh);
        a.uAspect.value = w / h;
      }
      if (!!tier.air !== !!final.defines.AIR || (tier.air && air.defines.STEPS !== tier.air)) {
        if (tier.air) final.defines.AIR = 1; else delete final.defines.AIR;
        air.defines.STEPS = tier.air || 8;
        air.defines.TAPS = tier.air > 8 ? 12 : 8;
        final.needsUpdate = air.needsUpdate = true;
      }
      for (let i = 1; i <= tier.bloom; i++) mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { ...opt, depthBuffer: false }));
      u.uTexel.value.set(1 / w, 1 / h);
      u.uFxaa.value = tier.msaa ? 0 : 1;
    },
    render(camera) {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      if (half.length) {
        const e = camera.projectionMatrix.elements;
        lens.value.set(1 / e[0], 1 / e[5], e[10], e[14]);
        if (u.uAirK.value > 0) {
          draw(air, half[0]);
          smooth.uniforms.uMap.value = half[0].texture;
          draw(smooth, half[1]);
          u.uAir.value = half[1].texture;
        }
      }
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
