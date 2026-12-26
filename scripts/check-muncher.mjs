// Behaviour checks for Neon Muncher's maze simulation.
import { createMatch, begin, step, loadLevel, LEFT, RIGHT, UP, DOWN, TILE, COLS, canWalk, hazardFlags, playerTargetSpeed, lightValue, MAZES, mazeFromSeed, LIGHT_TARGETS, LIGHT_SLACK, mazeChange, reachTiles, DIFF_PRESETS } from '../games/neon-muncher/sim.mjs';

const dirs = [RIGHT, LEFT, UP, DOWN];
let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('✖ ' + msg);
    failed++;
  }
}

assert(MAZES.length === 3, 'three mazes');
for (const maze of MAZES) {
  assert(maze.pelletTotal > 140, maze.name + ' pellets ' + maze.pelletTotal);
  assert(maze.powers.length === 4, maze.name + ' energizers');
  assert(maze.rifts.length === 2, maze.name + ' rifts');
  assert(maze.shutters.length >= 4, maze.name + ' shutters');
  assert(maze.crushers.length >= 1, maze.name + ' crusher');
}

const fresh = createMatch();
assert(fresh.speedIndex === 1 && fresh.diffIndex === 1, 'defaults are the second notch');
assert(DIFF_PRESETS[1].ghost < 0.84 && DIFF_PRESETS[1].fright > 1, 'tuned is a notch easier');
const sameA = mazeFromSeed(11);
const sameB = mazeFromSeed(11);
assert(sameA.id === sameB.id && sameA.base.every((t, i) => t === sameB.base[i]), 'a seed rebuilds the same maze');
const other = mazeFromSeed(99);
assert(other.base.some((t, i) => t !== sameA.base[i]), 'a new seed builds a new maze');
let randomOk = 0;
for (let n = 1; n <= 40; n++) {
  const maze = mazeFromSeed(n * 104729);
  if (maze.pelletTotal > 140 && maze.powers.length === 4 && maze.rifts.length === 2 && maze.shutters.length >= 4) randomOk++;
}
assert(randomOk === 40, 'random mazes stay playable, ' + randomOk);
const seeded = createMatch();
seeded.runSeed = 11;
loadLevel(seeded, 1, true);
const level1 = seeded.base.slice();
loadLevel(seeded, 2, true);
assert(seeded.base.some((t, i) => t !== level1[i]), 'the next level is a new maze');
loadLevel(seeded, 1, true);
assert(seeded.base.every((t, i) => t === level1[i]), 'dying back onto a level keeps its maze');
assert(playerTargetSpeed(5, 1) > playerTargetSpeed(1, 1), 'speed rises with level');
assert(!hazardFlags(1, 1).shutter && hazardFlags(2, 1).shutter, 'tuned shutters arrive on level 2');
assert(!hazardFlags(1, 0).shutter, 'gentle delays shutters');
assert(hazardFlags(1, 3).shutter && hazardFlags(1, 3).ice && hazardFlags(2, 3).crusher, 'relentless starts hot and adds crushers next');
assert(lightValue(1) === 10 && lightValue(3) === 20 && lightValue(20) === 70, 'lights pay more on later levels');
assert(hazardFlags(4, 1).tar && hazardFlags(5, 1).boost && !hazardFlags(1, 1).volt && hazardFlags(7, 1).volt, 'later levels add tar, boost, and volt');
function openTiles(maze) {
  let n = 0;
  for (const t of maze.base) if (t !== TILE.WALL && t !== TILE.HOUSE && t !== TILE.DOOR) n++;
  return n;
}
function doubleLanes(maze) {
  const cols = maze.cols;
  const rows = maze.rows;
  const open = (t) => t === TILE.FLOOR || t === TILE.TUNNEL || t === TILE.ICE || t === TILE.TAR || t === TILE.BOOST || t === TILE.VOLT;
  let runs = 0;
  const note = (run) => { if (run >= 3) runs++; };
  for (let y = 0; y < rows - 1; y++) {
    let run = 0;
    for (let x = 0; x < cols; x++) {
      if (open(maze.base[y * cols + x]) && open(maze.base[(y + 1) * cols + x])) run++;
      else { note(run); run = 0; }
    }
    note(run);
  }
  for (let x = 0; x < cols - 1; x++) {
    let run = 0;
    for (let y = 0; y < rows; y++) {
      if (open(maze.base[y * cols + x]) && open(maze.base[y * cols + x + 1])) run++;
      else { note(run); run = 0; }
    }
    note(run);
  }
  return runs;
}
const families = new Set();
for (let n = 1; n <= 24; n++) families.add(mazeFromSeed(n * 104729, 1, 4).family);
assert(families.size >= 5, 'maze patterns vary, got ' + families.size);
const wide = mazeFromSeed(104729, 0, 1);
const classic = mazeFromSeed(104729, 1, 1);
const close = mazeFromSeed(104729, 3, 1);
assert(wide.cols === 20 && wide.rows === 22, 'wide board is 20×22');
assert(classic.cols === 28 && classic.rows === 31, 'classic board is 28×31');
assert(close.cols === 44 && close.rows === 49, 'close board is 44×49');
assert(wide.cols < classic.cols && classic.cols < close.cols, 'denser grids have more, smaller cells');
assert(openTiles(close) > openTiles(wide), 'the close board holds more of the maze');
let clean = 0;
for (let n = 1; n <= 12; n++) {
  const seed = n * 104729;
  if (doubleLanes(mazeFromSeed(seed, 0, 1)) === 0 && doubleLanes(mazeFromSeed(seed, 1, 1)) === 0) clean++;
}
assert(clean === 12, 'level 1 corridors stay one tile wide, ' + clean + ' of 12');
for (const grid of [0, 1, 2, 3]) {
  for (const heat of [1, 2, 5, 9]) {
    const layouts = new Set();
    let uneven = 0;
    let doubled = 0;
    for (let n = 1; n <= 60; n++) {
      const maze = mazeFromSeed(Math.imul(n, 747796405) >>> 0, grid, heat);
      const lights = maze.dots.reduce((sum, d) => sum + (d ? 1 : 0), 0);
      const target = LIGHT_TARGETS[grid][heat <= 1 ? 0 : 1];
      if (Math.abs(lights - target) > target * LIGHT_SLACK || maze.pelletTotal !== lights) uneven++;
      if (doubleLanes(maze)) doubled++;
      layouts.add(maze.base.map((t) => (t === TILE.WALL ? 1 : 0)).join(''));
    }
    const at = 'grid ' + grid + ' heat ' + heat;
    assert(uneven === 0, at + ' keeps nearly the same number of lights, ' + uneven + ' differ');
    assert(doubled === 0, at + ' keeps single lanes, ' + doubled + ' doubled');
    assert(layouts.size >= 40, at + ' mazes vary, ' + layouts.size + ' of 60');
  }
}

for (const grid of [0, 1, 2, 3]) {
  const match = createMatch({ gridIndex: grid });
  let least = 1;
  for (let n = 0; n < 40; n++) {
    const last = match.base;
    begin(match);
    least = Math.min(least, mazeChange(last, match.base));
  }
  for (let level = 1; level <= 12; level++) {
    loadLevel(match, level, true);
    const got = reachTiles(match.base, { x: Math.floor(match.player.x), y: Math.floor(match.player.y) });
    assert(!match.dots.some((d, i) => d && !got[i]), 'grid ' + grid + ' level ' + level + ' every light can be reached over ice and rifts');
  }
  begin(match);
  for (let t = 0; t < 1800; t++) {
    match.player.mercy = 9;
    match.eatenLife = 999;
    step(match, 1 / 60, null);
    for (const g of match.ghosts) assert(tileOf(match, g.x, g.y) !== TILE.WALL, 'grid ' + grid + ' ' + g.name + ' stays out of walls');
  }
  assert(least >= 0.1, 'grid ' + grid + ' new games look different, least ' + (least * 100).toFixed(0) + '%');
}

function tileOf(state, x, y) {
  const tx = Math.floor(((x % COLS) + COLS) % COLS);
  const ty = Math.floor(y);
  if (ty < 0 || ty >= state.rows) return TILE.WALL;
  return state.base[ty * COLS + tx];
}

function pump(state, seconds, wish) {
  const dt = 1 / 120;
  for (let t = 0; t < seconds; t += dt) {
    step(state, dt, typeof wish === 'function' ? wish(state) : wish);
    const p = state.player;
    assert(Number.isFinite(p.x) && p.y > -0.2 && p.y < 31.2, 'player position');
    if (state.mode === 'playing') {
      const tb = tileOf(state, p.x, p.y);
      assert(tb !== TILE.WALL && tb !== TILE.HOUSE && tb !== TILE.DOOR, 'player left the corridor ' + p.x.toFixed(2) + ',' + p.y.toFixed(2));
    }
    for (const g of state.ghosts) {
      const tb = tileOf(state, g.x, g.y);
      assert(tb !== TILE.WALL, g.name + ' entered a wall');
      assert(!(tb === TILE.HOUSE && g.ai === 'active') && !(tb === TILE.DOOR && g.ai === 'active'), g.name + ' active inside the house');
    }
    if (failed > 8) return;
  }
}

const wander = createMatch();
begin(wander);
pump(wander, 1.3, null);
const scoreBefore = wander.score;
pump(wander, 8, (s) => {
  const p = s.player;
  const tx = Math.floor(((p.x % COLS) + COLS) % COLS);
  const ty = Math.floor(p.y);
  const cur = p.dir || LEFT;
  const left = cur.y < 0 ? LEFT : cur.x < 0 ? DOWN : cur.y > 0 ? RIGHT : UP;
  for (const d of [left, cur, { x: -left.x, y: -left.y }, { x: -cur.x, y: -cur.y }]) {
    if (canWalk(s, tx + d.x, ty + d.y, p)) return d;
  }
  return LEFT;
});
assert(wander.score > scoreBefore + 40, 'eating scores, got ' + wander.score);

const gates = createMatch();
begin(gates);
loadLevel(gates, 2, true);
pump(gates, 1.2, null);
assert(gates.mode === 'playing' && gates.hazards.shutter, 'level 2 is playing with shutters');
const sh = gates.shutters[0];
gates.seal = [sh.y * COLS + sh.x];
step(gates, 1 / 120, null);
assert(!canWalk(gates, sh.x, sh.y, gates.player), 'closed shutter blocks');

const clear = createMatch();
begin(clear);
pump(clear, 1.3, null);
const speed1 = clear.speedTo;
clear.dots.fill(0);
clear.pelletLeft = 0;
step(clear, 1 / 60, null);
assert(clear.mode === 'clearing', 'clearing the maze');
pump(clear, 1.5, null);
assert(clear.level === 2, 'advanced to level 2, got ' + clear.level);
assert(clear.lives === 3, 'a new level starts with three lives, got ' + clear.lives);
const bonus = createMatch();
begin(bonus);
bonus.mode = 'playing';
bonus.eatenLevel = Math.ceil(bonus.pelletTotal * 0.11);
bonus.pelletLeft = bonus.pelletTotal;
step(bonus, 1 / 60, null);
assert(bonus.bonuses.some((item) => item.active), 'a bonus appears as the maze is eaten');
bonus.lives = 1;
loadLevel(bonus, 3, true);
assert(bonus.lives === 3 && bonus.bonusSpawned === 0, 'the next maze restores three lives and clears bonuses');
assert(clear.speedTo > speed1, 'level 2 is faster');
assert(/shutter/i.test(clear.blurb), 'level 2 explains shutters');

const scare = createMatch();
begin(scare);
pump(scare, 1.2, null);
scare.fright = 5;
const ghost = scare.ghosts[0];
ghost.ai = 'active';
ghost.frightened = true;
ghost.x = scare.player.x;
ghost.y = scare.player.y;
const before = scare.score;
step(scare, 1 / 120, null);
assert(scare.score - before >= 200, 'frightened ghost is worth 200');

if (failed) {
  console.error(failed + ' check(s) failed');
  process.exit(1);
}
console.log('✔ neon muncher simulation');
