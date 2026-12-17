// Behaviour checks for Aurora Sled's physics, pickups and upgrade economy.
import {
  STEP, UPGRADES, PERFECT_LAUNCH, createRun, step, autopilot, groundAt, createTerrain, extendTerrain,
  createProfile, normalizeProfile, upgradeCost, buyUpgrade, finishRun, runPayout, aimPower,
} from '../games/aurora-sled/sim.mjs';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    failed++;
  }
}

function play(seed, policy, levels = {}, limit = 600) {
  const run = createRun(seed, levels);
  const counts = {};
  while (run.phase !== 'over' && run.time < limit) {
    step(run, STEP, policy(run));
    for (const e of run.events) counts[e.type] = (counts[e.type] || 0) + 1;
    run.events.length = 0;
  }
  return { run, counts };
}
const launchOnly = (r) => (r.phase === 'aim' ? autopilot(r) : { hold: false, press: false });
const holdAlways = (r) => (r.phase === 'aim' ? autopilot(r) : { hold: true, press: false });
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const seeds = [1, 2, 3, 4, 5, 6];

// Terrain: continuous, slope matches the height, the same seed rebuilds the same hills.
const t = createTerrain(7);
extendTerrain(t, 5000);
let worstJump = 0;
let worstSlope = 0;
for (let x = -100; x < 5000; x += 0.37) {
  const a = groundAt(t, x);
  const b = groundAt(t, x + 0.01);
  worstJump = Math.max(worstJump, Math.abs(b.y - a.y));
  worstSlope = Math.max(worstSlope, Math.abs((b.y - a.y) / 0.01 - a.slope));
}
assert(worstJump < 0.05, 'terrain has no steps, worst ' + worstJump);
assert(worstSlope < 0.05, 'slope matches height, worst error ' + worstSlope);
const t2 = createTerrain(7);
extendTerrain(t2, 5000);
assert(t2.keys.length === t.keys.length && t2.keys.every((k, i) => k.x === t.keys[i].x && k.y === t.keys[i].y), 'a seed rebuilds the same hills');
const spread = seeds.map((s) => {
  const ts = createTerrain(s);
  extendTerrain(ts, 5000);
  return ts;
});
assert(spread.every((ts) => ts.coins.length > 150), 'every course has plenty of fish');
assert(mean(spread.map((ts) => ts.rocks.length)) > 5 && mean(spread.map((ts) => ts.rings.length)) > 5, 'rocks and boost rings show up on a typical course');
assert(t.rocks.every((r) => r.x > 300), 'no rocks in the first 300 m');
assert(t.coins.every((c) => c.y > groundAt(t, c.x).y), 'fish float above the snow');

// Launch: power swings between 0 and 1, the perfect window exists and pays.
let lo = 1;
let hi = 0;
let perfectTime = 0;
for (let s = 0; s < 3; s += STEP) {
  const p = aimPower(s);
  lo = Math.min(lo, p);
  hi = Math.max(hi, p);
  if (p >= PERFECT_LAUNCH) perfectTime += STEP;
}
assert(lo < 0.01 && hi > 0.99, 'aim power covers the full range');
assert(perfectTime > 0.35, 'perfect window is at least ~0.1 s per swing, got ' + perfectTime.toFixed(2) + ' s over 3 s');
const weak = createRun(1, {});
step(weak, STEP, { hold: true, press: true });
const strong = createRun(1, {});
while (strong.power < 0.97) step(strong, STEP, { hold: false, press: false });
step(strong, STEP, { hold: true, press: true });
assert(strong.phase === 'ride' && weak.phase === 'ride', 'a press launches');
assert(Math.hypot(strong.vx, strong.vy) > Math.hypot(weak.vx, weak.vy) * 1.8, 'a full pull launches much faster than a limp one');

// Skill: the intended technique clearly beats holding forever, which beats never holding.
const skilled = seeds.map((s) => play(s, autopilot));
const lazy = seeds.map((s) => play(s, holdAlways));
const idle = seeds.map((s) => play(s, launchOnly));
const dist = (rs) => mean(rs.map((r) => r.run.distance));
assert(dist(skilled) > dist(lazy) * 1.6, `diving well beats holding forever: ${dist(skilled).toFixed(0)} vs ${dist(lazy).toFixed(0)}`);
assert(dist(lazy) > dist(idle), `holding beats never holding: ${dist(lazy).toFixed(0)} vs ${dist(idle).toFixed(0)}`);
assert(skilled.every((r) => r.run.phase === 'over' && r.run.time < 300), 'the avalanche ends even a perfect run within five minutes');
assert(idle.every((r) => r.run.time > 6), 'a player who never holds still gets a few seconds of play');
assert(skilled.every((r) => (r.counts.perfect || 0) >= 2 && (r.counts.coin || 0) >= 20), 'good runs land perfects and pick up fish');
assert(skilled.some((r) => r.counts.rush), 'a perfect streak triggers a rush');
assert(skilled.every((r) => r.counts.biome >= 2), 'good runs reach a new biome');

// Upgrades make runs longer.
const maxed = { sling: 12, wax: 12, wings: 12, magnet: 10 };
const upgraded = seeds.map((s) => play(s, autopilot, maxed));
assert(dist(upgraded) > dist(skilled) * 1.25, `upgrades pay off: ${dist(upgraded).toFixed(0)} vs ${dist(skilled).toFixed(0)}`);
const mid = seeds.map((s) => play(s, autopilot, { sling: 5, wax: 5, wings: 5, magnet: 5 }));
assert(dist(mid) > dist(skilled) && dist(upgraded) > dist(mid), 'each tier of upgrades goes further');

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
const firstRun = idle[0].run;
assert(runPayout(firstRun) >= Math.min(...UPGRADES.map((u) => upgradeCost(u.id, 0))) * 0.5, 'even a weak first run gets close to a first upgrade');
const prof = createProfile();
assert(!buyUpgrade(prof, 'sling'), 'cannot buy with an empty bank');
const result = finishRun(prof, skilled[0].run, 123);
assert(result.newBest && prof.best === Math.floor(skilled[0].run.distance), 'a first run sets the best');
assert(prof.bank === runPayout(skilled[0].run), 'payout lands in the bank');
const before = prof.bank;
assert(buyUpgrade(prof, 'sling') && prof.levels.sling === 1 && prof.bank === before - upgradeCost('sling', 0), 'buying spends the bank and raises the level');
assert(!finishRun(prof, idle[0].run, 124).newBest, 'a shorter run is not a new best');
assert(prof.history.length === 2 && prof.history[0].at === 124, 'history keeps the latest run first');
const roundTrip = normalizeProfile(JSON.parse(JSON.stringify(prof)));
assert(JSON.stringify(roundTrip) === JSON.stringify(prof), 'a saved profile loads back unchanged');
const junk = normalizeProfile({ bank: -5, best: 'x', levels: { sling: 99, wax: -1 }, history: [null, { distance: 'a' }] });
assert(junk.bank === 0 && junk.best === 0 && junk.levels.sling === 12 && junk.levels.wax === 0 && junk.history.length === 0, 'a corrupt profile is cleaned up');
assert(JSON.stringify(normalizeProfile(null)) === JSON.stringify(createProfile()), 'a missing profile starts fresh');

if (failed) {
  console.error(`✖ aurora sled: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('✔ aurora sled behaviour checks passed');
