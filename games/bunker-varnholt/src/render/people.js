// The relief crew: five people tied up around the bunker. They use the same kind
// of skeleton as the machines, with softer shapes and gentler movement.
import * as THREE from 'three';
import { S } from '../sim/level.js';
import { groundUnder } from '../sim/world.js';
import { Builder } from './builder.js';
import { TONE as T } from './props.js';

// parent, x, y, z
const RIG = [
  [-1, 0, 0.92, 0], [0, 0, 0.1, 0], [1, 0, 0.5, 0],
  [1, -0.21, 0.42, 0], [3, 0, -0.28, 0], [1, 0.21, 0.42, 0], [5, 0, -0.28, 0],
  [0, -0.095, -0.04, 0], [7, 0, -0.42, 0], [0, 0.095, -0.04, 0], [9, 0, -0.42, 0],
  [1, 0, 0.2, 0], // the rope
];

const LOOKS = {
  operator: { top: 0x3f5f74, legs: 0x2c333b, skin: 0xc58e68, hair: 0x2a1c14, bun: true, headset: true },
  mechanic: { top: 0x9a5a28, legs: 0x9a5a28, skin: 0xb97f58, hair: 0x5a3a20, cap: 0x3a4048, overall: true, beard: true },
  doctor: { top: 0x9d9a8e, legs: 0x38404a, skin: 0xe0b08c, hair: 0xa8743c, bun: true, coat: true, glasses: true },
  pilot: { top: 0x5a5a3c, legs: 0x3c4030, skin: 0x8a5a3c, hair: 0x15110e, scarf: 0xb03a28, beard: true },
  officer: { top: 0x36405a, legs: 0x2a3040, skin: 0xa8714c, hair: 0x8a8a88, badge: true, bun: true },
};

function personGeo(look) {
  const b = new Builder(true);
  const L = LOOKS[look];
  const cloth = { layer: S.rock, scale: 0.16 };
  const boot = 0x231d18;
  b.cyl(0.155, 0.15, 0.2, 14, { bone: 0, color: L.legs, ...cloth });
  b.cyl(0.158, 0.158, 0.045, 14, { bone: 0, color: 0x3a2a1c, at: [0, 0.09, 0] });
  b.box(0.05, 0.045, 0.02, { bone: 0, color: T.brass, metal: 0.9, at: [0, 0.09, -0.155] });
  b.box(0.34, 0.46, 0.21, { bone: 1, color: L.top, ...cloth, bevel: 0.07, at: [0, 0.24, 0], taper: 1.1 });
  for (const x of [-0.2, 0.2]) b.ball(0.078, { bone: 1, color: L.top, ...cloth, at: [x, 0.42, 0], seg: 12 });
  b.cyl(0.052, 0.046, 0.11, 10, { bone: 1, color: L.skin, at: [0, 0.5, 0] });
  b.ring(0.066, 0.018, { bone: 1, color: L.scarf || L.top, at: [0, 0.465, -0.005], rot: [Math.PI / 2 - 0.15, 0, 0], seg: 16 });
  if (L.scarf) b.box(0.07, 0.24, 0.03, { bone: 1, color: L.scarf, bevel: 0.01, at: [0.05, 0.34, -0.115], rot: [0, 0, 0.12] });
  if (L.coat) {
    b.cyl(0.215, 0.165, 0.42, 16, { bone: 0, color: L.top, ...cloth, at: [0, -0.12, 0], open: true });
    for (const x of [-0.06, 0.06]) b.box(0.035, 0.36, 0.012, { bone: 1, color: 0x7d796c, at: [x, 0.28, -0.115], rot: [0, 0, x * -3] });
    b.box(0.055, 0.03, 0.012, { bone: 1, color: 0xb02a1c, at: [0.1, 0.34, -0.118] });
    b.box(0.018, 0.075, 0.012, { bone: 1, color: 0xb02a1c, at: [-0.1, 0.32, -0.118] });
  }
  if (L.overall) {
    b.box(0.22, 0.24, 0.02, { bone: 1, color: 0x7a4620, bevel: 0.008, at: [0, 0.2, -0.108] });
    for (const x of [-0.09, 0.09]) b.box(0.035, 0.24, 0.02, { bone: 1, color: 0x7a4620, at: [x, 0.38, -0.106] });
    b.box(0.09, 0.07, 0.015, { bone: 1, color: 0x5e3518, at: [0, 0.22, -0.12] });
  }
  if (L.badge) {
    for (const s of [-1, 1]) { b.box(0.1, 0.02, 0.13, { bone: 1, color: T.brass, metal: 0.8, bevel: 0.006, at: [s * 0.18, 0.5, 0], rot: [0, 0, s * -0.3] }); b.ball(0.012, { bone: 1, color: T.brass, metal: 0.9, at: [s * 0.05, 0.3, -0.112], seg: 6, rings: 5 }); b.ball(0.012, { bone: 1, color: T.brass, metal: 0.9, at: [s * 0.05, 0.2, -0.112], seg: 6, rings: 5 }); }
  } else if (!L.coat && !L.overall) for (const x of [-0.09, 0.09]) b.box(0.09, 0.08, 0.015, { bone: 1, color: L.legs, bevel: 0.005, at: [x, 0.32, -0.112] });

  // Head: an egg, a jaw, and small features that read from a few metres away.
  b.ball(0.108, { bone: 2, color: L.skin, rough: 0.6, at: [0, 0.13, 0], stretch: [0.88, 1.12, 0.98], seg: 18, rings: 14 });
  b.ball(0.07, { bone: 2, color: L.skin, rough: 0.6, at: [0, 0.055, -0.03], stretch: [0.9, 0.7, 0.95], seg: 14, rings: 10 });
  b.box(0.022, 0.045, 0.03, { bone: 2, color: L.skin, rough: 0.6, bevel: 0.009, at: [0, 0.118, -0.108], rot: [-0.2, 0, 0] });
  for (const x of [-0.037, 0.037]) {
    b.ball(0.0165, { bone: 2, color: 0xf0ebe0, rough: 0.3, at: [x, 0.143, -0.089], stretch: [1.1, 0.8, 0.7], seg: 10, rings: 8 });
    b.ball(0.0085, { bone: 2, color: 0x2a1c12, rough: 0.2, at: [x, 0.142, -0.1], seg: 8, rings: 6 });
    b.box(0.036, 0.008, 0.012, { bone: 2, color: L.hair, at: [x, 0.17, -0.094], rot: [0, 0, x * -3] });
    b.ball(0.02, { bone: 2, color: L.skin, rough: 0.6, at: [x * 2.55, 0.125, 0], stretch: [0.5, 1.2, 0.9], seg: 8, rings: 6 });
  }
  b.box(0.044, 0.009, 0.012, { bone: 2, color: 0x8a4a3c, bevel: 0.003, at: [0, 0.062, -0.094] });
  b.ball(0.116, { bone: 2, color: L.hair, rough: 0.8, at: [0, 0.15, 0.014], stretch: [0.9, 1.08, 1], to: Math.PI * 0.5, seg: 18, rings: 10 });
  b.ball(0.104, { bone: 2, color: L.hair, rough: 0.8, at: [0, 0.115, 0.034], stretch: [0.92, 1, 0.9], seg: 14, rings: 10 });
  if (L.bun) b.ball(0.05, { bone: 2, color: L.hair, rough: 0.8, at: [0, 0.17, 0.125], seg: 12 });
  if (L.beard) b.ball(0.072, { bone: 2, color: L.hair, rough: 0.9, at: [0, 0.042, -0.03], stretch: [0.94, 0.7, 0.98], seg: 12, rings: 8 });
  if (L.cap) {
    b.ball(0.122, { bone: 2, color: L.cap, ...cloth, at: [0, 0.165, 0.008], stretch: [0.92, 0.95, 1.02], to: Math.PI * 0.5, seg: 16 });
    b.box(0.13, 0.012, 0.085, { bone: 2, color: L.cap, bevel: 0.005, at: [0, 0.168, -0.14], rot: [0.14, 0, 0] });
  }
  if (L.headset) {
    b.ring(0.118, 0.01, { bone: 2, color: T.dark, metal: 0.5, at: [0, 0.14, 0.0], arc: Math.PI, seg: 18 });
    for (const s of [-1, 1]) b.cyl(0.032, 0.032, 0.026, 14, { bone: 2, color: T.dark, at: [s * 0.108, 0.125, 0], rot: [0, 0, Math.PI / 2] });
    b.pipe([[-0.108, 0.11, -0.02], [-0.075, 0.06, -0.1], [-0.03, 0.05, -0.115]], 0.005, { bone: 2, color: T.dark, seg: 5 });
  }
  if (L.glasses) for (const s of [-1, 1]) { b.ring(0.024, 0.0035, { bone: 2, color: T.brass, metal: 0.8, at: [s * 0.037, 0.143, -0.108], seg: 16, tubeSeg: 5 }); b.pipe([[s * 0.06, 0.145, -0.104], [s * 0.094, 0.14, 0]], 0.003, { bone: 2, color: T.brass, metal: 0.8, seg: 5 }); }

  for (const [u, l] of [[3, 4], [5, 6]]) {
    b.cyl(0.043, 0.06, 0.28, 12, { bone: u, color: L.top, ...cloth, at: [0, -0.13, 0] });
    b.ball(0.046, { bone: l, color: L.top, ...cloth, seg: 10 });
    b.cyl(0.034, 0.045, 0.2, 12, { bone: l, color: L.top, ...cloth, at: [0, -0.1, 0] });
    b.cyl(0.026, 0.03, 0.06, 10, { bone: l, color: L.skin, rough: 0.6, at: [0, -0.215, 0] });
    b.box(0.045, 0.09, 0.065, { bone: l, color: L.skin, rough: 0.6, bevel: 0.018, at: [0, -0.275, -0.005] });
    b.box(0.018, 0.05, 0.022, { bone: l, color: L.skin, rough: 0.6, bevel: 0.008, at: [0, -0.265, -0.045], rot: [0.4, 0, 0] });
  }
  for (const [u, l] of [[7, 8], [9, 10]]) {
    b.cyl(0.058, 0.082, 0.42, 12, { bone: u, color: L.legs, ...cloth, at: [0, -0.2, 0] });
    b.ball(0.06, { bone: l, color: L.legs, ...cloth, seg: 10 });
    b.cyl(0.046, 0.058, 0.3, 12, { bone: l, color: L.legs, ...cloth, at: [0, -0.15, 0] });
    b.cyl(0.054, 0.056, 0.15, 12, { bone: l, color: boot, rough: 0.7, at: [0, -0.34, 0] });
    b.box(0.09, 0.075, 0.23, { bone: l, color: boot, rough: 0.7, bevel: 0.028, at: [0, -0.425, -0.045] });
  }
  for (const y of [-0.05, 0, 0.05]) b.ring(0.225, 0.013, { bone: 11, color: 0x9a7c4c, at: [0, y, 0], rot: [Math.PI / 2 + y, 0, 0], stretch: [1.24, 0.66, 1], seg: 24 });
  return b.build();
}

const mix = (a, b, k) => a + (b - a) * k;

export function createPeople(scene, materials, fx) {
  const geos = {};
  const made = new Map();
  const V = new THREE.Vector3();

  function make(q) {
    const root = new THREE.Object3D();
    const bones = RIG.map(([, x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); return b; });
    RIG.forEach(([p], i) => (p < 0 ? root : bones[p]).add(bones[i]));
    const mesh = new THREE.SkinnedMesh(geos[q.look] ??= personGeo(q.look), materials.machine);
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return { root, bones, mesh, t: Math.random() * 9, x: q.x, y: q.y, z: q.z, yaw: q.yaw, up: 0, fear: 0, run: 0 };
  }

  function pose(a, q, p, dt) {
    const B = a.bones;
    a.t += dt;
    const bound = q.state === 'bound';
    a.up = Math.max(0, Math.min(1, a.up + (bound ? -dt : dt) * 1.4));
    a.fear = mix(a.fear, q.scared > 0 ? 1 : 0, Math.min(1, dt * 8));
    a.run = mix(a.run, Math.min(1, q.speed / 3), Math.min(1, dt * 7));
    const u = a.up * a.up * (3 - 2 * a.up);
    const f = a.fear;
    const g = a.run;
    const s = Math.sin(q.walk * 3.6);
    const c = Math.cos(q.walk * 3.6);
    const breath = Math.sin(a.t * 1.6) * 0.02;
    const shiver = Math.sin(a.t * 31) * 0.012 * f;
    // Kneeling with the hands behind the back, then standing, then running.
    B[0].position.y = mix(0.27, 0.92, u) - 0.22 * f * u - 0.03 * Math.abs(c) * g;
    B[0].rotation.set(0, 0.12 * s * g, 0);
    // Someone tied up looks at whoever comes close.
    const near = Math.hypot(p.x - a.x, p.z - a.z);
    const turn = Math.atan2(-(p.x - a.x), -(p.z - a.z)) - a.yaw;
    const look = near < 7 && !g ? Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(turn), Math.cos(turn)))) : 0;
    a.look = mix(a.look || 0, look, Math.min(1, dt * 5));
    const hope = near < 7 ? 0 : 1;
    B[1].rotation.set(mix(-0.22 - 0.35 * f, -0.03 - 0.14 * g - 0.5 * f, u) + breath, a.look * 0.25 - 0.14 * s * g, shiver);
    B[2].rotation.set(mix(-0.35 * hope + 0.12, 0.02 + 0.08 * g, u) - 0.4 * f, a.look * 0.7, shiver * 2);
    // The free hand holds out what they have for you, then waves you on.
    const give = q.state === 'up' ? Math.max(0, Math.min(1, (q.t - 0.8) * 3, (3.4 - q.t) * 3)) : 0;
    const wave = q.state === 'up' && q.t > 3.2 ? 1 : 0;
    const cover = f * u;
    for (const [i, side] of [[3, -1], [5, 1]]) {
      const swing = side * s * 0.8 * g;
      const right = side > 0 ? 1 : 0;
      B[i].rotation.set(
        mix(-0.16, swing + 0.06 + give * right * 1.1 + wave * right * 2.3, u) + cover * 2.3,
        0,
        mix(side * 0.06, side * (0.1 + wave * right * 0.25), u) - cover * side * 0.35,
      );
      B[i + 1].rotation.set(mix(-0.5, 0.16 + 1.25 * g + give * right * 0.5 + wave * right * (0.5 + 0.35 * Math.sin(a.t * 9)), u) + cover * 1.3, 0, mix(side * -0.9, 0, u));
    }
    for (const [i, side] of [[7, 1], [9, -1]]) {
      const swing = side * s * 0.85 * g;
      B[i].rotation.set(mix(1.36, swing + 0.45 * f, u), 0, side * -0.05);
      B[i + 1].rotation.set(mix(-2.86, -0.06 - 1.2 * Math.max(0, side * -c) * g - 0.85 * f, u), 0, 0);
    }
    B[11].scale.setScalar(bound ? 1 : 0.0001);
  }

  return {
    reset() { for (const a of made.values()) a.mesh.visible = false; },
    update(s, dt, visible) {
      for (const a of made.values()) a.seen = false;
      for (const q of s.people) {
        let a = made.get(q.id);
        if (!a) { a = make(q); made.set(q.id, a); }
        a.seen = true;
        if (q.state === 'bound') { a.x = q.x; a.y = q.y; a.z = q.z; a.yaw = q.yaw; }
        const k = 1 - Math.exp(-dt * 22);
        a.x = mix(a.x, q.x, k); a.y = mix(a.y, q.y, k); a.z = mix(a.z, q.z, k);
        const d = q.yaw - a.yaw;
        a.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 12));
        a.mesh.visible = visible(a.x, a.z);
        if (!a.mesh.visible) continue;
        pose(a, q, s.player, dt);
        a.root.position.set(a.x, a.y, a.z);
        a.root.rotation.y = a.yaw;
        a.root.updateMatrixWorld(true);
        const g = groundUnder(s.world, a.x, a.z, a.y + 0.3, 0.1);
        if (Number.isFinite(g)) fx.blob(a.x, g, a.z, 0.5, 0.5);
        // A small steady light picks them out from the machines.
        if (q.state === 'bound') { V.set(0, 0.42, 0).applyMatrix4(a.bones[2].matrixWorld); const w = 0.7 + 0.3 * Math.sin(a.t * 2.4); fx.glow(V.x, V.y, V.z, 0.16, 0.5 * w, 2.6 * w, 1.5 * w, 0.05); }
      }
      for (const a of made.values()) if (!a.seen) a.mesh.visible = false;
    },
  };
}
