// Behaviour checks for Sling Puck's physics, bots, match flow and records.
import {
  W, H, MID, WALL, R, GAP, GAP_MAX, BUZZER, REST_Y, MAX_PULL, STEP, PUCKS, ROUNDS_TO_WIN, STAGES, SCOPE_MAX, PROBLEMS, MUG_R,
  createMatch, step, grab, drag, release, pullOf, local, countOn, normalizeProfile, recordMatch,
  createHost, hostReceive, hostStep, hostSnapshot, createGuest, guestMove, guestMessage, guestStep, guestReceive,
} from '../games/sling-puck/sim.mjs';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    failed++;
  }
}
const run = (m, seconds, each) => {
  for (let i = 0; i < seconds / STEP; i++) { step(m); if (each) each(m); }
};
// A match in play with only the given pucks, in seat 0's coordinates.
function staged(pucks) {
  const m = createMatch({ bots: [null, null] });
  while (m.phase !== 'play') step(m);
  m.mugs = [];
  const spare = { ...m.pucks.find((p) => p.side === 1), kind: 'replyall', r: R, x: 8, y: 20 };
  m.pucks = pucks.map((p, id) => ({ ...spare, id, vx: 0, vy: 0, side: 0, ...p })).concat({ ...spare, id: 99 });
  m.events.length = 0;
  return m;
}
// Pull a puck back along the line from the gap's centre through (gx, band) and let go.
function shoot(m, seat, gx, power = 1, aimX = W / 2) {
  const p = m.held[seat];
  const a = Math.atan2(aimX - gx, REST_Y - MID);
  const via = local(seat, gx, REST_Y - 0.1);
  const to = local(seat, gx - Math.sin(a) * MAX_PULL * power, REST_Y + Math.cos(a) * MAX_PULL * power);
  drag(m, seat, via.x, via.y);
  run(m, 0.4);
  drag(m, seat, to.x, to.y);
  run(m, 0.4);
  release(m, seat);
  return p;
}

// Slinging
for (const gx of [25, 35, 50, 65, 75]) {
  const m = staged([{ x: gx, y: 120 }, { x: 8, y: 100 }]);
  grab(m, 0, gx, 120);
  const p = shoot(m, 0, gx);
  run(m, 1.5);
  assert(p.side === 1, `a full pull aimed at the gap from x=${gx} goes through`);
}
let m = staged([{ x: 50, y: 120 }, { x: 8, y: 100 }]);
grab(m, 0, 50, 120);
let p = shoot(m, 0, 50, 0.2);
run(m, 2);
assert(p.side === 0 && m.shots[0] === 1, 'a weak pull does not reach the other side');
m = staged([{ x: 50, y: 120 }]);
grab(m, 0, 50, 120);
drag(m, 0, 60, 125);
run(m, 0.3);
release(m, 0);
assert(m.shots[0] === 0 && m.pucks[0].vy === 0 && Math.abs(m.pucks[0].x - 60) < 0.1, 'letting go in front of the band just puts the puck down');
m = staged([{ x: 50, y: 120 }]);
grab(m, 0, 50, 120);
drag(m, 0, 50, 160);
run(m, 0.3);
release(m, 0, true);
run(m, 2);
assert(m.shots[0] === 0 && m.pucks[0].side === 0, 'a cancelled pull does not shoot');
m = staged([{ x: 50, y: 120 }]);
grab(m, 0, 50, 120);
drag(m, 0, 50, 500);
run(m, 0.5);
assert(pullOf(m, 0).len <= MAX_PULL + 1e-6 && m.pucks[0].y <= H - R, 'a pull stops at its limit');
drag(m, 0, 50, 10);
run(m, 1);
assert(m.pucks[0].y >= MID + WALL / 2 + R - 1e-6 && m.pucks[0].side === 0, 'a puck cannot be carried through the gap');
m = staged([{ x: 50, y: 120 }, { x: 50, y: 100 }]);
grab(m, 0, 50, 120);
drag(m, 0, 50, 60);
run(m, 1.5);
assert(m.pucks[1].side === 0 || Math.abs(m.pucks[1].vy) < 60, 'a held puck cannot bat another one hard');
assert(grab(staged([{ x: 50, y: 120 }]), 1, 50, 120) === null, 'you cannot grab a puck on the other side');

// Both seats play the same: a mirrored shot ends in the mirrored place.
const a = staged([{ x: 40, y: 125 }, { x: 8, y: 100 }]);
const b = createMatch({ bots: [null, null] });
while (b.phase !== 'play') step(b);
b.mugs = [];
b.pucks = a.pucks.map((q) => ({ ...q, x: W - q.x, y: H - q.y, side: 1 - q.side }));
grab(a, 0, 40, 125);
grab(b, 1, 60, H - 125);
const pa = shoot(a, 0, 40, 0.9);
const pb = shoot(b, 1, 40, 0.9);
run(a, 1);
run(b, 1);
assert(pa.side === 1 && pb.side === 0 && Math.hypot(pa.x - (W - pb.x), pa.y - (H - pb.y)) < 1e-6, 'both seats get identical physics');

// Long bot matches never lose a puck, push one out of the table or let one through the divider.
let strayed = 0;
let leaked = 0;
for (let seed = 1; seed <= 12; seed++) {
  const long = createMatch({ seed, bots: ['hard', 'normal'], stage: seed % 3 });
  run(long, 60, (x) => {
    if (x.pucks.length !== PUCKS * 2 || countOn(x, 0) + countOn(x, 1) !== PUCKS * 2) strayed++;
    for (const q of x.pucks) if (!(q.x >= q.r - 1e-6 && q.x <= W - q.r + 1e-6 && q.y >= q.r - 1e-6 && q.y <= H - q.r + 1e-6)) strayed++;
    for (const e of x.events) if (e.type === 'through' && Math.abs(e.x - x.gapX) > x.gap / 2 + 0.2) leaked++;
    x.events.length = 0;
  });
}
assert(strayed === 0, `pucks stay on the table, ${strayed} strays`);
assert(leaked === 0, `pucks only cross through the gap, ${leaked} leaks`);

// Match flow, bot strength and pacing
function playOut(seed, bots, limit = 600) {
  const x = createMatch({ seed, bots, stage: seed % 3 });
  const rounds = [];
  while (x.phase !== 'over' && x.time < limit) {
    step(x);
    for (const e of x.events) if (e.type === 'round') rounds.push(e.time);
    x.events.length = 0;
  }
  return { x, rounds };
}
const again = [playOut(5, ['normal', 'hard']), playOut(5, ['normal', 'hard'])].map((r) => JSON.stringify([r.x.score, r.x.time, r.x.pucks]));
assert(again[0] === again[1], 'a seed replays the same match');
const N = 40;
const stats = {};
for (const [lo, hi] of [['easy', 'normal'], ['normal', 'hard'], ['hard', 'hard']]) {
  const games = Array.from({ length: N }, (_, i) => playOut(i + 1, i % 2 ? [lo, hi] : [hi, lo]));
  const hiWins = games.filter((g, i) => g.x.winner === (i % 2 ? 1 : 0)).length / N;
  const times = games.flatMap((g) => g.rounds).sort((s, t) => s - t);
  const shots = games.reduce((n, g) => n + g.x.shots[0] + g.x.shots[1], 0);
  const through = games.reduce((n, g) => n + g.x.through[0] + g.x.through[1], 0);
  stats[`${lo}-${hi}`] = { hiWins, median: times[times.length >> 1], longest: times[times.length - 1], accuracy: through / shots };
  assert(times[times.length - 1] < BUZZER + 30, `${lo} against ${hi}: no round drags on past the buzzer, longest ${times[times.length - 1].toFixed(0)}s`);
  assert(games.every((g) => g.x.phase === 'over' && Math.max(...g.x.score) === ROUNDS_TO_WIN), `${lo} against ${hi} always finishes`);
}
if (process.argv.includes('--stats')) console.table(stats);
assert(stats['easy-normal'].hiWins > 0.7 && stats['normal-hard'].hiWins > 0.7, 'each bot level clearly beats the one below');
for (const k of ['easy-normal', 'hard-hard']) assert(stats[k].median > 10 && stats[k].median < 60, `${k} rounds are short but not instant, median ${stats[k].median.toFixed(1)}s`);
assert(playOut(3, [null, 'easy']).x.winner === 1, 'doing nothing loses, even to Easy');
m = createMatch({ bots: [null, null] });
run(m, BUZZER + 30);
assert(m.gap === GAP_MAX && m.gap > GAP, 'the gap opens up in a long round');

assert(m.phase === 'play' && m.events.some((e) => e.type === 'sudden'), 'a level round goes to sudden death at the buzzer');
m.pucks[0].y = 60;
step(m);
assert(m.roundWinner === 0 && m.fastest[0] === Infinity, 'then one puck through wins it, without counting as a clear');

// Problems with their own physics
const deal = createMatch({ seed: 9 });
const kindsOn = (seat) => deal.pucks.filter((q) => q.side === seat && PROBLEMS[q.kind].trait).map((q) => q.kind).join();
assert(kindsOn(0) === kindsOn(1) && kindsOn(0).split(',').length === 3, 'both desks start with the same three special problems');
assert(new Set(deal.pucks.map((q) => q.kind)).size === 9, 'ordinary problems do not repeat');
m = staged([{ x: 50, y: 120, kind: 'scope' }, { x: 8, y: 100 }]);
run(m, 30);
assert(m.pucks[0].r === SCOPE_MAX && 2 * SCOPE_MAX < GAP, 'scope creep grows, but still fits the gap');
grab(m, 0, 50, 120);
p = shoot(m, 0, 50);
run(m, 1);
assert(p.side === 1 && p.r < R + 0.2, 'passing scope creep on resets its size');
m = staged([{ x: 50, y: 60, side: 1, kind: 'deploy', armed: true }, { x: 62, y: 60, side: 1 }, { x: 95, y: 150 }]);
step(m);
assert(m.events.some((e) => e.type === 'blast') && m.pucks[1].vx > 80 && m.pucks[2].vx === 0 && !m.pucks[0].armed, 'a deploy blows nearby pucks away, once');
m = staged([{ x: 50, y: 120, kind: 'client' }, { x: 67, y: 120 }, { x: 8, y: 100 }]);
run(m, 3);
assert(m.pucks[1].x < 63 && m.pucks[2].x === 8, 'a clingy client drags only its neighbours in');
const knocked = (kind) => {
  const x = staged([{ x: 30, y: 110, vx: 150 }, { x: 45, y: 110, kind }]);
  run(x, 0.12);
  return x.pucks[1].vx;
};
assert(knocked('legacy') < knocked('replyall') * 0.75, 'legacy code is harder to shift');
const rolled = (kind) => {
  const x = staged([{ x: 20, y: 110, vx: 90, kind }]);
  run(x, 0.6);
  return x.pucks[0].x;
};
assert(rolled('call') > rolled('replyall') + 3, 'a quick call keeps going');
m = staged([{ x: 50, y: 110, vy: 150 }, { x: 54, y: 125 }]);
run(m, 0.3);
assert(m.pucks[1].vx > 0 && Math.abs(m.pucks[1].w) > 0.5, 'an off-centre hit sends a puck away spinning');
run(m, 5);
assert(Math.cos(m.pucks[1].a) > 0.99, 'and it settles the right way up');
m = staged([{ x: 50, y: 110, vx: -100 }]);
m.mugs = [{ x: 30, y: 110 }];
run(m, 0.4);
assert(m.pucks[0].vx > 60 && m.events.some((e) => e.type === 'mug'), 'a mug kicks pucks back');
m = staged([{ x: 20, y: 110, vx: 120 }]);
m.spills = [{ x: 40, y: 110, r: 12 }];
run(m, 2);
const dry = staged([{ x: 20, y: 110, vx: 120 }]);
run(dry, 2);
assert(m.pucks[0].x < dry.pucks[0].x - 5, 'spilt coffee slows pucks down');
m = createMatch({ bots: [null, null], stage: 2 });
const seen = [];
run(m, 12, (x) => seen.push(x.gapX));
assert(STAGES[2].sway > 0 && Math.max(...seen) > 65 && Math.min(...seen) < 35, 'the deadline moves both ways');
for (const s of STAGES) for (const [x] of s.mugs) assert(x - MUG_R > 2 * SCOPE_MAX && 100 - x - MUG_R > 2 * SCOPE_MAX, s.id + ' mugs leave room for any puck to pass');

for (const limit of [30, 180]) {
  const x = createMatch({ bots: [null, null], limit });
  let sudden = 0;
  run(x, limit + 5, () => { for (const e of x.events.splice(0)) if (e.type === 'sudden') sudden = x.roundTime; });
  assert(Math.abs(sudden - limit) < 0.1, `a ${limit}s round reaches its buzzer on time`);
}

// Online: a host and a guest on a slow, uneven network, both slinging.
for (const [delay, jitter] of [[1, 0], [6, 3], [18, 10]]) {
  const h = createHost(createMatch({ seed: 7, stage: 2, bots: ['hard', null], limit: 45 }));
  const g = createGuest();
  const wires = { up: [], down: [] };
  let wobble = 5;
  const post = (wire, now, msg) => {
    wobble = (wobble * 16807) % 2147483647;
    const at = Math.max(now + delay + (wobble % (jitter + 1)), wire.length ? wire[wire.length - 1].at : 0);
    wire.push({ at, msg: JSON.stringify(msg) });
  };
  const drain = (wire, now, fn) => { while (wire.length && wire[0].at <= now) fn(JSON.parse(wire.shift().msg)); };
  let gaps = 0;
  let worst = 0;
  let owed = 0;
  let instant = true;
  const told = [];
  let plan = [];
  let t = 0;
  for (; t < 120 * 200 && (g.m.phase !== 'over' || h.m.phase !== 'over'); t++) {
    drain(wires.up, t, (msg) => hostReceive(h, msg));
    hostStep(h);
    if (t % 6 === 0) post(wires.down, t, hostSnapshot(h));
    drain(wires.down, t, (msg) => {
      const events = guestReceive(g, msg);
      assert(events, 'the guest understands every snapshot');
      told.push(...(events || []));
      for (const p of g.m.pucks) { const d = Math.hypot(p.ox, p.oy); gaps++; worst += d; p.ox = p.oy = 0; }
    });
    if (g.fresh) continue;
    if (!plan.length && g.m.phase === 'play' && t % 90 === 0) {
      const mine = g.m.pucks.find((p) => p.side === 0 && Math.hypot(p.vx, p.vy) < 40 && p.y > MID + 12);
      if (mine) plan = [[0, 'grab', mine.id, 0], [25, 'drag', 50, REST_Y - 0.1], [55, 'drag', 50 + (t % 5) - 2, REST_Y + 22], [80, 'release', 0, 0]].map(([d, ...a]) => [t + d, ...a]);
    }
    while (plan.length && plan[0][0] <= t) {
      const [, action, x, y] = plan.shift();
      const shots = g.m.shots[0];
      const ready = g.m.held[0] && pullOf(g.m, 0);
      guestMove(g, action, x, y);
      if (action === 'grab' && !g.m.held[0]) plan = [];
      if (action === 'release' && ready && g.m.shots[0] !== shots + 1) instant = false;
    }
    if (t % 4 === 0) post(wires.up, t, guestMessage(g));
    for (owed += g.rate; owed >= 1; owed--) guestStep(g);
  }
  const lag = `with ${Math.round((delay / 120) * 1000)}ms each way`;
  assert(g.m.phase === 'over' && g.m.winner === 1 - h.m.winner, `${lag}: both screens agree who won`);
  assert(g.m.limit === 45, `${lag}: the guest plays with the host's round time`);
  assert(g.m.score[0] === h.m.score[1] && g.m.score[1] === h.m.score[0], `${lag}: both screens agree on the score`);
  assert(h.m.shots[1] > 5 && h.m.through[1] > 0, `${lag}: the guest can sling pucks through, ${h.m.shots[1]} shots`);
  assert(instant, `${lag}: the guest's shot leaves the band at once`);
  assert(told.filter((e) => e.type === 'round').length === h.m.round && told.filter((e) => e.type === 'over').length === 1, `${lag}: each round ends once`);
  assert(worst / gaps < 0.6, `${lag}: corrections stay small, average ${(worst / gaps).toFixed(2)}`);
  if (process.argv.includes('--stats')) console.log(`online ${lag}: average correction ${(worst / gaps).toFixed(3)}, guest shots ${h.m.shots[1]}, through ${h.m.through[1]}`);
}
{
  const h = createHost(createMatch({ bots: [null, null] }));
  const good = () => JSON.parse(JSON.stringify(hostSnapshot(h)));
  const g = createGuest();
  for (const bad of [null, 7, {}, { ...good(), p: [] }, { ...good(), f: 9 }, { ...good(), s: [['<b>', 0], [0, 0], [0, 0], [null, null]] }, { ...good(), e: [{ type: 'through', kind: 'nope' }] }]) {
    assert(guestReceive(g, bad) === null, 'a broken snapshot is ignored');
  }
  for (const bad of [null, {}, { k: 'x', i: [] }, { k: 1, i: [[1, 1, 'grab', NaN, 0], 'x', [1, 1, 'nope', 0, 0]] }]) hostReceive(h, bad);
  for (let i = 0; i < 600; i++) hostStep(h);
  assert(h.m.phase === 'play', 'broken messages do not stop the host');
}

// Records
const prof = normalizeProfile(null);
let res = recordMatch(prof, { winner: 0, fastest: [14.2, Infinity] }, 'normal');
assert(res.won && res.newFastest && prof.wins.normal === 1 && prof.streak === 1 && prof.fastest === 14.2, 'a win is recorded');
res = recordMatch(prof, { winner: 1, fastest: [20, 15] }, 'normal');
assert(!res.won && !res.newFastest && prof.streak === 0 && prof.bestStreak === 1 && prof.games === 2, 'a loss resets the streak but keeps the bests');
assert(JSON.stringify(normalizeProfile(JSON.parse(JSON.stringify(prof)))) === JSON.stringify(prof), 'a saved profile loads back unchanged');
const junk = normalizeProfile({ wins: { easy: -3, hard: 'x' }, fastest: 'fast', difficulty: 'toString', streak: NaN });
assert(junk.wins.easy === 0 && junk.wins.hard === 0 && junk.fastest === null && junk.difficulty === 'easy' && junk.streak === 0, 'a corrupt profile is cleaned up');

if (failed) {
  console.error(`✖ sling puck: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('✔ sling puck behaviour checks passed');
