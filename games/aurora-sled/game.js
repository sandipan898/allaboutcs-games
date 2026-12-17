/* Generated from sim.mjs and game.mjs. Edit those files, then run npm run check. */
(function () {
  const sim = (function () {
// Aurora Sled — a side-scrolling snow runner: terrain, obstacles, power-ups and the economy.
//
// The loop borrows from Subway Surfers, turned on its side: the sled runs on its
// own and gets faster, you jump (double jump in the air) and slide. Tripping on
// an obstacle lets the avalanche roll up right behind you, and tripping again
// before it falls back ends the run. Ice walls and crevasses end it at once.
// Fish from every run buy longer-lasting power-ups and new characters.
//
// Units are metres and seconds, with y pointing up.

const STEP = 1 / 120;
const GRAVITY = 62;
const JUMP_V = 19.5;
const DOUBLE_V = 16;
const SLAM_V = -34;
const SLIDE_TIME = 0.75;
const STAND_H = 1.6;
const SLIDE_H = 0.7;
const HALF_W = 0.45;
const FLY_HEIGHT = 7;
const BIOME_LENGTH = 1000;
const BUFFER = 0.14;
const COYOTE = 0.09;

const DIFFICULTIES = Object.freeze({
  easy: { id: 'easy', name: 'Easy', start: 13, ramp: 0.004, max: 30, density: 0.75, window: 5, payout: 0.8 },
  normal: { id: 'normal', name: 'Normal', start: 16, ramp: 0.006, max: 40, density: 1, window: 7, payout: 1 },
  hard: { id: 'hard', name: 'Hard', start: 19, ramp: 0.008, max: 48, density: 1.3, window: 9, payout: 1.5 },
});

const BIOMES = Object.freeze([
  { name: 'Aurora Valley', sky: ['#060b2a', '#1b2a6b'], aurora: ['#2ee6a6', '#22d3ff'], snow: ['#eaf4ff', '#9fb7e8'], rim: '#7cf3ff', hills: ['#14204f', '#223377'] },
  { name: 'Crystal Pass', sky: ['#0b0826', '#3a1f6e'], aurora: ['#9b5cff', '#ff3ea5'], snow: ['#f3ecff', '#b9a3ec'], rim: '#d4a8ff', hills: ['#22164e', '#3b2479'] },
  { name: 'Ember Ridge', sky: ['#1a0716', '#5a1f3c'], aurora: ['#ff7a3d', '#ffb020'], snow: ['#fff1ea', '#e6b7a8'], rim: '#ffc28a', hills: ['#3a1230', '#5c2246'] },
  { name: 'Polar Night', sky: ['#02050f', '#0d2238'], aurora: ['#a3e635', '#2ee6a6'], snow: ['#e6fbff', '#8fc3d6'], rim: '#b6ff7a', hills: ['#0a1c2c', '#123247'] },
  { name: 'Starfall Peaks', sky: ['#070418', '#24104a'], aurora: ['#22d3ff', '#ff3ea5'], snow: ['#eef0ff', '#a6acf0'], rim: '#9fe8ff', hills: ['#191245', '#2a1d66'] },
]);

const UPGRADES = Object.freeze([
  { id: 'magnet', name: 'Fish magnet', blurb: 'Magnet lasts longer', base: 40, growth: 1.7, max: 8 },
  { id: 'wings', name: 'Aurora wings', blurb: 'Fly for longer', base: 50, growth: 1.7, max: 8 },
  { id: 'cocoa', name: 'Hot cocoa', blurb: 'Double fish lasts longer', base: 40, growth: 1.7, max: 8 },
  { id: 'lucky', name: 'Lucky scarf', blurb: 'More power-ups', base: 60, growth: 1.8, max: 6 },
]);

const CHARACTERS = Object.freeze([
  { id: 'pip', name: 'Pip', species: 'Penguin', cost: 0, perk: 'All-rounder' },
  { id: 'nova', name: 'Nova', species: 'Puffin', cost: 400, perk: 'Higher double jump' },
  { id: 'ember', name: 'Ember', species: 'Arctic fox', cost: 800, perk: 'Magnet pulls from further' },
  { id: 'bruno', name: 'Bruno', species: 'Polar bear', cost: 1400, perk: 'Starts every run with a shield' },
]);

// How tall and wide each obstacle is, in metres above the snow at its foot.
// Tripping costs speed and brings the avalanche close; crashing ends the run.
const HAZARDS = Object.freeze({
  rock: { w: 1.4, yb: 0, yt: 1.0, effect: 'trip' },
  log: { w: 2.4, yb: 0, yt: 0.8, effect: 'trip' },
  ice: { w: 1.6, yb: 0, yt: 1.3, effect: 'trip' },
  snowman: { w: 1.2, yb: 0, yt: 2.0, effect: 'trip' },
  snowball: { w: 1.5, yb: 0, yt: 1.5, effect: 'trip' },
  bird: { w: 1.4, yb: 1.25, yt: 2.4, effect: 'trip' },
  curtain: { w: 2.2, yb: 1.15, yt: 60, effect: 'trip' },
  wall: { w: 1.8, yb: 0, yt: 3.4, effect: 'crash' },
});
const SNOWBALL_SPEED = 7;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const difficultyOf = (id) => DIFFICULTIES[id] || DIFFICULTIES.normal;

// ---------- Profile, upgrades and characters ----------

function createProfile() {
  return {
    bank: 0,
    best: { easy: 0, normal: 0, hard: 0 },
    runs: 0,
    totalDistance: 0,
    levels: { magnet: 0, wings: 0, cocoa: 0, lucky: 0 },
    chars: ['pip'],
    char: 'pip',
    difficulty: 'normal',
    history: [],
  };
}

function normalizeProfile(raw) {
  const p = createProfile();
  if (!raw || typeof raw !== 'object') return p;
  const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  p.bank = num(raw.bank);
  // The first version kept one best distance; it was set on what is now Normal.
  if (raw.best && typeof raw.best === 'object') for (const k of Object.keys(p.best)) p.best[k] = num(raw.best[k]);
  else p.best.normal = num(raw.best);
  p.runs = num(raw.runs);
  p.totalDistance = num(raw.totalDistance);
  for (const u of UPGRADES) p.levels[u.id] = Math.min(u.max, num(raw.levels && raw.levels[u.id]));
  if (Array.isArray(raw.chars)) {
    for (const c of CHARACTERS) if (raw.chars.includes(c.id) && !p.chars.includes(c.id)) p.chars.push(c.id);
  }
  if (p.chars.includes(raw.char)) p.char = raw.char;
  if (DIFFICULTIES[raw.difficulty]) p.difficulty = raw.difficulty;
  if (Array.isArray(raw.history)) {
    p.history = raw.history
      .filter((h) => h && Number.isFinite(h.distance))
      .slice(0, 8)
      .map((h) => ({ distance: num(h.distance), coins: num(h.coins), at: num(h.at), difficulty: DIFFICULTIES[h.difficulty] ? h.difficulty : 'normal' }));
  }
  return p;
}

function upgradeCost(id, level) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u || level >= u.max) return Infinity;
  return Math.round((u.base * Math.pow(u.growth, level)) / 5) * 5;
}

function buyUpgrade(profile, id) {
  const level = profile.levels[id];
  const cost = upgradeCost(id, level);
  if (!Number.isFinite(cost) || profile.bank < cost) return false;
  profile.bank -= cost;
  profile.levels[id] = level + 1;
  return true;
}

// Buying a character also picks it; picking one you own is free.
function chooseCharacter(profile, id) {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) return false;
  if (!profile.chars.includes(id)) {
    if (profile.bank < c.cost) return false;
    profile.bank -= c.cost;
    profile.chars.push(id);
  }
  profile.char = id;
  return true;
}

function statsFor(levels, character = 'pip') {
  const l = (id) => (levels && levels[id]) || 0;
  return {
    magnetTime: 7 + 1.5 * l('magnet'),
    wingsTime: 4.5 + 0.8 * l('wings'),
    cocoaTime: 8 + 1.5 * l('cocoa'),
    luck: 1 + 0.15 * l('lucky'),
    magnetReach: character === 'ember' ? 7.5 : 6,
    doubleV: character === 'nova' ? DOUBLE_V * 1.2 : DOUBLE_V,
    startShield: character === 'bruno',
  };
}

// Fish a finished run pays out: everything picked up plus one per 25 m, scaled by difficulty.
function runPayout(run) {
  return Math.round((run.coins + Math.floor(run.distance / 25)) * run.diff.payout);
}

function finishRun(profile, run, now = 0) {
  const earned = runPayout(run);
  const distance = Math.floor(run.distance);
  const id = run.diff.id;
  const newBest = distance > profile.best[id];
  profile.bank += earned;
  profile.runs += 1;
  profile.totalDistance += distance;
  if (newBest) profile.best[id] = distance;
  profile.history.unshift({ distance, coins: earned, at: now, difficulty: id });
  profile.history.length = Math.min(profile.history.length, 8);
  return { earned, distance, newBest };
}

// ---------- Terrain ----------
//
// Gentle hills built from keypoints joined by half cosine waves, around a centre
// line that slopes down so it always looks like sledding. Obstacles come in
// short patterns spaced by time at the speed you'll be doing when you reach them.

function speedAt(diff, x) {
  return Math.min(diff.max, diff.start + diff.ramp * Math.max(0, x));
}

function createTerrain(seed, difficulty = 'normal', luck = 1) {
  const t = {
    rng: mulberry32(seed),
    diff: difficultyOf(difficulty),
    luck,
    keys: [{ x: -200, y: 0, crest: true }, { x: 0, y: 0, crest: true }],
    coins: [],
    items: [],
    hazards: [],
    gaps: [],
    nextX: 70,
  };
  extendTerrain(t, 400);
  return t;
}

function biomeAt(x) {
  return Math.max(0, Math.floor(x / BIOME_LENGTH));
}

function extendKeys(t, x) {
  const { keys, rng } = t;
  while (keys[keys.length - 1].x < x) {
    const prev = keys[keys.length - 1];
    const crest = !prev.crest;
    // Rolls stay gentle so a jump clears the same height uphill or down.
    const amp = 0.6 + rng() * 1.0;
    const kx = prev.x + 40 + rng() * 24;
    keys.push({ x: kx, y: -0.06 * kx + (crest ? amp : -amp), crest });
  }
}

function extendTerrain(t, x) {
  extendKeys(t, x + 300);
  while (t.nextX < x) placePattern(t);
}

function segmentIndex(keys, x) {
  let lo = 0;
  let hi = keys.length - 2;
  if (x <= keys[0].x) return 0;
  if (x >= keys[hi + 1].x) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (keys[mid].x <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// Returns ground height and slope (dy/dx) at x.
function groundAt(t, x) {
  const keys = t.keys;
  const i = segmentIndex(keys, x);
  const a = keys[i];
  const b = keys[i + 1];
  const w = b.x - a.x;
  const u = clamp((x - a.x) / w, 0, 1);
  const dy = b.y - a.y;
  return {
    y: a.y + (dy * (1 - Math.cos(Math.PI * u))) / 2,
    slope: (dy / 2) * (Math.PI / w) * Math.sin(Math.PI * u),
  };
}

function heightAt(t, x) {
  return groundAt(t, x).y;
}

function gapAt(t, x) {
  for (const g of t.gaps) {
    if (g.x0 > x) return null;
    if (x < g.x1) return g;
  }
  return null;
}

function pick(rng, table) {
  let total = 0;
  for (const [, w] of table) total += w;
  let r = rng() * total;
  for (const [k, w] of table) {
    if ((r -= w) <= 0) return k;
  }
  return table[0][0];
}

function placePattern(t) {
  const { rng, diff } = t;
  const x = t.nextX;
  const sp = speedAt(diff, x);
  const biome = biomeAt(x);
  const g = (px) => heightAt(t, px);
  const hazard = (kind, hx, extra) => t.hazards.push(Object.assign({ x: hx, y: g(hx), kind, hit: false }, extra));
  const jumpLen = sp * ((2 * JUMP_V) / GRAVITY);
  const arc = (cx, len, apex, n = 5) => {
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const fx = cx - len / 2 + f * len;
      t.coins.push({ x: fx, y: g(fx) + 0.8 + apex * 4 * f * (1 - f), taken: false, gold: i === (n >> 1) && rng() < 0.25 });
    }
  };
  const line = (x0, n, lift, spacing = 2.2) => {
    for (let i = 0; i < n; i++) {
      const fx = x0 + i * spacing;
      t.coins.push({ x: fx, y: g(fx) + lift, taken: false, gold: false });
    }
  };

  const kind = pick(rng, [
    ['low', 3],
    ['bird', x > 250 ? 2 : 0],
    ['gap', x > 400 ? 2 : 0],
    ['snowball', x > 700 ? 1 : 0],
    ['curtain', x > 600 ? 1.5 : 0],
    ['combo', x > 900 ? 1.5 : 0],
    ['wall', x > 1400 ? 1 : 0],
    ['breather', 1],
  ]);
  let len = 0;
  let lead = 0;
  if (kind === 'low') {
    const lows = [['rock', 3], ['log', 2], ['ice', biome >= 1 ? 2 : 0], ['snowman', x > 300 ? 2 : 0]];
    hazard(pick(rng, lows), x);
    arc(x, jumpLen * 0.8, 2.4);
    len = jumpLen * 0.5;
  } else if (kind === 'bird') {
    hazard('bird', x, { phase: rng() * Math.PI * 2 });
    line(x - 4.4, 5, 0.45);
  } else if (kind === 'curtain') {
    hazard('curtain', x);
    line(x - 4.4, 5, 0.45);
  } else if (kind === 'gap') {
    const w = 3 + rng() * 2 + Math.min(2, x / 2000);
    t.gaps.push({ x0: x - w / 2, x1: x + w / 2 });
    arc(x, Math.max(w + 2, jumpLen * 0.8), 2.4);
    len = w / 2 + jumpLen * 0.5;
  } else if (kind === 'snowball') {
    // It rolls toward you, so it starts further out and needs a longer run-up.
    lead = sp * 1.2;
    hazard('snowball', x + lead, { vx: -SNOWBALL_SPEED, spin: 0 });
    len = lead;
  } else if (kind === 'wall') {
    hazard('wall', x);
    arc(x, jumpLen * 1.1, 4.4, 7);
    // A double jump hangs in the air for almost a second.
    len = sp * 1.0;
  } else if (kind === 'combo') {
    // Jump, then slide: the second obstacle sits one jump's landing past the first.
    const second = x + jumpLen + sp * 0.35;
    hazard(rng() < 0.5 ? 'rock' : 'log', x);
    if (rng() < 0.5) hazard('bird', second, { phase: rng() * Math.PI * 2 });
    else hazard('curtain', second);
    arc(x, jumpLen * 0.8, 2.4);
    len = second - x + 3;
  } else {
    line(x - 6, 7, 0.9);
    len = 10;
  }

  // Spacing is in seconds at the speed you'll have here, and tightens slowly with distance.
  const tighten = Math.max(0.55, 1 - x / 8000);
  const gap = (sp * (1.0 + rng() * 0.8) * tighten) / diff.density;
  if (rng() < 0.09 * t.luck) {
    const ix = x + len + gap * 0.5;
    const roll = rng();
    const kindItem = roll < 0.3 ? 'magnet' : roll < 0.55 ? 'cocoa' : roll < 0.8 ? 'wings' : 'shield';
    t.items.push({ x: ix, y: g(ix) + 1.1, kind: kindItem, taken: false });
  }
  t.nextX = x + len + gap;
}

// ---------- Runs ----------

function createRun(seed, opts = {}) {
  const diff = difficultyOf(opts.difficulty);
  const stats = statsFor(opts.levels, opts.character);
  const terrain = createTerrain(seed, diff.id, stats.luck);
  return {
    seed,
    diff,
    character: opts.character || 'pip',
    stats,
    best: opts.best || 0,
    terrain,
    phase: 'ride',
    time: 0,
    x: 0,
    y: heightAt(terrain, 0),
    vy: 0,
    speed: diff.start,
    slow: 1,
    grounded: true,
    jumps: 0,
    coyote: 0,
    slide: 0,
    slam: false,
    bufJump: 0,
    bufSlide: 0,
    angle: 0,
    distance: 0,
    coins: 0,
    biome: 0,
    magnet: 0,
    wings: 0,
    cocoa: 0,
    shield: stats.startShield,
    grace: 0,
    lastStumble: -99,
    threat: 0,
    stumbles: 0,
    dodged: 0,
    cursor: { coins: 0, items: 0, hazards: 0 },
    events: [],
    cause: '',
  };
}

function insertSorted(list, obj) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].x < obj.x) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, obj);
}

function startWings(run) {
  run.wings = run.stats.wingsTime;
  run.slide = 0;
  run.slam = false;
  // A trail of fish along the flight path, like coins in the sky.
  const t = run.terrain;
  const end = run.x + run.speed * run.wings;
  const landing = end + run.speed * 1.5;
  extendTerrain(t, landing + 20);
  // Like a jetpack ride, the flight ends over clear snow.
  t.hazards = t.hazards.filter((h) => h.x < run.x + 2 || h.x > landing);
  t.gaps = t.gaps.filter((g) => g.x1 < run.x || g.x0 > landing);
  for (let fx = run.x + 10; fx < end; fx += 3.2) {
    insertSorted(t.coins, { x: fx, y: heightAt(t, fx) + FLY_HEIGHT + 0.8, taken: false, gold: false });
  }
}

function endRun(run, cause) {
  run.phase = 'over';
  run.cause = cause;
  run.events.push({ type: 'over', cause });
}

function hurt(run, h, spec) {
  if (run.shield) {
    run.shield = false;
    run.grace = 0.5;
    run.events.push({ type: 'block', kind: h.kind, x: h.x, y: h.y });
    return;
  }
  if (spec.effect === 'crash') {
    endRun(run, 'You smacked into an ice wall. Jump twice to clear the tall ones.');
    return;
  }
  if (run.time - run.lastStumble < run.diff.window) {
    endRun(run, 'You tripped again and the avalanche caught you.');
    return;
  }
  run.lastStumble = run.time;
  run.stumbles++;
  run.slow = 0.6;
  run.grace = 0.6;
  run.events.push({ type: 'bonk', kind: h.kind, x: h.x, y: h.y });
}

// input: { jump, slide } are true only on the frame the action was pressed.
function step(run, dt, input) {
  if (run.phase !== 'ride') return;
  const t = run.terrain;
  const s = run.stats;
  run.time += dt;
  extendTerrain(t, run.x + 450);

  run.bufJump = input.jump ? BUFFER : run.bufJump - dt;
  run.bufSlide = input.slide ? BUFFER : run.bufSlide - dt;
  run.magnet = Math.max(0, run.magnet - dt);
  run.cocoa = Math.max(0, run.cocoa - dt);
  run.grace = Math.max(0, run.grace - dt);
  run.slow = Math.min(1, run.slow + dt * 0.25);
  run.threat = Math.max(0, 1 - (run.time - run.lastStumble) / run.diff.window);

  const target = speedAt(run.diff, run.x) * run.slow;
  run.speed += (target - run.speed) * Math.min(1, dt * 3);
  run.x += run.speed * dt;
  const gr = groundAt(t, run.x);
  const gap = gapAt(t, run.x);

  if (run.wings > 0) {
    run.wings = Math.max(0, run.wings - dt);
    run.y += (gr.y + FLY_HEIGHT - run.y) * Math.min(1, dt * 4);
    run.vy = 0;
    run.grounded = false;
    if (run.wings === 0) {
      // Dropping out of the sky leaves one jump in hand, so a wall right after a flight is fair.
      run.grace = 1.5;
      run.jumps = 1;
      run.events.push({ type: 'wingsEnd' });
    }
  } else {
    if (run.bufJump > 0) {
      if (run.grounded || run.coyote > 0) {
        run.vy = JUMP_V;
        run.grounded = false;
        run.jumps = 1;
        run.coyote = 0;
        run.slide = 0;
        run.bufJump = 0;
        run.events.push({ type: 'jump', x: run.x, y: run.y });
      } else if (run.jumps === 1) {
        run.vy = s.doubleV;
        run.jumps = 2;
        run.slam = false;
        run.bufJump = 0;
        run.events.push({ type: 'double', x: run.x, y: run.y });
      }
    }
    if (run.bufSlide > 0) {
      if (run.grounded) {
        run.slide = SLIDE_TIME;
        run.bufSlide = 0;
        run.events.push({ type: 'slide', x: run.x, y: run.y });
      } else if (!run.slam) {
        run.slam = true;
        run.vy = Math.min(run.vy, SLAM_V);
        run.bufSlide = 0;
        run.events.push({ type: 'slam' });
      }
    }

    if (run.grounded) {
      if (gap) {
        run.grounded = false;
        run.coyote = COYOTE;
        run.vy = 0;
      } else {
        run.y = gr.y;
      }
    } else {
      run.coyote = Math.max(0, run.coyote - dt);
      run.vy -= GRAVITY * dt;
      run.y += run.vy * dt;
      if (run.y <= gr.y && !gap) {
        run.y = gr.y;
        run.vy = 0;
        run.grounded = true;
        run.jumps = 0;
        if (run.slam) {
          run.slam = false;
          run.slide = SLIDE_TIME;
          run.events.push({ type: 'slide', x: run.x, y: run.y });
        }
        run.events.push({ type: 'land', x: run.x, y: run.y });
      }
    }
    run.slide = Math.max(0, run.slide - dt);
    if (gap && run.y < gr.y - 0.6) {
      endRun(run, 'You dropped into a crevasse. Jump right at the edge.');
      return;
    }
  }

  const target2 = run.grounded ? Math.atan(gr.slope) : clamp(run.vy * 0.02, -0.4, 0.4);
  run.angle += (target2 - run.angle) * Math.min(1, dt * 12);

  collect(run, dt);
  if (run.phase !== 'ride') return;

  if (run.x > run.distance) run.distance = run.x;
  const biome = biomeAt(run.distance);
  if (biome !== run.biome) {
    run.biome = biome;
    run.coins += 10;
    run.events.push({ type: 'biome', biome, name: BIOMES[biome % BIOMES.length].name, bonus: 10 });
  }
}

function collect(run, dt) {
  const t = run.terrain;
  const c = run.cursor;
  const height = run.slide > 0 ? SLIDE_H : STAND_H;
  const cy = run.y + height / 2;
  const reach = run.magnet > 0 ? run.stats.magnetReach : 1.3;
  const mult = run.cocoa > 0 ? 2 : 1;

  while (c.coins < t.coins.length && t.coins[c.coins].x < run.x - reach - 2) c.coins++;
  for (let i = c.coins; i < t.coins.length; i++) {
    const f = t.coins[i];
    if (f.x > run.x + reach + 1) break;
    if (f.taken) continue;
    const dx = f.x - run.x;
    const dy = f.y - cy;
    if (dx * dx + dy * dy <= reach * reach) {
      f.taken = true;
      const value = (f.gold ? 5 : 1) * mult;
      run.coins += value;
      run.events.push({ type: 'coin', x: f.x, y: f.y, value, gold: f.gold });
    }
  }

  while (c.items < t.items.length && t.items[c.items].x < run.x - 3) c.items++;
  for (let i = c.items; i < t.items.length; i++) {
    const it = t.items[i];
    if (it.x > run.x + 3) break;
    if (it.taken) continue;
    const dx = it.x - run.x;
    const dy = it.y - cy;
    if (dx * dx + dy * dy > 1.8 * 1.8) continue;
    it.taken = true;
    if (it.kind === 'magnet') run.magnet = run.stats.magnetTime;
    else if (it.kind === 'cocoa') run.cocoa = run.stats.cocoaTime;
    else if (it.kind === 'shield') run.shield = true;
    else if (it.kind === 'wings') startWings(run);
    run.events.push({ type: 'item', kind: it.kind, x: it.x, y: it.y });
  }

  // Snowballs roll toward you once they're close, so the hazard window looks further ahead than it hits.
  while (c.hazards < t.hazards.length && t.hazards[c.hazards].x < run.x - 6) {
    if (!t.hazards[c.hazards].hit) run.dodged++;
    c.hazards++;
  }
  const immune = run.wings > 0 || run.grace > 0;
  for (let i = c.hazards; i < t.hazards.length; i++) {
    const h = t.hazards[i];
    if (h.x > run.x + 120) break;
    if (h.vx && h.x < run.x + 80) {
      h.x += h.vx * dt;
      h.y = heightAt(t, h.x);
      h.spin += h.vx * dt;
    }
    if (h.hit || immune) continue;
    const spec = HAZARDS[h.kind];
    if (Math.abs(h.x - run.x) > spec.w / 2 + HALF_W) continue;
    if (run.y + height <= h.y + spec.yb || run.y >= h.y + spec.yt) continue;
    h.hit = true;
    hurt(run, h, spec);
    if (run.phase !== 'ride') return;
  }
}

// What a good player does: jump so the peak lands over low obstacles, double jump
// over walls, jump crevasses at the edge and slide under anything at head height.
// Used by the checks and by the menu's attract mode.
function autopilot(run) {
  const out = { jump: false, slide: false };
  if (run.phase !== 'ride' || run.wings > 0) return out;
  const t = run.terrain;
  const sp = run.speed;
  const apexTime = JUMP_V / GRAVITY;
  for (const g of t.gaps) {
    if (g.x1 < run.x) continue;
    if (g.x0 - run.x > 40) break;
    const dist = g.x0 - run.x;
    const spare = sp * ((2 * JUMP_V) / GRAVITY) - (g.x1 - g.x0);
    if (run.grounded && dist < Math.max(0.3, spare * 0.5)) out.jump = true;
    break;
  }
  for (let i = run.cursor.hazards; i < t.hazards.length; i++) {
    const h = t.hazards[i];
    if (h.hit) continue;
    const spec = HAZARDS[h.kind];
    const closing = sp - (h.vx || 0);
    const front = h.x - spec.w / 2 - (run.x + HALF_W);
    if (front < -spec.w - 1) continue;
    if (front > 40) break;
    if (spec.yb > 0.9) {
      const timeToClear = (front + spec.w + 2 * HALF_W) / closing;
      if (front < closing * 0.18 + 0.4) {
        if (run.grounded && run.slide < timeToClear) out.slide = true;
        else if (!run.grounded && !run.slam) out.slide = true;
      }
    } else {
      const centre = h.x - run.x;
      const lead = spec.yt > 3 ? 0.52 : apexTime;
      if (run.grounded && centre < closing * lead && centre > 0) out.jump = true;
      if (spec.yt > 3 && run.jumps === 1 && run.vy < 3 && centre > 0 && centre < closing * 0.6) out.jump = true;
      // Still floating from the last jump with none left: slam down early so there's time to jump again.
      const overGap = gapAt(t, run.x) || gapAt(t, run.x + sp * 0.3);
      if (!run.grounded && run.jumps === 2 && !run.slam && !overGap && centre > closing * 0.5) out.slide = true;
    }
    break;
  }
  return out;
}

    return { STEP, BIOMES, UPGRADES, CHARACTERS, DIFFICULTIES, HAZARDS, BIOME_LENGTH, FLY_HEIGHT, createRun, step, heightAt, gapAt, autopilot, statsFor, normalizeProfile, upgradeCost, buyUpgrade, chooseCharacter, finishRun };
  })();
  const { STEP, BIOMES, UPGRADES, CHARACTERS, DIFFICULTIES, HAZARDS, BIOME_LENGTH, FLY_HEIGHT, createRun, step, heightAt, gapAt, autopilot, statsFor, normalizeProfile, upgradeCost, buyUpgrade, chooseCharacter, finishRun } = sim;
const PROFILE_KEY = 'auroraSled.profile.v1';
const SETTINGS_KEY = 'auroraSled.settings.v1';
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Umami custom events. The tracker is injected at build time and may be blocked, so never rely on it.
// Umami custom events. The tracker is injected at build time and may be blocked, so never rely on it.
function track(name, data) {
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      window.umami.track(name, Object.assign({ game: 'aurora-sled' }, data));
    }
  } catch (e) { /* analytics must never break the game */ }
}

function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
}

const profile = normalizeProfile(load(PROFILE_KEY));
const settings = Object.assign({ muted: false }, load(SETTINGS_KEY) || {});
const saveProfile = () => save(PROFILE_KEY, profile);

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const screenCtx = canvas.getContext('2d');
// Swapped to an offscreen context while painting menu icons and character portraits.
let ctx = screenCtx;
const wrap = $('boardWrap');
const overlay = $('overlay');
const ui = {
  dist: $('dist'), best: $('best'), fish: $('fish'), speed: $('speed'),
  banner: $('banner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
  newRecord: $('newRecord'), cause: $('cause'),
  finalDist: $('finalDist'), finalBest: $('finalBest'), finalFish: $('finalFish'), finalDodged: $('finalDodged'),
  payout: $('payout'), menuStats: $('menuStats'), legend: $('legend'), diffPicker: $('diffPicker'),
  btnPause: $('btnPause'), btnMute: $('btnMute'),
};

// ---------- Audio ----------

const audio = { ctx: null, master: null, wind: null, rumble: null };

function initAudio() {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ac = new AC();
  audio.ctx = ac;
  audio.master = ac.createGain();
  audio.master.gain.value = settings.muted ? 0 : 0.5;
  audio.master.connect(ac.destination);

  const buffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const loop = (freq, type) => {
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(audio.master);
    src.start();
    return { gain, filter };
  };
  audio.wind = loop(900, 'bandpass');
  audio.rumble = loop(140, 'lowpass');
  audio.noise = buffer;
}

function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
  const ac = audio.ctx;
  if (!ac || settings.muted) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(audio.master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function burst(dur, freq, vol = 0.25) {
  const ac = audio.ctx;
  if (!ac || settings.muted || !audio.noise) return;
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = audio.noise;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(audio.master);
  src.start(t, Math.random());
  src.stop(t + dur + 0.02);
}

// Android supports short vibrations; other platforms ignore the call.
// Android supports short vibrations; other platforms ignore the call.
function buzz(pattern) {
  if (settings.muted || !navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch (e) { /* not allowed */ }
}

let coinChain = 0;
let coinChainAt = 0;
const sfx = {
  jump: () => tone(330, 0.16, 'triangle', 0.14, 380),
  double: () => { tone(520, 0.16, 'triangle', 0.12, 520); tone(780, 0.14, 'sine', 0.08, 400, 0.04); },
  slide: () => burst(0.35, 2200, 0.22),
  slam: () => tone(500, 0.18, 'sawtooth', 0.06, -380),
  land: () => burst(0.12, 900, 0.12),
  coin: (now) => {
    coinChain = now - coinChainAt < 0.45 ? Math.min(coinChain + 1, 12) : 0;
    coinChainAt = now;
    tone(880 * Math.pow(2, coinChain / 12), 0.12, 'triangle', 0.12);
  },
  gold: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(988 * Math.pow(2, n / 12), 0.12, 'triangle', 0.1, 0, i * 0.035)),
  magnet: () => { tone(300, 0.4, 'square', 0.06, 600); tone(310, 0.4, 'square', 0.05, 620, 0.02); },
  shield: () => [0, 7, 12].forEach((n, i) => tone(660 * Math.pow(2, n / 12), 0.3, 'sine', 0.1, 0, i * 0.05)),
  wings: () => [0, 4, 7, 11, 14].forEach((n, i) => tone(392 * Math.pow(2, n / 12), 0.4, 'sawtooth', 0.06, 0, i * 0.04)),
  cocoa: () => { tone(220, 0.25, 'sine', 0.22, 500); burst(0.3, 1800, 0.18); },
  block: () => { tone(1400, 0.25, 'triangle', 0.14, -700); burst(0.25, 5000, 0.2); },
  bonk: () => { tone(90, 0.3, 'square', 0.18, -40); burst(0.3, 900, 0.35); },
  squawk: () => { tone(900, 0.12, 'sawtooth', 0.09, -400); tone(800, 0.14, 'sawtooth', 0.08, -420, 0.13); },
  splat: () => { burst(0.35, 1400, 0.4); tone(160, 0.2, 'sine', 0.25, -80); },
  crack: () => { burst(0.3, 4000, 0.3); tone(1200, 0.15, 'triangle', 0.1, -600); },
  biome: () => [0, 7, 12, 19].forEach((n, i) => tone(392 * Math.pow(2, n / 12), 0.5, 'sine', 0.12, 0, i * 0.09)),
  over: () => { burst(1.2, 400, 0.45); tone(300, 0.9, 'sawtooth', 0.12, -220); },
  buy: () => [0, 7].forEach((n, i) => tone(660 * Math.pow(2, n / 12), 0.12, 'triangle', 0.14, 0, i * 0.06)),
  click: () => tone(600, 0.06, 'triangle', 0.08),
};

function setAmbience(wind, rumble) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  audio.wind.gain.gain.setTargetAtTime(settings.muted ? 0 : wind, t, 0.15);
  audio.wind.filter.frequency.setTargetAtTime(500 + wind * 3000, t, 0.2);
  audio.rumble.gain.gain.setTargetAtTime(settings.muted ? 0 : rumble, t, 0.2);
}

function setMuted(m) {
  settings.muted = m;
  save(SETTINGS_KEY, settings);
  ui.btnMute.setAttribute('aria-pressed', String(m));
  if (audio.master) audio.master.gain.value = m ? 0 : 0.5;
}

// ---------- Game state ----------

let mode = 'menu';
let run = null;
let demo = null;
let overTimer = 0;
let lastResult = null;
let avalancheGap = 40;
const input = { jump: false, slide: false };
const keyFlash = { jump: 0, slide: 0 };
const cam = { x: 0, y: 0, s: 24, scroll: 0 };
const view = { w: 800, h: 450, dpr: 1 };
let particles = [];
let popups = [];
let flyers = [];
let meteors = [];
let shake = 0;
let clock = 0;
let hintTimer = 0;
let touchMode = !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);

const newSeed = () => (Math.random() * 2 ** 31) >>> 0;
const bestFor = (id) => profile.best[id] || 0;

function startDemo() {
  const owned = profile.chars;
  demo = createRun(newSeed(), { difficulty: 'normal', levels: { magnet: 4, wings: 4, cocoa: 4, lucky: 4 }, character: owned[Math.floor(Math.random() * owned.length)] });
  resetCamera(demo);
}

function resetCamera(r) {
  cam.x = r.x;
  cam.y = r.y;
  particles = [];
  popups = [];
  flyers = [];
}

function startRun() {
  initAudio();
  const d = profile.difficulty;
  run = createRun(newSeed(), { difficulty: d, levels: profile.levels, character: profile.char, best: bestFor(d) });
  resetCamera(run);
  mode = 'play';
  hintTimer = 0;
  avalancheGap = 40;
  input.jump = false;
  input.slide = false;
  showScreen(null);
  track('game-start', { runs: profile.runs, difficulty: d, character: profile.char });
}

function endRun() {
  lastResult = finishRun(profile, run, Date.now());
  saveProfile();
  track('game-over', { distance: lastResult.distance, fish: lastResult.earned, difficulty: run.diff.id, character: run.character });
  mode = 'dying';
  overTimer = 1.2;
}

function showOver() {
  mode = 'over';
  const r = lastResult;
  ui.finalDist.textContent = r.distance + ' m';
  ui.finalBest.textContent = bestFor(run.diff.id) + ' m';
  ui.finalFish.textContent = '+' + r.earned;
  ui.finalDodged.textContent = String(run.dodged);
  const bonus = run.diff.payout === 1 ? '' : ` · ×${run.diff.payout} for ${run.diff.name}`;
  ui.payout.textContent = `${run.coins} fish caught + ${Math.floor(run.distance / 25)} for distance${bonus}`;
  ui.cause.textContent = run.cause;
  ui.newRecord.classList.toggle('hidden', !r.newBest);
  ui.newRecord.textContent = `New ${run.diff.name} best!`;
  renderShops();
  showScreen('over');
}

function setPaused(p) {
  if (p && mode === 'play') {
    mode = 'paused';
    showScreen('paused');
  } else if (!p && mode === 'paused') {
    mode = 'play';
    showScreen(null);
  }
}

function showScreen(name) {
  overlay.classList.toggle('show', !!name);
  for (const s of overlay.querySelectorAll('.screen')) s.classList.toggle('hidden', s.dataset.screen !== name);
  if (name === 'menu' || name === 'over') renderShops();
}

// ---------- Menus: difficulty, characters and upgrades ----------

const STAT_TEXT = {
  magnet: (lv) => statsFor({ magnet: lv }).magnetTime.toFixed(1) + ' s',
  wings: (lv) => statsFor({ wings: lv }).wingsTime.toFixed(1) + ' s',
  cocoa: (lv) => statsFor({ cocoa: lv }).cocoaTime.toFixed(1) + ' s',
  lucky: (lv) => '+' + Math.round((statsFor({ lucky: lv }).luck - 1) * 100) + '%',
};
const portraits = {};
const fishIcon = '<span class="fish-ico" aria-hidden="true"></span>';

function renderDifficulty() {
  if (!ui.diffPicker) return;
  ui.diffPicker.innerHTML = Object.values(DIFFICULTIES).map((d) => {
    const on = profile.difficulty === d.id;
    const best = bestFor(d.id);
    return `<button type="button" class="diff-btn ${on ? 'on' : ''}" data-diff="${d.id}" aria-pressed="${on}">
      <b>${d.name}</b><small>×${d.payout} fish${best ? ' · best ' + best + ' m' : ''}</small></button>`;
  }).join('');
}

function renderShops() {
  renderDifficulty();
  for (const el of document.querySelectorAll('[data-shop]')) {
    const chars = CHARACTERS.map((c) => {
      const owned = profile.chars.includes(c.id);
      const on = profile.char === c.id;
      const afford = owned || profile.bank >= c.cost;
      const label = on ? 'Riding' : owned ? 'Ride' : fishIcon + c.cost;
      return `<button type="button" class="char ${on ? 'on' : ''} ${owned ? 'owned' : ''}" data-char="${c.id}" ${afford ? '' : 'disabled'}
        aria-label="${c.name} the ${c.species}: ${c.perk}. ${on ? 'Selected' : owned ? 'Select' : 'Buy for ' + c.cost + ' fish'}">
        <img src="${portraits[c.id] || ''}" alt="" width="72" height="60">
        <b>${c.name}</b><small>${c.species}</small><span class="perk">${c.perk}</span><span class="tag">${label}</span></button>`;
    }).join('');
    const ups = UPGRADES.map((u, n) => {
      const lv = profile.levels[u.id];
      const cost = upgradeCost(u.id, lv);
      const maxed = !Number.isFinite(cost);
      const afford = !maxed && profile.bank >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="up" data-id="${u.id}">
        <div class="up-head"><b>${u.name}</b><span class="lv"><kbd class="desk-only" title="Press ${n + 1} to buy">${n + 1}</kbd> Lv ${lv}</span></div>
        <div class="pips" aria-hidden="true">${pips}</div>
        <div class="up-stat">${u.blurb}: ${STAT_TEXT[u.id](lv)}${maxed ? '' : ' <span class="next">&rarr; ' + STAT_TEXT[u.id](lv + 1) + '</span>'}</div>
        <button class="buy" type="button" data-buy="${u.id}" ${afford ? '' : 'disabled'} aria-label="Upgrade ${u.name}${maxed ? ' (maxed)' : ' for ' + cost + ' fish'}">
          ${maxed ? 'Maxed' : fishIcon + cost}
        </button>
      </div>`;
    }).join('');
    el.innerHTML = `<div class="shop-head"><h3>Characters</h3><span class="bank">${fishIcon}<b>${profile.bank}</b> fish</span></div>
      <div class="chars">${chars}</div>
      <div class="shop-head"><h3>Power-up upgrades</h3></div>
      <div class="ups">${ups}</div>`;
  }
  if (ui.menuStats) {
    ui.menuStats.textContent = profile.runs
      ? `${profile.runs} run${profile.runs === 1 ? '' : 's'} · ${(profile.totalDistance / 1000).toFixed(1)} km sledded`
      : 'Your first run is waiting.';
  }
}

function flashCard(selector, cls) {
  const el = overlay.querySelector(`.screen:not(.hidden) ${selector}`);
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function tryBuy(id) {
  initAudio();
  if (buyUpgrade(profile, id)) {
    saveProfile();
    sfx.buy();
    track('upgrade', { id, level: profile.levels[id] });
    renderShops();
    flashCard(`.up[data-id="${id}"]`, 'bought');
  } else {
    flashCard(`.up[data-id="${id}"]`, 'denied');
  }
}

function tryCharacter(id) {
  initAudio();
  const had = profile.chars.includes(id);
  if (chooseCharacter(profile, id)) {
    saveProfile();
    if (had) sfx.click();
    else { sfx.buy(); track('character', { id }); }
    renderShops();
    flashCard(`.char[data-char="${id}"]`, 'bought');
  }
}

function setDifficulty(id) {
  if (!DIFFICULTIES[id] || profile.difficulty === id) return;
  profile.difficulty = id;
  saveProfile();
  sfx.click();
  renderDifficulty();
}

function cycleDifficulty(dir) {
  const ids = Object.keys(DIFFICULTIES);
  const i = ids.indexOf(profile.difficulty);
  setDifficulty(ids[Math.max(0, Math.min(ids.length - 1, i + dir))]);
}

function goMenu() {
  mode = 'menu';
  startDemo();
  showScreen('menu');
}

overlay.addEventListener('click', (e) => {
  const target = e.target.closest('[data-buy], [data-char], [data-diff], [data-action]');
  if (!target) return;
  initAudio();
  const d = target.dataset;
  if (d.buy) tryBuy(d.buy);
  else if (d.char) tryCharacter(d.char);
  else if (d.diff) setDifficulty(d.diff);
  else {
    sfx.click();
    if (d.action === 'start') startRun();
    else if (d.action === 'resume') setPaused(false);
    else if (d.action === 'menu') goMenu();
  }
});

// ---------- Input ----------
//
// Jump: swipe up, tap, click, Up, W or Space. Slide: swipe down, right click, Down or S.
// Jumping again in the air is a double jump; sliding in the air slams you down.

function act(kind) {
  if (mode !== 'play') return;
  input[kind] = true;
  keyFlash[kind] = 0.2;
}

let swipe = null;
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  initAudio();
  touchMode = e.pointerType === 'touch';
  if (e.pointerType === 'mouse') {
    act(e.button === 2 ? 'slide' : 'jump');
    return;
  }
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
});
canvas.addEventListener('pointermove', (e) => {
  if (!swipe || swipe.id !== e.pointerId || swipe.fired) return;
  const dy = e.clientY - swipe.y;
  if (Math.abs(dy) < 22 || Math.abs(dy) < Math.abs(e.clientX - swipe.x)) return;
  swipe.fired = true;
  act(dy < 0 ? 'jump' : 'slide');
});
const endSwipe = (e) => {
  if (!swipe || swipe.id !== e.pointerId) return;
  if (!swipe.fired && e.type === 'pointerup') act('jump');
  swipe = null;
};
canvas.addEventListener('pointerup', endSwipe);
canvas.addEventListener('pointercancel', endSwipe);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
const SLIDE_KEYS = new Set(['ArrowDown', 'KeyS']);
const BUY_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
const inMenus = () => mode === 'menu' || mode === 'over';
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const onButton = !!(e.target && e.target.closest && e.target.closest('button'));
  touchMode = false;
  if (JUMP_KEYS.has(e.code) || SLIDE_KEYS.has(e.code)) {
    e.preventDefault();
    if (e.repeat) return;
    initAudio();
    if (mode === 'play') act(JUMP_KEYS.has(e.code) ? 'jump' : 'slide');
    else if (mode === 'paused' && e.code === 'Space') setPaused(false);
    else if (inMenus() && e.code === 'Space' && !onButton) startRun();
    return;
  }
  if (e.repeat) return;
  if (e.code in BUY_KEYS && inMenus()) {
    e.preventDefault();
    tryBuy(UPGRADES[BUY_KEYS[e.code]].id);
  } else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && inMenus()) {
    e.preventDefault();
    cycleDifficulty(e.code === 'ArrowLeft' ? -1 : 1);
  } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !onButton) {
    if (inMenus()) { e.preventDefault(); startRun(); }
    else if (mode === 'paused') { e.preventDefault(); setPaused(false); }
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (mode === 'play') setPaused(true);
    else if (mode === 'paused') setPaused(false);
  } else if (e.code === 'KeyM') {
    initAudio();
    setMuted(!settings.muted);
  } else if (e.code === 'KeyR' && (mode === 'paused' || mode === 'over')) {
    startRun();
  } else if (e.code === 'KeyQ' && (mode === 'paused' || mode === 'over')) {
    goMenu();
  }
});
window.addEventListener('blur', () => setPaused(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

ui.btnPause.addEventListener('click', () => {
  initAudio();
  if (mode === 'play') setPaused(true);
  else if (mode === 'paused') setPaused(false);
});
ui.btnMute.addEventListener('click', () => { initAudio(); setMuted(!settings.muted); });

// ---------- Effects ----------

function popup(text, x, y, color, size = 1) {
  popups.push({ text, x, y, color, size, t: 0 });
  if (popups.length > 24) popups.shift();
}

function spray(x, y, n, color, speed = 6, up = 4, life = 0.7, size = 0.18) {
  if (reduceMotion || quality.level) n = Math.ceil(n / (reduceMotion ? 3 : 2));
  n = Math.min(n, 400 - particles.length);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = Math.random() * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up, life, max: life, color, size: size * (0.6 + Math.random() * 0.8) });
  }
  if (particles.length > 600) particles.splice(0, particles.length - 600);
}

function bannerShow(title, sub) {
  ui.bannerTitle.textContent = title;
  ui.bannerSub.textContent = sub;
  ui.banner.classList.remove('show');
  void ui.banner.offsetWidth;
  ui.banner.classList.add('show');
}

const ITEMS = {
  magnet: { name: 'Fish magnet', pop: 'FISH MAGNET', color: '#ff5a7a', desc: 'Pulls in nearby fish' },
  shield: { name: 'Ice shield', pop: 'SHIELD UP', color: '#7cf3ff', desc: 'Blocks one crash' },
  wings: { name: 'Aurora wings', pop: 'AURORA WINGS', color: '#b98cff', desc: 'Fly over everything' },
  cocoa: { name: 'Hot cocoa', pop: 'DOUBLE FISH', color: '#ffa06b', desc: 'Every fish counts twice' },
};
const HAZARD_FX = {
  rock: { name: 'Rock', word: 'BONK', debris: '#8e7cc3', sound: 'bonk' },
  log: { name: 'Log', word: 'THUNK', debris: '#a0703c', sound: 'bonk' },
  ice: { name: 'Ice spikes', word: 'CRACK', debris: '#bff8ff', sound: 'crack' },
  snowman: { name: 'Snowman', word: 'SPLAT', debris: '#ffffff', sound: 'splat' },
  snowball: { name: 'Snowball', word: 'SPLAT', debris: '#ffffff', sound: 'splat' },
  bird: { name: 'Skua', word: 'SKUA!', debris: '#c9b8a8', sound: 'squawk' },
  curtain: { name: 'Icicles', word: 'CRACK', debris: '#bff8ff', sound: 'crack' },
  wall: { name: 'Ice wall', word: 'SMACK', debris: '#bff8ff', sound: 'crack' },
};

function handleEvents(r, live) {
  for (const e of r.events) {
    switch (e.type) {
      case 'jump':
        if (live) sfx.jump();
        spray(e.x, e.y, 10, '#ffffff', 5, 2, 0.4, 0.15);
        break;
      case 'double':
        if (live) sfx.double();
        spray(e.x, e.y + 0.8, 16, '#bff8ff', 7, 0, 0.5, 0.14);
        break;
      case 'slide':
        if (live) sfx.slide();
        spray(e.x, e.y, 14, '#ffffff', 6, 2, 0.5, 0.16);
        break;
      case 'slam':
        if (live) sfx.slam();
        break;
      case 'land':
        if (live) sfx.land();
        spray(e.x, e.y, 8, '#ffffff', 4, 2, 0.35, 0.14);
        break;
      case 'coin':
        if (live) { if (e.gold) { sfx.gold(); buzz(10); } else sfx.coin(clock); }
        flyers.push({ x: e.x, y: e.y, t: 0, gold: e.gold });
        if (flyers.length > 40) flyers.shift();
        if (e.gold) {
          popup('+' + e.value, e.x, e.y + 2, '#fff07a', 1.1);
          spray(e.x, e.y, 16, '#fff07a', 6, 2, 0.6, 0.18);
        } else {
          spray(e.x, e.y, 5, '#ffd34d', 4, 1, 0.4, 0.14);
        }
        break;
      case 'item': {
        const it = ITEMS[e.kind];
        if (live) { sfx[e.kind](); buzz(15); }
        popup(it.pop, e.x, e.y + 2.5, it.color, 1.15);
        spray(e.x, e.y, 22, it.color, 8, 2, 0.7, 0.2);
        break;
      }
      case 'block':
        if (live) { sfx.block(); buzz(20); }
        popup('BLOCKED', e.x, e.y + 3, '#7cf3ff', 1.1);
        spray(e.x, e.y + 1, 30, '#bff8ff', 11, 3, 0.8, 0.2);
        break;
      case 'bonk': {
        const fx = HAZARD_FX[e.kind];
        if (live) { sfx[fx.sound](); shake = Math.max(shake, 0.6); buzz(45); }
        popup(fx.word, e.x, e.y + 3.4, '#ff6a6a', 1.1);
        popup('TRIPPED!', e.x, e.y + 2.2, '#ffb38a', 0.8);
        spray(e.x, e.y + 0.6, 22, fx.debris, 8, 5, 0.8, 0.22);
        break;
      }
      case 'wingsEnd':
        if (live) sfx.land();
        break;
      case 'biome':
        if (live) { sfx.biome(); bannerShow(e.name, `${e.biome * BIOME_LENGTH} m · +${e.bonus} fish`); }
        break;
      case 'over':
        if (live) { sfx.over(); shake = 0.9; buzz(140); }
        break;
    }
  }
  r.events.length = 0;
}

// ---------- Layout ----------

// Fill cost grows with canvas pixels, so big retina screens are capped at about 4 megapixels,
// and slow devices step down further (see adaptQuality).
const PIXEL_BUDGET = 4e6;
const quality = { level: 0, frames: 0, time: 0, warmup: 3 };

function resize() {
  const rect = wrap.getBoundingClientRect();
  view.w = Math.max(1, Math.round(rect.width));
  view.h = Math.max(1, Math.round(rect.height));
  const budget = Math.sqrt(PIXEL_BUDGET / (view.w * view.h));
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, budget) * [1, 0.8, 0.6][quality.level]);
  view.dpr = dpr;
  const w = Math.round(view.w * dpr);
  const h = Math.round(view.h * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}
if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
else window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// If frames keep running long, drop resolution and effects a step at a time. It never steps back
// up, which avoids flickering between levels.
function adaptQuality(dt) {
  if (quality.level >= 2 || dt >= 0.1 || document.hidden) return;
  if (quality.warmup > 0) { quality.warmup -= dt; return; }
  quality.frames++;
  quality.time += dt;
  if (quality.time < 2) return;
  const avg = quality.time / quality.frames;
  quality.frames = 0;
  quality.time = 0;
  if (avg > 1 / 45) {
    quality.level++;
    resize();
  }
}

// ---------- Rendering helpers ----------

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a, b, f) => {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * f)).join(',')})`;
};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// Older Android WebViews lack roundRect; square corners are fine there.
function pill(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function palette(x) {
  const L = BIOME_LENGTH;
  const b = Math.max(0, Math.floor(x / L));
  const f = clamp((x - (b + 1) * L + 160) / 160, 0, 1);
  const A = BIOMES[b % BIOMES.length];
  const B = BIOMES[(b + 1) % BIOMES.length];
  const m = (k, i) => mixHex(A[k][i], B[k][i], f);
  return {
    sky: [m('sky', 0), m('sky', 1)], aurora: [A.aurora[0], A.aurora[1], B.aurora[0]], auroraMix: f,
    snow: [m('snow', 0), m('snow', 1)], rim: mixHex(A.rim, B.rim, f), hills: [m('hills', 0), m('hills', 1)],
  };
}

const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random() * 0.6, r: Math.random() * 1.3 + 0.3, p: Math.random() * 6 }));
const flakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, s: 0.3 + Math.random() * 0.7, p: Math.random() * 6 }));

// Stable 0..1 noise for an integer, so scenery placed from it never flickers between frames.
function hash(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// Portrait phones keep the rider further left so there's more slope ahead in view.
const anchorX = () => (view.w < view.h ? 0.18 : 0.26);
const sx = (x) => (x - cam.x) * cam.s + view.w * anchorX();
const sy = (y) => view.h * 0.64 - (y - cam.y) * cam.s;
const wx = (px) => (px - view.w * anchorX()) / cam.s + cam.x;

function lowerBound(arr, x) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].x < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// The view widens with speed so there's always about a second of slope ahead (a bit less on portrait phones).
function updateCamera(r, dt) {
  const portrait = view.w < view.h;
  const metres = portrait ? 10 + r.speed * 0.45 : 22 + r.speed * 0.8;
  const target = Math.max(15, Math.min(view.w / metres, view.h / 15));
  cam.s += (target - cam.s) * Math.min(1, dt * 1.5);
  // Scroll the far hills by how far the camera moved, so zoom changes don't make them slide.
  const moved = r.x - cam.x;
  if (Math.abs(moved) < 20) cam.scroll += moved * cam.s;
  cam.x = r.x;
  const ty = heightAt(r.terrain, r.x + 6) + (r.wings > 0 ? FLY_HEIGHT * 0.45 : 0);
  cam.y += (ty - cam.y) * Math.min(1, dt * 4);
}

// ---------- Drawing: sky and scenery ----------

function drawMoon(pal) {
  const r = clamp(Math.min(view.w, view.h) * 0.055, 16, 38);
  const x = view.w * 0.82;
  const y = view.h * 0.16;
  const glow = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 4);
  glow.addColorStop(0, 'rgba(255, 250, 230, 0.22)');
  glow.addColorStop(1, 'rgba(255, 250, 230, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  ctx.fillStyle = '#f6f2df';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9c967e';
  ctx.globalAlpha = 0.3;
  for (const [cx, cy, cr] of [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.3], [-0.05, 0.45, 0.14], [0.4, -0.4, 0.12]]) {
    ctx.beginPath();
    ctx.arc(x + cx * r, y + cy * r, cr * r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMeteors(dt) {
  if (!reduceMotion && Math.random() < dt * 0.15 && meteors.length < 2) {
    meteors.push({ x: view.w * (0.3 + Math.random() * 0.7), y: view.h * Math.random() * 0.25, vx: -(380 + Math.random() * 300), vy: 120 + Math.random() * 120, life: 0.9 });
  }
  ctx.lineCap = 'round';
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    m.life -= dt;
    if (m.life <= 0) { meteors.splice(i, 1); continue; }
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const tail = 0.12;
    const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * tail, m.y - m.vy * tail);
    g.addColorStop(0, `rgba(255,255,255,${Math.min(1, m.life * 2)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x - m.vx * tail, m.y - m.vy * tail);
    ctx.stroke();
  }
}

function drawSky(pal, t, dt) {
  const g = ctx.createLinearGradient(0, 0, 0, view.h);
  g.addColorStop(0, pal.sky[0]);
  g.addColorStop(1, pal.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.w, view.h);

  for (const s of stars) {
    const x = (((s.x * view.w - cam.x * 0.4) % view.w) + view.w) % view.w;
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.3 + s.p);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, s.y * view.h, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  drawMeteors(dt);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const color = i === 2 ? pal.aurora[2] : pal.aurora[i];
    const base = view.h * (0.12 + i * 0.08);
    const band = view.h * (0.16 + i * 0.03);
    ctx.beginPath();
    for (let x = -20; x <= view.w + 20; x += 16) {
      const w = x + cam.x * (1.2 + i * 0.5);
      const y = base + Math.sin(w * 0.004 + t * 0.35 + i * 2) * view.h * 0.05 + Math.sin(w * 0.011 - t * 0.6 + i) * view.h * 0.02;
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let x = view.w + 20; x >= -20; x -= 16) {
      const w = x + cam.x * (1.2 + i * 0.5);
      const y = base + band + Math.sin(w * 0.004 + t * 0.35 + i * 2) * view.h * 0.05;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g2 = ctx.createLinearGradient(0, base - view.h * 0.05, 0, base + band);
    g2.addColorStop(0, 'rgba(0,0,0,0)');
    g2.addColorStop(0.35, color);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = (i === 2 ? pal.auroraMix : 1) * (0.28 + 0.1 * Math.sin(t * 0.7 + i));
    ctx.fillStyle = g2;
    ctx.fill();
  }
  ctx.restore();
  drawMoon(pal);
}

function drawRidge(color, parallax, height, freq, offset, trees = 0) {
  const shift = cam.scroll * parallax;
  const ridgeY = (x) => {
    const w = (x + shift) / 100;
    return view.h * offset - (Math.sin(w * freq) * 0.5 + Math.sin(w * freq * 2.3 + 1.7) * 0.3 + Math.sin(w * freq * 5.1) * 0.12) * view.h * height;
  };
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, view.h);
  for (let x = 0; x <= view.w + 8; x += 8) ctx.lineTo(x, ridgeY(x));
  ctx.lineTo(view.w, view.h);
  ctx.closePath();
  ctx.fill();
  if (!trees) return;
  // A forest of pine silhouettes along the ridge line.
  const gap = 15;
  ctx.beginPath();
  for (let k = Math.floor(shift / gap) - 1; k * gap - shift < view.w + gap; k++) {
    if (hash(k * 13 + 7) > 0.62) continue;
    const x = k * gap - shift + hash(k) * 8;
    const y = ridgeY(x) + 3;
    const h = trees * (0.6 + hash(k * 5 + 1) * 0.8);
    ctx.moveTo(x - h * 0.28, y);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + h * 0.28, y);
  }
  ctx.fill();
}

const PINES = ['#0f3a4d', '#2b1f63', '#4a1d34', '#0b2e38', '#221c5e'];

function drawPine(x, y, h, color, snow) {
  ctx.fillStyle = '#3b2a22';
  ctx.fillRect(x - h * 0.04, y - h * 0.16, h * 0.08, h * 0.18);
  for (let i = 0; i < 3; i++) {
    const base = y - h * (0.12 + i * 0.24);
    const top = y - h * (0.5 + i * 0.25);
    const half = h * (0.32 - i * 0.07);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - half, base);
    ctx.lineTo(x, top);
    ctx.lineTo(x + half, base);
    ctx.closePath();
    ctx.fill();
    const cap = 0.45;
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + half * cap, top + (base - top) * cap);
    ctx.lineTo(x + half * cap * 0.35, top + (base - top) * cap * 0.8);
    ctx.lineTo(x, top + (base - top) * cap);
    ctx.lineTo(x - half * cap * 0.4, top + (base - top) * cap * 0.78);
    ctx.lineTo(x - half * cap, top + (base - top) * cap);
    ctx.closePath();
    ctx.fill();
  }
}

function drawProp(kind, x, y, u, t, seed, pal) {
  if (kind === 'bush') {
    ctx.fillStyle = '#123a46';
    ctx.beginPath();
    ctx.arc(x - u * 0.5, y - u * 0.4, u * 0.6, 0, Math.PI * 2);
    ctx.arc(x + u * 0.3, y - u * 0.5, u * 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.snow[0];
    ctx.beginPath();
    ctx.ellipse(x - u * 0.1, y - u * 1.05, u * 0.9, u * 0.32, 0, Math.PI, 0);
    ctx.fill();
  } else if (kind === 'crystal' || kind === 'star') {
    const color = kind === 'star' ? '#9fe8ff' : '#d4a8ff';
    ctx.save();
    ctx.globalAlpha = 0.85;
    for (const [ox, h, w] of [[-0.6, 1.8, 0.32], [0, 3, 0.42], [0.55, 2.2, 0.3]]) {
      const g = ctx.createLinearGradient(0, y - h * u, 0, y);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x + ox * u, y - h * u);
      ctx.lineTo(x + (ox + w) * u, y - h * 0.55 * u);
      ctx.lineTo(x + ox * u, y);
      ctx.lineTo(x + (ox - w) * u, y - h * 0.55 * u);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 2 + seed);
    const glow = ctx.createRadialGradient(x, y - u * 1.4, 0, x, y - u * 1.4, u * 2.6);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - u * 2.6, y - u * 4, u * 5.2, u * 5.2);
    ctx.restore();
  } else if (kind === 'lantern') {
    ctx.strokeStyle = '#2a1a1a';
    ctx.lineWidth = Math.max(2, u * 0.14);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - u * 2.4);
    ctx.lineTo(x + u * 0.5, y - u * 2.4);
    ctx.stroke();
    const flick = 0.85 + 0.15 * Math.sin(t * 9 + seed * 7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(x + u * 0.5, y - u * 1.95, 0, x + u * 0.5, y - u * 1.95, u * 2.2 * flick);
    glow.addColorStop(0, 'rgba(255, 176, 32, 0.55)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - u * 2, y - u * 4.2, u * 5, u * 5);
    ctx.restore();
    ctx.fillStyle = '#ffcf5a';
    pill(x + u * 0.3, y - u * 2.25, u * 0.4, u * 0.55, u * 0.1);
    ctx.fill();
  } else if (kind === 'spire') {
    const g = ctx.createLinearGradient(0, y - u * 4.5, 0, y);
    g.addColorStop(0, 'rgba(230, 251, 255, 0.95)');
    g.addColorStop(1, 'rgba(120, 200, 230, 0.6)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - u * 0.7, y);
    ctx.lineTo(x - u * 0.1, y - u * 4.5);
    ctx.lineTo(x + u * 0.2, y - u * 2.2);
    ctx.lineTo(x + u * 0.5, y - u * 3);
    ctx.lineTo(x + u * 0.8, y);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'igloo') {
    const r = u * 2;
    ctx.fillStyle = '#f4f8ff';
    ctx.beginPath();
    ctx.arc(x, y, r, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 150, 200, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const f of [0.35, 0.68]) {
      ctx.moveTo(x - r * Math.sqrt(1 - f * f), y - r * f);
      ctx.lineTo(x + r * Math.sqrt(1 - f * f), y - r * f);
    }
    ctx.stroke();
    ctx.fillStyle = '#1b2448';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y, r * 0.38, Math.PI, 0);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 190, 90, 0.35)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y, r * 0.3, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  }
}

const BIOME_PROPS = ['bush', 'crystal', 'lantern', 'spire', 'star'];

// Trees and props along the slope, placed from a hash of 5 m cells so they stay put.
function drawDecor(r, pal, t) {
  const cell = 5;
  const left = wx(-60);
  const right = wx(view.w + 60);
  const u = cam.s;
  const salt = (r.seed & 0xffff) * 977;
  for (let c = Math.floor(left / cell); c * cell < right; c++) {
    const h = hash(c + salt);
    if (h > 0.4) continue;
    const x = c * cell + hash(c * 7 + 3 + salt) * cell * 0.8;
    if (x < 18) continue;
    const gy = sy(heightAt(r.terrain, x) + 0.55);
    const gx = sx(x);
    const biome = Math.max(0, Math.floor(x / BIOME_LENGTH)) % BIOMES.length;
    if (h < 0.28) drawPine(gx, gy, u * (2.8 + hash(c * 11 + salt) * 2.2), PINES[biome], pal.snow[0]);
    else if (h < 0.385) drawProp(BIOME_PROPS[biome], gx, gy, u, t, c, pal);
    else drawProp('igloo', gx, gy, u, t, c, pal);
  }
}

function drawTerrain(r, pal) {
  const step = view.w > 900 ? 6 : 5;
  ctx.beginPath();
  ctx.moveTo(-10, view.h + 10);
  let topY = view.h;
  for (let px = -10; px <= view.w + 10; px += step) {
    const y = sy(heightAt(r.terrain, wx(px)));
    topY = Math.min(topY, y);
    ctx.lineTo(px, y);
  }
  ctx.lineTo(view.w + 10, view.h + 10);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, topY, 0, view.h);
  g.addColorStop(0, pal.snow[0]);
  g.addColorStop(1, pal.snow[1]);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  for (let px = -10; px <= view.w + 10; px += step) {
    const y = sy(heightAt(r.terrain, wx(px)));
    if (px === -10) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  // A darker drift layer just under the surface gives the snow some depth.
  ctx.save();
  ctx.translate(0, Math.max(10, cam.s * 1.1));
  ctx.strokeStyle = pal.snow[1];
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(5, cam.s * 0.5);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Glints in the snow.
  const left = Math.floor(wx(-10) / 2.5);
  const right = wx(view.w + 10) / 2.5;
  ctx.fillStyle = '#ffffff';
  for (let c = left; c < right; c++) {
    const h = hash(c * 3 + 11);
    if (h > 0.45) continue;
    const x = c * 2.5 + h * 2;
    const tw = Math.sin(clock * 3 + c * 1.7);
    if (tw < 0.4) continue;
    const px = sx(x);
    const py = sy(heightAt(r.terrain, x)) + 4 + hash(c * 5) * Math.max(14, cam.s * 3);
    const s = 1 + tw * 1.6;
    ctx.globalAlpha = (tw - 0.4) * 1.4;
    ctx.fillRect(px - s, py - 0.5, s * 2, 1);
    ctx.fillRect(px - 0.5, py - s, 1, s * 2);
  }
  ctx.globalAlpha = 1;
}

function drawGaps(r, pal) {
  const left = wx(-20);
  const right = wx(view.w + 20);
  for (const g of r.terrain.gaps) {
    if (g.x1 < left) continue;
    if (g.x0 > right) break;
    const x0 = sx(g.x0);
    const x1 = sx(g.x1);
    const y0 = sy(heightAt(r.terrain, g.x0));
    const y1 = sy(heightAt(r.terrain, g.x1));
    const grad = ctx.createLinearGradient(0, Math.min(y0, y1), 0, view.h);
    grad.addColorStop(0, '#16205a');
    grad.addColorStop(0.35, '#070b24');
    grad.addColorStop(1, '#010208');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 6);
    ctx.lineTo(x1, y1 - 6);
    const depth = view.h + 20;
    for (let k = 1; k <= 6; k++) ctx.lineTo(x1 - (k % 2 ? 6 : 0) - k * 1.5, y1 + ((depth - y1) * k) / 6);
    for (let k = 6; k >= 1; k--) ctx.lineTo(x0 + (k % 2 ? 6 : 0) + k * 1.5, y0 + ((depth - y0) * k) / 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(124, 243, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 1, y0);
    ctx.lineTo(x0 + 7, y0 + 60);
    ctx.moveTo(x1 - 1, y1);
    ctx.lineTo(x1 - 7, y1 + 60);
    ctx.stroke();
    // Snow lips overhanging the edges.
    ctx.fillStyle = pal.snow[0];
    for (const [ex, ey, dir] of [[x0, y0, 1], [x1, y1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(ex - dir * 4, ey - 3);
      ctx.quadraticCurveTo(ex + dir * 10, ey - 4, ex + dir * 9, ey + 5);
      ctx.lineTo(ex - dir * 4, ey + 4);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawMarkers(r, t) {
  const left = wx(-40);
  const right = wx(view.w + 40);
  const u = cam.s;
  ctx.font = `700 ${clamp(u * 0.8, 10, 14)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let m = Math.max(100, Math.ceil(left / 100) * 100); m < right; m += 100) {
    const gx = sx(m);
    const gy = sy(heightAt(r.terrain, m));
    const big = m % BIOME_LENGTH === 0;
    ctx.strokeStyle = big ? '#ffe14a' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = big ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - u * (big ? 5 : 2.6));
    ctx.stroke();
    ctx.fillStyle = big ? '#ffe14a' : 'rgba(255,255,255,0.75)';
    ctx.fillText(m + ' m', gx, gy - u * (big ? 5.4 : 3));
  }
  if (r.best > 0 && r.best > left && r.best < right) {
    const gx = sx(r.best);
    const gy = sy(heightAt(r.terrain, r.best));
    const h = u * 6.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - h);
    ctx.stroke();
    const wave = Math.sin(t * 6) * u * 0.25;
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.moveTo(gx, gy - h);
    ctx.quadraticCurveTo(gx + u * 1.6, gy - h + u * 0.4 + wave, gx + u * 3.2, gy - h + u * 0.6);
    ctx.lineTo(gx + u * 3.2, gy - h + u * 2);
    ctx.quadraticCurveTo(gx + u * 1.6, gy - h + u * 1.8 + wave, gx, gy - h + u * 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1a1204';
    ctx.font = `800 ${clamp(u * 0.7, 9, 13)}px system-ui, sans-serif`;
    ctx.fillText('BEST', gx + u * 1.6, gy - h + u * 1.35);
  }
}

// ---------- Drawing: fish, power-ups and obstacles ----------

function drawFish(x, y, u, t, phase, gold = false, scale = 1) {
  const s = clamp(u * 0.6, 8, 14) * (gold ? 1.35 : 1) * scale;
  const bob = Math.sin(t * 3 + phase) * s * 0.12;
  ctx.save();
  ctx.translate(x, y + bob);
  // A solid dark outline keeps fish readable against both the night sky and the snow.
  const body = () => {
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.6, 0, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.75, 0);
    ctx.lineTo(-s * 1.6, -s * 0.62);
    ctx.lineTo(-s * 1.6, s * 0.62);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.strokeStyle = gold ? '#8a4b00' : '#6b3c00';
  ctx.lineWidth = Math.max(2, s * 0.28);
  body();
  ctx.stroke();
  ctx.fillStyle = gold ? '#fff07a' : '#ffc928';
  body();
  ctx.fill();
  ctx.fillStyle = gold ? '#ffffff' : '#ffe58a';
  ctx.beginPath();
  ctx.ellipse(s * 0.05, -s * 0.22, s * 0.55, s * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  if (gold) {
    // A rotating four-point sparkle.
    ctx.save();
    ctx.translate(s * 0.9, -s * 0.9);
    ctx.rotate(t * 2);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? s * 0.12 : s * 0.5;
      const a = (i * Math.PI) / 4;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#1a1204';
  ctx.beginPath();
  ctx.arc(s * 0.45, -s * 0.12, s * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawItem(kind, x, y, u, t, phase) {
  const s = clamp(u * 0.75, 9, 18);
  const color = ITEMS[kind].color;
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 3 + phase) * s * 0.2);
  const glow = ctx.createRadialGradient(0, 0, s * 0.6, 0, 0, s * 2);
  glow.addColorStop(0, color + '66');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-s * 2, -s * 2, s * 4, s * 4);
  ctx.fillStyle = 'rgba(6, 8, 24, 0.6)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineCap = 'round';
  if (kind === 'cocoa') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    for (const ox of [-0.2, 0.15]) {
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const k = i / 6;
        const px = s * (ox + Math.sin(k * 6 + t * 5 + ox * 9) * 0.08);
        const py = -s * (0.45 + k * 0.45);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#fff1e4';
    pill(-s * 0.5, -s * 0.35, s * 0.8, s * 0.85, s * 0.14);
    ctx.fill();
    ctx.strokeStyle = '#fff1e4';
    ctx.lineWidth = s * 0.14;
    ctx.beginPath();
    ctx.arc(s * 0.32, s * 0.05, s * 0.22, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.fillStyle = '#7a3e1d';
    ctx.beginPath();
    ctx.ellipse(-s * 0.1, -s * 0.3, s * 0.34, s * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff3ea5';
    ctx.fillRect(-s * 0.5, s * 0.05, s * 0.8, s * 0.14);
  } else if (kind === 'shield') {
    ctx.rotate(t * 0.8);
    ctx.strokeStyle = '#dffcff';
    ctx.lineWidth = Math.max(1.5, s * 0.13);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const c = Math.cos(a);
      const n = Math.sin(a);
      ctx.moveTo(0, 0);
      ctx.lineTo(c * s * 0.75, n * s * 0.75);
      const bx = c * s * 0.45;
      const by = n * s * 0.45;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.7) * s * 0.22, by + Math.sin(a + 0.7) * s * 0.22);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a - 0.7) * s * 0.22, by + Math.sin(a - 0.7) * s * 0.22);
    }
    ctx.stroke();
  } else if (kind === 'magnet') {
    ctx.rotate(-0.5 + Math.sin(t * 4) * 0.15);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#ff5a7a';
    ctx.lineWidth = s * 0.36;
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.42, Math.PI, 0, true);
    ctx.lineTo(s * 0.42, -s * 0.45);
    ctx.moveTo(-s * 0.42, -s * 0.05);
    ctx.lineTo(-s * 0.42, -s * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#f4f6ff';
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, -s * 0.45);
    ctx.lineTo(-s * 0.42, -s * 0.7);
    ctx.moveTo(s * 0.42, -s * 0.45);
    ctx.lineTo(s * 0.42, -s * 0.7);
    ctx.stroke();
  } else if (kind === 'wings') {
    const flap = Math.sin(t * 6 + phase) * 0.2;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.scale(dir, 1);
      ctx.rotate(-flap);
      const g = ctx.createLinearGradient(0, 0, s * 0.8, -s * 0.5);
      g.addColorStop(0, '#f4e8ff');
      g.addColorStop(1, '#b98cff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(s * 0.06, 0);
      ctx.quadraticCurveTo(s * 0.35, -s * 0.7, s * 0.85, -s * 0.5);
      ctx.quadraticCurveTo(s * 0.55, -s * 0.3, s * 0.75, -s * 0.12);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.05, s * 0.55, s * 0.2);
      ctx.quadraticCurveTo(s * 0.25, s * 0.15, s * 0.06, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#2ee6a6';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRock(x, y, s) {
  ctx.fillStyle = '#2a2350';
  ctx.strokeStyle = '#b48cff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - s * 1.1, y);
  ctx.lineTo(x - s * 0.7, y - s * 0.9);
  ctx.lineTo(x - s * 0.1, y - s * 1.4);
  ctx.lineTo(x + s * 0.5, y - s * 1.0);
  ctx.lineTo(x + s * 1.0, y - s * 0.3);
  ctx.lineTo(x + s * 1.1, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(212, 168, 255, 0.35)';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.1, y - s * 1.4);
  ctx.lineTo(x + s * 0.5, y - s * 1.0);
  ctx.lineTo(x, y - s * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x - s * 0.25, y - s * 1.3, s * 0.4, s * 0.14, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawIce(x, y, s, t) {
  for (const [ox, h, w] of [[-0.55, 0.9, 0.35], [0.05, 1.45, 0.42], [0.55, 1.05, 0.33]]) {
    const g = ctx.createLinearGradient(0, y - h * s, 0, y);
    g.addColorStop(0, '#f2feff');
    g.addColorStop(1, '#3aa8e0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + (ox - w) * s, y);
    ctx.lineTo(x + ox * s, y - h * s);
    ctx.lineTo(x + (ox + w) * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1d5f96';
    ctx.lineWidth = Math.max(2, s * 0.07);
    ctx.stroke();
  }
  const glint = (Math.sin(t * 2.5) + 1) / 2;
  ctx.fillStyle = `rgba(255,255,255,${0.4 + glint * 0.6})`;
  ctx.fillRect(x - s * 0.05, y - s * 1.2, 2, s * 0.6);
}

function drawSnowman(x, y, s, t) {
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.strokeStyle = '#4f6fa6';
  ctx.fillStyle = '#ffffff';
  for (const [cy, rr] of [[0.48, 0.48], [1.2, 0.36], [1.68, 0.26]]) {
    ctx.beginPath();
    ctx.arc(x, y - cy * s, rr * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = '#5a3a24';
  ctx.lineWidth = Math.max(2, s * 0.07);
  const wave = Math.sin(t * 3 + x * 0.01) * 0.12;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.3, y - s * 1.25);
  ctx.lineTo(x - s * 0.85, y - s * (1.55 + wave));
  ctx.moveTo(x + s * 0.3, y - s * 1.25);
  ctx.lineTo(x + s * 0.8, y - s * 1.0);
  ctx.stroke();
  ctx.fillStyle = '#ff3ea5';
  ctx.fillRect(x - s * 0.3, y - s * 1.5, s * 0.6, s * 0.1);
  ctx.fillRect(x + s * 0.05, y - s * 1.5, s * 0.12, s * 0.38);
  ctx.fillStyle = '#141a33';
  ctx.fillRect(x - s * 0.3, y - s * 1.93, s * 0.6, s * 0.06);
  ctx.fillRect(x - s * 0.2, y - s * 2.25, s * 0.4, s * 0.34);
  ctx.beginPath();
  ctx.arc(x - s * 0.12, y - s * 1.72, s * 0.04, 0, Math.PI * 2);
  ctx.arc(x + s * 0.04, y - s * 1.72, s * 0.04, 0, Math.PI * 2);
  for (const by of [1.1, 1.25]) ctx.arc(x, y - s * by, s * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.08, y - s * 1.66);
  ctx.lineTo(x - s * 0.5, y - s * 1.6);
  ctx.lineTo(x - s * 0.08, y - s * 1.58);
  ctx.closePath();
  ctx.fill();
}

function drawBird(x, y, u, t, phase) {
  const s = u * 0.95;
  const flap = Math.sin(t * 12 + phase);
  ctx.save();
  ctx.translate(x, y);
  const wing = (front) => {
    ctx.fillStyle = front ? '#6a5873' : '#463650';
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.25, -s * (0.25 + 0.7 * flap), s * (front ? 0.85 : 0.75), -s * (0.15 + 0.85 * flap));
    ctx.quadraticCurveTo(s * 0.45, -s * 0.05, s * 0.3, s * 0.08);
    ctx.closePath();
    ctx.fill();
  };
  wing(false);
  ctx.fillStyle = '#5b4a63';
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.6, s * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(s * 0.5, -s * 0.05);
  ctx.lineTo(s * 0.9, -s * 0.18);
  ctx.lineTo(s * 0.88, s * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#efe4d6';
  ctx.beginPath();
  ctx.ellipse(-s * 0.08, s * 0.1, s * 0.4, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b4a63';
  ctx.beginPath();
  ctx.arc(-s * 0.55, -s * 0.15, s * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffcf3a';
  ctx.beginPath();
  ctx.moveTo(-s * 0.72, -s * 0.18);
  ctx.lineTo(-s * 1.05, -s * 0.08);
  ctx.lineTo(-s * 0.72, -s * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-s * 0.6, -s * 0.2, s * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d0203a';
  ctx.beginPath();
  ctx.arc(-s * 0.63, -s * 0.19, s * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b1020';
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(-s * 0.72, -s * 0.34);
  ctx.lineTo(-s * 0.5, -s * 0.27);
  ctx.stroke();
  wing(true);
  ctx.restore();
}

function drawLog(x, y, s) {
  const len = s * 2.4;
  const d = s * 0.8;
  ctx.fillStyle = '#6b4424';
  pill(x - len / 2, y - d, len, d, d / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 22, 10, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const f of [0.3, 0.55, 0.78]) {
    ctx.moveTo(x - len / 2 + len * f, y - d * 0.85);
    ctx.lineTo(x - len / 2 + len * f + s * 0.25, y - d * 0.2);
  }
  ctx.stroke();
  ctx.fillStyle = '#d9a86a';
  ctx.beginPath();
  ctx.ellipse(x - len / 2 + d * 0.3, y - d / 2, d * 0.32, d * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a0703c';
  ctx.beginPath();
  ctx.ellipse(x - len / 2 + d * 0.3, y - d / 2, d * 0.16, d * 0.26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.1, y - d, len * 0.42, d * 0.16, 0, Math.PI, 0);
  ctx.fill();
}

function drawSnowball(x, y, s, spin) {
  const r = s * 0.75;
  ctx.save();
  ctx.translate(x, y - r);
  ctx.fillStyle = 'rgba(10, 14, 40, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, r, r * 1.1, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#bcd2f2');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#4f6fa6';
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.rotate(spin / 0.75);
  ctx.strokeStyle = 'rgba(120, 150, 200, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.6, 0.3, 1.6);
  ctx.moveTo(r * 0.2, -r * 0.2);
  ctx.arc(0, 0, r * 0.3, 3.4, 4.6);
  ctx.stroke();
  ctx.restore();
}

function drawCurtain(x, y, s, t) {
  const half = s * 1.1;
  const bottom = y - s * 1.15;
  const g = ctx.createLinearGradient(0, 0, 0, bottom);
  g.addColorStop(0, 'rgba(150, 220, 255, 0.15)');
  g.addColorStop(1, 'rgba(200, 245, 255, 0.85)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - half, -10);
  ctx.lineTo(x + half, -10);
  ctx.lineTo(x + half, bottom - s * 0.25);
  const n = 7;
  for (let i = n; i >= 0; i--) {
    const px = x - half + (i / n) * half * 2;
    const drip = i % 2 ? s * (0.45 + 0.15 * Math.sin(i * 3.1)) : 0;
    ctx.lineTo(px, bottom - s * 0.25 + drip);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - half * 0.5, -10);
  ctx.lineTo(x - half * 0.5, bottom - s * 0.5);
  ctx.moveTo(x + half * 0.3, -10);
  ctx.lineTo(x + half * 0.3, bottom - s * 0.6);
  ctx.stroke();
  const glint = (Math.sin(t * 3 + x * 0.01) + 1) / 2;
  ctx.fillStyle = `rgba(255, 255, 255, ${0.3 + glint * 0.6})`;
  ctx.beginPath();
  ctx.arc(x - half * 0.2, bottom - s * 0.4, s * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawWall(x, y, s) {
  const w = s * 1.8;
  const h = s * 3.4;
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const by = y - (h / rows) * (i + 1);
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, '#bff3ff');
    g.addColorStop(1, '#5cb8e6');
    ctx.fillStyle = g;
    pill(x - w / 2 + (i % 2 ? s * 0.08 : 0), by, w - s * 0.08, h / rows - 2, 4);
    ctx.fill();
    ctx.strokeStyle = '#1d5f96';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40, 110, 170, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.1, y - h * 0.8);
  ctx.lineTo(x + w * 0.1, y - h * 0.62);
  ctx.lineTo(x - w * 0.05, y - h * 0.5);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(x, y - h, w * 0.6, s * 0.25, 0, Math.PI, 0);
  ctx.fill();
}

function drawHazards(r, t, front) {
  const left = wx(-60);
  const right = wx(view.w + 60);
  const s = cam.s;
  const T = r.terrain;
  for (let i = lowerBound(T.hazards, left - 10); i < T.hazards.length && T.hazards[i].x < right + 10; i++) {
    const h = T.hazards[i];
    if (h.hit) continue;
    if ((h.kind === 'curtain') !== front) continue;
    const x = sx(h.x);
    const y = sy(h.y) + 2;
    if (!front && h.kind !== 'bird') {
      ctx.fillStyle = 'rgba(16, 22, 60, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x + s * 0.2, y, HAZARDS[h.kind].w * s * 0.6, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (h.kind === 'rock') drawRock(x, y, s * 0.72);
    else if (h.kind === 'ice') drawIce(x, y, s * 0.9, t);
    else if (h.kind === 'snowman') drawSnowman(x, y, s * 0.9, t);
    else if (h.kind === 'log') drawLog(x, y, s);
    else if (h.kind === 'snowball') drawSnowball(x + (h.vx || 0) * STEP * (renderAlpha - 1) * cam.s, y, s, h.spin || 0);
    else if (h.kind === 'wall') drawWall(x, y, s);
    else if (h.kind === 'curtain') drawCurtain(x, y, s, t);
    else if (h.kind === 'bird') drawBird(x, sy(h.y + 1.8 + Math.sin(t * 3 + h.phase) * 0.08), s * 0.76, t, h.phase);
  }
}

function drawPickups(r, t) {
  const left = wx(-30);
  const right = wx(view.w + 30);
  const u = cam.s;
  const T = r.terrain;
  for (let i = lowerBound(T.items, left); i < T.items.length && T.items[i].x < right; i++) {
    const it = T.items[i];
    if (!it.taken) drawItem(it.kind, sx(it.x), sy(it.y), u, t, it.x);
  }
  for (let i = lowerBound(T.coins, left); i < T.coins.length && T.coins[i].x < right; i++) {
    const c = T.coins[i];
    if (!c.taken) drawFish(sx(c.x), sy(c.y), u, t, c.x, c.gold);
  }
}

// Collected fish zip into the sled instead of just vanishing.
function drawFlyers(r, dt) {
  const tx = sx(r.x);
  const ty = sy(r.y + 1);
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    f.t += dt;
    const k = f.t / 0.28;
    if (k >= 1) { flyers.splice(i, 1); continue; }
    const e = k * k;
    const px = sx(f.x) + (tx - sx(f.x)) * e;
    const py = sy(f.y) + (ty - sy(f.y)) * e - Math.sin(k * Math.PI) * 18;
    drawFish(px, py, cam.s, 0, 0, f.gold, 1 - k * 0.5);
  }
}

// ---------- Drawing: characters ----------

const LOOKS = {
  pip: { kind: 'penguin', body: '#141a33', belly: '#f4f6ff', head: '#141a33', scarf: '#ff3ea5', hat: '#22d3ff' },
  nova: { kind: 'puffin', body: '#14141e', belly: '#ffffff', head: '#14141e', scarf: '#ffb020' },
  ember: { kind: 'fox', body: '#ff8a3d', belly: '#fff4ea', head: '#ff8a3d', scarf: '#2ee6a6' },
  bruno: { kind: 'bear', body: '#eef1f8', belly: '#ffffff', head: '#eef1f8', scarf: '#22d3ff' },
};

function drawHead(L, hx, hy, u) {
  if (L.kind === 'fox') {
    for (const ox of [-0.22, 0.08]) {
      ctx.fillStyle = L.head;
      ctx.beginPath();
      ctx.moveTo(hx + (ox - 0.13) * u, hy - 0.22 * u);
      ctx.lineTo(hx + (ox + 0.02) * u, hy - 0.72 * u);
      ctx.lineTo(hx + (ox + 0.17) * u, hy - 0.2 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7a2e12';
      ctx.beginPath();
      ctx.moveTo(hx + (ox - 0.05) * u, hy - 0.26 * u);
      ctx.lineTo(hx + (ox + 0.02) * u, hy - 0.55 * u);
      ctx.lineTo(hx + (ox + 0.09) * u, hy - 0.25 * u);
      ctx.closePath();
      ctx.fill();
    }
  } else if (L.kind === 'bear') {
    for (const ox of [-0.22, 0.14]) {
      ctx.fillStyle = L.head;
      ctx.beginPath();
      ctx.arc(hx + ox * u, hy - 0.3 * u, 0.14 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c9cfe0';
      ctx.beginPath();
      ctx.arc(hx + ox * u, hy - 0.3 * u, 0.07 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = L.head;
  ctx.beginPath();
  ctx.arc(hx, hy, u * 0.38, 0, Math.PI * 2);
  ctx.fill();
  const eye = (ex, ey, r = 0.06) => {
    ctx.fillStyle = '#070814';
    ctx.beginPath();
    ctx.arc(hx + ex * u, hy + ey * u, r * u, 0, Math.PI * 2);
    ctx.fill();
  };
  if (L.kind === 'penguin') {
    ctx.fillStyle = '#f4f6ff';
    ctx.beginPath();
    ctx.arc(hx + u * 0.17, hy - u * 0.05, u * 0.12, 0, Math.PI * 2);
    ctx.fill();
    eye(0.21, -0.05);
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.moveTo(hx + u * 0.32, hy + u * 0.02);
    ctx.lineTo(hx + u * 0.66, hy + u * 0.12);
    ctx.lineTo(hx + u * 0.3, hy + u * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = L.hat;
    ctx.beginPath();
    ctx.arc(hx, hy - u * 0.08, u * 0.39, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    ctx.arc(hx - u * 0.1, hy - u * 0.5, u * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (L.kind === 'puffin') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(hx + u * 0.12, hy + u * 0.03, u * 0.25, u * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    eye(0.18, -0.08, 0.055);
    ctx.strokeStyle = '#ff5a2a';
    ctx.lineWidth = Math.max(1, u * 0.04);
    ctx.beginPath();
    ctx.moveTo(hx + u * 0.1, hy - u * 0.14);
    ctx.lineTo(hx + u * 0.26, hy - u * 0.04);
    ctx.stroke();
    ctx.fillStyle = '#ff5a2a';
    ctx.beginPath();
    ctx.moveTo(hx + u * 0.3, hy - u * 0.16);
    ctx.quadraticCurveTo(hx + u * 0.8, hy - u * 0.02, hx + u * 0.68, hy + u * 0.12);
    ctx.lineTo(hx + u * 0.3, hy + u * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb020';
    ctx.fillRect(hx + u * 0.3, hy - u * 0.12, u * 0.1, u * 0.3);
    ctx.fillStyle = '#7d8aa3';
    ctx.fillRect(hx + u * 0.27, hy - u * 0.14, u * 0.04, u * 0.34);
  } else if (L.kind === 'fox') {
    ctx.fillStyle = '#fff4ea';
    ctx.beginPath();
    ctx.moveTo(hx + u * 0.05, hy - u * 0.02);
    ctx.lineTo(hx + u * 0.62, hy + u * 0.12);
    ctx.lineTo(hx + u * 0.05, hy + u * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1b1020';
    ctx.beginPath();
    ctx.arc(hx + u * 0.61, hy + u * 0.11, u * 0.06, 0, Math.PI * 2);
    ctx.fill();
    eye(0.16, -0.1, 0.055);
  } else {
    ctx.fillStyle = '#e1e6f2';
    ctx.beginPath();
    ctx.ellipse(hx + u * 0.3, hy + u * 0.08, u * 0.21, u * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1020';
    ctx.beginPath();
    ctx.ellipse(hx + u * 0.47, hy + u * 0.03, u * 0.07, u * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    eye(0.14, -0.1, 0.05);
  }
}

function drawSled(u) {
  const g = ctx.createLinearGradient(-u * 1.3, 0, u * 1.3, 0);
  g.addColorStop(0, '#ff3ea5');
  g.addColorStop(1, '#ff7a3d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-u * 1.25, -u * 0.36);
  ctx.lineTo(u * 0.95, -u * 0.36);
  ctx.quadraticCurveTo(u * 1.5, -u * 0.36, u * 1.45, -u * 0.85);
  ctx.lineTo(u * 1.3, -u * 0.85);
  ctx.quadraticCurveTo(u * 1.25, -u * 0.12, u * 0.9, -u * 0.12);
  ctx.lineTo(-u * 1.25, -u * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7cf3ff';
  ctx.lineWidth = Math.max(2, u * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-u * 1.2, -u * 0.04);
  ctx.lineTo(u * 1.0, -u * 0.04);
  ctx.quadraticCurveTo(u * 1.4, -u * 0.04, u * 1.45, -u * 0.3);
  ctx.stroke();
}

function drawWings(u, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [phase, alpha] of [[0, 0.75], [0.5, 0.45]]) {
    const flap = Math.sin(t * 9 + phase) * 0.35;
    ctx.save();
    ctx.translate(-u * 0.15, -u * 1.2);
    ctx.rotate(-0.5 + flap);
    const g = ctx.createLinearGradient(0, 0, -u * 2.4, -u * 1.2);
    g.addColorStop(0, `rgba(185, 140, 255, ${alpha})`);
    g.addColorStop(0.6, `rgba(46, 230, 166, ${alpha * 0.8})`);
    g.addColorStop(1, 'rgba(34, 211, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-u * 0.8, -u * 1.5, -u * 2.5, -u * 1.1);
    ctx.quadraticCurveTo(-u * 1.6, -u * 0.6, -u * 2.2, -u * 0.2);
    ctx.quadraticCurveTo(-u * 1.2, -u * 0.1, -u * 1.5, u * 0.35);
    ctx.quadraticCurveTo(-u * 0.6, u * 0.2, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawScarf(L, nx, ny, u, t, flutter) {
  ctx.strokeStyle = L.scarf;
  ctx.lineWidth = u * 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  for (let i = 1; i <= 4; i++) ctx.lineTo(nx - u * i * 0.38, ny + Math.sin(t * 16 + i * 1.3) * u * flutter + i * u * 0.05);
  ctx.stroke();
}

// pose: 'ride', 'jump', 'slide' or 'fly'. u is roughly half the rider's height in pixels.
function drawCharacter(id, pose, x, y, u, angle, t, opts = {}) {
  const L = LOOKS[id] || LOOKS.pip;
  const flutter = 0.12 + (opts.speedK || 0.4) * 0.3;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle + (opts.wobble || 0));
  if (pose === 'fly') drawWings(u, t);

  if (pose === 'slide') {
    drawScarf(L, u * 0.45, -u * 0.72, u, t, flutter);
    if (L.kind === 'fox') drawTail(L, -u * 0.7, -u * 0.5, u, t);
    ctx.fillStyle = L.body;
    ctx.beginPath();
    ctx.ellipse(0, -u * 0.5, u * 0.8, u * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = L.belly;
    ctx.beginPath();
    ctx.ellipse(u * 0.1, -u * 0.36, u * 0.6, u * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawHead(L, u * 0.88, -u * 0.62, u * 0.9);
  } else {
    const tuck = pose === 'jump';
    const bodyY = tuck ? -u * 0.72 : -u * 0.92;
    const neckY = tuck ? -u * 1.25 : -u * 1.5;
    drawScarf(L, -u * 0.1, neckY, u, t, flutter);
    if (L.kind === 'fox') drawTail(L, -u * 0.45, bodyY + u * 0.2, u, t);
    ctx.fillStyle = L.body;
    ctx.beginPath();
    ctx.ellipse(-u * 0.05, bodyY, u * 0.5, tuck ? u * 0.5 : u * 0.66, tuck ? 0.35 : 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = L.belly;
    ctx.beginPath();
    ctx.ellipse(u * 0.14, bodyY + u * 0.06, u * 0.28, tuck ? u * 0.36 : u * 0.48, tuck ? 0.35 : 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = L.body;
    ctx.save();
    ctx.translate(-u * 0.2, bodyY - u * 0.15);
    ctx.rotate(tuck ? -1.9 + Math.sin(t * 18) * 0.2 : pose === 'fly' ? -0.9 : 0.5);
    ctx.beginPath();
    ctx.ellipse(-u * 0.05, u * 0.35, u * 0.13, u * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawHead(L, tuck ? u * 0.28 : u * 0.05, tuck ? -u * 1.42 : -u * 1.78, u);
  }
  drawSled(u);

  if (opts.shield) {
    const wob = 1 + Math.sin(t * 6) * 0.04;
    const cy = pose === 'slide' ? -u * 0.6 : -u * 0.95;
    const g = ctx.createRadialGradient(0, cy, u * 0.6, 0, cy, u * 1.9 * wob);
    g.addColorStop(0, 'rgba(124, 243, 255, 0.02)');
    g.addColorStop(0.8, 'rgba(124, 243, 255, 0.18)');
    g.addColorStop(1, 'rgba(191, 248, 255, 0.5)');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(223, 252, 255, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, cy, u * 1.9 * wob, (pose === 'slide' ? u * 1.1 : u * 1.55) * wob, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawTail(L, x, y, u, t) {
  const sway = Math.sin(t * 10) * u * 0.12;
  ctx.fillStyle = L.body;
  ctx.beginPath();
  ctx.ellipse(x - u * 0.45, y - u * 0.15 + sway, u * 0.55, u * 0.22, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(x - u * 0.9, y - u * 0.05 + sway, u * 0.18, u * 0.14, -0.25, 0, Math.PI * 2);
  ctx.fill();
}

function poseOf(r) {
  if (r.wings > 0) return 'fly';
  if (r.slide > 0) return 'slide';
  if (!r.grounded) return 'jump';
  return 'ride';
}

function drawRider(r, t) {
  const u = cam.s * 0.8;
  const x = sx(r.x);
  const y = sy(r.y);
  if (!r.grounded && !gapAt(r.terrain, r.x)) {
    const ground = heightAt(r.terrain, r.x);
    const k = clamp(1 - (r.y - ground) / 9, 0.15, 1);
    ctx.fillStyle = `rgba(10, 14, 40, ${0.3 * k})`;
    ctx.beginPath();
    ctx.ellipse(x, sy(ground) + 2, u * 1.3 * k, u * 0.28 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (r.magnet > 0) {
    const fade = Math.min(1, r.magnet / 1.5);
    ctx.save();
    ctx.strokeStyle = '#ff5a7a';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const k = (t * 1.2 + i / 3) % 1;
      ctx.globalAlpha = (1 - k) * 0.6 * fade;
      ctx.beginPath();
      ctx.arc(x, y - u, u * (1 + k * 3.2), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  const sinceTrip = r.time - r.lastStumble;
  const wobble = sinceTrip < 0.6 ? Math.sin(t * 40) * 0.18 * (1 - sinceTrip / 0.6) : 0;
  const blink = r.grace > 0 && r.wings === 0 && Math.floor(t * 16) % 2 === 0;
  if (blink) ctx.globalAlpha = 0.55;
  drawCharacter(r.character, poseOf(r), x, y, u, r.angle, t, { shield: r.shield, wobble, speedK: Math.min(1, r.speed / 48) });
  ctx.globalAlpha = 1;
  if (sinceTrip < 1.2) {
    ctx.fillStyle = '#ffe14a';
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * u * 0.6, y - u * 2.3 + Math.sin(a) * u * 0.2, u * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrail(r) {
  if (r.phase !== 'ride') return;
  if (particles.length > 400) return;
  if (r.grounded && Math.random() < (quality.level ? 0.4 : 0.9)) {
    particles.push({ x: r.x - 1, y: r.y + 0.2, vx: -r.speed * 0.15 + (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, life: 0.5, max: 0.5, color: '#ffffff', size: 0.12 + Math.random() * 0.1 });
  }
  if (r.wings > 0 || r.cocoa > 0) {
    particles.push({ x: r.x - 0.6, y: r.y + 0.9, vx: -r.speed * 0.05, vy: (Math.random() - 0.5) * 2, life: 0.6, max: 0.6, color: r.wings > 0 ? `hsl(${(clock * 400) % 360}, 100%, 70%)` : '#ffa06b', size: 0.2 });
  }
}

function drawParticles(dt) {
  const u = cam.s;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy -= 14 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    const s = Math.max(1.5, p.size * u);
    ctx.fillRect(sx(p.x) - s / 2, sy(p.y) - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}

function drawPopups(dt) {
  ctx.textAlign = 'center';
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.t += dt;
    if (p.t > 1.1) { popups.splice(i, 1); continue; }
    const k = p.t / 1.1;
    const size = Math.round(clamp(cam.s * 1.1, 14, 24) * p.size * (k < 0.12 ? 0.7 + k * 2.5 : 1));
    ctx.globalAlpha = 1 - k * k;
    ctx.font = `900 ${size}px system-ui, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(6, 8, 24, 0.8)';
    const x = sx(p.x);
    const y = sy(p.y) - k * 40;
    ctx.strokeText(p.text, x, y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, x, y);
  }
  ctx.globalAlpha = 1;
}

// ---------- Drawing: chase, weather and HUD ----------

function drawAvalanche(r, t, dt) {
  const target = mode === 'dying' ? -6 : 40 - 35.5 * r.threat;
  avalancheGap += (target - avalancheGap) * Math.min(1, dt * (mode === 'dying' ? 3 : 2.5));
  const front = sx(r.x - avalancheGap);
  if (front > -30) {
    ctx.save();
    const g = ctx.createLinearGradient(front - view.w * 0.4, 0, front, 0);
    g.addColorStop(0, '#c9dcff');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-20, -20);
    for (let y = -20; y <= view.h + 20; y += 14) {
      const bump = Math.sin(y * 0.045 + t * 7) * 16 + Math.sin(y * 0.12 - t * 11) * 8;
      ctx.lineTo(front + bump, y);
    }
    ctx.lineTo(-20, view.h + 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 14; i++) {
      const y = ((i * 97 + t * 260) % (view.h + 80)) - 40;
      const rr = 14 + ((i * 31) % 22);
      ctx.beginPath();
      ctx.arc(front + Math.sin(t * 5 + i) * 12 + 6, y, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (r.threat > 0 && mode === 'play') {
    const a = r.threat * 0.5;
    const v = ctx.createLinearGradient(0, 0, view.w * 0.35, 0);
    v.addColorStop(0, `rgba(255, 60, 90, ${a})`);
    v.addColorStop(1, 'rgba(255, 60, 90, 0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, view.w * 0.35, view.h);
  }
}

function drawSnowfall(r, dt) {
  const drift = r.phase === 'ride' ? r.speed * 0.004 : 0.01;
  const n = reduceMotion || quality.level ? 30 : flakes.length;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < n; i++) {
    const f = flakes[i];
    f.y += dt * (0.04 + 0.06 * f.s);
    f.x += dt * (-drift * f.s + Math.sin(clock * 0.8 + f.p) * 0.012);
    f.x -= Math.floor(f.x);
    f.y -= Math.floor(f.y);
    ctx.globalAlpha = 0.25 + 0.45 * f.s;
    ctx.beginPath();
    ctx.arc(f.x * view.w, f.y * view.h, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSpeedLines(r) {
  if (reduceMotion || quality.level || r.phase !== 'ride') return;
  const k = clamp((r.speed - 26) / 20, 0, 1);
  if (!k) return;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.16 * k})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const y = hash(i * 7 + 1) * view.h;
    const len = (60 + hash(i * 3) * 140) * k;
    const sp = (900 + hash(i) * 900) * (0.6 + k);
    const x = view.w + 200 - ((clock * sp + hash(i * 5) * 4000) % (view.w + 400));
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
  }
  ctx.stroke();
}

function drawWarning(r) {
  if (r.threat <= 0 || mode !== 'play') return;
  const pulse = 0.85 + 0.15 * Math.sin(clock * 10);
  ctx.save();
  ctx.fillStyle = `rgba(255, 60, 90, ${0.92 * pulse})`;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  pill(8, 10, 176, 40, 20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('◀ AVALANCHE CLOSE', 22, 27);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText("Don't trip again!", 22, 41);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(22, 45, 140 * r.threat, 2);
  ctx.restore();
}

function drawPowerHud(r) {
  if (r.phase !== 'ride') return;
  const s = r.stats;
  const list = [];
  if (r.wings > 0) list.push({ kind: 'wings', label: 'WINGS', frac: r.wings / s.wingsTime });
  if (r.magnet > 0) list.push({ kind: 'magnet', label: 'MAGNET', frac: r.magnet / s.magnetTime });
  if (r.cocoa > 0) list.push({ kind: 'cocoa', label: '2× FISH', frac: r.cocoa / s.cocoaTime });
  if (r.shield) list.push({ kind: 'shield', label: 'SHIELD', frac: 1 });
  const narrow = view.w < 560;
  let x = view.w - 10;
  let y = narrow && r.threat > 0 ? 58 : 12;
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const p of list) {
    const color = ITEMS[p.kind].color;
    const w = ctx.measureText(p.label).width + 46;
    if (x - w < (narrow ? 8 : 200)) { x = view.w - 10; y += 38; }
    x -= w;
    ctx.fillStyle = 'rgba(6, 8, 24, 0.75)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    pill(x, y, w, 30, 15);
    ctx.fill();
    ctx.stroke();
    drawItem(p.kind, x + 16, y + 15, 12, clock, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(p.label, x + 32, y + 19);
    if (p.frac < 1) {
      ctx.fillStyle = color;
      ctx.fillRect(x + 32, y + 23, (w - 44) * p.frac, 2);
    }
    x -= 8;
  }
}

function nextThreat(r) {
  const T = r.terrain;
  let best = null;
  let bestDist = 26;
  for (const g of T.gaps) {
    if (g.x1 < r.x) continue;
    if (g.x0 - r.x < bestDist) { best = 'gap'; bestDist = g.x0 - r.x; }
    break;
  }
  for (let i = r.cursor.hazards; i < T.hazards.length; i++) {
    const h = T.hazards[i];
    if (h.hit || h.x < r.x) continue;
    if (h.x - r.x < bestDist) best = h.kind;
    break;
  }
  return best;
}

function hintText(r) {
  if (mode !== 'play' || profile.runs > 2 || r.wings > 0) return '';
  const next = nextThreat(r);
  const t = touchMode;
  if (!next) return r.time < 5 ? (t ? 'Tap or swipe up to jump · swipe down to slide' : '↑ or Space to jump · ↓ to slide') : '';
  if (next === 'gap') return 'Crevasse! Jump right before the edge';
  if (next === 'wall') return 'Ice wall: jump, then jump again in the air';
  if (HAZARDS[next].yb > 0) return t ? 'Swipe down to slide under' : 'Press ↓ to slide under';
  return t ? 'Tap or swipe up to jump' : 'Press ↑ or Space to jump';
}

function drawHint(r) {
  const text = hintText(r);
  hintTimer = text ? Math.min(1, hintTimer + 0.08) : Math.max(0, hintTimer - 0.05);
  if (!hintTimer || !text) return;
  ctx.save();
  ctx.globalAlpha = hintTimer;
  ctx.font = `800 ${view.w < 500 ? 14 : 16}px system-ui, sans-serif`;
  const w = Math.min(view.w - 24, ctx.measureText(text).width + 36);
  ctx.fillStyle = 'rgba(6, 8, 24, 0.78)';
  pill(view.w / 2 - w / 2, view.h - 58, w, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, view.w / 2, view.h - 33, w - 20);
  ctx.restore();
}

// Live keycaps so keyboard players can see their presses register.
function drawKeys(dt) {
  keyFlash.jump = Math.max(0, keyFlash.jump - dt);
  keyFlash.slide = Math.max(0, keyFlash.slide - dt);
  if (touchMode || mode !== 'play' || view.w < 760 || view.h < 380) return;
  const caps = [['↑', 'jump', keyFlash.jump], ['↓', 'slide', keyFlash.slide]];
  const kw = 44;
  const kh = 40;
  ctx.save();
  caps.forEach(([sym, label, lit], i) => {
    const x = view.w - 18 - (caps.length - i) * (kw + 10) + 10;
    const y = view.h - kh - 30;
    const press = lit > 0 ? 3 : 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    pill(x, y + 4, kw, kh, 9);
    ctx.fill();
    ctx.fillStyle = lit > 0 ? '#22d3ff' : 'rgba(244, 246, 255, 0.9)';
    pill(x, y + press, kw, kh, 9);
    ctx.fill();
    ctx.fillStyle = '#071022';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sym, x + kw / 2, y + press + 27);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText(label, x + kw / 2, y + kh + 18);
  });
  ctx.restore();
}

function render(r, dt) {
  const pal = palette(cam.x);
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.save();
  if (shake > 0 && !reduceMotion) ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
  drawSky(pal, clock, dt);
  drawRidge(pal.hills[0], 0.12, 0.12, 0.9, 0.5, 14);
  drawRidge(pal.hills[1], 0.28, 0.1, 1.4, 0.62, 24);
  drawDecor(r, pal, clock);
  drawTerrain(r, pal);
  drawGaps(r, pal);
  drawMarkers(r, clock);
  drawHazards(r, clock, false);
  drawPickups(r, clock);
  drawTrail(r);
  drawParticles(dt);
  drawRider(r, clock);
  drawHazards(r, clock, true);
  drawFlyers(r, dt);
  drawSpeedLines(r);
  drawSnowfall(r, dt);
  drawAvalanche(r, clock, dt);
  drawPopups(dt);
  ctx.restore();
  drawWarning(r);
  drawPowerHud(r);
  drawHint(r);
  drawKeys(dt);
}

// ---------- Menu art ----------

// Paint the pickups and obstacles into small images for the menu's legend.
function iconURL(paint) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  ctx = c.getContext('2d');
  ctx.scale(2, 2);
  try { paint(); } finally { ctx = screenCtx; }
  return c.toDataURL();
}

function renderPortraits() {
  for (const c of CHARACTERS) {
    portraits[c.id] = iconURL(() => drawCharacter(c.id, 'ride', 34, 52, 20, 0, 0.3, { speedK: 0.3 }), 72, 60);
  }
}

function renderLegend() {
  if (!ui.legend) return;
  const grab = [
    ['Fish', '+1 each', () => drawFish(26, 24, 16, 0, 0)],
    ['Golden fish', '+5', () => drawFish(26, 24, 14, 0, 0, true)],
    ...Object.entries(ITEMS).map(([k, it]) => [it.name, it.desc, () => drawItem(k, 24, 24, 16, 0, 0)]),
  ];
  const jump = [
    ['Rocks & logs', 'Jump', () => { drawLog(30, 34, 11); drawRock(14, 42, 9); }],
    ['Snowmen', 'Jump', () => drawSnowman(24, 46, 19, 0)],
    ['Crevasse', 'Jump at the edge', () => { ctx.fillStyle = '#eaf4ff'; ctx.fillRect(0, 26, 14, 22); ctx.fillRect(34, 26, 14, 22); ctx.fillStyle = '#070b24'; ctx.fillRect(14, 26, 20, 22); }],
    ['Ice wall', 'Double jump', () => drawWall(24, 46, 12.5)],
  ];
  const duck = [
    ['Skua', 'Slide under', () => drawBird(26, 24, 20, 0.1, 0)],
    ['Icicles', 'Slide under', () => drawCurtain(24, 46, 15, 0)],
  ];
  const cell = ([name, desc, paint]) => `<div class="lg"><img src="${iconURL(paint)}" alt="" width="40" height="40"><span><b>${name}</b><small>${desc}</small></span></div>`;
  ui.legend.innerHTML = `<div class="lg-group"><h3>Grab</h3><div class="lg-row">${grab.map(cell).join('')}</div></div>
    <div class="lg-group"><h3>Dodge</h3><div class="lg-row">${jump.map(cell).join('')}${duck.map(cell).join('')}</div>
    <p class="muted small">Tripping brings the avalanche close; trip again before it falls back and it's over. Walls and crevasses end the run.</p></div>`;
}

// ---------- HUD ----------

const hudCache = {};
function setText(key, el, value) {
  if (hudCache[key] !== value) {
    hudCache[key] = value;
    el.textContent = value;
  }
}

function updateHud(r) {
  setText('dist', ui.dist, Math.floor(r.distance) + ' m');
  setText('best', ui.best, Math.max(bestFor(r.diff.id), Math.floor(r.distance)) + ' m');
  setText('fish', ui.fish, String(r.coins));
  setText('speed', ui.speed, Math.round(r.speed * 3.6) + ' km/h');
}

// ---------- Main loop ----------
//
// The sim ticks at a fixed 120 Hz but screens refresh at 60, 90, 120 or 144 Hz, so a frame can land
// after zero, one or two ticks. Drawing the rider where it was a fraction of a tick ago, blended
// between the last two ticks, keeps the scroll speed even from frame to frame instead of juddering.

let renderAlpha = 1;

function remember(r) {
  r.prevX = r.x;
  r.prevY = r.y;
  r.prevAngle = r.angle;
}

function drawFrame(r, dt) {
  renderAlpha = clamp(acc / STEP, 0, 1);
  const x = r.x;
  const y = r.y;
  const angle = r.angle;
  if (r.prevX !== undefined && Math.abs(x - r.prevX) < 5) {
    r.x = r.prevX + (x - r.prevX) * renderAlpha;
    r.y = r.prevY + (y - r.prevY) * renderAlpha;
    r.angle = r.prevAngle + (angle - r.prevAngle) * renderAlpha;
  }
  updateCamera(r, dt);
  render(r, dt);
  r.x = x;
  r.y = y;
  r.angle = angle;
}

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  shake = Math.max(0, shake - dt * 1.8);
  adaptQuality(dt);

  if (mode === 'menu' || !run) {
    if (!demo) startDemo();
    acc += dt;
    while (acc >= STEP) {
      remember(demo);
      step(demo, STEP, autopilot(demo));
      handleEvents(demo, false);
      acc -= STEP;
      if (demo.phase === 'over') { startDemo(); acc = 0; break; }
    }
    drawFrame(demo, dt);
    setAmbience(0, 0);
  } else {
    if (mode === 'play') {
      acc += dt;
      while (acc >= STEP) {
        remember(run);
        step(run, STEP, input);
        input.jump = false;
        input.slide = false;
        handleEvents(run, true);
        acc -= STEP;
        if (run.phase === 'over') { endRun(); acc = 0; remember(run); break; }
      }
    } else {
      acc = 0;
      if (mode === 'dying') {
        overTimer -= dt;
        if (/crevasse/.test(run.cause)) run.y -= 14 * dt;
        if (overTimer <= 0) showOver();
      }
      remember(run);
    }
    drawFrame(run, dt);
    updateHud(run);
    setAmbience(mode === 'play' ? clamp(run.speed / 48, 0, 1) * 0.25 : 0, mode === 'play' ? run.threat * 0.5 : 0);
  }
  requestAnimationFrame(frame);
}

ui.btnMute.setAttribute('aria-pressed', String(settings.muted));
ui.best.textContent = bestFor(profile.difficulty) + ' m';
renderPortraits();
renderLegend();
showScreen('menu');
window.__auroraSled = { get run() { return run; }, get mode() { return mode; }, input, cam, view, quality, autopilot, heightAt };
requestAnimationFrame(frame);

})();
