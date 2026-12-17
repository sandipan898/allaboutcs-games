// Aurora Sled — terrain, sled physics, pickups and the upgrade economy.
//
// The loop borrows from the hill-sliders that keep topping the arcade charts:
// one input, two meanings. Holding presses the sled into the snow, so holding
// on a downhill and letting go on an uphill turns every hill into speed.
// Landing along a downslope is a "perfect", three in a row start a rush, and
// an avalanche that slowly speeds up behind you ends every run. Coins from a
// run buy permanent upgrades, so a bad run still moves you forward.
//
// Units are metres and seconds, with y pointing up.

export const STEP = 1 / 120;
export const GRAVITY = 22;
export const DIVE = 2.6;
export const BIOME_LENGTH = 1000;
export const MAX_SPEED = 96;
export const START_Y = 24;
export const AVALANCHE_START = -70;

export const BIOMES = Object.freeze([
  { name: 'Aurora Valley', sky: ['#060b2a', '#1b2a6b'], aurora: ['#2ee6a6', '#22d3ff'], snow: ['#eaf4ff', '#9fb7e8'], rim: '#7cf3ff', hills: ['#14204f', '#223377'] },
  { name: 'Crystal Pass', sky: ['#0b0826', '#3a1f6e'], aurora: ['#9b5cff', '#ff3ea5'], snow: ['#f3ecff', '#b9a3ec'], rim: '#d4a8ff', hills: ['#22164e', '#3b2479'] },
  { name: 'Ember Ridge', sky: ['#1a0716', '#5a1f3c'], aurora: ['#ff7a3d', '#ffb020'], snow: ['#fff1ea', '#e6b7a8'], rim: '#ffc28a', hills: ['#3a1230', '#5c2246'] },
  { name: 'Polar Night', sky: ['#02050f', '#0d2238'], aurora: ['#a3e635', '#2ee6a6'], snow: ['#e6fbff', '#8fc3d6'], rim: '#b6ff7a', hills: ['#0a1c2c', '#123247'] },
  { name: 'Starfall Peaks', sky: ['#070418', '#24104a'], aurora: ['#22d3ff', '#ff3ea5'], snow: ['#eef0ff', '#a6acf0'], rim: '#9fe8ff', hills: ['#191245', '#2a1d66'] },
]);

export const UPGRADES = Object.freeze([
  { id: 'sling', name: 'Slingshot', blurb: 'Launch faster', base: 15, growth: 1.55, max: 12 },
  { id: 'wax', name: 'Runner wax', blurb: 'Less snow drag', base: 20, growth: 1.6, max: 12 },
  { id: 'wings', name: 'Wing cape', blurb: 'Longer glides', base: 25, growth: 1.6, max: 12 },
  { id: 'magnet', name: 'Fish magnet', blurb: 'Wider pickup', base: 12, growth: 1.5, max: 10 },
]);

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

// ---------- Profile and upgrades ----------

export function createProfile() {
  return { bank: 0, best: 0, runs: 0, totalDistance: 0, levels: { sling: 0, wax: 0, wings: 0, magnet: 0 }, history: [] };
}

export function normalizeProfile(raw) {
  const p = createProfile();
  if (!raw || typeof raw !== 'object') return p;
  const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  p.bank = num(raw.bank);
  p.best = num(raw.best);
  p.runs = num(raw.runs);
  p.totalDistance = num(raw.totalDistance);
  for (const u of UPGRADES) p.levels[u.id] = Math.min(u.max, num(raw.levels && raw.levels[u.id]));
  if (Array.isArray(raw.history)) {
    p.history = raw.history
      .filter((h) => h && Number.isFinite(h.distance))
      .slice(0, 8)
      .map((h) => ({ distance: num(h.distance), coins: num(h.coins), at: num(h.at) }));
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

export function statsFor(levels) {
  const l = (id) => (levels && levels[id]) || 0;
  return {
    launch: 20 + 2.2 * l('sling'),
    friction: 0.04 * (1 - 0.05 * l('wax')),
    drag: 0.0034 * (1 - 0.06 * l('wax')),
    glide: 0.9 - 0.03 * l('wings'),
    airDrag: 0.0034 * (1 - 0.06 * l('wings')),
    magnet: 1.6 + 0.55 * l('magnet'),
  };
}

// Coins a finished run pays out: every fish picked up plus one per 25 m.
export function runPayout(run) {
  return run.coins + Math.floor(run.distance / 25);
}

export function finishRun(profile, run, now = 0) {
  const earned = runPayout(run);
  const distance = Math.floor(run.distance);
  const newBest = distance > profile.best;
  profile.bank += earned;
  profile.runs += 1;
  profile.totalDistance += distance;
  if (newBest) profile.best = distance;
  profile.history.unshift({ distance, coins: earned, at: now });
  profile.history.length = Math.min(profile.history.length, 8);
  return { earned, distance, newBest };
}

// ---------- Terrain ----------
//
// Hills are keypoints that alternate between crests and dips around a centre
// line that slopes gently down. Neighbouring keypoints are joined by half a
// cosine wave, which keeps the ground smooth and gives an exact slope.

function centreY(x) {
  return -0.1 * x;
}

export function createTerrain(seed) {
  const t = {
    rng: mulberry32(seed),
    keys: [{ x: -160, y: START_Y, crest: true }, { x: 0, y: START_Y, crest: true }],
    coins: [],
    rings: [],
    rocks: [],
  };
  extendTerrain(t, 600);
  return t;
}

export function biomeAt(x) {
  return Math.max(0, Math.floor(x / BIOME_LENGTH));
}

export function extendTerrain(t, x) {
  const { keys, rng } = t;
  while (keys[keys.length - 1].x < x) {
    const prev = keys[keys.length - 1];
    const biome = biomeAt(prev.x);
    const crest = !prev.crest;
    const ease = Math.min(1, 0.45 + Math.max(0, prev.x) / 600);
    const amp = Math.min(8 + 1.2 * biome, 15) * (0.75 + 0.5 * rng()) * ease;
    const half = (40 + 22 * rng()) * (1 + 0.1 * Math.min(biome, 6));
    const kx = prev.x + (keys.length === 2 ? 46 : half);
    const key = { x: kx, y: centreY(kx) + (crest ? amp : -amp), crest };
    keys.push(key);
    decorate(t, prev, key, biome);
  }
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

// Returns ground height, slope (dy/dx) and curvature (d²y/dx²) at x.
export function groundAt(t, x) {
  const keys = t.keys;
  const i = segmentIndex(keys, x);
  const a = keys[i];
  const b = keys[i + 1];
  const w = b.x - a.x;
  const u = clamp((x - a.x) / w, 0, 1);
  const dy = b.y - a.y;
  const k = Math.PI / w;
  return {
    y: a.y + (dy * (1 - Math.cos(Math.PI * u))) / 2,
    slope: (dy / 2) * k * Math.sin(Math.PI * u),
    curve: (dy / 2) * k * k * Math.cos(Math.PI * u),
  };
}

export function heightAt(t, x) {
  return groundAt(t, x).y;
}

function decorate(t, a, b, biome) {
  const { rng } = t;
  const ground = (x) => {
    const w = b.x - a.x;
    const u = (x - a.x) / w;
    return a.y + ((b.y - a.y) * (1 - Math.cos(Math.PI * u))) / 2;
  };
  if (b.x < 40) return;
  const downhill = a.crest && !b.crest;
  const w = b.x - a.x;

  if (downhill && rng() < 0.6) {
    // An arc of fish just past the crest: the line you get by letting go.
    const n = 6;
    const lift = 2.6 + rng() * 2.2;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const x = a.x + 3 + f * w * 0.42;
      t.coins.push({ x, y: Math.max(ground(x), a.y) + 1.2 + lift * Math.sin(Math.PI * f), taken: false });
    }
  } else if (rng() < 0.45) {
    // A row hugging the snow: the line you get by holding.
    const n = 5;
    for (let i = 0; i < n; i++) {
      const x = a.x + w * (0.25 + 0.12 * i);
      t.coins.push({ x, y: ground(x) + 1.1, taken: false });
    }
  }

  if (downhill && a.x > 180 && rng() < 0.2) {
    const x = a.x + w * 0.45;
    t.rings.push({ x, y: a.y + 7 + rng() * 6, r: 2.6, taken: false });
  }

  if (!downhill && a.x > 320 && rng() < Math.min(0.15 + 0.04 * biome, 0.35)) {
    const x = a.x + w * (0.2 + rng() * 0.3);
    t.rocks.push({ x, y: ground(x), size: 0.9 + rng() * 0.6, hit: false });
  }
}

// ---------- Runs ----------

export function createRun(seed, levels, best = 0) {
  const terrain = createTerrain(seed);
  return {
    seed,
    stats: statsFor(levels),
    best,
    terrain,
    phase: 'aim',
    aimTime: 0,
    power: 0,
    time: 0,
    x: -6,
    y: START_Y + 0.4,
    vx: 0,
    vy: 0,
    grounded: true,
    airTime: 0,
    holding: false,
    angle: 0,
    distance: 0,
    coins: 0,
    perfects: 0,
    streak: 0,
    bestStreak: 0,
    rush: 0,
    biome: 0,
    avalanche: AVALANCHE_START,
    avalancheSpeed: 0,
    cursor: { coins: 0, rings: 0, rocks: 0 },
    events: [],
    cause: '',
  };
}

export const PERFECT_LAUNCH = 0.9;

// A swing that lingers near full power, so the perfect window is fair on a phone.
export function aimPower(time) {
  return (1 - Math.cos(time * Math.PI * 1.5)) / 2;
}

function launch(run) {
  const p = run.power;
  const perfect = p >= PERFECT_LAUNCH;
  const speed = run.stats.launch * (0.45 + 0.55 * p) * (perfect ? 1.15 : 1);
  const ang = (24 * Math.PI) / 180;
  run.vx = speed * Math.cos(ang);
  run.vy = speed * Math.sin(ang);
  run.x = 0;
  run.y = START_Y + 0.6;
  run.grounded = false;
  run.airTime = 0;
  run.phase = 'ride';
  run.events.push({ type: 'launch', power: p, perfect });
}

export function avalancheTarget(time, biome) {
  return Math.min(14 + 0.36 * time + 1.2 * biome, MAX_SPEED - 8);
}

// input: { hold: boolean, press: boolean } — press is true only on the frame the hold began.
export function step(run, dt, input) {
  if (run.phase === 'aim') {
    run.aimTime += dt;
    run.power = aimPower(run.aimTime);
    if (input.press) launch(run);
    return;
  }
  if (run.phase !== 'ride') return;

  const s = run.stats;
  const hold = !!input.hold;
  run.holding = hold;
  run.time += dt;
  extendTerrain(run.terrain, run.x + 420);

  const wasGrounded = run.grounded;
  // Diving only pushes forward, so rocking backwards can never carry you over the last crest.
  const dive = hold && run.vx > 0;
  const g = GRAVITY * (dive ? DIVE : wasGrounded ? 1 : s.glide);
  run.vy -= g * dt;

  if (run.rush > 0) {
    run.rush = Math.max(0, run.rush - dt);
    const sp = Math.hypot(run.vx, run.vy) || 1;
    run.vx += (run.vx / sp) * 7 * dt;
    run.vy += (run.vy / sp) * 7 * dt;
  }

  const sp = Math.hypot(run.vx, run.vy);
  const dragK = wasGrounded ? s.drag : s.airDrag;
  const damp = Math.max(0, 1 - dragK * sp * dt);
  run.vx *= damp;
  run.vy *= damp;

  run.x += run.vx * dt;
  run.y += run.vy * dt;

  const gr = groundAt(run.terrain, run.x);
  const len = Math.hypot(1, gr.slope);
  const tx = 1 / len;
  const ty = gr.slope / len;
  const nx = -ty;
  const ny = tx;

  if (run.y <= gr.y) {
    const vn = run.vx * nx + run.vy * ny;
    let vt = run.vx * tx + run.vy * ty;
    if (!wasGrounded && run.airTime > 0.25) {
      const total = Math.hypot(vt, vn) || 1;
      const ratio = Math.abs(vn) / total;
      const downhill = gr.slope * Math.sign(vt || 1) < -0.15;
      if (ratio < 0.3 && downhill) {
        vt *= 1.05;
        run.perfects++;
        run.streak++;
        run.bestStreak = Math.max(run.bestStreak, run.streak);
        const bonus = Math.min(run.streak, 5);
        run.coins += bonus;
        run.events.push({ type: 'perfect', streak: run.streak, bonus, x: run.x, y: gr.y });
        if (run.streak % 3 === 0) {
          run.rush = 2.2;
          run.events.push({ type: 'rush', streak: run.streak });
        }
      } else if (gr.slope * Math.sign(vt || 1) > 0.25 && ratio > 0.35) {
        vt *= 0.88;
        run.streak = 0;
        run.events.push({ type: 'rough', x: run.x, y: gr.y });
      } else {
        run.events.push({ type: 'land', x: run.x, y: gr.y });
      }
      if (run.airTime > 1.8) {
        const bonus = Math.floor(run.airTime * 2);
        run.coins += bonus;
        run.events.push({ type: 'air', seconds: run.airTime, bonus, x: run.x, y: gr.y });
      }
    }
    const fr = s.friction * GRAVITY * tx * dt;
    vt = Math.abs(vt) <= fr ? 0 : vt - Math.sign(vt) * fr;
    run.vx = vt * tx;
    run.vy = vt * ty;
    run.y = gr.y;
    run.grounded = true;
    run.airTime = 0;
  } else {
    run.grounded = run.y - gr.y < 0.02 && wasGrounded;
    if (!run.grounded) run.airTime += dt;
  }

  const speed = Math.hypot(run.vx, run.vy);
  if (speed > MAX_SPEED) {
    run.vx *= MAX_SPEED / speed;
    run.vy *= MAX_SPEED / speed;
  }

  const target = run.grounded ? Math.atan(gr.slope) : Math.atan2(run.vy, Math.max(Math.abs(run.vx), 1));
  run.angle += (target - run.angle) * Math.min(1, dt * (run.grounded ? 18 : 5));

  collect(run);

  if (run.x > run.distance) run.distance = run.x;
  const biome = biomeAt(run.distance);
  if (biome !== run.biome) {
    run.biome = biome;
    run.coins += 10;
    run.events.push({ type: 'biome', biome, name: BIOMES[biome % BIOMES.length].name, bonus: 10 });
  }

  // A big lead is worth having, but the avalanche never drops far enough back to forget.
  const gap = run.x - run.avalanche;
  const want = avalancheTarget(run.time, run.biome) + Math.max(0, gap - 260) * 0.05;
  run.avalancheSpeed += (want - run.avalancheSpeed) * Math.min(1, dt * 1.5);
  run.avalanche += run.avalancheSpeed * dt;
  if (run.x <= run.avalanche) {
    run.phase = 'over';
    run.cause = speed < 4 ? 'You stalled in a dip and the avalanche rolled over you.' : 'The avalanche caught you.';
    run.events.push({ type: 'over', cause: run.cause });
  }
}

function collect(run) {
  const t = run.terrain;
  const c = run.cursor;
  const r2 = run.stats.magnet * run.stats.magnet;
  const mult = run.rush > 0 ? 2 : 1;

  while (c.coins < t.coins.length && t.coins[c.coins].x < run.x - run.stats.magnet - 2) c.coins++;
  for (let i = c.coins; i < t.coins.length; i++) {
    const f = t.coins[i];
    if (f.x > run.x + run.stats.magnet + 1) break;
    if (f.taken) continue;
    const dx = f.x - run.x;
    const dy = f.y - (run.y + 0.6);
    if (dx * dx + dy * dy <= r2) {
      f.taken = true;
      run.coins += mult;
      run.events.push({ type: 'coin', x: f.x, y: f.y, value: mult });
    }
  }

  while (c.rings < t.rings.length && t.rings[c.rings].x < run.x - 4) c.rings++;
  for (let i = c.rings; i < t.rings.length; i++) {
    const ring = t.rings[i];
    if (ring.x > run.x + 4) break;
    if (ring.taken) continue;
    const dx = ring.x - run.x;
    const dy = ring.y - (run.y + 0.6);
    if (dx * dx + dy * dy <= ring.r * ring.r) {
      ring.taken = true;
      const sp = Math.hypot(run.vx, run.vy) || 1;
      run.vx += (run.vx / sp) * 9;
      run.vy += (run.vy / sp) * 9;
      run.coins += 5 * mult;
      run.events.push({ type: 'ring', x: ring.x, y: ring.y, bonus: 5 * mult });
    }
  }

  while (c.rocks < t.rocks.length && t.rocks[c.rocks].x < run.x - 3) c.rocks++;
  for (let i = c.rocks; i < t.rocks.length; i++) {
    const rock = t.rocks[i];
    if (rock.x > run.x + 1.2) break;
    if (rock.hit) continue;
    if (Math.abs(rock.x - run.x) < 1.2 && run.y - rock.y < rock.size * 1.1) {
      rock.hit = true;
      if (run.rush > 0) {
        run.events.push({ type: 'smash', x: rock.x, y: rock.y });
      } else {
        run.vx *= 0.78;
        run.vy *= 0.78;
        run.streak = 0;
        run.events.push({ type: 'bonk', x: rock.x, y: rock.y });
      }
    }
  }
}

// The intended technique: hold while heading down or flying, let go while climbing.
// Used by the checks and by the menu's attract mode.
export function autopilot(run) {
  if (run.phase === 'aim') return { hold: run.power > 0.96, press: run.power > 0.96 };
  if (!run.grounded) return { hold: true, press: false };
  return { hold: run.vy < -0.5, press: false };
}
