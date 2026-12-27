// The rules of the game: player, weapons, machines and the mission script.
// Fixed 60 Hz steps and no browser code, so Node can play the whole mission.
import { LEVEL, START, POWER, PHONE, LIFT } from './level.js';
import { KINDS, ALL_PROPS, ALL_PICKUPS, PEOPLE } from './extras.js';
import {
  createWorld, addObstacle, removeObstacle, openDoor as unlock, stepDoors, raycast, canSee, groundUnder, moveBody, flowField, flowDir, roomAt, cellAt,
} from './world.js';
import { LINES, OBJECTIVES, RESCUES } from './story.js';

export const STEP = 1 / 60;
export const EYE = 1.62;

export const DIFFICULTIES = {
  easy: { id: 'easy', name: 'Recruit', damage: 0.5, tokens: 1, regen: 100, boss: 950, count: 420, escape: 70, aimTime: 0.85, enemyHp: 0.8 },
  normal: { id: 'normal', name: 'Agent', damage: 0.75, tokens: 2, regen: 75, boss: 1400, count: 330, escape: 50, aimTime: 0.65, enemyHp: 1 },
  hard: { id: 'hard', name: 'Ghost', damage: 1.25, tokens: 3, regen: 50, boss: 1900, count: 270, escape: 38, aimTime: 0.5, enemyHp: 1.15 },
};

// `pack` is what one box of ammunition holds for that gun.
export const WEAPONS = {
  pistol: { name: 'Stoat 9', slot: 1, dmg: 26, rate: 0.2, mag: 12, reserve: Infinity, reload: 1.05, spread: 0.008, kick: 0.022, pellets: 1, zoom: 0.78 },
  smg: { name: 'Rasp', slot: 2, dmg: 15, rate: 0.085, mag: 32, reserve: 192, pack: 64, reload: 1.6, spread: 0.02, kick: 0.011, pellets: 1, zoom: 0.8 },
  shotgun: { name: 'Barker', slot: 3, dmg: 13, rate: 0.72, mag: 6, reserve: 36, pack: 8, reload: 1.9, spread: 0.062, kick: 0.07, pellets: 8, zoom: 0.86, falloff: 9, big: true },
  magnum: { name: 'Magpie', slot: 4, dmg: 72, rate: 0.42, mag: 6, reserve: 42, pack: 12, reload: 2, spread: 0.006, kick: 0.06, pellets: 1, zoom: 0.72, big: true },
  rifle: { name: 'Longbill', slot: 5, dmg: 135, rate: 1.05, mag: 5, reserve: 30, pack: 10, reload: 2.3, spread: 0.022, still: 0.94, kick: 0.085, pellets: 1, zoom: 0.32, pierce: 2, scope: true, big: true },
  lmg: { name: 'Drummer', slot: 6, dmg: 19, rate: 0.078, mag: 80, reserve: 240, pack: 70, reload: 3.2, spread: 0.03, kick: 0.012, pellets: 1, zoom: 0.84, heavy: 0.84 },
  arc: { name: 'Halo coil', slot: 7, dmg: 21, rate: 0.15, mag: 40, reserve: 160, pack: 50, reload: 1.8, spread: 0.008, kick: 0.006, pellets: 1, zoom: 0.84, chain: 2, reach: 24 },
};
export const isGun = (kind) => kind in WEAPONS;
// You carry two guns. The pistol is also the spare: it comes out when both run dry.
export const SLOTS = 2;
export const carries = (p, kind) => p.slots.includes(kind);

export const ENEMIES = {
  hushman: { hp: 78, speed: 2.3, r: 0.34, h: 1.85, head: 1.68, headR: 0.2, range: 22, near: 7.5 },
  tick: { hp: 28, speed: 5, r: 0.32, h: 0.75, head: 0.45, headR: 0.24, range: 1.9, near: 0 },
  // Walks behind a riot shield. Only open while it shoots, or from the side.
  bulwark: { hp: 120, speed: 1.6, r: 0.42, h: 1.9, head: 1.7, headR: 0.2, range: 15, near: 5.5, turn: 1.9, shield: 150, aim: 1.2, burst: 4, dmg: 7 },
  // Stands far off behind a red beam, then fires one hard shot.
  marksman: { hp: 60, speed: 2, r: 0.34, h: 1.95, head: 1.76, headR: 0.2, range: 44, near: 40 },
  // Comes close with a flame. The tank on its back goes up when hit.
  stoker: { hp: 125, speed: 2.35, r: 0.4, h: 1.9, head: 1.68, headR: 0.2, range: 5, near: 3.4 },
  // Flies over cover on two rotors.
  drone: { hp: 34, speed: 3.6, r: 0.3, h: 0.5, head: 0.25, headR: 0.3, range: 19, near: 8.5, fly: 2, aim: 0.8, burst: 2, dmg: 6 },
  warden: { hp: 1, speed: 1.5, r: 0.62, h: 2.9, head: 2.62, headR: 0.26, range: 26, near: 8 },
};

export const CHECKPOINTS = [
  { stage: 'enter', name: 'The Door', x: START.x, z: START.z, yaw: 0 },
  { stage: 'power', name: 'The Dark', x: 2.5, z: -32.2, yaw: 0 },
  { stage: 'stores', name: 'The Stores', x: 2.5, z: -61.6, yaw: 0 },
  { stage: 'quiet', name: 'The Quiet', x: 2.5, z: -86, yaw: 0 },
  { stage: 'relays', name: 'The Long Broadcast', x: 2.5, z: -122, yaw: 0 },
  { stage: 'warden', name: 'The Warden', x: 2.5, z: -138, yaw: 0 },
  { stage: 'escape', name: 'The Run', x: 16.4, z: -148.5, yaw: -Math.PI / 2 },
];

const NEAR = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;

function rng(state) {
  let t = (state.seed = (state.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const spread = (s) => (rng(s) + rng(s) - 1);

export function createMission({ difficulty = 'normal', checkpoint = 0, seed = 1, carry = null } = {}) {
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  const cp = CHECKPOINTS[checkpoint];
  const s = {
    diff,
    seed: seed * 7919 + checkpoint,
    t: 0,
    phase: 'play',
    stage: null,
    stageT: 0,
    checkpoint,
    world: createWorld(),
    player: {
      x: cp.x, y: 0, z: cp.z, vy: 0, r: 0.34, h: 1.75, yaw: cp.yaw, pitch: 0, hp: 100, grounded: true,
      ads: 0, weapon: 'pistol', slots: ['pistol'], mag: { pistol: 12 }, res: { pistol: Infinity },
      grenades: 1, cool: 0, reload: 0, kick: 0, sinceHurt: 99, walk: 0, speed: 0, swap: 0, throwCool: 0,
    },
    enemies: [],
    shots: [],
    nades: [],
    pending: [],
    pickups: ALL_PICKUPS.map((p) => ({ ...p, taken: false })),
    people: PEOPLE.filter((p) => !carry?.freed?.includes(p.id)).map((p) => ({ ...p, state: 'bound', t: 0, held: 0, r: 0.3, h: 1.7, vy: 0, walk: 0, speed: 0, scared: 0 })),
    freed: carry?.freed?.slice() || [],
    points: ALL_PROPS.filter((p) => p.kind === 'medpoint' || p.kind === 'ammopoint').map((p) => {
      const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][p.face];
      const med = p.kind === 'medpoint';
      return { kind: med ? 'med' : 'ammo', x: p.x + fx * 0.65, y: p.y, z: p.z + fz * 0.65, lx: p.x + fx * 0.28, lz: p.z + fz * 0.28, left: med ? 120 : 3, full: med ? 120 : 3, held: 0, hum: 0 };
    }),
    offer: null, // a gun on the floor that would replace the one in hand
    act: null, // what standing here is doing, for the display
    slabs: LEVEL.slabs.map((p) => ({ ...p, state: 'up', t: 0, ob: null })),
    steam: LEVEL.steam.map((p, i) => ({ ...p, on: false, t: i * 1.3 })),
    power: 0,
    alarm: 0,
    jam: false,
    use: null,
    useT: 0,
    waves: [],
    relays: 0,
    count: diff.count,
    timer: 0,
    events: [],
    objective: null,
    marker: null,
    stats: { time: 0, shots: 0, hits: 0, kills: 0, heads: 0, deaths: 0, damage: 0, freed: 0, harmed: 0 },
    tapes: [],
    flags: {},
    nextId: 1,
    flow: null,
    flowT: 0,
    flowCell: -1,
    flowVersion: -1,
  };
  if (carry) {
    Object.assign(s.stats, carry.stats);
    s.tapes = carry.tapes.slice();
    const p = s.player;
    // Saves from before the two-gun rule list everything you had picked up.
    p.slots = (carry.slots || Object.keys(carry.owned)).filter(isGun).slice(-SLOTS);
    p.mag = { ...carry.mag };
    p.res = { ...carry.res, pistol: Infinity };
    p.grenades = carry.grenades;
    p.weapon = carries(p, carry.weapon) ? carry.weapon : p.slots.at(-1);
  } else if (checkpoint > 0) {
    // Continued from an older save: hand out what the mission would have by now.
    const p = s.player;
    p.slots.push('smg'); p.mag.smg = 32; p.res.smg = 128; p.weapon = 'smg'; p.grenades = 2;
    if (checkpoint > 2) { p.slots = ['smg', 'shotgun']; p.mag.shotgun = 6; p.res.shotgun = 18; }
  }
  for (const p of s.pickups) if (p.kind === 'tape' && s.tapes.includes(p.id)) p.taken = true;
  // Never restart a fight empty-handed.
  for (const k of s.player.slots) if (k !== 'pistol') s.player.res[k] = Math.max(s.player.res[k] || 0, Math.round(WEAPONS[k].reserve * 0.5));
  if (checkpoint > 0) s.player.grenades = Math.max(1, s.player.grenades);

  const door = (id) => { const o = s.world.obs.find((q) => q.kind === 'door' && q.id === id); unlock(s.world, o); };
  if (checkpoint >= 1) door('guard');
  if (checkpoint >= 2) { door('hall'); door('stores'); s.power = 1; }
  if (checkpoint >= 3) { door('quiet'); s.jam = true; }
  if (checkpoint >= 4) { door('descent'); s.jam = false; }
  if (checkpoint >= 6) { door('service'); s.power = 0; s.alarm = 1; }
  if (checkpoint >= 5) {
    door('core');
    s.relays = 3;
    for (const o of s.world.obs) if (o.relay) removeObstacle(s.world, o);
  }
  s.player.y = groundUnder(s.world, s.player.x, s.player.z, 1, 0.3);
  setStage(s, cp.stage);
  return s;
}

export function carryFrom(s) {
  const p = s.player;
  return {
    stats: { ...s.stats }, tapes: s.tapes.slice(), freed: s.freed.slice(), slots: p.slots.slice(), mag: { ...p.mag },
    res: { ...p.res, pistol: 0 }, grenades: p.grenades, weapon: p.weapon,
  };
}

const emit = (s, type, data) => s.events.push({ type, ...data });
const say = (s, key) => {
  if (s.flags['said_' + key]) return;
  s.flags['said_' + key] = true;
  emit(s, 'radio', { key, lines: LINES[key] });
};
const openDoor = (s, id) => {
  const o = s.world.obs.find((q) => q.kind === 'door' && q.id === id);
  unlock(s.world, o);
  emit(s, 'door', { x: (o.x0 + o.x1) / 2, y: o.base, z: (o.z0 + o.z1) / 2 });
};

// ---------------------------------------------------------------- enemies

export function spawn(s, type, x, n, mode = 'drop') {
  const def = ENEMIES[type];
  const z = -n;
  const e = {
    id: s.nextId++, type, x, z, y: 0, vy: 0, r: def.r, h: def.h, yaw: 0, state: mode === 'drop' ? 'drop' : mode, t: 0,
    hp: type === 'warden' ? s.diff.boss : def.hp * s.diff.enemyHp, max: 1, cool: 0.6 + rng(s) * 1.2, los: false, losT: rng(s) * 0.15,
    burst: 0, strafe: 0, strafeT: 0, walk: rng(s) * 6, speed: 0, first: true, shield: def.shield || 0, glow: 0, stagger: 0, slow: 0, open: 0, attacks: 0, lastHit: -9,
  };
  e.max = e.hp;
  e.y = groundUnder(s.world, x, z, 20, 0.2);
  if (!Number.isFinite(e.y)) throw new Error(`enemy spawned inside a wall at ${x},${n}`);
  e.yaw = Math.atan2(-(s.player.x - x), -(s.player.z - z));
  if (def.fly) { e.y += def.fly; e.state = 'move'; mode = 'move'; }
  if (mode === 'drop') {
    e.floor = e.y;
    e.y = Math.max(e.y + 2.4, LEVEL.ceil[cellAt(x, z)] - 0.3);
    emit(s, 'hatch', { x, y: e.y, z });
  }
  s.enemies.push(e);
  return e;
}

export const living = (s) => s.enemies.filter((e) => e.hp > 0 && e.state !== 'dormant');

function wake(s, e) {
  if (e?.state !== 'dormant') return;
  e.state = 'wake';
  e.t = 0;
  emit(s, 'wake', { id: e.id, x: e.x, y: e.y, z: e.z, kind: e.type });
}

function faceTo(e, x, z, rate, dt) {
  const want = Math.atan2(-(x - e.x), -(z - e.z));
  let d = want - e.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  e.yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
  return Math.abs(d);
}

function walk(s, e, dirX, dirZ, speed, dt) {
  const k = e.slow > 0 ? 0.45 : 1;
  const ox = e.x;
  const oz = e.z;
  e.self = null;
  moveBody(s.world, e, dirX * speed * k * dt, dirZ * speed * k * dt);
  // Keep machines out of each other and off the player.
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0 || o.state === 'dormant') continue;
    const dx = e.x - o.x;
    const dz = e.z - o.z;
    const d = Math.hypot(dx, dz);
    const min = e.r + o.r + 0.12;
    if (d < min && d > 1e-4) moveBody(s.world, e, (dx / d) * (min - d) * 0.4, (dz / d) * (min - d) * 0.4);
  }
  e.speed = Math.hypot(e.x - ox, e.z - oz) / dt;
  const stride = e.type === 'warden' ? 1.5 : e.type === 'tick' ? 0.7 : 0.92;
  const before = Math.floor(e.walk / stride);
  e.walk += e.speed * dt;
  if (Math.floor(e.walk / stride) !== before && !ENEMIES[e.type].fly && NEAR(e, s.player, 16)) emit(s, 'enemyStep', { x: e.x, y: e.y, z: e.z, kind: e.type });
}

// Flying machines hold their height above whatever floor is below, under the ceiling.
function hover(s, e, dt) {
  const i = cellAt(e.x, e.z);
  const want = Math.min(LEVEL.floor[i] + ENEMIES[e.type].fly + Math.sin(s.t * 1.9 + e.id) * 0.12, LEVEL.ceil[i] - 0.75);
  e.y += (want - e.y) * Math.min(1, dt * 5);
}

function fall(s, e, dt) {
  const g = groundUnder(s.world, e.x, e.z, e.y + 0.05, e.r);
  if (e.y > g + 0.02) {
    e.vy -= 18 * dt;
    e.y = Math.max(g, e.y + e.vy * dt);
    if (e.y === g) e.vy = 0;
  } else {
    e.y += (g - e.y) * Math.min(1, dt * 14);
    e.vy = 0;
  }
}

function chase(s, e, speed, dt) {
  const dir = flowDir(s.flow, s.world, e.x, e.z);
  if (!dir) return false;
  // A shield is no use pointed down the corridor: keep it toward the player.
  if (e.shield > 0 && e.los) faceTo(e, s.player.x, s.player.z, ENEMIES[e.type].turn, dt);
  else faceTo(e, e.x + dir.x, e.z + dir.z, ENEMIES[e.type].turn || 7, dt);
  walk(s, e, dir.x, dir.z, speed, dt);
  return true;
}

const muzzleOf = (e) => {
  if (e.type === 'drone') return { x: e.x - Math.sin(e.yaw) * 0.35, y: e.y + 0.08, z: e.z - Math.cos(e.yaw) * 0.35 };
  const fx = -Math.sin(e.yaw);
  const fz = -Math.cos(e.yaw);
  const k = e.type === 'warden' ? 1.15 : e.type === 'marksman' ? 1.1 : 0.75;
  const side = e.type === 'warden' ? 0.55 : 0.18;
  return { x: e.x + fx * k - fz * side, y: e.y + (e.type === 'warden' ? 1.7 : 1.38), z: e.z + fz * k + fx * side };
};

function shootAt(s, e, error, dmg, speed) {
  const p = s.player;
  const m = muzzleOf(e);
  // The muzzle can poke through cover; never fire from inside something.
  if (!canSee(s.world, e.x, m.y, e.z, m.x, m.y, m.z)) { m.x = e.x; m.z = e.z; }
  let tx = p.x - m.x;
  let ty = p.y + 1.25 - m.y;
  let tz = p.z - m.z;
  const d = Math.hypot(tx, ty, tz) || 1;
  if (e.first) { error += 0.6 / d + 0.03; e.first = false; }
  tx = tx / d + spread(s) * error;
  ty = ty / d + spread(s) * error * 0.6;
  tz = tz / d + spread(s) * error;
  const l = Math.hypot(tx, ty, tz);
  s.shots.push({ id: s.nextId++, x: m.x, y: m.y, z: m.z, vx: (tx / l) * speed, vy: (ty / l) * speed, vz: (tz / l) * speed, dmg, life: 2.2, heavy: e.type === 'warden' || e.type === 'marksman' });
  emit(s, 'enemyShot', { x: m.x, y: m.y, z: m.z, heavy: e.type === 'warden', kind: e.type, id: e.id });
}

function stepEnemy(s, e, dt) {
  const p = s.player;
  const def = ENEMIES[e.type];
  e.t += dt;
  if (e.state === 'dormant') return;
  e.cool -= dt;
  e.slow = Math.max(0, e.slow - dt);
  e.stagger = Math.max(0, e.stagger - dt * 30);
  if (e.state === 'drop') {
    e.vy -= 18 * dt;
    e.y += e.vy * dt;
    if (e.y <= e.floor) {
      e.y = e.floor; e.vy = 0; e.state = 'wake'; e.t = 0.45;
      emit(s, 'land', { x: e.x, y: e.y, z: e.z });
    }
    return;
  }
  if (def.fly) hover(s, e, dt); else fall(s, e, dt);
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  const dist = Math.hypot(dx, dz);
  e.losT -= dt;
  if (e.losT <= 0) {
    e.losT = 0.14;
    e.los = dist < 45 && canSee(s.world, e.x, e.y + def.head * 0.92, e.z, p.x, p.y + 1.3, p.z);
  }
  e.speed = 0;
  if (e.state === 'wake') {
    faceTo(e, p.x, p.z, 4, dt);
    if (e.t > 1) { e.state = 'move'; e.t = 0; }
    return;
  }
  if (e.state === 'flinch') {
    e.glow = 0;
    if (e.t > 0.42) { e.state = 'move'; e.t = 0; }
    return;
  }
  if (e.type === 'tick') stepTick(s, e, def, dist, dx, dz, dt);
  else if (e.type === 'warden') stepWarden(s, e, def, dist, dt);
  else if (e.type === 'marksman') stepMarksman(s, e, def, dist, dx, dz, dt);
  else if (e.type === 'stoker') stepStoker(s, e, def, dist, dt);
  else stepHushman(s, e, def, dist, dx, dz, dt);
}

// The sentries, and the machines that fight like them: bulwarks and drones.
function stepHushman(s, e, def, dist, dx, dz, dt) {
  const p = s.player;
  const aimTime = s.diff.aimTime * (def.aim || 1);
  const burst = def.burst || 3;
  const turn = def.turn || 6;
  if (e.state === 'move') {
    // Marksmen and stokers keep their own time, so they never hold up the rest.
    const aiming = s.enemies.reduce((n, o) => n + (o.hp > 0 && o.type !== 'marksman' && o.type !== 'stoker' && (o.state === 'aim' || o.state === 'fire') ? 1 : 0), 0);
    if (e.los && dist < def.range && e.cool <= 0 && aiming < s.diff.tokens) {
      e.state = 'aim'; e.t = 0;
      emit(s, 'aim', { id: e.id, x: e.x, y: e.y + 1.5, z: e.z });
      return;
    }
    if (e.los && dist < def.near) {
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.strafeT = 0.7 + rng(s) * 1.1; e.strafe = rng(s) < 0.2 ? 0 : rng(s) < 0.5 ? -1 : 1; }
      faceTo(e, p.x, p.z, turn, dt);
      const back = dist < 3.2 ? -0.8 : 0;
      walk(s, e, (-dz / dist) * e.strafe + (dx / dist) * back, (dx / dist) * e.strafe + (dz / dist) * back, def.speed * 0.6, dt);
    } else if (!chase(s, e, def.speed, dt)) {
      faceTo(e, p.x, p.z, turn, dt);
    }
    e.glow = Math.max(0, e.glow - dt * 4);
  } else if (e.state === 'aim') {
    faceTo(e, p.x, p.z, Math.min(5, turn), dt);
    e.glow = Math.min(1, e.t / aimTime);
    if (e.t >= aimTime) { e.state = 'fire'; e.t = 0; e.burst = burst; }
  } else if (e.state === 'fire') {
    faceTo(e, p.x, p.z, 2.2, dt);
    if (e.burst > 0 && e.t > (burst - e.burst) * 0.14) {
      e.burst--;
      shootAt(s, e, 0.05 + p.speed * 0.008, (def.dmg || 9) * s.diff.damage, 25);
    }
    if (e.t > 0.6) { e.state = 'move'; e.t = 0; e.glow = 0; e.cool = 1 + rng(s) * 1.4; }
  }
}

function stepMarksman(s, e, def, dist, dx, dz, dt) {
  const p = s.player;
  const aimTime = 1.1 + s.diff.aimTime;
  if (e.state === 'move') {
    e.glow = Math.max(0, e.glow - dt * 3);
    if (e.los && e.cool <= 0 && dist < def.range) {
      e.state = 'aim'; e.t = 0;
      emit(s, 'aim', { id: e.id, x: e.x, y: e.y + 1.6, z: e.z, kind: e.type });
      return;
    }
    if (!e.los) { chase(s, e, def.speed, dt); return; }
    faceTo(e, p.x, p.z, 5, dt);
    // Backs away from anyone who gets close, and otherwise holds its ground.
    if (dist < 8) walk(s, e, -dx / dist, -dz / dist, def.speed * 0.8, dt);
  } else if (e.state === 'aim') {
    // The beam stops following just before the shot: that is the moment to move.
    if (e.t < aimTime - 0.32) {
      faceTo(e, p.x, p.z, 4, dt);
      e.lock = { x: p.x, y: p.y + 1.2, z: p.z };
      if (!e.los && e.t > 0.5) { e.state = 'move'; e.t = 0; e.cool = 0.6; return; }
    } else if (!e.locked) { e.locked = true; emit(s, 'lock', { x: e.x, y: e.y + 1.6, z: e.z }); }
    e.glow = Math.min(1, e.t / aimTime);
    if (e.t >= aimTime) {
      const m = muzzleOf(e);
      const l = Math.hypot(e.lock.x - m.x, e.lock.y - m.y, e.lock.z - m.z) || 1;
      const v = 62;
      s.shots.push({ id: s.nextId++, x: m.x, y: m.y, z: m.z, vx: ((e.lock.x - m.x) / l) * v, vy: ((e.lock.y - m.y) / l) * v, vz: ((e.lock.z - m.z) / l) * v, dmg: 30 * s.diff.damage, life: 1.6, heavy: true });
      emit(s, 'enemyShot', { x: m.x, y: m.y, z: m.z, kind: e.type, id: e.id });
      e.state = 'fire'; e.t = 0; e.locked = false;
    }
  } else if (e.state === 'fire') {
    if (e.t > 0.5) { e.state = 'move'; e.t = 0; e.glow = 0; e.lock = null; e.cool = 1.6 + rng(s) * 1.4; }
  }
}

function stepStoker(s, e, def, dist, dt) {
  const p = s.player;
  if (e.state === 'move') {
    e.glow = Math.max(0, e.glow - dt * 3);
    if (e.los && e.cool <= 0 && dist < def.range) { e.state = 'aim'; e.t = 0; emit(s, 'aim', { id: e.id, x: e.x, y: e.y + 1.4, z: e.z, kind: e.type }); return; }
    if (!(e.los && dist < def.near) && chase(s, e, def.speed, dt)) return;
    faceTo(e, p.x, p.z, 4, dt);
  } else if (e.state === 'aim') {
    faceTo(e, p.x, p.z, 3, dt);
    e.glow = Math.min(1, e.t / 0.6);
    if (e.t > 0.6) { e.state = 'fire'; e.t = 0; e.burn = 0; emit(s, 'flame', { id: e.id, x: e.x, y: e.y + 1.2, z: e.z }); }
  } else if (e.state === 'fire') {
    // Slow to turn while it burns, so stepping round it works.
    faceTo(e, p.x, p.z, 1.3, dt);
    walk(s, e, -Math.sin(e.yaw), -Math.cos(e.yaw), 0.9, dt);
    e.burn -= dt;
    if (e.burn <= 0) {
      e.burn = 0.2;
      const off = Math.atan2(-(p.x - e.x), -(p.z - e.z)) - e.yaw;
      if (dist < 6.2 && e.los && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.36 && Math.abs(p.y - e.y) < 1.6) hurtPlayer(s, 6 * s.diff.damage, e.x, e.z);
    }
    if (e.t > 1.5) { e.state = 'move'; e.t = 0; e.cool = 1.5 + rng(s); }
  }
}

function stepTick(s, e, def, dist, dx, dz, dt) {
  const p = s.player;
  if (e.state === 'move') {
    if (dist < def.range && e.los && Math.abs(p.y - e.y) < 1.4) {
      e.state = 'aim'; e.t = 0;
      emit(s, 'tickWindup', { x: e.x, y: e.y, z: e.z });
      return;
    }
    const wobble = Math.sin(s.t * 5 + e.id * 2.1) * (dist > 3 ? 0.5 : 0.1);
    if (e.los && dist < 9 && Math.abs(p.y - e.y) < 0.5 && dist > 0.1) {
      const ux = dx / dist;
      const uz = dz / dist;
      faceTo(e, p.x, p.z, 9, dt);
      const bx = e.x;
      const bz = e.z;
      walk(s, e, ux - uz * wobble, uz + ux * wobble, def.speed, dt);
      if (Math.hypot(e.x - bx, e.z - bz) < def.speed * dt * 0.3) chase(s, e, def.speed, dt);
    } else chase(s, e, def.speed, dt);
  } else if (e.state === 'aim') {
    faceTo(e, p.x, p.z, 10, dt);
    e.glow = Math.min(1, e.t / 0.32);
    if (e.t > 0.32) { e.state = 'lunge'; e.t = 0; e.hitDone = false; }
  } else if (e.state === 'lunge') {
    walk(s, e, -Math.sin(e.yaw), -Math.cos(e.yaw), 7.5, dt);
    if (!e.hitDone && dist < 1.05 && Math.abs(p.y - e.y) < 1.3) {
      e.hitDone = true;
      hurtPlayer(s, 13 * s.diff.damage, e.x, e.z);
    }
    if (e.t > 0.26) { e.state = 'recover'; e.t = 0; e.glow = 0; }
  } else if (e.state === 'recover') {
    if (e.t > 0.7) { e.state = 'move'; e.t = 0; }
  }
}

function stepWarden(s, e, def, dist, dt) {
  const p = s.player;
  const angry = e.hp < e.max * 0.5;
  // It walks straight through light cover.
  for (const o of s.world.obs) {
    if (o.alive && (o.kind === 'barrier' || o.kind === 'crate') && e.x + 0.9 > o.x0 && e.x - 0.9 < o.x1 && e.z + 0.9 > o.z0 && e.z - 0.9 < o.z1) breakProp(s, o, e.x, e.z);
  }
  const wantOpen = e.state === 'aim' || e.state === 'fire' || e.state === 'vent' ? 1 : 0;
  e.open += (wantOpen - e.open) * Math.min(1, dt * 6);
  if (e.state === 'move') {
    e.glow = Math.max(0, e.glow - dt * 2);
    if (e.cool <= 0 && e.los && dist < 4.2) { e.state = 'slam'; e.t = 0; emit(s, 'slamWindup', { x: e.x, y: e.y, z: e.z }); return; }
    if (e.cool <= 0 && e.los && dist < def.range) { e.state = 'aim'; e.t = 0; emit(s, 'aim', { id: e.id, x: e.x, y: e.y + 1.8, z: e.z, heavy: true }); return; }
    if (!(e.los && dist < def.near)) chase(s, e, def.speed * (angry ? 1.35 : 1), dt);
    else faceTo(e, p.x, p.z, 2.5, dt);
  } else if (e.state === 'aim') {
    faceTo(e, p.x, p.z, 2.6, dt);
    e.glow = Math.min(1, e.t / 0.9);
    if (e.t > (angry ? 0.75 : 1)) { e.state = 'fire'; e.t = 0; e.burst = angry ? 18 : 13; e.nextShot = 0; }
  } else if (e.state === 'fire') {
    faceTo(e, p.x, p.z, angry ? 1.5 : 1.15, dt);
    if (e.burst > 0 && e.t > e.nextShot) {
      e.nextShot = e.t + 0.13;
      e.burst--;
      const fx = -Math.sin(e.yaw);
      const fz = -Math.cos(e.yaw);
      const m = muzzleOf(e);
      const slope = (p.y + 1.1 - m.y) / Math.max(2, dist);
      const a = spread(s) * 0.07;
      const v = 21;
      s.shots.push({ id: s.nextId++, x: m.x, y: m.y, z: m.z, vx: (fx + fz * a) * v, vy: (slope + spread(s) * 0.03) * v, vz: (fz - fx * a) * v, dmg: 8 * s.diff.damage, life: 2.4, heavy: true });
      emit(s, 'enemyShot', { x: m.x, y: m.y, z: m.z, heavy: true, id: e.id });
    }
    if (e.burst <= 0 && e.t > e.nextShot + 0.2) { e.state = 'vent'; e.t = 0; emit(s, 'vent', { id: e.id, x: e.x, y: e.y + 1.8, z: e.z }); }
  } else if (e.state === 'vent') {
    if (e.t > (angry ? 1.5 : 2)) { e.state = 'move'; e.t = 0; e.cool = angry ? 0.7 : 1.2; }
  } else if (e.state === 'slam') {
    faceTo(e, p.x, p.z, 2, dt);
    if (e.t > 0.75 && !e.slammed) {
      e.slammed = true;
      emit(s, 'slam', { x: e.x, y: e.y, z: e.z });
      if (dist < 5 && p.grounded) hurtPlayer(s, 26 * s.diff.damage, e.x, e.z);
    }
    if (e.t > 1.5) { e.state = 'move'; e.t = 0; e.slammed = false; e.cool = 0.9; }
  }
}

function hurtEnemy(s, e, dmg, info) {
  if (e.hp <= 0) return;
  if (e.state === 'dormant') {
    if (e.type === 'warden') { emit(s, 'armour', info); return; }
    wake(s, e);
  }
  let part = info.part;
  if (part === 'shield') {
    e.shield -= dmg;
    emit(s, 'armour', { ...info, shield: true });
    if (e.shield <= 0) {
      e.state = 'flinch'; e.t = 0; e.flinchPart = 'body'; e.stagger = 0; e.cool = Math.max(e.cool, 0.9);
      emit(s, 'shieldBreak', { id: e.id, x: e.x, y: e.y + 1, z: e.z, dx: info.dx, dz: info.dz });
    }
    return;
  }
  if (part === 'blast' && e.shield > 0) e.shield = 0.001;
  if (part === 'tank') dmg *= 3;
  if (e.type === 'warden') {
    if (part === 'core') dmg *= 1.6;
    else if (part === 'blast') dmg *= 0.9;
    else dmg *= 0.14;
  } else if (part === 'head') dmg *= 2.4;
  else if (part === 'leg') { dmg *= 0.75; e.slow = 1.6; }
  e.hp -= dmg;
  e.lastHit = s.t;
  const armour = e.type === 'warden' && part !== 'core' && part !== 'blast';
  const crit = part === 'head' || part === 'core' || part === 'tank';
  const killed = e.hp <= 0;
  emit(s, 'hit', { ...info, id: e.id, dmg, crit: crit && !armour, killed, armour, kind: e.type });
  if (killed) {
    e.hp = 0;
    e.state = 'dead';
    e.t = 0;
    s.stats.kills++;
    if (part === 'head') s.stats.heads++;
    emit(s, 'kill', { id: e.id, kind: e.type, x: e.x, y: e.y, z: e.z, yaw: e.yaw, part, dx: info.dx, dy: info.dy, dz: info.dz, force: info.force || 1, hy: info.y - e.y });
    if (e.type === 'stoker') s.pending.push({ at: s.t + 0.22, boom: { x: e.x, y: e.y + 0.9, z: e.z } });
    drop(s, e);
    return;
  }
  if (e.type === 'warden') {
    if (e.hp < e.max * 0.5 && !s.flags.half) {
      s.flags.half = true;
      say(s, 'wardenHalf');
      for (const [x, n] of [[-8, 145], [13, 151], [2.5, 140]]) spawn(s, 'tick', x, n);
    }
    return;
  }
  e.stagger += dmg;
  if (e.type === 'tick' || e.type === 'drone' || part === 'head' || part === 'blast' || e.stagger > 24) {
    if (e.state !== 'drop' && e.state !== 'wake') { e.state = 'flinch'; e.t = 0; e.flinchPart = part; e.stagger = 0; e.cool = Math.max(e.cool, 0.5); }
  }
}

function drop(s, e) {
  if (e.type === 'warden') return;
  const p = s.player;
  const guns = p.slots.filter((k) => k !== 'pistol');
  const low = guns.length && guns.every((k) => p.res[k] < WEAPONS[k].reserve * 0.3);
  let kind = null;
  const roll = rng(s);
  if (p.hp < 45 && roll < 0.4) kind = 'health';
  else if (guns.length && (low ? roll < 0.7 : roll < 0.28)) kind = 'ammo';
  else if (roll > 0.93) kind = 'grenades';
  if (kind) s.pickups.push({ kind, x: e.x, z: e.z, y: groundUnder(s.world, e.x, e.z, e.y + 0.1, 0.1) + 0.35, i: s.pickups.length, taken: false, dropped: true });
}

function hurtPlayer(s, dmg, x, z) {
  const p = s.player;
  if (s.phase !== 'play' || s.god) return;
  p.hp -= dmg;
  p.sinceHurt = 0;
  s.stats.damage += dmg;
  emit(s, 'hurt', { dmg, x, z, hp: p.hp });
  if (p.hp <= 0) die(s, 'shot');
}

function die(s, cause) {
  s.player.hp = Math.max(0, s.player.hp);
  s.phase = 'dead';
  s.cause = cause;
  s.stats.deaths++;
  emit(s, 'dead', { cause });
}

// ---------------------------------------------------------------- damage to things

function breakProp(s, o, x, z) {
  if (!o.alive) return;
  removeObstacle(s.world, o);
  emit(s, 'break', { kind: o.kind, index: o.index, x: o.x, y: (o.y0 + o.y1) / 2, z: o.z, fx: x, fz: z });
  // Whatever was stacked on top comes down too.
  for (const q of s.world.obs) if (q.alive && q.y0 > o.y0 + 0.1 && Math.abs(q.y0 - o.y1) < 0.1 && Math.abs(q.x - o.x) < 0.5 && Math.abs(q.z - o.z) < 0.5) breakProp(s, q, x, z);
}

function hurtProp(s, o, dmg, x, z) {
  if (!o.hp || !o.alive) return;
  if (o.relay && s.stage !== 'relays') return;
  o.dmg = (o.dmg || 0) + dmg;
  if (o.dmg < o.hp) { if (o.relay) emit(s, 'relayHit', { index: o.index, left: 1 - o.dmg / o.hp }); return; }
  if (KINDS[o.kind]?.blast) {
    if (!o.lit) { o.lit = true; s.pending.push({ at: s.t + 0.12 + rng(s) * 0.1, o }); }
    return;
  }
  breakProp(s, o, x, z);
  if (o.relay) {
    s.relays++;
    emit(s, 'relay', { n: s.relays, x: o.x, y: o.y0 + 1.4, z: o.z });
  }
}

function explode(s, x, y, z, radius, power, own) {
  emit(s, 'explosion', { x, y, z, radius });
  for (const e of s.enemies) {
    if (e.hp <= 0 || (e.state === 'dormant' && e.type === 'warden')) continue;
    const dx = e.x - x;
    const dy = e.y + e.h * 0.5 - y;
    const dz = e.z - z;
    const d = Math.max(0, Math.hypot(dx, dy, dz) - e.r);
    if (d > radius || !canSee(s.world, x, y + 0.3, z, e.x, e.y + e.h * 0.6, e.z)) continue;
    const l = Math.hypot(dx, dy, dz) || 1;
    hurtEnemy(s, e, power * (1 - (d / radius) ** 1.5), { part: 'blast', x: e.x, y: e.y + 0.9, z: e.z, dx: dx / l, dy: 0.5, dz: dz / l, force: 3 });
  }
  for (const o of s.world.obs) {
    if (!o.alive || !o.hp) continue;
    const d = Math.hypot(o.x - x, (o.y0 + o.y1) / 2 - y, o.z - z);
    if (d < radius) hurtProp(s, o, power * (1 - d / radius), x, z);
  }
  const p = s.player;
  const pd = Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z);
  if (pd < radius && canSee(s.world, x, y + 0.3, z, p.x, p.y + 1.2, p.z)) hurtPlayer(s, 70 * (1 - pd / radius) * (own ? 0.5 : 0.8), x, z);
}

// ---------------------------------------------------------------- shooting

export function viewDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

// Aim points on a machine, best first.
function points(e) {
  const d = ENEMIES[e.type];
  if (e.type === 'warden') return [{ part: 'core', x: e.x - Math.sin(e.yaw) * 0.42, y: e.y + 1.78, z: e.z - Math.cos(e.yaw) * 0.42 }];
  if (e.type === 'tick') return [{ part: 'head', x: e.x, y: e.y + 0.42, z: e.z }];
  if (e.type === 'drone') return [{ part: 'body', x: e.x, y: e.y + 0.25, z: e.z }];
  return [{ part: 'body', x: e.x, y: e.y + 1.18, z: e.z }, { part: 'head', x: e.x, y: e.y + d.head, z: e.z }];
}

// The machine (or relay) closest to the crosshair, within `cone` radians.
export function aimTarget(s, cone, yaw = s.player.yaw, pitch = s.player.pitch, max = 40) {
  const p = s.player;
  const ey = p.y + EYE;
  const v = viewDir(yaw, pitch);
  let best = null;
  const consider = (q, ref, slack, extra) => {
    const dx = q.x - p.x;
    const dy = q.y - ey;
    const dz = q.z - p.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > max || d < 0.2) return;
    const dot = (dx * v.x + dy * v.y + dz * v.z) / d;
    const angle = Math.max(0, Math.acos(Math.min(1, dot)) - Math.atan(slack / d));
    if (angle > cone || (best && angle >= best.angle)) return;
    if (!canSee(s.world, p.x, ey, p.z, q.x + extra.x, q.y, q.z + extra.z)) return;
    best = { ...q, angle, dist: d, ref, yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / d) };
  };
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.state === 'dormant') continue;
    for (const q of points(e)) consider(q, e, q.part === 'body' ? 0.22 : 0.12, { x: 0, z: 0 });
  }
  if (s.stage === 'relays') {
    for (const o of s.world.obs) {
      if (!o.relay || !o.alive) continue;
      const cx = o.x + (o.x < -10 ? 0.6 : o.x > 15 ? -0.6 : 0);
      consider({ part: 'relay', x: cx, y: o.y0 + 1.4, z: o.z + (o.id === 'relayN' ? 0.6 : 0) }, o, 0.4, { x: 0, z: 0 });
    }
  }
  return best;
}

const shieldUp = (e) => e.shield > 0 && !['aim', 'fire', 'flinch', 'dormant'].includes(e.state);

function rayEnemy(e, ox, oy, oz, dx, dy, dz, max) {
  const d = ENEMIES[e.type];
  let best = null;
  const sphere = (cx, cy, cz, r, part) => {
    const mx = ox - cx;
    const my = oy - cy;
    const mz = oz - cz;
    const b = mx * dx + my * dy + mz * dz;
    const c = mx * mx + my * my + mz * mz - r * r;
    const h = b * b - c;
    if (h < 0) return;
    const t = -b - Math.sqrt(h);
    if (t > 0 && t < max && (!best || t < best.t)) best = { t, part };
  };
  const tube = (y0, y1, r, part) => {
    const mx = ox - e.x;
    const mz = oz - e.z;
    const a = dx * dx + dz * dz;
    if (a < 1e-9) return;
    const b = mx * dx + mz * dz;
    const c = mx * mx + mz * mz - r * r;
    const h = b * b - a * c;
    if (h < 0) return;
    const t = (-b - Math.sqrt(h)) / a;
    const y = oy + dy * t - e.y;
    if (t > 0 && t < max && y > y0 && y < y1 && (!best || t < best.t)) best = { t, part };
  };
  if (e.type === 'tick') {
    sphere(e.x, e.y + 0.4, e.z, 0.42, 'body');
  } else if (e.type === 'drone') {
    sphere(e.x, e.y + 0.25, e.z, 0.4, 'body');
  } else if (e.type === 'warden') {
    tube(0, 0.95, 0.5, 'leg');
    tube(0.95, 2.4, 0.66, 'body');
    sphere(e.x, e.y + d.head, e.z, d.headR, 'body');
    const c = points(e)[0];
    if (e.open > 0.35) {
      const before = best;
      best = null;
      sphere(c.x, c.y, c.z, 0.4, 'core');
      // The core sits in front of the armour only when you face it.
      if (!best || (before && before.t < best.t - 0.25)) best = before;
    }
  } else {
    sphere(e.x, e.y + d.head, e.z, d.headR, 'head');
    tube(0.82, 1.52, 0.31, 'body');
    tube(0, 0.82, 0.25, 'leg');
    if (e.type === 'stoker') sphere(e.x + Math.sin(e.yaw) * 0.3, e.y + 1.22, e.z + Math.cos(e.yaw) * 0.3, 0.21, 'tank');
    if (best && shieldUp(e) && -(dx * -Math.sin(e.yaw) + dz * -Math.cos(e.yaw)) > 0.4 * Math.hypot(dx, dz)) {
      const y = oy + dy * best.t - e.y;
      if (y > 0.22 && y < 1.66) best = { t: Math.max(0.01, best.t - 0.25), part: 'shield' };
    }
  }
  return best;
}

function fire(s, input) {
  const p = s.player;
  const w = WEAPONS[p.weapon];
  p.mag[p.weapon]--;
  p.cool = w.rate;
  s.stats.shots++;
  const loose = w.spread * (1 - (w.still || 0.65) * p.ads) * (1 + p.speed * 0.12) * (p.grounded ? 1 : 1.8);
  const ey = p.y + EYE;
  let yaw = p.yaw;
  let pitch = p.pitch + p.kick * 0.6;
  // Bend the shot slightly toward a target the player was clearly aiming at.
  const target = input.magnet ? aimTarget(s, input.magnet) : null;
  if (target) {
    yaw = target.yaw;
    pitch = target.pitch;
  }
  const rays = [];
  let hitAny = false;
  for (let k = 0; k < w.pellets; k++) {
    const v = viewDir(yaw + spread(s) * loose, pitch + spread(s) * loose);
    const wall = raycast(s.world, p.x, ey, p.z, v.x, v.y, v.z, w.reach || 70);
    const at = (t) => ({ x: p.x + v.x * t, y: ey + v.y * t, z: p.z + v.z * t });
    let through = w.pierce || 0;
    let stopped = false;
    let point = at(wall.t);
    const done = new Set();
    while (!stopped) {
      let hit = null;
      for (const e of s.enemies) {
        if (e.hp <= 0 || done.has(e)) continue;
        const h = rayEnemy(e, p.x, ey, p.z, v.x, v.y, v.z, hit ? hit.t : wall.t);
        if (h) hit = { ...h, e };
      }
      const friend = rayPerson(s, p.x, ey, p.z, v.x, v.y, v.z, hit ? hit.t : wall.t);
      if (friend) { point = at(friend.t); scare(s, friend.who, point); stopped = true; break; }
      if (!hit) break;
      hitAny = true;
      done.add(hit.e);
      const spot = at(hit.t);
      // Heavy rounds go through a shield, and current runs straight across it.
      const part = hit.part === 'shield' && (w.pierce || w.chain) ? 'body' : hit.part;
      const fade = w.falloff ? Math.max(0.35, Math.min(1, 1.35 - hit.t / (w.falloff * 1.8))) : 1;
      const info = { part, ...spot, dx: v.x, dy: v.y, dz: v.z, force: w.big ? 1.6 : w.mag > 20 ? 0.7 : 1 };
      hurtEnemy(s, hit.e, w.dmg * fade, info);
      if (w.chain) arcOn(s, hit.e, spot, w, info);
      if (through-- <= 0) { stopped = true; point = spot; }
    }
    rays.push(point);
    if (!stopped && wall.kind) {
      emit(s, 'impact', { ...point, nx: wall.nx, ny: wall.ny, nz: wall.nz, on: wall.ob ? wall.ob.kind : wall.kind, index: wall.ob ? wall.ob.index : -1 });
      if (wall.ob) { if (wall.ob.hp) hitAny = true; hurtProp(s, wall.ob, w.dmg, p.x, p.z); }
    }
  }
  if (hitAny) s.stats.hits++;
  p.kick = Math.min(0.12, p.kick + w.kick * (1 - 0.4 * p.ads));
  emit(s, 'shot', { weapon: p.weapon, rays });
}

// Current jumps from the machine that was hit to others standing near it.
function arcOn(s, from, spot, w, info) {
  let at = { ...spot };
  const seen = new Set([from]);
  for (let k = 0; k < w.chain; k++) {
    let next = null;
    let best = 5;
    for (const e of living(s)) {
      const d = Math.hypot(e.x - at.x, e.z - at.z);
      if (seen.has(e) || d > best || !canSee(s.world, at.x, at.y, at.z, e.x, e.y + e.h * 0.6, e.z)) continue;
      best = d;
      next = e;
    }
    if (!next) return;
    seen.add(next);
    const to = { x: next.x, y: next.y + next.h * 0.6, z: next.z };
    emit(s, 'arc', { x: to.x, y: to.y, z: to.z, fx: at.x, fy: at.y, fz: at.z });
    hurtEnemy(s, next, w.dmg * 0.6, { ...info, ...to, part: 'body' });
    at = to;
  }
}

// ---------------------------------------------------------------- people

function rayPerson(s, ox, oy, oz, dx, dy, dz, max) {
  let best = null;
  for (const q of s.people) {
    const top = q.state === 'bound' ? 1.05 : 1.7;
    const mx = ox - q.x;
    const mz = oz - q.z;
    const a = dx * dx + dz * dz;
    const b = mx * dx + mz * dz;
    const h = b * b - a * (mx * mx + mz * mz - 0.075);
    if (a < 1e-9 || h < 0) continue;
    const t = (-b - Math.sqrt(h)) / a;
    const y = oy + dy * t - q.y;
    if (t > 0 && t < max && y > 0 && y < top && (!best || t < best.t)) best = { t, who: q };
  }
  return best;
}

// Nobody dies from a stray bullet here, but it costs you and they say so.
function scare(s, q, at) {
  q.scared = 1.6;
  emit(s, 'personHit', { ...at });
  if (s.t < (q.quiet || 0)) return;
  q.quiet = s.t + 5;
  s.stats.harmed++;
  emit(s, 'radio', { key: 'careful', lines: [[q.id, RESCUES.careful[s.stats.harmed % RESCUES.careful.length]]] });
}

function give(s, kind) {
  const p = s.player;
  if (kind === 'health') p.hp = Math.min(100, p.hp + 50);
  else if (kind === 'grenades') p.grenades = Math.min(4, p.grenades + 2);
  else refill(p, 1.5);
}

function stepPeople(s, dt) {
  const p = s.player;
  for (const q of s.people) {
    q.t += dt;
    q.speed = 0;
    q.scared = Math.max(0, q.scared - dt);
    const dx = p.x - q.x;
    const dz = p.z - q.z;
    const d = Math.hypot(dx, dz);
    if (q.state === 'bound') {
      if (!q.called && d < 13 && (d < q.voice || canSee(s.world, p.x, p.y + EYE, p.z, q.x, q.y + 1.1, q.z))) {
        q.called = true;
        emit(s, 'radio', { key: 'call', lines: [[q.id, RESCUES.call[q.id]]] });
      }
      if (s.enemies.some((e) => e.hp > 0 && e.state !== 'dormant' && NEAR(e, q, 9))) q.scared = Math.max(q.scared, 0.3);
      if (d < 1.55 && Math.abs(p.y - q.y) < 1.2) {
        q.held += dt / 1.4;
        s.act = { label: `Cutting ${q.name} loose`, k: q.held };
        if (d < 0.6 && d > 1e-3) moveBody(s.world, p, (dx / d) * (0.6 - d), (dz / d) * (0.6 - d));
        if (q.held >= 1) {
          q.state = 'up'; q.t = 0;
          s.freed.push(q.id);
          s.stats.freed = s.freed.length;
          give(s, q.gift);
          const first = s.freed.length === 1 ? RESCUES.first : [];
          emit(s, 'freed', { id: q.id, name: q.name, gift: q.gift, n: s.freed.length, of: PEOPLE.length, x: q.x, y: q.y, z: q.z });
          emit(s, 'radio', { key: 'freed', lines: [...RESCUES[q.id], ...first] });
        }
      } else q.held = Math.max(0, q.held - dt);
    } else if (q.state === 'up') {
      if (q.t > 0.9) faceTo(q, p.x, p.z, 5, dt);
      if (q.t > 4.2) { q.state = 'leave'; q.t = 0; }
    } else {
      // Back the way you came, to the front door.
      if (!s.wayOut || s.wayOut.version !== s.world.navVersion) s.wayOut = { version: s.world.navVersion, field: flowField(s.world, START.x, START.z) };
      const dir = flowDir(s.wayOut.field, s.world, q.x, q.z);
      if (dir) {
        const ox = q.x;
        const oz = q.z;
        faceTo(q, q.x + dir.x, q.z + dir.z, 7, dt);
        moveBody(s.world, q, dir.x * 3.3 * dt, dir.z * 3.3 * dt);
        q.speed = Math.hypot(q.x - ox, q.z - oz) / dt;
        q.walk += q.speed * dt;
      }
      fall(s, q, dt);
      if (!dir || (d > 9 && !canSee(s.world, p.x, p.y + EYE, p.z, q.x, q.y + 1.2, q.z))) q.state = 'gone';
    }
  }
  if (s.people.some((q) => q.state === 'gone')) s.people = s.people.filter((q) => q.state !== 'gone');
}

// ---------------------------------------------------------------- supplies

const thirsty = (p) => p.slots.some((k) => p.res[k] < WEAPONS[k].reserve);
// Adds `boxes` boxes of ammunition to each gun carried. False when nothing fits.
function refill(p, boxes) {
  if (!thirsty(p)) return false;
  for (const k of p.slots) if (WEAPONS[k].pack) p.res[k] = Math.min(WEAPONS[k].reserve, p.res[k] + Math.ceil(WEAPONS[k].pack * boxes));
  return true;
}

// First aid points heal while you stand there. Ammunition lockers fill your guns.
function stepPoints(s, dt) {
  const p = s.player;
  for (const q of s.points) {
    if (!NEAR(p, q, 1.15) || Math.abs(p.y - q.y) > 1) { q.held = 0; continue; }
    if (q.left <= 0) { s.hint = q.kind === 'med' ? 'This one is used up' : 'The locker is empty'; continue; }
    if (q.kind === 'med') {
      if (p.hp >= 100) { s.hint = 'First aid point'; continue; }
      const k = Math.min(q.left, 100 - p.hp, 32 * dt);
      p.hp += k;
      q.left -= k;
      s.act = { label: 'Patching up', k: p.hp / 100 };
      if ((q.hum -= dt) <= 0) { q.hum = 0.35; emit(s, 'heal', { x: q.x, y: q.y + 1.2, z: q.z }); }
    } else {
      if (!thirsty(p)) { s.hint = 'Ammunition locker: you are full'; continue; }
      q.held += dt / 0.8;
      s.act = { label: 'Filling your guns', k: q.held };
      if (q.held >= 1) { q.held = 0; q.left--; refill(p, 1.5); emit(s, 'pickup', { kind: 'ammo', x: q.x, y: q.y + 1, z: q.z }); }
    }
  }
}

function stepPlayer(s, input, dt) {
  const p = s.player;
  const w = WEAPONS[p.weapon];
  p.yaw = input.yaw;
  p.pitch = Math.max(-1.45, Math.min(1.45, input.pitch));
  p.ads += ((input.ads && p.reload <= 0 ? 1 : 0) - p.ads) * Math.min(1, dt * 13);
  let mx = input.mx || 0;
  let mz = input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const sprinting = input.sprint && mz > 0.5 && p.ads < 0.3 && !input.fire;
  p.sprint = sprinting && len > 0.6;
  const top = (p.sprint ? 6.3 : 4.3) * (1 - 0.42 * p.ads) * (w.heavy || 1);
  const sin = Math.sin(p.yaw);
  const cos = Math.cos(p.yaw);
  const wx = (cos * mx - sin * mz) * top;
  const wz = (-sin * mx - cos * mz) * top;
  const grip = Math.min(1, dt * (p.grounded ? 12 : 3));
  p.vx = (p.vx || 0) + (wx - (p.vx || 0)) * grip;
  p.vz = (p.vz || 0) + (wz - (p.vz || 0)) * grip;
  const ox = p.x;
  const oz = p.z;
  moveBody(s.world, p, p.vx * dt, p.vz * dt);
  p.speed = Math.hypot(p.x - ox, p.z - oz) / dt;
  const g = groundUnder(s.world, p.x, p.z, p.y + 0.02, p.r);
  if (p.grounded && input.jump && !p.jumpHeld) { p.vy = 5.4; p.grounded = false; emit(s, 'jump', {}); }
  p.jumpHeld = !!input.jump;
  if (p.grounded && g > p.y - 0.62) p.y = g;
  else {
    p.grounded = false;
    p.vy -= 15 * dt;
    p.y += p.vy * dt;
    const roof = raycast(s.world, p.x, p.y + 1, p.z, 0, 1, 0, 0.8);
    if (p.vy > 0 && roof.kind) p.vy = 0;
    if (p.y <= g) { emit(s, 'landed', { v: -p.vy }); p.y = g; p.vy = 0; p.grounded = true; }
  }
  if (p.grounded) {
    const before = Math.floor(p.walk / 2.1);
    p.walk += p.speed * dt;
    if (Math.floor(p.walk / 2.1) !== before) emit(s, 'step', { room: roomAt(p.x, p.z), run: !!p.sprint });
  }

  p.cool = Math.max(0, p.cool - dt);
  p.throwCool = Math.max(0, p.throwCool - dt);
  p.swap = Math.max(0, p.swap - dt);
  p.kick *= Math.exp(-dt * 9);
  const pick = input.weapon || p.slots[input.slot];
  if (pick && pick !== p.weapon && carries(p, pick)) switchTo(s, pick);
  if (input.cycle) {
    const next = p.slots[(p.slots.indexOf(p.weapon) + 1) % p.slots.length];
    if (next !== p.weapon) switchTo(s, next);
  }
  if (p.reload > 0) {
    p.reload -= dt;
    if (p.reload <= 0) {
      const need = w.mag - p.mag[p.weapon];
      const take = Math.min(need, p.res[p.weapon]);
      p.mag[p.weapon] += take;
      p.res[p.weapon] -= take;
      p.reload = 0;
    }
  } else if (input.reload && p.mag[p.weapon] < w.mag && p.res[p.weapon] > 0) startReload(s);
  if (input.fire && p.cool <= 0 && p.reload <= 0 && p.swap <= 0) {
    if (p.mag[p.weapon] > 0) fire(s, input);
    else if (p.res[p.weapon] > 0) startReload(s);
    else {
      emit(s, 'dry', {});
      const next = p.slots.find((k) => p.mag[k] + p.res[k] > 0) || 'pistol';
      if (next !== p.weapon) switchTo(s, next);
    }
  } else if (!input.fire && p.mag[p.weapon] === 0 && p.reload <= 0 && p.res[p.weapon] > 0 && p.cool <= 0) startReload(s);

  if (input.grenade && p.grenades > 0 && p.throwCool <= 0) {
    p.grenades--;
    p.throwCool = 0.8;
    const v = viewDir(p.yaw, p.pitch + 0.16);
    s.nades.push({ id: s.nextId++, x: p.x + v.x * 0.4, y: p.y + EYE - 0.1, z: p.z + v.z * 0.4, vx: v.x * 13 + p.vx * 0.4, vy: v.y * 13 + 1.2, vz: v.z * 13 + p.vz * 0.4, t: 1.5 });
    emit(s, 'throw', {});
  }

  p.sinceHurt += dt;
  if (p.sinceHurt > 3.5 && p.hp < s.diff.regen) p.hp = Math.min(s.diff.regen, p.hp + 13 * dt);
}

function startReload(s) {
  const p = s.player;
  p.reload = WEAPONS[p.weapon].reload;
  emit(s, 'reload', { weapon: p.weapon, time: p.reload });
}

function switchTo(s, weapon) {
  const p = s.player;
  p.weapon = weapon;
  p.reload = 0;
  p.swap = 0.32;
  p.cool = 0;
  emit(s, 'swap', { weapon });
}

// Swaps the gun in hand for the one on the floor, and leaves the old one there.
function takeGun(s, q) {
  const p = s.player;
  const old = carries(p, p.weapon) ? p.weapon : p.slots.at(-1);
  if (p.slots.length < SLOTS) p.slots.push(q.kind);
  else {
    p.slots[p.slots.indexOf(old)] = q.kind;
    s.pickups.push({ kind: old, x: q.x, y: q.y, z: q.z, i: s.pickups.length, taken: false, mag: p.mag[old], res: old === 'pistol' ? Infinity : p.res[old] });
  }
  p.mag[q.kind] = q.mag ?? WEAPONS[q.kind].mag;
  p.res[q.kind] = q.res ?? Math.round(WEAPONS[q.kind].reserve * 0.5);
  switchTo(s, q.kind);
  q.taken = true;
  emit(s, 'pickup', { kind: q.kind, id: q.id, x: q.x, y: q.y, z: q.z });
}

function stepPickups(s, input) {
  const p = s.player;
  s.offer = null;
  let near = 1.5;
  for (const q of s.pickups) {
    if (q.taken || Math.abs(q.x - p.x) > 1.35 || Math.abs(q.z - p.z) > 1.35 || Math.abs(q.y - 0.6 - p.y) > 1.6) continue;
    if (Math.hypot(q.x - p.x, q.z - p.z) > 1.3) continue;
    if (q.kind === 'health') {
      if (p.hp >= 99) continue;
      p.hp = Math.min(100, p.hp + 45);
    } else if (q.kind === 'ammo') {
      if (!refill(p, q.dropped ? 0.5 : 1)) continue;
    } else if (q.kind === 'grenades') {
      if (p.grenades >= 4) continue;
      p.grenades = Math.min(4, p.grenades + (q.dropped ? 1 : 2));
    } else if (q.kind === 'tape') {
      s.tapes.push(q.id);
    } else {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (carries(p, q.kind)) {
        // A second copy of a gun you hold is just ammunition.
        if (q.kind === 'pistol' || p.res[q.kind] >= WEAPONS[q.kind].reserve) continue;
        p.res[q.kind] = Math.min(WEAPONS[q.kind].reserve, p.res[q.kind] + (q.res ?? WEAPONS[q.kind].pack) + (q.mag || 0));
        q.taken = true;
        emit(s, 'pickup', { kind: 'ammo', x: q.x, y: q.y, z: q.z });
      } else if (p.slots.length < SLOTS) takeGun(s, q);
      else if (d < near) { near = d; s.offer = q; }
      continue;
    }
    q.taken = true;
    emit(s, 'pickup', { kind: q.kind, id: q.id, x: q.x, y: q.y, z: q.z });
  }
  if (s.offer && input.take) { takeGun(s, s.offer); s.offer = null; }
}

function stepShots(s, dt) {
  const p = s.player;
  for (const b of s.shots) {
    b.life -= dt;
    const v = Math.hypot(b.vx, b.vy, b.vz);
    const d = v * dt;
    const wall = raycast(s.world, b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, d);
    const px = p.x - b.x;
    const pz = p.z - b.z;
    const h = Math.hypot(b.vx, b.vz) || 1;
    const along = Math.max(0, Math.min(wall.t, (px * b.vx + pz * b.vz) / h));
    const cx = b.x + (b.vx / v) * along;
    const cy = b.y + (b.vy / v) * along;
    const cz = b.z + (b.vz / v) * along;
    if (Math.hypot(p.x - cx, p.z - cz) < p.r + 0.05 && cy > p.y && cy < p.y + p.h + 0.05) {
      b.life = 0;
      hurtPlayer(s, b.dmg, b.x - b.vx, b.z - b.vz);
      continue;
    }
    if (!b.passed && Math.hypot(p.x - cx, p.y + 1.4 - cy, p.z - cz) < 1.3) { b.passed = true; emit(s, 'whizz', { x: cx, y: cy, z: cz }); }
    if (wall.kind) {
      b.life = 0;
      emit(s, 'impact', { x: wall.x, y: wall.y, z: wall.z, nx: wall.nx, ny: wall.ny, nz: wall.nz, on: wall.ob ? wall.ob.kind : wall.kind, index: wall.ob ? wall.ob.index : -1, enemy: true });
      if (wall.ob && KINDS[wall.ob.kind]?.blast) hurtProp(s, wall.ob, 9, b.x, b.z);
      continue;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
  }
  s.shots = s.shots.filter((b) => b.life > 0);
}

function stepNades(s, dt) {
  for (const g of s.nades) {
    g.t -= dt;
    g.vy -= 14 * dt;
    let left = dt;
    for (let k = 0; k < 3 && left > 1e-5; k++) {
      const v = Math.hypot(g.vx, g.vy, g.vz);
      if (v < 0.05) break;
      const hit = raycast(s.world, g.x, g.y, g.z, g.vx / v, g.vy / v, g.vz / v, v * left + 0.07);
      if (!hit.kind) { g.x += g.vx * left; g.y += g.vy * left; g.z += g.vz * left; break; }
      const run = Math.max(0, hit.t - 0.07);
      g.x += (g.vx / v) * run;
      g.y += (g.vy / v) * run;
      g.z += (g.vz / v) * run;
      left -= run / v;
      const dot = g.vx * hit.nx + g.vy * hit.ny + g.vz * hit.nz;
      g.vx = (g.vx - 1.45 * dot * hit.nx) * 0.72;
      g.vy = (g.vy - 1.45 * dot * hit.ny) * 0.72;
      g.vz = (g.vz - 1.45 * dot * hit.nz) * 0.72;
      if (Math.abs(dot) > 1.5) emit(s, 'bounce', { x: g.x, y: g.y, z: g.z });
    }
    if (g.t <= 0) explode(s, g.x, g.y + 0.1, g.z, 5, 165, true);
  }
  s.nades = s.nades.filter((g) => g.t > 0);
}

// ---------------------------------------------------------------- mission script

function setStage(s, stage) {
  s.stage = stage;
  s.stageT = 0;
  s.waves = [];
  const text = OBJECTIVES[stage];
  if (text) {
    s.objective = text;
    emit(s, 'objective', { text, stage });
  }
  STAGES[stage].enter?.(s);
}

function reach(s, index) {
  if (index <= s.checkpoint) return;
  s.checkpoint = index;
  emit(s, 'checkpoint', { index, name: CHECKPOINTS[index].name });
}

// Runs the next wave when few enough machines are left standing.
function runWaves(s) {
  if (!s.waves.length) return living(s).length === 0;
  const w = s.waves[0];
  if (living(s).length <= w.left && s.stageT >= (w.after || 0)) {
    s.waves.shift();
    w.go();
  }
  return false;
}

const many = (s, type, spots, mode) => spots.forEach(([x, n]) => spawn(s, type, x, n, mode));

const STAGES = {
  enter: {
    enter(s) {
      say(s, 'enter');
      s.marker = { x: 2.5, y: 1.4, z: -18.6 };
      const e = spawn(s, 'hushman', 2.5, 14.6, 'move');
      e.hp = 30;
      e.max = 30;
      e.cool = 4.4;
      many(s, 'hushman', [[-2.5, 27.8], [3.6, 28.2], [7.4, 22]], 'dormant');
    },
    tick(s) {
      if (s.enemies[0].hp <= 0 && !s.flags.first) { s.flags.first = true; say(s, 'first'); }
      // Shooting at the guards from the doorway starts the fight as surely as walking in.
      if (-s.player.z > 17.2 || s.enemies.slice(1).some((e) => e.state !== 'dormant')) setStage(s, 'guard');
    },
  },
  guard: {
    enter(s) {
      say(s, 'guard');
      s.marker = null;
      for (const e of s.enemies) wake(s, e);
    },
    tick(s) {
      if (living(s).length === 0) {
        say(s, 'guardDone');
        openDoor(s, 'guard');
        reach(s, 1);
        setStage(s, 'power');
      }
    },
  },
  power: {
    enter(s) {
      s.marker = { x: 2.5, y: 1.4, z: -39 };
      many(s, 'hushman', [[-10.5, 54.5], [-10.5, 57.5], [-10.5, 60.5], [15.5, 54.5], [15.5, 57.5], [15.5, 60.5]], 'dormant');
      for (const e of s.enemies) if (e.state === 'dormant') e.yaw = e.x < 0 ? -Math.PI / 2 : Math.PI / 2;
    },
    tick(s) {
      const p = s.player;
      if (-p.z > 38 && !s.flags.hall) {
        s.flags.hall = true;
        say(s, 'power');
        s.marker = { x: 2.5, y: -1.4, z: -51.2 };
        many(s, 'hushman', [[-3, 52.6], [8.6, 51.6]], 'move');
      }
      if (hold(s, POWER, 1.6, 'Restarting the generator')) {
        s.power = 1;
        emit(s, 'power', { on: true });
        say(s, 'powerOn');
        setStage(s, 'ambush');
      }
    },
  },
  ambush: {
    enter(s) {
      s.marker = null;
      const all = s.enemies.filter((e) => e.state === 'dormant');
      s.waves = [
        { left: 9, after: 2.2, go: () => { wake(s, all[0]); wake(s, all[3]); } },
        { left: 1, after: 4, go: () => { wake(s, all[1]); wake(s, all[4]); many(s, 'tick', [[-6, 45]]); many(s, 'drone', [[9.5, 45]]); } },
        { left: 1, after: 5, go: () => { wake(s, all[2]); wake(s, all[5]); many(s, 'tick', [[2.5, 47]]); many(s, 'bulwark', [[2.5, 61.2]]); } },
      ];
    },
    tick(s) {
      if (runWaves(s)) {
        say(s, 'ambushDone');
        openDoor(s, 'stores');
        reach(s, 2);
        setStage(s, 'stores');
      }
    },
  },
  stores: {
    enter(s) {
      s.marker = { x: 2.5, y: -1.4, z: -66.6 };
      s.waves = [
        { left: 9, go: () => { many(s, 'hushman', [[2.6, 76.6], [-6.4, 73]]); many(s, 'marksman', [[2.5, 85.6]]); } },
        { left: 1, go: () => { many(s, 'hushman', [[-3, 85], [6.5, 84.6]]); many(s, 'bulwark', [[13, 73.2]]); } },
        { left: 1, go: () => { many(s, 'tick', [[2.5, 77], [-1, 74]]); many(s, 'drone', [[10.6, 85]]); many(s, 'hushman', [[-9, 79.2]]); many(s, 'stoker', [[2.5, 85.6]]); } },
      ];
    },
    tick(s) {
      if (-s.player.z < 65.5 && !s.flags.stores) return;
      if (!s.flags.stores) { s.flags.stores = true; say(s, 'stores'); s.marker = null; }
      if (runWaves(s)) {
        say(s, 'storesDone');
        openDoor(s, 'quiet');
        reach(s, 3);
        setStage(s, 'quiet');
      }
    },
  },
  quiet: {
    enter(s) { s.marker = { x: 2.5, y: -1.4, z: -89.6 }; },
    tick(s) {
      const n = -s.player.z;
      if (n > 88.4 && !s.flags.jam) {
        s.flags.jam = true;
        s.jam = true;
        emit(s, 'jam', { on: true });
        say(s, 'quiet');
        s.marker = { x: 2.5, y: -1.4, z: -102.4 };
      }
      if (n > 91.5 && !s.flags.ticks) { s.flags.ticks = true; many(s, 'tick', [[1.6, 98.5], [3.6, 98.8]]); }
      if (n > 101.2) setStage(s, 'lab');
    },
  },
  lab: {
    enter(s) {
      say(s, 'lab');
      s.marker = { x: PHONE.x, y: -1.6, z: -119.2 };
      many(s, 'tick', [[-5.4, 106], [9.5, 108.6], [2, 114.6]]);
      s.waves = [
        { left: 1, go: () => { many(s, 'hushman', [[9.6, 117]]); many(s, 'stoker', [[3, 118]]); } },
        { left: 1, go: () => { many(s, 'tick', [[-5, 109], [9, 110.6]]); many(s, 'drone', [[1.5, 109.4], [3.5, 116]]); } },
      ];
    },
    tick(s) {
      runWaves(s);
      if (living(s).length === 0 && !s.waves.length && hold(s, PHONE, 1.2, 'Answering the telephone')) {
        s.jam = false;
        emit(s, 'jam', { on: false });
        emit(s, 'phone', {});
        say(s, 'phone');
        openDoor(s, 'descent');
        reach(s, 4);
        setStage(s, 'relays');
      } else if (living(s).length > 0 && NEAR(s.player, PHONE, 1.4)) s.hint = 'Clear the room first';
    },
  },
  relays: {
    enter(s) { s.marker = { x: 2.5, y: -4.6, z: -134.4 }; },
    tick(s, dt) {
      if (-s.player.z > 133 && !s.flags.core) {
        s.flags.core = true;
        say(s, 'relays');
        emit(s, 'countdown', {});
        many(s, 'hushman', [[-8, 146], [13, 148]]);
        const w = spawn(s, 'warden', -15, 152.5, 'dormant');
        w.yaw = -Math.PI / 2;
      }
      if (!s.flags.core) return;
      countDown(s, dt);
      // Point at the nearest relay still standing.
      let near = null;
      for (const o of s.world.obs) {
        if (!o.relay || !o.alive) continue;
        const d = Math.hypot(o.x - s.player.x, o.z - s.player.z);
        if (!near || d < near.d) near = { d, x: o.x, y: o.y0 + 1.8, z: o.z };
      }
      if (near) s.marker = near;
      if (s.relays > (s.flags.relaySeen || 0)) {
        s.flags.relaySeen = s.relays;
        if (s.relays === 1) { say(s, 'relay1'); many(s, 'tick', [[2.5, 141]]); many(s, 'drone', [[9, 141.6]]); many(s, 'marksman', [[8, 160]]); }
        if (s.relays === 2) { say(s, 'relay2'); many(s, 'stoker', [[-8, 158.6]]); many(s, 'bulwark', [[12, 142]]); many(s, 'drone', [[-6.4, 145]]); }
        if (s.relays >= 3) { reach(s, 5); setStage(s, 'warden'); }
      }
    },
  },
  warden: {
    enter(s) {
      say(s, 'warden');
      s.marker = null;
      let w = s.enemies.find((e) => e.type === 'warden');
      if (!w) w = spawn(s, 'warden', -15, 152.5, 'dormant');
      wake(s, w);
      s.boss = w;
      s.count = Math.max(s.count, 120);
    },
    tick(s, dt) {
      countDown(s, dt);
      if (s.boss.hp <= 0) {
        for (const e of s.enemies) if (e.hp > 0) hurtEnemy(s, e, 9999, { part: 'blast', x: e.x, y: e.y + 0.8, z: e.z, dx: 0, dy: 1, dz: 0, force: 0.4 });
        s.power = 0;
        s.alarm = 1;
        emit(s, 'collapse', {});
        openDoor(s, 'service');
        reach(s, 6);
        setStage(s, 'escape');
      }
    },
  },
  escape: {
    enter(s) {
      say(s, 'escape');
      s.boss = null;
      s.timer = s.diff.escape;
      s.marker = { x: LIFT.x, y: 1.4, z: LIFT.z };
    },
    tick(s, dt) {
      const p = s.player;
      s.timer -= dt;
      if (s.timer <= 0) { s.timer = 0; p.hp = 0; die(s, 'buried'); return; }
      if (p.x > 28 && !s.flags.e1) { s.flags.e1 = true; many(s, 'tick', [[34.5, 146.6]]); }
      if (p.x > 31 && -p.z < 128 && !s.flags.e2) { s.flags.e2 = true; say(s, 'escapeHalf'); many(s, 'tick', [[33.4, 116], [35.6, 115.6]]); }
      if (p.x > 27 && -p.z < 99 && !s.flags.e3) { s.flags.e3 = true; many(s, 'hushman', [[38.6, 84], [30.4, 84]], 'drop'); }
      if (NEAR(p, LIFT, 2.1)) {
        s.phase = 'won';
        emit(s, 'won', {});
        say(s, 'won');
        if (s.freed.length) emit(s, 'radio', { key: 'out', lines: [['real', RESCUES.out(s.freed.length, PEOPLE.length)]] });
      }
      stepSlabs(s, dt);
      stepSteam(s, dt);
    },
  },
};

function countDown(s, dt) {
  s.count -= dt;
  if (s.count <= 0) { s.count = 0; s.player.hp = 0; die(s, 'broadcast'); }
}

// Standing next to something for a moment uses it, so no extra button is needed.
function hold(s, at, time, label) {
  if (NEAR(s.player, at, 1.8)) {
    s.use = label;
    s.useT += STEP / time;
    if (s.useT >= 1) { s.useT = 0; s.use = null; return true; }
  } else { s.useT = Math.max(0, s.useT - STEP * 2); s.use = s.useT > 0 ? label : null; }
  return false;
}

function stepSlabs(s, dt) {
  const p = s.player;
  for (const q of s.slabs) {
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (q.state === 'up' && d < 7.5 && p.x > 20) { q.state = 'shaking'; q.t = 0; emit(s, 'slabWarn', { x: q.x, y: q.y + 3, z: q.z }); }
    if (q.state === 'up' || q.state === 'down') continue;
    q.t += dt;
    if (q.t > 0.8) {
      q.state = 'down';
      emit(s, 'slab', { x: q.x, y: q.y, z: q.z });
      if (Math.abs(p.x - q.x) < q.hw + 0.3 && Math.abs(p.z - q.z) < q.hd + 0.3) {
        hurtPlayer(s, 30 * s.diff.damage, q.x, q.z);
        p.z = q.z + q.hd + 0.4; // thrown clear, never trapped inside
      }
      q.ob = addObstacle(s.world, { kind: 'slab', x: q.x, z: q.z, y: q.y, x0: q.x - q.hw, x1: q.x + q.hw, z0: q.z - q.hd, z1: q.z + q.hd, y0: q.y, y1: q.y + q.h, hp: 0, alive: true });
    }
  }
}

function stepSteam(s, dt) {
  const p = s.player;
  for (const j of s.steam) {
    j.t += dt;
    const on = j.t % 2.6 > 1.5;
    if (on !== j.on) { j.on = on; if (on && Math.hypot(p.x - j.x, p.z - j.z) < 16) emit(s, 'steam', { x: j.x, y: j.y, z: j.z }); }
    if (on && Math.abs(p.x - j.x) < j.hw && Math.abs(p.z - j.z) < j.hd) {
      j.hurt = (j.hurt || 0) + dt;
      if (j.hurt > 0.25) { j.hurt = 0; hurtPlayer(s, 6 * s.diff.damage, j.x, j.z); }
    }
  }
}

// ---------------------------------------------------------------- one step

export function step(s, dt, input) {
  if (s.phase !== 'play') { stepLeftovers(s, dt); return; }
  s.t += dt;
  s.stageT += dt;
  s.stats.time += dt;
  s.hint = null;
  s.act = null;
  stepPlayer(s, input, dt);
  s.flowT -= dt;
  const cell = cellAt(s.player.x, s.player.z);
  if (!s.flow || (s.flowT <= 0 && (cell !== s.flowCell || s.flowVersion !== s.world.navVersion))) {
    s.flow = flowField(s.world, s.player.x, s.player.z, s.flow || undefined);
    s.flowT = 0.2;
    s.flowCell = cell;
    s.flowVersion = s.world.navVersion;
  }
  for (const o of s.world.obs) {
    if (o.kind === 'door' && o.auto && o.target === 0 && Math.hypot((o.x0 + o.x1) / 2 - s.player.x, (o.z0 + o.z1) / 2 - s.player.z) < 3.4) openDoor(s, o.id);
  }
  for (const e of s.enemies) if (e.hp > 0) stepEnemy(s, e, dt);
  stepShots(s, dt);
  stepNades(s, dt);
  while (s.pending.length && s.pending[0].at <= s.t) {
    const { o, boom } = s.pending.shift();
    if (boom) { explode(s, boom.x, boom.y, boom.z, 3.6, 95, false); continue; }
    if (!o.alive) continue;
    removeObstacle(s.world, o);
    emit(s, 'break', { kind: 'barrel', index: o.index, x: o.x, y: o.y0 + 0.5, z: o.z, fx: o.x, fz: o.z });
    explode(s, o.x, o.y0 + 0.5, o.z, 4.6, 130, false);
  }
  if (s.phase !== 'play') return;
  stepPickups(s, input);
  stepPeople(s, dt);
  stepPoints(s, dt);
  if (s.stage !== 'power' && s.stage !== 'lab') { s.use = null; s.useT = 0; }
  STAGES[s.stage].tick(s, dt);
  stepDoors(s.world, dt);
  if (s.enemies.length > 24) s.enemies = s.enemies.filter((e) => e.hp > 0 || e.t < 1);
}

function stepLeftovers(s, dt) {
  s.t += dt;
  s.shots = [];
  stepDoors(s.world, dt);
}

export function rankFor(stats, diff) {
  const accuracy = stats.shots ? stats.hits / stats.shots : 0;
  const par = 480;
  let score = 0;
  score += Math.max(0, Math.min(40, 40 * (1.6 - stats.time / par)));
  score += Math.min(30, accuracy * 42);
  score += Math.max(0, 20 - stats.deaths * 5);
  score += Math.min(10, (stats.freed || 0) * 2) - Math.min(9, (stats.harmed || 0) * 3);
  score += diff === 'hard' ? 14 : diff === 'normal' ? 8 : 2;
  const rank = score >= 82 ? 'S' : score >= 66 ? 'A' : score >= 48 ? 'B' : 'C';
  return { rank, score: Math.round(score), accuracy };
}
