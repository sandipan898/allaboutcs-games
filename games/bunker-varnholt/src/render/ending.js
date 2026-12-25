// Dawn on the mountain: what you see after the lift. A scene of its own, drawn
// with two small shaders, so the bunker can stay as it is behind it.
import * as THREE from 'three';
import { fullscreen } from './surfaces.js';

const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
const vec3 SUN = vec3(0.486, 0.139, -0.863);
vec3 air(vec3 d) {
  float h = max(d.y, 0.0);
  float s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(0.95, 0.52, 0.32), vec3(0.20, 0.30, 0.52), smoothstep(0.0, 0.34, h));
  c = mix(c, vec3(0.05, 0.09, 0.22), smoothstep(0.25, 1.0, h));
  c = mix(c * vec3(0.55, 0.66, 0.9), c, 0.35 + 0.65 * smoothstep(-0.4, 0.9, dot(normalize(d.xz), normalize(SUN.xz))));
  return c + vec3(1.0, 0.55, 0.25) * (pow(s, 12.0) * 0.45 + pow(s, 90.0) * 0.9);
}`;

const height = (x, z) => {
  const r = Math.hypot(x, z);
  const roll = Math.sin(x * 0.11 + 1) * Math.cos(z * 0.09) * 1.1 + Math.sin(x * 0.31 + z * 0.23) * 0.28 + Math.sin(x * 0.9 - z * 0.7) * 0.05;
  return roll * Math.min(1, Math.max(0, (r - 4) / 9)) - Math.max(0, r - 26) * 0.24;
};

export function createEnding() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  const time = { value: 0 };
  const px = { value: 700 };

  const sky = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uInv: { value: new THREE.Matrix4() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform mat4 uInv; ${NOISE}
      void main() {
        vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 d = normalize(q.xyz / q.w - cameraPosition);
        vec3 c = air(d);
        float streak = fbm(vec2(atan(d.x, -d.z) * 3.0, d.y * 22.0 + 3.0));
        c = mix(c, vec3(1.15, 0.62, 0.42), smoothstep(0.5, 0.78, streak) * smoothstep(0.02, 0.12, d.y) * smoothstep(0.5, 0.2, d.y) * 0.6);
        if (d.y > 0.12) c += step(0.9975, hash(floor(d.xy * 260.0))) * smoothstep(0.35, 0.8, d.y) * 0.5;
        float a = atan(d.x, -d.z);
        // Three ranges of peaks, the far ones paler.
        for (int i = 0; i < 3; i++) {
          float k = float(i);
          float n = fbm(vec2(a * (4.0 + k * 2.2) + k * 31.0, k * 9.0));
          float ridge = (0.21 - k * 0.055) + (n - 0.45) * (0.42 - k * 0.09);
          float in_ = smoothstep(ridge + 0.0025, ridge - 0.0025, d.y);
          float face = fbm(vec2(a * 26.0 + d.y * 34.0, d.y * 60.0 - a * 14.0 + k * 5.0));
          vec3 snow = mix(vec3(0.16, 0.22, 0.38), vec3(0.95, 0.60, 0.46), smoothstep(0.42, 0.62, face) * smoothstep(-0.06, 0.1, d.y));
          c = mix(c, mix(air(normalize(vec3(d.x, 0.03, d.z))), snow, 0.35 + k * 0.2), in_);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const quad = fullscreen(sky);
  quad.renderOrder = -1;
  scene.add(quad);

  const solid = new THREE.ShaderMaterial({
    vertexColors: true, uniforms: { uTime: time },
    vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vC; void main() { vC = color; vN = mat3(modelMatrix) * normal; vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 vN; varying vec3 vP; varying vec3 vC; uniform float uTime; ${NOISE}
      void main() {
        vec3 n = normalize(vN);
        float white = step(0.85, vC.b);
        vec3 vC2 = vC;
        vec3 toEye = cameraPosition - vP;
        float dist = length(toEye);
        if (white > 0.5) { float e = 0.12; vec2 p = vP.xz * 1.7; float h = fbm(p); n = normalize(n + vec3(h - fbm(p + vec2(e, 0.0)), 0.0, h - fbm(p + vec2(0.0, e))) * 2.6); }
        else vC2 *= 0.62 + 0.75 * fbm(vP.xy * 2.3 + vP.z * 1.7) * (0.75 + 0.5 * vn(vec2(vP.x * 9.0 + vP.z * 9.0, vP.y * 0.8)));
        float sun = max(dot(n, SUN), 0.0);
        // The hatch throws a long shadow away from the sun.
        float side = dot(vP.xz, vec2(SUN.z, -SUN.x) / length(SUN.xz));
        float along = -dot(vP.xz, normalize(SUN.xz));
        float shade = white * smoothstep(2.7, 2.0, abs(side)) * smoothstep(0.0, 1.0, along) * smoothstep(17.0, 9.0, along);
        vec3 light = vec3(3.2, 1.75, 0.95) * sun * (1.0 - shade * 0.9) + mix(vec3(0.20, 0.26, 0.42), vec3(0.30, 0.40, 0.66), n.y * 0.5 + 0.5);
        vec3 c = vC2 * light;
        vec3 v = toEye / dist;
        float glint = step(0.994, hash(floor(vP.xz * 42.0))) * pow(max(dot(reflect(-SUN, n), v), 0.0), 8.0);
        c += white * (glint * 5.0 + pow(1.0 - max(dot(n, v), 0.0), 4.0) * vec3(0.35, 0.22, 0.2)) * (1.0 - shade);
        c = mix(c, air(normalize(vec3(-v.x, 0.02, -v.z))), 1.0 - exp(-max(0.0, dist - 14.0) * 0.022));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const paint = (g, hex) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const ground = new THREE.PlaneGeometry(150, 150, 110, 110).rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  ground.computeVertexNormals();
  scene.add(new THREE.Mesh(paint(ground, 0xf2f4fa), solid));

  const add = (geo, hex, at, rot = [0, 0, 0]) => { const m = new THREE.Mesh(paint(geo, hex), solid); m.position.set(...at); m.rotation.set(...rot); scene.add(m); return m; };
  const box = (w, h, d, hex, at, rot) => add(new THREE.BoxGeometry(w, h, d), hex, at, rot);
  // The lift head: a concrete mouth in the snow, its roof already coming down.
  box(0.6, 2.9, 3, 0x6f6e68, [-1.7, 1.2, 0]);
  box(0.6, 2.9, 3, 0x6f6e68, [1.7, 1.2, 0]);
  box(4.4, 0.55, 3.4, 0x7a7972, [0, 2.75, -0.1], [0.05, 0, -0.07]);
  box(4.5, 0.3, 3.5, 0xf2f4fa, [0, 3.14, -0.1], [0.05, 0, -0.07]);
  box(2.9, 2.6, 0.1, 0x040405, [0, 1.1, 0.7]);
  const lid = box(1.4, 2.5, 0.12, 0x4d5a44, [-0.75, 1.15, 1.45], [0, 0, 0]);
  box(1.4, 2.5, 0.12, 0x4d5a44, [1.0, 0.2, 2.7], [-1.42, 0, 0.35]);
  for (const [x, z, k] of [[2.6, 1.9, 0.5], [-2.5, 2.2, 0.36], [0.2, 2.2, 0.3], [2.9, -1.2, 0.7], [-3.1, 0.4, 0.55]]) add(new THREE.DodecahedronGeometry(k), 0x5d5e60, [x, height(x, z) + k * 0.3, z], [k * 9, k * 5, 0]);
  // The station's aerial, still standing.
  add(new THREE.CylinderGeometry(0.05, 0.12, 11, 6), 0x2f3336, [-7, 5, -7], [0, 0, 0.09]);
  for (const y of [5, 7, 9]) box(2.6 - y * 0.18, 0.06, 0.06, 0x2f3336, [-7 - (y - 5) * 0.09, y, -7], [0, 0.5, 0.09]);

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
  const dust = points(34, () => [R() * 2.4, 0, 0.9 + R() * 0.8], 'gl_FragColor = vec4(vec3(0.34, 0.31, 0.33), vA * smoothstep(1.0, 0.1, d) * 0.34);',
    'float t = fract(aR * 7.3 + uTime * 0.11); p += vec3(t * 2.6 + sin(aR * 40.0 + uTime * 0.4) * t, 1.0 + t * 7.5, 0.8 * t); vA = smoothstep(0.0, 0.12, t) * (1.0 - t); float s = 0.8 + t * 3.4;', THREE.NormalBlending);
  dust.renderOrder = 2;
  const snow = points(900, () => [R() * 30, Math.random() * 14, R() * 30], 'gl_FragColor = vec4(vec3(1.5, 1.25, 1.15), vA * smoothstep(1.0, 0.2, d));',
    'p.y = mod(p.y - uTime * (0.7 + aR * 0.6), 14.0) - 1.0; p.x += sin(uTime * 0.6 + aR * 30.0) * 0.6 + uTime * 0.5; p.xz = mod(p.xz - cameraPosition.xz + 15.0, 30.0) - 15.0 + cameraPosition.xz; vA = 0.75; float s = 0.02 + aR * 0.03;', THREE.NormalBlending);
  snow.renderOrder = 3;

  const look = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  return {
    scene, camera,
    setTier(t) { snow.geometry.setDrawRange(0, t.id === 'low' ? 260 : 900); dust.geometry.setDrawRange(0, t.id === 'low' ? 14 : 34); },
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
