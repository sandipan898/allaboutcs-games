// Dawn on the mountain: what you see after the lift. A scene of its own, lit by one
// low sun and an HDR sky, so the bunker can stay as it is behind it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fullscreen } from './surfaces.js';

const SUN = new THREE.Vector3(0.486, 0.139, -0.863).normalize();

const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
const vec3 SUN = vec3(${SUN.toArray().map((v) => v.toFixed(5)).join(', ')});
// The sky in every direction, much brighter than white around the sun. It is also
// what lights the shadows and what shiny things reflect.
vec3 air(vec3 d) {
  float h = max(d.y, 0.0);
  float s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(0.95, 0.52, 0.32), vec3(0.20, 0.30, 0.52), smoothstep(0.0, 0.34, h));
  c = mix(c, vec3(0.05, 0.09, 0.22), smoothstep(0.25, 1.0, h));
  c = mix(c * vec3(0.55, 0.66, 0.9), c, 0.35 + 0.65 * smoothstep(-0.4, 0.9, dot(normalize(d.xz + 1e-4), normalize(SUN.xz))));
  return c + vec3(1.0, 0.55, 0.25) * (pow(s, 12.0) * 0.45 + pow(s, 90.0) * 0.9);
}`;

const height = (x, z) => {
  const r = Math.hypot(x, z);
  const roll = Math.sin(x * 0.11 + 1) * Math.cos(z * 0.09) * 1.1 + Math.sin(x * 0.31 + z * 0.23) * 0.28 + Math.sin(x * 0.9 - z * 0.7) * 0.05;
  return roll * Math.min(1, Math.max(0, (r - 4) / 9)) - Math.max(0, r - 26) * 0.24;
};

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => {
  const i = Math.floor(x); const j = Math.floor(y);
  const f = x - i; const g = y - j;
  const u = f * f * (3 - 2 * f); const v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
// Sharp crests with smaller ones branching off them.
const crests = (x, y) => {
  let sum = 0; let a = 0.55; let w = 1;
  for (let k = 0; k < 6; k++) {
    const n = (1 - Math.abs(2 * noise(x, y) - 1)) ** 2;
    sum += a * n * w;
    w = Math.min(1, n * 1.6);
    x = x * 2.07 + 5.3; y = y * 2.07 + 1.7; a *= 0.5;
  }
  return sum;
};

// What a surface is made of, for the shader.
const METAL = 0; const CONCRETE = 1; const SNOW = 2; const ROCK = 3; const TREE = 4; const PEAK = 5;

export function createEnding() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 420);
  const time = { value: 0 };
  const px = { value: 700 };
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const sky = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uInv: { value: new THREE.Matrix4() }, uTime: time },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform mat4 uInv; uniform float uTime; ${NOISE}
      void main() {
        vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 d = normalize(q.xyz / q.w - cameraPosition);
        vec3 c = air(d);
        float s = max(dot(d, SUN), 0.0);
        if (d.y > 0.0) {
          // Clouds on a flat layer far above, lit from below by the sun.
          vec2 p = d.xz / (d.y + 0.09);
          float bank = fbm(p * vec2(0.55, 1.5) + uTime * 0.004);
          float wisp = fbm(p * vec2(1.6, 5.2) + bank * 2.0 + 9.0);
          float cover = smoothstep(0.46, 0.74, bank * 0.62 + wisp * 0.42) * smoothstep(0.015, 0.11, d.y) * smoothstep(0.9, 0.25, d.y);
          vec3 lit = mix(vec3(0.62, 0.34, 0.36), vec3(1.7, 0.86, 0.48), pow(s, 5.0));
          c = mix(c, lit * (0.6 + 0.8 * wisp), cover * 0.72);
          c += step(0.9975, hash(floor(d.xy * 260.0))) * smoothstep(0.3, 0.8, d.y) * (1.0 - cover) * 0.5;
        }
        c += vec3(46.0, 26.0, 12.0) * smoothstep(0.99955, 0.99975, s);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const quad = fullscreen(sky);
  quad.renderOrder = -1;
  scene.add(quad);

  const solid = new THREE.ShaderMaterial({
    vertexColors: true, lights: true, defines: {},
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      attribute float aKind; varying vec3 vN; varying vec3 vP; varying vec3 vC; flat varying float vKind;
      void main() {
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        vec4 worldPosition = vec4(transformed, 1.0);
        vN = objectNormal;
        #ifdef USE_INSTANCING
          worldPosition = instanceMatrix * worldPosition;
          vN = mat3(instanceMatrix) * vN;
        #endif
        worldPosition = modelMatrix * worldPosition;
        vN = mat3(modelMatrix) * vN;
        #include <shadowmap_vertex>
        vP = worldPosition.xyz; vC = color; vKind = aKind;
      }`,
    fragmentShader: `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      varying vec3 vN; varying vec3 vP; varying vec3 vC; flat varying float vKind; ${NOISE}
      float ggx(vec3 n, vec3 v, vec3 l, float a) {
        vec3 h = normalize(l + v);
        float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = abs(dot(n, v)) + 1e-4, a2 = a * a;
        float d = nh * nh * (a2 - 1.0) + 1.0;
        return min(a2 / (d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-4), 200.0) * nl;
      }
      void main() {
        vec3 Ng = normalize(vN);
        vec3 n = Ng;
        vec3 toEye = cameraPosition - vP;
        float dist = length(toEye);
        vec3 v = toEye / dist;
        vec3 base = vC;
        float rough = 0.85, coat = 0.0, white = 0.0;

        // Bumps and stains, laid on from the side the surface faces most.
        bool peak = vKind > 4.5;
        vec3 f = abs(Ng);
        vec2 p = f.y > 0.6 ? vP.xz : f.x > f.z ? vP.zy : vP.xy;
        vec3 tx = f.y > 0.6 ? vec3(1.0, 0.0, 0.0) : f.x > f.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
        vec3 ty = f.y > 0.6 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        float size = peak ? 0.16 : vKind > 2.5 ? 3.2 : vKind > 1.5 ? 1.7 : 5.0;
        float bump = vKind < 0.5 ? 0.1 : vKind < 1.5 ? 0.5 : vKind < 2.5 ? 1.5 : 1.7;
        float e = 0.14;
        float a0 = fbm(p * size);
        vec2 slope = vec2(a0 - fbm(p * size + vec2(e, 0.0)), a0 - fbm(p * size + vec2(0.0, e))) / e;
        n = normalize(n + (tx * slope.x + ty * slope.y) * bump * 0.36);

        if (vKind < 0.5) {
          float rust = smoothstep(0.55, 0.68, a0 + 0.1 * vn(p * 31.0));
          base = mix(base * (0.8 + 0.4 * a0), vec3(0.26, 0.10, 0.04), rust * 0.85);
          rough = mix(0.45, 0.9, rust); coat = 0.8 * (1.0 - rust);
        } else if (vKind < 1.5) {
          base *= 0.55 + 0.9 * a0;
          base *= 1.0 - 0.35 * smoothstep(0.5, 0.75, fbm(vec2(p.x * 7.0, p.y * 0.7)));
        } else if (vKind < 2.5) {
          white = 1.0;
        } else {
          // Snow lies wherever it does not slide off.
          float lie = Ng.y + (a0 - 0.5) * (peak ? 0.7 : 0.5);
          white = smoothstep(peak ? 0.42 : 0.5, peak ? 0.62 : 0.66, lie);
          base *= 0.5 + 0.9 * a0;
          n = normalize(mix(n, Ng, white * 0.6));
        }
        base = mix(base, vec3(0.90, 0.92, 0.97), white);
        rough = mix(rough, 0.55, white);

        float sun = 1.0;
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow ss = directionalLightShadows[0];
          if (receiveShadow) sun = getShadow(directionalShadowMap[0], ss.shadowMapSize, ss.shadowIntensity, ss.shadowBias, ss.shadowRadius, vDirectionalShadowCoord[0]);
        #else
          // Without shadow maps the hatch still throws its long shadow.
          float side = dot(vP.xz, vec2(SUN.z, -SUN.x) / length(SUN.xz));
          float along = -dot(vP.xz, normalize(SUN.xz));
          sun = 1.0 - white * smoothstep(2.7, 2.0, abs(side)) * smoothstep(0.0, 1.0, along) * smoothstep(17.0, 9.0, along) * 0.9;
        #endif
        sun *= smoothstep(-0.05, 0.12, dot(Ng, SUN) + white * 0.06);

        const vec3 HOT = vec3(5.4, 2.75, 1.35);
        // Light scatters inside snow, so it wraps a little around the edges.
        float wrap = white * 0.18;
        vec3 direct = HOT * sun * max(0.0, (dot(n, SUN) + wrap) / (1.0 + wrap));
        vec3 fill = mix(vec3(0.17, 0.20, 0.32), vec3(0.27, 0.37, 0.64), n.y * 0.5 + 0.5) + vec3(0.30, 0.16, 0.10) * max(0.0, dot(n, normalize(vec3(SUN.x, 0.0, SUN.z)))) * 0.6;
        vec3 c = base * (direct + fill);

        float nv = max(dot(n, v), 0.0);
        float edge = pow(1.0 - nv, 5.0);
        vec3 r = reflect(-v, n);
        c += HOT * sun * ggx(n, v, SUN, max(rough * rough, 0.05)) * (0.04 + 0.5 * white * edge);
        c += air(normalize(vec3(r.x, abs(r.y) + rough * 0.3, r.z))) * (0.04 + 0.6 * edge) * (1.0 - rough) * 0.9;
        if (coat > 0.0) {
          vec3 rc = reflect(-v, Ng);
          float fc = (0.04 + 0.96 * pow(1.0 - max(dot(Ng, v), 0.0), 5.0)) * coat;
          c = c * (1.0 - fc) + air(normalize(vec3(rc.x, abs(rc.y), rc.z))) * fc + HOT * sun * ggx(Ng, v, SUN, 0.03) * fc;
        }
        if (white > 0.5 && dist < 40.0) {
          // Single crystals catch the sun as you pass.
          vec2 g = vP.xz * 46.0;
          float tilt = hash(floor(g) + floor(v.xz * 9.0));
          c += HOT * sun * step(0.992, tilt) * smoothstep(0.5, 0.1, length(fract(g) - 0.5)) * 1.3 * smoothstep(26.0, 6.0, dist);
        }

        // Haze thickens with distance and fills the valley below.
        float deep = max(0.34, exp(-max(vP.y + 7.0, -14.0) * 0.045));
        float haze = 1.0 - exp(-max(0.0, dist - 10.0) * 0.0062 * deep);
        c = mix(c, air(normalize(vec3(-v.x, 0.035, -v.z))) * 0.92, haze);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const paint = (g, hex, kind) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    return g;
  };

  // The sun, and shadows for everything near the hatch.
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.copy(SUN).multiplyScalar(60).add(new THREE.Vector3(-2, 0, 3));
  sun.target.position.set(-2, 0, 3);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 9, bottom: -7, near: 1, far: 110 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  const ground = new THREE.PlaneGeometry(150, 150, 200, 200).rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const z = pos.getZ(i);
    // Wind has drawn the snow into low waves.
    const drift = (noise(x * 0.5 + z * 0.16, z * 0.9) - 0.5) * 0.22 * Math.min(1, Math.max(0, (Math.hypot(x, z) - 3) / 5));
    pos.setY(i, height(x, z) + drift);
  }
  ground.computeVertexNormals();
  const snowfield = new THREE.Mesh(paint(ground, 0xf2f4fa, SNOW), solid);
  snowfield.receiveShadow = true;
  scene.add(snowfield);

  // Real peaks all the way round, with a gap where the sun comes up.
  const AROUND = 420; const OUT = 64;
  const ring = new THREE.PlaneGeometry(1, 1, AROUND, OUT);
  const rp = ring.attributes.position;
  const gap = Math.atan2(SUN.z, SUN.x);
  for (let j = 0; j <= OUT; j++) for (let i = 0; i <= AROUND; i++) {
    const a = ((i % AROUND) / AROUND) * Math.PI * 2;
    const r = 58 + (j / OUT) ** 1.25 * 310;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    const off = Math.atan2(Math.sin(a - gap), Math.cos(a - gap));
    const low = 1 - 0.72 * Math.exp(-(off * off) / 0.09);
    const rise = Math.min(1, Math.max(0, (r - 70) / 130));
    const tall = crests(x * 0.0125 + 3.1, z * 0.0125 + 8.4);
    rp.setXYZ(j * (AROUND + 1) + i, x, -20 + rise * rise * (3 - 2 * rise) * (tall * 118 - 8) * low, z);
  }
  // Built from the inside out, so turn the faces to look up.
  const ri = ring.index.array;
  for (let i = 0; i < ri.length; i += 3) [ri[i], ri[i + 1]] = [ri[i + 1], ri[i]];
  ring.computeVertexNormals();
  let up = 0;
  for (let i = 0; i < ring.attributes.normal.count; i++) up += ring.attributes.normal.getY(i);
  if (up < 0) { for (let i = 0; i < ri.length; i += 3) [ri[i], ri[i + 1]] = [ri[i + 1], ri[i]]; ring.computeVertexNormals(); }
  const peaks = new THREE.Mesh(paint(ring, 0x56565c, PEAK), solid);
  peaks.frustumCulled = false;
  scene.add(peaks);

  const add = (geo, hex, kind, at, rot = [0, 0, 0]) => {
    const m = new THREE.Mesh(paint(geo, hex, kind), solid);
    m.position.set(...at);
    m.rotation.set(...rot);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const box = (w, h, d, hex, kind, at, rot, bevel = 0.04) => add(new RoundedBoxGeometry(w, h, d, 2, Math.min(bevel, w / 2.1, h / 2.1, d / 2.1)), hex, kind, at, rot);
  const OLIVE = 0x4d5a44; const STEEL = 0x3a4044;
  // The lift head: a concrete mouth in the snow, its roof already coming down.
  for (const s of [-1, 1]) {
    box(0.6, 2.9, 3, 0x8a8880, CONCRETE, [s * 1.7, 1.2, 0], undefined, 0.07);
    box(0.34, 2.3, 0.5, 0x7c7a73, CONCRETE, [s * 2.12, 0.8, 1.1], [0, 0, s * 0.16], 0.06);
    box(0.12, 2.6, 0.16, STEEL, METAL, [s * 1.38, 1.15, 1.46], undefined, 0.02);
    for (let k = 0; k < 6; k++) add(new THREE.SphereGeometry(0.035, 12, 8), STEEL, METAL, [s * 1.38, 0.2 + k * 0.42, 1.55]);
  }
  box(4.4, 0.55, 3.4, 0x96948b, CONCRETE, [0, 2.75, -0.1], [0.05, 0, -0.07], 0.08);
  box(2.9, 0.14, 0.18, STEEL, METAL, [0, 2.42, 1.46], undefined, 0.02);
  // Snow on the roof, heaped rather than flat.
  const cap = new THREE.PlaneGeometry(4.7, 3.7, 40, 30).rotateX(-Math.PI / 2);
  const cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i) / 2.35; const z = cp.getZ(i) / 1.85;
    const rim = Math.max(0, 1 - Math.max(Math.abs(x), Math.abs(z)) ** 6);
    cp.setY(i, -0.12 + 0.5 * rim ** 0.45 * (0.75 + 0.5 * noise(x * 2 + 4, z * 2 + 9)));
  }
  cap.computeVertexNormals();
  add(cap, 0xf2f4fa, SNOW, [0, 2.96, -0.1], [0.05, 0, -0.07]);
  box(2.9, 2.6, 0.1, 0x040405, CONCRETE, [0, 1.1, 0.7]);
  const door = (at, rot) => {
    const leaf = box(1.4, 2.5, 0.12, OLIVE, METAL, at, rot, 0.03);
    const part = (g, hex, x, y, z, turn = [0, 0, 0]) => { const m = add(g, hex, METAL, [x, y, z], turn); leaf.add(m); };
    for (const y of [-0.8, 0, 0.8]) part(new RoundedBoxGeometry(1.24, 0.1, 0.07, 2, 0.02), 0x414d39, 0, y, 0.08);
    for (const x of [-0.6, 0.6]) for (let k = 0; k < 7; k++) part(new THREE.SphereGeometry(0.028, 12, 8), STEEL, x, -1.1 + k * 0.366, 0.065);
    part(new THREE.TorusGeometry(0.22, 0.026, 12, 40), 0x8c2c1e, 0.2, 0.36, 0.17);
    for (const a of [0, 1.047, 2.094]) part(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 12), 0x8c2c1e, 0.2, 0.36, 0.17, [0, 0, a]);
    return leaf;
  };
  const lid = door([-0.75, 1.15, 1.45]);
  door([1.0, 0.2, 2.7], [-1.42, 0, 0.35]);

  // Boulders: a ball pushed in and out until it looks broken off something.
  const boulder = mergeVertices(new THREE.IcosahedronGeometry(1, 11).deleteAttribute('uv').deleteAttribute('normal'));
  const bp = boulder.attributes.position;
  const w = new THREE.Vector3();
  for (let i = 0; i < bp.count; i++) {
    w.fromBufferAttribute(bp, i);
    let k = 0.78 + 0.5 * (noise(w.x * 1.7 + w.z * 0.6 + 5, w.y * 1.7 - w.z * 1.3 + 5) - 0.3) + 0.12 * noise(w.x * 6 + w.z * 3 + 9, w.y * 6 - w.z * 5 + 30);
    // Flat faces where it split.
    for (const [x, y, z, d] of [[0.7, 0.5, 0.5, 0.74], [-0.8, 0.3, 0.5, 0.7], [0.1, 0.9, -0.42, 0.68], [-0.3, 0.2, -0.93, 0.72], [0.9, -0.2, -0.4, 0.76]]) k = Math.min(k, d / Math.max(0.01, w.x * x + w.y * y + w.z * z));
    bp.setXYZ(i, w.x * k, w.y * k, w.z * k);
  }
  boulder.computeVertexNormals();
  paint(boulder, 0x6a6764, ROCK);
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const field = (geo, list, shadow) => {
    const m = new THREE.InstancedMesh(geo, solid, list.length);
    list.forEach(([x, y, z, k, tall, a, b], i) => m.setMatrixAt(i, M.compose(w.set(x, y, z), Q.setFromEuler(E.set(b, a, b * 0.7)), new THREE.Vector3(k, k * tall, k))));
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = shadow;
    scene.add(m);
    return m;
  };
  const rocks = [[2.6, 1.9, 0.5], [-2.5, 2.2, 0.36], [0.2, 2.2, 0.3], [2.9, -1.2, 0.7], [-3.1, 0.4, 0.55], [4.6, -3.4, 1.1], [-5.6, -2.8, 0.8], [6.4, 1.8, 0.45]].map(([x, z, k]) => [x, height(x, z) + k * 0.25, z, k * 1.25, 0.8, k * 9, 0.2]);
  for (let i = 0; i < 120; i++) {
    const a = rnd() * 6.28; const r = 8 + 52 * rnd() ** 0.8; const k = 0.12 + 1.5 * rnd() ** 4 * Math.min(1, r / 24);
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    if (Math.hypot(x + 4, z - 9) > 5) rocks.push([x, height(x, z) + k * 0.15, z, k, 0.6 + rnd() * 0.5, rnd() * 6, rnd() * 0.5]);
  }
  field(boulder, rocks, true);

  // Conifers bent by the wind, on the slopes below.
  const parts = [];
  for (let k = 0; k < 9; k++) {
    const t = k / 9;
    const g = new THREE.ConeGeometry(0.95 * (1 - t) + 0.1, 0.95 - t * 0.3, 18, 2, true);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      // Ragged skirts that hang down between the branches.
      const a = Math.atan2(q.getZ(i), q.getX(i));
      const lowRim = q.getY(i) < 0 ? 1 : 0;
      const s = 1 + lowRim * 0.3 * Math.sin(a * 6 + k * 2.4);
      q.setXYZ(i, q.getX(i) * s, q.getY(i) - lowRim * 0.12 * (s - 0.7), q.getZ(i) * s);
    }
    g.computeVertexNormals();
    g.translate(0, 0.75 + k * 0.44, 0);
    parts.push(g.toNonIndexed());
  }
  parts.push(new THREE.CylinderGeometry(0.07, 0.12, 1.2, 8).translate(0, 0.3, 0).toNonIndexed());
  const tree = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const all = parts.map((g) => g.attributes[name].array);
    const out = new Float32Array(all.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of all) { out.set(a, at); at += a.length; }
    tree.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  paint(tree, 0x1c2a22, TREE);
  const wood = [];
  for (let i = 0; i < 900 && wood.length < 260; i++) {
    const a = rnd() * 6.28; const r = 17 + 54 * rnd();
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    // They keep together, and leave the view to the sunrise open.
    const off = Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap)));
    if (noise(x * 0.07 + 20, z * 0.07 + 20) < 0.5 || off < 0.16 + 5 / r || Math.hypot(x + 4, z - 9) < 12) continue;
    wood.push([x, height(x, z) - 0.2, z, 0.75 + rnd() * 0.75, 1.1 + rnd() * 0.5, rnd() * 6, (rnd() - 0.5) * 0.09]);
  }
  const trees = field(tree, wood, true);

  // The station's aerial, still standing.
  add(new THREE.CylinderGeometry(0.05, 0.12, 11, 16), 0x2f3336, METAL, [-7, 5, -7], [0, 0, 0.09]);
  for (const y of [5, 7, 9]) box(2.6 - y * 0.18, 0.06, 0.06, 0x2f3336, METAL, [-7 - (y - 5) * 0.09, y, -7], [0, 0.5, 0.09], 0.02);
  for (const [x, z] of [[-10.5, -8], [-5.2, -10.4], [-5.4, -3.8]]) {
    const from = new THREE.Vector3(-7.4, 8.6, -7); const to = new THREE.Vector3(x, height(x, z), z);
    const wire = add(new THREE.CylinderGeometry(0.012, 0.012, from.distanceTo(to), 6), 0x2f3336, METAL, from.clone().lerp(to, 0.5).toArray());
    wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  }

  const points = (n, place, frag, size, blend) => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) { p.set(place(), i * 3); r[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: blend, uniforms: { uTime: time, uPx: px },
      vertexShader: `attribute float aR; uniform float uTime, uPx; varying float vA; varying float vR; void main() { vR = aR; vec3 p = position; ${size}
        vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = clamp(s * uPx / max(0.3, -q.z), 1.0, 160.0); }`,
      fragmentShader: `varying float vA; varying float vR; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; ${frag}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const R = () => Math.random() - 0.5;
  const dust = points(34, () => [R() * 2.4, 0, 0.9 + R() * 0.8], 'gl_FragColor = vec4(vec3(0.34, 0.31, 0.33), vA * smoothstep(1.0, 0.0, d) * 0.2);',
    'float t = fract(aR * 7.3 + uTime * 0.11); p += vec3(t * 2.6 + sin(aR * 40.0 + uTime * 0.4) * t, 1.0 + t * 7.5, 0.8 * t); vA = smoothstep(0.0, 0.12, t) * (1.0 - t); float s = 0.8 + t * 3.4;', THREE.NormalBlending);
  dust.renderOrder = 2;
  const snow = points(900, () => [R() * 30, Math.random() * 14, R() * 30], 'gl_FragColor = vec4(vec3(1.5, 1.25, 1.15), vA * smoothstep(1.0, 0.2, d));',
    'p.y = mod(p.y - uTime * (0.7 + aR * 0.6), 14.0) - 1.0; p.x += sin(uTime * 0.6 + aR * 30.0) * 0.6 + uTime * 0.5; p.xz = mod(p.xz - cameraPosition.xz + 15.0, 30.0) - 15.0 + cameraPosition.xz; vA = 0.75; float s = 0.02 + aR * 0.03;', THREE.NormalBlending);
  snow.renderOrder = 3;

  const look = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  return {
    scene, camera,
    setTier(t) {
      snow.geometry.setDrawRange(0, t.id === 'low' ? 260 : 900);
      dust.geometry.setDrawRange(0, t.id === 'low' ? 14 : 34);
      trees.count = t.id === 'low' ? 60 : wood.length;
      sun.castShadow = t.shadow > 0;
      sun.shadow.mapSize.setScalar(Math.max(512, t.shadow * 2));
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      solid.needsUpdate = true;
    },
    update(t, aspect, h) {
      time.value = t;
      px.value = h * 0.9;
      // Stumble out backwards, then turn to the sunrise as you walk away.
      const k = Math.min(1, t / 14);
      const e = k * k * (3 - 2 * k);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 74 : 56;
      camera.position.set(-1.2 - e * 4.6, 1.5 + e * 1.5 + Math.sin(t * 1.3) * 0.02, 5.6 + e * 6.4);
      camera.position.y += Math.max(0, height(camera.position.x, camera.position.z));
      look.set(0.2 + e * 3.2, 1.5 + e * 1.1, -e * 4);
      camera.lookAt(look);
      lid.rotation.x = -Math.min(1.35, Math.max(0, t - 1.1) ** 2 * 1.6);
      lid.position.set(-0.75, 1.15 - Math.min(1, Math.max(0, t - 1.1) ** 2) * 0.85, 1.45 + Math.min(1, Math.max(0, t - 1.1) ** 2) * 0.9);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      sky.uniforms.uInv.value.copy(inv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()).invert());
    },
  };
}
