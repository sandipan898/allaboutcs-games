/* Generated from sim.mjs and game.mjs. Edit those files, then run npm run check. */
(function () {
  const sim = (function () {
// Neon Muncher — maze, movement, and ghost minds.
//
// The 1980 maze chase stayed addictive for reasons that still hold:
// four predators with different targets (not one shared brain), no real
// pathfinding (they take the locally shorter exit, so they can be juked),
// scatter/chase waves so the attack has valleys, a power pellet that flips
// who is hunting whom, and a siren that climbs as the maze empties.
// Speed and difficulty here ease upward every level instead of jumping.

// Board density works like Neon Serpent: the stage stays the same, and Wide → Close
// adds cells so every wall, light, and muncher gets smaller. Classic is the 28×31 maze.
const GRID_BOARDS = Object.freeze([
  { cols: 20, rows: 22 },
  { cols: 28, rows: 31 },
  { cols: 36, rows: 40 },
  { cols: 44, rows: 49 },
]);
let COLS = GRID_BOARDS[1].cols;
let ROWS = GRID_BOARDS[1].rows;

function applyGrid(index) {
  const g = GRID_BOARDS[clampIndex(index, 3, 1)];
  COLS = g.cols;
  ROWS = g.rows;
  return g;
}

function bindBoard(state) {
  if (state && state.cols) {
    COLS = state.cols;
    ROWS = state.rows;
  }
}

// Scale a classic 28×31 coordinate onto the active board. Identity at Classic.
function sx(n) { return Math.max(1, Math.round(n * COLS / 28)); }
function sy(n) { return Math.max(1, Math.round(n * ROWS / 31)); }

function houseGeom() {
  const w = 8;
  const h = 5;
  const x0 = Math.floor((COLS - w) / 2);
  const y0 = Math.max(6, Math.min(ROWS - 10, Math.round((ROWS * 12) / 31)));
  return {
    x0,
    y0,
    x1: x0 + w - 1,
    y1: y0 + h - 1,
    doorX: x0 + 3,
    doorY: y0,
    porchY: y0 - 2,
    linkY: y0 - 1,
    fruitY: y0 + 5,
    fruitStreet: y0 + 6,
  };
}

const TILE = Object.freeze({
  FLOOR: 0,
  WALL: 1,
  DOOR: 2,
  HOUSE: 3,
  ICE: 4,
  TUNNEL: 5,
  SHUTTER: 6,
  PHASE: 7,
  RIFT: 8,
  TAR: 9,
  BOOST: 10,
  VOLT: 11,
});

const UP = Object.freeze({ x: 0, y: -1 });
const LEFT = Object.freeze({ x: -1, y: 0 });
const DOWN = Object.freeze({ x: 0, y: 1 });
const RIGHT = Object.freeze({ x: 1, y: 0 });
// Tie-break order matches the arcade: up, left, down, right.
const DIRS = Object.freeze([UP, LEFT, DOWN, RIGHT]);

const SPEED_PRESETS = Object.freeze([
  { id: 'leisure', label: 'Leisure', base: 5.35, growth: 0.034 },
  { id: 'arcade', label: 'Arcade', base: 7.3, growth: 0.048 },
  { id: 'brisk', label: 'Brisk', base: 9.0, growth: 0.06 },
  { id: 'frenzy', label: 'Frenzy', base: 10.6, growth: 0.072 },
]);

const DIFF_PRESETS = Object.freeze([
  { id: 'gentle', label: 'Gentle', ghost: 0.72, fright: 1.55, scatter: 1.48, shift: -1, elroy: 0.14 },
  { id: 'tuned', label: 'Tuned', ghost: 0.78, fright: 1.2, scatter: 1.18, shift: 0, elroy: 0.2 },
  { id: 'sharp', label: 'Sharp', ghost: 0.91, fright: 0.7, scatter: 0.66, shift: 1, elroy: 0.36 },
  { id: 'relentless', label: 'Relentless', ghost: 0.96, fright: 0.5, scatter: 0.4, shift: 2, elroy: 0.48 },
]);

const GHOST_DEFS = Object.freeze([
  { name: 'Flare', color: [1, 0.24, 0.38], role: 'Hunts the tile you stand on' },
  { name: 'Lure', color: [1, 0.46, 0.84], role: 'Aims four tiles ahead of you' },
  { name: 'Flux', color: [0.28, 0.9, 1], role: 'Mirrors Flare across your path' },
  { name: 'Drift', color: [1, 0.64, 0.2], role: 'Chases, then bolts when close' },
]);

const FRUITS = Object.freeze([
  { name: 'Cherry', points: 100, glyph: 0 },
  { name: 'Berry', points: 300, glyph: 1 },
  { name: 'Orange', points: 500, glyph: 2 },
  { name: 'Apple', points: 700, glyph: 3 },
  { name: 'Melon', points: 1000, glyph: 4 },
  { name: 'Bell', points: 2000, glyph: 5 },
  { name: 'Gem', points: 3000, glyph: 6 },
  { name: 'Star', points: 5000, glyph: 7 },
]);

const SPEED_CAP = 1.58;
const DOT = 10;
// Lights per maze for each grid size: [level 1, later levels]. Random mazes are re-rolled
// until they land within LIGHT_SLACK of this, so any two on the same grid and level take
// about the same work to clear.
const LIGHT_TARGETS = Object.freeze([[170, 175], [300, 343], [530, 560], [810, 830]]);
const LIGHT_SLACK = 0.025;
const POWER = 50;

function hazardFlags(level, diffIndex) {
  const h = level + DIFF_PRESETS[diffIndex].shift;
  return {
    shutter: h >= 2,
    ice: h >= 3,
    rift: h >= 3,
    crusher: h >= 4,
    tar: h >= 4,
    phase: h >= 5,
    boost: h >= 5,
    ghostRift: h >= 6,
    volt: h >= 7,
    prize: h >= 2,
  };
}

function blurbFor(level, diffIndex) {
  const now = hazardFlags(level, diffIndex);
  const prev = hazardFlags(Math.max(0, level - 1), diffIndex);
  if (level <= 1) return 'Flare hunts your tile. Lure aims ahead. Flux mirrors Flare. Drift bolts when you close in.';
  if (now.shutter && !prev.shutter) return 'Shutters pulse shut — on you and on them. Wait, then slip through.';
  if (now.ice && !prev.ice) return 'Ice holds your line. Reverse if you must; turns wait until you leave it.';
  if (now.rift && !prev.rift) return 'Rifts fling you across the maze. The ghosts learn them a few levels on.';
  if (now.crusher && !prev.crusher && now.tar && !prev.tar) return 'Crushers patrol a lane, and tar drags your line. Do not meet the block.';
  if (now.crusher && !prev.crusher) return 'Crushers patrol a lane. Take the dots, and do not meet the block.';
  if (now.tar && !prev.tar) return 'Tar drags your line. The hunters do not slow down for it.';
  if (now.phase && !prev.phase && now.boost && !prev.boost) return 'Phase bars blink, and boost pads kick you along your line.';
  if (now.phase && !prev.phase) return 'Phase bars blink. Cross while the gap is open.';
  if (now.boost && !prev.boost) return 'Boost pads kick you forward. Line them up before you hit one.';
  if (now.ghostRift && !prev.ghostRift) return 'The ghosts have found the rifts.';
  if (now.volt && !prev.volt) return 'Volts flare on a timer. Cross while they are dim.';
  return 'Tempo and pressure ease up together. Lights pay more as the levels climb.';
}

function lightValue(level) {
  const steps = Math.min(12, Math.max(0, (level | 0) - 1));
  return DOT + steps * 5;
}

function playerTargetSpeed(level, speedIndex) {
  const p = SPEED_PRESETS[speedIndex];
  const steps = Math.min(Math.max(level, 1) - 1, 24);
  return p.base * Math.min(SPEED_CAP, 1 + steps * p.growth);
}

function speedMeter(shown) {
  const lo = SPEED_PRESETS[0].base * 0.62;
  const hi = SPEED_PRESETS[3].base * SPEED_CAP;
  return clamp((shown - lo) / (hi - lo), 0, 1);
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function clampIndex(v, max, fallback) {
  const n = v | 0;
  return n >= 0 && n <= max ? n : fallback;
}
function idx(x, y) { return y * COLS + x; }
function opp(d) {
  if (d === UP || (d && d.y < 0 && d.x === 0)) return DOWN;
  if (d === DOWN || (d && d.y > 0 && d.x === 0)) return UP;
  if (d === LEFT || (d && d.x < 0)) return RIGHT;
  return LEFT;
}
function normX(x) { return ((x % COLS) + COLS) % COLS; }

function rand(state) {
  let x = state.seed | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.seed = x >>> 0;
  return (state.seed & 0xffffff) / 0x1000000;
}

// --- Mazes -----------------------------------------------------------------

function ascii(g, dots, start) {
  let s = '';
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (start && start.x === x && start.y === y) { s += 'P'; continue; }
      const t = g[y][x];
      const d = dots ? dots[idx(x, y)] : 0;
      if (d === 2) { s += 'O'; continue; }
      s += ' #.-hTISGAtbv'[t] || '?';
    }
    s += '\n';
  }
  return s;
}

function floodReach(base, sx, sy) {
  const seen = new Uint8Array(COLS * ROWS);
  const q = [sx, sy];
  seen[idx(sx, sy)] = 1;
  const walk = (b) => b === TILE.FLOOR || b === TILE.TUNNEL || b === TILE.ICE
    || b === TILE.SHUTTER || b === TILE.PHASE || b === TILE.RIFT
    || b === TILE.TAR || b === TILE.BOOST || b === TILE.VOLT;
  while (q.length) {
    const y = q.pop();
    const x = q.pop();
    for (let i = 0; i < 4; i++) {
      let nx = x + DIRS[i].x;
      const ny = y + DIRS[i].y;
      if (ny < 0 || ny >= ROWS) continue;
      if (nx < 0) nx = COLS - 1;
      else if (nx >= COLS) nx = 0;
      const k = idx(nx, ny);
      if (seen[k] || !walk(base[k])) continue;
      seen[k] = 1;
      q.push(nx, ny);
    }
  }
  return seen;
}

const SPECS = [
  {
    name: 'Lantern Yard',
    streets: [1, 4, 7, 10, 18, 21, 24, 29],
    shafts: [1, 5, 9, 12],
    bridges: [1, 10, 18, 29],
    tunnel: 21,
    omit: ['9:4-7', '5:21-24', '12:24-29'],
    gaps: [[7, 6, 8], [24, 2, 4]],
    salt: 1,
  },
  {
    name: 'Switchback',
    streets: [1, 4, 8, 11, 18, 22, 25, 29],
    shafts: [1, 4, 8, 12],
    bridges: [1, 11, 18, 25],
    tunnel: 22,
    omit: ['4:1-4', '8:8-11', '1:25-29', '12:18-22'],
    gaps: [[4, 9, 11], [25, 5, 7]],
    salt: 5,
  },
  {
    name: 'Glass Run',
    streets: [1, 5, 8, 11, 19, 22, 26, 29],
    shafts: [1, 6, 10, 12],
    bridges: [1, 11, 19, 29],
    tunnel: 22,
    omit: ['6:1-5', '10:5-8', '1:26-29'],
    gaps: [[8, 2, 5], [26, 7, 9]],
    salt: 9,
  },
];

function carveTemplate(spec, g, h) {
  const shaftLimit = Math.max(12, h.x0 - 1);
  const shafts = spec.shafts.filter((x) => x >= 1 && x <= shaftLimit);
  const mirrorShafts = !spec.rightShafts;
  const rightLo = spec.rightShafts ? h.x1 + 1 : 15;
  const rightShafts = (spec.rightShafts || []).filter((x) => x >= rightLo && x <= COLS - 2);
  for (const y of spec.streets) {
    for (let x = 1; x <= COLS - 2; x++) g[y][x] = TILE.FLOOR;
  }
  const rows = [...spec.streets].sort((a, b) => a - b);
  const omit = new Set(spec.omit || []);
  for (let i = 0; i < rows.length - 1; i++) {
    const y0 = rows[i];
    const y1 = rows[i + 1];
    for (const x of shafts) {
      if (omit.has(x + ':' + y0 + '-' + y1)) continue;
      for (let y = y0; y <= y1; y++) {
        g[y][x] = TILE.FLOOR;
        if (mirrorShafts) g[y][COLS - 1 - x] = TILE.FLOOR;
      }
    }
    if (!mirrorShafts) {
      for (const x of rightShafts) {
        if (omit.has(x + ':' + y0 + '-' + y1)) continue;
        for (let y = y0; y <= y1; y++) g[y][x] = TILE.FLOOR;
      }
    }
  }
  const bridges = new Set(spec.bridges || []);
  for (const y of spec.streets) {
    if (!bridges.has(y)) {
      g[y][h.doorX] = TILE.WALL;
      g[y][h.doorX + 1] = TILE.WALL;
    }
  }
  for (const [x, y, w, h] of spec.rooms || []) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        if (xx <= 0 || xx >= COLS - 1 || yy <= 0 || yy >= ROWS - 1) continue;
        if (nearHouse(xx, yy)) continue;
        g[yy][xx] = TILE.FLOOR;
      }
    }
  }
  const mirrorGaps = spec.mirror !== false;
  for (const [y, x0, x1] of spec.gaps || []) {
    for (let x = x0; x <= x1; x++) {
      if (x <= 0 || x >= COLS - 1 || y <= 0 || y >= ROWS - 1) continue;
      if (nearHouse(x, y)) continue;
      g[y][x] = TILE.WALL;
      if (!mirrorGaps) continue;
      const mx = COLS - 1 - x;
      if (mx > 0 && mx < COLS - 1 && !nearHouse(mx, y)) g[y][mx] = TILE.WALL;
    }
  }
}

function buildMaze(spec) {
  const h = houseGeom();
  const g = Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => (
    spec.open && spec.open[idx(x, y)] ? TILE.FLOOR : TILE.WALL)));
  if (!spec.open) carveTemplate(spec, g, h);

  // Ghost house, centered. Door is the only way in, and only for ghosts.
  // The porch and fruit niche are two cells wide — a doorway, not a second lane.
  for (let y = h.y0; y <= h.y1; y++) {
    for (let x = h.x0; x <= h.x1; x++) g[y][x] = TILE.WALL;
  }
  for (let y = h.y0 + 1; y <= h.y1 - 1; y++) {
    for (let x = h.x0 + 1; x <= h.x1 - 1; x++) g[y][x] = TILE.HOUSE;
  }
  g[h.doorY][h.doorX] = TILE.DOOR;
  g[h.doorY][h.doorX + 1] = TILE.DOOR;
  g[h.porchY][h.doorX] = TILE.FLOOR;
  g[h.porchY][h.doorX + 1] = TILE.FLOOR;
  g[h.linkY][h.doorX] = TILE.FLOOR;
  g[h.linkY][h.doorX + 1] = TILE.FLOOR;
  g[h.fruitY][h.doorX] = TILE.FLOOR;
  g[h.fruitY][h.doorX + 1] = TILE.FLOOR;
  g[h.fruitStreet][h.doorX] = TILE.FLOOR;
  g[h.fruitStreet][h.doorX + 1] = TILE.FLOOR;

  const ty = spec.tunnel;
  g[ty][0] = TILE.TUNNEL;
  g[ty][COLS - 1] = TILE.TUNNEL;
  if (g[ty][1] === TILE.WALL) g[ty][1] = TILE.FLOOR;
  if (g[ty][COLS - 2] === TILE.WALL) g[ty][COLS - 2] = TILE.FLOOR;

  let start = null;
  const startYs = [sy(24), sy(29), sy(21), sy(18), sy(7)];
  for (const y of spec.streets) if (!startYs.includes(y)) startYs.push(y);
  const startXs = [sx(12), sx(15), sx(8), sx(19), sx(5), sx(22)];
  for (const y of startYs) {
    if (!g[y]) continue;
    for (const x of startXs) {
      if (x <= 0 || x >= COLS - 1) continue;
      if (g[y][x] === TILE.FLOOR && !nearHouse(x, y)) { start = { x, y }; break; }
    }
    if (start) break;
  }
  if (!start) fail(spec, g, null, 'no start');

  const dots = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = g[y][x];
      if (t === TILE.FLOOR || t === TILE.TUNNEL) dots[idx(x, y)] = 1;
    }
  }
  const powers = [];
  const bottom = ROWS - 2;
  for (const [x, y] of [[1, spec.streets[0]], [COLS - 2, spec.streets[0]], [1, bottom], [COLS - 2, bottom], [1, sy(4)], [COLS - 2, sy(4)]]) {
    if (powers.length >= 4) break;
    if (g[y] && g[y][x] === TILE.FLOOR) powers.push({ x, y });
  }
  if (powers.length < 4) fail(spec, g, dots, 'need 4 energizers, have ' + powers.length);
  for (const p of powers) dots[idx(p.x, p.y)] = 2;
  dots[idx(start.x, start.y)] = 0;
  dots[idx(h.doorX, h.fruitY)] = 0;
  dots[idx(h.doorX + 1, h.fruitY)] = 0;

  placeHazards(g, dots, spec, start, ty);
  placePrizes(dots, spec, start);

  const base = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) base[idx(x, y)] = g[y][x];

  const seen = floodReach(base, start.x, start.y);
  let unreachable = 0;
  let total = 0;
  for (let i = 0; i < dots.length; i++) {
    if (!dots[i]) continue;
    total++;
    if (!seen[i]) unreachable++;
  }
  if (unreachable) fail(spec, g, dots, unreachable + ' unreachable dots');
  if (!thawTraps(base, dots, start)) fail(spec, g, dots, 'lights cut off by hazards');
  if (!seen[idx(0, ty)] || !seen[idx(COLS - 1, ty)]) fail(spec, g, dots, 'tunnel mouth unreachable');
  if (!seen[idx(h.doorX, h.fruitY)] || !seen[idx(h.doorX + 1, h.fruitY)]) fail(spec, g, dots, 'fruit niche unreachable');
  if (!seen[idx(h.doorX, h.linkY)] || !seen[idx(h.doorX + 1, h.linkY)]) fail(spec, g, dots, 'porch unreachable');

  const shutters = [];
  const phases = [];
  const rifts = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = base[idx(x, y)];
      if (t === TILE.SHUTTER) shutters.push({ x, y, amount: 0, phase: (shutters.length + 1) * 1.3 });
      else if (t === TILE.PHASE) phases.push({ x, y, amount: 0, phase: (phases.length + 1) * 1.7 });
      else if (t === TILE.RIFT) rifts.push({ x, y });
    }
  }
  if (shutters.length < 4) fail(spec, g, dots, 'too few shutters ' + shutters.length);
  if (phases.length < 2) fail(spec, g, dots, 'too few phase gates');
  if (rifts.length !== 2) fail(spec, g, dots, 'expected 2 rifts, got ' + rifts.length);

  const crushers = findCrushers(base, dots, spec);
  if (crushers.length < 1) fail(spec, g, dots, 'no crusher lane');

  // House must be sealed except for the door.
  for (let y = h.y0 + 1; y <= h.y1 - 1; y++) {
    for (let x = h.x0 + 1; x <= h.x1 - 1; x++) {
      if (base[idx(x, y)] !== TILE.HOUSE) fail(spec, g, dots, 'house punctured');
    }
  }

  return {
    name: spec.name,
    cols: COLS,
    rows: ROWS,
    base,
    dots,
    start,
    powers,
    shutters,
    phases,
    rifts,
    crushers,
    pelletTotal: total,
    fruit: { x: h.doorX + 1, y: h.fruitY + 0.5 },
    porch: { x: h.doorX, y: h.linkY },
    doorY: h.doorY,
    tunnel: ty,
    ghostSlots: [
      { x: h.doorX, y: h.linkY, ai: 'active' },
      { x: h.x0 + 2, y: h.y0 + 2, ai: 'penned' },
      { x: h.x0 + 4, y: h.y0 + 2, ai: 'penned' },
      { x: h.x0 + 6, y: h.y0 + 2, ai: 'penned' },
    ],
  };
}

function nearHouse(x, y) {
  const h = houseGeom();
  return x >= h.x0 && x <= h.x1 && y >= h.porchY && y <= h.fruitStreet;
}

function fail(spec, g, dots, msg) {
  throw new Error(spec.name + ': ' + msg + '\n' + ascii(g, dots, null));
}

const walkBase = (b) => b !== TILE.WALL && b !== TILE.HOUSE && b !== TILE.DOOR;

// Tiles a player can really get to once ice blocks turns and rifts always fire.
function reachTiles(base, start) {
  const seen = new Uint8Array(COLS * ROWS * 4);
  const got = new Uint8Array(COLS * ROWS);
  const rifts = [];
  for (let i = 0; i < base.length; i++) if (base[i] === TILE.RIFT) rifts.push(i);
  const open = (x, y) => y >= 0 && y < ROWS && walkBase(base[idx(x, y)]);
  const wrap = (x) => (x + COLS) % COLS;
  const queue = [];
  const visit = (x, y, d) => {
    const k = idx(x, y);
    got[k] = 1;
    if (seen[k * 4 + d]) return;
    seen[k * 4 + d] = 1;
    queue.push([x, y, d]);
  };
  for (let d = 0; d < 4; d++) visit(start.x, start.y, d);
  for (let i = 0; i < queue.length; i++) {
    const [x, y, d] = queue[i];
    const ahead = DIRS[d];
    if (base[idx(x, y)] === TILE.RIFT && rifts.length === 2) {
      const to = rifts[idx(x, y) === rifts[0] ? 1 : 0];
      const tx = to % COLS;
      const ty = (to / COLS) | 0;
      got[to] = 1;
      if (open(wrap(tx + ahead.x), ty + ahead.y)) visit(wrap(tx + ahead.x), ty + ahead.y, d);
      else DIRS.forEach((m, n) => { if (open(wrap(tx + m.x), ty + m.y)) visit(wrap(tx + m.x), ty + m.y, n); });
      continue;
    }
    const slide = base[idx(x, y)] === TILE.ICE && open(wrap(x + ahead.x), y + ahead.y);
    DIRS.forEach((m, n) => {
      if (slide && m.x !== ahead.x && m.x !== -ahead.x) return;
      if (open(wrap(x + m.x), y + m.y)) visit(wrap(x + m.x), y + m.y, n);
    });
  }
  return got;
}

// Melts ice junctions that would leave lights with no way in.
function thawTraps(base, dots, start) {
  for (;;) {
    const got = reachTiles(base, start);
    if (!dots.some((d, i) => d && !got[i])) return true;
    const melt = [];
    for (let i = 0; i < base.length; i++) {
      if (base[i] !== TILE.ICE || !got[i]) continue;
      if (DIRS.some((m) => m.y && walkBase(base[i + m.y * COLS]) && !got[i + m.y * COLS])) melt.push(i);
    }
    if (!melt.length) return false;
    for (const i of melt) base[i] = TILE.FLOOR;
  }
}

function placeHazards(g, dots, spec, start, tunnelY) {
  const used = new Set();
  const take = (x, y) => {
    const k = idx(x, y);
    if (used.has(k)) return false;
    if (x <= 0 || x >= COLS - 1 || y <= 0 || y >= ROWS - 1) return false;
    if (g[y][x] !== TILE.FLOOR) return false;
    if (dots[k] === 2) return false;
    if (start && start.x === x && start.y === y) return false;
    if (y === tunnelY) return false;
    if (nearHouse(x, y)) return false;
    used.add(k);
    return true;
  };
  const cells = [];
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x <= sx(12); x++) {
      if (g[y][x] !== TILE.FLOOR) continue;
      const wallL = g[y][x - 1] === TILE.WALL;
      const wallR = g[y][x + 1] === TILE.WALL;
      const wallU = g[y - 1][x] === TILE.WALL;
      const wallD = g[y + 1][x] === TILE.WALL;
      const vertical = wallL && wallR && !wallU && !wallD;
      const horizontal = wallU && wallD && !wallL && !wallR;
      if (vertical || horizontal) cells.push({ x, y, vertical });
    }
  }
  const stride = Math.max(3, Math.floor(cells.length / 8));
  const pick = (n, filter) => {
    const out = [];
    let guard = 0;
    let k = spec.salt;
    while (out.length < n && guard < cells.length * 2) {
      const c = cells[(k + spec.salt) % cells.length];
      k += stride;
      guard++;
      if (!filter(c)) continue;
      if (out.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 5)) continue;
      if (!take(c.x, c.y)) continue;
      out.push(c);
      const mx = COLS - 1 - c.x;
      if (mx !== c.x && take(mx, c.y)) out.push({ x: mx, y: c.y, vertical: c.vertical });
    }
    return out;
  };

  const extra = Math.max(0, Math.floor(((spec.heat || 1) - 2) / 4));
  for (const c of pick(3 + extra, (c) => c.vertical)) {
    g[c.y][c.x] = TILE.SHUTTER;
  }
  for (const c of pick(2, (c) => c.vertical && g[c.y][c.x] === TILE.FLOOR)) {
    g[c.y][c.x] = TILE.PHASE;
  }
  // Ice: a straight of four on a horizontal corridor, mirrored.
  let iced = 0;
  for (let i = spec.salt % 5; i < cells.length && iced < 2; i += 4) {
    const c = cells[i];
    if (c.vertical || c.y === tunnelY || nearHouse(c.x, c.y)) continue;
    const run = [0, 1, 2, 3].map((d) => c.x - d);
    if (!run.every((x) => x > 0 && g[c.y][x] === TILE.FLOOR && dots[idx(x, c.y)] === 1 && !used.has(idx(x, c.y)))) continue;
    for (const x of run) {
      g[c.y][x] = TILE.ICE;
      used.add(idx(x, c.y));
      const mx = COLS - 1 - x;
      if (g[c.y][mx] === TILE.FLOOR && dots[idx(mx, c.y)] === 1) {
        g[c.y][mx] = TILE.ICE;
        used.add(idx(mx, c.y));
      }
    }
    iced++;
  }
  // One rift pair, far apart, left and right.
  const riftA = cells.find((c) => c.y >= sy(24) && c.x <= sx(6) && take(c.x, c.y));
  const riftB = cells.find((c) => c.y <= sy(8) && c.x >= sx(4) && c.x <= sx(12) && take(COLS - 1 - c.x, c.y) && g[c.y][COLS - 1 - c.x] === TILE.FLOOR);
  if (riftA) g[riftA.y][riftA.x] = TILE.RIFT;
  if (riftB) g[riftB.y][COLS - 1 - riftB.x] = TILE.RIFT;

  const heat = spec.heat || 1;
  const mirror = spec.mirror !== false;
  const paintPair = (x, y, tile) => {
    g[y][x] = tile;
    used.add(idx(x, y));
    if (!mirror) return;
    const mx = COLS - 1 - x;
    if (mx !== x && g[y][mx] === TILE.FLOOR && dots[idx(mx, y)] === 1 && !used.has(idx(mx, y))) {
      g[y][mx] = tile;
      used.add(idx(mx, y));
    }
  };
  const tarWant = 1 + Math.min(2, Math.floor(heat / 4));
  let tarred = 0;
  for (let i = (spec.salt * 3) % 5; i < cells.length && tarred < tarWant; i += 3) {
    const c = cells[i];
    if (!c || c.vertical || c.y === tunnelY || nearHouse(c.x, c.y)) continue;
    const run = [0, 1, 2].map((d) => c.x - d);
    if (!run.every((x) => x > 0 && x < sx(13) && g[c.y][x] === TILE.FLOOR && dots[idx(x, c.y)] === 1 && !used.has(idx(x, c.y)))) continue;
    for (const x of run) paintPair(x, c.y, TILE.TAR);
    tarred++;
  }
  const boostWant = 1 + Math.min(2, Math.floor(Math.max(0, heat - 1) / 4));
  let boosted = 0;
  for (let i = spec.salt % 4; i < cells.length && boosted < boostWant; i += 5) {
    const c = cells[i];
    if (!c || c.vertical || c.y < 2 || c.y > sy(27) || !take(c.x, c.y)) continue;
    paintPair(c.x, c.y, TILE.BOOST);
    boosted++;
  }
  const voltWant = 1 + Math.min(3, Math.floor(Math.max(0, heat - 2) / 3));
  let volts = 0;
  for (let i = (spec.salt * 2) % 6; i < cells.length && volts < voltWant; i += 4) {
    const c = cells[i];
    if (!c || !c.vertical || !take(c.x, c.y)) continue;
    paintPair(c.x, c.y, TILE.VOLT);
    volts++;
  }
}

function placePrizes(dots, spec, start) {
  const heat = spec.heat || 1;
  if (heat < 2) return;
  const want = Math.min(16, 3 + heat * 2);
  const stride = 17 + (spec.salt % 5);
  let placed = 0;
  for (let i = spec.salt % stride; i < dots.length && placed < want; i += stride) {
    if (dots[i] !== 1) continue;
    const x = i % COLS;
    const y = (i / COLS) | 0;
    if (start && start.x === x && start.y === y) continue;
    if (nearHouse(x, y)) continue;
    dots[i] = 3;
    placed++;
  }
}

function findCrushers(base, dots, spec) {
  const lanes = [];
  const y = spec.streets[spec.streets.length - 3] || sy(24);
  // Left lane and mirrored right lane, skipping the center spine.
  for (const x0 of [2, COLS - 7]) {
    const x1 = x0 + 4;
    let ok = true;
    for (let x = x0; x <= x1; x++) {
      const b = base[idx(x, y)];
      if (b !== TILE.FLOOR && b !== TILE.ICE && b !== TILE.TAR && b !== TILE.BOOST && b !== TILE.VOLT) ok = false;
    }
    if (!ok) continue;
    lanes.push({
      x0: x0 + 0.5,
      x1: x1 + 0.5,
      y0: y + 0.5,
      y1: y + 0.5,
      x: x0 + 0.5,
      y: y + 0.5,
      amount: 0,
    });
  }
  if (!lanes.length) {
    // Search any horizontal run of 5 ordinary floors.
    for (let yy = 1; yy < ROWS - 1 && lanes.length < 2; yy++) {
      if (nearHouse(4, yy)) continue;
      for (let x0 = 1; x0 <= sx(8) && lanes.length < 2; x0++) {
        let ok = true;
        for (let x = x0; x < x0 + 5; x++) {
          const b = base[idx(x, yy)];
          if (b !== TILE.FLOOR && b !== TILE.ICE && b !== TILE.TAR && b !== TILE.BOOST && b !== TILE.VOLT) ok = false;
        }
        if (!ok) continue;
        lanes.push({ x0: x0 + 0.5, x1: x0 + 4.5, y0: yy + 0.5, y1: yy + 0.5, x: x0 + 0.5, y: yy + 0.5, amount: 0 });
        const mx = COLS - 1 - (x0 + 4);
        if (mx > sx(14)) {
          let ok2 = true;
          for (let x = mx; x < mx + 5; x++) {
            const b = base[idx(x, yy)];
            if (b !== TILE.FLOOR && b !== TILE.ICE && b !== TILE.TAR && b !== TILE.BOOST && b !== TILE.VOLT) ok2 = false;
          }
          if (ok2) lanes.push({ x0: mx + 0.5, x1: mx + 4.5, y0: yy + 0.5, y1: yy + 0.5, x: mx + 0.5, y: yy + 0.5, amount: 0 });
        }
      }
    }
  }
  return lanes;
}

function validateTemplates(list) {
  if (list.length !== 3) throw new Error('expected 3 mazes');
  for (const m of list) {
    if (m.base.length !== COLS * ROWS) throw new Error('bad base');
    if (m.pelletTotal < 140) throw new Error(m.name + ' only ' + m.pelletTotal + ' pellets');
  }
}

const MAZES = SPECS.map(buildMaze);
validateTemplates(MAZES);

const MAZE_NAMES = [
  'Lantern Yard', 'Switchback', 'Glass Run', 'Cinder Alley', 'Velvet Loop',
  'Amber Court', 'North Spiral', 'Kiln Street', 'Mirror Bend', 'Low Lantern',
  'Copper Drift', 'Quiet Arcade', 'Blue Orchard', 'Hinge Market', 'Pallid Row',
  'Ember Court', 'Sable Bend', 'Wick Lane', 'Halo Market', 'Drift Yard',
];

function mix32(n) {
  let x = n >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

// Each pattern shapes a maze differently: how often a shaft carries on through the next
// band, how far apart streets and shafts sit, and whether the two halves match.
const PATTERNS = Object.freeze({
  bands: { align: 0.8, mirror: true, row: [3, 2], col: [4, 3] },
  stagger: { align: 0, mirror: true, row: [3, 2], col: [3, 3] },
  courts: { align: 0.2, mirror: true, row: [4, 3], col: [4, 3] },
  ladder: { align: 0.5, mirror: true, row: [2, 2], col: [5, 4] },
  pockets: { align: 0.1, mirror: false, row: [3, 3], col: [3, 4] },
  split: { align: 0.4, mirror: false, row: [3, 3], col: [4, 3] },
  alleys: { align: 0.6, mirror: true, row: [4, 4], col: [2, 3] },
  ring: { align: 0, mirror: false, row: [4, 2], col: [3, 3] },
});

// Lays out streets and shafts band by band, then closes random stretches until the
// maze holds `target` lights. Every lane is one tile wide and nothing dead-ends.
function randomSpec(seed, heat, target) {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = mix32(s + 0x6d2b79f5);
    return (s & 0xffffff) / 0x1000000;
  };
  const ri = (n) => Math.floor(rnd() * n);
  const names = Object.keys(PATTERNS);
  const family = names[ri(names.length)];
  const style = PATTERNS[family];
  const h = houseGeom();
  const bottom = ROWS - 2;
  const open = new Uint8Array(COLS * ROWS);
  const flip = (x) => COLS - 1 - x;

  const rowsBetween = (from, to) => {
    const out = [];
    for (let y = from + style.row[0] + ri(style.row[1]); y <= to - 2; y += style.row[0] + ri(style.row[1])) out.push(y);
    return out;
  };
  const above = [1, ...rowsBetween(1, h.porchY), h.porchY];
  const below = [h.fruitStreet, ...rowsBetween(h.fruitStreet, bottom), bottom];
  const streets = [...above, ...below];
  for (const y of streets) for (let x = 1; x <= COLS - 2; x++) open[idx(x, y)] = 1;

  const side = (put) => {
    let last = [];
    const band = (y0, y1, limit, wall) => {
      const cols = [1];
      if (last.length && rnd() < style.align) {
        for (const x of last) if (x > cols[cols.length - 1] + 1 && x <= limit) cols.push(x);
      } else {
        for (let x = 1 + style.col[0] + ri(style.col[1]); x <= limit; x += style.col[0] + ri(style.col[1])) cols.push(x);
      }
      if (wall && cols[cols.length - 1] !== limit) {
        while (cols.length > 1 && cols[cols.length - 1] > limit - 2) cols.pop();
        cols.push(limit);
      }
      for (const x of cols) for (let y = y0; y <= y1; y++) put(x, y);
      last = cols;
    };
    // The two middle shafts must keep walls between them.
    const middle = COLS / 2 - 2;
    for (let i = 1; i < above.length; i++) band(above[i - 1], above[i], middle, false);
    const beside = [h.porchY, ...rowsBetween(h.porchY, h.fruitStreet), h.fruitStreet];
    for (let i = 1; i < beside.length; i++) {
      band(beside[i - 1], beside[i], h.x0 - 1, true);
      for (let x = 1; x < h.x0; x++) put(x, beside[i]);
    }
    for (let i = 1; i < below.length; i++) band(below[i - 1], below[i], middle, false);
    return beside;
  };
  const beside = side((x, y) => {
    open[idx(x, y)] = 1;
    if (style.mirror) open[idx(flip(x), y)] = 1;
  });
  if (!style.mirror) side((x, y) => { open[idx(flip(x), y)] = 1; });

  const mouths = [...above.slice(1, -1), ...beside.slice(1, -1), ...below.slice(1, -1)].filter((y) => y > 2 && y < bottom - 1);
  const tunnel = mouths.length ? mouths[ri(mouths.length)] : h.fruitStreet;
  open[idx(0, tunnel)] = 1;
  open[idx(COLS - 1, tunnel)] = 1;

  const keep = new Set([idx(1, 1), idx(COLS - 2, 1), idx(1, bottom), idx(COLS - 2, bottom), idx(0, tunnel), idx(COLS - 1, tunnel)]);
  for (const y of [h.porchY, h.linkY, h.fruitY, h.fruitStreet]) {
    for (const x of [h.doorX, h.doorX + 1]) {
      open[idx(x, y)] = 1;
      keep.add(idx(x, y));
    }
  }

  const near = (i) => {
    const x = i % COLS;
    const y = (i / COLS) | 0;
    const out = [];
    for (const d of DIRS) {
      const ny = y + d.y;
      if (ny < 0 || ny >= ROWS) continue;
      const k = idx(normX(x + d.x), ny);
      if (open[k]) out.push(k);
    }
    return out;
  };
  const sound = () => {
    let first = -1;
    let count = 0;
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue;
      if (first < 0) first = i;
      count++;
    }
    const seen = new Uint8Array(open.length);
    const queue = [first];
    seen[first] = 1;
    for (let q = 0; q < queue.length; q++) {
      const next = near(queue[q]);
      if (next.length < 2) return false;
      for (const k of next) if (!seen[k]) { seen[k] = 1; queue.push(k); }
    }
    return queue.length === count;
  };
  // The start tile and the fruit niche hold no light.
  let lights = open.reduce((n, v) => n + v, 0) - 3;
  const low = Math.ceil(target * (1 - LIGHT_SLACK));
  const high = Math.floor(target * (1 + LIGHT_SLACK));
  const goal = low + ri(high - low + 1);
  for (let tries = 0; tries < 400 && lights > goal; tries++) {
    const at = ri(open.length);
    if (!open[at] || near(at).length !== 2) continue;
    const cut = new Set([at]);
    const walk = [at];
    while (walk.length) {
      for (const k of near(walk.pop())) {
        if (cut.has(k) || near(k).length !== 2) continue;
        cut.add(k);
        walk.push(k);
      }
    }
    if (style.mirror) for (const k of [...cut]) cut.add(idx(flip(k % COLS), (k / COLS) | 0));
    if (lights - cut.size < low || [...cut].some((k) => keep.has(k) || !open[k])) continue;
    for (const k of cut) open[k] = 0;
    if (sound()) lights -= cut.size;
    else for (const k of cut) open[k] = 1;
  }

  return {
    name: MAZE_NAMES[(seed >>> 0) % MAZE_NAMES.length],
    open,
    streets,
    tunnel,
    heat,
    mirror: style.mirror,
    salt: (seed % 97) + 1,
    family,
  };
}

function mazeFromSeed(seed, density = 1, heat = 1) {
  const dense = density < 0 ? 0 : density > 3 ? 3 : density | 0;
  const warmth = Math.max(0, heat | 0);
  const prevC = COLS;
  const prevR = ROWS;
  applyGrid(dense);
  let s = seed >>> 0 || 1;
  const target = LIGHT_TARGETS[dense][warmth <= 1 ? 0 : 1];
  let nearest = null;
  let nearestOff = Infinity;
  try {
    for (let i = 0; i < 200; i++) {
      try {
        const spec = randomSpec(s, warmth, target);
        const maze = buildMaze(spec);
        maze.id = (Math.imul(s || 1, 747796405) ^ Math.imul(dense + 1, 0x9e3779b1) ^ Math.imul(warmth + 3, 0x85ebca6b)) >>> 0 || 1;
        maze.family = spec.family;
        const off = Math.abs(maze.pelletTotal - target);
        if (off < nearestOff) { nearest = maze; nearestOff = off; }
        if (off <= target * LIGHT_SLACK) return maze;
        throw new Error('light count');
      } catch (err) {
        s = mix32(s + 0x9e3779b9 + i);
      }
    }
    if (nearest) return nearest;
    if (COLS === 28 && ROWS === 31) {
      const maze = MAZES[(s + dense) % MAZES.length];
      return Object.assign({}, maze, { id: ((s ^ (dense + 1) * 97) >>> 0) || 1, cols: COLS, rows: ROWS });
    }
    throw new Error('no maze for ' + COLS + 'x' + ROWS);
  } finally {
    COLS = prevC;
    ROWS = prevR;
  }
}

function rollSeed() {
  const t = Date.now() >>> 0;
  const r = (Math.random() * 0x100000000) >>> 0;
  return (Math.imul(t ^ r, 747796405) + 1) >>> 0 || 1;
}

function mazeSeed(runSeed, level) {
  return (Math.imul((runSeed || 1) ^ Math.imul(level, 0x9e3779b1), 747796405) + level) >>> 0 || 1;
}

// --- Match -----------------------------------------------------------------

function ghostRatio(level, diffIndex, elroy) {
  const d = DIFF_PRESETS[diffIndex];
  const steps = Math.min(Math.max(level, 1) - 1, 14);
  let r = Math.min(0.93, d.ghost + steps * 0.011);
  if (elroy === 1) r = Math.min(1.05, r + 0.1);
  else if (elroy >= 2) r = Math.min(1.13, r + 0.18);
  return r;
}

function frightDuration(level, diffIndex) {
  const base = Math.max(1.05, 6.15 - (level - 1) * 0.3);
  return base * DIFF_PRESETS[diffIndex].fright;
}

function makeWaves(level, diffIndex) {
  const m = DIFF_PRESETS[diffIndex].scatter;
  const cut = Math.min(Math.max(level, 1) - 1, 10);
  const s1 = Math.max(1.05, (6.4 - cut * 0.32) * m);
  const s2 = Math.max(0.65, (4.1 - cut * 0.2) * m);
  const chase = 15 + Math.min(level, 8);
  return [
    ['scatter', s1],
    ['chase', chase],
    ['scatter', s1 * 0.92],
    ['chase', chase],
    ['scatter', s2],
    ['chase', chase + 6],
    ['scatter', Math.max(0.32, s2 * 0.42)],
    ['chase', 1e9],
  ];
}

function releaseAt(level, diffIndex) {
  const n = Math.max(0, level - 1);
  return [
    0,
    Math.max(0, 1 - Math.floor(diffIndex / 3)),
    Math.max(4, 12 - diffIndex * 2 - Math.floor(n / 2)),
    Math.max(8, 22 - diffIndex * 3 - n),
  ];
}

function makeActors(state, maze) {
  const s = maze.start;
  state.player = {
    kind: 'player',
    x: s.x + 0.5,
    y: s.y + 0.5,
    px: s.x + 0.5,
    py: s.y + 0.5,
    dir: null,
    facing: LEFT,
    mercy: 0,
    chomp: 0,
    riftCd: 0,
    boost: 0,
    boostCd: 0,
  };
  const slots = maze.ghostSlots;
  const rel = releaseAt(state.level, state.diffIndex);
  state.ghosts = GHOST_DEFS.map((def, i) => {
    const slot = slots[i];
    return {
      kind: 'ghost',
      name: def.name,
      color: def.color,
      role: def.role,
      x: slot.x + 0.5,
      y: slot.y + 0.5,
      px: slot.x + 0.5,
      py: slot.y + 0.5,
      dir: i === 0 ? LEFT : null,
      facing: LEFT,
      ai: slot.ai,
      frightened: false,
      penDir: i % 2 === 0 ? 1 : -1,
      slotX: slot.x,
      slotY: slot.y,
      release: rel[i],
      stuck: 0,
      riftCd: 0,
      eyePhase: 0,
      gx: slot.x + 0.5,
      gy: slot.y + 0.5,
    };
  });
}

function resetPhases(state) {
  state.waves = makeWaves(state.level, state.diffIndex);
  state.phaseIndex = 0;
  state.phaseName = state.waves[0][0];
  state.phaseLeft = state.waves[0][1];
  state.fright = 0;
  state.chain = 0;
  state.seed = (Math.imul(state.level + 1, 747796405) + state.diffIndex * 97 + 1) >>> 0;
}

function loadLevel(state, level, ready) {
  if (!state.runSeed) state.runSeed = rollSeed();
  const heat = Math.max(0, level + DIFF_PRESETS[state.diffIndex].shift);
  const maze = mazeFromSeed(mazeSeed(state.runSeed, level), state.gridIndex ?? 1, level <= 1 ? 1 : heat);
  state.cols = maze.cols;
  state.rows = maze.rows;
  COLS = maze.cols;
  ROWS = maze.rows;
  if (!state.closed || state.closed.length !== COLS * ROWS) {
    state.closed = new Uint8Array(COLS * ROWS);
    state.crushBlock = new Uint8Array(COLS * ROWS);
  }
  state.level = level;
  state.maze = maze;
  let name = maze.name;
  if (name === state.mazeName && maze.id !== state.mazeIndex) {
    const at = MAZE_NAMES.indexOf(name);
    name = MAZE_NAMES[(at + 1 + (level & 3)) % MAZE_NAMES.length];
  }
  state.mazeName = name;
  state.mazeIndex = maze.id;
  state.base = maze.base;
  state.dots = maze.dots.slice();
  state.pelletTotal = maze.pelletTotal;
  state.pelletLeft = maze.pelletTotal;
  state.shutters = maze.shutters.map((s) => ({ x: s.x, y: s.y, amount: 0, phase: s.phase }));
  state.phases = maze.phases.map((s) => ({ x: s.x, y: s.y, amount: 0, phase: s.phase }));
  state.rifts = maze.rifts.map((s) => ({ x: s.x, y: s.y }));
  state.crushers = maze.crushers.map((c) => ({ ...c }));
  state.fruitPos = maze.fruit;
  state.porch = maze.porch;
  state.doorY = maze.doorY;
  state.eatenLife = 0;
  state.eatenLevel = 0;
  state.lives = 3;
  state.bonuses = [];
  state.bonusSpawned = 0;
  state.fruit = null;
  state.clean = true;
  state.elroy = 0;
  state.hazards = hazardFlags(level, state.diffIndex);
  state.closed.fill(0);
  state.crushBlock.fill(0);
  const target = playerTargetSpeed(level, state.speedIndex);
  state.speedFrom = state.shownSpeed > 0.5 ? state.shownSpeed : target * 0.62;
  state.speedTo = target;
  state.speedU = 0;
  makeActors(state, maze);
  resetPhases(state);
  if (ready) {
    state.mode = 'ready';
    state.timerMax = level === 1 ? 1.15 : 0.92;
    state.timer = state.timerMax;
    state.blurb = blurbFor(level, state.diffIndex);
  }
}

function setGrid(state, gridIndex) {
  const next = clampIndex(gridIndex, 3, state.gridIndex ?? 1);
  state.gridIndex = next;
  if (!state.base || state.mode === 'over' || state.mode === 'dying') return;
  const mode = state.mode;
  const score = state.score;
  const lives = state.lives;
  const deaths = state.deaths;
  const extra = state.extra;
  loadLevel(state, state.level || 1, mode === 'ready' || mode === 'playing' || mode === 'clearing');
  state.score = score;
  state.lives = lives;
  state.deaths = deaths;
  state.extra = extra;
  if (mode === 'menu' || mode === 'clearing') state.mode = mode;
}

function createMatch(opts = {}) {
  const state = {
    speedIndex: clampIndex(opts.speedIndex ?? 1, 3, 1),
    diffIndex: clampIndex(opts.diffIndex ?? 1, 3, 1),
    gridIndex: clampIndex(opts.gridIndex ?? 1, 3, 1),
    level: 1,
    score: 0,
    lives: 3,
    extra: false,
    mode: 'menu',
    time: 0,
    timer: 0,
    timerMax: 1,
    seed: 1,
    events: [],
    shownSpeed: 0,
    speedFrom: 0,
    speedTo: 0,
    speedU: 1,
    cause: '',
    clean: true,
    deaths: 0,
    chain: 0,
    fright: 0,
    eatenLife: 0,
    eatenLevel: 0,
    pelletLeft: 0,
    pelletTotal: 0,
    elroy: 0,
    phaseName: 'scatter',
    phaseLeft: 0,
    phaseIndex: 0,
    waves: [],
    hazards: hazardFlags(1, 1),
    fruit: null,
    fruitSpawned: 0,
    fruitPos: null,
    player: null,
    ghosts: [],
    base: null,
    dots: null,
    shutters: [],
    phases: [],
    rifts: [],
    crushers: [],
    closed: new Uint8Array(COLS * ROWS),
    crushBlock: new Uint8Array(COLS * ROWS),
    mazeName: '',
    blurb: blurbFor(1, opts.diffIndex ?? 1),
    porch: null,
    doorY: 12,
  };
  loadLevel(state, 1, false);
  state.mode = 'menu';
  state.shownSpeed = state.speedTo;
  state.speedU = 1;
  return state;
}

function begin(state) {
  state.score = 0;
  state.lives = 3;
  state.extra = false;
  state.deaths = 0;
  state.cause = '';
  state.shownSpeed = 0;
  // A new game opens on a maze that looks unlike the last few.
  const recent = state.recent || (state.recent = []);
  if (state.base) recent.push(state.base);
  while (recent.length > 4) recent.shift();
  let bestSeed = 0;
  let bestChange = -1;
  for (let i = 0; i < 12; i++) {
    const seed = rollSeed();
    const { base } = mazeFromSeed(mazeSeed(seed, 1), state.gridIndex ?? 1, 1);
    const change = Math.min(1, ...recent.map((old) => mazeChange(old, base)));
    if (change > bestChange) { bestSeed = seed; bestChange = change; }
  }
  state.runSeed = bestSeed;
  loadLevel(state, 1, true);
}

// Share of tiles that switch between wall and path from one maze to another.
function mazeChange(a, b) {
  if (a.length !== b.length) return 1;
  let n = 0;
  for (let i = 0; i < a.length; i++) if ((a[i] === TILE.WALL) !== (b[i] === TILE.WALL)) n++;
  return n / a.length;
}

function applySettings(state, speedIndex, diffIndex) {
  state.speedIndex = clampIndex(speedIndex, 3, state.speedIndex);
  state.diffIndex = clampIndex(diffIndex, 3, state.diffIndex);
  state.hazards = hazardFlags(state.level, state.diffIndex);
  state.waves = makeWaves(state.level, state.diffIndex);
  const rel = releaseAt(state.level, state.diffIndex);
  for (let i = 0; i < state.ghosts.length; i++) state.ghosts[i].release = rel[i];
  const target = playerTargetSpeed(state.level, state.speedIndex);
  if (Math.abs(target - state.speedTo) > 0.02) {
    state.speedFrom = state.shownSpeed > 0.5 ? state.shownSpeed : target * 0.62;
    state.speedTo = target;
    state.speedU = 0;
  }
}

function canWalk(state, x, y, ent) {
  bindBoard(state);
  if (y < 0 || y >= ROWS) return false;
  if (x < 0) x = COLS - 1;
  else if (x >= COLS) x = 0;
  const b = state.base[idx(x, y)];
  if (b === TILE.WALL) return false;
  if (b === TILE.DOOR || b === TILE.HOUSE) {
    if (!ent || ent.kind !== 'ghost') return false;
    const ai = ent.ai;
    return ai === 'eyes' || ai === 'leaving' || ai === 'penned' || ai === 'revive';
  }
  if (b === TILE.SHUTTER && state.hazards.shutter && state.closed[idx(x, y)]) return false;
  if (b === TILE.PHASE && state.hazards.phase && state.closed[idx(x, y)]) return false;
  if (ent && ent.kind === 'ghost' && state.crushBlock[idx(x, y)]) return false;
  return true;
}

function tileBaseAt(state, x, y) {
  const tx = Math.floor(normX(x));
  const ty = Math.floor(y);
  if (ty < 0 || ty >= ROWS) return TILE.WALL;
  return state.base[idx(tx, ty)];
}

function step(state, dt, wish) {
  bindBoard(state);
  state.events.length = 0;
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.05);
  state.time += dt;

  const target = playerTargetSpeed(state.level, state.speedIndex);
  if (state.speedTo !== target) {
    state.speedFrom = state.shownSpeed;
    state.speedTo = target;
    state.speedU = 0;
  }
  if (state.speedU < 1) {
    state.speedU = Math.min(1, state.speedU + dt / 1.15);
    const e = state.speedU * state.speedU * (3 - 2 * state.speedU);
    state.shownSpeed = state.speedFrom + (state.speedTo - state.speedFrom) * e;
  } else state.shownSpeed = state.speedTo;

  if (state.mode === 'menu') {
    state.player.chomp += dt * 7;
    bobPenned(state, dt);
    return;
  }
  if (state.mode === 'paused' || state.mode === 'over') return;

  if (state.mode === 'ready' || state.mode === 'dying' || state.mode === 'clearing') {
    state.timer -= dt;
    state.player.chomp += dt * (state.mode === 'dying' ? 2 : 8);
    bobPenned(state, dt * 0.65);
    if (state.timer <= 0) {
      if (state.mode === 'ready') state.mode = 'playing';
      else if (state.mode === 'dying') {
        if (state.lives <= 0) {
          state.mode = 'over';
          state.events.push({ type: 'over' });
        } else respawn(state);
      } else if (state.mode === 'clearing') {
        loadLevel(state, state.level + 1, true);
        state.events.push({ type: 'level', level: state.level });
      }
    }
    return;
  }

  if (state.mode !== 'playing') return;

  updateHazards(state, dt);
  updateElroy(state);
  updateWaves(state, dt);

  const p = state.player;
  p.px = p.x;
  p.py = p.y;
  if (p.mercy > 0) p.mercy -= dt;
  if (p.riftCd > 0) p.riftCd -= dt;
  movePlayer(state, p, dt, wish);
  kickBoost(state, p);
  tryRift(state, p);

  for (const g of state.ghosts) {
    g.px = g.x;
    g.py = g.y;
    if (g.riftCd > 0) g.riftCd -= dt;
    moveGhost(state, g, dt);
    tryRift(state, g);
  }

  eatTile(state, p);
  if (state.pelletLeft <= 0) {
    beginClear(state);
    return;
  }
  tickFruit(state, dt);
  eatFruit(state, p);
  if (p.mercy <= 0) {
    if (hitCrushers(state, p)) return;
    if (hitVolt(state, p)) return;
    if (hitGhosts(state, p)) return;
  }
  maybeSpawnFruit(state);
}

function bobPenned(state, dt) {
  for (const g of state.ghosts) {
    if (g.ai !== 'penned' && g.ai !== 'revive') continue;
    g.py = g.y;
    g.y += g.penDir * dt * 1.6;
    if (g.y > g.slotY + 0.5 + 0.85) { g.y = g.slotY + 0.5 + 0.85; g.penDir = -1; }
    if (g.y < g.slotY + 0.5 - 0.85) { g.y = g.slotY + 0.5 - 0.85; g.penDir = 1; }
  }
}

function updateHazards(state, dt) {
  state.closed.fill(0);
  state.crushBlock.fill(0);
  const freq = 1.15 + state.diffIndex * 0.16 + Math.min(state.level, 14) * 0.035;
  const gate = [0.55, 0.28, 0.08, -0.12][state.diffIndex];
  if (state.hazards.shutter) {
    for (const s of state.shutters) {
      const w = Math.sin(state.time * freq + s.phase);
      const raw = clamp((w - (gate - 0.45)) / 0.9, 0, 1);
      s.amount = raw * raw * (3 - 2 * raw);
      if (s.amount > 0.72) state.closed[idx(s.x, s.y)] = 1;
    }
    if (state.seal) for (const k of state.seal) state.closed[k] = 1;
  } else {
    for (const s of state.shutters) s.amount = 0;
  }
  if (state.hazards.phase) {
    const pf = 1.25 + state.level * 0.04;
    for (const s of state.phases) {
      const w = Math.sin(state.time * pf + s.phase);
      const target = w > 0.08 ? 1 : 0;
      s.amount += (target - s.amount) * Math.min(1, dt * 7);
      if (s.amount > 0.62) state.closed[idx(s.x, s.y)] = 1;
    }
  } else {
    for (const s of state.phases) s.amount = 0;
  }
  if (state.hazards.crusher) {
    const hz = 0.26 + state.diffIndex * 0.055 + Math.min(state.level, 12) * 0.016;
    for (const c of state.crushers) {
      const u = (state.time * hz + c.x0 * 0.17) % 2;
      const ping = u < 1 ? u : 2 - u;
      const e = ping * ping * (3 - 2 * ping);
      c.x = c.x0 + (c.x1 - c.x0) * e;
      c.y = c.y0 + (c.y1 - c.y0) * e;
      c.amount = 1;
      const tx = Math.floor(normX(c.x));
      const ty = Math.floor(c.y);
      if (ty >= 0 && ty < ROWS) state.crushBlock[idx(tx, ty)] = 1;
    }
  } else {
    for (const c of state.crushers) c.amount = 0;
  }
}

function updateElroy(state) {
  const left = state.pelletTotal ? state.pelletLeft / state.pelletTotal : 1;
  const t = DIFF_PRESETS[state.diffIndex].elroy;
  const stage = left < t * 0.45 ? 2 : left < t ? 1 : 0;
  if (stage !== state.elroy) {
    state.elroy = stage;
    if (stage) state.events.push({ type: 'elroy', stage });
  }
}

function updateWaves(state, dt) {
  if (state.fright > 0) {
    state.fright -= dt;
    if (state.fright <= 0) {
      state.fright = 0;
      for (const g of state.ghosts) g.frightened = false;
    }
    return;
  }
  state.phaseLeft -= dt;
  if (state.phaseLeft > 0) return;
  if (state.phaseIndex < state.waves.length - 1) state.phaseIndex++;
  const wave = state.waves[state.phaseIndex];
  state.phaseName = wave[0];
  state.phaseLeft = wave[1];
  for (const g of state.ghosts) {
    if (g.ai === 'active' && !g.frightened) reverse(state, g);
  }
}

function scare(state) {
  state.fright = frightDuration(state.level, state.diffIndex);
  state.chain = 0;
  for (const g of state.ghosts) {
    if (g.ai === 'eyes' || g.ai === 'revive') continue;
    g.frightened = true;
    if (g.ai === 'active') reverse(state, g);
  }
  state.events.push({ type: 'fright', time: state.fright });
}

function reverse(state, ent) {
  if (!ent.dir) return;
  const nd = opp(ent.dir);
  const tx = Math.floor(normX(ent.x));
  const ty = Math.floor(ent.y);
  if (!canWalk(state, tx + nd.x, ty + nd.y, ent)) return;
  ent.dir = nd;
  ent.facing = nd;
  ent.x += nd.x * 0.08;
  ent.y += nd.y * 0.08;
}

function movePlayer(state, p, dt, wish) {
  if (p.boostCd > 0) p.boostCd -= dt;
  if (p.boost > 0) p.boost -= dt;
  const onIce = state.hazards.ice && tileBaseAt(state, p.x, p.y) === TILE.ICE;
  if (wish && p.dir && wish.x === -p.dir.x && wish.y === -p.dir.y) {
    const tx = Math.floor(normX(p.x));
    const ty = Math.floor(p.y);
    if (canWalk(state, tx + wish.x, ty + wish.y, p)) {
      p.dir = wish;
      p.facing = wish;
    }
  }
  let speed = speedOf(state, p);
  if (p.boost > 0) speed *= 2.4;
  if (!p.dir || (p.dir.x === 0 && p.dir.y === 0)) {
    if (wish && canStart(state, p, wish)) {
      p.dir = wish;
      p.facing = wish;
    } else {
      p.chomp += dt * 3;
      return;
    }
  }
  advance(state, p, speed * dt, () => decidePlayer(state, p, wish, onIce));
  if (p.dir) p.chomp += dt * speed * 1.25;
  else p.chomp += dt * 3;
}

function canStart(state, ent, dir) {
  const tx = Math.floor(normX(ent.x));
  const ty = Math.floor(ent.y);
  return canWalk(state, tx + dir.x, ty + dir.y, ent);
}

function decidePlayer(state, p, wish) {
  const tx = Math.floor(normX(p.x));
  const ty = Math.floor(p.y);
  const onIce = state.hazards.ice && state.base[idx(tx, ty)] === TILE.ICE;
  const open = (d) => d && canWalk(state, tx + d.x, ty + d.y, p);
  if (wish) {
    const reversing = p.dir && wish.x === -p.dir.x && wish.y === -p.dir.y;
    const turning = p.dir && !reversing && (wish.x !== p.dir.x || wish.y !== p.dir.y);
    if (!(onIce && turning) && open(wish)) {
      p.dir = wish;
      p.facing = wish;
      return;
    }
  }
  if (!open(p.dir)) p.dir = null;
}

function moveGhost(state, g, dt) {
  if (g.ai === 'penned') {
    if (state.eatenLife >= g.release) beginLeave(g);
    else {
      g.py = g.y;
      g.y += g.penDir * dt * 1.7;
      const hi = g.slotY + 0.5 + 0.8;
      const lo = g.slotY + 0.5 - 0.8;
      if (g.y > hi) { g.y = hi; g.penDir = -1; }
      if (g.y < lo) { g.y = lo; g.penDir = 1; }
    }
    return;
  }
  if (g.ai === 'revive') {
    g.revive -= dt;
    if (g.revive <= 0) beginLeave(g);
    return;
  }
  const speed = speedOf(state, g);
  advance(state, g, speed * dt, () => {
    if (g.ai === 'leaving' && Math.floor(g.y) <= state.porch.y && tileBaseAt(state, g.x, g.y) === TILE.FLOOR) {
      g.ai = 'active';
    }
    const tx = Math.floor(normX(g.x));
    const ty = Math.floor(g.y);
    const onIce = state.hazards.ice && state.base[idx(tx, ty)] === TILE.ICE && g.ai === 'active' && !g.frightened;
    if (onIce && g.dir && canWalk(state, tx + g.dir.x, ty + g.dir.y, g)) return;
    const randomize = g.frightened && g.ai === 'active';
    const target = ghostTarget(state, g);
    const next = chooseDir(state, g, target, randomize);
    g.dir = next;
    if (next && g.ai !== 'eyes') g.facing = next;
  });
  const moved = Math.abs(g.x - g.gx) + Math.abs(g.y - g.gy);
  if (moved < 0.002) g.stuck += dt;
  else { g.stuck = 0; g.gx = g.x; g.gy = g.y; }
  if (g.stuck > 2.2 && g.ai !== 'penned') {
    g.stuck = 0;
    const tx = Math.floor(normX(g.x));
    const ty = Math.floor(g.y);
    for (const d of DIRS) {
      if (canWalk(state, tx + d.x, ty + d.y, g)) { g.dir = d; break; }
    }
  }
}

function beginLeave(g) {
  g.ai = 'leaving';
  g.frightened = false;
  g.x = g.slotX + 0.5;
  g.y = Math.max(g.slotY - 0.5, Math.min(g.slotY + 1.5, g.y));
  g.px = g.x;
  g.py = g.y;
  g.dir = UP;
  g.facing = UP;
  g.eyePhase = 0;
}

function ghostTarget(state, g) {
  if (g.ai === 'eyes') {
    if (!g.eyePhase) {
      if (Math.abs(g.x - (state.porch.x + 0.5)) < 0.7 && Math.abs(g.y - (state.porch.y + 0.5)) < 0.7) g.eyePhase = 1;
      else return { x: state.porch.x, y: state.porch.y };
    }
    return { x: g.slotX, y: g.slotY };
  }
  if (g.ai === 'leaving') return { x: state.porch.x, y: state.porch.y };
  const scatter = state.phaseName === 'scatter' && !(g.name === 'Flare' && state.elroy >= 1 && state.diffIndex > 0);
  if (scatter) {
    if (g.name === 'Flare') return { x: COLS - 2, y: -3 };
    if (g.name === 'Lure') return { x: 1, y: -3 };
    if (g.name === 'Flux') return { x: COLS + 1, y: ROWS + 1 };
    return { x: -2, y: ROWS + 1 };
  }
  const p = state.player;
  const fx = p.facing || LEFT;
  const pt = { x: Math.floor(normX(p.x)), y: Math.floor(p.y) };
  if (g.name === 'Flare') return pt;
  if (g.name === 'Lure') return { x: pt.x + fx.x * 4, y: pt.y + fx.y * 4 };
  if (g.name === 'Flux') {
    const flare = state.ghosts[0];
    const ax = pt.x + fx.x * 2;
    const ay = pt.y + fx.y * 2;
    const bx = Math.floor(normX(flare.x));
    const by = Math.floor(flare.y);
    return { x: ax + (ax - bx), y: ay + (ay - by) };
  }
  const dx = p.x - g.x;
  const dy = p.y - g.y;
  if (dx * dx + dy * dy > 64) return pt;
  return { x: 0, y: ROWS + 1 };
}

function chooseDir(state, ent, target, randomize) {
  const tx = Math.floor(normX(ent.x));
  const ty = Math.floor(ent.y);
  const back = ent.dir ? opp(ent.dir) : null;
  const options = [];
  for (const d of DIRS) {
    if (back && d.x === back.x && d.y === back.y) continue;
    if (!canWalk(state, tx + d.x, ty + d.y, ent)) continue;
    options.push(d);
  }
  if (!options.length) {
    if (back && canWalk(state, tx + back.x, ty + back.y, ent)) return back;
    return ent.dir;
  }
  if (randomize) return options[(rand(state) * options.length) | 0];
  let best = options[0];
  let bestD = Infinity;
  for (const d of options) {
    let nx = tx + d.x;
    const ny = ty + d.y;
    if (nx < 0) nx = COLS - 1;
    else if (nx >= COLS) nx = 0;
    const dd = (nx - target.x) * (nx - target.x) + (ny - target.y) * (ny - target.y);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

function advance(state, ent, dist, onCenter) {
  let left = dist;
  let hops = 0;
  while (left > 1e-6 && hops++ < 8) {
    if (!ent.dir) return;
    const horizontal = ent.dir.x !== 0;
    const fwd = horizontal ? ent.dir.x : ent.dir.y;
    const pos = horizontal ? ent.x : ent.y;
    const center = Math.floor(pos) + 0.5;
    if (Math.abs(pos - center) <= 1e-4) {
      if (horizontal) ent.x = center;
      else ent.y = center;
      snapCross(ent);
      wrapX(ent);
      onCenter();
      if (!ent.dir) return;
      const horizontal2 = ent.dir.x !== 0;
      const fwd2 = horizontal2 ? ent.dir.x : ent.dir.y;
      const step = Math.min(left, 1);
      if (horizontal2) ent.x += fwd2 * step;
      else ent.y += fwd2 * step;
      snapCross(ent);
      left -= step;
      wrapX(ent);
      continue;
    }
    const along = (center - pos) * fwd;
    const mark = along > 0 ? center : center + fwd;
    const gap = Math.abs(mark - pos);
    const step = Math.min(left, gap);
    if (horizontal) ent.x += fwd * step;
    else ent.y += fwd * step;
    snapCross(ent);
    left -= step;
    wrapX(ent);
  }
}

function snapCross(ent) {
  if (!ent.dir) return;
  if (ent.dir.x !== 0) ent.y = Math.floor(ent.y) + 0.5;
  else ent.x = Math.floor(normX(ent.x)) + 0.5;
}

function wrapX(ent) {
  if (ent.x < 0) { ent.x += COLS; ent.px += COLS; }
  else if (ent.x >= COLS) { ent.x -= COLS; ent.px -= COLS; }
}

function speedOf(state, ent) {
  const base = state.shownSpeed;
  if (ent.kind === 'player') {
    const tile = tileBaseAt(state, ent.x, ent.y);
    if (state.hazards.tar && tile === TILE.TAR) return base * 0.46;
    return base * (tile === TILE.TUNNEL ? 0.86 : 1);
  }
  if (ent.ai === 'eyes') return base * 1.55;
  let r = ghostRatio(state.level, state.diffIndex, ent.name === 'Flare' ? state.elroy : 0);
  if (ent.frightened && ent.ai === 'active') r *= 0.6;
  if (ent.ai === 'leaving') r *= 0.7;
  if (tileBaseAt(state, ent.x, ent.y) === TILE.TUNNEL) r *= 0.55;
  return base * r;
}

function eatTile(state, p) {
  const tx = Math.floor(normX(p.x));
  const ty = Math.floor(p.y);
  if (Math.abs(p.x - (tx + 0.5)) > 0.36 || Math.abs(p.y - (ty + 0.5)) > 0.36) return;
  const k = idx(tx, ty);
  const dot = state.dots[k];
  if (!dot) return;
  state.dots[k] = 0;
  state.pelletLeft--;
  state.eatenLife++;
  state.eatenLevel++;
  if (dot === 2) {
    addScore(state, POWER);
    scare(state);
    state.events.push({ type: 'power', x: tx + 0.5, y: ty + 0.5, points: POWER });
  } else {
    const pts = lightValue(state.level) * (dot === 3 ? 5 : 1);
    addScore(state, pts);
    state.events.push({ type: 'dot', x: tx + 0.5, y: ty + 0.5, points: pts, prize: dot === 3 });
  }
}

const BONUS_MARKS = [0.1, 0.24, 0.4, 0.56, 0.74];

function liveBonuses(state) {
  if (!state.bonuses) state.bonuses = [];
  return state.bonuses;
}

function pickBonusTile(state) {
  const spots = [];
  const p = state.player;
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      const b = state.base[idx(x, y)];
      if (b !== TILE.FLOOR && b !== TILE.ICE && b !== TILE.TUNNEL) continue;
      if (nearHouse(x, y)) continue;
      const dx = x + 0.5 - p.x;
      const dy = y + 0.5 - p.y;
      if (dx * dx + dy * dy < 12) continue;
      const taken = liveBonuses(state).some((bonus) => bonus.active && Math.abs(bonus.x - (x + 0.5)) < 1.2 && Math.abs(bonus.y - (y + 0.5)) < 1.2);
      if (taken) continue;
      spots.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  if (!spots.length) return state.fruitPos || { x: 14, y: 17.5 };
  return spots[Math.floor(rand(state) * spots.length)];
}

function maybeSpawnFruit(state) {
  const list = liveBonuses(state);
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].active) list.splice(i, 1);
  if (state.bonusSpawned >= BONUS_MARKS.length || list.length >= 2) return;
  const need = BONUS_MARKS[state.bonusSpawned];
  if (state.eatenLevel < state.pelletTotal * need) return;
  const spec = FRUITS[(state.level - 1 + state.bonusSpawned) % FRUITS.length];
  const pos = pickBonusTile(state);
  state.bonusSpawned++;
  const bonus = {
    active: true,
    life: 8,
    name: spec.name,
    points: spec.points,
    glyph: spec.glyph,
    x: pos.x,
    y: pos.y,
  };
  list.push(bonus);
  state.fruit = bonus;
  state.events.push({ type: 'fruit-on', name: spec.name });
}

function tickFruit(state, dt) {
  for (const bonus of liveBonuses(state)) {
    if (!bonus.active) continue;
    bonus.life -= dt;
    if (bonus.life <= 0) bonus.active = false;
  }
}

function eatFruit(state, p) {
  for (const bonus of liveBonuses(state)) {
    if (!bonus.active) continue;
    if (Math.abs(p.x - bonus.x) < 0.75 && Math.abs(p.y - bonus.y) < 0.8) {
      bonus.active = false;
      addScore(state, bonus.points);
      state.events.push({ type: 'fruit', x: bonus.x, y: bonus.y, points: bonus.points, name: bonus.name });
    }
  }
}

function hitGhosts(state, p) {
  for (const g of state.ghosts) {
    if (g.ai === 'eyes' || g.ai === 'revive' || g.ai === 'penned') continue;
    let dx = p.x - g.x;
    if (dx > COLS / 2) dx -= COLS;
    else if (dx < -COLS / 2) dx += COLS;
    const dy = p.y - g.y;
    if (dx * dx + dy * dy > 0.5) continue;
    if (g.frightened && state.fright > 0) {
      const pts = 200 * (2 ** Math.min(state.chain, 3));
      state.chain++;
      addScore(state, pts);
      g.frightened = false;
      g.ai = 'eyes';
      g.eyePhase = 0;
      g.dir = g.dir || UP;
      state.events.push({ type: 'ghost', x: g.x, y: g.y, points: pts, name: g.name, chain: state.chain });
      continue;
    }
    kill(state, g.name);
    return true;
  }
  // Eyes that reached their slot revive.
  for (const g of state.ghosts) {
    if (g.ai !== 'eyes' || !g.eyePhase) continue;
    const dx = g.x - (g.slotX + 0.5);
    const dy = g.y - (g.slotY + 0.5);
    if (dx * dx + dy * dy < 0.2) {
      g.ai = 'revive';
      g.revive = 0.55;
      g.x = g.slotX + 0.5;
      g.y = g.slotY + 0.5;
      g.dir = null;
    }
  }
  return false;
}

function voltLive(state, x, y) {
  const w = Math.sin(state.time * (3.1 + state.diffIndex * 0.28) + x * 1.3 + y * 0.7);
  return w > 0.2;
}

function kickBoost(state, p) {
  if (!state.hazards.boost || p.boostCd > 0) return;
  if (tileBaseAt(state, p.x, p.y) !== TILE.BOOST) return;
  const tx = Math.floor(normX(p.x));
  const ty = Math.floor(p.y);
  if (Math.abs(normX(p.x) - (tx + 0.5)) > 0.34 || Math.abs(p.y - (ty + 0.5)) > 0.34) return;
  p.boost = 0.26;
  p.boostCd = 0.7;
  state.events.push({ type: 'boost', x: tx + 0.5, y: ty + 0.5 });
}

function hitVolt(state, p) {
  if (!state.hazards.volt) return false;
  const tx = Math.floor(normX(p.x));
  const ty = Math.floor(p.y);
  if (tileBaseAt(state, p.x, p.y) !== TILE.VOLT) return false;
  if (Math.abs(normX(p.x) - (tx + 0.5)) > 0.38 || Math.abs(p.y - (ty + 0.5)) > 0.38) return false;
  if (!voltLive(state, tx, ty)) return false;
  kill(state, null, 'A volt lit under you');
  return true;
}

function hitCrushers(state, p) {
  if (!state.hazards.crusher) return false;
  for (const c of state.crushers) {
    if (!c.amount) continue;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    if (dx * dx + dy * dy < 0.42) {
      kill(state, null, 'A crusher got you');
      return true;
    }
  }
  return false;
}

function kill(state, ghostName, cause) {
  state.cause = cause || (ghostName + ' caught you');
  state.lives -= 1;
  state.deaths += 1;
  state.clean = false;
  state.mode = 'dying';
  state.timerMax = 1.15;
  state.timer = state.timerMax;
  state.events.push({ type: 'death', cause: state.cause });
}

function respawn(state) {
  const heat = Math.max(0, state.level + DIFF_PRESETS[state.diffIndex].shift);
  const maze = state.maze || mazeFromSeed(mazeSeed(state.runSeed, state.level), state.gridIndex ?? 1, heat);
  state.maze = maze;
  makeActors(state, maze);
  state.player.mercy = 1.25;
  state.eatenLife = 0;
  resetPhases(state);
  state.bonuses = [];
  state.fruit = null;
  state.mode = 'ready';
  state.timerMax = 0.72;
  state.timer = state.timerMax;
  state.blurb = state.lives === 1 ? 'Last life. The corners still belong to you.' : 'Shake it off. Scatter comes first.';
}

function beginClear(state) {
  let bonus = 0;
  if (state.clean) {
    bonus = 500 * state.level;
    addScore(state, bonus);
  }
  state.mode = 'clearing';
  state.timerMax = 1.2;
  state.timer = state.timerMax;
  state.events.push({ type: 'clear', bonus, level: state.level, name: state.mazeName });
}

function addScore(state, pts) {
  state.score += pts;
  if (!state.extra && state.score >= 10000) {
    state.extra = true;
    state.lives += 1;
    state.events.push({ type: 'life' });
  }
}

function tryRift(state, ent) {
  if (ent.riftCd > 0) return;
  if (!state.hazards.rift) return;
  if (ent.kind === 'ghost') {
    if (!state.hazards.ghostRift) return;
    if (ent.ai !== 'active' || ent.frightened) return;
  }
  const tx = Math.floor(normX(ent.x));
  const ty = Math.floor(ent.y);
  if (ty < 0 || ty >= ROWS) return;
  if (state.base[idx(tx, ty)] !== TILE.RIFT) return;
  if (Math.abs(normX(ent.x) - (tx + 0.5)) > 0.22 || Math.abs(ent.y - (ty + 0.5)) > 0.22) return;
  const here = state.rifts.findIndex((r) => r.x === tx && r.y === ty);
  if (here < 0) return;
  const dest = state.rifts[here === 0 ? 1 : 0];
  if (!dest) return;
  const dir = ent.dir || ent.facing || RIGHT;
  let nx = dest.x + 0.5 + dir.x * 0.7;
  let ny = dest.y + 0.5 + dir.y * 0.7;
  if (!canWalk(state, Math.floor(normX(nx)), Math.floor(ny), ent)) {
    nx = dest.x + 0.5;
    ny = dest.y + 0.5;
  }
  ent.x = nx;
  ent.y = ny;
  ent.px = nx;
  ent.py = ny;
  ent.riftCd = 0.4;
  state.events.push({ type: 'rift', x: nx, y: ny, who: ent.kind });
}

    return { COLS, ROWS, TILE, UP, DOWN, LEFT, RIGHT, SPEED_PRESETS, DIFF_PRESETS, GHOST_DEFS, createMatch, begin, step, loadLevel, applySettings, speedMeter, lightValue, setGrid };
  })();
  const { COLS, ROWS, TILE, UP, DOWN, LEFT, RIGHT, SPEED_PRESETS, DIFF_PRESETS, GHOST_DEFS, createMatch, begin, step, loadLevel, applySettings, speedMeter, lightValue, setGrid } = sim;
const SETTINGS_KEY = 'neonMuncher.settings.v1';
const BEST_KEY = 'neonMuncher.best.v1';
const HISTORY_KEY = 'neonMuncher.history.v1';
const STEP = 1 / 120;
const GRID_LABEL = ['Wide', 'Classic', 'Near', 'Close'];
const GRID_HINT = ['big pieces', 'classic size', 'smaller pieces', 'tiny pieces'];

const canvas = document.getElementById('game');
const wrap = document.getElementById('boardWrap');
const ui = {
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  level: document.getElementById('level'),
  heat: document.getElementById('heatFill'),
  heatLabel: document.getElementById('heatLabel'),
  lives: document.getElementById('lives'),
  mazeName: document.getElementById('mazeName'),
  banner: document.getElementById('banner'),
  bannerTitle: document.getElementById('bannerTitle'),
  bannerSub: document.getElementById('bannerSub'),
  overlay: document.getElementById('overlay'),
  speedFill: document.getElementById('speedFill'),
  speedNow: document.getElementById('speedNow'),
  diffFill: document.getElementById('diffFill'),
  diffNow: document.getElementById('diffNow'),
  gridNow: document.getElementById('gridNow'),
  fact: document.getElementById('fact'),
  finalScore: document.getElementById('finalScore'),
  finalBest: document.getElementById('finalBest'),
  finalLevel: document.getElementById('finalLevel'),
  deathCause: document.getElementById('deathCause'),
  newRecord: document.getElementById('newRecord'),
  history: document.getElementById('history'),
  games: document.getElementById('gamesPlayed'),
  bestMeta: document.getElementById('bestMeta'),
  bestBig: document.getElementById('bestBig'),
  floaters: document.getElementById('floaters'),
  legend: document.getElementById('legend'),
};

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let settings = loadSettings();
let best = loadBest();
let history = loadHistory();
let historyTab = 'top';
let lastEntry = null;
let state = createMatch({ speedIndex: settings.speed, diffIndex: settings.difficulty, gridIndex: settings.grid });
function boardCols() { return state.cols || COLS; }
function boardRows() { return state.rows || ROWS; }
let wish = null;
let paused = false;
let reported = false;
let shake = 0;
let flash = 0;
let factI = 0;
const particles = [];
const floaters = [];
let audio = null;
let view = null;
let acc = 0;
let last = 0;
let shown = {};

function loadSettings() {
  const base = { speed: 1, difficulty: 1, muted: false, control: 'both', grid: 1, console: false, theme: systemTheme() };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!raw) return base;
    const control = raw.control === 'keys' || raw.control === 'mouse' ? raw.control : 'both';
    return {
      speed: clampIndex(raw.speed, 3, 1),
      difficulty: clampIndex(raw.difficulty, 3, 1),
      muted: !!raw.muted,
      control,
      grid: clampIndex(raw.grid, 3, 1),
      console: !!raw.console,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : systemTheme(),
    };
  } catch (e) { return base; }
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}
function loadBest() {
  try { return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0); } catch (e) { return 0; }
}
function emptyHistory() {
  return { top: [], recent: [], games: 0 };
}
function normalizeEntry(row) {
  if (!row || typeof row !== 'object') return null;
  const score = Number(row.score);
  if (!Number.isFinite(score)) return null;
  return {
    score,
    level: Math.max(1, Number(row.level) || 1),
    speed: row.speed || '',
    difficulty: row.difficulty || '',
    date: Number(row.date || row.at) || 0,
  };
}
function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (Array.isArray(raw)) {
      const recent = raw.map(normalizeEntry).filter(Boolean).slice(0, 8);
      const top = [...recent].sort((a, b) => b.score - a.score || b.date - a.date).slice(0, 5);
      return { top, recent, games: recent.length };
    }
    if (raw && typeof raw === 'object') {
      const top = (raw.top || []).map(normalizeEntry).filter(Boolean).slice(0, 5);
      const recent = (raw.recent || []).map(normalizeEntry).filter(Boolean).slice(0, 8);
      return { top, recent, games: Math.max(0, Number(raw.games) || recent.length) };
    }
  } catch (e) { /* ignore */ }
  return emptyHistory();
}
function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* ignore */ }
}
function systemTheme() {
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
function applyTheme(theme) {
  settings.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', settings.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', settings.theme === 'light' ? '#f6f3ec' : '#070814');
  const btn = document.getElementById('btnTheme');
  if (btn) {
    btn.setAttribute('aria-pressed', settings.theme === 'light' ? 'true' : 'false');
    btn.setAttribute('aria-label', settings.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }
}
function clampIndex(v, max, fallback) {
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return n >= 0 && n <= max ? n : fallback;
}

function track(name, data) {
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      window.umami.track(name, Object.assign({ game: 'neon-muncher' }, data));
    }
  } catch (e) { /* analytics must never break the game */ }
}
function playSettings() {
  return { speed: SPEED_PRESETS[settings.speed].id, difficulty: DIFF_PRESETS[settings.difficulty].id };
}

// --- Audio (synthesized — no files to download) ---------------------------

class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.voice = null;
    this.noise = null;
    this.muted = settings.muted;
    this.waka = 0;
  }
  unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
    if (!this.ctx) {
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.22;
      this.master.connect(this.ctx.destination);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = 180;
      g.gain.value = 0;
      o.connect(g);
      g.connect(this.master);
      o.start();
      this.voice = { o, g };
      const len = this.ctx.sampleRate * 0.25;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* audio is optional */ }
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.22, this.ctx.currentTime, 0.03);
  }
  tone(freq, dur, type, vol, slide) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(40, freq), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  burst() {
    if (!this.ctx || this.muted || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.25);
  }
  dot() {
    this.waka ^= 1;
    this.tone(this.waka ? 390 : 310, 0.05, 'square', 0.045);
  }
  power() { this.tone(520, 0.09, 'square', 0.06); this.tone(760, 0.14, 'square', 0.05); }
  ghost(chain) {
    const f = 520 * Math.pow(1.25, Math.min(chain, 4));
    this.tone(f, 0.16, 'square', 0.07, f * 1.6);
  }
  fruit() { this.tone(880, 0.12, 'sine', 0.07); this.tone(1320, 0.18, 'sine', 0.04); }
  die() { this.tone(420, 0.45, 'sawtooth', 0.06, 70); this.burst(); }
  clear() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.12, 'square', 0.05), i * 70)); }
  start() { [392, 523, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.09, 'square', 0.05), i * 60)); }
  life() { this.tone(660, 0.08, 'square', 0.05); this.tone(880, 0.14, 'square', 0.05); }
  siren(playing, remain, fright, now) {
    if (!this.voice || !this.ctx) return;
    const t = this.ctx.currentTime;
    let freq = 150 + (1 - remain) * 460;
    if (fright > 0) freq = 620 + Math.sin(now * 28) * 50;
    this.voice.o.frequency.setTargetAtTime(freq, t, 0.08);
    const vol = !playing || this.muted ? 0 : (fright > 0 ? 0.035 : 0.02);
    this.voice.g.gain.setTargetAtTime(vol, t, 0.06);
  }
}

// --- Rendering ------------------------------------------------------------

function compile(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

const MAZE_VS = 'attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}';
const SPRITE_VS = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute float a_kind;
attribute float a_aux;
attribute float a_aux2;
attribute vec3 a_col;
uniform vec2 u_grid;
uniform vec4 u_fit;
varying vec2 v_uv;
varying float v_kind;
varying float v_aux;
varying float v_aux2;
varying vec3 v_col;
void main(){
  vec2 n=vec2(a_pos.x/u_grid.x*2.0-1.0, 1.0-a_pos.y/u_grid.y*2.0);
  gl_Position=vec4(n*u_fit.xy+u_fit.zw,0.0,1.0);
  v_uv=a_uv; v_kind=a_kind; v_aux=a_aux; v_aux2=a_aux2; v_col=a_col;
}`;

function mazeFS(deriv) {
  return (deriv ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV 1\n' : '') + `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_tiles;
uniform vec2 u_grid;
uniform vec2 u_res;
uniform vec4 u_fit;
uniform vec4 u_flags;
uniform vec4 u_more;
uniform float u_time;
uniform float u_flash;
uniform float u_light;
float idAt(vec2 t){
  if(t.x<0.0||t.y<0.0||t.x>=u_grid.x||t.y>=u_grid.y) return 0.0;
  return floor(texture2D(u_tiles,(t+0.5)/u_grid).r*255.0+0.5);
}
float sdBox(vec2 p, vec2 bmin, vec2 bmax, float rad){
  vec2 c=(bmin+bmax)*0.5;
  vec2 h=max((bmax-bmin)*0.5-vec2(rad), vec2(0.001));
  vec2 q=abs(p-c)-h;
  return length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-rad;
}
void main(){
  vec2 ndc=vec2(gl_FragCoord.x/u_res.x*2.0-1.0, gl_FragCoord.y/u_res.y*2.0-1.0);
  vec2 m=(ndc-u_fit.zw)/max(u_fit.xy, vec2(0.0001));
  vec2 tp=vec2((m.x*0.5+0.5)*u_grid.x, (0.5-m.y*0.5)*u_grid.y);
  float day=step(0.5, u_light);
  vec3 bg=mix(vec3(0.015,0.02,0.055), vec3(0.965,0.945,0.90), day);
  if(tp.x<-0.2||tp.y<-0.2||tp.x>u_grid.x+0.2||tp.y>u_grid.y+0.2){
    gl_FragColor=vec4(bg,1.0); return;
  }
  vec2 tile=floor(tp);
  vec2 l=tp-tile-0.5;
  float id=idAt(tile);
  vec3 col=bg;
  if(id>0.5 && id<1.5){
    float r=0.22;
    float nL=idAt(tile+vec2(-1.0,0.0))==1.0?0.0:r;
    float nR=idAt(tile+vec2(1.0,0.0))==1.0?0.0:r;
    float nU=idAt(tile+vec2(0.0,-1.0))==1.0?0.0:r;
    float nD=idAt(tile+vec2(0.0,1.0))==1.0?0.0:r;
    float outer=0.0;
    if(tile.x<0.5){ nL=0.0; outer=1.0; }
    if(tile.x>u_grid.x-1.5){ nR=0.0; outer=1.0; }
    if(tile.y<0.5){ nU=0.0; outer=1.0; }
    if(tile.y>u_grid.y-1.5){ nD=0.0; outer=1.0; }
    vec2 bmin=vec2(-0.5+nL,-0.5+nU);
    vec2 bmax=vec2(0.5-nR,0.5-nD);
    float rad=outer>0.5?0.0:min(r, min(bmax.x-bmin.x, bmax.y-bmin.y)*0.49);
    float d=sdBox(l,bmin,bmax,max(rad,0.0));
    #ifdef HAS_DERIV
      float aa=fwidth(d)*1.25;
    #else
      float aa=0.025;
    #endif
    float mask=1.0-smoothstep(-aa, aa, d);
    vec3 core=mix(vec3(0.07,0.28,0.92), vec3(0.08,0.18,0.52), day);
    vec3 edge=mix(vec3(0.62,0.88,1.0), vec3(0.15,0.32,0.72), day);
    float rim=smoothstep(0.16,0.0,abs(d));
    vec3 wall=mix(core, edge, rim);
    wall+=vec3(1.0,0.84,0.45)*smoothstep(0.07,0.0,abs(d+0.11))*0.7;
    wall+=vec3(0.35,0.6,1.0)*exp(-abs(d)*7.0)*0.35;
    col=mix(bg, wall, mask);
    col+=mix(vec3(0.25,0.5,1.0), vec3(0.12,0.24,0.62), day)*exp(-max(d,0.0)*9.0)*mix(0.55,0.28,day)*(1.0-mask);
  } else {
    col=mix(vec3(0.012,0.02,0.06), vec3(0.945,0.925,0.875), day);
    float glow=0.0;
    if(idAt(tile+vec2(-1.0,0.0))==1.0) glow=max(glow, exp(-(l.x+0.5)*7.5));
    if(idAt(tile+vec2(1.0,0.0))==1.0) glow=max(glow, exp(-(-l.x+0.5)*7.5));
    if(idAt(tile+vec2(0.0,-1.0))==1.0) glow=max(glow, exp(-(l.y+0.5)*7.5));
    if(idAt(tile+vec2(0.0,1.0))==1.0) glow=max(glow, exp(-(-l.y+0.5)*7.5));
    col+=mix(vec3(0.18,0.4,0.95), vec3(0.16,0.30,0.62), day)*glow*mix(0.45,0.2,day);
    if(id>2.5 && id<3.5) col=mix(vec3(0.05,0.02,0.09), vec3(0.86,0.84,0.93), day);
    if(id>1.5 && id<2.5){
      col=mix(vec3(0.07,0.03,0.1), vec3(0.90,0.86,0.76), day);
      float bar=smoothstep(0.09,0.04,abs(l.y))*step(abs(l.x),0.42);
      col+=vec3(0.72,0.42,0.05)*bar;
    }
    if(id>3.5 && id<4.5 && u_flags.x>0.5){
      float sheen=0.55+0.45*sin(tp.x*2.2+tp.y*1.4+u_time*2.0);
      col+=vec3(0.20,0.55,0.95)*mix(0.22,0.38,day)*sheen;
    }
    if(id>7.5 && id<8.5 && u_flags.y>0.5){
      float spin=sin(atan(l.y,l.x)*5.0+u_time*3.0);
      col+=vec3(0.55,0.22,0.9)*(0.22+0.14*spin);
    }
    if(id>4.5 && id<5.5){
      col+=mix(vec3(0.15,0.35,0.7), vec3(0.25,0.32,0.5), day)*mix(0.12,0.16,day);
    }
    if(id>8.5 && id<9.5 && u_more.x>0.5){
      float pud=length(l*vec2(1.05,1.35))-0.3;
      col=mix(col, vec3(0.42,0.1,0.62), smoothstep(0.1,-0.12,pud));
      col+=vec3(0.7,0.3,1.0)*exp(-abs(pud)*5.0)*0.25;
    }
    if(id>9.5 && id<10.5 && u_more.y>0.5){
      float dia=abs(l.x)+abs(l.y)-0.2;
      col=mix(col, vec3(0.25,1.0,0.82), smoothstep(0.08,0.0,dia));
      col+=vec3(0.4,1.0,0.85)*exp(-abs(dia)*6.0)*0.35;
    }
    if(id>10.5 && id<11.5 && u_more.z>0.5){
      float w=sin(u_time*(3.1+u_more.w*0.28)+tile.x*1.3+tile.y*0.7);
      float hot=smoothstep(0.05,0.35,w);
      float core=length(l)-0.16;
      col=mix(col, mix(vec3(0.12,0.22,0.45), vec3(1.0,0.92,0.35), hot), 0.45);
      if(core<0.0) col=mix(vec3(0.45,0.7,1.0), vec3(1.0,0.95,0.55), hot);
    }
  }
  float vig=smoothstep(1.25,0.55,length(m));
  col*=mix(0.92,1.0,vig);
  col=mix(col, vec3(1.0), clamp(u_flash,0.0,0.45));
  gl_FragColor=vec4(col,1.0);
}`;
}

function spriteFS(deriv) {
  return (deriv ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV 1\n' : '') + `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
varying float v_kind;
varying float v_aux;
varying float v_aux2;
varying vec3 v_col;
uniform float u_time;
uniform float u_light;
float aa(float d){
  #ifdef HAS_DERIV
    return fwidth(d)*1.35;
  #else
    return 0.03;
  #endif
}
float star(vec2 p){
  float an=3.14159265/5.0;
  float bn=mod(atan(p.y,p.x)+3.14159265, 2.0*an)-an;
  return length(p)*cos(bn)-0.46;
}
void main(){
  vec2 p=v_uv*2.0-1.0;
  p.y=-p.y;
  float kind=floor(v_kind+0.5);
  float d=1.0;
  vec3 col=v_col;
  float extra=0.0;
  if(kind<0.5){
    float prize=step(0.5, v_aux);
    d=length(p)-(0.32+prize*0.1);
    col=mix(vec3(1.0,0.94,0.78), vec3(0.86,0.42,0.02), step(0.5,u_light));
    col=mix(col, vec3(1.0,0.78,0.16), prize);
    col+=vec3(1.0)*smoothstep(0.28,0.0,length(p-vec2(-0.1,0.12)))*0.55;
  } else if(kind<1.5){
    float pulse=0.5+0.5*sin(u_time*6.5);
    d=length(p)-(0.32+0.08*pulse);
    float ring=abs(length(p)-(0.62+0.05*pulse))-0.04;
    d=min(d, ring);
    col=mix(vec3(1.0,0.95,0.8), vec3(1.0,0.55,0.85), 0.35+0.35*pulse);
    extra=0.25*pulse;
  } else if(kind<2.5){
    float ca=cos(v_aux);
    float sa=sin(v_aux);
    vec2 faceDir=vec2(ca, -sa);
    vec2 side=vec2(-faceDir.y, faceDir.x);
    if(side.y<0.0) side=-side;
    vec2 upDir=side;
    float faceAng=atan(faceDir.y, faceDir.x);
    float ang=atan(p.y,p.x)-faceAng;
    ang=mod(ang+3.14159265, 6.2831853)-3.14159265;
    float mouth=clamp(v_aux2, 0.02, 1.2);
    float body=length(p)-0.72;
    float bite=mouth-abs(ang);
    float pac=max(body, bite);
    d=pac;
    vec2 eyeC=faceDir*-0.14+upDir*0.26;
    vec2 pupilAt=eyeC+faceDir*0.08;
    float munchEye=length(p-eyeC)-0.2;
    float munchPupil=length(p-pupilAt)-0.09;
    float munchGlint=length(p-eyeC-upDir*0.06+faceDir*0.02)-0.045;
    float cheek=length(p-(eyeC+faceDir*0.22))-0.09;
    col=mix(vec3(1.0,0.9,0.22), vec3(1.0,0.55,0.02), smoothstep(-0.35,0.7,dot(p,faceDir)));
    col=mix(col, vec3(1.0,0.98,0.72), smoothstep(0.02,-0.16,body)*0.7);
    if(body<0.0 && pac>0.0) col=mix(vec3(0.45,0.05,0.1), vec3(1.0,0.42,0.16), smoothstep(mouth,0.0,abs(ang)));
    if(cheek<0.0 && pac<0.0) col=mix(col, vec3(1.0,0.42,0.32), 0.8);
    if(munchEye<0.0 && pac<0.0) col=vec3(0.98,0.99,1.0);
    if(munchPupil<0.0 && pac<0.0) col=vec3(0.14,0.07,0.16);
    if(munchGlint<0.0 && munchEye<0.0 && pac<0.0) col=vec3(1.0);
    extra=0.28;
  } else if(kind<4.5){
    vec2 q=p;
    float wave=-0.58+0.1*sin(q.x*9.0+u_time*8.0+v_aux2);
    vec2 box=abs(q-vec2(0.0,-0.02))-vec2(0.42,0.34);
    float rect=length(max(box,vec2(0.0)))+min(max(box.x,box.y),0.0)-0.16;
    float dome=length(vec2(q.x, max(q.y-0.02,0.0)))-0.46;
    float body=max(min(rect, dome), wave-q.y);
    vec2 eL=vec2(-0.18,0.14);
    vec2 eR=vec2(0.18,0.14);
    if(kind>3.5){
      d=body;
      col=mix(vec3(0.18,0.28,0.95), vec3(1.0), clamp(v_aux,0.0,1.0));
      float eye=min(length(q-eL*vec2(1.0,0.7)), length(q-eR*vec2(1.0,0.7)))-0.07;
      float mouth=abs(q.y+0.18+0.05*sin(q.x*14.0+u_time*10.0))-0.035;
      mouth=max(mouth, abs(q.x)-0.28);
      if(eye<0.0 || mouth<0.0) { col=vec3(0.95,0.97,1.0); d=min(d, min(eye, mouth)); }
    } else {
      vec2 pup=vec2(cos(v_aux), -sin(v_aux))*0.07;
      float eye=min(length(q-eL), length(q-eR))-0.15;
      float pupil=min(length(q-eL-pup), length(q-eR-pup))-0.075;
      d=body;
      if(eye<0.02) { col=vec3(0.97,0.98,1.0); d=eye; }
      if(pupil<0.02 && eye<0.04) { col=vec3(0.08,0.12,0.28); d=pupil; }
    }
    extra=0.18;
  } else if(kind<5.5){
    vec2 q=p*0.75;
    vec2 eL=vec2(-0.22,0.05);
    vec2 eR=vec2(0.22,0.05);
    vec2 pup=vec2(cos(v_aux), -sin(v_aux))*0.08;
    float eye=min(length(q-eL), length(q-eR))-0.2;
    float pupil=min(length(q-eL-pup), length(q-eR-pup))-0.09;
    d=eye;
    col=vec3(0.96);
    if(pupil<0.02) { col=vec3(0.15,0.35,0.95); d=pupil; }
  } else if(kind<6.5){
    float g=floor(v_aux+0.5);
    if(g>6.5){ d=star(p); col=vec3(1.0,0.92,0.45); }
    else if(g>5.5){ d=max(abs(p.x)*0.85+abs(p.y)*0.55, abs(p.y)*0.9)-0.48; col=v_col; }
    else if(g<0.5){
      d=min(length(p-vec2(-0.18,0.05))-0.32, length(p-vec2(0.2,-0.08))-0.3);
      col=vec3(0.95,0.16,0.28);
    } else {
      d=length(p-vec2(0.0,-0.04))-0.42;
      col=v_col;
    }
    float leaf=length(p-vec2(0.12,0.42))-0.12;
    if(leaf<0.0 && g<6.5){ d=min(d, leaf); col=vec3(0.25,0.85,0.4); }
    extra=0.12;
  } else if(kind<7.5){
    float amt=clamp(v_aux,0.0,1.0);
    float reach=0.12+amt*0.78;
    float slabT=abs(p.y-(1.0-reach*0.5))-reach*0.5;
    float slabB=abs(p.y-(-1.0+reach*0.5))-reach*0.5;
    d=min(slabT, slabB);
    d=max(d, abs(p.x)-0.72);
    float slat=abs(fract(p.y*2.2+0.5)-0.5)-0.22;
    col=mix(vec3(0.04,0.10,0.18), vec3(0.45,0.88,1.0), smoothstep(0.16,0.0,slat));
    float seam=abs(p.y)-0.04;
    if(seam<0.0 && amt>0.72){ col=vec3(1.0,0.86,0.32); d=min(d, seam); }
    extra=0.1*amt;
  } else if(kind<8.5){
    vec2 q=abs(p)-vec2(0.62,0.62);
    d=length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-0.12;
    float stripe=smoothstep(0.08,0.0,abs(fract((p.x+p.y+u_time*0.8)*3.0)-0.5)-0.18);
    col=mix(vec3(1.0,0.45,0.12), vec3(0.25,0.08,0.05), stripe);
    extra=0.15;
  } else if(kind<9.5){
    d=length(p)-0.5;
    col=v_col;
    extra=v_aux;
  } else if(kind<10.5){
    float spin=sin(atan(p.y,p.x)*4.0+u_time*3.5);
    d=abs(length(p)-0.42)-0.08;
    d=min(d, length(p)-0.12);
    col=mix(vec3(0.65,0.35,1.0), vec3(0.4,0.9,1.0), 0.5+0.5*spin);
    extra=0.4;
  } else {
    float amt=clamp(v_aux,0.0,1.0);
    vec2 q=abs(p)-vec2(0.18,0.72);
    d=length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-0.08;
    col=vec3(0.7,0.95,1.0);
    extra=0.45*amt;
    if(amt<0.04) d=1.0;
  }
  float w=aa(d);
  float mask=1.0-smoothstep(-w, w, d);
  float glow=exp(-max(d,0.0)*4.2)*(0.35+extra);
  float a=clamp(mask+glow*0.85, 0.0, 1.0);
  if(kind>8.5 && kind<9.5) a*=clamp(v_aux2,0.0,1.0);
  vec3 rgb=col*(mask+glow);
  gl_FragColor=vec4(rgb, a);
}`;
}

class View {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.dpr = 1;
    this.fit = [1, 1, 0, 0];
    this.gl = canvasEl.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    }) || canvasEl.getContext('experimental-webgl', { alpha: false, antialias: false, depth: false, stencil: false });
    this.mode = '2d';
    this.ctx = null;
    this.data = new Float32Array(64000);
    this.count = 0;
    this.tileMaze = -1;
    if (this.gl) {
      try { this.initGL(); this.mode = 'webgl'; }
      catch (err) {
        console.warn('WebGL shader failed, using canvas.', err);
        this.gl = null;
      }
    }
    if (!this.gl) {
      this.ctx = canvasEl.getContext('2d', { alpha: false });
      this.mode = '2d';
    }
    canvasEl.dataset.renderer = this.mode;
  }
  initGL() {
    const gl = this.gl;
    const deriv = gl.getExtension('OES_standard_derivatives');
    this.mazeProg = program(gl, MAZE_VS, mazeFS(!!deriv));
    this.spriteProg = program(gl, SPRITE_VS, spriteFS(!!deriv));
    const grab = (prog, names) => {
      const out = {};
      for (const name of names) out[name] = gl.getUniformLocation(prog, name);
      return out;
    };
    this.mazeU = grab(this.mazeProg, ['u_grid', 'u_res', 'u_fit', 'u_time', 'u_flash', 'u_light', 'u_flags', 'u_more', 'u_tiles']);
    this.mazeAttr = gl.getAttribLocation(this.mazeProg, 'a_pos');
    this.spriteU = grab(this.spriteProg, ['u_grid', 'u_fit', 'u_time', 'u_light']);
    this.spriteAttr = [
      ['a_pos', 2, 0], ['a_uv', 2, 8], ['a_kind', 1, 16],
      ['a_aux', 1, 20], ['a_aux2', 1, 24], ['a_col', 3, 28],
    ].map(([name, size, off]) => [gl.getAttribLocation(this.spriteProg, name), size, off]);
    this.tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.buf = gl.createBuffer();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DEPTH_TEST);
  }
  resize(cssW, cssH) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const cap = coarse ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    const w = Math.max(2, Math.round(cssW * this.dpr));
    const h = Math.max(2, Math.round(cssH * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }
  computeFit(zoom, shakeX, shakeY) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const z = Math.min(1, zoom);
    this.fit = [z, z, (shakeX / w) * 2, (shakeY / h) * 2];
  }
  upload(base, mazeIndex) {
    if (!this.gl || this.tileMaze === mazeIndex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, boardCols(), boardRows(), 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, base);
    this.tileMaze = mazeIndex;
  }
  push(cx, cy, size, kind, aux, aux2, r, g, b) {
    const h = size * 0.5;
    const x0 = cx - h; const y0 = cy - h; const x1 = cx + h; const y1 = cy + h;
    const c = [x0, y0, 0, 0, x1, y0, 1, 0, x1, y1, 1, 1, x0, y0, 0, 0, x1, y1, 1, 1, x0, y1, 0, 1];
    const data = this.data;
    let n = this.count;
    if (n + 60 > data.length) return;
    for (let i = 0; i < 6; i++) {
      const o = i * 4;
      data[n++] = c[o]; data[n++] = c[o + 1]; data[n++] = c[o + 2]; data[n++] = c[o + 3];
      data[n++] = kind; data[n++] = aux; data[n++] = aux2;
      data[n++] = r; data[n++] = g; data[n++] = b;
    }
    this.count = n;
  }
  draw(alpha) {
    const zoom = zoomFor(state);
    const sx = reduceMotion ? 0 : Math.sin(state.time * 48) * shake;
    const sy = reduceMotion ? 0 : Math.cos(state.time * 37) * shake;
    this.computeFit(zoom, sx, sy);
    this.upload(state.base, state.mazeIndex);
    this.count = 0;
    buildSprites(this, alpha);
    if (this.mode === 'webgl') this.drawGL();
    else this.draw2D();
  }
  drawGL() {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    const day = document.documentElement.getAttribute('data-theme') === 'light' ? 1 : 0;
    const mu = this.mazeU;
    gl.useProgram(this.mazeProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.enableVertexAttribArray(this.mazeAttr);
    gl.vertexAttribPointer(this.mazeAttr, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(mu.u_grid, boardCols(), boardRows());
    gl.uniform2f(mu.u_res, w, h);
    gl.uniform4fv(mu.u_fit, this.fit);
    gl.uniform1f(mu.u_time, state.time);
    gl.uniform1f(mu.u_flash, flash);
    gl.uniform1f(mu.u_light, day);
    gl.uniform4f(mu.u_flags,
      state.hazards.ice ? 1 : 0, state.hazards.rift ? 1 : 0, state.hazards.phase ? 1 : 0, state.hazards.shutter ? 1 : 0);
    gl.uniform4f(mu.u_more,
      state.hazards.tar ? 1 : 0, state.hazards.boost ? 1 : 0, state.hazards.volt ? 1 : 0, state.diffIndex || 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mu.u_tiles, 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const su = this.spriteU;
    gl.useProgram(this.spriteProg);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count), gl.DYNAMIC_DRAW);
    const stride = 10 * 4;
    for (const [attr, size, off] of this.spriteAttr) {
      if (attr < 0) continue;
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, size, gl.FLOAT, false, stride, off);
    }
    gl.uniform2f(su.u_grid, boardCols(), boardRows());
    gl.uniform4fv(su.u_fit, this.fit);
    gl.uniform1f(su.u_time, state.time);
    gl.uniform1f(su.u_light, day);
    gl.drawArrays(gl.TRIANGLES, 0, this.count / 10);
  }
  draw2D() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const day = document.documentElement.getAttribute('data-theme') === 'light';
    ctx.fillStyle = day ? '#f6f1e6' : '#070814';
    ctx.fillRect(0, 0, w, h);
    const base = state.base;
    const cols = boardCols();
    const rows = boardRows();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const id = base[y * cols + x];
        if (id !== TILE.WALL) {
          const hazards = state.hazards;
          let fill = '';
          if (id === TILE.TAR && hazards.tar) fill = 'rgba(120, 40, 170, 0.55)';
          else if (id === TILE.BOOST && hazards.boost) fill = 'rgba(40, 230, 190, 0.7)';
          else if (id === TILE.VOLT && hazards.volt) fill = 'rgba(255, 220, 80, 0.45)';
          else if (id === TILE.ICE && hazards.ice) fill = 'rgba(80, 170, 255, 0.28)';
          if (!fill) continue;
          const p = this.px(x, y);
          const q = this.px(x + 1, y + 1);
          ctx.fillStyle = fill;
          ctx.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
          continue;
        }
        const p = this.px(x, y);
        const q = this.px(x + 1, y + 1);
        const rw = q[0] - p[0];
        const rh = q[1] - p[1];
        ctx.fillStyle = day ? '#1a3f8f' : '#1d4ed8';
        roundRect(ctx, p[0] + rw * 0.08, p[1] + rh * 0.08, rw * 0.84, rh * 0.84, Math.min(rw, rh) * 0.28);
        ctx.fill();
      }
    }
    const n = this.count;
    const data = this.data;
    for (let i = 0; i < n; i += 60) {
      const x0 = data[i];
      const y0 = data[i + 1];
      const x1 = data[i + 10];
      const y1 = data[i + 21];
      const kind = data[i + 4];
      const aux = data[i + 5];
      const aux2 = data[i + 6];
      const r = data[i + 7];
      const g = data[i + 8];
      const b = data[i + 9];
      const c0 = this.px(x0, y0);
      const c1 = this.px(x1, y1);
      const cx = (c0[0] + c1[0]) / 2;
      const cy = (c0[1] + c1[1]) / 2;
      const rad = Math.abs(c1[0] - c0[0]) * 0.36;
      ctx.fillStyle = 'rgb(' + (r * 255 | 0) + ',' + (g * 255 | 0) + ',' + (b * 255 | 0) + ')';
      ctx.beginPath();
      if (kind < 2.5 && kind > 1.5) {
        const mouth = aux2;
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rad, aux + mouth, aux + Math.PI * 2 - mouth);
        ctx.fill();
        const cax = Math.cos(aux);
        const say = Math.sin(aux);
        let sx = -say;
        let sy = cax;
        if (sy > 0) { sx = -sx; sy = -sy; }
        const ex = cx + (-cax * 0.16 + sx * 0.26) * rad;
        const ey = cy + (-say * 0.16 + sy * 0.26) * rad;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex, ey, rad * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1208';
        ctx.beginPath();
        ctx.arc(ex + cax * rad * 0.07, ey + say * rad * 0.07, rad * 0.07, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind > 2.5 && kind < 5.5) {
        ctx.arc(cx, cy - rad * 0.05, rad * 0.85, Math.PI, 0);
        ctx.lineTo(cx + rad * 0.85, cy + rad * 0.7);
        ctx.lineTo(cx - rad * 0.85, cy + rad * 0.7);
        ctx.fill();
        if (kind < 3.5 || kind > 4.5) {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(cx - rad * 0.28, cy - rad * 0.1, rad * 0.22, 0, Math.PI * 2);
          ctx.arc(cx + rad * 0.28, cy - rad * 0.1, rad * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind > 6.5 && kind < 7.5) {
        const reach = (0.12 + aux * 0.78) * rad * 1.35;
        ctx.fillStyle = '#16304a';
        ctx.fillRect(cx - rad * 0.9, cy - rad * 1.25, rad * 1.8, reach);
        ctx.fillRect(cx - rad * 0.9, cy + rad * 1.25 - reach, rad * 1.8, reach);
        ctx.fillStyle = '#7ad4ff';
        ctx.fillRect(cx - rad * 0.9, cy - rad * 1.25, rad * 1.8, 2);
        ctx.fillRect(cx - rad * 0.9, cy + rad * 1.25 - 2, rad * 1.8, 2);
      } else {
        ctx.arc(cx, cy, Math.max(1.5, rad), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  px(tx, ty) {
    const mX = (tx / boardCols()) * 2 - 1;
    const mY = 1 - (ty / boardRows()) * 2;
    const nX = mX * this.fit[0] + this.fit[2];
    const nY = mY * this.fit[1] + this.fit[3];
    return [(nX * 0.5 + 0.5) * this.canvas.width, (1 - (nY * 0.5 + 0.5)) * this.canvas.height];
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function zoomFor(s) {
  if (reduceMotion) return 1;
  if (s.mode === 'ready') {
    const u = 1 - s.timer / s.timerMax;
    const e = u * u * (3 - 2 * u);
    return 0.9 + 0.1 * e;
  }
  if (s.mode === 'clearing') return 1;
  return 1;
}

function lerpActor(ent, alpha) {
  let dx = ent.x - ent.px;
  const cols = boardCols();
  if (dx > cols / 2) dx -= cols;
  else if (dx < -cols / 2) dx += cols;
  return { x: ent.px + dx * alpha, y: ent.py + (ent.y - ent.py) * alpha };
}

const FRUIT_RGB = [
  [0.95, 0.16, 0.28], [0.85, 0.2, 0.55], [1, 0.55, 0.12], [0.9, 0.12, 0.18],
  [0.25, 0.8, 0.38], [1, 0.82, 0.28], [0.35, 0.9, 1], [1, 0.92, 0.45],
];

function buildSprites(view, alpha) {
  const hazards = state.hazards;
  if (hazards.rift) {
    for (const r of state.rifts) view.push(r.x + 0.5, r.y + 0.5, 1.15, 10, 0, 0, 0.7, 0.4, 1);
  }
  if (hazards.phase) {
    for (const s of state.phases) {
      if (s.amount > 0.04) view.push(s.x + 0.5, s.y + 0.5, 1.05, 11, s.amount, 0, 0.6, 0.95, 1);
    }
  }
  const dots = state.dots;
  const cols = boardCols();
  const rows = boardRows();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = dots[y * cols + x];
      if (d === 1 || d === 3) {
        const prize = d === 3;
        view.push(x + 0.5, y + 0.5, prize ? 0.62 : 0.46, 0, prize ? 1 : 0, 0, prize ? 1 : 1, prize ? 0.78 : 0.94, prize ? 0.16 : 0.78);
      } else if (d === 2) view.push(x + 0.5, y + 0.5, 1.15, 1, 0, 0, 1, 0.9, 0.7);
    }
  }
  if (hazards.shutter) {
    for (const s of state.shutters) {
      if (s.amount > 0.03) view.push(s.x + 0.5, s.y + 0.5, 1.05, 7, s.amount, 0, 0.6, 0.9, 1);
    }
  }
  const bonuses = state.bonuses || (state.fruit && state.fruit.active ? [state.fruit] : []);
  for (let i = 0; i < bonuses.length; i++) {
    const f = bonuses[i];
    if (!f.active) continue;
    const bob = Math.sin(state.time * 4 + i) * 0.06;
    const rgb = FRUIT_RGB[f.glyph] || FRUIT_RGB[0];
    view.push(f.x, f.y + bob, 1.2, 6, f.glyph, 0, rgb[0], rgb[1], rgb[2]);
  }
  if (hazards.crusher) {
    for (const c of state.crushers) {
      if (c.amount) view.push(c.x, c.y, 0.92, 8, 0, 0, 1, 0.45, 0.1);
    }
  }
  for (const g of state.ghosts) {
    if (g.ai === 'revive') continue;
    const pos = lerpActor(g, alpha);
    const ang = Math.atan2((g.facing || g.dir || LEFT).y, (g.facing || g.dir || LEFT).x);
    if (g.ai === 'eyes') {
      view.push(pos.x, pos.y, 1.15, 5, ang, 0, 1, 1, 1);
      continue;
    }
    const fright = g.frightened && state.fright > 0;
    let kind = fright ? 4 : 3;
    let flashW = 0;
    if (fright && state.fright < 1.7) flashW = Math.sin(state.time * 18) > 0 ? 0.85 : 0;
    const col = fright ? [0.25, 0.4, 1] : g.color;
    const size = 1.42 * (g.name === 'Flare' && state.elroy ? 1.06 : 1);
    view.push(pos.x, pos.y, size, kind, fright ? flashW : ang, g.name.length, col[0], col[1], col[2]);
  }
  const p = state.player;
  if (!(p.mercy > 0 && Math.sin(state.time * 28) > 0.15)) {
    const pos = lerpActor(p, alpha);
    const face = p.facing || LEFT;
    const ang = Math.atan2(face.y, face.x);
    let mouth = 0.08 + 0.55 * Math.abs(Math.sin(p.chomp));
    let size = 1.5;
    if (state.mode === 'dying') {
      const t = 1 - state.timer / state.timerMax;
      mouth = mouth + (1.15 - mouth) * t;
      size *= Math.max(0.05, 1 - t * t);
    }
    view.push(pos.x, pos.y, size, 2, ang, mouth, 1, 0.86, 0.2);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    view.push(q.x, q.y, q.size, 9, 0.3, q.life / q.max, q.r, q.g, q.b);
  }
}

// --- Particles, HUD, input ------------------------------------------------

function burst(x, y, r, g, b, n, speed) {
  for (let i = 0; i < n && particles.length < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random());
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.35 + Math.random() * 0.3, max: 0.65, size: 0.18 + Math.random() * 0.22,
      r, g, b,
    });
  }
}
function floater(x, y, text) {
  floaters.push({ x, y, text, life: 0.85, max: 0.85 });
  if (floaters.length > 6) floaters.shift();
}
function vibrate(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ }
}

function onEvents() {
  for (const e of state.events) {
    if (e.type === 'dot') {
      audio.dot();
      if (particles.length < 50) burst(e.x, e.y, 1, 0.92, 0.7, 2, 2.2);
    } else if (e.type === 'boost') {
      floater(e.x, e.y, 'Boost');
    } else if (e.type === 'power') {
      audio.power();
      burst(e.x, e.y, 0.5, 0.7, 1, 16, 4);
      floater(e.x, e.y, '+50');
      flash = 0.18;
      vibrate(12);
    } else if (e.type === 'ghost') {
      audio.ghost(e.chain);
      burst(e.x, e.y, 0.7, 0.9, 1, 14, 3.5);
      floater(e.x, e.y, '+' + e.points);
      shake = Math.max(shake, 5);
    } else if (e.type === 'fruit') {
      audio.fruit();
      burst(e.x, e.y, 1, 0.8, 0.3, 12, 3);
      floater(e.x, e.y, e.name + ' +' + e.points);
    } else if (e.type === 'death') {
      audio.die();
      burst(state.player.x, state.player.y, 1, 0.8, 0.2, 24, 4.5);
      shake = 10;
      vibrate(28);
    } else if (e.type === 'clear') {
      audio.clear();
      flash = 0.22;
      if (e.bonus) floater(state.player.x, state.player.y, 'Sweep +' + e.bonus);
    } else if (e.type === 'life') {
      audio.life();
      floater(state.player.x, state.player.y - 1, 'Extra life');
    } else if (e.type === 'level') {
      audio.start();
    } else if (e.type === 'rift') {
      burst(e.x, e.y, 0.7, 0.4, 1, 8, 3);
    } else if (e.type === 'elroy') {
      floater(state.ghosts[0].x, state.ghosts[0].y, e.stage === 2 ? 'Flare surges' : 'Flare hunts harder');
    }
  }
}

function tickFx(dt) {
  shake *= Math.exp(-dt * 6);
  if (shake < 0.2) shake = 0;
  flash *= Math.exp(-dt * 8);
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.life -= dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vx *= 0.98;
    q.vy *= 0.98;
    if (q.life <= 0) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    floaters[i].life -= dt;
    if (floaters[i].life <= 0) floaters.splice(i, 1);
  }
}

function renderFloaters() {
  const root = ui.floaters;
  while (root.children.length < floaters.length) {
    const s = document.createElement('span');
    root.appendChild(s);
  }
  while (root.children.length > floaters.length) root.removeChild(root.lastChild);
  for (let i = 0; i < floaters.length; i++) {
    const f = floaters[i];
    const p = view.px(f.x, f.y - (1 - f.life / f.max) * 0.8);
    const el = root.children[i];
    el.textContent = f.text;
    el.style.transform = 'translate(' + (p[0] / view.dpr) + 'px,' + (p[1] / view.dpr) + 'px) translate(-50%,-50%)';
    el.style.opacity = String(Math.min(1, f.life * 2));
  }
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function syncHUD() {
  setText(ui.score, state.score.toLocaleString('en-US'));
  setText(ui.best, best.toLocaleString('en-US'));
  setText(ui.level, String(state.level));
  setText(ui.mazeName, state.mazeName);
  const heat = state.pelletTotal ? 1 - state.pelletLeft / state.pelletTotal : 0;
  const heatPct = Math.round(heat * 100);
  if (shown.heat !== heatPct) {
    shown.heat = heatPct;
    ui.heat.style.width = heatPct + '%';
    setText(ui.heatLabel, heatPct + '%');
  }
  const sm = Math.round(speedMeter(state.shownSpeed) * 1000);
  if (shown.sm !== sm) {
    shown.sm = sm;
    ui.speedFill.style.width = (sm / 10) + '%';
  }
  const mult = state.speedTo ? (state.shownSpeed / SPEED_PRESETS[settings.speed].base) : 1;
  setText(ui.speedNow, SPEED_PRESETS[settings.speed].label + ' · ×' + mult.toFixed(2));
  const pressure = Math.min(100, Math.round((settings.difficulty / 3) * 46 + Math.min(state.level - 1, 18) / 18 * 42 + (state.elroy ? 12 : 0)));
  if (shown.pr !== pressure) {
    shown.pr = pressure;
    ui.diffFill.style.width = pressure + '%';
  }
  const flags = state.hazards;
  const extras = [
    flags.shutter ? 'shutters' : '',
    flags.ice ? 'ice' : '',
    flags.rift ? 'rifts' : '',
    flags.crusher ? 'crushers' : '',
    flags.tar ? 'tar' : '',
    flags.phase ? 'phase' : '',
    flags.boost ? 'boost' : '',
    flags.volt ? 'volt' : '',
  ].filter(Boolean).join(' · ');
  setText(ui.diffNow, DIFF_PRESETS[settings.difficulty].label + (extras ? ' · ' + extras : ' · open maze'));
  const gridLabel = GRID_LABEL[settings.grid] || 'Classic';
  const gridHint = GRID_HINT[settings.grid] || GRID_HINT[1];
  setText(ui.gridNow, gridLabel + ' · ' + gridHint);
  paintSettingsLock();
  const worth = document.getElementById('lightWorth');
  if (worth) {
    const now = lightValue(state.level);
    const gold = flags.prize ? ' Gold lights pay ' + (now * 5) + '.' : '';
    const climb = now >= 70 ? ' Top rate.' : ' Each level adds 5.';
    setText(worth, now + ' points.' + gold + climb);
  }
  paintPad();
  paintLives();
  paintBanner();
  paintScreens();
}

function paintLives() {
  const n = Math.max(0, state.lives);
  if (shown.lives === n) return;
  shown.lives = n;
  ui.lives.replaceChildren();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    ui.lives.appendChild(s);
  }
}

function paintBanner() {
  let title = '';
  let sub = '';
  let show = false;
  if (state.mode === 'ready') {
    show = true;
    title = 'Level ' + state.level;
    sub = state.mazeName + ' — ' + (state.blurb || '');
  } else if (state.mode === 'dying') {
    show = true;
    title = state.cause || 'Caught';
    sub = state.lives > 0 ? 'Get set…' : '';
  } else if (state.mode === 'clearing') {
    show = true;
    title = 'Maze clear';
    sub = state.clean ? 'Clean sweep. The next one is quicker.' : 'Next maze coming up.';
  }
  ui.banner.classList.toggle('show', show);
  if (show) {
    setText(ui.bannerTitle, title);
    setText(ui.bannerSub, sub);
  }
}

function consoleActive() {
  if (!settings.console) return false;
  const phone = matchMedia('(max-width: 820px), (max-height: 520px)').matches;
  const tablet = matchMedia('(pointer: coarse) and (min-width: 821px) and (min-height: 521px)').matches;
  return phone || tablet;
}
function paintScreens() {
  const over = state.mode === 'over';
  const menu = state.mode === 'menu';
  const pause = paused && state.mode === 'playing';
  const consoleMenu = menu && consoleActive();
  ui.overlay.classList.toggle('show', (menu && !consoleMenu) || over || pause);
  for (const el of ui.overlay.querySelectorAll('[data-screen]')) {
    const name = el.getAttribute('data-screen');
    const on = (menu && name === 'menu') || (pause && name === 'paused') || (over && name === 'over');
    el.classList.toggle('hidden', !on);
  }
  document.body.classList.toggle('is-paused', pause);
  if (over && !reported) {
    reported = true;
    const record = state.score > best;
    if (record) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* ignore */ }
    }
    const entry = {
      score: state.score,
      level: state.level,
      speed: SPEED_PRESETS[settings.speed].label,
      difficulty: DIFF_PRESETS[settings.difficulty].label,
      date: Date.now(),
    };
    history.recent.unshift(entry);
    history.recent = history.recent.slice(0, 8);
    history.top.push(entry);
    history.top.sort((a, b) => b.score - a.score || b.date - a.date);
    history.top = history.top.slice(0, 5);
    history.games = (history.games || 0) + 1;
    lastEntry = entry;
    saveHistory();
    ui.newRecord.classList.toggle('hidden', !record);
    setText(ui.finalScore, state.score.toLocaleString('en-US'));
    setText(ui.finalBest, best.toLocaleString('en-US'));
    setText(ui.finalLevel, String(state.level));
    setText(ui.deathCause, state.cause || 'The maze wins this one.');
    track('game-over', Object.assign({ score: state.score, level: state.level, cause: state.cause }, playSettings()));
    renderHistory();
  }
}

function fmtDate(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' +
      d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}
function entryDetails(row) {
  const parts = ['Lv ' + row.level];
  if (row.speed) parts.push(row.speed);
  if (row.difficulty) parts.push(row.difficulty);
  return parts.join(' · ');
}
function renderHistory() {
  const list = historyTab === 'recent' ? history.recent : history.top;
  ui.history.replaceChildren();
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = historyTab === 'recent' ? 'No games played yet.' : 'No scores yet. Be the first.';
    ui.history.appendChild(li);
  } else {
    list.forEach((row, i) => {
      const li = document.createElement('li');
      if (lastEntry && row.date === lastEntry.date && row.score === lastEntry.score) li.className = 'new';
      const rank = document.createElement('span');
      rank.className = 'rank' + (historyTab === 'top' ? ' medal' : '');
      rank.textContent = String(i + 1);
      const pts = document.createElement('span');
      pts.className = 'pts';
      pts.textContent = row.score.toLocaleString('en-US') + ' pts';
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = entryDetails(row);
      pts.appendChild(sub);
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = fmtDate(row.date);
      li.append(rank, pts, meta);
      ui.history.appendChild(li);
    });
  }
  const games = history.games || 0;
  setText(ui.games, games + ' game' + (games === 1 ? '' : 's') + ' played');
  const top = history.top[0];
  setText(ui.bestBig, top ? top.score.toLocaleString('en-US') : String(best || 0));
  setText(ui.bestMeta, top ? entryDetails(top) + (top.date ? ' · ' + fmtDate(top.date) : '') : (best ? 'Saved on this device' : 'No games played yet'));
}
function paintPad() {
  const pad = document.getElementById('btnPad');
  if (!pad) return;
  const label = state.mode === 'playing' ? (paused ? 'Resume' : 'Pause') : 'Play';
  if (pad.textContent !== label) {
    pad.textContent = label;
    pad.setAttribute('aria-label', label);
  }
}

function paintSeg(group, value) {
  group.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-value') === String(value) ? 'true' : 'false');
  });
}
function sessionLive() {
  return state.mode === 'ready' || state.mode === 'playing' || state.mode === 'dying' || state.mode === 'clearing';
}
function paintSettingsLock() {
  const card = document.querySelector('.settings');
  if (!card) return;
  const locked = sessionLive();
  if (card.classList.contains('is-locked') === locked) return;
  card.classList.toggle('is-locked', locked);
  card.querySelectorAll('.seg button').forEach((btn) => {
    btn.disabled = locked;
    if (locked) {
      if (btn.dataset.tip === undefined) btn.dataset.tip = btn.title || '';
      btn.title = 'Locked until this game ends';
    } else if (btn.dataset.tip !== undefined) {
      btn.title = btn.dataset.tip;
    }
  });
}
function bindSettings() {
  document.querySelectorAll('[data-setting]').forEach((group) => {
    const key = group.getAttribute('data-setting');
    const value = key === 'speed' ? settings.speed
      : key === 'difficulty' ? settings.difficulty
      : key === 'grid' ? settings.grid
      : settings.control;
    paintSeg(group, value);
  });
  canvas.style.cursor = settings.control === 'keys' ? 'default' : 'crosshair';
  const settingsCard = document.querySelector('.settings');
  if (!settingsCard) return;
  settingsCard.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-value]');
    if (!btn) return;
    const group = btn.closest('[data-setting]');
    if (!group) return;
    const key = group.getAttribute('data-setting');
    const raw = btn.getAttribute('data-value');
    if (sessionLive()) return;
    if (key === 'control') settings.control = raw === 'keys' || raw === 'mouse' ? raw : 'both';
    else if (key === 'speed') settings.speed = raw | 0;
    else if (key === 'grid') {
      settings.grid = clampIndex(raw | 0, 3, 1);
      setGrid(state, settings.grid);
      layout();
    }
    else settings.difficulty = raw | 0;
    paintSeg(group, key === 'control' ? settings.control : raw);
    saveSettings();
    applySettings(state, settings.speed, settings.difficulty);
    canvas.style.cursor = settings.control === 'keys' ? 'default' : 'crosshair';
    if (settings.control === 'keys') steer = 'keys';
    btn.blur();
  });
}

function mouseOn() { return settings.control !== 'keys'; }
function keysOn() { return settings.control !== 'mouse'; }

function setWish(dir) {
  if (!dir) return;
  wish = dir;
}

const pointer = { x: 0, y: 0, accum: 0, lastX: null, lastY: null };
let steer = 'keys';
let touchStart = null;

function armRun() {
  audio.unlock();
  if (state.mode === 'menu' || state.mode === 'over') startGame();
  else if (paused && state.mode === 'playing') {
    paused = false;
    if (audio.ctx) audio.ctx.resume();
  }
}

function overBoard(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function dirFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return wish;
  const fit = view && view.fit ? view.fit : [1, 1, 0, 0];
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
  const mX = (nx - fit[2]) / (fit[0] || 1);
  const mY = (ny - fit[3]) / (fit[1] || 1);
  const tx = (mX * 0.5 + 0.5) * boardCols();
  const ty = (0.5 - mY * 0.5) * boardRows();
  const dx = tx - state.player.x;
  const dy = ty - state.player.y;
  if (dx * dx + dy * dy < 0.2) return wish;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? RIGHT : LEFT;
  return dy >= 0 ? DOWN : UP;
}

function aimPointer(clientX, clientY) {
  pointer.x = clientX;
  pointer.y = clientY;
  steer = 'mouse';
  setWish(dirFromClient(clientX, clientY));
}

const PAD_DIRS = { up: UP, down: DOWN, left: LEFT, right: RIGHT };
let padAt = 0;
function pressPad(name) {
  const dir = PAD_DIRS[name];
  if (!dir) return;
  const now = performance.now();
  if (now - padAt < 280) {
    setWish(dir);
    return;
  }
  padAt = now;
  steer = 'touch';
  pointer.accum = 0;
  armRun();
  setWish(dir);
}

function onKey(e) {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const k = e.key;
  let dir = null;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') dir = UP;
  else if (k === 'ArrowDown' || k === 's' || k === 'S') dir = DOWN;
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') dir = LEFT;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') dir = RIGHT;
  if (dir) {
    e.preventDefault();
    if (!keysOn()) return;
    steer = 'keys';
    pointer.accum = 0;
    audio.unlock();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else if (paused) { paused = false; if (audio.ctx) audio.ctx.resume(); }
    setWish(dir);
    return;
  }
  if (k === ' ' || k === 'Escape') {
    e.preventDefault();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else togglePause();
  } else if (k === 'Enter') {
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else if (paused) togglePause();
  } else if (k === 'm' || k === 'M') {
    toggleMute();
  } else if (k === 't' || k === 'T') {
    applyTheme(settings.theme === 'light' ? 'dark' : 'light');
    saveSettings();
  }
}

function swipeDir(dx, dy) {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP);
}

function onBoardDown(e) {
  if (e.button != null && e.button !== 0) return;
  if (e.target.closest('button, a, #dpad')) return;
  const touch = e.pointerType === 'touch';
  if (touch) {
    touchStart = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    if (e.cancelable) e.preventDefault();
    return;
  }
  if (!mouseOn()) {
    if (state.mode === 'menu' || state.mode === 'over') armRun();
    return;
  }
  pointer.accum = 99;
  armRun();
  aimPointer(e.clientX, e.clientY);
}

function onPointerMove(e) {
  if (touchStart && e.pointerId === touchStart.id) {
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    if (dx * dx + dy * dy < 324) return;
    steer = 'touch';
    pointer.accum = 0;
    touchStart.moved = true;
    touchStart.x = e.clientX;
    touchStart.y = e.clientY;
    armRun();
    setWish(swipeDir(dx, dy));
    return;
  }
  if (e.pointerType === 'touch' || !mouseOn()) return;
  if (pointer.lastX != null) {
    pointer.accum += Math.abs(e.clientX - pointer.lastX) + Math.abs(e.clientY - pointer.lastY);
  }
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  if (pointer.accum > 14 && state.mode === 'playing' && !paused && overBoard(e.clientX, e.clientY)) {
    steer = 'mouse';
    setWish(dirFromClient(e.clientX, e.clientY));
  }
}

function onPointerUp(e) {
  if (!touchStart || (e && e.pointerId !== touchStart.id)) return;
  const start = touchStart;
  touchStart = null;
  if (start.moved || !e) return;
  steer = 'touch';
  pointer.accum = 0;
  armRun();
  setWish(dirFromClient(e.clientX, e.clientY));
}

function pollPad() {
  if (!navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (!pad) continue;
    const ax = pad.axes || [];
    if (Math.abs(ax[0] || 0) > 0.55 || Math.abs(ax[1] || 0) > 0.55) {
      if (Math.abs(ax[0]) > Math.abs(ax[1])) setWish(ax[0] > 0 ? RIGHT : LEFT);
      else setWish(ax[1] > 0 ? DOWN : UP);
    }
    const b = pad.buttons || [];
    if (b[12] && b[12].pressed) setWish(UP);
    else if (b[13] && b[13].pressed) setWish(DOWN);
    else if (b[14] && b[14].pressed) setWish(LEFT);
    else if (b[15] && b[15].pressed) setWish(RIGHT);
  }
}

function leaveRun() {
  paused = false;
  if (audio.ctx) audio.ctx.resume();
  wish = null;
  particles.length = 0;
  floaters.length = 0;
  state.score = 0;
  state.deaths = 0;
  state.cause = '';
  state.extra = false;
  state.runSeed = 0;
  loadLevel(state, 1, false);
  state.mode = 'menu';
  state.shownSpeed = state.speedTo;
  state.speedU = 1;
  shown.lives = -1;
}
function startGame() {
  audio.unlock();
  audio.start();
  paused = false;
  reported = false;
  particles.length = 0;
  floaters.length = 0;
  wish = null;
  begin(state);
  applySettings(state, settings.speed, settings.difficulty);
  shown.lives = -1;
  track('game-start', playSettings());
}
function togglePause() {
  if (state.mode !== 'playing' && !paused) return;
  if (state.mode === 'over' || state.mode === 'menu') return;
  paused = !paused;
  if (paused) {
    if (audio.ctx) audio.ctx.suspend();
  } else if (audio.ctx) audio.ctx.resume();
}
function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  audio.setMuted(settings.muted);
  document.getElementById('btnMute').setAttribute('aria-pressed', settings.muted ? 'true' : 'false');
}

function contentWidth(el) {
  if (!el) return window.innerWidth;
  const s = getComputedStyle(el);
  const pad = (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0);
  return Math.max(0, el.clientWidth - pad);
}
function layout() {
  const stage = document.getElementById('stage');
  const dpad = document.getElementById('dpad');
  const topbar = document.getElementById('topbar');
  const modeBar = document.querySelector('.mode-bar');
  const consoleOn = document.body.classList.contains('is-console');
  const dpadShown = getComputedStyle(dpad).display !== 'none';
  const dpadH = dpadShown ? dpad.offsetHeight + 8 : 0;
  const compact = matchMedia('(max-width: 820px), (max-height: 520px)').matches;
  const viewport = window.visualViewport;
  const vh = viewport ? viewport.height : window.innerHeight;
  const vw = viewport ? viewport.width : window.innerWidth;
  const top = topbar ? topbar.offsetHeight : 0;
  const modeH = modeBar && getComputedStyle(modeBar).display !== 'none' ? modeBar.offsetHeight + 8 : 0;
  const tune = document.querySelector('.panel-left');
  const tuneShown = tune && consoleOn && getComputedStyle(tune).display !== 'none';
  const tuneH = tuneShown ? tune.offsetHeight + 12 : 0;
  const stageStyle = stage ? getComputedStyle(stage) : null;
  const padY = stageStyle ? (parseFloat(stageStyle.paddingTop) || 0) + (parseFloat(stageStyle.paddingBottom) || 0) : 0;
  const chip = ui.mazeName;
  const chipH = chip ? chip.offsetHeight + 8 : 0;
  const innerW = contentWidth(stage);
  const availW = Math.max(160, Math.min(innerW || vw, vw - 8));
  if (consoleOn && stage) {
    const w = Math.max(160, Math.floor(contentWidth(stage)));
    const h = Math.round(w * boardRows() / boardCols());
    const gap = 10;
    const need = padY + chipH + h + gap + (dpadShown ? dpad.offsetHeight : 0) + 8;
    stage.style.minHeight = Math.ceil(need) + 'px';
    wrap.style.width = w + 'px';
    wrap.style.height = h + 'px';
    view.resize(w, h);
    return;
  }
  if (stage) stage.style.minHeight = '';
  const availH = compact
    ? Math.max(200, vh - top - modeH - dpadH - padY - tuneH - chipH - 18)
    : Math.max(260, vh - (stage ? stage.getBoundingClientRect().top : top) - dpadH - padY - chipH - 28);
  let w = Math.floor(availW);
  let h = Math.round(w * boardRows() / boardCols());
  if (h > availH) {
    h = Math.floor(availH);
    w = Math.round(h * boardCols() / boardRows());
  }
  wrap.style.width = w + 'px';
  wrap.style.height = h + 'px';
  view.resize(w, h);
}

function frame(now) {
  requestAnimationFrame(frame);
  try {
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pollPad();
    if (steer === 'mouse' && mouseOn() && state.mode === 'playing' && !paused && overBoard(pointer.x, pointer.y)) {
      setWish(dirFromClient(pointer.x, pointer.y));
    }
    if (!paused) {
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard++ < 8) {
        step(state, STEP, wish);
        onEvents();
        acc -= STEP;
      }
      if (guard >= 8) acc = 0;
    }
    tickFx(dt);
    const alpha = paused ? 1 : acc / STEP;
    view.draw(alpha);
    syncHUD();
    renderFloaters();
    const playing = state.mode === 'playing' && !paused;
    const remain = state.pelletTotal ? state.pelletLeft / state.pelletTotal : 1;
    audio.siren(playing, remain, state.fright, state.time);
  } catch (err) {
    if (!frame.logged) { console.error(err); frame.logged = true; }
  }
}

function boot() {
  audio = new Sfx();
  view = new View(canvas);
  bindSettings();
  renderHistory();
  setText(ui.best, best.toLocaleString('en-US'));
  document.getElementById('btnMute').setAttribute('aria-pressed', settings.muted ? 'true' : 'false');
  ui.legend.replaceChildren();
  for (const g of GHOST_DEFS) {
    const li = document.createElement('li');
    const sw = document.createElement('i');
    sw.style.background = 'rgb(' + (g.color[0] * 255 | 0) + ',' + (g.color[1] * 255 | 0) + ',' + (g.color[2] * 255 | 0) + ')';
    const div = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = g.name;
    const span = document.createElement('span');
    span.textContent = g.role;
    div.append(b, span);
    li.append(sw, div);
    ui.legend.appendChild(li);
  }
  const facts = [...document.querySelectorAll('#facts li')];
  if (facts.length) {
    ui.fact.textContent = facts[0].textContent;
    setInterval(() => {
      factI = (factI + 1) % facts.length;
      ui.fact.textContent = facts[factI].textContent;
    }, 8000);
  }
  let actionAt = 0;
  function runAction(a) {
    const now = performance.now();
    if (now - actionAt < 280) return;
    actionAt = now;
    audio.unlock();
    if (a === 'start') startGame();
    else if (a === 'resume') { paused = false; if (audio.ctx) audio.ctx.resume(); }
    else if (a === 'quit') leaveRun();
  }
  wrap.addEventListener('pointerdown', (e) => {
    const action = e.target.closest ? e.target.closest('[data-action]') : null;
    if (action) {
      if (e.button != null && e.button !== 0) return;
      runAction(action.getAttribute('data-action'));
      return;
    }
    onBoardDown(e);
  });
  wrap.addEventListener('click', (e) => {
    const action = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!action) return;
    runAction(action.getAttribute('data-action'));
  });
  document.getElementById('btnPause').addEventListener('click', () => {
    audio.unlock();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else togglePause();
  });
  document.getElementById('btnMute').addEventListener('click', () => { audio.unlock(); toggleMute(); });
  const btnTheme = document.getElementById('btnTheme');
  applyTheme(settings.theme);
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      applyTheme(settings.theme === 'light' ? 'dark' : 'light');
      saveSettings();
    });
  }
  const btnConsole = document.getElementById('btnConsole');
  const modeKnob = document.getElementById('modeKnob');
  function paintConsole() {
    document.body.classList.toggle('is-console', consoleActive());
    if (btnConsole) btnConsole.setAttribute('aria-pressed', settings.console ? 'true' : 'false');
    if (modeKnob) modeKnob.textContent = settings.console ? 'Console mode' : 'Normal mode';
    if (state) paintScreens();
  }
  paintConsole();
  if (btnConsole) {
    btnConsole.addEventListener('click', () => {
      settings.console = !settings.console;
      saveSettings();
      paintConsole();
      layout();
    });
  }
  document.getElementById('btnClear').addEventListener('click', () => {
    if (!window.confirm('Clear all saved scores?')) return;
    history = emptyHistory();
    lastEntry = null;
    best = 0;
    saveHistory();
    try { localStorage.removeItem(BEST_KEY); } catch (e) { /* ignore */ }
    renderHistory();
    setText(ui.best, '0');
  });
  const tabs = document.getElementById('historyTabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      historyTab = btn.getAttribute('data-tab') === 'recent' ? 'recent' : 'top';
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderHistory();
    });
  }
  const btnPad = document.getElementById('btnPad');
  if (btnPad) {
    btnPad.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      if (state.mode === 'menu' || state.mode === 'over') startGame();
      else togglePause();
    });
  }
  const dpad = document.getElementById('dpad');
  function onPad(e) {
    const btn = e.target.closest ? e.target.closest('[data-dir]') : null;
    if (!btn) return;
    if (e.pointerType && e.pointerType !== 'mouse' && e.cancelable) e.preventDefault();
    pressPad(btn.getAttribute('data-dir'));
  }
  dpad.addEventListener('pointerdown', onPad);
  dpad.addEventListener('click', onPad);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing' && !paused) togglePause();
  });
  function onResize() {
    paintConsole();
    layout();
  }
  window.addEventListener('resize', onResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
  layout();
  window.__muncher = { get state() { return state; }, get wish() { return wish; }, view };
  requestAnimationFrame(frame);
}

boot();

})();
