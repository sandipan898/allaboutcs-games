// Things added to the bunker after its light was baked: people, supplies, guns
// and furniture. They are lit by the light probes, so they can move without a new
// bake. Walls, lamps and anything that should throw a baked shadow belong in level.js.
import { LEVEL, PROPS, cellIndex } from './level.js';

export const KINDS = {
  ...PROPS,
  bunk: { hw: 1, hd: 0.45, h: 1.9 },
  table: { hw: 0.9, hd: 0.5, h: 0.78 },
  cylinders: { hw: 0.5, hd: 0.25, h: 1.5 },
  spool: { hw: 0.5, hd: 0.5, h: 0.95, hp: 60 },
  trolley: { hw: 0.6, hd: 0.4, h: 0.95 },
  boiler: { hw: 0.65, hd: 0.65, h: 2.4 },
  rack: { hw: 0.55, hd: 0.35, h: 2 },
  medpoint: { hw: 0.42, hd: 0.16, h: 1.75 },
  ammopoint: { hw: 0.55, hd: 0.25, h: 1.45 },
};

const floorAt = (x, n) => LEVEL.floor[cellIndex(x, n)];
const props = [];
// `face` turns the front: 0 south, 1 east, 2 north, 3 west.
const put = (kind, x, n, face = 0) => {
  const p = KINDS[kind];
  const hw = face % 2 ? p.hd : p.hw;
  const hd = face % 2 ? p.hw : p.hd;
  const y = floorAt(x, n);
  props.push({ kind, x, z: -n, y, x0: x - hw, x1: x + hw, z0: -n - hd, z1: -n + hd, y0: y, y1: y + p.h, hp: p.hp || 0, relay: false, face });
};

put('bunk', -4.5, 24.5, 1);
put('table', 5.4, 18.1);
put('cylinders', -6.2, 42.4);
put('spool', 4.2, 44.4);
put('boiler', -6.6, 62.2);
put('trolley', 4.8, 48.2);
put('trolley', -4.6, 65.4);
put('spool', 10.4, 66.2);
put('cylinders', 16.7, 82, 3);
put('rack', 4.6, 90.2, 3);
put('trolley', -1.3, 111.8, 1);
put('rack', -7.6, 114.6, 1);
put('table', 0, 119.2);
put('rack', -13.5, 139.6, 1);
put('cylinders', 18.7, 141, 3);
put('spool', 39.8, 86.4);

put('medpoint', 4.82, 32.4, 3);
put('ammopoint', 23.7, 69.2, 3);
put('medpoint', 0.18, 96.6, 1);
put('ammopoint', 5.4, 119.7);
put('medpoint', -1.4, 132.2, 2);
put('ammopoint', 6.6, 132.3, 2);

export const ALL_PROPS = [...LEVEL.props, ...props];

const pickups = [
  { kind: 'magnum', x: 3.4, n: 36.2 },
  { kind: 'rifle', x: 13.6, n: 40.2 },
  { kind: 'lmg', x: -10.8, n: 70 },
  { kind: 'arc', x: -6.4, n: 118.4 },
  { kind: 'rifle', x: 0.8, n: 129.4 },
  { kind: 'health', x: -4.2, n: 18.2 },
  { kind: 'ammo', x: 11, n: 43.4 },
  { kind: 'health', x: -6, n: 54.4 },
  { kind: 'grenades', x: 11, n: 60.6 },
  { kind: 'ammo', x: 15.8, n: 76 },
  { kind: 'health', x: 0.6, n: 86 },
  { kind: 'ammo', x: -7, n: 101.8 },
  { kind: 'health', x: 4.6, n: 102 },
  { kind: 'grenades', x: 4.4, n: 124.4 },
  { kind: 'health', x: 15.8, n: 140 },
  { kind: 'ammo', x: -12.4, n: 146.6 },
  { kind: 'ammo', x: 15.6, n: 157 },
  { kind: 'health', x: 35.8, n: 111 },
];
export const ALL_PICKUPS = [
  ...LEVEL.pickups,
  ...pickups.map((p, k) => ({ ...p, i: LEVEL.pickups.length + k, z: -p.n, y: floorAt(p.x, p.n) + 0.35 })),
];

// The relief crew. `look` picks the clothes and `gift` what they hand over.
// They call out on sight, or from `voice` metres when they sit round a corner.
export const PEOPLE = [
  { id: 'ines', name: 'Ines', look: 'operator', x: 11, n: 45, yaw: 0.6, gift: 'ammo' },
  { id: 'tomas', name: 'Tomas', look: 'mechanic', x: 15.9, n: 65.3, yaw: 0.9, gift: 'grenades' },
  { id: 'anneli', name: 'Dr Brandt', look: 'doctor', x: -4.1, n: 102.4, yaw: -2.6, gift: 'health' },
  { id: 'piet', name: 'Piet', look: 'pilot', x: 8, n: 118.6, yaw: 3.3, voice: 12, gift: 'ammo' },
  { id: 'oda', name: 'Captain Oda', look: 'officer', x: -8.4, n: 134.4, yaw: -2.4, gift: 'health' },
].map((p) => ({ ...p, z: -p.n, y: floorAt(p.x, p.n) }));
