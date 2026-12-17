// Behaviour checks for Aurora Sled's runner rules, obstacles, power-ups and economy.
import {
  STEP, UPGRADES, CHARACTERS, DIFFICULTIES, HAZARDS, JUMP_V, GRAVITY, STAND_H, SLIDE_H,
  createRun, step, autopilot, groundAt, gapAt, createTerrain, extendTerrain, speedAt, statsFor,
  createProfile, normalizeProfile, upgradeCost, buyUpgrade, chooseCharacter, finishRun, runPayout,
} from '../games/aurora-sled/sim.mjs';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    failed++;
  }
}

const idle = () => ({ jump: false, slide: false });
function play(seed, policy, opts = {}, limit = 300) {
  const run = createRun(seed, opts);
  const counts = {};
  while (run.phase === 'ride' && run.time < limit) {
    step(run, STEP, policy(run));
    for (const e of run.events) {
      counts[e.type] = (counts[e.type] || 0) + 1;
      if (e.kind) counts[e.type + ':' + e.kind] = (counts[e.type + ':' + e.kind] || 0) + 1;
    }
    run.events.length = 0;
  }
  return { run, counts };
}
// A player who reacts like the autopilot but about 80 ms late and never slams in mid-air.
function late(delay = 10) {
  const queue = [];
  return (r) => {
    const want = autopilot(r);
    if (!r.grounded) want.slide = false;
    queue.push(want);
    return queue.length > delay ? queue.shift() : idle();
  };
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const dist = (rs) => mean(rs.map((r) => r.run.distance));

// Terrain: smooth, gentle enough that a jump clears the same height anywhere, and seeded.
const t = createTerrain(7);
extendTerrain(t, 6000);
let worstJump = 0;
let worstSlope = 0;
let steepest = 0;
for (let x = -100; x < 6000; x += 0.37) {
  const a = groundAt(t, x);
  const b = groundAt(t, x + 0.01);
  worstJump = Math.max(worstJump, Math.abs(b.y - a.y));
  worstSlope = Math.max(worstSlope, Math.abs((b.y - a.y) / 0.01 - a.slope));
  steepest = Math.max(steepest, a.slope);
}
assert(worstJump < 0.05, 'terrain has no steps, worst ' + worstJump);
assert(worstSlope < 0.05, 'slope matches height, worst error ' + worstSlope);
assert(steepest < 0.1, 'no uphill is steep enough to eat a jump, steepest ' + steepest.toFixed(3));
const t2 = createTerrain(7);
extendTerrain(t2, 6000);
assert(JSON.stringify(t2.hazards) === JSON.stringify(t.hazards) && JSON.stringify(t2.gaps) === JSON.stringify(t.gaps), 'a seed rebuilds the same course');

const courses = seeds.map((s) => {
  const ts = createTerrain(s);
  extendTerrain(ts, 6000);
  return ts;
});
const kinds = new Set(courses.flatMap((ts) => ts.hazards.map((h) => h.kind)));
for (const k of Object.keys(HAZARDS)) assert(kinds.has(k), `${k} obstacles appear`);
const items = new Set(courses.flatMap((ts) => ts.items.map((h) => h.kind)));
for (const k of ['magnet', 'shield', 'wings', 'cocoa']) assert(items.has(k), `${k} power-ups appear`);
assert(courses.every((ts) => ts.gaps.length > 3 && ts.coins.some((c) => c.gold)), 'every course has crevasses and golden fish');
assert(courses.every((ts) => ts.hazards.every((h) => h.x > 60) && ts.gaps.every((g) => g.x0 > 300)), 'the opening stretch is clear');
assert(courses.every((ts) => !ts.hazards.some((h) => h.kind === 'wall' && h.x < 1400)), 'ice walls only show up once you are warmed up');
assert(courses.every((ts) => ts.gaps.every((g) => g.x1 - g.x0 < speedAt(DIFFICULTIES.easy, g.x0) * ((2 * JUMP_V) / GRAVITY) - 1.5)), 'every crevasse can be jumped even on Easy');
assert(courses.every((ts) => ts.coins.every((c) => c.y > groundAt(ts, c.x).y)), 'fish float above the snow');

// Obstacle sizes match the moves: low ones need a jump, high ones a slide, walls a double jump.
const apex = (JUMP_V * JUMP_V) / (2 * GRAVITY);
const apex2 = apex + (statsFor({}).doubleV ** 2) / (2 * GRAVITY);
for (const [k, h] of Object.entries(HAZARDS)) {
  if (h.yb > 0) assert(h.yb > SLIDE_H && h.yb < STAND_H, `${k} can be slid under but not run under`);
  else if (h.effect === 'crash') assert(h.yt > apex && h.yt < apex2 - 0.8, `${k} needs a double jump`);
  else assert(h.yt < apex - 0.8, `${k} can be cleared with one jump`);
}

// Skill: the intended play survives far longer than a late player, who beats doing nothing.
for (const d of Object.keys(DIFFICULTIES)) {
  const good = seeds.map((s) => play(s, autopilot, { difficulty: d }));
  const human = seeds.map((s) => play(s, late(), { difficulty: d }));
  const none = seeds.map((s) => play(s, idle, { difficulty: d }));
  assert(dist(good) > dist(human) * 1.8, `${d}: good play goes much further: ${dist(good).toFixed(0)} vs ${dist(human).toFixed(0)}`);
  assert(dist(human) > dist(none) * 5, `${d}: reacting beats doing nothing: ${dist(human).toFixed(0)} vs ${dist(none).toFixed(0)}`);
  const minutes = mean(human.map((r) => r.run.time)) / 60;
  assert(minutes > 1 && minutes < 3, `${d}: a typical run lasts one to three minutes, got ${minutes.toFixed(1)}`);
  assert(none.every((r) => r.run.phase === 'over' && r.run.time < 20), `${d}: idling ends the run quickly`);
  assert(none.every((r) => r.run.time > 4), `${d}: even idling gives a few seconds before the first obstacle`);
  assert(good.every((r) => (r.counts.jump || 0) > 20 && (r.counts.slide || 0) > 5 && (r.counts.coin || 0) > 50), `${d}: good runs jump, slide and collect`);
  assert(good.some((r) => r.counts.double) && good.some((r) => r.counts.item), `${d}: good runs double jump and grab power-ups`);
}
const runOf = (d) => mean(seeds.map((s) => play(s, late(), { difficulty: d }).run.time));
assert(runOf('easy') > runOf('hard'), 'Easy runs last longer than Hard ones');

// Moves and power-ups do what they say, staged on flat ground with nothing else around.
function staged(setup, inputs = [], frames = 1) {
  const r = createRun(3, {});
  r.x = 120;
  r.y = groundAt(r.terrain, 120).y;
  for (const k of ['coins', 'items', 'hazards', 'gaps']) r.terrain[k].length = 0;
  r.terrain.nextX = 1e9;
  setup(r);
  for (let i = 0; i < frames; i++) step(r, STEP, inputs[i] || idle());
  return r;
}
const g0 = (r, dx = 0) => groundAt(r.terrain, r.x + dx).y;
let r1 = staged((r) => r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'rock', hit: false }));
assert(r1.events.some((e) => e.type === 'bonk') && r1.slow < 1 && r1.lastStumble === r1.time, 'tripping slows you and brings the avalanche close');
r1 = staged((r) => { r.lastStumble = r.time - 1; r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'log', hit: false }); });
assert(r1.phase === 'over' && /tripped again/.test(r1.cause), 'tripping again while the avalanche is close ends the run');
r1 = staged((r) => { r.lastStumble = r.time - 30; r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'log', hit: false }); });
assert(r1.phase === 'ride', 'once the avalanche falls back, a trip is forgiven');
r1 = staged((r) => r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'wall', hit: false }));
assert(r1.phase === 'over' && /wall/.test(r1.cause), 'running into an ice wall ends the run');
r1 = staged((r) => { r.shield = true; r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'wall', hit: false }); });
assert(r1.phase === 'ride' && !r1.shield && r1.events.some((e) => e.type === 'block'), 'a shield absorbs even a wall');
r1 = staged((r) => r.terrain.hazards.push({ x: r.x + 0.3, y: g0(r, 0.3), kind: 'bird', hit: false }), [{ jump: false, slide: true }]);
assert(r1.slide > 0 && r1.phase === 'ride' && !r1.events.some((e) => e.type === 'bonk'), 'sliding ducks under a skua');
r1 = staged(() => {}, [{ jump: true, slide: false }], 30);
assert(!r1.grounded && r1.y - g0(r1) > 2, 'a jump gets you off the snow');
r1 = staged(() => {}, Object.assign([], { 0: { jump: true, slide: false }, 25: { jump: true, slide: false } }), 60);
assert(r1.jumps === 2 && r1.y - g0(r1) > apex, 'a double jump climbs past a single jump');
r1 = staged(() => {}, Object.assign([], { 0: { jump: true, slide: false }, 10: { jump: false, slide: true } }), 40);
assert(r1.grounded && r1.slide > 0, 'pressing down in the air slams you into a slide');
r1 = staged((r) => r.terrain.gaps.push({ x0: r.x + 0.2, x1: r.x + 6 }), [], 60);
assert(r1.phase === 'over' && /crevasse/.test(r1.cause), 'running into a crevasse ends the run');
r1 = staged((r) => r.terrain.gaps.push({ x0: r.x + 2, x1: r.x + 7 }), [{ jump: true, slide: false }], 90);
assert(r1.phase === 'ride' && r1.grounded, 'jumping a crevasse lands safely on the far side');
r1 = staged((r) => r.terrain.items.push({ x: r.x + 0.3, y: g0(r, 0.3) + 1, kind: 'wings', taken: false }), [], 120);
assert(r1.wings > 0 && r1.y - g0(r1) > 5 && r1.terrain.coins.length > 5, 'Aurora wings lift you into a trail of fish');
r1 = staged((r) => { r.cocoa = 3; r.terrain.coins.push({ x: r.x + 0.2, y: g0(r, 0.2) + 0.8, taken: false, gold: true }); });
assert(r1.coins === 10, 'hot cocoa doubles fish and golden fish are worth 5');
r1 = staged((r) => { r.magnet = 3; r.terrain.coins.push({ x: r.x + 4, y: g0(r, 4) + 3, taken: false, gold: false }); });
assert(r1.coins === 1, 'a magnet pulls in fish from metres away');

// Upgrades and characters change the numbers they promise.
const maxed = Object.fromEntries(UPGRADES.map((u) => [u.id, u.max]));
const base = statsFor({});
const top = statsFor(maxed);
assert(top.magnetTime > base.magnetTime && top.wingsTime > base.wingsTime && top.cocoaTime > base.cocoaTime && top.luck > base.luck, 'every upgrade improves its power-up');
assert(statsFor({}, 'nova').doubleV > base.doubleV && statsFor({}, 'ember').magnetReach > base.magnetReach && statsFor({}, 'bruno').startShield, 'each character has its perk');
assert(createRun(1, { character: 'bruno' }).shield && !createRun(1, {}).shield, 'Bruno starts with a shield');
const luckyItems = createTerrain(9, 'normal', top.luck);
const plainItems = createTerrain(9, 'normal', 1);
extendTerrain(luckyItems, 20000);
extendTerrain(plainItems, 20000);
assert(luckyItems.items.length > plainItems.items.length, 'the lucky scarf brings more power-ups');

// Economy and profile storage.
for (const u of UPGRADES) {
  let prev = 0;
  for (let l = 0; l < u.max; l++) {
    const c = upgradeCost(u.id, l);
    assert(c > prev, `${u.id} level ${l + 1} costs more than the last`);
    prev = c;
  }
  assert(upgradeCost(u.id, u.max) === Infinity, `${u.id} stops at its max`);
}
assert(CHARACTERS.every((c, i) => i === 0 ? c.cost === 0 : c.cost > CHARACTERS[i - 1].cost), 'characters get pricier down the list and the first is free');
const typical = seeds.map((s) => runPayout(play(s, late(), { difficulty: 'normal' }).run));
assert(mean(typical) > upgradeCost('magnet', 0) * 3, 'a typical run buys a few early upgrades');
assert(mean(typical) * 8 > CHARACTERS[CHARACTERS.length - 1].cost, 'the priciest character takes only a handful of runs');
const prof = createProfile();
assert(!buyUpgrade(prof, 'magnet') && !chooseCharacter(prof, 'nova'), 'cannot buy with an empty bank');
const sample = play(1, autopilot, { difficulty: 'hard' }, 60).run;
const result = finishRun(prof, sample, 123);
assert(result.newBest && prof.best.hard === Math.floor(sample.distance) && prof.best.normal === 0, 'bests are kept per difficulty');
assert(prof.bank === runPayout(sample) && runPayout(sample) > sample.coins, 'payout lands in the bank, boosted on Hard');
prof.bank = 5000;
assert(chooseCharacter(prof, 'nova') && prof.char === 'nova' && prof.chars.includes('nova') && prof.bank === 5000 - 400, 'buying a character spends fish and picks it');
const left = prof.bank;
assert(chooseCharacter(prof, 'pip') && prof.bank === left && prof.char === 'pip', 'switching to an owned character is free');
assert(buyUpgrade(prof, 'magnet') && prof.levels.magnet === 1, 'buying an upgrade raises its level');
const roundTrip = normalizeProfile(JSON.parse(JSON.stringify(prof)));
assert(JSON.stringify(roundTrip) === JSON.stringify(prof), 'a saved profile loads back unchanged');
const legacy = normalizeProfile({ bank: 300, best: 900, runs: 4, levels: { sling: 5, wax: 2, magnet: 3 } });
assert(legacy.bank === 300 && legacy.best.normal === 900 && legacy.levels.magnet === 3 && !('sling' in legacy.levels), 'a profile from the first version carries over its fish and best');
const junk = normalizeProfile({ bank: -5, best: { hard: 'x' }, levels: { magnet: 99 }, chars: ['nope', 'ember'], char: 'nope', difficulty: 'insane', history: [null] });
assert(junk.bank === 0 && junk.best.hard === 0 && junk.levels.magnet === 8 && junk.chars.join() === 'pip,ember' && junk.char === 'pip' && junk.difficulty === 'normal' && junk.history.length === 0, 'a corrupt profile is cleaned up');
assert(JSON.stringify(normalizeProfile(null)) === JSON.stringify(createProfile()), 'a missing profile starts fresh');
assert(gapAt(t, -50) === null, 'no crevasse behind the start');

if (failed) {
  console.error(`✖ aurora sled: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('✔ aurora sled behaviour checks passed');
