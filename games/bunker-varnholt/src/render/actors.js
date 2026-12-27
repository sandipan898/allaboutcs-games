// The machines: models built in code, animation driven by the rules, and what
// happens to them when they break. Every part is rigid and hangs from one bone,
// so the same bones can be handed to the physics engine as a ragdoll.
import * as THREE from 'three';
import { S } from '../sim/level.js';
import { groundUnder } from '../sim/world.js';
import { Builder } from './builder.js';
import { TONE as T } from './props.js';

// parent, x, y, z (joint position in the parent), physics box: half sizes, centre, joint type
const HUSHMAN = [
  [-1, 0, 0.95, 0, [0.17, 0.1, 0.12], [0, 0, 0], ''],
  [0, 0, 0.1, 0, [0.21, 0.27, 0.15], [0, 0.27, 0], 'ball'],
  [1, 0, 0.55, 0, [0.13, 0.15, 0.14], [0, 0.13, 0], 'ball'],
  [1, -0.27, 0.45, 0, [0.06, 0.16, 0.06], [0, -0.15, 0], 'ball'],
  [3, 0, -0.31, 0, [0.055, 0.16, 0.055], [0, -0.15, 0], 'hinge'],
  [1, 0.27, 0.45, 0, [0.06, 0.16, 0.06], [0, -0.15, 0], 'ball'],
  [5, 0, -0.31, 0, [0.06, 0.24, 0.07], [0, -0.2, 0], 'hinge'],
  [0, -0.11, -0.04, 0, [0.08, 0.2, 0.08], [0, -0.2, 0], 'ball'],
  [7, 0, -0.43, 0, [0.07, 0.22, 0.09], [0, -0.22, -0.02], 'hinge'],
  [0, 0.11, -0.04, 0, [0.08, 0.2, 0.08], [0, -0.2, 0], 'ball'],
  [9, 0, -0.43, 0, [0.07, 0.22, 0.09], [0, -0.22, -0.02], 'hinge'],
  [1, 0, 0.28, 0.19, null, null, 'fixed'],
];

// Four machines share this body. What they carry, wear and see with tells them apart.
const LOOKS = {
  hushman: { coat: 0x5a6148, coat2: 0x4c533d, helm: 0x434a3a, lens: 0xff9a3a },
  bulwark: { coat: 0x434d57, coat2: 0x363e46, helm: 0x39424a, lens: 0xffd23a },
  marksman: { coat: 0x5a4038, coat2: 0x46322c, helm: 0x3a2b27, lens: 0xff2a18 },
  stoker: { coat: 0x7a5228, coat2: 0x5e3f20, helm: 0x5e5145, lens: 0xff6a1a },
};

function soldierGeo(kind) {
  const b = new Builder(true);
  const { coat, coat2, helm, lens } = LOOKS[kind];
  const dark = 0x23262a;
  // Pelvis and coat skirt.
  b.cyl(0.21, 0.19, 0.22, 12, { bone: 0, color: coat2, layer: S.rock, scale: 0.2, at: [0, 0, 0] });
  b.cyl(0.215, 0.215, 0.06, 14, { bone: 0, color: 0x3a2a1c, at: [0, 0.09, 0] });
  b.box(0.08, 0.07, 0.03, { bone: 0, color: T.brass, metal: 0.9, at: [0, 0.09, -0.215] });
  for (const x of [-0.15, 0.16]) b.box(0.09, 0.11, 0.06, { bone: 0, color: 0x3a2a1c, bevel: 0.015, at: [x, 0.04, -0.17] });
  // Chest: coat over a boiler, with brass ribs showing through.
  b.box(0.42, 0.5, 0.28, { bone: 1, color: coat, layer: S.rock, scale: 0.2, bevel: 0.07, at: [0, 0.26, 0], taper: 1.08 });
  b.box(0.2, 0.3, 0.05, { bone: 1, color: dark, metal: 0.6, bevel: 0.02, at: [0, 0.27, -0.135] });
  for (let k = 0; k < 4; k++) b.box(0.18, 0.02, 0.03, { bone: 1, color: T.brass, metal: 0.9, at: [0, 0.17 + k * 0.065, -0.16] });
  b.box(0.05, 0.46, 0.3, { bone: 1, color: 0x3a2a1c, at: [-0.12, 0.27, 0], rot: [0, 0, 0.2] });
  for (const x of [-0.25, 0.25]) b.ball(0.095, { bone: 1, color: T.steel, metal: 0.8, at: [x, 0.45, 0], seg: 10 });
  b.cyl(0.075, 0.06, 0.1, 10, { bone: 1, color: dark, metal: 0.6, at: [0, 0.55, 0] });
  if (kind === 'stoker') {
    // Fuel tanks: big, red and the first thing to shoot at.
    for (const x of [-0.12, 0.12]) {
      b.cyl(0.115, 0.115, 0.5, 14, { bone: 1, color: 0xa8301f, metal: 0.4, at: [x, 0.3, 0.27] });
      for (const y of [0.05, 0.55]) b.ball(0.115, { bone: 1, color: 0xa8301f, metal: 0.4, at: [x, y, 0.27], stretch: [1, 0.5, 1], seg: 14 });
      b.cyl(0.118, 0.118, 0.05, 14, { bone: 1, color: 0xff8a2a, glow: 0.6, at: [x, 0.38, 0.27], open: true });
    }
    b.pipe([[0.12, 0.6, 0.27], [0.2, 0.68, 0.1], [0.27, 0.45, -0.02]], 0.022, { bone: 1, color: T.black, seg: 6 });
  } else {
    // Backpack boiler with the key in it.
    b.box(0.3, 0.38, 0.13, { bone: 1, color: kind === 'hushman' ? 0x3d4230 : coat2, metal: 0.4, bevel: 0.03, at: [0, 0.28, 0.2] });
    b.cyl(0.05, 0.05, 0.36, 10, { bone: 1, color: T.copper, metal: 0.9, at: [-0.19, 0.28, 0.2] });
    b.cyl(0.05, 0.05, 0.36, 10, { bone: 1, color: T.copper, metal: 0.9, at: [0.19, 0.28, 0.2] });
  }
  if (kind === 'bulwark') for (const s of [-1, 1]) {
    b.box(0.22, 0.09, 0.3, { bone: 1, color: 0x59646e, metal: 0.7, bevel: 0.03, at: [s * 0.29, 0.53, 0], rot: [0, 0, s * -0.3] });
    b.box(0.17, 0.32, 0.06, { bone: s < 0 ? 7 : 9, color: 0x59646e, metal: 0.7, bevel: 0.02, at: [0, -0.2, -0.1] });
    b.box(0.13, 0.3, 0.05, { bone: s < 0 ? 8 : 10, color: 0x59646e, metal: 0.7, bevel: 0.02, at: [0, -0.2, -0.085] });
  }
  if (kind === 'marksman') {
    // A long cape, so its outline is a narrow triangle.
    b.box(0.46, 0.74, 0.05, { bone: 1, color: coat2, layer: S.rock, scale: 0.2, bevel: 0.02, at: [0, 0.12, 0.29], rot: [-0.1, 0, 0], taper: 0.7 });
    for (const s of [-1, 1]) b.box(0.2, 0.42, 0.34, { bone: 1, color: coat2, layer: S.rock, scale: 0.2, bevel: 0.04, at: [s * 0.27, 0.34, 0.04], rot: [0, 0, s * 0.22], taper: 0.6 });
  }
  // Head: gas mask with two lenses, one long filter, and a flared helmet.
  b.ball(0.135, { bone: 2, color: 0x35382f, rough: 0.7, at: [0, 0.13, 0], stretch: [0.95, 1.1, 1] });
  b.cyl(0.055, 0.075, 0.13, 12, { bone: 2, color: dark, metal: 0.5, at: [0, 0.05, -0.15], rot: [-1.25, 0, 0] });
  b.cyl(0.06, 0.06, 0.035, 12, { bone: 2, color: T.brass, metal: 0.9, at: [0, 0.03, -0.215], rot: [-1.25, 0, 0] });
  if (kind === 'marksman') {
    // One long eye.
    b.cyl(0.07, 0.06, 0.16, 16, { bone: 2, color: T.brass, metal: 0.9, at: [0, 0.155, -0.17], rot: [-Math.PI / 2, 0, 0] });
    b.cyl(0.048, 0.048, 0.02, 16, { bone: 2, color: lens, glow: 0.7, rough: 0.2, at: [0, 0.155, -0.248], rot: [Math.PI / 2, 0, 0] });
    b.cyl(0.19, 0.02, 0.34, 14, { bone: 2, color: coat2, layer: S.rock, scale: 0.2, at: [0, 0.35, 0.05], rot: [0.16, 0, 0] });
  } else if (kind === 'stoker') {
    // A furnace door for a face.
    b.box(0.25, 0.27, 0.07, { bone: 2, color: 0x33363a, metal: 0.7, bevel: 0.03, at: [0, 0.13, -0.14] });
    for (let k = 0; k < 4; k++) b.box(0.15, 0.014, 0.03, { bone: 2, color: lens, glow: 0.8, at: [0, 0.095 + k * 0.034, -0.17] });
    for (const x of [-0.1, 0.1]) b.ball(0.014, { bone: 2, color: T.brass, metal: 0.9, at: [x, 0.23, -0.17], seg: 6, rings: 5 });
  } else for (const x of [-0.058, 0.058]) {
    b.cyl(0.047, 0.047, 0.04, 14, { bone: 2, color: T.brass, metal: 0.9, at: [x, 0.155, -0.122], rot: [Math.PI / 2, 0, x * -4] });
    b.cyl(0.036, 0.036, 0.046, 14, { bone: 2, color: lens, glow: 0.35, rough: 0.2, at: [x, 0.155, -0.124], rot: [Math.PI / 2, 0, x * -4] });
  }
  if (kind !== 'marksman') b.ball(0.165, { bone: 2, color: helm, metal: 0.4, rough: 0.8, at: [0, 0.165, 0.005], to: Math.PI * 0.5, stretch: [1, 0.95, 1.1], seg: 16 });
  if (kind !== 'marksman') b.cyl(0.215, 0.168, 0.05, 16, { bone: 2, color: helm, metal: 0.4, rough: 0.8, at: [0, 0.155, 0.01], open: true });
  if (kind !== 'marksman') b.box(kind === 'bulwark' ? 0.06 : 0.03, kind === 'bulwark' ? 0.12 : 0.05, 0.3, { bone: 2, color: kind === 'hushman' ? 0x59624c : kind === 'bulwark' ? T.brass : helm, metal: 0.4, at: [0, 0.325, 0.01], bevel: 0.01 });
  // Arms.
  for (const [u, l] of [[3, 4], [5, 6]]) {
    b.cyl(0.058, 0.075, 0.3, 10, { bone: u, color: coat, layer: S.rock, scale: 0.2, at: [0, -0.15, 0] });
    b.ball(0.06, { bone: l, color: T.steel, metal: 0.8, seg: 10 });
    b.cyl(0.05, 0.058, 0.22, 10, { bone: l, color: coat2, layer: S.rock, scale: 0.2, at: [0, -0.13, 0] });
    b.box(0.075, 0.1, 0.08, { bone: l, color: dark, metal: 0.5, bevel: 0.02, at: [0, -0.29, 0] });
  }
  // The gun is part of the right forearm: barrel, drum and a wooden stock.
  b.box(0.06, 0.34, 0.09, { bone: 6, color: 0x2c3033, metal: 0.7, bevel: 0.012, at: [0, -0.32, -0.08] });
  if (kind === 'marksman') {
    b.cyl(0.018, 0.018, 0.78, 8, { bone: 6, color: 0x2c3033, metal: 0.8, at: [0, -0.84, -0.09] });
    b.cyl(0.035, 0.035, 0.1, 10, { bone: 6, color: 0x3a3f42, metal: 0.8, at: [0, -1.2, -0.09] });
    b.cyl(0.032, 0.032, 0.3, 10, { bone: 6, color: T.brass, metal: 0.8, at: [0, -0.42, -0.17] });
  } else if (kind === 'stoker') {
    b.cyl(0.05, 0.05, 0.36, 12, { bone: 6, color: 0x3a3f42, metal: 0.8, at: [0, -0.6, -0.09] });
    b.cyl(0.085, 0.055, 0.14, 12, { bone: 6, color: T.copper, metal: 0.8, at: [0, -0.82, -0.09], open: true });
    b.ball(0.032, { bone: 6, color: 0xff9a3a, glow: 1, at: [0, -0.82, -0.09], seg: 8, rings: 6 });
  } else {
    b.cyl(0.02, 0.02, 0.34, 8, { bone: 6, color: 0x2c3033, metal: 0.8, at: [0, -0.62, -0.09] });
    b.cyl(0.034, 0.034, 0.17, 8, { bone: 6, color: 0x3a3f42, metal: 0.8, at: [0, -0.55, -0.09] });
    b.cyl(0.085, 0.085, 0.06, 14, { bone: 6, color: T.brass, metal: 0.8, at: [0, -0.32, 0.03], rot: [0, 0, Math.PI / 2] });
  }
  b.box(0.05, 0.24, 0.09, { bone: 6, layer: S.plank, color: 0x9a744c, bevel: 0.015, at: [0, -0.05, -0.1] });
  // Legs.
  for (const [u, l] of [[7, 8], [9, 10]]) {
    b.cyl(0.075, 0.1, 0.44, 10, { bone: u, color: coat2, layer: S.rock, scale: 0.2, at: [0, -0.2, 0] });
    b.ball(0.072, { bone: l, color: T.steel, metal: 0.8, at: [0, 0, 0], seg: 10 });
    b.cyl(0.06, 0.075, 0.36, 10, { bone: l, color: 0x26211c, at: [0, -0.2, 0], rough: 0.7 });
    for (const y of [-0.12, -0.24]) b.cyl(0.08, 0.08, 0.025, 10, { bone: l, color: T.brass, metal: 0.8, at: [0, y, 0] });
    b.box(0.12, 0.1, 0.27, { bone: l, color: 0x1c1916, bevel: 0.03, at: [0, -0.43, -0.05] });
  }
  // Winding key.
  b.cyl(0.02, 0.02, 0.12, 8, { bone: 11, color: T.brass, metal: 0.9, at: [0, 0, 0.1], rot: [Math.PI / 2, 0, 0] });
  for (const x of [-0.075, 0.075]) b.ring(0.062, 0.017, { bone: 11, color: T.brass, metal: 0.9, at: [x, 0, kind === 'stoker' ? 0.26 : 0.17], seg: 14 });
  if (kind === 'bulwark') {
    b.box(0.76, 1.36, 0.045, { bone: 12, color: 0x55616b, metal: 0.6, bevel: 0.02, shade: 0.25 });
    for (const x of [-0.37, 0.37]) b.box(0.045, 1.36, 0.075, { bone: 12, color: 0x2f373e, metal: 0.7, at: [x, 0, 0] });
    for (const y of [-0.66, 0.66]) b.box(0.78, 0.045, 0.075, { bone: 12, color: 0x2f373e, metal: 0.7, at: [0, y, 0] });
    b.box(0.7, 0.2, 0.05, { bone: 12, layer: S.hazard, at: [0, -0.5, -0.004], scale: 0.5 });
    b.box(0.42, 0.1, 0.055, { bone: 12, color: 0x8fd8ff, glow: 0.12, rough: 0.2, at: [0, 0.46, 0] });
    b.ring(0.13, 0.022, { bone: 12, color: T.brass, metal: 0.9, at: [0, 0.02, -0.035], seg: 20 });
    for (const x of [-0.3, 0.3]) for (const y of [-0.3, 0.05, 0.4]) b.ball(0.02, { bone: 12, color: T.brass, metal: 0.9, at: [x, y, -0.03], seg: 6, rings: 5 });
  }
  return b.build();
}

// The shield hangs from the hips on a bone of its own, so it can swing aside or be shot away.
const BULWARK = [...HUSHMAN, [0, 0, 0, -0.46, null, null, 'fixed']];

const DRONE = [
  [-1, 0, 0.25, 0, [0.24, 0.13, 0.24], [0, 0, 0], ''],
  [0, -0.4, 0.06, 0, null, null, 'fixed'],
  [0, 0.4, 0.06, 0, null, null, 'fixed'],
  [0, 0, -0.14, -0.06, null, null, 'fixed'],
];

function droneGeo() {
  const b = new Builder(true);
  b.ball(0.21, { bone: 0, color: 0x59636a, metal: 0.6, rough: 0.8, stretch: [1, 0.72, 1.1], seg: 18, rings: 12 });
  b.ring(0.212, 0.018, { bone: 0, color: T.brass, metal: 0.9, rot: [Math.PI / 2, 0, 0], seg: 22 });
  b.cyl(0.1, 0.1, 0.06, 16, { bone: 0, color: T.dark, metal: 0.7, at: [0, 0.01, -0.21], rot: [Math.PI / 2, 0, 0] });
  b.ball(0.07, { bone: 0, color: 0x3ad4ff, glow: 0.8, rough: 0.15, at: [0, 0.01, -0.225] });
  b.cyl(0.012, 0.012, 0.26, 6, { bone: 0, color: T.steel, metal: 0.8, at: [0.06, 0.24, 0.06] });
  b.ball(0.02, { bone: 0, color: 0xff3a20, glow: 1, at: [0.06, 0.38, 0.06], seg: 8, rings: 6 });
  for (const s of [-1, 1]) {
    b.pipe([[s * 0.18, 0, 0], [s * 0.4, 0.02, 0]], 0.022, { bone: 0, color: T.steel, metal: 0.8 });
    b.ring(0.2, 0.014, { bone: 0, color: T.brass, metal: 0.8, at: [s * 0.4, 0.06, 0], rot: [Math.PI / 2, 0, 0], seg: 22 });
    b.cyl(0.03, 0.03, 0.09, 10, { bone: 0, color: T.dark, metal: 0.8, at: [s * 0.4, 0.03, 0] });
    for (const a of [0, 1]) b.box(0.36, 0.008, 0.035, { bone: s < 0 ? 1 : 2, color: 0x9aa4a8, metal: 0.7, at: [0, 0.02, 0], rot: [0.2, (a * Math.PI) / 2, 0] });
  }
  b.box(0.09, 0.07, 0.16, { bone: 3, color: 0x2c3033, metal: 0.7, bevel: 0.012 });
  for (const x of [-0.022, 0.022]) b.cyl(0.013, 0.013, 0.24, 8, { bone: 3, color: 0x3a3f42, metal: 0.9, at: [x, 0, -0.17], rot: [Math.PI / 2, 0, 0] });
  return b.build();
}

const TICK = [[-1, 0, 0.36, 0, [0.22, 0.12, 0.25], [0, 0, 0], '']];
for (let k = 0; k < 6; k++) {
  const side = k < 3 ? -1 : 1;
  TICK.push([0, side * 0.19, -0.02, -0.17 + (k % 3) * 0.17, [0.05, 0.05, 0.05], [side * 0.18, 0.06, 0], 'ball']);
}

function tickGeo() {
  const b = new Builder(true);
  b.ball(0.26, { bone: 0, color: 0x54493c, metal: 0.6, rough: 0.8, stretch: [0.95, 0.62, 1.15], seg: 16, rings: 10 });
  for (const z of [-0.12, 0.02, 0.16]) b.ring(0.235 - Math.abs(z) * 0.2, 0.016, { bone: 0, color: T.brass, metal: 0.9, at: [0, 0.01, z], arc: Math.PI, seg: 14 });
  b.cyl(0.13, 0.1, 0.08, 16, { bone: 0, color: T.dark, metal: 0.7, at: [0, 0.03, -0.27], rot: [Math.PI / 2, 0, 0] });
  b.ball(0.085, { bone: 0, color: 0xff3a20, glow: 0.5, rough: 0.15, at: [0, 0.03, -0.29] });
  for (const x of [-0.09, 0.09]) b.box(0.03, 0.03, 0.24, { bone: 0, color: T.steel, metal: 0.9, at: [x, -0.08, -0.32], rot: [0.2, x * 3, 0], taper: 0.4 });
  b.cyl(0.03, 0.05, 0.16, 8, { bone: 0, color: T.copper, metal: 0.9, at: [0, 0.2, 0.15] });
  for (let k = 0; k < 6; k++) {
    const s = k < 3 ? -1 : 1;
    b.ball(0.045, { bone: k + 1, color: T.brass, metal: 0.9, seg: 8, rings: 6 });
    b.pipe([[0, 0, 0], [s * 0.2, 0.16, 0]], 0.026, { bone: k + 1, color: T.steel, metal: 0.8, seg: 7 });
    b.ball(0.036, { bone: k + 1, color: T.dark, metal: 0.8, at: [s * 0.2, 0.16, 0], seg: 8, rings: 6 });
    b.geo(new THREE.ConeGeometry(0.032, 0.54, 7), { bone: k + 1, color: T.dark, metal: 0.8, at: [s * 0.27, -0.08, 0], rot: [0, 0, Math.PI + s * 0.28] });
  }
  return b.build();
}

const WARDEN = [
  [-1, 0, 1.12, 0, [0.35, 0.15, 0.25], [0, 0, 0], ''],
  [0, 0, 0.12, 0, [0.6, 0.55, 0.45], [0, 0.55, 0], 'ball'],
  [1, 0, 1.18, -0.06, [0.2, 0.18, 0.2], [0, 0.16, 0], 'ball'],
  [1, -0.72, 0.92, 0, [0.16, 0.3, 0.16], [0, -0.28, 0], 'ball'],
  [3, 0, -0.6, 0, [0.16, 0.35, 0.16], [0, -0.32, 0], 'hinge'],
  [1, 0.72, 0.92, 0, [0.16, 0.3, 0.16], [0, -0.28, 0], 'ball'],
  [5, 0, -0.6, 0, [0.17, 0.4, 0.17], [0, -0.36, 0], 'hinge'],
  [0, -0.3, -0.08, 0, [0.15, 0.24, 0.17], [0, -0.24, 0], 'ball'],
  [7, 0, -0.5, 0, [0.16, 0.26, 0.22], [0, -0.26, -0.03], 'hinge'],
  [0, 0.3, -0.08, 0, [0.15, 0.24, 0.17], [0, -0.24, 0], 'ball'],
  [9, 0, -0.5, 0, [0.16, 0.26, 0.22], [0, -0.26, -0.03], 'hinge'],
  [1, -0.36, 0.55, -0.42, null, null, 'fixed'],
  [1, 0.36, 0.55, -0.42, null, null, 'fixed'],
  [6, 0, -0.55, 0, null, null, 'fixed'],
];

function wardenGeo() {
  const b = new Builder(true);
  const iron = 0x4a4f52; const plate = 0x6a5a3e;
  b.box(0.7, 0.3, 0.5, { bone: 0, color: iron, metal: 0.6, bevel: 0.05 });
  b.box(0.5, 0.36, 0.56, { bone: 0, color: 0x2a2d30, metal: 0.6, bevel: 0.05, at: [0, -0.12, 0] });
  // Boiler chest with an opening in the front.
  b.cyl(0.52, 0.62, 1.06, 20, { bone: 1, color: plate, metal: 0.55, at: [0, 0.56, 0.08], rough: 0.9 });
  b.ball(0.62, { bone: 1, color: plate, metal: 0.55, at: [0, 1.08, 0.08], to: Math.PI / 2, stretch: [1, 0.45, 1], seg: 20 });
  for (const y of [0.14, 0.98]) b.ring(0.6, 0.045, { bone: 1, color: T.brass, metal: 0.9, at: [0, y, 0.08], rot: [Math.PI / 2, 0, 0], seg: 24 });
  b.cyl(0.42, 0.42, 0.24, 20, { bone: 1, color: 0x1a1c1e, metal: 0.4, at: [0, 0.55, -0.42], rot: [Math.PI / 2, 0, 0], open: true });
  b.ring(0.42, 0.05, { bone: 1, color: iron, metal: 0.8, at: [0, 0.55, -0.52], seg: 24 });
  b.ball(0.3, { bone: 1, color: 0xff7a28, glow: 1, at: [0, 0.55, -0.4] });
  for (let k = 0; k < 6; k++) b.pipe([[0, 0.55, -0.52], [Math.cos(k * 1.047) * 0.4, 0.55 + Math.sin(k * 1.047) * 0.4, -0.5]], 0.022, { bone: 1, color: T.dark, metal: 0.8, seg: 6 });
  for (const x of [-0.72, 0.72]) {
    b.ball(0.27, { bone: 1, color: iron, metal: 0.7, at: [x, 0.95, 0], seg: 16 });
    b.box(0.5, 0.1, 0.58, { bone: 1, color: plate, metal: 0.5, bevel: 0.04, at: [x, 1.2, 0], rot: [0, 0, x > 0 ? -0.25 : 0.25] });
  }
  for (const x of [-0.26, 0.26]) {
    b.cyl(0.1, 0.08, 0.95, 12, { bone: 1, color: T.rust, metal: 0.5, at: [x, 1.25, 0.56] });
    b.ring(0.09, 0.025, { bone: 1, color: T.brass, metal: 0.9, at: [x, 1.72, 0.56], rot: [Math.PI / 2, 0, 0], seg: 12 });
  }
  b.box(0.75, 0.85, 0.25, { bone: 1, color: 0x2f3437, metal: 0.6, bevel: 0.05, at: [0, 0.6, 0.62] });
  // Head: a small riveted dome with one slit.
  b.cyl(0.2, 0.17, 0.26, 16, { bone: 2, color: iron, metal: 0.7, at: [0, 0.12, 0] });
  b.ball(0.18, { bone: 2, color: iron, metal: 0.7, at: [0, 0.24, 0], to: Math.PI / 2, seg: 16 });
  b.box(0.27, 0.045, 0.06, { bone: 2, color: 0xff5a2a, glow: 0.9, at: [0, 0.15, -0.17] });
  b.box(0.34, 0.05, 0.12, { bone: 2, color: plate, metal: 0.6, at: [0, 0.21, -0.15] });
  // Left arm: a claw. Right arm: a rotary gun.
  for (const [u, l] of [[3, 4], [5, 6]]) {
    b.cyl(0.13, 0.16, 0.56, 12, { bone: u, color: iron, metal: 0.7, at: [0, -0.28, 0] });
    b.pipe([[0.12, -0.05, 0.1], [0.13, -0.5, 0.12]], 0.035, { bone: u, color: T.copper, metal: 0.9 });
    b.ball(0.18, { bone: l, color: T.brass, metal: 0.8, seg: 12 });
    b.cyl(0.17, 0.15, 0.45, 12, { bone: l, color: plate, metal: 0.6, at: [0, -0.26, 0] });
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    b.box(0.09, 0.34, 0.12, { bone: 4, color: T.dark, metal: 0.8, bevel: 0.02, at: [Math.cos(a) * 0.12, -0.62, Math.sin(a) * 0.12], rot: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] });
  }
  b.cyl(0.16, 0.16, 0.1, 14, { bone: 6, color: T.brass, metal: 0.9, at: [0, -0.52, 0] });
  b.box(0.2, 0.3, 0.3, { bone: 6, color: 0x5b2a1c, metal: 0.4, bevel: 0.03, at: [0, -0.3, 0.22] });
  for (let k = 0; k < 6; k++) b.cyl(0.032, 0.032, 0.55, 8, { bone: 13, color: 0x2c3033, metal: 0.9, at: [Math.cos(k * 1.047) * 0.09, -0.28, Math.sin(k * 1.047) * 0.09] });
  b.cyl(0.14, 0.14, 0.05, 14, { bone: 13, color: T.dark, metal: 0.8, at: [0, -0.42, 0] });
  for (const [u, l] of [[7, 8], [9, 10]]) {
    b.box(0.28, 0.52, 0.32, { bone: u, color: iron, metal: 0.6, bevel: 0.05, at: [0, -0.22, 0] });
    b.ball(0.18, { bone: l, color: T.brass, metal: 0.8, seg: 12 });
    b.box(0.3, 0.42, 0.34, { bone: l, color: plate, metal: 0.55, bevel: 0.05, at: [0, -0.24, 0] });
    b.box(0.4, 0.13, 0.56, { bone: l, color: T.dark, metal: 0.6, bevel: 0.04, at: [0, -0.475, -0.05] });
  }
  // Chest doors, hinged at the sides.
  for (const [bone, s] of [[11, 1], [12, -1]]) {
    b.box(0.36, 0.8, 0.07, { bone, color: plate, metal: 0.6, bevel: 0.025, at: [s * 0.185, 0, -0.13] });
    b.box(0.05, 0.6, 0.05, { bone, color: T.brass, metal: 0.9, at: [s * 0.3, 0, -0.175] });
    for (const y of [-0.28, 0, 0.28]) b.ball(0.03, { bone, color: T.brass, metal: 0.9, at: [s * 0.08, y, -0.17], seg: 6, rings: 5 });
  }
  return b.build();
}

export const RIGS = { hushman: HUSHMAN, bulwark: BULWARK, marksman: HUSHMAN, stoker: HUSHMAN, drone: DRONE, tick: TICK, warden: WARDEN };
const damp = (a, b, k) => a + (b - a) * k;

export function createActors(scene, materials, fx) {
  const geos = { tick: tickGeo(), warden: wardenGeo(), drone: droneGeo() };
  for (const kind of Object.keys(LOOKS)) geos[kind] = soldierGeo(kind);
  const pools = Object.fromEntries(Object.keys(RIGS).map((k) => [k, []]));
  const live = new Map();
  let corpses = [];
  let maxCorpses = 6;
  const v = new THREE.Vector3();

  function make(type) {
    const rig = RIGS[type];
    const root = new THREE.Object3D();
    const bones = rig.map(([, x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); return b; });
    rig.forEach(([parent], i) => (parent < 0 ? root : bones[parent]).add(bones[i]));
    const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    const mesh = new THREE.SkinnedMesh(geos[type], materials.machine);
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return { type, rig, root, bones, skeleton, mesh, id: -1, body: null, t: 0, walk: 0, aim: 0, hit: 0, key: 0, spin: 0, open: 0, stagger: 0, lean: 0 };
  }

  function take(type, e) {
    let a = pools[type].pop();
    if (!a && type !== 'warden' && corpses.length && live.size > 12) { const c = corpses.find((q) => q.type === type); if (c) { release(c); a = pools[type].pop(); } }
    a ??= make(type);
    a.id = e.id;
    a.body = null;
    a.t = a.aim = a.hit = a.open = a.sink = a.lean = 0;
    a.falling = false;
    a.x = e.x; a.y = e.y; a.z = e.z; a.yaw = e.yaw; a.walk = e.walk;
    a.rig.forEach(([, x, y, z], i) => { a.bones[i].position.set(x, y, z); a.bones[i].rotation.set(0, 0, 0); a.bones[i].scale.setScalar(1); });
    a.root.rotation.set(0, 0, 0);
    // A ragdoll places its own bones. Without this, a reused machine stays drawn where the last one fell.
    a.root.matrixWorldAutoUpdate = true;
    a.mesh.visible = true;
    return a;
  }

  function release(a) {
    a.mesh.visible = false;
    if (a.body) { a.physics.removeRagdoll(a.body); a.body = null; }
    corpses = corpses.filter((c) => c !== a);
    live.delete(a.id);
    pools[a.type].push(a);
  }

  function poseHushman(a, e, dt) {
    const B = a.bones;
    const s = Math.sin(a.walk * 3.4);
    const c = Math.cos(a.walk * 3.4);
    const go = Math.min(1, e.speed / 1.6);
    const asleep = e.state === 'dormant' ? 1 : e.state === 'wake' ? Math.max(0, 1 - e.t / 0.8) : 0;
    const wantAim = e.state === 'aim' || e.state === 'fire' ? 1 : e.state === 'move' && e.los ? 0.55 : 0.1;
    a.aim = damp(a.aim, wantAim * (1 - asleep), Math.min(1, dt * 9));
    const fire = e.state === 'fire' ? Math.max(0, 1 - ((e.t % 0.14) / 0.1)) : 0;
    const fl = e.state === 'flinch' ? Math.sin(Math.min(1, e.t / 0.42) * Math.PI) : 0;
    const head = e.flinchPart === 'head' ? fl : fl * 0.4;
    // Clockwork moves in small ticks rather than smoothly.
    const tick = Math.round(Math.sin(e.id * 7 + a.t * 1.7) * 3) / 3;
    B[0].position.y = 0.95 - 0.03 * go * Math.abs(c) - 0.05 * a.aim - 0.05 * fl;
    B[0].rotation.set(0, 0.1 * s * go, 0.05 * s * go);
    B[1].rotation.set(-0.1 * go - 0.06 * a.aim + 0.55 * fl + 0.35 * asleep + fire * 0.05, -0.16 * s * go + 0.35 * a.aim, -0.04 * s * go);
    B[2].rotation.set(-0.05 + 0.7 * head + 0.55 * asleep, -0.35 * a.aim + 0.12 * tick * (1 - a.aim), 0.1 * tick * (1 - a.aim) + 0.5 * head);
    B[5].rotation.set(damp(0.25 - 0.35 * s * go, 0.62, a.aim) - 0.5 * fl, 0, 0.12 - 0.05 * a.aim);
    B[6].rotation.set(damp(0.55, 0.98, a.aim) + fire * 0.12, -0.32 * a.aim, 0);
    B[3].rotation.set(damp(0.1 + 0.4 * s * go, 1.0, a.aim) - 0.4 * fl, 0, -0.1 + 0.55 * a.aim);
    B[4].rotation.set(damp(0.35, 0.42, a.aim), 0, 0.35 * a.aim);
    B[7].rotation.set(0.62 * s * go - 0.15 * fl, 0, 0);
    B[8].rotation.set(-0.75 * Math.max(0, -c) * go - 0.06, 0, 0);
    B[9].rotation.set(-0.62 * s * go + 0.1 * fl, 0, 0);
    B[10].rotation.set(-0.75 * Math.max(0, c) * go - 0.06, 0, 0);
    if (e.state === 'drop') { B[7].rotation.x = 0.7; B[8].rotation.x = -1.1; B[9].rotation.x = 0.4; B[10].rotation.x = -0.9; }
    if (!asleep) a.key += dt * (2.5 + 5 * a.aim);
    B[11].rotation.z = Math.round(a.key * 4) / 4;
    if (a.type === 'bulwark') {
      const aside = e.shield > 0 ? Math.max(asleep, fl, e.state === 'aim' || e.state === 'fire' ? 1 : 0) : 1;
      a.open = damp(a.open, aside, Math.min(1, dt * 9));
      B[12].scale.setScalar(e.shield > 0 ? 1 : 0.0001);
      B[12].position.set(-0.5 * a.open, 0.02 * s * go - 0.06 * a.open, -0.46 + 0.16 * a.open);
      B[12].rotation.set(0.05 + 0.1 * fl, 0.85 * a.open, 0.03 * s * go);
      if (e.shield > 0) { B[3].rotation.set(0.85, 0, -0.1 - 0.4 * a.open); B[4].rotation.set(0.55, 0, 0.2); }
    }
  }

  function poseDrone(a, e, dt) {
    const B = a.bones;
    const hurt = e.state === 'flinch' ? 1 - Math.min(1, e.t / 0.42) : 0;
    a.aim = damp(a.aim, Math.min(1, e.speed / 3), Math.min(1, dt * 5));
    a.spin += dt * 48;
    B[0].rotation.set(-0.28 * a.aim + 0.05 * Math.sin(a.t * 2.3) + hurt * 0.5, 0, 0.07 * Math.sin(a.t * 1.7) + hurt * Math.sin(a.t * 30) * 0.4);
    B[1].rotation.y = a.spin;
    B[2].rotation.y = -a.spin;
    B[3].rotation.x = -0.12 - (e.state === 'fire' ? 0.05 * Math.sin(e.t * 45) : 0);
  }

  function poseTick(a, e) {
    const B = a.bones;
    const wind = e.state === 'aim' ? Math.min(1, e.t / 0.32) : 0;
    const leap = e.state === 'lunge' ? 1 : 0;
    const hurt = e.state === 'flinch' ? 1 - Math.min(1, e.t / 0.42) : 0;
    B[0].position.y = 0.36 - 0.12 * wind + 0.14 * leap + 0.02 * Math.sin(a.t * 9) - 0.1 * hurt;
    B[0].rotation.set(0.25 * wind - 0.3 * leap + hurt * 0.6, 0, Math.sin(a.walk * 7) * 0.06 + hurt * 0.4);
    for (let k = 0; k < 6; k++) {
      const side = k < 3 ? -1 : 1;
      const ph = a.walk * 8 + (k % 2 ? Math.PI : 0) + (side > 0 ? Math.PI : 0);
      const go = Math.min(1, e.speed / 2);
      B[k + 1].rotation.set(0, Math.sin(ph) * 0.5 * go + (1 - (k % 3)) * 0.35 * -side + leap * 0.4 * side * ((k % 3) - 1), Math.max(0, Math.cos(ph)) * 0.35 * go * side + wind * 0.25 * side);
    }
  }

  function poseWarden(a, e, dt) {
    const B = a.bones;
    const s = Math.sin(a.walk * 2.1);
    const c = Math.cos(a.walk * 2.1);
    const go = Math.min(1, e.speed / 1.1);
    const asleep = e.state === 'dormant' ? 1 : e.state === 'wake' ? Math.max(0, 1 - e.t / 0.9) : 0;
    const shoot = e.state === 'aim' || e.state === 'fire' ? 1 : 0;
    a.aim = damp(a.aim, shoot, Math.min(1, dt * 6));
    a.spin += dt * (e.state === 'fire' ? 26 : e.state === 'aim' ? 14 * e.glow : 0);
    let arm = 0;
    if (e.state === 'slam') arm = e.t < 0.75 ? Math.min(1, e.t / 0.5) * 2.5 : Math.max(0, 2.5 - (e.t - 0.75) * 16);
    const vent = e.state === 'vent' ? 1 : 0;
    a.lean = damp(a.lean, vent * 0.22 + asleep * 0.35, Math.min(1, dt * 5));
    B[0].position.y = 1.12 - 0.05 * Math.abs(c) * go - (e.state === 'slam' && e.t > 0.75 ? 0.12 : 0) - 0.1 * asleep;
    B[0].rotation.set(0, 0.12 * s * go, 0.07 * s * go);
    B[1].rotation.set(-a.lean - 0.05 * go - (arm > 1.5 ? -0.15 : 0), -0.14 * s * go, -0.03 * s * go);
    B[2].rotation.set(0.3 * asleep, 0.25 * Math.sin(a.t * 0.9) * (1 - a.aim), 0);
    B[3].rotation.set(0.15 + 0.35 * s * go + arm, 0, -0.18);
    B[4].rotation.set(0.4 + arm * 0.12, 0, 0);
    B[5].rotation.set(damp(0.15 - 0.3 * s * go, 0.5, a.aim), 0, 0.18 - 0.1 * a.aim);
    B[6].rotation.set(damp(0.5, 1.08, a.aim) + (e.state === 'fire' ? Math.random() * 0.03 : 0), 0, 0);
    B[7].rotation.x = 0.45 * s * go;
    B[8].rotation.x = -0.5 * Math.max(0, -c) * go;
    B[9].rotation.x = -0.45 * s * go;
    B[10].rotation.x = -0.5 * Math.max(0, c) * go;
    B[11].rotation.y = 2.0 * e.open;
    B[12].rotation.y = -2.0 * e.open;
    B[13].rotation.y = a.spin;
  }

  const world = (a, bone, x, y, z) => v.set(x, y, z).applyMatrix4(a.bones[bone].matrixWorld);

  function glowFor(a, e) {
    if (e.type === 'drone') {
      const p = world(a, 0, 0, 0.01, -0.3);
      const k = e.glow;
      fx.glow(p.x, p.y, p.z, 0.26 + 0.24 * k, 0.5 + 6 * k, 2.4 + 1.2 * k, 4 - 2.4 * k, 0.05);
      if (Math.sin(a.t * 6) > 0.4) { const q = world(a, 0, 0.06, 0.38, 0.06); fx.glow(q.x, q.y, q.z, 0.12, 5, 0.6, 0.3, 0.02); }
    } else if (e.type === 'marksman') {
      if (e.state === 'dormant') return;
      const p = world(a, 2, 0, 0.155, -0.27);
      fx.glow(p.x, p.y, p.z, 0.18 + 0.4 * e.glow, 3 + 6 * e.glow, 0.3 + e.glow * (e.locked ? 4 : 0.5), 0.2 + (e.locked ? 3 : 0), 0.05);
    } else if (e.type === 'stoker') {
      if (e.state === 'dormant') return;
      const p = world(a, 2, 0, 0.14, -0.2);
      fx.glow(p.x, p.y, p.z, 0.3 + 0.2 * e.glow, 3.6 + 2 * e.glow, 1.3, 0.3, 0.05);
      const q = world(a, 6, 0, -0.9, -0.09);
      fx.glow(q.x, q.y, q.z, 0.14 + 0.25 * e.glow, 4, 2, 0.6, 0.03);
      for (const x of [-0.12, 0.12]) { const r = world(a, 1, x, 0.38, 0.42); fx.glow(r.x, r.y, r.z, 0.2, 2.2, 0.8, 0.2, 0.02); }
    } else if (e.type === 'hushman' || e.type === 'bulwark') {
      if (e.state === 'dormant') return;
      const k = e.glow;
      const p = world(a, 2, 0, 0.155, -0.17);
      const pulse = 0.75 + 0.25 * Math.sin(a.t * 7);
      // Amber while hunting, white-hot just before it fires.
      fx.glow(p.x, p.y, p.z, 0.2 + 0.3 * k, 1.8 * pulse + 4 * k, 0.75 * pulse + 2.4 * k, 0.15 + 1.2 * k, 0.05);
      for (const x of [-0.058, 0.058]) { const q = world(a, 2, x, 0.155, -0.155); fx.glow(q.x, q.y, q.z, 0.055, 5, 2.4, 0.7, 0.04); }
    } else if (e.type === 'tick') {
      const p = world(a, 0, 0, 0.03, -0.38);
      fx.glow(p.x, p.y, p.z, 0.26 + 0.25 * e.glow, 3 + 5 * e.glow, 0.5 + e.glow, 0.25, 0.05);
    } else if (e.state !== 'dormant') {
      const h = world(a, 2, 0, 0.15, -0.24);
      fx.glow(h.x, h.y, h.z, 0.35, 3, 0.9, 0.3, 0.05);
      if (e.open > 0.1) {
        const hot = e.state === 'vent' ? 0.7 + 0.3 * Math.sin(a.t * 20) : 0.6 + 0.6 * e.glow;
        const p = world(a, 1, 0, 0.55, -0.62);
        fx.glow(p.x, p.y, p.z, 1.3 * e.open, 5 * hot, 2.1 * hot, 0.6 * hot, 0.05);
      }
    }
  }

  // Without physics, a broken machine still falls over: this is that animation.
  function fallOver(a, dt) {
    const k = Math.min(1, a.t / 0.55);
    const ease = k * k * (1.7 - 0.7 * k);
    a.root.rotation.set(a.fall * ease * 1.5, a.yaw, 0, 'YXZ');
    a.root.position.y = Math.max(a.floor, a.ground - 6 * a.t * a.t) + 0.1 * ease;
    const loose = Math.min(1, dt * 5);
    for (let i = 1; i < a.bones.length; i++) {
      const r = a.bones[i].rotation;
      r.x = damp(r.x, Math.sin(i * 5.3) * 0.5, loose);
      r.z = damp(r.z, Math.sin(i * 3.1) * 0.6, loose);
    }
    a.root.updateMatrixWorld(true);
  }

  return {
    live, make,
    setTier(t) { maxCorpses = t.corpses; },
    reset() { for (const a of [...live.values(), ...corpses]) release(a); live.clear(); corpses = []; },
    find: (id) => live.get(id) || corpses.find((c) => c.id === id),
    muzzle(id, out) {
      const a = live.get(id);
      if (!a) return null;
      if (a.type === 'warden') return out.copy(world(a, 13, 0, -0.6, 0));
      if (a.type === 'drone') return out.copy(world(a, 3, 0, 0, -0.32));
      return out.copy(world(a, 6, 0, a.type === 'marksman' ? -1.26 : a.type === 'stoker' ? -0.92 : -0.82, -0.09));
    },
    kill(ev, physics) {
      const a = live.get(ev.id);
      if (!a) return null;
      live.delete(ev.id);
      a.t = 0;
      a.sink = 0;
      a.ground = a.root.position.y;
      a.floor = Number.isFinite(a.floor) ? Math.min(a.floor, a.ground) : a.ground;
      a.fall = Math.sin(a.yaw) * ev.dx + Math.cos(a.yaw) * ev.dz > 0 ? 1 : -1;
      corpses.push(a);
      if (physics.ready) { a.physics = physics; a.body = physics.addRagdoll(a.rig, a.bones, ev); a.root.matrixWorldAutoUpdate = false; } else a.falling = true;
      const limit = a.type === 'warden' ? maxCorpses + 1 : maxCorpses;
      if (corpses.length > limit) { const old = corpses.find((c) => c.type !== 'warden' && !c.sink); if (old) old.sink = 0.001; }
      return a;
    },
    // Moves every machine to where the rules say it is, a little smoothed.
    update(s, dt, visible) {
      const seen = new Set();
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        seen.add(e.id);
        let a = live.get(e.id);
        if (!a) { a = take(e.type, e); live.set(e.id, a); }
        a.t += dt;
        const k = 1 - Math.exp(-dt * 26);
        a.x = damp(a.x, e.x, k); a.y = damp(a.y, e.y, k); a.z = damp(a.z, e.z, k);
        a.walk += dt * e.speed;
        let d = e.yaw - a.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        a.yaw += d * (1 - Math.exp(-dt * 16));
        const show = visible(a.x, a.z);
        a.mesh.visible = show;
        if (!show) continue;
        if (e.type === 'warden') poseWarden(a, e, dt); else if (e.type === 'tick') poseTick(a, e); else if (e.type === 'drone') poseDrone(a, e, dt); else poseHushman(a, e, dt);
        a.root.position.set(a.x, a.y, a.z);
        a.root.rotation.set(0, a.yaw, 0);
        a.root.updateMatrixWorld(true);
        glowFor(a, e);
        const big = e.type === 'warden' ? 1.3 : e.type === 'tick' ? 0.55 : 0.6;
        const g = groundUnder(s.world, a.x, a.z, a.y + 0.2, 0.1);
        a.floor = g;
        if (Number.isFinite(g)) fx.blob(a.x, g, a.z, big, 0.55 * Math.max(0, 1 - (a.y - g) / 2.5));
      }
      for (const [id, a] of live) if (!seen.has(id)) release(a);
      for (const a of [...corpses]) {
        a.t += dt;
        if (a.sink) { a.sink += dt * 0.6; if (a.sink > 1) { release(a); continue; } }
        if (a.body) a.physics.readRagdoll(a.body, a.bones, a.sink);
        else { fallOver(a, dt); if (a.sink) a.root.position.y -= a.sink; }
        const m = a.bones[0].matrixWorld.elements;
        a.mesh.visible = visible(m[12], m[14]);
      }
    },
  };

}
