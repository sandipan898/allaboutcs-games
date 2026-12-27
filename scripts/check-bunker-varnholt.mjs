// Behaviour checks for Bunker Varnholt. An autopilot plays the whole mission
// through the same inputs a player has, so a level or script change that makes
// the game unfinishable fails here. The guns, people and supply points added in
// extras.js are checked one rule at a time.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { LEVEL, W, H, LIFT, PHONE, POWER } from '../games/bunker-varnholt/src/sim/level.js';
import {
  STEP, CHECKPOINTS, DIFFICULTIES, WEAPONS, ENEMIES, SLOTS, createMission, carryFrom, step, spawn, living, aimTarget, rankFor,
} from '../games/bunker-varnholt/src/sim/mission.js';
import { createWorld, flowField, cellAt, raycast, openDoor, removeObstacle } from '../games/bunker-varnholt/src/sim/world.js';
import { createAutopilot } from '../games/bunker-varnholt/src/sim/autopilot.js';
import { ALL_PICKUPS, PEOPLE } from '../games/bunker-varnholt/src/sim/extras.js';
import { LINES, OBJECTIVES, RESCUES, TAPES } from '../games/bunker-varnholt/src/sim/story.js';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    failed++;
  }
}

const idle = (s) => ({ mx: 0, mz: 0, yaw: s.player.yaw, pitch: s.player.pitch });
// A steady player with slow turning, late reactions and shaky aim.
const PERSON = { turn: 2.6, react: 0.5, error: 0.06, use: { magnet: 0.03 } };

const unplaced = new Set();
function play({ difficulty = 'normal', seed = 1, checkpoint = 0, pilot = PERSON, lives = 15, limit = 1500 } = {}) {
  let s = createMission({ difficulty, seed, checkpoint });
  let drive = createAutopilot(pilot);
  let carry = carryFrom(s);
  const heard = new Set();
  const stages = [];
  const met = new Set();
  let deaths = 0;
  while (s.stats.time < limit) {
    step(s, STEP, drive(s, STEP));
    for (const e of s.events) {
      // One missing position in an event is enough to turn the camera, and the whole picture, black.
      for (const k of ['x', 'y', 'z']) if (k in e && !Number.isFinite(e[k])) unplaced.add(`${e.type}.${k}`);
      if (e.type === 'radio') heard.add(e.key);
      if (e.type === 'objective') stages.push(e.stage);
      if (e.type === 'checkpoint') carry = carryFrom(s);
    }
    for (const e of s.enemies) met.add(e.type);
    s.events.length = 0;
    const p = s.player;
    if (![p.x, p.y, p.z, p.hp].every(Number.isFinite)) throw new Error('player position is not a number');
    if (LEVEL.solid[cellAt(p.x, p.z)]) { assert(false, `player ended up inside a wall at ${p.x},${-p.z}`); break; }
    if (s.phase === 'won') break;
    if (s.phase === 'dead') {
      deaths++;
      if (deaths > lives) break;
      carry.stats = s.stats;
      s = createMission({ difficulty, seed: seed + deaths * 10, checkpoint: s.checkpoint, carry });
      drive = createAutopilot(pilot);
    }
  }
  return { s, heard, stages, deaths, met };
}

// The mission can be finished on every difficulty.
for (const difficulty of ['easy', 'normal']) {
  for (const seed of [1, 2, 3]) {
    const r = play({ difficulty, seed });
    assert(r.s.phase === 'won', `${difficulty} seed ${seed}: a steady player finishes, stopped in ${r.s.stage} (${r.s.cause || 'no time left'})`);
    assert(r.deaths <= (difficulty === 'easy' ? 1 : 7), `${difficulty} seed ${seed}: died ${r.deaths} times`);
    if (seed === 1) {
      const missing = Object.keys(LINES).filter((k) => !r.heard.has(k));
      assert(missing.length === 0, `${difficulty}: every story beat plays, missing ${missing.join(', ')}`);
      assert(Object.keys(ENEMIES).every((k) => r.met.has(k)), `${difficulty}: every kind of machine turns up, met ${[...r.met].join(', ')}`);
      assert(new Set(r.stages).size === Object.keys(OBJECTIVES).length, `${difficulty}: every objective comes up`);
    }
  }
}
assert(play({ difficulty: 'hard', pilot: {} }).s.phase === 'won', 'hard can be finished by a sharp player');

// Every checkpoint is a fair place to restart, even with nothing carried over.
CHECKPOINTS.forEach((c, i) => {
  const r = play({ checkpoint: i, difficulty: 'easy', seed: 5 });
  assert(r.s.phase === 'won', `the mission can be finished from "${c.name}", stopped in ${r.s.stage}`);
  const s = createMission({ checkpoint: i });
  assert(s.stage === c.stage && !LEVEL.solid[cellAt(c.x, c.z)], `"${c.name}" starts on open floor in its own chapter`);
});

// Same seed and inputs, same game.
const a = play({ seed: 4 }).s;
const b = play({ seed: 4 }).s;
assert(a.stats.time === b.stats.time && a.stats.shots === b.stats.shots && a.player.hp === b.player.hp, 'a seed replays the same');

// A new player has something to shoot within seconds and is not punished for looking around.
const fresh = createMission();
assert(aimTarget(fresh, 0.1)?.ref === fresh.enemies[0], 'the first machine is already in front of the crosshair');
for (let i = 0; i < 5 / STEP; i++) step(fresh, STEP, idle(fresh));
assert(fresh.player.hp > 80, `standing still for five seconds is survivable, health ${fresh.player.hp}`);
for (let i = 0; i < 120 / STEP && fresh.phase === 'play'; i++) step(fresh, STEP, idle(fresh));
assert(fresh.phase === 'dead', 'doing nothing does end badly');

// Everything placed in the level can be reached on foot.
const world = createWorld();
for (const o of world.obs) if (o.kind === 'door') openDoor(world, o);
const walk = flowField(world, 2.5, -1.6);
const reachable = (x, z) => {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (walk[cellAt(x + dx, z + dz)] !== 65535) return true;
  return false;
};
for (const p of [...ALL_PICKUPS, ...PEOPLE, ...world.obs.filter((o) => /point$/.test(o.kind))]) assert(reachable(p.x, p.z), `${p.id || p.kind} at ${p.x},${-p.z} can be reached`);
for (const kind of Object.keys(WEAPONS)) assert(kind === 'pistol' || ALL_PICKUPS.some((p) => p.kind === kind), `a ${kind} can be found`);
for (const [name, p] of Object.entries({ generator: POWER, telephone: PHONE, lift: LIFT })) assert(reachable(p.x, p.z), `the ${name} can be reached`);
assert(LEVEL.pickups.filter((p) => p.kind === 'tape').length === TAPES.length, 'one pickup per tape');
let holes = 0;
for (let i = 0; i < W * H; i++) if (!LEVEL.solid[i] && LEVEL.ceil[i] - LEVEL.floor[i] < 1.9) holes++;
assert(holes === 0, `${holes} cell(s) are too low to stand in`);

// Rays stop at walls, floors and closed doors.
assert(raycast(createWorld(), 2.5, 1.6, -28, 0, 0, -1, 50).ob?.id === 'guard', 'a closed door stops a bullet');
assert(Math.abs(raycast(world, 2.5, 1.6, -8, 1, 0, 0, 50).t - 2.5) < 1e-6, 'a wall is where the map says');
assert(raycast(world, 2.5, 1.6, -8, 0, -1, 0, 50).kind === 'floor', 'looking down hits the floor');

// Combat rules.
function arena(type, dist, opts = {}) {
  const s = createMission({ checkpoint: 2, difficulty: 'normal' });
  s.enemies = [];
  s.waves = [];
  s.stage = 'stores';
  s.flags.stores = true;
  s.waves = [{ left: -1, go() {} }];
  Object.assign(s.player, { x: 2.5, z: -45, y: -3, weapon: 'pistol' }, opts.player);
  const e = spawn(s, type, 2.5, 45 + dist, 'move');
  if (opts.enemy) Object.assign(e, opts.enemy);
  return { s, e };
}
function shoot(s, at) {
  const dx = at.x - s.player.x;
  const dy = at.y - s.player.y - 1.62;
  const dz = at.z - s.player.z;
  step(s, STEP, { mx: 0, mz: 0, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fire: true, ads: true });
}
const body = arena('hushman', 5);
shoot(body.s, { x: body.e.x, y: body.e.y + 1.2, z: body.e.z });
const head = arena('hushman', 5);
shoot(head.s, { x: head.e.x, y: head.e.y + 1.68, z: head.e.z });
assert(body.e.hp < body.e.max && head.e.hp < body.e.hp, 'a head shot hurts more than a body shot');
assert(head.e.state === 'flinch', 'a head shot staggers the machine');
const leg = arena('hushman', 5);
shoot(leg.s, { x: leg.e.x, y: leg.e.y + 0.4, z: leg.e.z });
assert(leg.e.slow > 0, 'a leg shot slows the machine');
const shut = arena('warden', 6, { enemy: { cool: 9 } });
shoot(shut.s, { x: shut.e.x, y: shut.e.y + 1.78, z: shut.e.z });
const open = arena('warden', 6, { enemy: { open: 1, state: 'vent' } });
shoot(open.s, { x: open.e.x, y: open.e.y + 1.78, z: open.e.z });
assert(open.e.max - open.e.hp > (shut.e.max - shut.e.hp) * 6, 'the Warden only really hurts through its open chest');
// Machines that stand idle in plain sight must react to a shot, and wake the room.
const calm = createMission({});
Object.assign(calm.player, { x: 2.5, z: -16.9 });
const sleeper = calm.enemies[2];
assert(sleeper.state === 'dormant', 'the guards wait until something happens');
shoot(calm, { x: sleeper.x, y: sleeper.y + 1.2, z: sleeper.z });
for (let i = 0; i < 3; i++) step(calm, STEP, idle(calm));
assert(sleeper.hp < sleeper.max, 'a shot hurts an idle guard');
assert(calm.stage === 'guard' && calm.enemies.every((e) => e.state !== 'dormant'), 'and wakes the others');

const mag = arena('hushman', 20);
mag.e.hp = 1e9;
for (let i = 0; i < 600; i++) step(mag.s, STEP, { ...idle(mag.s), fire: true });
assert(mag.s.stats.shots > WEAPONS.pistol.mag * 1.5, 'the pistol reloads itself and never runs dry');

// A shield stops bullets until it breaks. A shot from the side goes round it.
const front = arena('bulwark', 6);
front.e.yaw = Math.PI; // facing the player
front.e.state = 'move';
shoot(front.s, { x: front.e.x, y: front.e.y + 1.1, z: front.e.z });
assert(front.e.hp === front.e.max && front.e.shield < ENEMIES.bulwark.shield, 'a shield takes the bullet');
const side = arena('bulwark', 6);
side.e.yaw = Math.PI / 2;
side.e.state = 'move';
shoot(side.s, { x: side.e.x, y: side.e.y + 1.1, z: side.e.z });
assert(side.e.hp < side.e.max, 'a shot from the side goes round it');

// Two guns at a time: a third is only taken when asked for, and the old one stays on the floor.
const kit = arena('hushman', 60);
kit.s.enemies = [];
Object.assign(kit.s.player, { slots: ['pistol'], weapon: 'pistol' });
kit.s.pickups = ['smg', 'magnum'].map((kind, i) => ({ kind, x: 2.5, y: -2.65, z: -45, i, taken: false }));
step(kit.s, STEP, idle(kit.s));
assert(kit.s.player.slots.length === SLOTS && kit.s.player.weapon === 'smg', 'the second gun goes into the free slot');
for (let i = 0; i < 60; i++) step(kit.s, STEP, idle(kit.s));
assert(kit.s.offer?.kind === 'magnum' && !kit.s.player.slots.includes('magnum'), 'a third gun is offered, not forced on you');
step(kit.s, STEP, { ...idle(kit.s), take: true });
assert(kit.s.player.slots.join() === 'pistol,magnum' && kit.s.pickups.some((p) => p.kind === 'smg' && !p.taken), 'swapping leaves the old gun on the floor');
step(kit.s, STEP, { ...idle(kit.s), slot: 0 });
assert(kit.s.player.weapon === 'pistol', 'the first slot can be picked directly');
step(kit.s, STEP, { ...idle(kit.s), cycle: 1 });
assert(kit.s.player.weapon === 'magnum', 'and the other gun is one step away');
const kept = createMission({ checkpoint: 3, carry: carryFrom(kit.s) });
assert(kept.player.slots.join() === 'pistol,magnum' && kept.player.weapon === 'magnum', 'both guns survive a restart');

// Standing next to someone sets them free. They stay free after a restart, and leave.
const help = createMission({ checkpoint: 2 });
help.enemies = [];
const tomas = help.people.find((q) => q.id === 'tomas');
Object.assign(help.player, { x: tomas.x - 1, z: tomas.z, y: tomas.y, grenades: 0 });
for (let i = 0; i < 2 / STEP; i++) step(help, STEP, idle(help));
assert(help.freed.includes('tomas') && help.player.grenades === 2, 'a freed person hands over what they have');
assert(!createMission({ checkpoint: 2, carry: carryFrom(help) }).people.some((q) => q.id === 'tomas'), 'and is not tied up again after a restart');
Object.assign(help.player, { x: 2.5, z: -84 });
for (let i = 0; i < 12 / STEP && help.people.includes(tomas); i++) step(help, STEP, idle(help));
assert(!help.people.includes(tomas), 'and finds the way out');

// Supply points.
const med = createMission({ checkpoint: 3 });
const kitBox = med.points.find((q) => q.kind === 'med' && Math.abs(q.z + 96.6) < 1);
Object.assign(med.player, { x: kitBox.x, z: kitBox.z, hp: 20 });
for (let i = 0; i < 3 / STEP; i++) step(med, STEP, idle(med));
assert(med.player.hp > 80, `a first aid point heals, health ${med.player.hp}`);
const lockerRun = createMission({ checkpoint: 4 });
const locker = lockerRun.points.filter((q) => q.kind === 'ammo').sort((p, q) => Math.abs(p.z + 119) - Math.abs(q.z + 119))[0];
Object.assign(lockerRun.player, { x: locker.x, z: locker.z });
lockerRun.player.res.smg = 0;
for (let i = 0; i < 1 / STEP; i++) step(lockerRun, STEP, idle(lockerRun));
assert(lockerRun.player.res.smg > 0, 'an ammunition locker fills your guns');

const chain = createWorld();
const barrels = chain.obs.filter((o) => o.kind === 'barrel');
const pair = barrels.find((o) => barrels.some((q) => q !== o && Math.hypot(q.x - o.x, q.z - o.z) < 1.2));
assert(pair, 'two fuel drums stand close enough to chain');
const stack = createMission({ checkpoint: 2 });
const top = stack.world.obs.find((o) => o.kind === 'crate' && o.lift && o.z < -70);
const under = stack.world.obs.find((o) => o.kind === 'crate' && !o.lift && Math.abs(o.x - top.x) < 0.5 && Math.abs(o.z - top.z) < 0.5);
removeObstacle(stack.world, under);
assert(!under.alive && top.alive, 'crates are separate objects');

// Failure states and scoring.
const late = createMission({ checkpoint: 6 });
for (let i = 0; i < (DIFFICULTIES.normal.escape + 1) / STEP && late.phase === 'play'; i++) step(late, STEP, idle(late));
assert(late.phase === 'dead' && late.cause === 'buried', 'missing the lift buries you');
const quick = rankFor({ time: 300, shots: 100, hits: 60, deaths: 0 }, 'normal');
const slow = rankFor({ time: 1200, shots: 400, hits: 60, deaths: 9 }, 'normal');
assert(quick.score > slow.score && 'SABC'.indexOf(quick.rank) < 'SABC'.indexOf(slow.rank), 'fast, accurate runs rank higher');

// Subtitles have to fit a phone.
for (const [key, lines] of Object.entries(LINES)) for (const [, text] of lines) assert(text.length <= 100, `"${key}" has a line of ${text.length} characters`);

const said = [...Object.values(RESCUES.call), ...RESCUES.careful, ...PEOPLE.flatMap((p) => RESCUES[p.id].map(([, text]) => text)), ...RESCUES.first.map(([, text]) => text), ...[1, 2, 3, 4, 5].map((n) => RESCUES.out(n, PEOPLE.length))];
for (const text of said) assert(text.length <= 100, `a rescue line has ${text.length} characters: ${text}`);
assert(PEOPLE.every((p) => RESCUES.call[p.id]), 'everyone who is tied up calls for help');

// The baked light must belong to this level. Windows checkouts may use CRLF, so hash without it.
const stamp = new URL('../games/bunker-varnholt/src/lightmap.json', import.meta.url);
if (existsSync(stamp)) {
  const hash = createHash('sha256').update(readFileSync(new URL('../games/bunker-varnholt/src/sim/level.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n')).digest('hex').slice(0, 16);
  assert(JSON.parse(readFileSync(stamp, 'utf8')).level === hash, 'the lightmap is out of date: run "npm run bake" in games/bunker-varnholt');
}

assert(!unplaced.size, `events with a missing position: ${[...unplaced].join(', ')}`);

if (failed) {
  console.error(`✖ bunker varnholt: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('✔ bunker varnholt behaviour checks passed');
