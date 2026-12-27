// Everything short-lived: sparks, smoke, tracers, bullet holes, glows, casings,
// flying debris and dust in the air. Each kind is one draw call.
import * as THREE from 'three';
import { LEVEL, ROOMS, S } from '../sim/level.js';
import { groundUnder } from '../sim/world.js';
import { Builder } from './builder.js';

const COUNT = ROOMS.length;
const V = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const SCALE = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);
const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function quads(max, attrs, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const out = {};
  for (const [name, size] of Object.entries(attrs)) {
    out[name] = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
    out[name].setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, out[name]);
  }
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return { mesh, g, attrs: out, max };
}

// Colour is written already multiplied by alpha, so one blend mode does both
// smoke (alpha) and fire (no alpha, purely added).
const BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

const PART_VERT = /* glsl */ `
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
uniform float uTime;
varying vec2 vP; varying vec4 vC; varying float vK; flat varying float vType; flat varying float vClose;
void main() {
  float age = uTime - iA.w;
  float k = age / iB.w;
  vType = iD.x; vK = k; vP = position.xy; vC = iC;
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = iD.z;
  float t = drag > 0.0 ? (1.0 - exp(-drag * age)) / drag : age;
  vec3 p = iA.xyz + iB.xyz * t + vec3(0.0, -0.5 * iD.y * age * age, 0.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  // Smoke and steam thin out next to the eye instead of filling the screen.
  vClose = iD.x > 0.5 && iD.x < 1.5 ? smoothstep(0.4, 3.0, -mv.z) : 1.0;
  float size = iC.w;
  if (iD.x < 0.5) {
    // Sparks stretch along their motion.
    vec3 v = (viewMatrix * vec4(iB.xyz * exp(-drag * age) - vec3(0.0, iD.y * age, 0.0), 0.0)).xyz;
    vec2 d = normalize(v.xy + vec2(1e-4, 0.0));
    float len = size + min(length(v), 14.0) * 0.012;
    mv.xy += d * position.y * len + vec2(-d.y, d.x) * position.x * size * (1.0 - k * 0.6);
  } else {
    if (iD.x < 1.5) size *= 0.45 + 1.4 * sqrt(k);
    if (iD.x > 1.5 && iD.x < 2.5) size *= 1.0 + k;
    float a = iD.w * 6.28 + age * (iD.w - 0.5) * 1.5;
    mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size;
  }
  gl_Position = projectionMatrix * mv;
}`;

const PART_FRAG = /* glsl */ `
varying vec2 vP; varying vec4 vC; varying float vK; flat varying float vType; flat varying float vClose;
void main() {
  float r = length(vP);
  vec3 col = vC.rgb;
  float a, cover;
  if (vType < 0.5) {
    a = smoothstep(1.0, 0.2, abs(vP.x)) * smoothstep(1.0, 0.4, abs(vP.y)) * (1.0 - vK * vK);
    cover = 0.0;
  } else if (vType < 1.5) {
    float n = 0.75 + 0.25 * sin(vP.x * 5.0 + 1.3) * sin(vP.y * 6.0 + vK * 3.0);
    a = smoothstep(1.0, 0.1, r) * (1.0 - vK) * smoothstep(0.0, 0.06, vK) * 0.42 * n;
    cover = 1.0;
  } else if (vType < 2.5) {
    a = smoothstep(1.0, 0.0, r) * (1.0 - vK);
    a *= a;
    cover = 0.0;
  } else {
    a = step(abs(vP.x) * 0.8 + abs(vP.y), 0.9) * (1.0 - vK * vK);
    cover = 1.0;
  }
  a *= vClose;
  // Fade after the tone curve where the screen is written directly: fading first
  // would let the curve brighten thin smoke until it glows.
  gl_FragColor = vec4(col, 1.0);
  ${TAIL}
  #ifdef TONE_MAPPING
    a *= mix(0.85, 1.0, cover);
  #endif
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;

export function createEffects(scene, materials) {
  const time = { value: 0 };
  const lamp = materials.shared.uLamp;

  // --- particles
  const partMat = new THREE.ShaderMaterial({ vertexShader: PART_VERT, fragmentShader: PART_FRAG, uniforms: { uTime: time }, ...BLEND });
  const parts = quads(1400, { iA: 4, iB: 4, iC: 4, iD: 4 }, partMat);
  parts.attrs.iB.array.fill(1);
  parts.attrs.iA.array.fill(-99);
  parts.mesh.renderOrder = 6;
  scene.add(parts.mesh);
  let head = 0;
  let limit = 1400;
  let dirtyFrom = -1;
  let dirtyCount = 0;
  const emit = (x, y, z, vx, vy, vz, life, r, g, b, size, type, grav = 0, drag = 0) => {
    const i = head;
    head = (head + 1) % limit;
    const { iA, iB, iC, iD } = parts.attrs;
    iA.setXYZW(i, x, y, z, time.value);
    iB.setXYZW(i, vx, vy, vz, life);
    iC.setXYZW(i, r, g, b, size);
    iD.setXYZW(i, type, grav, drag, Math.random());
    if (dirtyFrom < 0) dirtyFrom = i;
    dirtyCount++;
  };
  const SPARK = 0; const SMOKE = 1; const FIRE = 2; const CHIP = 3;
  const rnd = (s) => (Math.random() - 0.5) * 2 * s;

  // --- glowing sprites: lamps (fixed) and everything that moves (rewritten each frame)
  const GLOW_FRAG = `varying vec2 vP; varying vec3 vC; flat varying float vShaft;
    void main() {
      float a;
      if (vShaft > 0.5) { float y = vP.y * 0.5 + 0.5; float w = mix(1.0, 0.28, y); a = smoothstep(w, w * 0.1, abs(vP.x)) * y * y * 0.10; }
      else { float r = length(vP); a = max(0.0, 1.0 - r); a = a * a * a + 0.5 * smoothstep(0.22, 0.0, r); }
      gl_FragColor = vec4(vC * a, 0.0);
      ${TAIL}
    }`;
  const shafts = { value: 1 };
  const lampGlow = quads(LEVEL.lamps.length * 2, { iA: 4, iB: 4 }, new THREE.ShaderMaterial({
    uniforms: { uLamp: lamp, uShafts: shafts }, fragmentShader: GLOW_FRAG, ...BLEND,
    vertexShader: `attribute vec4 iA; attribute vec4 iB; uniform float uShafts; uniform vec3 uLamp[${COUNT * 3}]; varying vec2 vP; varying vec3 vC; flat varying float vShaft;
      void main() {
        vP = position.xy; vShaft = iB.y; vC = uLamp[int(iB.x)] * iB.z;
        vec4 mv = viewMatrix * vec4(iA.xyz, 1.0);
        if (vShaft > 0.5) {
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), iA.xyz - cameraPosition));
          vec3 p = iA.xyz + side * position.x * iB.w + vec3(0.0, (position.y - 1.0) * 0.5 * iA.w, 0.0);
          mv = viewMatrix * vec4(p, 1.0);
          vC *= smoothstep(0.6, 2.5, length(iA.xz - cameraPosition.xz)) * uShafts;
        } else { mv.xyz -= normalize(mv.xyz) * 0.12; mv.xy += position.xy * iA.w; }
        gl_Position = projectionMatrix * mv;
        if (dot(vC, vec3(1.0)) < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
  }));
  LEVEL.lamps.forEach((l, i) => {
    const id = l.group * COUNT + l.room;
    const big = l.group === 0 ? 0.75 : 0.55;
    lampGlow.attrs.iA.setXYZW(i * 2, l.x, l.y - (l.group ? 0 : 0.08), l.z, big);
    lampGlow.attrs.iB.setXYZW(i * 2, id, 0, l.group === 0 ? 0.5 : 1.1, 0);
    const f = LEVEL.floor[(Math.floor(-l.z) + 2) * 60 + Math.floor(l.x) + 17];
    const h = Math.min(6, l.y - f - 0.2);
    lampGlow.attrs.iA.setXYZW(i * 2 + 1, l.x, l.y - 0.08, l.z, h);
    lampGlow.attrs.iB.setXYZW(i * 2 + 1, id, 1, l.group === 0 ? 0.55 : 0, 0.5 + h * 0.34);
  });
  lampGlow.mesh.renderOrder = 5;
  scene.add(lampGlow.mesh);

  const glows = quads(128, { iA: 4, iC: 4 }, new THREE.ShaderMaterial({
    uniforms: {}, fragmentShader: GLOW_FRAG, ...BLEND,
    vertexShader: `attribute vec4 iA; attribute vec4 iC; varying vec2 vP; varying vec3 vC; flat varying float vShaft;
      void main() { vP = position.xy; vC = iC.rgb; vShaft = 0.0; vec4 mv = viewMatrix * vec4(iA.xyz, 1.0); mv.xyz -= normalize(mv.xyz) * iC.w; mv.xy += position.xy * iA.w; gl_Position = projectionMatrix * mv; }`,
  }));
  glows.mesh.renderOrder = 7;
  scene.add(glows.mesh);
  let glowCount = 0;

  // --- beams: enemy bolts and the player's tracers
  const beams = quads(180, { iA: 4, iB: 3, iC: 3 }, new THREE.ShaderMaterial({
    uniforms: {}, ...BLEND,
    vertexShader: `attribute vec4 iA; attribute vec3 iB; attribute vec3 iC; varying vec2 vP; varying vec3 vC;
      void main() {
        vP = position.xy; vC = iC;
        vec4 a = viewMatrix * vec4(iA.xyz, 1.0), b = viewMatrix * vec4(iB, 1.0);
        vec3 p = mix(a.xyz, b.xyz, position.y * 0.5 + 0.5);
        vec3 side = normalize(cross(b.xyz - a.xyz, p));
        p += side * position.x * iA.w;
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC;
      void main() { float a = smoothstep(1.0, 0.0, abs(vP.x)); a *= a * smoothstep(-1.0, 0.6, vP.y); gl_FragColor = vec4(vC * a, 0.0); ${TAIL} }`,
  }));
  beams.mesh.renderOrder = 7;
  scene.add(beams.mesh);
  let beamCount = 0;
  const tracers = [];
  const zaps = [];

  // --- decals and blob shadows
  const decalMat = (frag) => new THREE.ShaderMaterial({
    ...BLEND, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: `attribute vec4 iA; attribute vec4 iQ; attribute vec2 iC; varying vec2 vP; varying vec2 vC;
      vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main() { vP = position.xy; vC = iC; gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + turn(iQ, vec3(position.xy * iA.w, 0.0)), 1.0); }`,
    fragmentShader: frag,
  });
  const decals = quads(160, { iA: 4, iQ: 4, iC: 2 }, decalMat(`varying vec2 vP; varying vec2 vC;
    void main() {
      float r = length(vP), t = atan(vP.y, vP.x);
      float ragged = 0.16 * sin(t * 5.0 + vC.y * 40.0) + 0.1 * sin(t * 11.0 + vC.y * 90.0);
      float a;
      vec3 c = vec3(0.012);
      if (vC.x < 0.5) { a = smoothstep(0.42, 0.24, r + ragged * 0.3) + 0.4 * smoothstep(1.0, 0.3, r + ragged); c = mix(vec3(0.10), c, smoothstep(0.6, 0.3, r)); }
      else a = 0.85 * smoothstep(1.0, 0.1, r + ragged);
      a = min(a, 0.95);
      gl_FragColor = vec4(c * a, a);
      ${TAIL}
    }`));
  decals.mesh.renderOrder = 2;
  scene.add(decals.mesh);
  let decalHead = 0;
  let decalLimit = 160;
  const decal = (x, y, z, nx, ny, nz, size, type) => {
    const i = decalHead;
    decalHead = (decalHead + 1) % decalLimit;
    Q.setFromUnitVectors(FWD, V.set(nx, ny, nz));
    decals.attrs.iA.setXYZW(i, x + nx * 0.008, y + ny * 0.008, z + nz * 0.008, size);
    decals.attrs.iQ.setXYZW(i, Q.x, Q.y, Q.z, Q.w);
    decals.attrs.iC.setXY(i, type, Math.random());
    for (const a of Object.values(decals.attrs)) a.needsUpdate = true;
  };
  const blobs = quads(32, { iA: 4, iQ: 4, iC: 2 }, decalMat(`varying vec2 vP; varying vec2 vC;
    void main() { float a = vC.x * smoothstep(1.0, 0.1, length(vP)); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`));
  blobs.mesh.renderOrder = 1;
  scene.add(blobs.mesh);
  let blobCount = 0;

  // --- debris: tumbling boxes in three materials, plus brass casings
  const unit = (layer, color, metal) => new Builder().box(1, 1, 1, { layer, color, metal, scale: 0.6 }).build();
  const kinds = {
    wood: new THREE.InstancedMesh(unit(S.plank, 0xc9a878, 0), materials.things, 60),
    metal: new THREE.InstancedMesh(unit(8, 0x8a8f90, 0.5), materials.things, 60),
    stone: new THREE.InstancedMesh(unit(S.concrete, 0xffffff, 0), materials.things, 60),
    casing: new THREE.InstancedMesh(new Builder().cyl(0.5, 0.5, 1, 6, { color: 0xd8a545, metal: 0.9 }).build(), materials.things, 40),
  };
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const m of Object.values(kinds)) {
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, none);
    m.userData.items = [];
    m.userData.next = 0;
    scene.add(m);
  }
  let debrisK = 1;
  let physics = null;
  let world = null;

  function debris(kind, x, y, z, sx, sy, sz, vx, vy, vz, tint) {
    const mesh = kinds[kind];
    const cap = Math.max(4, Math.floor(mesh.count * debrisK));
    const slot = mesh.userData.next % cap;
    mesh.userData.next++;
    const old = mesh.userData.items[slot];
    if (old?.body) physics.remove(old.body);
    Q.setFromEuler(new THREE.Euler(rnd(3), rnd(3), rnd(3)));
    const it = { x, y, z, vx, vy, vz, q: Q.clone(), wx: rnd(14), wy: rnd(14), wz: rnd(14), sx, sy, sz, t: 0, rest: false, body: null, room: 0 };
    mesh.userData.items[slot] = it;
    if (physics?.ready && kind !== 'casing') it.body = physics.addBox(it);
    if (tint) mesh.setColorAt(slot, tint);
    return it;
  }

  function stepDebris(dt) {
    for (const mesh of Object.values(kinds)) {
      let moved = false;
      mesh.userData.items.forEach((it, i) => {
        if (it.rest) return;
        moved = true;
        it.t += dt;
        if (it.body) {
          physics.read(it.body, it);
          if (it.t > 0.5 && it.body.isSleeping()) it.rest = false;
        } else {
          it.vy -= 13 * dt;
          it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
          Q.set(it.wx * dt * 0.5, it.wy * dt * 0.5, it.wz * dt * 0.5, 0).multiply(it.q);
          it.q.x += Q.x; it.q.y += Q.y; it.q.z += Q.z; it.q.w += Q.w;
          it.q.normalize();
          const g = groundUnder(world, it.x, it.z, it.y + 0.3, 0.02);
          const h = Math.min(it.sx, it.sy, it.sz) / 2;
          if (it.y < g + h) {
            it.y = g + h;
            if (Math.abs(it.vy) < 1.2) { it.rest = true; } else {
              it.vy *= -0.35; it.vx *= 0.6; it.vz *= 0.6; it.wx *= 0.6; it.wy *= 0.6; it.wz *= 0.6;
              if (mesh === kinds.casing && it.t < 1.4) fx.onCasing?.(it);
            }
          }
          if (!Number.isFinite(g)) it.rest = true;
        }
        mesh.setMatrixAt(i, M.compose(V.set(it.x, it.y, it.z), it.q, SCALE.set(it.sx, it.sy, it.sz)));
      });
      if (moved) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // --- dust in the air (snow, in the ending)
  const DUST = 420;
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: DUST * 3 }, () => Math.random()), 3));
  const dustU = { uTime: time, uBox: { value: new THREE.Vector3(9, 4, 9) }, uDrift: { value: new THREE.Vector3(0.05, -0.03, 0.04) }, uColor: { value: new THREE.Color(0.1, 0.1, 0.1) }, uSize: { value: 0.008 }, uH: { value: 800 } };
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: dustU, ...BLEND,
    vertexShader: `uniform float uTime, uSize, uH; uniform vec3 uBox, uDrift; varying float vA;
      void main() {
        vec3 p = position * uBox + uDrift * uTime * (0.6 + position.x) + 0.12 * sin(uTime * 0.7 + position.yzx * 40.0);
        p = mod(p - cameraPosition, uBox) - uBox * 0.5;
        vec4 mv = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.0, uSize * (0.6 + position.z) * uH / max(0.3, -mv.z));
        vA = smoothstep(0.5, 0.36, max(abs(p.x) / uBox.x, abs(p.z) / uBox.z)) * smoothstep(0.25, 0.8, -mv.z);
      }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main() { float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vA; gl_FragColor = vec4(uColor * a, 0.0); ${TAIL} }`,
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 8;
  scene.add(dust);

  // --- the two lights that move
  const flash = [new THREE.PointLight(0xffb870, 0, 14, 2), new THREE.PointLight(0xff8a3a, 0, 20, 2)];
  flash.forEach((l) => scene.add(l));
  const decay = [22, 7];

  const col = new THREE.Color();
  const fx = {
    time, dustU, dust, flash, onCasing: null, kinds, lampGlow,
    setWorld(w, p) {
      world = w;
      physics = p;
      for (const m of Object.values(kinds)) {
        m.userData.items = [];
        for (let i = 0; i < m.count; i++) m.setMatrixAt(i, none);
        m.instanceMatrix.needsUpdate = true;
      }
      decals.attrs.iA.array.fill(0);
      decals.attrs.iA.needsUpdate = true;
      parts.attrs.iA.array.fill(-99);
      parts.attrs.iA.needsUpdate = true;
      tracers.length = zaps.length = 0;
    },
    setTier(t) {
      limit = t.particles;
      parts.g.instanceCount = limit;
      head = 0;
      decalLimit = t.decals;
      decals.g.instanceCount = decalLimit;
      decalHead = 0;
      debrisK = t.debris / 110;
      // Painted beams are only needed where the mist itself is not lit.
      shafts.value = t.air ? 0 : 1;
      dg.setDrawRange(0, t.dust);
    },
    glow(x, y, z, size, r, g, b, pull = 0.1) {
      if (glowCount >= glows.max) return;
      glows.attrs.iA.setXYZW(glowCount, x, y, z, size);
      glows.attrs.iC.setXYZW(glowCount++, r, g, b, pull);
    },
    beam(ax, ay, az, bx, by, bz, w, r, g, b) {
      if (beamCount >= beams.max) return;
      beams.attrs.iA.setXYZW(beamCount, ax, ay, az, w);
      beams.attrs.iB.setXYZ(beamCount, bx, by, bz);
      beams.attrs.iC.setXYZ(beamCount++, r, g, b);
    },
    blob(x, y, z, size, a) {
      if (blobCount >= blobs.max) return;
      blobs.attrs.iA.setXYZW(blobCount, x, y + 0.02, z, size);
      blobs.attrs.iQ.setXYZW(blobCount, -Math.SQRT1_2, 0, 0, Math.SQRT1_2);
      blobs.attrs.iC.setXY(blobCount++, a, 0);
    },
    light(i, x, y, z, power, color) {
      flash[i].position.set(x, y, z);
      flash[i].intensity = power;
      flash[i].color.set(color);
    },
    tracer(a, b) {
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (len > 2) tracers.push({ a, b, len, d: 0.6 });
    },
    sparks(x, y, z, nx, ny, nz, n = 10, speed = 5, r = 9, g = 5, b = 1.6) {
      n = Math.ceil(n * Math.min(1, limit / 700));
      for (let i = 0; i < n; i++) emit(x, y, z, nx * speed * Math.random() + rnd(speed * 0.55), ny * speed * Math.random() + rnd(speed * 0.55) + 1, nz * speed * Math.random() + rnd(speed * 0.55), 0.18 + Math.random() * 0.4, r, g, b, 0.009 + Math.random() * 0.008, SPARK, 11, 1.5);
    },
    smoke(x, y, z, n, size, grey, rise = 0.5, spread = 0.4, life = 1.4) {
      n = Math.ceil(n * Math.min(1, limit / 900));
      for (let i = 0; i < n; i++) emit(x + rnd(spread * 0.4), y + rnd(spread * 0.3), z + rnd(spread * 0.4), rnd(spread), rise * (0.4 + Math.random()), rnd(spread), life * (0.6 + Math.random() * 0.8), grey, grey * 0.97, grey * 0.93, size * (0.6 + Math.random() * 0.7), SMOKE, 0, 1.6);
    },
    debris,
    chips(x, y, z, nx, ny, nz, n, shade) {
      n = Math.ceil(n * Math.min(1, limit / 900));
      for (let i = 0; i < n; i++) emit(x, y, z, nx * 2.4 * Math.random() + rnd(1.4), ny * 2 + 1 + rnd(1.2), nz * 2.4 * Math.random() + rnd(1.4), 0.4 + Math.random() * 0.4, shade, shade * 0.96, shade * 0.9, 0.01 + Math.random() * 0.018, CHIP, 11, 0.5);
    },
    fire(x, y, z, n, size, speed) {
      n = Math.ceil(n * Math.min(1, limit / 900));
      for (let i = 0; i < n; i++) emit(x, y, z, rnd(speed), Math.random() * speed, rnd(speed), 0.22 + Math.random() * 0.4, 7, 2.6, 0.6, size * (0.5 + Math.random()), FIRE, -2, 3.4);
    },
    // A tongue of burning fuel, thrown the way the nozzle points.
    flame(x, y, z, dx, dy, dz) {
      const v = 7 + Math.random() * 5;
      emit(x, y, z, dx * v + rnd(0.9), dy * v + rnd(0.7) + 0.5, dz * v + rnd(0.9), 0.4 + Math.random() * 0.35, 1.9, 0.62, 0.12, 0.14 + Math.random() * 0.18, FIRE, -2.5, 1.1);
      if (Math.random() < 0.3) emit(x + dx, y + dy, z + dz, dx * v * 0.8, 1, dz * v * 0.8, 0.9, 0.05, 0.05, 0.05, 0.35, SMOKE, 0, 1.2);
    },
    // Lightning between two points, redrawn crooked on every frame it lives.
    zap(a, b, life = 0.09, width = 0.016) { zaps.push({ a, b, t: life, life, width }); },
    steam(x, y, z, vx, vy, vz) { emit(x, y, z, vx + rnd(0.6), vy + rnd(0.5), vz + rnd(0.6), 0.6 + Math.random() * 0.4, 0.5, 0.52, 0.54, 0.4 + Math.random() * 0.3, SMOKE, 0, 1.2); },
    explosion(x, y, z, radius) {
      fx.fire(x, y, z, 34, radius * 0.2, radius * 1.5);
      fx.smoke(x, y + 0.4, z, 22, radius * 0.24, 0.05, 1.5, radius * 0.55, 1.8);
      fx.sparks(x, y, z, 0, 1, 0, 46, 11);
      fx.light(1, x, y + 0.7, z, 260, 0xff8a3a);
      const g = groundUnder(world, x, z, y + 0.3, 0.05);
      if (Number.isFinite(g) && y - g < 1.6) decal(x, g, z, 0, 1, 0, radius * 0.42, 1);
      for (let i = 0; i < 5; i++) debris('stone', x + rnd(0.5), y + 0.3, z + rnd(0.5), 0.06 + Math.random() * 0.1, 0.05, 0.06 + Math.random() * 0.08, rnd(6), 3 + Math.random() * 4, rnd(6));
    },
    impact(e) {
      const metal = ['barrel', 'locker', 'shelf', 'generator', 'rail', 'door', 'console', 'relay', 'pod', 'cabinet', 'bench', 'column', 'columnside', 'boiler', 'cylinders', 'trolley', 'rack', 'bunk', 'medpoint', 'ammopoint'].includes(e.on);
      const wood = e.on === 'crate' || e.on === 'bigcrate' || e.on === 'desk' || e.on === 'table' || e.on === 'spool';
      if (metal) fx.sparks(e.x, e.y, e.z, e.nx, e.ny, e.nz, 12, 6);
      else {
        fx.sparks(e.x, e.y, e.z, e.nx, e.ny, e.nz, 4, 4);
        fx.chips(e.x, e.y, e.z, e.nx, e.ny, e.nz, 7, wood ? 0.16 : 0.13);
        fx.smoke(e.x + e.nx * 0.05, e.y, e.z + e.nz * 0.05, 3, 0.11, wood ? 0.07 : 0.11, 0.3, 0.3, 0.8);
      }
      if (e.nx || e.ny || e.nz) decal(e.x, e.y, e.z, e.nx, e.ny, e.nz, metal ? 0.035 : 0.055, 0);
    },
    wipeDecals(x, y, z, r) {
      const a = decals.attrs.iA;
      for (let i = 0; i < decalLimit; i++) if (Math.hypot(a.getX(i) - x, a.getY(i) - y, a.getZ(i) - z) < r) a.setW(i, 0);
      a.needsUpdate = true;
    },
    breakUp(kind, x, y, z, fx0, fz0) {
      const dx = x - fx0; const dz = z - fz0;
      const l = Math.hypot(dx, dz) || 1;
      const s = kind === 'bigcrate' ? 1.4 : 1;
      if (kind === 'crate' || kind === 'bigcrate' || kind === 'spool') {
        for (let i = 0; i < 12; i++) debris('wood', x + rnd(0.4 * s), y + rnd(0.4 * s), z + rnd(0.4 * s), 0.12 + Math.random() * 0.06, (0.3 + Math.random() * 0.6) * s, 0.03, (dx / l) * 2.5 + rnd(2.4), 1 + Math.random() * 3, (dz / l) * 2.5 + rnd(2.4));
        fx.smoke(x, y, z, 6, 0.4, 0.12, 0.4, 0.8, 1);
        fx.chips(x, y, z, 0, 1, 0, 16, 0.2);
      } else if (kind === 'barrier') {
        for (let i = 0; i < 9; i++) debris('stone', x + rnd(1), y + rnd(0.4), z + rnd(0.3), 0.2 + Math.random() * 0.35, 0.2 + Math.random() * 0.2, 0.2 + Math.random() * 0.2, (dx / l) * 3 + rnd(2), 1 + Math.random() * 3, (dz / l) * 3 + rnd(2));
        fx.smoke(x, y, z, 8, 0.6, 0.12, 0.5, 1, 1.2);
      } else {
        for (let i = 0; i < 8; i++) debris('metal', x + rnd(0.3), y + rnd(0.4), z + rnd(0.3), 0.1 + Math.random() * 0.35, 0.03, 0.1 + Math.random() * 0.3, rnd(5), 2 + Math.random() * 4, rnd(5), col.set(kind === 'barrel' ? 0xa8301f : 0x4a5a60));
        if (kinds.metal.instanceColor) kinds.metal.instanceColor.needsUpdate = true;
        if (kind === 'relay') { fx.sparks(x, y, z, 0, 0.6, 0, 60, 9, 2, 7, 10); fx.light(1, x, y, z, 120, 0x46d8ff); fx.smoke(x, y, z, 10, 0.5, 0.06, 1, 0.6, 1.8); }
      }
      fx.wipeDecals(x, y, z, 1.1 * s);
    },
    casing(x, y, z, vx, vy, vz, big) { debris('casing', x, y, z, big ? 0.02 : 0.011, big ? 0.06 : 0.026, big ? 0.02 : 0.011, vx, vy, vz); },
    debris, decal,
    beginFrame() { glowCount = 0; beamCount = 0; blobCount = 0; },
    // Call once per drawn frame, after everything has queued its glows and beams.
    update(dt, height) {
      time.value += dt;
      dustU.uH.value = height;
      if (world) stepDebris(dt);
      flash.forEach((l, i) => { l.intensity *= Math.exp(-dt * decay[i]); if (l.intensity < 0.05) l.intensity = 0; });
      for (const t of tracers) {
        const from = t.d;
        t.d += dt * 150;
        const to = Math.min(t.len, from + 5);
        const p = (k) => [t.a.x + (t.b.x - t.a.x) * k, t.a.y + (t.b.y - t.a.y) * k, t.a.z + (t.b.z - t.a.z) * k];
        if (from < t.len) fx.beam(...p(from / t.len), ...p(to / t.len), 0.013, 7, 4.6, 1.8);
      }
      for (let i = tracers.length - 1; i >= 0; i--) if (tracers[i].d >= tracers[i].len) tracers.splice(i, 1);
      for (const z of zaps) {
        const len = Math.hypot(z.b.x - z.a.x, z.b.y - z.a.y, z.b.z - z.a.z);
        const n = Math.max(3, Math.min(12, Math.ceil(len * 1.4)));
        const k = z.t / z.life;
        for (let strand = 0; strand < 2; strand++) {
          let px = z.a.x; let py = z.a.y; let pz = z.a.z;
          for (let i = 1; i <= n; i++) {
            const u = i / n;
            const j = i === n ? 0 : Math.min(0.22, len * 0.05) * (strand + 0.7);
            const qx = z.a.x + (z.b.x - z.a.x) * u + rnd(j); const qy = z.a.y + (z.b.y - z.a.y) * u + rnd(j); const qz = z.a.z + (z.b.z - z.a.z) * u + rnd(j);
            // Beams fade in along their length, so each piece is drawn both ways round.
            fx.beam(px, py, pz, qx, qy, qz, z.width * (strand ? 0.5 : 1), 1.6 * k, 5 * k, 8 * k);
            fx.beam(qx, qy, qz, px, py, pz, z.width * (strand ? 0.5 : 1), 1.6 * k, 5 * k, 8 * k);
            px = qx; py = qy; pz = qz;
          }
        }
        fx.glow(z.b.x, z.b.y, z.b.z, 0.35, 1.2 * k, 4 * k, 7 * k, 0.1);
        z.t -= dt;
      }
      for (let i = zaps.length - 1; i >= 0; i--) if (zaps[i].t <= 0) zaps.splice(i, 1);
      for (const [q, n] of [[glows, glowCount], [beams, beamCount], [blobs, blobCount]]) {
        q.g.instanceCount = n;
        q.mesh.visible = n > 0;
        if (n) for (const a of Object.values(q.attrs)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      }
      if (dirtyCount) {
        for (const a of Object.values(parts.attrs)) {
          a.clearUpdateRanges();
          if (dirtyFrom + dirtyCount <= limit) a.addUpdateRange(dirtyFrom * 4, dirtyCount * 4);
          a.needsUpdate = true;
        }
        dirtyFrom = -1;
        dirtyCount = 0;
      }
    },
  };

  return fx;
}
