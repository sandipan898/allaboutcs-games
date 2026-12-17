// Aurora Sled — a side-scrolling snow runner: terrain, obstacles, power-ups and the economy.
//
// The loop borrows from Subway Surfers, turned on its side: the sled runs on its
// own and gets faster, you jump (double jump in the air) and slide. Tripping on
// an obstacle lets the avalanche roll up right behind you, and tripping again
// before it falls back ends the run. Ice walls and crevasses end it at once.
// Fish from every run buy longer-lasting power-ups and new characters.
//
// Units are metres and seconds, with y pointing up.

export const STEP = 1 / 120;
export const GRAVITY = 62;
export const JUMP_V = 19.5;
export const DOUBLE_V = 16;
export const SLAM_V = -34;
export const SLIDE_TIME = 0.75;
export const STAND_H = 1.6;
export const SLIDE_H = 0.7;
export const HALF_W = 0.45;
export const FLY_HEIGHT = 7;
export const BIOME_LENGTH = 1000;
const BUFFER = 0.14;
const COYOTE = 0.09;

export const DIFFICULTIES = Object.freeze({
  easy: { id: 'easy', name: 'Easy', start: 13, ramp: 0.004, max: 30, density: 0.75, window: 5, payout: 0.8 },
  normal: { id: 'normal', name: 'Normal', start: 16, ramp: 0.006, max: 40, density: 1, window: 7, payout: 1 },
  hard: { id: 'hard', name: 'Hard', start: 19, ramp: 0.008, max: 48, density: 1.3, window: 9, payout: 1.5 },
});

export const BIOMES = Object.freeze([
  { name: 'Aurora Valley', sky: ['#060b2a', '#1b2a6b'], aurora: ['#2ee6a6', '#22d3ff'], snow: ['#eaf4ff', '#9fb7e8'], rim: '#7cf3ff', hills: ['#14204f', '#223377'] },
  { name: 'Crystal Pass', sky: ['#0b0826', '#3a1f6e'], aurora: ['#9b5cff', '#ff3ea5'], snow: ['#f3ecff', '#b9a3ec'], rim: '#d4a8ff', hills: ['#22164e', '#3b2479'] },
  { name: 'Ember Ridge', sky: ['#1a0716', '#5a1f3c'], aurora: ['#ff7a3d', '#ffb020'], snow: ['#fff1ea', '#e6b7a8'], rim: '#ffc28a', hills: ['#3a1230', '#5c2246'] },
  { name: 'Polar Night', sky: ['#02050f', '#0d2238'], aurora: ['#a3e635', '#2ee6a6'], snow: ['#e6fbff', '#8fc3d6'], rim: '#b6ff7a', hills: ['#0a1c2c', '#123247'] },
  { name: 'Starfall Peaks', sky: ['#070418', '#24104a'], aurora: ['#22d3ff', '#ff3ea5'], snow: ['#eef0ff', '#a6acf0'], rim: '#9fe8ff', hills: ['#191245', '#2a1d66'] },
]);

export const UPGRADES = Object.freeze([
  { id: 'magnet', name: 'Fish magnet', blurb: 'Magnet lasts longer', base: 40, growth: 1.7, max: 8 },
  { id: 'wings', name: 'Aurora wings', blurb: 'Fly for longer', base: 50, growth: 1.7, max: 8 },
  { id: 'cocoa', name: 'Hot cocoa', blurb: 'Double fish lasts longer', base: 40, growth: 1.7, max: 8 },
  { id: 'lucky', name: 'Lucky scarf', blurb: 'More power-ups', base: 60, growth: 1.8, max: 6 },
]);

export const CHARACTERS = Object.freeze([
  { id: 'pip', name: 'Pip', species: 'Penguin', cost: 0, perk: 'All-rounder' },
  { id: 'nova', name: 'Nova', species: 'Puffin', cost: 400, perk: 'Higher double jump' },
  { id: 'ember', name: 'Ember', species: 'Arctic fox', cost: 800, perk: 'Magnet pulls from further' },
  { id: 'bruno', name: 'Bruno', species: 'Polar bear', cost: 1400, perk: 'Starts every run with a shield' },
]);

// How tall and wide each obstacle is, in metres above the snow at its foot.
// Tripping costs speed and brings the avalanche close; crashing ends the run.
export const HAZARDS = Object.freeze({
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

export function mulberry32(seed) {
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

export function createProfile() {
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

export function normalizeProfile(raw) {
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

export function upgradeCost(id, level) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u || level >= u.max) return Infinity;
  return Math.round((u.base * Math.pow(u.growth, level)) / 5) * 5;
}

export function buyUpgrade(profile, id) {
  const level = profile.levels[id];
  const cost = upgradeCost(id, level);
  if (!Number.isFinite(cost) || profile.bank < cost) return false;
  profile.bank -= cost;
  profile.levels[id] = level + 1;
  return true;
}

// Buying a character also picks it; picking one you own is free.
export function chooseCharacter(profile, id) {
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

export function statsFor(levels, character = 'pip') {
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
export function runPayout(run) {
  return Math.round((run.coins + Math.floor(run.distance / 25)) * run.diff.payout);
}

export function finishRun(profile, run, now = 0) {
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

export function speedAt(diff, x) {
  return Math.min(diff.max, diff.start + diff.ramp * Math.max(0, x));
}

export function createTerrain(seed, difficulty = 'normal', luck = 1) {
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

export function biomeAt(x) {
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

export function extendTerrain(t, x) {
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
export function groundAt(t, x) {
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

export function heightAt(t, x) {
  return groundAt(t, x).y;
}

export function gapAt(t, x) {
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

export function createRun(seed, opts = {}) {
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
export function step(run, dt, input) {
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
export function autopilot(run) {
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
