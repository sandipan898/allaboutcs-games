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
export const GRID_BOARDS = Object.freeze([
  { cols: 20, rows: 22 },
  { cols: 28, rows: 31 },
  { cols: 36, rows: 40 },
  { cols: 44, rows: 49 },
]);
export let COLS = GRID_BOARDS[1].cols;
export let ROWS = GRID_BOARDS[1].rows;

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

export const TILE = Object.freeze({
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

export const UP = Object.freeze({ x: 0, y: -1 });
export const LEFT = Object.freeze({ x: -1, y: 0 });
export const DOWN = Object.freeze({ x: 0, y: 1 });
export const RIGHT = Object.freeze({ x: 1, y: 0 });
// Tie-break order matches the arcade: up, left, down, right.
export const DIRS = Object.freeze([UP, LEFT, DOWN, RIGHT]);

export const SPEED_PRESETS = Object.freeze([
  { id: 'leisure', label: 'Leisure', base: 5.35, growth: 0.034 },
  { id: 'arcade', label: 'Arcade', base: 7.3, growth: 0.048 },
  { id: 'brisk', label: 'Brisk', base: 9.0, growth: 0.06 },
  { id: 'frenzy', label: 'Frenzy', base: 10.6, growth: 0.072 },
]);

export const DIFF_PRESETS = Object.freeze([
  { id: 'gentle', label: 'Gentle', ghost: 0.72, fright: 1.55, scatter: 1.48, shift: -1, elroy: 0.14 },
  { id: 'tuned', label: 'Tuned', ghost: 0.78, fright: 1.2, scatter: 1.18, shift: 0, elroy: 0.2 },
  { id: 'sharp', label: 'Sharp', ghost: 0.91, fright: 0.7, scatter: 0.66, shift: 1, elroy: 0.36 },
  { id: 'relentless', label: 'Relentless', ghost: 0.96, fright: 0.5, scatter: 0.4, shift: 2, elroy: 0.48 },
]);

export const GHOST_DEFS = Object.freeze([
  { name: 'Flare', color: [1, 0.24, 0.38], role: 'Hunts the tile you stand on' },
  { name: 'Lure', color: [1, 0.46, 0.84], role: 'Aims four tiles ahead of you' },
  { name: 'Flux', color: [0.28, 0.9, 1], role: 'Mirrors Flare across your path' },
  { name: 'Drift', color: [1, 0.64, 0.2], role: 'Chases, then bolts when close' },
]);

export const FRUITS = Object.freeze([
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
export const LIGHT_TARGETS = Object.freeze([[170, 175], [300, 343], [530, 560], [810, 830]]);
export const LIGHT_SLACK = 0.025;
const POWER = 50;

export function hazardFlags(level, diffIndex) {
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

export function blurbFor(level, diffIndex) {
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

export function lightValue(level) {
  const steps = Math.min(12, Math.max(0, (level | 0) - 1));
  return DOT + steps * 5;
}

export function playerTargetSpeed(level, speedIndex) {
  const p = SPEED_PRESETS[speedIndex];
  const steps = Math.min(Math.max(level, 1) - 1, 24);
  return p.base * Math.min(SPEED_CAP, 1 + steps * p.growth);
}

export function speedMeter(shown) {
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
export function reachTiles(base, start) {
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

export const MAZES = SPECS.map(buildMaze);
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

export function mazeFromSeed(seed, density = 1, heat = 1) {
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

export function loadLevel(state, level, ready) {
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

export function setGrid(state, gridIndex) {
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

export function createMatch(opts = {}) {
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

export function begin(state) {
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
export function mazeChange(a, b) {
  if (a.length !== b.length) return 1;
  let n = 0;
  for (let i = 0; i < a.length; i++) if ((a[i] === TILE.WALL) !== (b[i] === TILE.WALL)) n++;
  return n / a.length;
}

export function applySettings(state, speedIndex, diffIndex) {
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

export function canWalk(state, x, y, ent) {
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

export function step(state, dt, wish) {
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
