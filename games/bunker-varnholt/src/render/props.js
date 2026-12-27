// Furniture, machinery, doors, pipes and signs. All built from simple shapes.
// Models stand on y = 0 and face south (+z), toward the way in.
import * as THREE from 'three';
import { LEVEL, PROPS, R, ROOMS, S, cellIndex, LIFT } from '../sim/level.js';
import { ALL_PROPS } from '../sim/extras.js';
import { Builder } from './builder.js';
import { dress, posters } from './decor.js';

export const TONE = {
  steel: 0x5d6468, dark: 0x2b2f33, olive: 0x5f6a45, rust: 0x7d4526, brass: 0xb58d45, cream: 0xcfc6a4,
  red: 0xa8301f, wood: 0xc9a878, canvas: 0x8a7f63, blue: 0x46616e, black: 0x15171a, copper: 0xa5613a, glass: 0x9fd8c8,
};
const T = TONE;

// A repeatable random number, so scenery looks the same on every visit.
const seeded = (seed) => () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

const MODELS = {
  crate(b, s = 1) {
    b.box(0.92 * s, 0.92 * s, 0.92 * s, { at: [0, 0.5 * s, 0], layer: S.plank, shade: 0.25 });
    for (const y of [0.05, 0.95]) for (const [x, z, w, d] of [[0, 0.47, 1, 0.07], [0, -0.47, 1, 0.07], [0.47, 0, 0.07, 1], [-0.47, 0, 0.07, 1]]) {
      b.box(w * s, 0.1 * s, d * s, { at: [x * s, y * s, z * s], layer: S.plank, color: 0xb09a78, scale: 2 });
    }
    for (const x of [-0.46, 0.46]) for (const z of [-0.46, 0.46]) b.box(0.09 * s, 0.9 * s, 0.09 * s, { at: [x * s, 0.5 * s, z * s], layer: S.plank, color: 0xa08a68, rot: [0, 0, 0], scale: 2 });
    b.box(0.34 * s, 0.2 * s, 0.01, { at: [0.12 * s, 0.6 * s, 0.468 * s], color: T.olive });
  },
  bigcrate(b) { MODELS.crate(b, 1.4); },
  barrel(b) {
    b.cyl(0.3, 0.3, 1.02, 18, { at: [0, 0.51, 0], color: T.red, metal: 0.4, rough: 0.8, shade: 0.4 });
    for (const y of [0.03, 0.36, 0.68, 1.0]) b.ring(0.3, 0.018, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: T.red, metal: 0.5, seg: 18, tubeSeg: 5 });
    b.cyl(0.303, 0.303, 0.17, 18, { at: [0, 0.52, 0], layer: S.hazard, open: true, scale: 0.35 });
    b.cyl(0.05, 0.05, 0.03, 8, { at: [0.15, 1.03, 0.05], color: T.dark, metal: 0.6 });
  },
  barrier(b) {
    b.box(2.6, 0.35, 0.6, { at: [0, 0.17, 0], layer: S.concrete, bevel: 0.05 });
    b.box(2.6, 0.72, 0.34, { at: [0, 0.68, 0], layer: S.concrete, bevel: 0.05, taper: 0.9 });
    b.box(2.4, 0.14, 0.36, { at: [0, 0.82, 0], layer: S.hazard, scale: 0.7 });
  },
  sandbags(b) {
    const r = seeded(11);
    for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) {
      const x = -0.82 + k * 0.54 + (row % 2) * 0.12;
      if (x > 1) continue;
      b.ball(0.2, { at: [x, 0.13 + row * 0.225, (r() - 0.5) * 0.06], rot: [0, (r() - 0.5) * 0.3, (r() - 0.5) * 0.12], stretch: [1.5, 0.72, 1.5], seg: 10, rings: 7, color: r() > 0.5 ? T.canvas : 0x7b7157, layer: S.rock, scale: 0.25 });
    }
  },
  shelf(b) {
    const r = seeded(5);
    for (const x of [-1.95, 0, 1.95]) for (const z of [-0.4, 0.4]) b.box(0.07, 2.5, 0.07, { at: [x, 1.25, z], color: T.blue, metal: 0.5 });
    for (const y of [0.12, 0.95, 1.75, 2.46]) b.box(3.96, 0.05, 0.88, { at: [0, y, 0], color: T.steel, metal: 0.6 });
    for (const y of [0.145, 0.975, 1.775]) {
      for (let x = -1.65; x < 1.75; x += 0.62) {
        const k = r();
        if (k < 0.18) continue;
        const h = 0.3 + r() * 0.32;
        if (k < 0.55) b.box(0.5, h, 0.62, { at: [x, y + h / 2, (r() - 0.5) * 0.12], rot: [0, (r() - 0.5) * 0.2, 0], layer: S.plank, color: 0xc8b48c, scale: 1.4 });
        else if (k < 0.8) b.box(0.46, h * 0.8, 0.5, { at: [x, y + h * 0.4, 0], rot: [0, (r() - 0.5) * 0.3, 0], color: k < 0.68 ? T.olive : 0x74705f, bevel: 0.03 });
        else b.cyl(0.17, 0.17, h, 10, { at: [x, y + h / 2, 0.08], color: k < 0.9 ? T.rust : T.steel, metal: 0.5 });
      }
    }
  },
  locker(b) {
    for (const x of [-0.6, 0, 0.6]) {
      b.box(0.58, 1.9, 0.56, { at: [x, 1.0, 0], color: T.olive, metal: 0.3, bevel: 0.015, shade: 0.25 });
      b.box(0.48, 1.75, 0.02, { at: [x, 1.0, 0.285], color: 0x6c7850, metal: 0.3 });
      for (const y of [1.62, 1.68, 1.74]) b.box(0.26, 0.02, 0.01, { at: [x, y, 0.3], color: T.black });
      b.box(0.03, 0.14, 0.03, { at: [x + 0.18, 1.05, 0.305], color: T.brass, metal: 0.8 });
    }
    b.box(1.8, 0.06, 0.58, { at: [0, 0.03, 0], color: T.dark });
  },
  cabinet(b) {
    b.box(0.96, 1.66, 0.66, { at: [0, 0.85, 0], color: 0x59625f, metal: 0.4, bevel: 0.02, shade: 0.3 });
    for (let k = 0; k < 4; k++) {
      b.box(0.86, 0.35, 0.02, { at: [0, 0.27 + k * 0.4, 0.335], color: 0x68736f, metal: 0.4 });
      b.box(0.18, 0.03, 0.03, { at: [0, 0.36 + k * 0.4, 0.355], color: T.brass, metal: 0.8 });
    }
  },
  desk(b) {
    b.box(1.6, 0.06, 0.8, { at: [0, 0.77, 0], layer: S.plank, color: 0xb79b74 });
    b.box(0.45, 0.72, 0.7, { at: [-0.53, 0.37, 0], color: T.olive, metal: 0.3 });
    for (const z of [-0.34, 0.34]) b.box(0.05, 0.74, 0.05, { at: [0.74, 0.37, z], color: T.dark, metal: 0.5 });
    b.box(0.4, 0.02, 0.3, { at: [-0.35, 0.81, 0.1], rot: [0, 0.3, 0], color: T.cream });
    b.cyl(0.09, 0.12, 0.16, 10, { at: [-0.6, 0.9, -0.22], color: T.olive });
  },
  bench(b) {
    b.box(2.4, 0.07, 0.9, { at: [0, 0.87, 0], color: T.steel, metal: 0.7, rough: 0.8 });
    for (const x of [-1.12, 1.12]) for (const z of [-0.38, 0.38]) b.box(0.06, 0.85, 0.06, { at: [x, 0.43, z], color: T.dark, metal: 0.6 });
    b.box(2.2, 0.03, 0.8, { at: [0, 0.25, 0], color: T.dark, metal: 0.6 });
    b.box(0.5, 0.34, 0.4, { at: [-0.8, 1.07, -0.15], color: T.olive, bevel: 0.03 });
    b.cyl(0.07, 0.07, 0.02, 12, { at: [-0.86, 1.1, 0.055], rot: [Math.PI / 2, 0, 0], color: 0x7dffc0, glow: 0.25 });
    b.cyl(0.05, 0.06, 0.24, 8, { at: [0.95, 1.02, -0.2], color: T.glass, rough: 0.2, glow: 0.05 });
  },
  console(b) {
    b.box(1.2, 0.85, 0.56, { at: [0, 0.42, 0], color: T.olive, metal: 0.3, bevel: 0.03, shade: 0.3 });
    b.box(1.2, 0.05, 0.5, { at: [0, 0.96, 0.02], rot: [0.5, 0, 0], color: T.dark, metal: 0.5 });
    b.box(1.2, 0.36, 0.2, { at: [0, 1.0, -0.18], color: T.olive, metal: 0.3 });
    const r = seeded(3);
    for (let k = 0; k < 10; k++) b.box(0.05, 0.03, 0.05, { at: [-0.5 + (k % 5) * 0.12, 1.02 - Math.floor(k / 5) * 0.09, 0.03 + Math.floor(k / 5) * 0.14], rot: [0.5, 0, 0], color: [0xff5a3a, 0xffc14a, 0x6dffb0][Math.floor(r() * 3)], glow: 0.35 });
    b.cyl(0.035, 0.035, 0.34, 8, { at: [0.4, 1.1, 0.1], rot: [-0.3, 0, 0], color: T.steel, metal: 0.8 });
    b.ball(0.06, { at: [0.4, 1.28, 0.05], color: T.red });
  },
  generator(b) {
    // A diesel the size of a bus, with a flywheel on the side you walk past.
    b.box(7, 0.5, 4.4, { at: [0, 0.25, 0], layer: S.hazard });
    b.box(6.2, 1.5, 2.6, { at: [0, 1.25, 0], color: T.olive, metal: 0.4, bevel: 0.08, shade: 0.35 });
    for (let k = 0; k < 6; k++) {
      const x = -2.5 + k;
      b.box(0.72, 0.6, 1.5, { at: [x, 2.3, 0], color: 0x4a5338, metal: 0.4, bevel: 0.05 });
      b.cyl(0.2, 0.16, 0.5, 10, { at: [x, 2.85, 0], color: T.steel, metal: 0.7 });
      b.pipe([[x, 2.4, 0.7], [x, 2.75, 1.05], [x, 3.05, 1.05]], 0.07, { color: T.copper, metal: 0.8 });
    }
    b.pipe([[-3, 3.1, 1.05], [3.1, 3.1, 1.05], [3.1, 7.9, 1.05]], 0.17, { color: T.rust, metal: 0.4, seg: 12 });
    b.cyl(1.25, 1.25, 0.34, 28, { at: [3.35, 1.7, 0], rot: [0, 0, Math.PI / 2], color: T.dark, metal: 0.7 });
    b.ring(1.22, 0.12, { at: [3.35, 1.7, 0], rot: [0, Math.PI / 2, 0], color: T.steel, metal: 0.8, seg: 28 });
    b.cyl(1.05, 1.05, 1.0, 22, { at: [-3, 1.65, 0], rot: [0, 0, Math.PI / 2], color: T.blue, metal: 0.5 });
    for (let k = -2; k <= 2; k++) b.box(0.9, 0.8, 0.05, { at: [k * 1.15, 1.2, 1.33], color: 0x39412c, metal: 0.4 });
    b.box(1.5, 1.1, 0.5, { at: [0, 1.3, 1.95], color: T.steel, metal: 0.4, bevel: 0.03 });
  },
  pod(b) {
    b.cyl(0.55, 0.5, 0.35, 18, { at: [0, 0.17, 0], color: T.dark, metal: 0.6 });
    b.cyl(0.42, 0.42, 1.7, 18, { at: [0, 1.2, 0], color: 0x3f8f7d, rough: 0.15, glow: 0.12 });
    b.cyl(0.48, 0.55, 0.45, 18, { at: [0, 2.27, 0], color: T.steel, metal: 0.6 });
    for (let k = 0; k < 4; k++) b.box(0.07, 1.8, 0.07, { at: [Math.cos(k * 1.57 + 0.78) * 0.47, 1.2, Math.sin(k * 1.57 + 0.78) * 0.47], color: T.brass, metal: 0.8 });
    // Something hangs inside: the outline of an unfinished machine.
    b.ball(0.15, { at: [0, 1.72, 0.3], color: 0x14312c });
    b.box(0.36, 0.6, 0.12, { at: [0, 1.25, 0.34], color: 0x14312c, bevel: 0.05 });
  },
  phone(b) {
    b.box(0.8, 0.8, 0.5, { at: [0, 0.4, 0], layer: S.plank, color: 0x9d8159 });
    b.box(0.5, 0.42, 0.24, { at: [0, 1.02, -0.05], color: T.olive, bevel: 0.04 });
    b.cyl(0.11, 0.11, 0.03, 16, { at: [0.06, 1.03, 0.08], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.8 });
    b.box(0.09, 0.34, 0.09, { at: [-0.18, 1.05, 0.12], color: T.black, bevel: 0.03 });
    b.box(0.07, 0.04, 0.03, { at: [0.16, 1.19, 0.08], color: 0xffb347, glow: 1 });
  },
  relay(b) {
    b.box(1.1, 0.3, 0.9, { at: [0, 0.15, 0], color: T.dark, metal: 0.5 });
    b.box(0.95, 2.0, 0.6, { at: [0, 1.3, -0.1], color: 0x3b4649, metal: 0.5, bevel: 0.04 });
    for (const x of [-0.27, 0, 0.27]) {
      b.cyl(0.09, 0.09, 1.0, 12, { at: [x, 1.45, 0.28], color: 0x36e0ff, glow: 0.9 });
      for (const y of [0.9, 2.0]) b.cyl(0.13, 0.13, 0.1, 12, { at: [x, y, 0.28], color: T.brass, metal: 0.8 });
    }
    for (let k = 0; k < 5; k++) b.ring(0.52, 0.03, { at: [0, 0.7 + k * 0.35, 0], rot: [Math.PI / 2, 0, 0], color: T.copper, metal: 0.9 });
    b.cyl(0.05, 0.05, 0.4, 8, { at: [0, 2.45, 0], color: T.brass, metal: 0.8 });
    b.ball(0.12, { at: [0, 2.62, 0], color: 0x36e0ff, glow: 0.8 });
  },
  rail(b) {
    for (const x of [-0.96, 0]) b.cyl(0.03, 0.03, 1.02, 8, { at: [x, 0.51, 0], color: 0xb9902f, metal: 0.4 });
    for (const y of [0.55, 1.02]) b.pipe([[-1, y, 0], [1, y, 0]], 0.028, { color: 0xb9902f, metal: 0.4, seg: 6 });
    b.box(2, 0.12, 0.02, { at: [0, 0.06, 0], color: T.dark, metal: 0.5 });
  },
  pillar(b, o) {
    const h = o.y1 - o.y0;
    b.box(1, h, 1, { at: [0, h / 2, 0], layer: S.concrete, bevel: 0.06 });
    b.box(1.14, 0.9, 1.14, { at: [0, 0.45, 0], layer: S.hazard });
    b.box(1.2, 0.35, 1.2, { at: [0, h - 0.17, 0], color: T.steel, metal: 0.5 });
  },
  rubble(b) {
    const r = seeded(21);
    for (let k = 0; k < 11; k++) {
      const s = 0.35 + r() * 0.55;
      const x = (r() - 0.5) * 1.8;
      b.box(s * 1.3, s, s * 1.1, { at: [x, 0.2 + r() * (1.05 - Math.abs(x) * 0.6), (r() - 0.5) * 0.9], rot: [r() * 3, r() * 3, r() * 3], layer: S.rock, scale: 0.4, bevel: 0.08 });
    }
    b.pipe([[-0.6, 0.3, 0.3], [0.2, 1.5, 0.1], [0.5, 1.8, 0.4]], 0.02, { color: T.rust });
  },
  slab(b) {
    const r = seeded(8);
    b.box(2.6, 0.9, 1.3, { at: [0, 0.45, 0], rot: [0.05, 0, 0.04], layer: S.concrete, bevel: 0.08 });
    b.box(2.1, 1.1, 1.2, { at: [0.1, 1.3, 0], rot: [-0.08, 0.2, -0.1], layer: S.concrete, bevel: 0.08 });
    b.box(1.5, 0.8, 1.1, { at: [-0.2, 2.15, 0], rot: [0.1, -0.2, 0.14], layer: S.rock, scale: 0.5, bevel: 0.08 });
    for (let k = 0; k < 5; k++) b.pipe([[-1 + k * 0.45, 0.8, 0], [-1 + k * 0.5, 2.3 + r() * 0.5, 0.2 - r() * 0.4]], 0.018, { color: T.rust, seg: 5 });
  },
  bunk(b) {
    for (const x of [-0.96, 0.96]) for (const z of [-0.4, 0.4]) b.cyl(0.028, 0.028, 1.9, 8, { at: [x, 0.95, z], color: T.blue, metal: 0.5 });
    for (const y of [0.42, 1.3]) {
      b.box(1.92, 0.05, 0.82, { at: [0, y, 0], color: T.blue, metal: 0.5 });
      b.box(1.84, 0.14, 0.76, { at: [0, y + 0.09, 0], color: 0x9a927a, layer: S.rock, scale: 0.2, bevel: 0.05 });
      b.box(0.36, 0.1, 0.56, { at: [-0.7, y + 0.2, 0], color: T.cream, layer: S.rock, scale: 0.2, bevel: 0.04 });
      b.box(1.0, 0.05, 0.8, { at: [0.4, y + 0.18, 0], color: y < 1 ? 0x5a3a30 : T.olive, layer: S.rock, scale: 0.2, bevel: 0.02 });
    }
    for (const y of [0.7, 0.95, 1.2]) b.pipe([[0.96, y, -0.38], [0.96, y, 0.38]], 0.018, { color: T.blue, metal: 0.5, seg: 6 });
    b.box(0.5, 0.22, 0.36, { at: [-0.3, 0.12, 0.12], color: 0x3f4a38, bevel: 0.02 });
  },
  table(b) {
    b.box(1.8, 0.05, 1.0, { at: [0, 0.755, 0], layer: S.plank, color: 0xb79b74 });
    for (const x of [-0.82, 0.82]) for (const z of [-0.42, 0.42]) b.box(0.06, 0.74, 0.06, { at: [x, 0.37, z], layer: S.plank, color: 0x9a815c });
    // Somebody left in the middle of supper and a game of cards.
    for (const [x, z] of [[-0.55, -0.15], [0.5, 0.2]]) { b.cyl(0.12, 0.09, 0.025, 16, { at: [x, 0.79, z], color: 0x8b949a, metal: 0.7 }); b.cyl(0.045, 0.04, 0.09, 12, { at: [x + 0.22, 0.825, z - 0.05], color: T.cream }); }
    const r = seeded(17);
    for (let k = 0; k < 9; k++) b.box(0.06, 0.003, 0.09, { at: [-0.12 + r() * 0.42, 0.783 + k * 0.001, -0.25 + r() * 0.4], rot: [0, r() * 3, 0], color: k % 3 ? 0xe5dcc0 : T.red });
    b.cyl(0.035, 0.04, 0.24, 10, { at: [0.12, 0.9, -0.36], color: 0x3a5a3a, rough: 0.2 });
    b.cyl(0.013, 0.02, 0.1, 8, { at: [0.12, 1.06, -0.36], color: 0x3a5a3a, rough: 0.2 });
  },
  cylinders(b) {
    [[-0.3, T.olive, 1.4], [0, 0x3c6a8a, 1.3], [0.3, 0x8a7f63, 1.42]].forEach(([x, color, h]) => {
      b.cyl(0.135, 0.135, h - 0.25, 16, { at: [x, (h - 0.25) / 2, 0], color, metal: 0.45, shade: 0.3 });
      b.ball(0.135, { at: [x, h - 0.25, 0], color, metal: 0.45, seg: 16, to: Math.PI / 2, stretch: [1, 0.8, 1] });
      b.cyl(0.03, 0.03, 0.1, 8, { at: [x, h - 0.1, 0], color: T.brass, metal: 0.9 });
      b.ring(0.045, 0.01, { at: [x, h - 0.04, 0], rot: [Math.PI / 2, 0, 0], color: T.red, metal: 0.4, seg: 12 });
    });
    for (const y of [0.5, 1.0]) b.pipe([[-0.46, y, 0.15], [0.46, y, 0.15]], 0.014, { color: T.dark, metal: 0.7, seg: 6 });
    b.box(1.0, 0.06, 0.42, { at: [0, 0.03, 0], color: T.dark, metal: 0.5 });
  },
  spool(b) {
    for (const y of [0.05, 0.9]) { b.cyl(0.5, 0.5, 0.09, 22, { at: [0, y, 0], layer: S.plank, color: 0xc0a078 }); b.ring(0.48, 0.016, { at: [0, y + 0.03, 0], rot: [Math.PI / 2, 0, 0], color: T.dark, metal: 0.6, seg: 22 }); }
    for (let k = 0; k < 7; k++) b.ring(0.3, 0.055, { at: [0, 0.17 + k * 0.1, 0], rot: [Math.PI / 2, 0, k], color: k % 2 ? T.black : 0x22262a, seg: 18 });
    b.cyl(0.07, 0.07, 0.02, 12, { at: [0, 0.955, 0], color: T.dark, metal: 0.6 });
  },
  trolley(b) {
    for (const y of [0.24, 0.72]) b.box(1.16, 0.035, 0.74, { at: [0, y, 0], color: T.steel, metal: 0.6 });
    for (const x of [-0.56, 0.56]) for (const z of [-0.35, 0.35]) { b.cyl(0.016, 0.016, 0.82, 6, { at: [x, 0.5, z], color: T.steel, metal: 0.7 }); b.cyl(0.06, 0.06, 0.03, 12, { at: [x, 0.06, z], rot: [Math.PI / 2, 0, 0], color: T.black }); }
    b.pipe([[0.58, 0.9, -0.35], [0.64, 0.95, -0.3], [0.64, 0.95, 0.3], [0.58, 0.9, 0.35]], 0.016, { color: T.steel, metal: 0.7, seg: 6 });
    b.box(0.42, 0.2, 0.3, { at: [-0.26, 0.84, 0.05], color: T.red, metal: 0.4, bevel: 0.02 });
    b.pipe([[-0.38, 0.95, 0.05], [-0.34, 1.0, 0.05], [-0.18, 1.0, 0.05], [-0.14, 0.95, 0.05]], 0.01, { color: T.dark, metal: 0.7, seg: 6 });
    b.pipe([[0.12, 0.75, -0.16], [0.42, 0.75, 0.14]], 0.014, { color: 0x9aa4aa, metal: 0.9, seg: 6 });
    b.ring(0.1, 0.035, { at: [0.2, 0.78, 0.2], rot: [Math.PI / 2, 0, 0], color: 0x9a6a3a, seg: 16 });
    b.box(0.6, 0.24, 0.4, { at: [0.1, 0.38, 0], layer: S.plank, color: 0xb09a78 });
  },
  boiler(b) {
    b.cyl(0.62, 0.62, 0.12, 22, { at: [0, 0.06, 0], color: T.dark, metal: 0.5 });
    b.cyl(0.56, 0.56, 1.7, 24, { at: [0, 0.97, 0], color: 0x6a4a34, metal: 0.5, shade: 0.3 });
    b.ball(0.56, { at: [0, 1.82, 0], color: 0x6a4a34, metal: 0.5, seg: 24, to: Math.PI / 2, stretch: [1, 0.55, 1] });
    for (const y of [0.4, 1.0, 1.6]) b.ring(0.565, 0.026, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.8, seg: 26 });
    b.box(0.46, 0.36, 0.08, { at: [0, 0.68, 0.56], color: T.dark, metal: 0.7, bevel: 0.03 });
    for (let k = 0; k < 5; k++) b.box(0.3, 0.022, 0.03, { at: [0, 0.58 + k * 0.05, 0.6], color: 0xff8a2a, glow: 0.7 });
    for (const x of [-0.17, 0.17]) { b.cyl(0.09, 0.09, 0.05, 18, { at: [x, 1.32, 0.56], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9 }); b.cyl(0.075, 0.075, 0.056, 18, { at: [x, 1.32, 0.56], rot: [Math.PI / 2, 0, 0], color: T.cream, glow: 0.05 }); b.box(0.008, 0.06, 0.06, { at: [x + 0.01, 1.34, 0.565], rot: [0, 0, x * 5], color: T.red }); }
    b.pipe([[0, 2.05, 0], [0, 2.32, 0], [-0.5, 2.32, 0]], 0.08, { color: T.copper, metal: 0.8, seg: 12 });
    b.ring(0.1, 0.016, { at: [0.5, 1.0, 0.34], rot: [0, 0.9, 0], color: T.red, metal: 0.4, seg: 14 });
  },
  rack(b) {
    // Radio rack: valves, dials and a patch board that nobody unplugged.
    b.box(1.06, 1.96, 0.62, { at: [0, 0.98, -0.02], color: 0x39434a, metal: 0.5, bevel: 0.02, shade: 0.25 });
    for (let k = 0; k < 4; k++) b.box(0.94, 0.4, 0.03, { at: [0, 0.32 + k * 0.45, 0.3], color: k % 2 ? 0x4d5a60 : 0x58656a, metal: 0.4, bevel: 0.01 });
    const r = seeded(29);
    for (let k = 0; k < 14; k++) b.box(0.03, 0.03, 0.02, { at: [-0.4 + (k % 7) * 0.13, 0.72 + Math.floor(k / 7) * 0.09, 0.32], color: [0xff5a3a, 0xffc14a, 0x6dffb0, 0x5ad4ff][Math.floor(r() * 4)], glow: r() > 0.4 ? 0.7 : 0.05 });
    for (const x of [-0.27, 0.27]) { b.cyl(0.12, 0.12, 0.03, 20, { at: [x, 1.22, 0.32], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.8 }); b.cyl(0.1, 0.1, 0.036, 20, { at: [x, 1.22, 0.32], rot: [Math.PI / 2, 0, 0], color: 0xffd9a0, glow: 0.18 }); b.box(0.006, 0.08, 0.04, { at: [x + 0.015, 1.24, 0.323], rot: [0, 0, -0.5], color: T.black }); }
    for (let k = 0; k < 5; k++) { b.cyl(0.032, 0.036, 0.12, 10, { at: [-0.32 + k * 0.16, 1.66, 0.36], color: 0xffa24a, glow: 0.4, rough: 0.2 }); b.cyl(0.036, 0.036, 0.03, 10, { at: [-0.32 + k * 0.16, 1.59, 0.36], color: T.dark }); }
    for (const [x0, x1, c] of [[-0.35, 0.1, T.red], [-0.15, 0.35, T.black], [0.0, 0.25, 0xc99a2c]]) b.pipe([[x0, 0.42, 0.33], [(x0 + x1) / 2, 0.24, 0.42], [x1, 0.4, 0.33]], 0.011, { color: c, seg: 5 });
  },
  medpoint(b) {
    b.box(0.84, 1.1, 0.24, { at: [0, 1.2, 0], color: 0xd8d2bc, metal: 0.1, bevel: 0.03 });
    b.box(0.76, 1.0, 0.03, { at: [0, 1.2, 0.12], color: 0xc4bda4, bevel: 0.012 });
    b.box(0.36, 0.1, 0.02, { at: [0, 1.42, 0.145], color: 0x2fae5a, glow: 0.5 });
    b.box(0.1, 0.36, 0.02, { at: [0, 1.42, 0.145], color: 0x2fae5a, glow: 0.5 });
    b.box(0.6, 0.03, 0.12, { at: [0, 0.86, 0.17], color: T.steel, metal: 0.7 });
    for (const [x, c] of [[-0.2, 0x7a4a2a], [-0.08, 0x3a6a8a], [0.05, T.cream]]) b.cyl(0.032, 0.032, 0.11, 10, { at: [x, 0.93, 0.17], color: c, rough: 0.3 });
    b.ball(0.045, { at: [0.2, 0.915, 0.17], color: 0xf0ebe0, seg: 10, rings: 8 });
    b.box(0.5, 0.62, 0.14, { at: [0, 0.31, -0.02], color: T.steel, metal: 0.5 });
  },
  ammopoint(b) {
    b.box(1.08, 1.4, 0.44, { at: [0, 0.72, -0.02], color: 0x4a5336, metal: 0.4, bevel: 0.02, shade: 0.3 });
    b.box(0.94, 0.5, 0.05, { at: [0, 1.06, 0.2], color: 0x23271c, metal: 0.3 });
    // Magazines stand in the open shelf and belts hang below.
    for (let k = 0; k < 7; k++) b.box(0.05, 0.26, 0.05, { at: [-0.36 + k * 0.12, 0.98, 0.23], rot: [0.06, 0, 0], color: 0x2c3033, metal: 0.7, bevel: 0.006 });
    for (let k = 0; k < 9; k++) b.cyl(0.014, 0.014, 0.08, 8, { at: [-0.4 + k * 0.1, 1.17, 0.25], color: T.brass, metal: 0.9 });
    b.box(0.9, 0.5, 0.03, { at: [0, 0.42, 0.205], color: 0x5f6a45, metal: 0.4, bevel: 0.01 });
    for (let k = 0; k < 3; k++) { b.cyl(0.03, 0.03, 0.18, 10, { at: [-0.16 + k * 0.16, 0.44, 0.225], color: 0xffc14a, glow: 0.45 }); b.cyl(0.03, 0.006, 0.07, 10, { at: [-0.16 + k * 0.16, 0.565, 0.225], color: 0xffc14a, glow: 0.45 }); }
    b.box(1.1, 0.05, 0.48, { at: [0, 1.44, -0.01], layer: S.hazard, scale: 0.5 });
  },
  column(b) {
    // The transmitter: a stack of ceramic rings around a lit core, floor to roof.
    b.cyl(3.0, 2.6, 0.6, 32, { at: [0, 0.3, 0], layer: S.hazard });
    b.cyl(1.25, 1.25, 14, 24, { at: [0, 7, 0], color: 0x2bd4ff, glow: 0.42 });
    for (let k = 0; k < 13; k++) {
      const y = 1.0 + k * 1.02;
      const wide = k % 3 === 0;
      b.cyl(wide ? 2.5 : 1.9, wide ? 2.5 : 1.9, wide ? 0.42 : 0.55, 28, { at: [0, y, 0], color: wide ? T.dark : 0xb9b39c, metal: wide ? 0.6 : 0, rough: wide ? 1 : 0.35 });
      if (wide) b.ring(2.5, 0.1, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9, seg: 32 });
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      b.box(0.24, 14, 0.24, { at: [Math.cos(a) * 2.2, 7, Math.sin(a) * 2.2], color: T.steel, metal: 0.6 });
    }
  },
};

const INSTANCED = new Set(['crate', 'bigcrate', 'barrel', 'barrier', 'relay', 'slab', 'spool']);

function signAtlas() {
  const words = ['VARNHOLT', 'GUARD POST', 'GENERATOR', 'STORES', 'ARMOURY', 'QUIET ROOM', 'LABORATORY', 'BROADCAST', 'LIFT', 'NO LIGHTS', '01', '02', '03', '04', '05', 'IT CAN HEAR YOU'];
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1024, 1024);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  words.forEach((w, i) => {
    const x = (i % 2) * 512 + 256;
    const y = Math.floor(i / 2) * 128 + 66;
    const hand = w === 'IT CAN HEAR YOU' || w === 'NO LIGHTS';
    g.font = `${hand ? 700 : 900} ${w.length > 10 ? 54 : 84}px ${hand ? '"Segoe Print", "Comic Sans MS", cursive' : 'Impact, "Arial Narrow", "Roboto Condensed", sans-serif'}`;
    g.fillStyle = hand ? '#5a1810' : '#1d1f1e';
    g.fillText(w, x, y, 490);
    if (!hand) {
      // Stencil bridges and flaked paint.
      g.fillStyle = '#fff';
      for (let k = 0; k < w.length * 26; k++) {
        const s = Math.random() * 3.2;
        g.fillRect(x - 250 + Math.random() * 500, y - 60 + Math.random() * 120, s, s);
      }
      g.fillRect(x - 256, y - 2, 512, 4);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { t, words };
}

// text, x, y, n, facing (0 south, 1 west, 2 north, 3 east), height, room
const SIGNS = [
  ['VARNHOLT', 0, 2.05, 6, 3, 0.75, 'tunnel'], ['01', 5, 2.05, 9, 1, 0.8, 'tunnel'], ['GUARD POST', 5, 2.1, 13.4, 1, 0.42, 'tunnel'],
  ['GENERATOR', 5.6, 2.3, 30, 0, 0.6, 'guard'], ['NO LIGHTS', -0.9, 1.9, 30, 0, 0.6, 'guard'], ['02', 5, 1.9, 34, 1, 0.8, 'landing'],
  ['GENERATOR', 7, 3.4, 38, 2, 0.9, 'generator'], ['STORES', 5.8, -0.4, 63, 0, 0.8, 'generator'], ['NO LIGHTS', -1, -0.9, 63, 0, 0.7, 'generator'],
  ['03', -0.6, -0.6, 64, 2, 0.9, 'stores'], ['ARMOURY', 17, -0.2, 74.6, 1, 0.5, 'stores'], ['QUIET ROOM', 6, -0.4, 87, 0, 0.6, 'stores'],
  ['IT CAN HEAR YOU', 5, -1.5, 94, 1, 0.55, 'quiet'], ['LABORATORY', 0, -1.1, 97.6, 3, 0.42, 'quiet'],
  ['04', -1.2, -0.5, 101, 2, 0.8, 'lab'], ['BROADCAST', 5.6, -0.6, 120, 0, 0.55, 'lab'], ['05', 5, -2.7, 125, 1, 0.8, 'descent'],
  ['LIFT', 19, -2.2, 151.6, 1, 0.8, 'core'], ['LIFT', 24, -3.4, 146, 2, 0.6, 'service'], ['LIFT', 32, 2.2, 104, 3, 0.8, 'service'],
];

function decorate(add) {
  const on = (room) => add[R[room]];
  const frame = (d) => {
    const alongN = d.x1 - d.x0 > d.z1 - d.z0;
    const w = alongN ? d.x1 - d.x0 : d.z1 - d.z0;
    const cx = (d.x0 + d.x1) / 2;
    const cz = (d.z0 + d.z1) / 2;
    const b = add[d.room];
    b.at(cx, d.y0, cz, alongN ? 0 : Math.PI / 2);
    for (const z of [-0.47, 0.47]) {
      for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) b.box(0.24, 2.8, 0.2, { at: [x, 1.4, z], color: T.steel, metal: 0.5, bevel: 0.03 });
      b.box(w + 0.2, 0.26, 0.22, { at: [0, 2.7, z], layer: S.hazard, scale: 0.6 });
    }
    b.at();
  };
  LEVEL.doors.forEach(frame);

  // Lamps.
  for (const l of LEVEL.lamps) {
    const b = add[l.room];
    if (l.group === 0) {
      const long = Math.max(l.hw, l.hd) * 2;
      b.at(l.x, l.y, l.z, l.hd > l.hw ? Math.PI / 2 : 0);
      b.box(long + 0.12, 0.09, 0.34, { at: [0, 0.07, 0], color: T.cream, metal: 0.3 });
      b.box(long, 0.05, 0.2, { at: [0, 0.01, 0], color: 0xffffff, glow: 2 });
    } else {
      const color = l.group === 1 ? 0xffe0b0 : 0xff6a50;
      b.at(l.x, l.y, l.z);
      b.ball(0.1, { color, glow: l.group === 1 ? 3 : 4, seg: 10, rings: 8 });
      b.ring(0.13, 0.014, { color: T.dark, metal: 0.6, seg: 12, tubeSeg: 4 });
      b.ring(0.13, 0.014, { rot: [0, Math.PI / 2, 0], color: T.dark, metal: 0.6, seg: 12, tubeSeg: 4 });
      b.box(0.1, 0.12, 0.1, { at: [0, 0.16, 0], color: T.dark, metal: 0.5 });
    }
    b.at();
  }

  // 1. Entry tunnel: ribs, pipes, cable tray.
  let b = on('tunnel');
  for (let n = 1; n < 16; n += 3) {
    b.at(2.5, 0, -n);
    for (const s of [-1, 1]) {
      b.box(0.3, 3.4, 0.5, { at: [s * 2.36, 1.7, 0], layer: S.concrete, bevel: 0.04 });
      b.box(0.9, 0.28, 0.48, { at: [s * 1.95, 3.05, 0], rot: [0, 0, s * -0.72], layer: S.concrete });
    }
    b.box(5, 0.26, 0.5, { at: [0, 3.28, 0], layer: S.concrete, bevel: 0.03 });
  }
  b.at();
  b.pipe([[0.24, 2.62, 2], [0.24, 2.62, -16]], 0.09, { color: T.rust, metal: 0.4 });
  b.pipe([[0.2, 2.36, 2], [0.2, 2.36, -16]], 0.05, { color: T.copper, metal: 0.7 });
  b.box(0.3, 0.05, 18, { at: [4.72, 2.75, -7], color: T.dark, metal: 0.5 });
  for (const [x, y] of [[4.66, 2.8], [4.74, 2.81], [4.8, 2.8]]) b.pipe([[x, y, 2], [x, y, -16]], 0.03, { color: T.black, seg: 5 });
  // The outer door you came in through, shut behind you.
  b.box(4.2, 3.2, 0.3, { at: [2.5, 1.6, 1.86], layer: S.panel });
  b.ring(0.5, 0.06, { at: [2.5, 1.5, 1.62], color: T.red, metal: 0.5, seg: 20 });
  for (const a of [0, 1, 2]) b.box(0.95, 0.06, 0.06, { at: [2.5, 1.5, 1.64], rot: [0, 0, (a * Math.PI) / 3], color: T.red, metal: 0.5 });

  // 2. Guard post.
  b = on('guard');
  for (const n of [20, 23.5, 27]) b.box(15, 0.34, 0.4, { at: [2.5, 3.43, -n], layer: S.concrete });
  b.pipe([[-4.85, 3.05, -17], [-4.85, 3.05, -29.8], [9.8, 3.05, -29.8]], 0.1, { color: T.rust, metal: 0.4 });
  b.box(0.05, 1.3, 2.2, { at: [9.95, 1.95, -26], color: T.cream });
  for (let k = 0; k < 9; k++) b.box(0.02, 0.2 + (k % 3) * 0.12, 0.26, { at: [9.92, 1.75 + (k % 2) * 0.5, -25.2 - Math.floor(k / 2) * 0.42], color: k % 4 ? 0xe5dcc0 : T.red });
  b.box(0.9, 0.03, 0.9, { at: [-1.4, 0.72, -26.2], layer: S.plank, color: 0xb79b74 });

  // 3. Generator hall: roof girders, a crane, wall ribs.
  b = on('landing');
  b.pipe([[0.25, 2.8, -31], [0.25, 2.8, -37]], 0.12, { color: T.rust, metal: 0.4 });
  b = on('generator');
  for (const n of [43, 48.5, 54, 59.5]) {
    b.box(25, 0.12, 0.4, { at: [2.5, 4.9, -n], color: T.steel, metal: 0.5 });
    b.box(25, 0.5, 0.08, { at: [2.5, 4.65, -n], color: T.steel, metal: 0.5 });
    b.box(25, 0.08, 0.36, { at: [2.5, 4.4, -n], color: T.steel, metal: 0.5 });
  }
  for (const x of [-9.8, 14.8]) for (const n of [42.5, 47, 52, 62]) b.box(0.5, 8, 0.6, { at: [x, 1, -n], layer: S.concrete, bevel: 0.05 });
  b.box(1.4, 0.8, 1.0, { at: [6.5, 4.0, -51], color: 0xc99a2c, metal: 0.4, bevel: 0.05 });
  b.pipe([[6.5, 3.6, -51], [6.5, 1.6, -51]], 0.025, { color: T.dark, seg: 5 });
  b.ring(0.18, 0.05, { at: [6.5, 1.42, -51], color: T.dark, metal: 0.7, arc: 4.6 });
  b.pipe([[-9.7, -1.2, -53], [-9.7, 3.6, -53], [-9.7, 3.6, -40]], 0.16, { color: T.rust, metal: 0.4 });
  b.box(19, 0.14, 0.08, { at: [2.5, -0.06, -42.02], layer: S.hazard });
  for (const x of [-10.95, 15.95]) for (const n of [54.5, 57.5, 60.5]) b.ring(0.7, 0.05, { at: [x + (x < 0 ? 0.06 : -0.06), -1.6, -n], rot: [0, Math.PI / 2, 0], color: T.brass, metal: 0.8, seg: 20 });

  // 4. Stores and armoury.
  b = on('stores');
  for (const n of [66, 71, 76, 81, 86]) b.box(29, 0.4, 0.4, { at: [2.5, 1.0, -n], layer: S.concrete });
  b.box(0.8, 0.5, 23, { at: [-1.2, 0.85, -75.5], color: 0x7c8486, metal: 0.6 });
  for (let n = 65; n < 87; n += 2) b.box(0.86, 0.56, 0.06, { at: [-1.2, 0.85, -n], color: T.steel, metal: 0.6 });
  b.pipe([[6.4, 0.8, -64], [6.4, 0.8, -87]], 0.12, { color: T.red, metal: 0.3 });
  b.pipe([[-11.8, 0.4, -64.2], [-11.8, 0.4, -86.8]], 0.09, { color: T.copper, metal: 0.7 });
  b = on('armoury');
  for (const n of [69.4, 70.6, 73.4, 74.6]) {
    b.box(0.12, 0.1, 0.9, { at: [23.8, -1.7, -n], layer: S.plank });
    for (let k = -1; k <= 1; k++) b.box(0.06, 0.9, 0.1, { at: [23.74, -1.75, -n + k * 0.28], rot: [0.1, 0, 0], color: T.black, metal: 0.6, bevel: 0.02 });
  }

  // 5. Quiet room and laboratory.
  b = on('quiet');
  b.box(0.7, 0.45, 12, { at: [0.5, -0.3, -94], color: 0x7c8486, metal: 0.6 });
  for (let n = 89; n < 100; n += 1.5) b.box(0.76, 0.5, 0.06, { at: [0.5, -0.3, -n], color: T.steel, metal: 0.6 });
  b.pipe([[4.8, -0.4, -88], [4.8, -0.4, -100]], 0.06, { color: T.copper, metal: 0.7 });
  // A reel-to-reel recorder, still turning.
  b.box(0.8, 1.7, 0.5, { at: [4.68, -2.15, -92.2], rot: [0, -Math.PI / 2, 0], color: 0x4a5251, metal: 0.4 });
  for (const y of [-1.65, -2.2]) b.cyl(0.04, 0.04, 0.06, 12, { at: [4.4, y, -92.2], rot: [0, 0, Math.PI / 2], color: T.dark, metal: 0.8 });
  b = on('lab');
  for (const n of [103, 109, 115]) b.box(21, 0.24, 0.3, { at: [2.5, 0.28, -n], color: T.steel, metal: 0.5 });
  b.pipe([[-7.7, 0.1, -101], [-7.7, 0.1, -119.7], [12.7, 0.1, -119.7]], 0.09, { color: T.copper, metal: 0.7 });
  for (const x of [-7.2, 12.2]) for (const n of [103.5, 105.5, 107.5]) b.pipe([[x, -0.55, -n], [x, 0.1, -n]], 0.08, { color: T.brass, metal: 0.8 });
  b.box(0.05, 0.9, 1.7, { at: [-2.05, -1.2, -104.5], color: 0x23302b });
  b.box(0.06, 0.05, 1.8, { at: [-2.02, -1.67, -104.5], color: T.wood });

  // 6. Stairs down and the broadcast hall.
  b = on('descent');
  for (let n = 122; n < 131; n += 3) {
    const y = -3 - 0.3 * (n - 120);
    b.box(5, 0.2, 0.3, { at: [2.5, y + 3.0, -n - 0.5], color: T.steel, metal: 0.5 });
    for (const x of [0.12, 4.88]) b.box(0.2, 3.3, 0.3, { at: [x, y + 1.5, -n - 0.5], color: T.steel, metal: 0.5 });
  }
  b = on('core');
  for (let k = 0; k < 8; k++) {
    // Cables sag from the transmitter to the walls.
    const a = (k / 8) * Math.PI * 2 + 0.39;
    const p = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const d = 2.3 + t * 11.6;
      p.push([2.5 + Math.cos(a) * d, 5.4 - Math.sin(t * Math.PI) * 2.6 + t * 0.8, -148.5 + Math.sin(a) * d]);
    }
    b.pipe(p, 0.09, { color: T.black, rough: 0.6, seg: 6 });
  }
  for (const y of [-2, 3.2]) b.ring(3.3, 0.09, { at: [2.5, y, -148.5], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.8, seg: 36 });
  for (const [x, n] of [[-13.8, 148], [-13.8, 157], [18.8, 140], [18.8, 157]]) b.box(0.5, 14, 0.9, { at: [x, 1, -n], layer: S.panel, bevel: 0.05 });
  for (const x of [-4, 9]) b.box(0.9, 14, 0.5, { at: [x, 1, -132.2], layer: S.panel, bevel: 0.05 });

  // 7. Service tunnel: pit props and a pipe that leaks steam.
  b = on('service');
  const prop = (x, y, n, turn) => {
    b.at(x, y, -n, turn ? Math.PI / 2 : 0);
    for (const s of [-1, 1]) b.box(0.24, 3.6, 0.24, { at: [s * 2.3, 1.8, 0], layer: S.plank, color: 0x9a815c, rot: [0, 0, s * 0.03] });
    b.box(5, 0.26, 0.28, { at: [0, 3.44, 0], layer: S.plank, color: 0x9a815c });
    b.at();
  };
  for (const x of [22.5, 27, 31]) prop(x, -6, 148.5, true);
  for (let n = 97; n < 146; n += 4) prop(34.5, LEVEL.floor[cellIndex(34, n)], n, false);
  b.pipe([[36.7, -3, -146], [36.7, -3, -139], [36.7, 3.1, -119], [36.7, 3.1, -95]], 0.13, { color: T.rust, metal: 0.4 });
  b.pipe([[32.2, -3.2, -146], [32.2, -3.2, -139], [32.2, 2.9, -119], [32.2, 2.9, -95]], 0.05, { color: T.black, seg: 5 });

  // 8. The lift: a cage with its lights on, the first friendly thing you have seen.
  b = on('lift');
  const lx = LIFT.x;
  const lz = LIFT.z;
  b.box(4.4, 0.14, 4.4, { at: [lx, 0.07, lz], layer: S.hazard });
  for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) b.box(0.16, 9, 0.16, { at: [lx + x, 4.5, lz + z], color: 0xc99a2c, metal: 0.5 });
  for (const y of [2.9, 3.05]) for (const z of [-2.1, 2.1]) b.box(4.4, 0.1, 0.12, { at: [lx, y, lz + z], color: 0xc99a2c, metal: 0.5 });
  for (const x of [-2.1, 2.1]) b.box(0.12, 0.1, 4.4, { at: [lx + x, 3, lz], color: 0xc99a2c, metal: 0.5 });
  b.box(4.4, 0.08, 4.4, { at: [lx, 3.14, lz], color: T.steel, metal: 0.5 });
  for (const x of [-1.2, 1.2]) b.box(0.7, 0.05, 0.3, { at: [lx + x, 3.06, lz], color: 0xfff0cc, glow: 0.8 });
  for (let k = 0; k < 9; k++) b.box(0.03, 2.8, 0.03, { at: [lx - 2 + k * 0.5, 1.5, lz - 2.1], color: 0xc99a2c, metal: 0.5 });
  b.pipe([[lx, 3.2, lz], [lx, 9, lz]], 0.05, { color: T.dark, metal: 0.6 });
}

export function buildProps(materials) {
  const add = ROOMS.map(() => new Builder());
  decorate(add);
  dress(add);
  const instanced = {};
  const groups = {};
  const place = (p) => {
    const room = LEVEL.room[cellIndex(p.x, -p.z)];
    add[room].at(p.x, p.y, p.z, p.face !== undefined ? (p.face * Math.PI) / 2 : p.turn ? (p.x > 2.5 ? -Math.PI / 2 : Math.PI / 2) : 0);
    MODELS[p.kind](add[room], p);
    add[room].at();
  };
  ALL_PROPS.forEach((p, index) => {
    if (p.kind === 'columnside') return;
    if (INSTANCED.has(p.kind)) (groups[p.kind] ??= []).push({ p, index });
    else place(p);
  });
  groups.slab = LEVEL.slabs.map((p, index) => ({ p, index }));

  const statics = add.map((b) => {
    if (b.empty) return null;
    const m = new THREE.Mesh(b.build(), materials.things);
    m.receiveShadow = true;
    m.castShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const [kind, list] of Object.entries(groups)) {
    const b = new Builder();
    MODELS[kind](b);
    const mesh = new THREE.InstancedMesh(b.build(), materials.things, list.length);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const slot = new Map();
    list.forEach(({ p, index }, i) => {
      slot.set(index, i);
      const wob = kind === 'crate' || kind === 'barrel' ? Math.sin(index * 12.9) * (kind === 'barrel' ? 3 : 0.12) : 0;
      const face = kind === 'relay' ? (p.x < -10 ? Math.PI / 2 : p.x > 15 ? -Math.PI / 2 : 0) : p.turn ? Math.PI / 2 : wob;
      m4.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(UP, face), one);
      mesh.setMatrixAt(i, m4);
    });
    mesh.userData = { slot, home: mesh.instanceMatrix.array.slice() };
    instanced[kind] = mesh;
  }

  // Doors: one sliding leaf each.
  const leaf = new Builder();
  leaf.box(3, 2.8, 0.26, { at: [0, 1.4, 0], layer: S.panel, metal: 0.4 });
  for (const z of [-0.15, 0.15]) {
    leaf.box(2.8, 0.34, 0.05, { at: [0, 0.3, z], layer: S.hazard, scale: 0.7 });
    leaf.box(0.12, 2.5, 0.05, { at: [-1.0, 1.4, z], color: T.dark, metal: 0.5 });
    leaf.box(0.12, 2.5, 0.05, { at: [1.0, 1.4, z], color: T.dark, metal: 0.5 });
    leaf.ring(0.3, 0.04, { at: [0, 1.5, z * 1.25], color: T.brass, metal: 0.8, seg: 20 });
    leaf.box(0.56, 0.05, 0.04, { at: [0, 1.5, z * 1.25], color: T.brass, metal: 0.8 });
    leaf.box(0.05, 0.56, 0.04, { at: [0, 1.5, z * 1.25], color: T.brass, metal: 0.8 });
  }
  const leafGeo = leaf.build();
  const doors = {};
  for (const d of LEVEL.doors) {
    if (d.kind === 'arch') continue;
    const m = new THREE.Mesh(leafGeo, materials.things);
    m.position.set((d.x0 + d.x1) / 2, d.y0, (d.z0 + d.z1) / 2);
    if (d.x1 - d.x0 < d.z1 - d.z0) m.rotation.y = Math.PI / 2;
    m.castShadow = m.receiveShadow = true;
    m.userData.base = d.y0;
    doors[d.id] = m;
  }

  // Painted signs multiply with the wall, so they are lit by whatever lights it.
  const { t, words } = signAtlas();
  const signMat = new THREE.MeshBasicMaterial({ map: t, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: false });
  const signs = ROOMS.map(() => []);
  for (const [text, x, y, n, face, h, room] of SIGNS) {
    const k = words.indexOf(text);
    const w = h * 4;
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (k % 2) * 0.5 + uv.getX(i) * 0.5, 1 - (Math.floor(k / 2) + 1 - uv.getY(i)) / 8);
    const m = new THREE.Mesh(g, signMat);
    m.rotation.y = [0, -Math.PI / 2, Math.PI, Math.PI / 2][face];
    m.position.set(x, y, -n);
    m.position.x += [0, -0.02, 0, 0.02][face];
    m.position.z += [0.02, 0, -0.02, 0][face];
    signs[R[room]].push(m);
  }

  posters(signs);

  return {
    statics, instanced, doors, signs,
    remove(kind, index) {
      const mesh = instanced[kind];
      const i = mesh?.userData.slot.get(index);
      if (i === undefined) return;
      mesh.setMatrixAt(i, none);
      mesh.instanceMatrix.needsUpdate = true;
    },
    reset(obs) {
      for (const [kind, mesh] of Object.entries(instanced)) {
        mesh.instanceMatrix.array.set(mesh.userData.home);
        mesh.instanceMatrix.needsUpdate = true;
        if (kind !== 'slab') for (const index of mesh.userData.slot.keys()) if (!obs[index].alive) this.remove(kind, index);
      }
    },
    // Slabs hang out of sight above the ceiling until they fall.
    slab(i, y, tilt) {
      const mesh = instanced.slab;
      const p = LEVEL.slabs[i];
      m4.makeRotationZ(tilt).setPosition(p.x, y, p.z);
      mesh.setMatrixAt(i, m4);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export { PROPS };
