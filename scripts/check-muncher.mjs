// Behaviour checks for Neon Muncher's maze simulation.
import { createMatch, begin, step, loadLevel, LEFT, RIGHT, UP, DOWN, TILE, COLS, canWalk, hazardFlags, playerTargetSpeed, MAZES, mazeFromSeed, DIFF_PRESETS } from '../games/neon-muncher/sim.mjs';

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

function tileOf(state, x, y) {
  const tx = Math.floor(((x % COLS) + COLS) % COLS);
  const ty = Math.floor(y);
  if (ty < 0 || ty >= 31) return TILE.WALL;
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
