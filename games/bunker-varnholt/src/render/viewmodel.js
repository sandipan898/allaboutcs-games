// The weapon in the player's hands: seven guns, gloved hands, recoil, sway,
// reloads and swaps.
import * as THREE from 'three';
import { S } from '../sim/level.js';
import { WEAPONS } from '../sim/mission.js';
import { Builder } from './builder.js';
import { TONE as T } from './props.js';

const STEEL = 0x34393d;
const GLOVE = 0x4b3a29;
const SLEEVE = 0x30373d;

function hand(b, x, y, z, left) {
  const s = left ? -1 : 1;
  b.box(0.052, 0.075, 0.062, { at: [x, y, z], rot: [0.25, 0, 0], color: GLOVE, layer: S.rock, scale: 0.12, bevel: 0.018 });
  for (let k = 0; k < 4; k++) b.box(0.05, 0.017, 0.024, { at: [x - s * 0.008, y + 0.026 - k * 0.018, z - 0.036 + k * 0.004], color: 0x3f3022, bevel: 0.007 });
  b.box(0.018, 0.05, 0.022, { at: [x - s * 0.03, y + 0.03, z - 0.008], rot: [-0.7, 0, 0], color: 0x3f3022, bevel: 0.007 });
  const g = new THREE.CylinderGeometry(0.036, 0.052, 0.36, 12);
  g.translate(0, -0.2, 0);
  b.geo(g, { at: [x, y - 0.01, z + 0.03], rot: [-1.05, 0, s * 0.35], color: SLEEVE, layer: S.rock, scale: 0.14 });
  const c = new THREE.CylinderGeometry(0.042, 0.042, 0.03, 12);
  c.translate(0, -0.055, 0);
  b.geo(c, { at: [x, y - 0.01, z + 0.03], rot: [-1.05, 0, s * 0.35], color: 0x33383f });
}

const GUNS = {
  pistol: {
    at: [0.155, -0.165, -0.4], ads: [0, -0.103, -0.36], muzzle: [0, 0.052, -0.2], eject: [0.02, 0.06, -0.02], slide: 0.045,
    body(b) {
      b.box(0.026, 0.026, 0.19, { at: [0, 0.018, -0.075], color: STEEL, metal: 0.8, bevel: 0.004 });
      b.box(0.027, 0.1, 0.046, { at: [0, -0.045, 0.012], rot: [0.22, 0, 0], layer: S.plank, color: 0x7c6748, bevel: 0.008 });
      b.ring(0.022, 0.004, { at: [0, -0.012, -0.038], rot: [0, Math.PI / 2, 0], color: STEEL, metal: 0.8, seg: 14 });
      hand(b, 0.004, -0.055, 0.02, false);
      hand(b, -0.022, -0.07, 0.01, true);
    },
    top(b) {
      b.box(0.029, 0.03, 0.2, { at: [0, 0.048, -0.08], color: 0x454b50, metal: 0.85, bevel: 0.005 });
      b.cyl(0.008, 0.008, 0.02, 10, { at: [0, 0.052, -0.19], rot: [Math.PI / 2, 0, 0], color: T.black, metal: 0.8 });
      for (let k = 0; k < 5; k++) b.box(0.031, 0.022, 0.003, { at: [0, 0.048, 0.0 + k * 0.006 - 0.012], color: T.black, metal: 0.6 });
      b.box(0.004, 0.01, 0.006, { at: [0, 0.067, -0.17], color: 0x9affc0, glow: 0.35 });
      for (const x of [-0.008, 0.008]) b.box(0.005, 0.01, 0.005, { at: [x, 0.067, 0.012], color: T.black });
    },
    mag(b) { b.box(0.02, 0.1, 0.03, { at: [0, -0.05, 0.014], rot: [0.22, 0, 0], color: STEEL, metal: 0.7 }); },
  },
  smg: {
    at: [0.15, -0.17, -0.38], ads: [0, -0.111, -0.43], muzzle: [0, 0.05, -0.43], eject: [0.03, 0.06, -0.04], slide: 0.03,
    body(b) {
      b.cyl(0.024, 0.024, 0.32, 14, { at: [0, 0.05, -0.02], rot: [Math.PI / 2, 0, 0], color: 0x3b4146, metal: 0.8 });
      b.cyl(0.021, 0.021, 0.2, 12, { at: [0, 0.05, -0.27], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.8 });
      for (let k = 0; k < 4; k++) for (const a of [0, 1, 2, 3]) b.cyl(0.006, 0.006, 0.003, 8, { at: [Math.cos(a * 1.57 + 0.78) * 0.0212, 0.05 + Math.sin(a * 1.57 + 0.78) * 0.0212, -0.2 - k * 0.042], rot: [Math.PI / 2, 0, a * 1.57 + 0.78 - Math.PI / 2, 'ZYX'], color: T.black });
      b.cyl(0.01, 0.012, 0.07, 10, { at: [0, 0.05, -0.4], rot: [Math.PI / 2, 0, 0], color: T.black, metal: 0.9 });
      b.box(0.03, 0.035, 0.24, { at: [0, 0.018, 0.0], color: STEEL, metal: 0.7, bevel: 0.004 });
      b.box(0.03, 0.095, 0.042, { at: [0, -0.045, 0.06], rot: [0.3, 0, 0], layer: S.plank, color: 0x7c6748, bevel: 0.008 });
      b.box(0.034, 0.034, 0.15, { at: [0, 0.006, -0.17], layer: S.plank, color: 0x7c6748, bevel: 0.01 });
      b.box(0.005, 0.03, 0.005, { at: [0, 0.088, -0.36], color: T.black });
      b.box(0.003, 0.007, 0.003, { at: [0, 0.103, -0.36], color: 0x9affc0, glow: 0.35 });
      for (const x of [-0.009, 0.009]) b.box(0.005, 0.028, 0.005, { at: [x, 0.086, 0.08], color: T.black });
      // End cap with its bayonet ring, and a wire stock folded along the right side.
      b.cyl(0.0255, 0.0255, 0.022, 18, { at: [0, 0.05, 0.142], rot: [Math.PI / 2, 0, 0], color: 0x596168, metal: 0.7 });
      b.cyl(0.015, 0.018, 0.012, 14, { at: [0, 0.05, 0.158], rot: [Math.PI / 2, 0, 0], color: 0x747d84, metal: 0.8 });
      b.cyl(0.005, 0.005, 0.006, 8, { at: [0, 0.05, 0.166], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9 });
      for (const a of [0.8, 2.35, 3.93, 5.5]) b.box(0.006, 0.006, 0.02, { at: [Math.cos(a) * 0.0255, 0.05 + Math.sin(a) * 0.0255, 0.143], color: 0x8b949a, metal: 0.8 });
      b.box(0.034, 0.012, 0.03, { at: [0, 0.079, 0.08], color: 0x4a5157, metal: 0.7, bevel: 0.003 });
      b.pipe([[0.03, 0.045, 0.13], [0.034, 0.045, -0.12], [0.034, 0.0, -0.12], [0.03, 0.0, 0.1]], 0.0035, { color: 0x6b747a, metal: 0.8, seg: 6 });
      hand(b, 0.004, -0.05, 0.068, false);
      hand(b, -0.004, -0.014, -0.18, true);
    },
    top(b) { b.cyl(0.006, 0.006, 0.04, 8, { at: [0.03, 0.06, -0.05], rot: [0, 0, Math.PI / 2], color: T.brass, metal: 0.9 }); },
    mag(b) { b.box(0.022, 0.19, 0.036, { at: [0, -0.1, -0.055], rot: [-0.08, 0, 0], color: 0x2c3033, metal: 0.7, bevel: 0.004 }); },
  },
  shotgun: {
    at: [0.16, -0.18, -0.42], ads: [0, -0.092, -0.46], muzzle: [0, 0.055, -0.56], eject: [0.03, 0.05, 0.0], slide: 0.1,
    body(b) {
      for (const x of [-0.016, 0.016]) b.cyl(0.0165, 0.0165, 0.56, 12, { at: [x, 0.052, -0.28], rot: [Math.PI / 2, 0, 0], color: 0x3b4146, metal: 0.85 });
      b.cyl(0.013, 0.013, 0.42, 10, { at: [0, 0.022, -0.24], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.8 });
      for (const z of [-0.2, -0.5]) b.box(0.07, 0.03, 0.02, { at: [0, 0.045, z], color: T.brass, metal: 0.9, bevel: 0.004 });
      b.box(0.05, 0.075, 0.17, { at: [0, 0.028, 0.05], color: 0x50585e, metal: 0.75, bevel: 0.008 });
      b.box(0.042, 0.05, 0.008, { at: [0, 0.034, 0.135], color: 0x3d4449, metal: 0.7, bevel: 0.003 });
      // Breech plate, twin hammers and the opening lever, which is what you see when aiming.
      for (const x of [-0.013, 0.013]) {
        b.cyl(0.003, 0.003, 0.004, 8, { at: [x * 0.9, 0.046, 0.139], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9 });
        b.box(0.007, 0.022, 0.008, { at: [x, 0.073, 0.118], rot: [0.5, 0, 0], color: 0x8b949a, metal: 0.8, bevel: 0.002 });
      }
      b.box(0.008, 0.006, 0.045, { at: [0, 0.068, 0.118], rot: [0, 0.25, 0], color: T.brass, metal: 0.9, bevel: 0.002 });
      b.box(0.051, 0.005, 0.171, { at: [0, 0.006, 0.05], color: T.brass, metal: 0.9 });
      b.box(0.004, 0.04, 0.12, { at: [0.027, 0.03, 0.05], color: T.brass, metal: 0.9 });
      b.box(0.036, 0.07, 0.2, { at: [0, -0.02, 0.2], rot: [-0.3, 0, 0], layer: S.plank, color: 0x6b5740, bevel: 0.014 });
      b.ball(0.006, { at: [0, 0.074, -0.54], color: T.brass, glow: 0.3, seg: 8, rings: 6 });
      hand(b, 0.004, -0.03, 0.14, false);
    },
    top(b) {
      b.box(0.054, 0.046, 0.15, { at: [0, 0.014, -0.24], layer: S.plank, color: 0x6b5740, bevel: 0.014 });
      hand(b, -0.004, -0.014, -0.23, true);
    },
    mag() {},
    pump: { wait: 0.35, back: 0.1 },
  },
  magnum: {
    at: [0.155, -0.16, -0.42], ads: [0, -0.107, -0.4], muzzle: [0, 0.056, -0.3], eject: [0.03, 0.05, -0.02], slide: 0.012,
    body(b) {
      b.cyl(0.0125, 0.0125, 0.22, 12, { at: [0, 0.054, -0.19], rot: [Math.PI / 2, 0, 0], color: 0x6a7278, metal: 0.9 });
      b.box(0.016, 0.022, 0.21, { at: [0, 0.034, -0.185], color: 0x596066, metal: 0.85, bevel: 0.004 });
      b.box(0.012, 0.012, 0.2, { at: [0, 0.071, -0.19], color: 0x4a5157, metal: 0.8, bevel: 0.003 });
      b.box(0.03, 0.02, 0.1, { at: [0, 0.078, -0.035], color: 0x596066, metal: 0.85, bevel: 0.004 });
      b.box(0.028, 0.055, 0.04, { at: [0, 0.036, 0.02], color: 0x596066, metal: 0.85, bevel: 0.006 });
      b.box(0.028, 0.02, 0.09, { at: [0, 0.008, -0.03], color: 0x596066, metal: 0.85, bevel: 0.004 });
      b.box(0.031, 0.105, 0.05, { at: [0, -0.045, 0.035], rot: [0.32, 0, 0], layer: S.plank, color: 0x8a5a34, bevel: 0.012 });
      b.ring(0.022, 0.004, { at: [0, -0.012, -0.022], rot: [0, Math.PI / 2, 0], color: 0x6a7278, metal: 0.8, seg: 14 });
      b.box(0.004, 0.014, 0.01, { at: [0, 0.084, -0.29], color: 0xffa24a, glow: 0.4 });
      for (const x of [-0.009, 0.009]) b.box(0.006, 0.01, 0.006, { at: [x, 0.092, 0.01], color: T.black });
      hand(b, 0.004, -0.055, 0.042, false);
      hand(b, -0.022, -0.07, 0.03, true);
    },
    // The hammer.
    top(b) { b.box(0.009, 0.026, 0.012, { at: [0, 0.074, 0.044], rot: [0.5, 0, 0], color: 0x8b949a, metal: 0.8, bevel: 0.003 }); },
    mag(b) {
      b.cyl(0.026, 0.026, 0.062, 18, { at: [0, 0.044, -0.036], rot: [Math.PI / 2, 0, 0], color: 0x747d84, metal: 0.9 });
      for (let k = 0; k < 6; k++) b.cyl(0.0055, 0.0055, 0.064, 8, { at: [Math.cos(k * 1.047) * 0.017, 0.044 + Math.sin(k * 1.047) * 0.017, -0.036], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9 });
    },
  },
  rifle: {
    at: [0.16, -0.18, -0.42], ads: [0, -0.13, -0.34], muzzle: [0, 0.05, -0.78], eject: [0.03, 0.06, 0.0], slide: 0,
    body(b) {
      b.cyl(0.012, 0.014, 0.62, 12, { at: [0, 0.05, -0.45], rot: [-Math.PI / 2, 0, 0], color: 0x3b4146, metal: 0.85 });
      b.cyl(0.02, 0.02, 0.07, 12, { at: [0, 0.05, -0.74], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.85 });
      b.box(0.036, 0.05, 0.24, { at: [0, 0.036, -0.03], color: 0x50585e, metal: 0.75, bevel: 0.008 });
      b.box(0.044, 0.044, 0.42, { at: [0, 0.008, -0.28], layer: S.plank, color: 0x7a5433, bevel: 0.014 });
      b.box(0.038, 0.075, 0.26, { at: [0, -0.02, 0.2], rot: [-0.22, 0, 0], layer: S.plank, color: 0x7a5433, bevel: 0.014 });
      for (const z of [-0.16, -0.42]) b.box(0.048, 0.05, 0.016, { at: [0, 0.014, z], color: T.brass, metal: 0.9, bevel: 0.003 });
      // Telescope.
      b.cyl(0.019, 0.019, 0.24, 16, { at: [0, 0.108, -0.05], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.7 });
      b.cyl(0.027, 0.021, 0.05, 16, { at: [0, 0.108, -0.19], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.7 });
      b.cyl(0.024, 0.024, 0.03, 16, { at: [0, 0.108, 0.078], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.8 });
      b.cyl(0.0225, 0.0225, 0.004, 16, { at: [0, 0.108, -0.216], rot: [Math.PI / 2, 0, 0], color: 0x7fd0ff, glow: 0.12, rough: 0.1 });
      b.cyl(0.02, 0.02, 0.002, 16, { at: [0, 0.108, 0.0935], rot: [Math.PI / 2, 0, 0], color: 0x0d1720, rough: 0.08 });
      for (const z of [-0.12, 0.03]) b.box(0.014, 0.04, 0.02, { at: [0, 0.08, z], color: T.dark, metal: 0.7 });
      hand(b, 0.004, -0.03, 0.13, false);
      hand(b, -0.004, -0.02, -0.3, true);
    },
    top(b) {
      b.cyl(0.009, 0.009, 0.12, 10, { at: [0.008, 0.058, 0.05], rot: [Math.PI / 2, 0, 0], color: 0x9aa4aa, metal: 0.9 });
      b.pipe([[0.012, 0.058, 0.07], [0.05, 0.04, 0.075]], 0.005, { color: 0x9aa4aa, metal: 0.9, seg: 6 });
      b.ball(0.011, { at: [0.052, 0.038, 0.075], color: 0x9aa4aa, metal: 0.9, seg: 8, rings: 6 });
    },
    mag(b) { b.box(0.024, 0.06, 0.07, { at: [0, -0.03, -0.07], color: 0x2c3033, metal: 0.7, bevel: 0.004 }); },
    pump: { wait: 0.3, back: 0.08 },
  },
  lmg: {
    at: [0.17, -0.2, -0.4], ads: [0, -0.128, -0.44], muzzle: [0, 0.05, -0.6], eject: [0.04, 0.05, -0.04], slide: 0.02,
    body(b) {
      b.box(0.056, 0.08, 0.32, { at: [0, 0.038, 0], color: STEEL, metal: 0.75, bevel: 0.008 });
      b.cyl(0.027, 0.027, 0.3, 14, { at: [0, 0.05, -0.3], rot: [Math.PI / 2, 0, 0], color: 0x3b4146, metal: 0.8 });
      for (let k = 0; k < 6; k++) b.ring(0.029, 0.004, { at: [0, 0.05, -0.2 - k * 0.042], color: 0x50585e, metal: 0.8, seg: 16 });
      b.cyl(0.013, 0.017, 0.16, 10, { at: [0, 0.05, -0.52], rot: [-Math.PI / 2, 0, 0], color: T.black, metal: 0.9 });
      b.box(0.034, 0.1, 0.045, { at: [0, -0.045, 0.1], rot: [0.3, 0, 0], layer: S.plank, color: 0x6b5740, bevel: 0.01 });
      b.box(0.04, 0.08, 0.2, { at: [0, 0.01, 0.24], rot: [-0.1, 0, 0], layer: S.plank, color: 0x6b5740, bevel: 0.014 });
      b.pipe([[-0.02, 0.08, -0.12], [-0.02, 0.125, -0.1], [-0.02, 0.125, 0.02], [-0.02, 0.08, 0.04]], 0.006, { color: T.dark, metal: 0.7, seg: 6 });
      for (const x of [-0.018, 0.018]) b.pipe([[x, 0.028, -0.42], [x * 1.6, 0.005, -0.24]], 0.005, { color: 0x6b747a, metal: 0.8, seg: 6 });
      b.box(0.005, 0.034, 0.005, { at: [0, 0.095, -0.44], color: T.black });
      b.box(0.004, 0.008, 0.004, { at: [0, 0.116, -0.44], color: 0x9affc0, glow: 0.35 });
      for (const x of [-0.01, 0.01]) b.box(0.006, 0.03, 0.006, { at: [x, 0.1, 0.1], color: T.black });
      hand(b, 0.004, -0.05, 0.108, false);
      hand(b, -0.05, -0.02, -0.2, true);
    },
    top(b) { b.box(0.03, 0.012, 0.02, { at: [0.04, 0.055, 0.02], color: T.brass, metal: 0.9, bevel: 0.003 }); },
    // The drum it is named after.
    mag(b) {
      b.cyl(0.085, 0.085, 0.05, 24, { at: [0, -0.07, -0.06], rot: [Math.PI / 2, 0, 0], color: 0x3f474c, metal: 0.7 });
      b.ring(0.085, 0.006, { at: [0, -0.07, -0.035], color: T.brass, metal: 0.9, seg: 24 });
      b.cyl(0.02, 0.02, 0.056, 12, { at: [0, -0.07, -0.06], rot: [Math.PI / 2, 0, 0], color: T.brass, metal: 0.9 });
    },
  },
  arc: {
    at: [0.16, -0.18, -0.4], ads: [0, -0.125, -0.42], muzzle: [0, 0.05, -0.44], eject: [0.03, 0.05, 0.0], slide: 0.012,
    body(b) {
      b.box(0.054, 0.07, 0.24, { at: [0, 0.036, 0.02], color: 0x4b5558, metal: 0.6, bevel: 0.012 });
      b.cyl(0.013, 0.013, 0.34, 12, { at: [0, 0.05, -0.26], rot: [Math.PI / 2, 0, 0], color: 0x2fcfff, glow: 0.45 });
      for (let k = 0; k < 6; k++) b.ring(0.034 - k * 0.0025, 0.0055, { at: [0, 0.05, -0.14 - k * 0.046], color: T.copper, metal: 0.95, seg: 20 });
      for (const a of [0.8, 2.35, 3.93, 5.5]) b.pipe([[Math.cos(a) * 0.036, 0.05 + Math.sin(a) * 0.036, -0.1], [Math.cos(a) * 0.022, 0.05 + Math.sin(a) * 0.022, -0.42]], 0.0035, { color: T.brass, metal: 0.9, seg: 5 });
      b.ball(0.016, { at: [0, 0.05, -0.435], color: 0x9fe8ff, glow: 0.9, seg: 10, rings: 8 });
      b.box(0.032, 0.095, 0.044, { at: [0, -0.045, 0.06], rot: [0.3, 0, 0], layer: S.plank, color: 0x7c6748, bevel: 0.008 });
      b.cyl(0.014, 0.014, 0.01, 14, { at: [0, 0.074, 0.05], color: T.cream });
      b.pipe([[0.028, 0.03, 0.1], [0.05, 0.02, 0.02], [0.03, 0.04, -0.1]], 0.005, { color: T.black, seg: 6 });
      for (const x of [-0.012, 0.012]) b.box(0.004, 0.03, 0.004, { at: [x, 0.085, 0.1], color: T.black });
      hand(b, 0.004, -0.05, 0.068, false);
      hand(b, -0.004, -0.01, -0.1, true);
    },
    top(b) { b.box(0.012, 0.016, 0.03, { at: [0.02, 0.078, 0.0], color: 0xff7a3a, glow: 0.4, bevel: 0.004 }); },
    mag(b) {
      b.cyl(0.018, 0.018, 0.1, 14, { at: [0, -0.04, -0.03], color: 0x2fcfff, glow: 0.35 });
      for (const y of [-0.09, 0.0]) b.cyl(0.021, 0.021, 0.014, 14, { at: [0, y, -0.03], color: T.brass, metal: 0.9 });
    },
  },
};

const SHOVE = { shotgun: 1, rifle: 1.2, magnum: 0.95, smg: 0.35, lmg: 0.4, arc: 0.22 };

export function createViewmodel(materials) {
  const group = new THREE.Group();
  const guns = {};
  for (const [id, def] of Object.entries(GUNS)) {
    const g = new THREE.Group();
    const parts = {};
    for (const part of ['body', 'top', 'mag']) {
      const b = new Builder();
      def[part](b);
      if (b.empty) continue;
      const m = new THREE.Mesh(b.build(), materials.view);
      m.frustumCulled = false;
      m.renderOrder = -1;
      g.add(m);
      parts[part] = m;
    }
    g.visible = false;
    group.add(g);
    guns[id] = { def, g, parts };
  }
  let shown = 'pistol';
  let swapDown = 0;
  let sway = { x: 0, y: 0 };
  let bob = 0;
  let recoil = 0;
  let shove = 0;
  let last = { yaw: 0, pitch: 0 };
  let pump = 1;
  let landing = 0;
  let turn = 0; // the revolver's cylinder
  let turned = 0;
  return {
    group,
    shot(weapon) { recoil = 1; shove = SHOVE[weapon] || 0.6; pump = GUNS[weapon].pump ? 0 : 1; if (weapon === 'magnum') turn += Math.PI / 3; },
    landed(v) { landing = Math.min(1, v / 8); },
    muzzleAt(out) { return guns[shown].g.localToWorld(out.set(...guns[shown].def.muzzle)); },
    ejectAt(out) { return guns[shown].g.localToWorld(out.set(...guns[shown].def.eject)); },
    update(p, dt, view) {
      if (p.weapon !== shown && swapDown < 1) swapDown = Math.min(1, swapDown + dt * 9);
      else { shown = p.weapon; swapDown = Math.max(0, swapDown - dt * 6); }
      const { def, parts } = guns[shown];
      for (const [id, q] of Object.entries(guns)) q.g.visible = id === shown;
      const gun = guns[shown].g;
      recoil = Math.max(0, recoil - dt * 9);
      shove *= Math.exp(-dt * 11);
      landing *= Math.exp(-dt * 8);
      let dy = view.yaw - last.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const k = 1 - Math.exp(-dt * 10);
      sway.x += (Math.max(-0.05, Math.min(0.05, dy * 0.5)) - sway.x) * k;
      sway.y += (Math.max(-0.05, Math.min(0.05, (view.pitch - last.pitch) * 0.5)) - sway.y) * k;
      last = { yaw: view.yaw, pitch: view.pitch };
      const go = Math.min(1, p.speed / 4) * (1 - 0.8 * p.ads) * (p.grounded ? 1 : 0.2);
      bob += (go - bob) * Math.min(1, dt * 8);
      const w = p.walk * 2.99;
      const a = p.ads;
      // Narrow screens see less to the side, so pull the weapon toward the middle.
      const narrow = Math.min(1, view.aspect / 1.1);
      const x = def.at[0] * (0.42 + 0.58 * narrow) * (1 - a) + def.ads[0] * a;
      const y = (def.at[1] - (1 - narrow) * 0.045) * (1 - a) + def.ads[1] * a;
      const z = (def.at[2] - (1 - narrow) * 0.08) * (1 - a) + def.ads[2] * a;
      gun.position.set(x + Math.sin(w * 0.5) * 0.011 * bob + sway.x * 0.5, y - Math.abs(Math.cos(w * 0.5)) * 0.012 * bob + sway.y * 0.35 - swapDown * 0.22 - landing * 0.04, z + shove * 0.055);
      gun.rotation.set(shove * 0.1 * (1 - 0.5 * a) - sway.y * 1.2 - swapDown * 0.8, sway.x * 1.6 + 0.03 * (1 - a), sway.x * 1.5 + Math.sin(w * 0.5) * 0.015 * bob);
      if (p.sprint) { gun.rotation.y += 0.55 * bob; gun.rotation.x -= 0.22 * bob; gun.position.y -= 0.03 * bob; }
      if (parts.mag) parts.mag.position.set(0, 0, 0);
      if (shown === 'magnum') {
        // Turns about its own axle, which is not the model's origin.
        turned += (turn - turned) * Math.min(1, dt * 18);
        parts.mag.rotation.z = turned;
        parts.mag.position.set(Math.sin(turned) * 0.044, 0.044 - Math.cos(turned) * 0.044, 0);
      }
      // Through the telescope the rifle itself would only be in the way.
      gun.visible = !(WEAPONS[shown].scope && a > 0.75);
      if (p.reload > 0) {
        const t = 1 - p.reload / WEAPONS[p.weapon].reload;
        const tilt = Math.sin(Math.min(1, t * 1.15) * Math.PI);
        gun.rotation.z -= tilt * 0.45;
        gun.rotation.x += tilt * 0.28;
        gun.position.y -= tilt * 0.04;
        if (parts.mag) parts.mag.position.y += t < 0.5 ? -Math.max(0, t - 0.12) * 1.1 : -Math.max(0, 0.78 - t) * 1.1;
        if (def.pump) parts.top.position.z = def.pump.back * 0.9 * Math.max(0, Math.sin(t * Math.PI * 6));
      } else if (def.pump) {
        pump = Math.min(1, pump + dt / 0.6);
        parts.top.position.z = pump < def.pump.wait ? 0 : def.pump.back * Math.sin(Math.min(1, (pump - def.pump.wait) / 0.6) * Math.PI);
      } else parts.top.position.z = recoil * def.slide;
    },
  };
}
