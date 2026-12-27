// The bunker, authored once by hand. Everything here is plain data: the rules,
// the light baker and the renderer all read the same level.
//
// Distances are metres. x runs east and n runs north, along the way in. The rest
// of the game uses z = -n so that "forward" is the camera's default direction.

export const OX = -17;
export const ON = -2;
export const W = 60;
export const H = 170;

export const ROOMS = [
  'rock', 'tunnel', 'guard', 'landing', 'generator', 'stores', 'armoury',
  'quiet', 'lab', 'descent', 'core', 'service', 'lift',
];
export const R = Object.fromEntries(ROOMS.map((name, i) => [name, i]));

// Surface ids. The renderer draws one texture layer for each.
export const S = { concrete: 0, panel: 1, tile: 2, floor: 3, grate: 4, rock: 5, plank: 6, hazard: 7 };

const THEME = {
  tunnel: { wall: S.concrete, floor: S.floor, ceil: S.concrete },
  guard: { wall: S.concrete, floor: S.floor, ceil: S.concrete },
  landing: { wall: S.panel, floor: S.grate, ceil: S.concrete },
  generator: { wall: S.concrete, floor: S.floor, ceil: S.concrete },
  stores: { wall: S.concrete, floor: S.floor, ceil: S.concrete },
  armoury: { wall: S.panel, floor: S.grate, ceil: S.concrete },
  quiet: { wall: S.tile, floor: S.floor, ceil: S.concrete },
  lab: { wall: S.tile, floor: S.tile, ceil: S.concrete },
  descent: { wall: S.panel, floor: S.grate, ceil: S.concrete },
  core: { wall: S.panel, floor: S.grate, ceil: S.rock },
  service: { wall: S.rock, floor: S.floor, ceil: S.rock },
  lift: { wall: S.rock, floor: S.grate, ceil: S.rock },
};

export const cellIndex = (x, n) => (Math.floor(n) - ON) * W + (Math.floor(x) - OX);

// Size of each solid prop: half width, half depth, height. `hp` makes it breakable.
export const PROPS = {
  crate: { hw: 0.5, hd: 0.5, h: 1, hp: 45 },
  bigcrate: { hw: 0.7, hd: 0.7, h: 1.4, hp: 80 },
  barrel: { hw: 0.32, hd: 0.32, h: 1.05, hp: 18, blast: true },
  sandbags: { hw: 1.1, hd: 0.35, h: 0.95 },
  shelf: { hw: 2, hd: 0.45, h: 2.5 },
  locker: { hw: 0.9, hd: 0.3, h: 2 },
  desk: { hw: 0.8, hd: 0.4, h: 0.8 },
  bench: { hw: 1.2, hd: 0.45, h: 0.9 },
  console: { hw: 0.6, hd: 0.3, h: 1.15 },
  generator: { hw: 3.5, hd: 2.2, h: 3.4 },
  pod: { hw: 0.55, hd: 0.55, h: 2.5 },
  phone: { hw: 0.4, hd: 0.25, h: 1.3 },
  relay: { hw: 0.55, hd: 0.45, h: 2.6, hp: 150, relay: true },
  rail: { hw: 1, hd: 0.06, h: 1 },
  pillar: { hw: 0.5, hd: 0.5, h: 14 },
  barrier: { hw: 1.3, hd: 0.3, h: 1.05 },
  rubble: { hw: 1.2, hd: 0.8, h: 1.6 },
  slab: { hw: 1.3, hd: 0.7, h: 2.6 },
  cabinet: { hw: 0.5, hd: 0.35, h: 1.7 },
  column: { hw: 2.5, hd: 1.5, h: 14 },
};

function build() {
  const size = W * H;
  const solid = new Uint8Array(size).fill(1);
  const floor = new Float32Array(size);
  const ceil = new Float32Array(size);
  const room = new Uint8Array(size);
  const wallTex = new Uint8Array(size);
  const floorTex = new Uint8Array(size);
  const ceilTex = new Uint8Array(size);

  const carve = (name, x0, x1, n0, n1, f, c) => {
    const th = THEME[name];
    for (let n = n0; n < n1; n++) {
      for (let x = x0; x < x1; x++) {
        const i = cellIndex(x, n);
        solid[i] = 0;
        floor[i] = typeof f === 'function' ? f(x, n) : f;
        ceil[i] = typeof c === 'function' ? c(x, n) : c;
        room[i] = R[name];
        wallTex[i] = th.wall;
        floorTex[i] = th.floor;
        ceilTex[i] = th.ceil;
      }
    }
  };
  const paint = (arr, x0, x1, n0, n1, tex) => {
    for (let n = n0; n < n1; n++) for (let x = x0; x < x1; x++) arr[cellIndex(x, n)] = tex;
  };

  carve('tunnel', 0, 5, 0, 16, 0, 3.4);
  carve('guard', -5, 10, 17, 30, 0, 3.6);
  carve('landing', 0, 5, 31, 37, 0, 3.2);
  // Generator hall: a balcony at the entrance, stairs down both sides, a deep floor.
  carve('generator', -10, 15, 38, 63, -3, 5);
  carve('generator', -10, 15, 38, 42, 0, 5);
  const stairs = (x, n) => -0.3 * (n - 41);
  carve('generator', -10, -7, 42, 52, stairs, 5);
  carve('generator', 12, 15, 42, 52, stairs, 5);
  for (const n of [54, 57, 60]) {
    carve('generator', -11, -10, n, n + 1, -3, -0.7);
    carve('generator', 15, 16, n, n + 1, -3, -0.7);
  }
  carve('stores', -12, 17, 64, 87, -3, 1.2);
  carve('armoury', 18, 24, 68, 76, -3, 0.2);
  carve('quiet', 0, 5, 88, 100, -3, 0);
  carve('lab', -8, 13, 101, 120, -3, 0.4);
  carve('descent', 0, 5, 121, 131, (x, n) => -3 - 0.3 * (n - 120), (x, n) => 0.2 - 0.3 * (n - 120));
  carve('core', -14, 19, 132, 165, -6, 8);
  carve('core', -14, 19, 160, 165, (x, n) => -6 + 0.3 * Math.min(3, n - 159), 8);
  // Cut the corners so the hall reads as an octagon.
  for (let k = 0; k < 6; k++) {
    for (let j = 0; j < 6 - k; j++) {
      for (const [x, n] of [[-14 + j, 132 + k], [18 - j, 132 + k], [-14 + j, 164 - k], [18 - j, 164 - k]]) solid[cellIndex(x, n)] = 1;
    }
  }
  carve('core', -16, -14, 151, 154, -6, -2.4);
  carve('service', 20, 37, 146, 151, -6, -2.4);
  carve('service', 32, 37, 95, 146, (x, n) => (n > 138 ? -6 : n > 118 ? -6 + 0.3 * (139 - n) : 0), (x, n) => (n > 138 ? -2.4 : n > 118 ? -2.4 + 0.3 * (139 - n) : 3.6));
  carve('lift', 28, 41, 80, 94, 0, 9);

  // Lab partitions, left as solid cells inside the room.
  const wall = (x0, x1, n0, n1) => {
    for (let n = n0; n < n1; n++) for (let x = x0; x < x1; x++) solid[cellIndex(x, n)] = 1;
  };
  wall(-3, -2, 101, 108);
  wall(6, 7, 101, 106);
  wall(6, 7, 111, 120);
  wall(-3, -2, 113, 120);

  // Doorways: carve the wall cell, then hang a door in it.
  const doors = [];
  const doorway = (id, x0, x1, n0, n1, f, name, opts = {}) => {
    carve(name, x0, x1, n0, n1, f, f + 2.8);
    paint(floorTex, x0, x1, n0, n1, S.hazard);
    doors.push({ id, x0, x1, z0: -n1, z1: -n0, y0: f, y1: f + 2.8, room: R[name], ...opts });
  };
  doorway('arch', 1, 4, 16, 17, 0, 'tunnel', { kind: 'arch' });
  doorway('guard', 1, 4, 30, 31, 0, 'landing', { locked: true });
  doorway('hall', 1, 4, 37, 38, 0, 'landing', { auto: true });
  doorway('stores', 1, 4, 63, 64, -3, 'generator', { locked: true });
  doorway('armoury', 17, 18, 71, 73, -3, 'armoury', { kind: 'arch' });
  doorway('quiet', 1, 4, 87, 88, -3, 'quiet', { locked: true });
  doorway('lab', 1, 4, 100, 101, -3, 'quiet', { auto: true });
  doorway('descent', 1, 4, 120, 121, -3, 'descent', { locked: true });
  doorway('core', 1, 4, 131, 132, -6, 'descent', { auto: true });
  doorway('service', 19, 20, 147, 150, -6, 'service', { locked: true });
  doorway('lift', 33, 36, 94, 95, 0, 'service', { auto: true });

  // Solid props. `turn` swaps width and depth.
  const props = [];
  const floorAt = (x, n) => floor[cellIndex(x, n)];
  const put = (kind, x, n, opts = {}) => {
    const p = PROPS[kind];
    const hw = opts.turn ? p.hd : p.hw;
    const hd = opts.turn ? p.hw : p.hd;
    const y = (opts.y ?? floorAt(x, n)) + (opts.lift || 0);
    props.push({ kind, x, z: -n, y, x0: x - hw, x1: x + hw, z0: -n - hd, z1: -n + hd, y0: y, y1: y + (opts.h ?? p.h), hp: p.hp || 0, relay: !!p.relay, ...opts });
  };

  // 1. The Door
  put('crate', 0.65, 7);
  put('crate', 4.4, 11.6);
  put('locker', 4.65, 4, { turn: true });
  put('sandbags', -0.6, 23.4);
  put('sandbags', 5.8, 23.4);
  put('barrel', -3.9, 26.6);
  put('barrel', 8.8, 20.2);
  put('desk', 7.6, 26.6);
  put('locker', -4.65, 20.4, { turn: true });
  put('locker', -4.65, 22.4, { turn: true });
  put('crate', 8.9, 28.9);
  put('crate', 7.8, 29.3);
  put('cabinet', -2, 29.6);
  put('cabinet', -3.1, 29.6);

  // 2. The Dark
  for (let x = -6; x < 12; x += 2) put('rail', x, 41.9, { y: 0 });
  put('generator', 2.5, 55.2);
  put('console', 2.5, 51.4, { id: 'power' });
  for (const [x, n] of [[-4.5, 49.5], [9.5, 49.5], [-4.5, 59.5], [9.5, 59.5]]) put('pillar', x, n, { h: 8 });
  put('crate', -2.2, 46.3);
  put('crate', -1.1, 46.6);
  put('crate', -1.7, 46.4, { lift: 1 });
  put('bigcrate', 7.4, 46.4);
  put('bigcrate', -7.6, 57.6);
  put('crate', 12.4, 57.2);
  put('barrel', -8.9, 61.5);
  put('barrel', 13.8, 61.8);
  put('barrel', 10.8, 53.6);
  put('barrier', -2.4, 60.4);
  put('barrier', 7.2, 60.4);

  // 3. The Stores
  for (const n of [70, 76, 82]) {
    put('shelf', -8.5, n);
    put('shelf', -4.4, n);
    put('shelf', 8.6, n);
    put('shelf', 12.7, n);
  }
  put('bigcrate', 0.4, 72.6);
  put('crate', 4.6, 74.6);
  put('crate', 4.6, 74.6, { lift: 1 });
  put('bigcrate', 2.9, 79.4);
  put('crate', 0.4, 84.2);
  put('crate', 6.1, 67.4);
  put('crate', -1.2, 67);
  put('barrel', -10.9, 73.4);
  put('barrel', 5.9, 79.2);
  put('barrel', 5.2, 79.7);
  put('barrel', -1.5, 81.6);
  put('barrel', 15.9, 84.6);
  put('barrel', -6.4, 78.9);
  put('crate', -10.6, 84.8);
  put('crate', -9.5, 85.2);
  put('bench', 22.4, 72, { turn: true });
  put('locker', 20.6, 75.6);
  put('locker', 20.6, 68.4);

  // 4. The Quiet
  put('cabinet', 0.6, 93);
  put('pod', -7.2, 103.5);
  put('pod', -7.2, 105.5);
  put('pod', -7.2, 107.5);
  put('pod', 12.2, 103.5);
  put('pod', 12.2, 105.5);
  put('pod', 12.2, 107.5);
  put('bench', 1.2, 106.4);
  put('bench', 3.6, 111.8);
  put('bench', 9.4, 114.4, { turn: true });
  put('desk', -5, 111);
  put('cabinet', 12.4, 119.4);
  put('phone', -5.4, 119.4, { id: 'phone' });
  put('barrel', 11.9, 111.3);

  // 5. The Long Broadcast
  put('column', 2.5, 148.5);
  props.push({ kind: 'columnside', x: 2.5, z: -148.5, y: -6, x0: 1, x1: 4, z0: -151, z1: -146, y0: -6, y1: 8, hp: 0 });
  for (const [x, n] of [[-6, 139.5], [11, 139.5], [-6, 157], [11, 157], [-9.5, 148.5], [14.5, 145]]) put('pillar', x, n);
  put('barrier', -3, 143.6);
  put('barrier', 8, 143.6);
  put('barrier', -3, 154);
  put('barrier', 8, 154);
  put('barrier', -5.2, 149.4, { turn: true });
  put('barrier', 10.2, 149.4, { turn: true });
  put('barrel', -10.6, 142.2);
  put('barrel', 14.2, 153.6);
  put('barrel', -4.4, 158.8);
  put('crate', 6.4, 136.4);
  put('crate', -1.8, 136.2);
  put('relay', -13.4, 143, { id: 'relayW', turn: true });
  put('relay', 2.5, 164.4, { id: 'relayN' });
  put('relay', 18.4, 154, { id: 'relayE', turn: true });

  // Escape: a slalom through fallen rock.
  put('rubble', 25, 147);
  put('rubble', 29.6, 150);
  put('rubble', 33.4, 142.8);
  put('rubble', 35.7, 133);
  put('rubble', 33.3, 125);
  put('rubble', 35.8, 113);
  put('rubble', 33.2, 105.4);
  put('crate', 29.2, 92.8);
  put('crate', 39.6, 90.4);

  // Ceiling slabs that come down as the player gets close.
  const slabs = [
    { x: 23, n: 149.4, at: 21 }, { x: 35.7, n: 138.4, at: 0 }, { x: 33.3, n: 118, at: 0 }, { x: 35.7, n: 100.6, at: 0 },
  ].map((s) => ({ x: s.x, z: -s.n, y: floorAt(s.x, s.n), kind: 'slab', hw: 1.3, hd: 0.7, h: 2.6 }));

  // Steam jets that open and close.
  const steam = [
    { x: 34.5, n: 129.5 }, { x: 34.5, n: 109.4 },
  ].map((s) => ({ x: s.x, z: -s.n, y: floorAt(s.x, s.n), hw: 2.5, hd: 0.6 }));

  const pickups = [
    { kind: 'smg', x: 7.5, n: 26.4, lift: 0.85 },
    { kind: 'health', x: 9.2, n: 18.2 },
    { kind: 'grenades', x: 8.4, n: 26.8, lift: 0.85 },
    { kind: 'ammo', x: 1, n: 35.6 },
    { kind: 'ammo', x: -9, n: 53.6 },
    { kind: 'health', x: 13.6, n: 55.6 },
    { kind: 'health', x: -8.6, n: 40 },
    { kind: 'ammo', x: 0.8, n: 66 },
    { kind: 'health', x: -11, n: 66 },
    { kind: 'grenades', x: -11, n: 80 },
    { kind: 'shotgun', x: 22.4, n: 72, lift: 0.95 },
    { kind: 'ammo', x: 22.4, n: 70.8, lift: 0.9 },
    { kind: 'health', x: 22.4, n: 73.3, lift: 0.9 },
    { kind: 'health', x: 15.6, n: 79 },
    { kind: 'ammo', x: 4.4, n: 97.6 },
    { kind: 'health', x: 11.8, n: 117.6 },
    { kind: 'ammo', x: 3.6, n: 111.8, lift: 0.95 },
    { kind: 'grenades', x: 1.2, n: 106.4, lift: 0.95 },
    { kind: 'health', x: 4.4, n: 129.6 },
    { kind: 'ammo', x: 0.6, n: 129.6 },
    { kind: 'health', x: -12, n: 150 },
    { kind: 'ammo', x: 6.8, n: 163.4 },
    { kind: 'health', x: -1.8, n: 163.4 },
    { kind: 'ammo', x: 16.6, n: 147 },
    { kind: 'grenades', x: -11.4, n: 156 },
    { kind: 'tape', id: 0, x: -4.2, n: 28.6 },
    { kind: 'tape', id: 1, x: 14, n: 39.2 },
    { kind: 'tape', id: 2, x: 19, n: 69.2 },
    { kind: 'tape', id: 3, x: 9.6, n: 118.8 },
  ].map((p, i) => ({ ...p, i, z: -p.n, y: floorAt(p.x, p.n) + (p.lift || 0) + 0.35 }));

  // Lights. Group 0 is mains power, 1 is the emergency circuit, 2 the alarm beacons.
  const lamps = [];
  const mains = (x, n, power = 1, turn = false) => {
    const y = ceil[cellIndex(x, n)] - 0.12;
    lamps.push({ group: 0, x, z: -n, y, hw: turn ? 0.12 : 0.7, hd: turn ? 0.7 : 0.12, power, room: room[cellIndex(x, n)] });
  };
  // Wall lamps sit just off the wall and shine into the room.
  const bulb = (group, x, n, y, power = 1) => lamps.push({ group, x, z: -n, y, hw: 0.1, hd: 0.1, power, room: room[cellIndex(x, n)], wall: true });
  mains(2.5, 3); mains(2.5, 8); mains(2.5, 13);
  mains(-1.5, 20); mains(6.5, 20); mains(-1.5, 26.5); mains(6.5, 26.5);
  mains(2.5, 34);
  for (const x of [-6, 2.5, 11]) for (const n of [40.5, 48, 55.5, 61]) mains(x, n, 3.2);
  for (const x of [-8.5, 2.5, 13]) for (const n of [67, 73, 79, 85]) mains(x, n, 1.15);
  mains(21, 72, 1.1);
  mains(2.5, 91, 0.8); mains(2.5, 97, 0.8);
  mains(-5.5, 105, 1.1); mains(2, 105, 1.1); mains(9.8, 105, 1.1); mains(-5.5, 116, 1.1); mains(2, 115.5, 1.1); mains(9.8, 115.5, 1.1);
  mains(2.5, 124, 0.9); mains(2.5, 128.5, 0.9);
  for (const [x, n] of [[-7, 143], [12, 143], [-7, 154], [12, 154], [2.5, 137], [2.5, 160]]) mains(x, n, 5);
  mains(24, 148.5, 0.7); mains(34.5, 148, 0.7); mains(34.5, 134, 0.7, true); mains(34.5, 118, 0.7, true); mains(34.5, 102, 0.7, true);
  mains(34.5, 87, 6);

  bulb(1, 4.8, 2.2, 2.4, 0.8); bulb(1, 0.2, 14.4, 2.4, 0.8);
  bulb(1, -4.8, 25, 2.5, 0.9); bulb(1, 9.8, 22.5, 2.5, 0.9); bulb(1, 2.5, 29.8, 3.1, 0.7);
  bulb(1, 0.2, 33, 2.4, 0.6);
  bulb(1, 2.5, 38.2, 3.4, 1); bulb(1, -9.8, 47, 1.4, 1.1); bulb(1, 14.8, 47, 1.4, 1.1); bulb(1, 2.5, 62.8, 0.4, 1); bulb(1, 2.5, 52.7, -0.6, 0.7);
  bulb(1, -11.8, 68, -0.4, 0.9); bulb(1, 16.8, 78, -0.4, 0.9); bulb(1, 2.5, 86.8, 0.4, 0.9);
  bulb(1, 23.8, 74.6, -0.6, 0.7);
  bulb(1, 0.2, 90, -0.7, 0.55); bulb(1, 4.8, 98.6, -0.7, 0.55);
  bulb(1, -7.8, 109.4, -0.5, 0.8); bulb(1, 12.8, 109.4, -0.5, 0.8); bulb(1, 2.5, 101.2, 0.1, 0.6); bulb(1, -5.4, 119.8, -0.7, 0.8); bulb(1, 2.5, 119.8, 0.1, 0.7);
  bulb(1, 0.2, 124, -1.6, 0.6); bulb(1, 4.8, 129, -3.2, 0.6);
  // The transmitter column lights its own hall.
  for (const y of [-4, 0, 4]) for (const [x, n] of [[2.5, 145.6], [2.5, 151.4], [-0.4, 148.5], [5.4, 148.5]]) bulb(1, x, n, y, 1.6);
  bulb(1, 35.6, 80.4, 3, 1.2); bulb(1, 33.4, 80.4, 3, 1.2); bulb(1, 34.5, 93.4, 3.4, 1);
  bulb(1, 28, 146.3, -3.6, 0.7); bulb(1, 36.6, 144, -3.4, 0.7); bulb(1, 32.3, 121, 2.2, 0.7);

  bulb(2, 2.5, 131.2, -3.3, 0.8);
  bulb(2, -12.6, 138.4, 0, 2.6); bulb(2, 17.6, 138.4, 0, 2.6); bulb(2, -12.6, 158.6, 0, 2.6); bulb(2, 17.6, 158.6, 0, 2.6); bulb(2, 18.7, 151, -2.6, 1.2);
  bulb(2, 22, 150.7, -3, 1); bulb(2, 30, 146.3, -3, 1); bulb(2, 36.7, 148.5, -3, 1); bulb(2, 32.3, 140, -3, 1); bulb(2, 36.7, 130, 0, 1); bulb(2, 32.3, 116, 2.9, 1); bulb(2, 36.7, 106, 2.9, 1); bulb(2, 32.3, 97.5, 2.9, 1);
  bulb(2, 28.3, 87, 4.5, 2); bulb(2, 40.7, 87, 4.5, 2);
  bulb(2, -4.8, 18.4, 2.6, 0.8); bulb(2, 14.8, 53, 2, 1.6); bulb(2, -9.8, 53, 2, 1.6);

  return { solid, floor, ceil, room, wallTex, floorTex, ceilTex, doors, props, slabs, steam, pickups, lamps };
}

export const LEVEL = build();

export const START = { x: 2.5, z: -1.6, yaw: 0 };
export const POWER = { x: 2.5, z: -50.3 };
export const PHONE = { x: -5.4, z: -118.5 };
export const LIFT = { x: 34.5, z: -86.5 };
