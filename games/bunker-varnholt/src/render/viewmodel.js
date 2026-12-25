// The weapon in the player's hands: three guns, gloved hands, recoil, sway,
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
  },
};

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
  return {
    group,
    shot(weapon) { recoil = 1; shove = weapon === 'shotgun' ? 1 : weapon === 'smg' ? 0.35 : 0.6; pump = weapon === 'shotgun' ? 0 : 1; },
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
      if (p.reload > 0) {
        const t = 1 - p.reload / WEAPONS[p.weapon].reload;
        const tilt = Math.sin(Math.min(1, t * 1.15) * Math.PI);
        gun.rotation.z -= tilt * 0.45;
        gun.rotation.x += tilt * 0.28;
        gun.position.y -= tilt * 0.04;
        if (parts.mag) parts.mag.position.y = t < 0.5 ? -Math.max(0, t - 0.12) * 1.1 : -Math.max(0, 0.78 - t) * 1.1;
        if (shown === 'shotgun') parts.top.position.z = 0.09 * Math.max(0, Math.sin(t * Math.PI * 6));
      } else if (shown === 'shotgun') {
        pump = Math.min(1, pump + dt / 0.6);
        parts.top.position.z = pump < 0.35 ? 0 : 0.1 * Math.sin(Math.min(1, (pump - 0.35) / 0.6) * Math.PI);
      } else parts.top.position.z = recoil * def.slide;
    },
  };
}
