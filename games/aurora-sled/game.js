/* Generated from sim.mjs and game.mjs. Edit those files, then run npm run check. */
(function () {
  const sim = (function () {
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

const STEP = 1 / 120;
const GRAVITY = 22;
const DIVE = 2.6;
const BIOME_LENGTH = 1000;
const MAX_SPEED = 96;
const START_Y = 24;
const AVALANCHE_START = -70;

const BIOMES = Object.freeze([
  { name: 'Aurora Valley', sky: ['#060b2a', '#1b2a6b'], aurora: ['#2ee6a6', '#22d3ff'], snow: ['#eaf4ff', '#9fb7e8'], rim: '#7cf3ff', hills: ['#14204f', '#223377'] },
  { name: 'Crystal Pass', sky: ['#0b0826', '#3a1f6e'], aurora: ['#9b5cff', '#ff3ea5'], snow: ['#f3ecff', '#b9a3ec'], rim: '#d4a8ff', hills: ['#22164e', '#3b2479'] },
  { name: 'Ember Ridge', sky: ['#1a0716', '#5a1f3c'], aurora: ['#ff7a3d', '#ffb020'], snow: ['#fff1ea', '#e6b7a8'], rim: '#ffc28a', hills: ['#3a1230', '#5c2246'] },
  { name: 'Polar Night', sky: ['#02050f', '#0d2238'], aurora: ['#a3e635', '#2ee6a6'], snow: ['#e6fbff', '#8fc3d6'], rim: '#b6ff7a', hills: ['#0a1c2c', '#123247'] },
  { name: 'Starfall Peaks', sky: ['#070418', '#24104a'], aurora: ['#22d3ff', '#ff3ea5'], snow: ['#eef0ff', '#a6acf0'], rim: '#9fe8ff', hills: ['#191245', '#2a1d66'] },
]);

const UPGRADES = Object.freeze([
  { id: 'sling', name: 'Slingshot', blurb: 'Launch faster', base: 15, growth: 1.55, max: 12 },
  { id: 'wax', name: 'Runner wax', blurb: 'Less snow drag', base: 20, growth: 1.6, max: 12 },
  { id: 'wings', name: 'Wing cape', blurb: 'Longer glides', base: 25, growth: 1.6, max: 12 },
  { id: 'magnet', name: 'Fish magnet', blurb: 'Wider pickup', base: 12, growth: 1.5, max: 10 },
]);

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

// ---------- Profile and upgrades ----------

function createProfile() {
  return { bank: 0, best: 0, runs: 0, totalDistance: 0, levels: { sling: 0, wax: 0, wings: 0, magnet: 0 }, history: [] };
}

function normalizeProfile(raw) {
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

function statsFor(levels) {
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
function runPayout(run) {
  return run.coins + Math.floor(run.distance / 25);
}

function finishRun(profile, run, now = 0) {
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

function createTerrain(seed) {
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

function biomeAt(x) {
  return Math.max(0, Math.floor(x / BIOME_LENGTH));
}

function extendTerrain(t, x) {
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
function groundAt(t, x) {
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

function heightAt(t, x) {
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

function createRun(seed, levels, best = 0) {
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

const PERFECT_LAUNCH = 0.9;

// A swing that lingers near full power, so the perfect window is fair on a phone.
function aimPower(time) {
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

function avalancheTarget(time, biome) {
  return Math.min(14 + 0.36 * time + 1.2 * biome, MAX_SPEED - 8);
}

// input: { hold: boolean, press: boolean } — press is true only on the frame the hold began.
function step(run, dt, input) {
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
function autopilot(run) {
  if (run.phase === 'aim') return { hold: run.power > 0.96, press: run.power > 0.96 };
  if (!run.grounded) return { hold: true, press: false };
  return { hold: run.vy < -0.5, press: false };
}

    return { STEP, BIOMES, UPGRADES, BIOME_LENGTH, PERFECT_LAUNCH, MAX_SPEED, createRun, step, heightAt, autopilot, statsFor, normalizeProfile, upgradeCost, buyUpgrade, finishRun };
  })();
  const { STEP, BIOMES, UPGRADES, BIOME_LENGTH, PERFECT_LAUNCH, MAX_SPEED, createRun, step, heightAt, autopilot, statsFor, normalizeProfile, upgradeCost, buyUpgrade, finishRun } = sim;
const PROFILE_KEY = 'auroraSled.profile.v1';
const SETTINGS_KEY = 'auroraSled.settings.v1';
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
const ctx = canvas.getContext('2d');
const wrap = $('boardWrap');
const overlay = $('overlay');
const ui = {
  dist: $('dist'), best: $('best'), fish: $('fish'), speed: $('speed'),
  banner: $('banner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
  newRecord: $('newRecord'), cause: $('cause'),
  finalDist: $('finalDist'), finalBest: $('finalBest'), finalFish: $('finalFish'), finalPerfects: $('finalPerfects'),
  payout: $('payout'), menuStats: $('menuStats'),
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
function buzz(pattern) {
  if (settings.muted || !navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch (e) { /* not allowed */ }
}

let coinChain = 0;
let coinChainAt = 0;
const sfx = {
  launch: (perfect) => { burst(0.5, 2400, 0.3); tone(perfect ? 520 : 380, 0.35, 'triangle', 0.18, 500); },
  coin: (now) => {
    coinChain = now - coinChainAt < 0.45 ? Math.min(coinChain + 1, 12) : 0;
    coinChainAt = now;
    tone(880 * Math.pow(2, coinChain / 12), 0.12, 'triangle', 0.12);
  },
  perfect: (streak) => [0, 4, 7, 12].forEach((n, i) => tone(523 * Math.pow(2, (n + Math.min(streak, 6)) / 12), 0.16, 'square', 0.07, 0, i * 0.05)),
  rush: () => [0, 4, 7, 11, 14].forEach((n, i) => tone(392 * Math.pow(2, n / 12), 0.4, 'sawtooth', 0.06, 0, i * 0.04)),
  rough: () => { tone(140, 0.18, 'sine', 0.3, -60); burst(0.2, 600, 0.2); },
  bonk: () => { tone(90, 0.3, 'square', 0.18, -40); burst(0.3, 900, 0.35); },
  smash: () => { burst(0.35, 3000, 0.3); tone(660, 0.2, 'triangle', 0.12, 400); },
  ring: () => tone(500, 0.35, 'sine', 0.2, 900),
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
const input = { hold: false, press: false };
const cam = { x: 0, y: 20, s: 14, lead: 0 };
const view = { w: 800, h: 450, dpr: 1 };
let particles = [];
let popups = [];
let shake = 0;
let clock = 0;
let hintTimer = 0;
let rushFlash = 0;

const newSeed = () => (Math.random() * 2 ** 31) >>> 0;

function startDemo() {
  demo = createRun(newSeed(), { sling: 4, wax: 4, wings: 4, magnet: 4 }, profile.best);
  resetCamera(demo);
}

function resetCamera(r) {
  cam.x = r.x;
  cam.y = r.y;
  cam.lead = 0;
  cam.s = Math.min(view.h / 40, view.w / 60);
  particles = [];
  popups = [];
}

function startRun() {
  initAudio();
  run = createRun(newSeed(), profile.levels, profile.best);
  resetCamera(run);
  mode = 'play';
  hintTimer = 0;
  input.hold = false;
  input.press = false;
  showScreen(null);
  track('game-start', { runs: profile.runs });
}

function endRun() {
  lastResult = finishRun(profile, run, Date.now());
  saveProfile();
  track('game-over', { distance: lastResult.distance, fish: lastResult.earned, perfects: run.perfects });
  mode = 'dying';
  overTimer = 1.1;
}

function showOver() {
  mode = 'over';
  const r = lastResult;
  ui.finalDist.textContent = r.distance + ' m';
  ui.finalBest.textContent = profile.best + ' m';
  ui.finalFish.textContent = '+' + r.earned;
  ui.finalPerfects.textContent = run.perfects + (run.bestStreak > 1 ? ' (x' + run.bestStreak + ')' : '');
  ui.payout.textContent = run.coins + ' fish caught + ' + Math.floor(run.distance / 25) + ' for distance';
  ui.cause.textContent = run.cause;
  ui.newRecord.classList.toggle('hidden', !r.newBest);
  renderShops();
  showScreen('over');
}

function setPaused(p) {
  if (p && mode === 'play') {
    mode = 'paused';
    input.hold = false;
    showScreen('paused');
  } else if (!p && mode === 'paused') {
    mode = 'play';
    showScreen(null);
  }
}

function showScreen(name) {
  overlay.classList.toggle('show', !!name);
  for (const s of overlay.querySelectorAll('.screen')) s.classList.toggle('hidden', s.dataset.screen !== name);
  if (name === 'menu') renderShops();
}

// ---------- Shop ----------

const STAT_TEXT = {
  sling: (lv) => Math.round(statsFor({ sling: lv }).launch * 3.6) + ' km/h launch',
  wax: (lv) => Math.round((1 - statsFor({ wax: lv }).drag / statsFor({}).drag) * 100) + '% less drag',
  wings: (lv) => Math.round((1 - statsFor({ wings: lv }).glide / statsFor({}).glide) * 100) + '% floatier',
  magnet: (lv) => statsFor({ magnet: lv }).magnet.toFixed(1) + ' m pickup',
};

function renderShops() {
  for (const el of document.querySelectorAll('[data-shop]')) {
    const cards = UPGRADES.map((u) => {
      const lv = profile.levels[u.id];
      const cost = upgradeCost(u.id, lv);
      const maxed = !Number.isFinite(cost);
      const afford = !maxed && profile.bank >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="up" data-id="${u.id}">
        <div class="up-head"><b>${u.name}</b><span class="lv">Lv ${lv}</span></div>
        <div class="pips" aria-hidden="true">${pips}</div>
        <div class="up-stat">${STAT_TEXT[u.id](lv)}${maxed ? '' : ' <span class="next">&rarr; ' + STAT_TEXT[u.id](lv + 1).split(' ')[0] + '</span>'}</div>
        <button class="buy" type="button" data-buy="${u.id}" ${afford ? '' : 'disabled'} aria-label="Upgrade ${u.name}${maxed ? ' (maxed)' : ' for ' + cost + ' fish'}">
          ${maxed ? 'Maxed' : '<span class="fish-ico" aria-hidden="true"></span>' + cost}
        </button>
      </div>`;
    }).join('');
    el.innerHTML = `<div class="shop-head"><h3>Upgrades</h3><span class="bank"><span class="fish-ico" aria-hidden="true"></span><b>${profile.bank}</b> fish</span></div><div class="ups">${cards}</div>`;
  }
  if (ui.menuStats) {
    ui.menuStats.textContent = profile.runs
      ? `Best ${profile.best} m · ${profile.runs} run${profile.runs === 1 ? '' : 's'} · ${(profile.totalDistance / 1000).toFixed(1)} km sledded`
      : 'Your first run is waiting.';
  }
}

overlay.addEventListener('click', (e) => {
  const buy = e.target.closest('[data-buy]');
  if (buy) {
    initAudio();
    const id = buy.dataset.buy;
    if (buyUpgrade(profile, id)) {
      saveProfile();
      sfx.buy();
      track('upgrade', { id, level: profile.levels[id] });
      renderShops();
      const card = overlay.querySelector(`.screen:not(.hidden) .up[data-id="${id}"]`);
      if (card) card.classList.add('bought');
    }
    return;
  }
  const action = e.target.closest('[data-action]');
  if (!action) return;
  initAudio();
  sfx.click();
  if (action.dataset.action === 'start') startRun();
  else if (action.dataset.action === 'resume') setPaused(false);
  else if (action.dataset.action === 'menu') { mode = 'menu'; startDemo(); showScreen('menu'); }
});

// ---------- Input ----------

function pressDown() {
  if (mode !== 'play') return;
  if (!input.hold) input.press = true;
  input.hold = true;
}
function pressUp() {
  input.hold = false;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button > 0) return;
  e.preventDefault();
  initAudio();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  pressDown();
});
canvas.addEventListener('pointerup', pressUp);
canvas.addEventListener('pointercancel', pressUp);
canvas.addEventListener('lostpointercapture', pressUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const HOLD_KEYS = new Set(['Space', 'ArrowDown', 'ArrowUp', 'KeyS', 'KeyW']);
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
  if (HOLD_KEYS.has(e.code)) {
    e.preventDefault();
    if (e.repeat) return;
    initAudio();
    if (mode === 'play') pressDown();
    else if ((mode === 'menu' || mode === 'over') && e.code === 'Space' && !(e.target.closest && e.target.closest('button'))) startRun();
    return;
  }
  if (e.code === 'Enter' && (mode === 'menu' || mode === 'over') && !(e.target && e.target.closest && e.target.closest('button'))) {
    e.preventDefault();
    startRun();
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (mode === 'play') setPaused(true);
    else if (mode === 'paused') setPaused(false);
  } else if (e.code === 'KeyM') {
    setMuted(!settings.muted);
  } else if (e.code === 'KeyR' && (mode === 'paused' || mode === 'over')) {
    startRun();
  }
});
window.addEventListener('keyup', (e) => {
  if (HOLD_KEYS.has(e.code)) pressUp();
});
window.addEventListener('blur', () => { pressUp(); setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pressUp(); setPaused(true); } });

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
  if (reduceMotion) n = Math.ceil(n / 3);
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

function handleEvents(r, live) {
  for (const e of r.events) {
    switch (e.type) {
      case 'launch':
        if (live) {
          sfx.launch(e.perfect);
          popup(e.perfect ? 'PERFECT LAUNCH' : Math.round(e.power * 100) + '% pull', r.x, r.y + 3, e.perfect ? '#ffe14a' : '#cfe8ff', e.perfect ? 1.3 : 1);
        }
        spray(r.x, r.y, 30, '#ffffff', 10, 3);
        break;
      case 'coin':
        if (live) sfx.coin(clock);
        spray(e.x, e.y, 5, '#ffd34d', 4, 1, 0.4, 0.14);
        break;
      case 'perfect':
        if (live) { sfx.perfect(e.streak); buzz(12); }
        popup(e.streak > 1 ? `PERFECT x${e.streak}` : 'PERFECT', e.x, e.y + 3.5, '#ffe14a', 1 + Math.min(e.streak, 5) * 0.08);
        spray(e.x, e.y, 18, '#9ff7ff', 8, 4);
        break;
      case 'rush':
        if (live) { sfx.rush(); rushFlash = 1; buzz([20, 40, 20]); }
        popup('AURORA RUSH', r.x, r.y + 6, '#ff7bd5', 1.5);
        break;
      case 'rough':
        if (live) { sfx.rough(); shake = Math.max(shake, 0.35); }
        popup('Rough landing', e.x, e.y + 3, '#ffb38a', 0.85);
        spray(e.x, e.y, 22, '#ffffff', 7, 3);
        break;
      case 'land':
        spray(e.x, e.y, 10, '#ffffff', 5, 2);
        break;
      case 'air':
        popup(`BIG AIR +${e.bonus}`, e.x, e.y + 5, '#7cf3ff', 1.1);
        break;
      case 'ring':
        if (live) sfx.ring();
        popup(`BOOST +${e.bonus}`, e.x, e.y + 2, '#7cf3ff', 1.1);
        spray(e.x, e.y, 24, '#7cf3ff', 9, 0);
        break;
      case 'bonk':
        if (live) { sfx.bonk(); shake = Math.max(shake, 0.6); buzz(45); }
        popup('BONK', e.x, e.y + 3, '#ff6a6a', 1.1);
        spray(e.x, e.y + 0.5, 20, '#8e7cc3', 8, 5, 0.8, 0.25);
        break;
      case 'smash':
        if (live) sfx.smash();
        popup('SMASH', e.x, e.y + 3, '#ff7bd5', 1.1);
        spray(e.x, e.y + 0.5, 26, '#d4a8ff', 12, 6, 0.9, 0.25);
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

function resize() {
  const rect = wrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.w = Math.max(1, Math.round(rect.width));
  view.h = Math.max(1, Math.round(rect.height));
  view.dpr = dpr;
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
}
new ResizeObserver(resize).observe(wrap);
resize();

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

const sx = (x) => (x - cam.x) * cam.s + view.w * 0.32;
const sy = (y) => view.h * 0.55 - (y - cam.y) * cam.s;
const wx = (px) => (px - view.w * 0.32) / cam.s + cam.x;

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

function updateCamera(r, dt) {
  const speed = Math.hypot(r.vx, r.vy);
  const ground = heightAt(r.terrain, r.x);
  const alt = Math.max(0, r.y - ground);
  const metres = clamp(34 + speed * 0.42 + alt * 1.05, 34, 120);
  // Portrait phones are limited by width: keep enough slope ahead in view.
  const targetS = Math.min(view.h / metres, view.w / (metres * 1.5));
  cam.s += (targetS - cam.s) * Math.min(1, dt * 1.6);
  const leadTarget = clamp(r.vx * 0.32, -4, 26);
  cam.lead += (leadTarget - cam.lead) * Math.min(1, dt * 2);
  cam.x = r.x + cam.lead;
  const ahead = heightAt(r.terrain, r.x + 24);
  const targetY = (r.y * 0.6 + ahead * 0.4) + metres * 0.04;
  cam.y += (targetY - cam.y) * Math.min(1, dt * 3.2);
}

// ---------- Drawing ----------

function drawSky(pal, t) {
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
}

function drawRidge(color, parallax, height, freq, offset) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, view.h);
  for (let x = 0; x <= view.w + 8; x += 8) {
    const w = (x + cam.x * cam.s * parallax) / 100;
    const y = view.h * offset - (Math.sin(w * freq) * 0.5 + Math.sin(w * freq * 2.3 + 1.7) * 0.3 + Math.sin(w * freq * 5.1) * 0.12) * view.h * height;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(view.w, view.h);
  ctx.closePath();
  ctx.fill();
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
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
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

function drawFish(x, y, u, t, phase) {
  const s = clamp(u * 0.55, 5, 11);
  const bob = Math.sin(t * 4 + phase) * s * 0.25;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(255, 211, 77, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 0.8, 0);
  ctx.lineTo(-s * 1.6, -s * 0.6);
  ctx.lineTo(-s * 1.6, s * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1a1204';
  ctx.beginPath();
  ctx.arc(s * 0.45, -s * 0.12, s * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPickups(r, t) {
  const left = wx(-30);
  const right = wx(view.w + 30);
  const u = cam.s;
  const T = r.terrain;

  for (let i = lowerBound(T.rings, left); i < T.rings.length && T.rings[i].x < right; i++) {
    const ring = T.rings[i];
    if (ring.taken) continue;
    const x = sx(ring.x);
    const y = sy(ring.y);
    const rad = ring.r * u;
    ctx.save();
    ctx.lineWidth = Math.max(3, u * 0.35);
    ctx.strokeStyle = 'rgba(124, 243, 255, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y, rad * 0.42, rad, 0, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(8, u * 0.9);
    ctx.stroke();
    ctx.strokeStyle = `hsl(${(t * 120) % 360}, 100%, 75%)`;
    ctx.lineWidth = Math.max(3, u * 0.3);
    ctx.stroke();
    ctx.restore();
  }

  for (let i = lowerBound(T.rocks, left); i < T.rocks.length && T.rocks[i].x < right; i++) {
    const rock = T.rocks[i];
    if (rock.hit) continue;
    const x = sx(rock.x);
    const y = sy(rock.y) + 2;
    const s = rock.size * u;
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
  }

  for (let i = lowerBound(T.coins, left); i < T.coins.length && T.coins[i].x < right; i++) {
    const c = T.coins[i];
    if (!c.taken) drawFish(sx(c.x), sy(c.y), u, t, c.x);
  }
}

function drawRider(r, t, pull = 0) {
  const u = clamp(cam.s * 1.3, 16, 36);
  const x = sx(r.x - pull);
  const y = sy(r.y);
  const crouch = r.holding && r.phase === 'ride' ? 1 : 0;
  const speed = Math.hypot(r.vx, r.vy);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-r.angle);

  if (r.rush > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsla(${(t * 300) % 360}, 100%, 65%, 0.35)`;
    ctx.beginPath();
    ctx.ellipse(-u * 0.2, -u * 1.0, u * 2.2, u * 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Scarf streaming behind.
  ctx.strokeStyle = '#ff3ea5';
  ctx.lineWidth = u * 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const neckY = crouch ? -u * 1.25 : -u * 1.5;
  ctx.moveTo(-u * 0.1, neckY);
  const flutter = 0.12 + Math.min(speed / MAX_SPEED, 1) * 0.3;
  for (let i = 1; i <= 4; i++) ctx.lineTo(-u * (0.1 + i * 0.38), neckY + Math.sin(t * 16 + i * 1.3) * u * flutter + i * u * 0.05);
  ctx.stroke();

  // Body.
  const bodyY = crouch ? -u * 0.72 : -u * 0.92;
  ctx.fillStyle = '#141a33';
  ctx.beginPath();
  ctx.ellipse(-u * 0.05, bodyY, u * 0.5, crouch ? u * 0.5 : u * 0.66, crouch ? 0.35 : 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f6ff';
  ctx.beginPath();
  ctx.ellipse(u * 0.14, bodyY + u * 0.06, u * 0.28, crouch ? u * 0.36 : u * 0.48, crouch ? 0.35 : 0, 0, Math.PI * 2);
  ctx.fill();

  // Flipper: swept back when diving, waving up when flying free.
  ctx.fillStyle = '#141a33';
  ctx.save();
  ctx.translate(-u * 0.2, bodyY - u * 0.15);
  ctx.rotate(crouch ? 1.3 : r.grounded ? 0.5 : -0.6 + Math.sin(t * 14) * 0.25);
  ctx.beginPath();
  ctx.ellipse(-u * 0.05, u * 0.35, u * 0.13, u * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Head.
  const headX = crouch ? u * 0.28 : u * 0.05;
  const headY = crouch ? -u * 1.42 : -u * 1.78;
  ctx.fillStyle = '#141a33';
  ctx.beginPath();
  ctx.arc(headX, headY, u * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f6ff';
  ctx.beginPath();
  ctx.arc(headX + u * 0.17, headY - u * 0.05, u * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#070814';
  ctx.beginPath();
  ctx.arc(headX + u * 0.21, headY - u * 0.05, u * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.moveTo(headX + u * 0.32, headY + u * 0.02);
  ctx.lineTo(headX + u * 0.66, headY + u * 0.12);
  ctx.lineTo(headX + u * 0.3, headY + u * 0.2);
  ctx.closePath();
  ctx.fill();
  // Beanie.
  ctx.fillStyle = '#22d3ff';
  ctx.beginPath();
  ctx.arc(headX, headY - u * 0.08, u * 0.39, Math.PI * 1.05, Math.PI * 1.95);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe14a';
  ctx.beginPath();
  ctx.arc(headX - u * 0.1, headY - u * 0.5, u * 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Sled.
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
  ctx.beginPath();
  ctx.moveTo(-u * 1.2, -u * 0.04);
  ctx.lineTo(u * 1.0, -u * 0.04);
  ctx.quadraticCurveTo(u * 1.4, -u * 0.04, u * 1.45, -u * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawSlingshot(r, t) {
  const u = clamp(cam.s * 1.3, 16, 36);
  const baseX = sx(-3);
  const baseY = sy(heightAt(r.terrain, -3));
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = u * 0.28;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.lineTo(baseX, baseY - u * 1.6);
  ctx.moveTo(baseX, baseY - u * 1.6);
  ctx.lineTo(baseX - u * 0.5, baseY - u * 2.8);
  ctx.moveTo(baseX, baseY - u * 1.6);
  ctx.lineTo(baseX + u * 0.5, baseY - u * 2.8);
  ctx.stroke();
  const pull = r.power * 3.2;
  const hx = sx(r.x - pull) + u * 0.9;
  const hy = sy(r.y) - u * 0.4;
  ctx.strokeStyle = r.power >= PERFECT_LAUNCH ? '#ffe14a' : '#ff3ea5';
  ctx.lineWidth = Math.max(2, u * 0.12);
  ctx.beginPath();
  ctx.moveTo(baseX - u * 0.5, baseY - u * 2.8);
  ctx.lineTo(hx, hy);
  ctx.lineTo(baseX + u * 0.5, baseY - u * 2.8);
  ctx.stroke();
  drawRider(r, t, pull);

  // Power meter.
  const mh = clamp(view.h * 0.32, 90, 180);
  const mw = 16;
  const mx = Math.min(view.w - 50, sx(r.x) + u * 4);
  const my = sy(r.y) - u * 2 - mh;
  ctx.fillStyle = 'rgba(6, 8, 24, 0.7)';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  pill(mx - 4, my - 4, mw + 8, mh + 8, 10);
  ctx.fill();
  ctx.stroke();
  const zone = (1 - PERFECT_LAUNCH) * mh;
  ctx.fillStyle = 'rgba(255, 225, 74, 0.28)';
  ctx.fillRect(mx, my, mw, zone);
  const fh = r.power * mh;
  const fg = ctx.createLinearGradient(0, my + mh, 0, my);
  fg.addColorStop(0, '#22d3ff');
  fg.addColorStop(0.7, '#ff3ea5');
  fg.addColorStop(1, '#ffe14a');
  ctx.fillStyle = fg;
  ctx.fillRect(mx, my + mh - fh, mw, fh);
  ctx.fillStyle = '#ffe14a';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MAX', mx + mw / 2, my - 10);
  const pulse = 1 + Math.sin(t * 8) * 0.06;
  ctx.save();
  ctx.translate(mx + mw / 2, my + mh + 26);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText('TAP!', 0, 0);
  ctx.restore();
}

function drawAvalanche(r, t) {
  const front = sx(r.avalanche);
  const gap = r.x - r.avalanche;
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
  if (gap < 90 && r.phase === 'ride') {
    const a = clamp(1 - gap / 90, 0, 1) * 0.55;
    const v = ctx.createLinearGradient(0, 0, view.w * 0.35, 0);
    v.addColorStop(0, `rgba(255, 60, 90, ${a})`);
    v.addColorStop(1, 'rgba(255, 60, 90, 0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, view.w * 0.35, view.h);
  }
  if (front < 10 && r.phase === 'ride') {
    const danger = gap < 60;
    const y = 30;
    ctx.save();
    ctx.fillStyle = danger ? 'rgba(255, 60, 90, 0.92)' : 'rgba(6, 8, 24, 0.72)';
    ctx.strokeStyle = danger ? '#ffffff' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.5;
    pill(8, y - 18, 128, 36, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('◀ AVALANCHE', 22, y - 2);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(Math.max(0, Math.round(gap)) + ' m behind', 22, y + 12);
    ctx.restore();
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

function drawTrail(r) {
  if (r.phase !== 'ride') return;
  const speed = Math.hypot(r.vx, r.vy);
  if (r.grounded && speed > 8 && Math.random() < 0.9) {
    particles.push({ x: r.x - 1, y: r.y + 0.2, vx: -r.vx * 0.15 + (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, life: 0.5, max: 0.5, color: '#ffffff', size: 0.16 + Math.random() * 0.14 });
  }
  if (r.rush > 0) {
    particles.push({ x: r.x - 0.5, y: r.y + 0.8, vx: -r.vx * 0.05, vy: (Math.random() - 0.5) * 2, life: 0.6, max: 0.6, color: `hsl(${(clock * 400) % 360}, 100%, 70%)`, size: 0.35 });
  }
}

function drawHudCanvas(r, t) {
  if (r.phase !== 'ride') return;
  if (r.streak > 0 || r.rush > 0) {
    const label = r.rush > 0 ? 'AURORA RUSH · fish x2' : `Perfect streak x${r.streak}`;
    ctx.font = '800 13px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 28;
    const x = view.w / 2 - w / 2;
    const y = view.w < 560 ? 56 : 12;
    ctx.fillStyle = r.rush > 0 ? `hsla(${(t * 200) % 360}, 90%, 55%, 0.9)` : 'rgba(6, 8, 24, 0.7)';
    pill(x, y, w, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(label, view.w / 2, y + 19);
    if (r.rush > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x + 14, y + 24, (w - 28) * (r.rush / 2.2), 2);
    }
  }
  if (rushFlash > 0) {
    ctx.fillStyle = `rgba(255, 123, 213, ${rushFlash * 0.25})`;
    ctx.fillRect(0, 0, view.w, view.h);
  }
}

function hintText(r) {
  if (mode !== 'play' || profile.runs > 2) return '';
  if (r.phase === 'aim') return 'Tap when the bar hits the gold zone';
  const speed = Math.hypot(r.vx, r.vy);
  if (r.grounded && speed < 9 && r.time > 2) return 'Stuck? Hold while sliding down to rock out of the dip';
  if (r.time < 14) return 'Hold to dive on the way down · let go on the way up';
  return '';
}

function drawHint(r) {
  const text = hintText(r);
  hintTimer = text ? Math.min(1, hintTimer + 0.05) : Math.max(0, hintTimer - 0.05);
  if (!hintTimer || !text) return;
  ctx.save();
  ctx.globalAlpha = hintTimer;
  ctx.font = `700 ${view.w < 500 ? 13 : 15}px system-ui, sans-serif`;
  const w = Math.min(view.w - 24, ctx.measureText(text).width + 32);
  ctx.fillStyle = 'rgba(6, 8, 24, 0.72)';
  pill(view.w / 2 - w / 2, view.h - 54, w, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, view.w / 2, view.h - 31, w - 20);
  ctx.restore();
}

function render(r, dt) {
  const pal = palette(cam.x);
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.save();
  if (shake > 0 && !reduceMotion) ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
  drawSky(pal, clock);
  drawRidge(pal.hills[0], 0.12, 0.12, 0.9, 0.58);
  drawRidge(pal.hills[1], 0.28, 0.1, 1.4, 0.7);
  drawMarkers(r, clock);
  drawTerrain(r, pal);
  drawPickups(r, clock);
  drawTrail(r);
  drawParticles(dt);
  if (r.phase === 'aim') drawSlingshot(r, clock);
  else drawRider(r, clock);
  drawAvalanche(r, clock);
  drawPopups(dt);
  ctx.restore();
  drawHudCanvas(r, clock);
  drawHint(r);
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
  setText('best', ui.best, Math.max(profile.best, Math.floor(r.distance)) + ' m');
  setText('fish', ui.fish, String(r.coins));
  setText('speed', ui.speed, Math.round(Math.hypot(r.vx, r.vy) * 3.6) + ' km/h');
}

// ---------- Main loop ----------

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  shake = Math.max(0, shake - dt * 1.8);
  rushFlash = Math.max(0, rushFlash - dt * 2.5);

  if (mode === 'menu' || !run) {
    if (!demo) startDemo();
    acc += dt;
    while (acc >= STEP) {
      step(demo, STEP, autopilot(demo));
      handleEvents(demo, false);
      acc -= STEP;
      if (demo.phase === 'over') { startDemo(); break; }
    }
    updateCamera(demo, dt);
    render(demo, dt);
    setAmbience(0, 0);
  } else {
    if (mode === 'play') {
      acc += dt;
      while (acc >= STEP) {
        step(run, STEP, input);
        input.press = false;
        handleEvents(run, true);
        acc -= STEP;
        if (run.phase === 'over') { endRun(); acc = 0; break; }
      }
    } else if (mode === 'dying') {
      overTimer -= dt;
      run.avalanche += 40 * dt;
      if (overTimer <= 0) showOver();
    } else {
      acc = 0;
    }
    updateCamera(run, dt);
    render(run, dt);
    updateHud(run);
    const speed = Math.hypot(run.vx, run.vy);
    const gap = run.x - run.avalanche;
    setAmbience(mode === 'play' ? clamp(speed / MAX_SPEED, 0, 1) * 0.25 : 0, mode === 'play' ? clamp(1 - gap / 140, 0, 1) * 0.5 : 0);
  }
  requestAnimationFrame(frame);
}

ui.btnMute.setAttribute('aria-pressed', String(settings.muted));
ui.best.textContent = profile.best + ' m';
showScreen('menu');
requestAnimationFrame(frame);

})();
