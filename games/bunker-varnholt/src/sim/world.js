// Collision, line of sight and path finding on the level grid. Walls and floors
// are grid cells with a floor and a ceiling height; everything standing in a room
// is an axis-aligned box in `obs`.
import { LEVEL, W, H, OX, ON } from './level.js';
import { ALL_PROPS } from './extras.js';

export const STEP_UP = 0.46;
const EPS = 1e-4;

const col = (x) => Math.floor(x) - OX;
const row = (z) => Math.floor(-z) - ON;
export const cellAt = (x, z) => row(z) * W + col(x);
export const inGrid = (x, z) => col(x) >= 0 && col(x) < W && row(z) >= 0 && row(z) < H;
export const roomAt = (x, z) => (inGrid(x, z) ? LEVEL.room[cellAt(x, z)] : 0);

export function createWorld() {
  const world = { obs: [], cells: new Map(), navBlock: new Uint8Array(W * H), navVersion: 0 };
  for (const p of ALL_PROPS) addObstacle(world, { ...p, alive: true });
  for (const d of LEVEL.doors) {
    if (d.kind === 'arch') continue;
    addObstacle(world, { ...d, kind: 'door', alive: true, open: 0, target: 0, base: d.y0 });
  }
  return world;
}

export function addObstacle(world, o) {
  o.index = world.obs.length;
  world.obs.push(o);
  o.cells = [];
  for (let r = row(o.z1 - EPS); r <= row(o.z0 + EPS); r++) {
    for (let c = col(o.x0 + EPS); c <= col(o.x1 - EPS); c++) {
      const i = r * W + c;
      o.cells.push(i);
      if (!world.cells.has(i)) world.cells.set(i, []);
      world.cells.get(i).push(o);
    }
  }
  refreshNav(world, o);
  return o;
}

export function removeObstacle(world, o) {
  o.alive = false;
  refreshNav(world, o);
}

export function blocks(o) {
  return o.alive && !(o.kind === 'door' && o.open > 0.8);
}

// Machines and markers plan through any door that is not locked.
const navBlocks = (o) => o.alive && !(o.kind === 'door' && !o.locked);

export function refreshNav(world, o) {
  for (const i of o.cells) {
    const cx = (i % W) + OX + 0.5;
    const cz = -(Math.floor(i / W) + ON + 0.5);
    let blocked = 0;
    for (const p of world.cells.get(i)) {
      // A cell is walkable for a machine when its centre keeps clear of the box.
      if (navBlocks(p) && p.x0 - 0.3 < cx && p.x1 + 0.3 > cx && p.z0 - 0.3 < cz && p.z1 + 0.3 > cz && p.y0 < LEVEL.floor[i] + 1.5) blocked = 1;
    }
    world.navBlock[i] = blocked;
  }
  world.navVersion++;
}

export function openDoor(world, o) {
  o.locked = false;
  o.target = 1;
  refreshNav(world, o);
}

export function stepDoors(world, dt) {
  for (const o of world.obs) {
    if (o.kind !== 'door' || o.open === o.target) continue;
    const d = dt / 0.7;
    o.open = o.open < o.target ? Math.min(o.target, o.open + d) : Math.max(o.target, o.open - d);
    o.y0 = o.base + (o.y1 - o.base) * o.open;
  }
}

// Walks the grid along a ray. Returns the nearest solid thing within `max`.
export function raycast(world, ox, oy, oz, dx, dy, dz, max, skip) {
  let c = col(ox);
  let r = row(oz);
  const sx = dx > 0 ? 1 : -1;
  const sr = dz < 0 ? 1 : -1;
  const tdx = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : Infinity;
  const tdz = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : Infinity;
  let tx = tdx === Infinity ? Infinity : (dx > 0 ? c + OX + 1 - ox : ox - (c + OX)) * tdx;
  let tz = tdz === Infinity ? Infinity : (dz < 0 ? r + ON + 1 + oz : -oz - (r + ON)) * tdz;
  let t = 0;
  let nx = 0;
  let nz = 0;
  const best = { t: max, nx: 0, ny: 0, nz: 0, kind: null, ob: null };
  for (let guard = 0; guard < 400; guard++) {
    if (c < 0 || c >= W || r < 0 || r >= H) break;
    const i = r * W + c;
    if (LEVEL.solid[i]) {
      if (t < best.t) Object.assign(best, { t, nx, ny: 0, nz, kind: 'wall', ob: null });
      break;
    }
    const yIn = oy + dy * t;
    if (t > 0 && (yIn < LEVEL.floor[i] || yIn > LEVEL.ceil[i])) {
      if (t < best.t) Object.assign(best, { t, nx, ny: 0, nz, kind: 'wall', ob: null });
      break;
    }
    const tOut = Math.min(tx, tz);
    const list = world && world.cells.get(i);
    if (list) {
      for (const o of list) {
        if (!o.alive || o === skip) continue;
        const h = rayBox(ox, oy, oz, dx, dy, dz, o);
        if (h && h.t < best.t) Object.assign(best, { ...h, kind: 'ob', ob: o });
      }
    }
    if (dy < 0) {
      const tf = (LEVEL.floor[i] - oy) / dy;
      if (tf >= t - EPS && tf <= tOut && tf < best.t) Object.assign(best, { t: Math.max(0, tf), nx: 0, ny: 1, nz: 0, kind: 'floor', ob: null });
    } else if (dy > 0) {
      const tc = (LEVEL.ceil[i] - oy) / dy;
      if (tc >= t - EPS && tc <= tOut && tc < best.t) Object.assign(best, { t: Math.max(0, tc), nx: 0, ny: -1, nz: 0, kind: 'ceil', ob: null });
    }
    if (best.t <= tOut) break;
    if (tx < tz) { t = tx; tx += tdx; c += sx; nx = -sx; nz = 0; } else { t = tz; tz += tdz; r += sr; nx = 0; nz = sr; }
    if (t >= max) break;
  }
  best.x = ox + dx * best.t;
  best.y = oy + dy * best.t;
  best.z = oz + dz * best.t;
  return best;
}

function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let t0 = 0;
  let t1 = Infinity;
  let axis = 0;
  let sign = 0;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const lo = [b.x0, b.y0, b.z0];
  const hi = [b.x1, b.y1, b.z1];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < lo[a] || o[a] > hi[a]) return null;
      continue;
    }
    let n = (lo[a] - o[a]) / d[a];
    let f = (hi[a] - o[a]) / d[a];
    let s = -1;
    if (n > f) { const m = n; n = f; f = m; s = 1; }
    if (n > t0) { t0 = n; axis = a; sign = s; }
    if (f < t1) t1 = f;
    if (t0 > t1) return null;
  }
  if (sign === 0) return null; // started inside the box
  return { t: t0, nx: axis === 0 ? sign : 0, ny: axis === 1 ? sign : 0, nz: axis === 2 ? sign : 0 };
}

export function canSee(world, ax, ay, az, bx, by, bz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const d = Math.hypot(dx, dy, dz);
  if (d < 1e-3) return true;
  return raycast(world, ax, ay, az, dx / d, dy / d, dz / d, d).kind === null;
}

// Highest floor or box top the body can stand on right now.
export function groundUnder(world, x, z, y, r) {
  let g = -Infinity;
  for (let k = 0; k < 5; k++) {
    const px = x + (k === 1 ? r : k === 2 ? -r : 0) * 0.6;
    const pz = z + (k === 3 ? r : k === 4 ? -r : 0) * 0.6;
    if (!inGrid(px, pz)) continue;
    const i = cellAt(px, pz);
    if (LEVEL.solid[i]) continue;
    if (LEVEL.floor[i] <= y + STEP_UP) g = Math.max(g, LEVEL.floor[i]);
    const list = world.cells.get(i);
    if (list) for (const o of list) if (blocks(o) && o.y1 <= y + STEP_UP && px > o.x0 && px < o.x1 && pz > o.z0 && pz < o.z1) g = Math.max(g, o.y1);
  }
  return g;
}

// Moves a standing cylinder and slides it along whatever it touches.
export function moveBody(world, b, dx, dz) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let s = 0; s < steps; s++) {
    b.x += dx / steps;
    b.z += dz / steps;
    for (let pass = 0; pass < 3; pass++) if (!pushOut(world, b)) break;
  }
}

function pushOut(world, b) {
  let moved = false;
  const c0 = col(b.x - b.r);
  const c1 = col(b.x + b.r);
  const r0 = row(b.z + b.r);
  const r1 = row(b.z - b.r);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * W + c;
      const out = c < 0 || c >= W || r < 0 || r >= H;
      if (out || LEVEL.solid[i] || LEVEL.floor[i] > b.y + STEP_UP || LEVEL.ceil[i] < b.y + b.h) {
        moved = separate(b, c + OX, c + OX + 1, -(r + ON + 1), -(r + ON)) || moved;
      }
      const list = world.cells.get(i);
      if (list) {
        for (const o of list) {
          if (blocks(o) && o !== b.self && o.y1 > b.y + STEP_UP && o.y0 < b.y + b.h) moved = separate(b, o.x0, o.x1, o.z0, o.z1) || moved;
        }
      }
    }
  }
  return moved;
}

function separate(b, x0, x1, z0, z1) {
  const px = Math.min(Math.max(b.x, x0), x1);
  const pz = Math.min(Math.max(b.z, z0), z1);
  let dx = b.x - px;
  let dz = b.z - pz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= b.r * b.r - 1e-7) return false;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const k = (b.r - d) / d;
    b.x += dx * k;
    b.z += dz * k;
    return true;
  }
  // The centre is inside: leave by the nearest face.
  const l = b.x - x0;
  const rr = x1 - b.x;
  const n = b.z - z0;
  const f = z1 - b.z;
  const m = Math.min(l, rr, n, f);
  if (m === l) b.x = x0 - b.r;
  else if (m === rr) b.x = x1 + b.r;
  else if (m === n) b.z = z0 - b.r;
  else b.z = z1 + b.r;
  return true;
}

const queue = new Int32Array(W * H);

// Walking distance from every reachable cell to a target cell.
export function flowField(world, x, z, out = new Uint16Array(W * H)) {
  out.fill(65535);
  if (!inGrid(x, z)) return out;
  const start = cellAt(x, z);
  let head = 0;
  let tail = 0;
  out[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const i = queue[head++];
    for (const step of [1, -1, W, -W]) {
      const j = i + step;
      if (j < 0 || j >= W * H || LEVEL.solid[j] || world.navBlock[j] || out[j] !== 65535) continue;
      // Walking from j to i.
      if (LEVEL.floor[i] - LEVEL.floor[j] > STEP_UP || LEVEL.floor[j] - LEVEL.floor[i] > 0.6) continue;
      out[j] = out[i] + 1;
      queue[tail++] = j;
    }
  }
  return out;
}

// Direction to walk along a flow field, cutting corners when the diagonal is clear.
export function flowDir(field, world, x, z) {
  const i = cellAt(x, z);
  let best = field[i] === 65535 ? 65534 : field[i];
  let bx = 0;
  let bz = 0;
  const cx = Math.floor(x) + 0.5;
  const cz = -(Math.floor(-z) + 0.5);
  const open = (j, from) => field[j] !== 65535 && Math.abs(LEVEL.floor[j] - LEVEL.floor[from]) <= 0.6;
  for (let dn = -1; dn <= 1; dn++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dn && !dc) continue;
      const j = i + dn * W + dc;
      if (j < 0 || j >= W * H || !open(j, i)) continue;
      if (dn && dc && (!open(i + dn * W, i) || !open(i + dc, i))) continue;
      const cost = field[j] + (dn && dc ? 0.4 : 0);
      if (cost < best) { best = cost; bx = cx + dc - x; bz = cz - dn - z; }
    }
  }
  const d = Math.hypot(bx, bz);
  return d < 1e-6 ? null : { x: bx / d, z: bz / d, dist: field[i] };
}
