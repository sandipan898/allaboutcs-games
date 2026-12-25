// Traces light through the bunker once and writes src/assets/lightmap.webp.
//
//   npm run bake        (needs ffmpeg with libwebp on the PATH)
//
// Each pixel gets direct light with soft shadows plus three bounces, separately
// for the three light groups in level.js. The groups are stacked as three grey
// images, and the renderer tints and mixes them, so lights can switch on, flicker
// or turn red at no extra cost.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { LEVEL, W, H, OX, ON } from '../src/sim/level.js';
import { createWorld, raycast, cellAt, inGrid } from '../src/sim/world.js';
import { buildCharts, SIDES } from '../src/charts.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GROUPS = 3;
const RAYS = Number(process.env.RAYS || 160);
const BOUNCES = 3;
const ALBEDO = 0.52;
const REACH = 34;

const atlas = buildCharts();
const { width, height, charts } = atlas;
const world = createWorld();
for (const o of world.obs) {
  // Doors move and jets of light through them would be wrong either way: leave them open.
  if (o.kind === 'door' || o.kind === 'columnside') o.alive = false;
}

let state = 1;
const rnd = () => { state = (Math.imul(state, 1664525) + 1013904223) | 0; return (state >>> 0) / 4294967296; };

// World position and normal for a pixel of a chart.
function surface(c, u, v) {
  const e = 0.015;
  if (c.kind === 'floor' || c.kind === 'ceil') {
    const x = Math.min(c.x0 + c.uLen - e, Math.max(c.x0 + e, c.x0 + u));
    const n = Math.min(c.n0 + c.vLen - e, Math.max(c.n0 + e, c.n0 + v));
    const i = cellAt(x, -n);
    if (LEVEL.solid[i] || LEVEL.room[i] !== c.room) return null;
    const up = c.kind === 'floor';
    return { x, y: up ? LEVEL.floor[i] + e : LEVEL.ceil[i] - e, z: -n, nx: 0, ny: up ? 1 : -1, nz: 0 };
  }
  const s = SIDES[c.side];
  const along = Math.min(c.uLen - e, Math.max(e, u));
  const y = c.y0 + Math.min(c.vLen - e, Math.max(e, v));
  if (s.dr) {
    const n = c.line + ON + (s.dr > 0 ? 1 - e : e);
    return { x: c.from + OX + along, y, z: -n, nx: s.nx, ny: 0, nz: s.nz };
  }
  return { x: c.line + OX + (s.dc > 0 ? 1 - e : e), y, z: -(c.from + ON + along), nx: s.nx, ny: 0, nz: s.nz };
}

const inside = (p) => {
  const list = world.cells.get(cellAt(p.x, p.z));
  return !!list && list.some((o) => o.alive && p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1 && p.y > o.y0 - 0.05 && p.y < o.y1);
};

function direct(p, flat, out, at) {
  for (const l of LEVEL.lamps) {
    const cx = l.x - p.x;
    const cy = l.y - p.y;
    const cz = l.z - p.z;
    const far = cx * cx + cy * cy + cz * cz;
    if (far > REACH * REACH) continue;
    if (!flat && cx * p.nx + cy * p.ny + cz * p.nz < -0.8) continue;
    const samples = far < 100 ? 8 : 4;
    let sum = 0;
    for (let k = 0; k < samples; k++) {
      const jx = l.x + (((k % 2) + rnd()) / 2 - 0.5) * 2 * l.hw;
      const jz = l.z + (((k >> 1) % 2 + rnd()) / 2 - 0.5) * 2 * l.hd;
      const dx = jx - p.x;
      const dy = l.y - p.y;
      const dz = jz - p.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.05) continue;
      const facing = flat ? 0.5 : (dx * p.nx + dy * p.ny + dz * p.nz) / d;
      if (facing <= 0) continue;
      const lampFacing = l.wall ? 0.7 : dy / d; // ceiling lamps shine down
      if (lampFacing <= 0) continue;
      const hit = raycast(world, p.x, p.y, p.z, dx / d, dy / d, dz / d, d - 0.06);
      if (hit.kind) continue;
      sum += (facing * lampFacing) / Math.max(0.12, d * d);
    }
    out[at + l.group] += (l.power * 6 * sum) / samples;
  }
}

// Light leaving whatever a ray hits, read from the previous pass.
function bounced(from, hit, prev, out) {
  let c = null;
  let u = 0;
  let v = 0;
  let k = 1;
  const x = hit.x + hit.nx * 0.02;
  const z = hit.z + hit.nz * 0.02;
  if (!inGrid(x, z)) return;
  const i = cellAt(x, z);
  if (LEVEL.solid[i]) return;
  if (hit.kind === 'wall') {
    const side = SIDES.findIndex((s) => s.nx === hit.nx && s.nz === hit.nz);
    c = (atlas.walls.get(i * 4 + side) || []).find((q) => hit.y >= q.y0 - 0.01 && hit.y <= q.y1 + 0.01);
    if (!c) return;
    u = SIDES[side].dr ? x - OX - c.from : -z - ON - c.from;
    v = hit.y - c.y0;
  } else {
    c = atlas.flat[hit.kind === 'ceil' ? 'ceil' : 'floor'][LEVEL.room[i]];
    u = x - c.x0;
    v = -z - c.n0;
    if (hit.kind === 'ob') k = 0.55;
  }
  const px = c.px + Math.min(c.w - 1, Math.max(0, Math.round((u / c.uLen) * (c.w - 1))));
  const py = c.py + Math.min(c.h - 1, Math.max(0, Math.round((v / c.vLen) * (c.h - 1))));
  const j = (py * width + px) * GROUPS;
  for (let g = 0; g < GROUPS; g++) out[g] += prev[j + g] * k * ALBEDO;
}

function gather(p, flat, prev, out, at) {
  const sum = [0, 0, 0];
  const n = flat ? RAYS * 2 : RAYS;
  const root = Math.ceil(Math.sqrt(n));
  let count = 0;
  for (let a = 0; a < root; a++) {
    for (let b = 0; b < root; b++) {
      const r1 = (a + rnd()) / root;
      const r2 = (b + rnd()) / root;
      const phi = 2 * Math.PI * r2;
      let dx; let dy; let dz;
      if (flat) {
        dy = 1 - 2 * r1;
        const s = Math.sqrt(1 - dy * dy);
        dx = Math.cos(phi) * s; dz = Math.sin(phi) * s;
      } else {
        const s = Math.sqrt(r1);
        const lx = Math.cos(phi) * s;
        const ly = Math.sin(phi) * s;
        const lz = Math.sqrt(1 - r1);
        // Any frame around the normal will do.
        const t = Math.abs(p.ny) > 0.5 ? [1, 0, 0] : [0, 1, 0];
        const bx = p.ny * t[2] - p.nz * t[1];
        const by = p.nz * t[0] - p.nx * t[2];
        const bz = p.nx * t[1] - p.ny * t[0];
        const tx = by * p.nz - bz * p.ny;
        const ty = bz * p.nx - bx * p.nz;
        const tz = bx * p.ny - by * p.nx;
        dx = tx * lx + bx * ly + p.nx * lz;
        dy = ty * lx + by * ly + p.ny * lz;
        dz = tz * lx + bz * ly + p.nz * lz;
      }
      count++;
      const hit = raycast(world, p.x, p.y, p.z, dx, dy, dz, 60);
      if (hit.kind) bounced(p, hit, prev, sum);
    }
  }
  for (let g = 0; g < GROUPS; g++) out[at + g] += sum[g] / count;
}

function work({ share, prev, pass }) {
  state = (share[0] + 1) * 7919 + pass * 104729;
  const result = [];
  for (const index of share) {
    const c = charts[index];
    const out = new Float32Array(c.w * c.h * GROUPS);
    const bad = new Uint8Array(c.w * c.h);
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        const k = y * c.w + x;
        let p;
        if (c.kind === 'probe') {
          const i = y * W + x;
          if (LEVEL.solid[i]) { bad[k] = 1; continue; }
          p = { x: x + OX + 0.5, y: LEVEL.floor[i] + 1.15, z: -(y + ON + 0.5), nx: 0, ny: 0, nz: 0 };
        } else {
          p = surface(c, (x / (c.w - 1)) * c.uLen, (y / (c.h - 1)) * c.vLen);
          if (!p) { bad[k] = 1; continue; }
        }
        if (inside(p)) { bad[k] = 1; continue; }
        if (pass === 0) direct(p, c.kind === 'probe', out, k * GROUPS);
        else gather(p, c.kind === 'probe', prev, out, k * GROUPS);
      }
    }
    result.push({ index, out, bad });
  }
  return result;
}

if (!isMainThread) {
  parentPort.on('message', (m) => parentPort.postMessage(work({ ...m, prev: m.prev && new Float32Array(m.prev) })));
} else {
  void workerData;
  const threads = availableParallelism();
  const pool = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url)));
  // Deal charts out by size so every thread finishes at about the same time.
  const shares = pool.map(() => ({ area: 0, list: [] }));
  charts.map((c, i) => [c.w * c.h, i]).sort((p, q) => q[0] - p[0]).forEach(([area, i]) => {
    const s = shares.reduce((m, q) => (q.area < m.area ? q : m));
    s.area += area;
    s.list.push(i);
  });

  const invalid = new Uint8Array(width * height).fill(1);
  const runPass = async (pass, prev) => {
    const out = new Float32Array(width * height * GROUPS);
    const shared = prev && new SharedArrayBuffer(prev.byteLength);
    if (shared) new Float32Array(shared).set(prev);
    const results = await Promise.all(pool.map((w, t) => new Promise((ok, no) => {
      w.once('message', ok);
      w.once('error', no);
      w.postMessage({ share: shares[t].list, prev: shared, pass });
    })));
    for (const { index, out: part, bad } of results.flat()) {
      const c = charts[index];
      for (let y = 0; y < c.h; y++) {
        for (let x = 0; x < c.w; x++) {
          const k = y * c.w + x;
          const j = (c.py + y) * width + c.px + x;
          invalid[j] = bad[k];
          for (let g = 0; g < GROUPS; g++) out[j * GROUPS + g] = part[k * GROUPS + g];
        }
      }
    }
    return out;
  };

  // Smooths the noisy bounced light without crossing chart edges.
  const smooth = (src) => {
    const dst = src.slice();
    for (const c of charts) {
      if (c.kind === 'probe') continue;
      for (let y = 0; y < c.h; y++) {
        for (let x = 0; x < c.w; x++) {
          const j = (c.py + y) * width + c.px + x;
          if (invalid[j]) continue;
          const sum = [0, 0, 0];
          let n = 0;
          for (let v = Math.max(0, y - 2); v <= Math.min(c.h - 1, y + 2); v++) {
            for (let u = Math.max(0, x - 2); u <= Math.min(c.w - 1, x + 2); u++) {
              const q = (c.py + v) * width + c.px + u;
              if (invalid[q]) continue;
              n++;
              for (let g = 0; g < GROUPS; g++) sum[g] += src[q * GROUPS + g];
            }
          }
          for (let g = 0; g < GROUPS; g++) dst[j * GROUPS + g] = sum[g] / n;
        }
      }
    }
    return dst;
  };

  const t0 = Date.now();
  const total = await runPass(0, null);
  let last = total.slice();
  for (let b = 1; b <= BOUNCES; b++) {
    last = smooth(await runPass(b, last));
    for (let i = 0; i < total.length; i++) total[i] += last[i];
    console.log(`bounce ${b} done after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  for (const w of pool) w.terminate();

  // Grow valid light into covered and padding pixels so filtering never picks up black.
  for (let pass = 0; pass < 14; pass++) {
    const fill = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const j = y * width + x;
        if (!invalid[j]) continue;
        const sum = [0, 0, 0];
        let n = 0;
        for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q = (y + v) * width + x + u;
          if (x + u < 0 || x + u >= width || y + v < 0 || y + v >= height || invalid[q]) continue;
          n++;
          for (let g = 0; g < GROUPS; g++) sum[g] += total[q * GROUPS + g];
        }
        if (n) fill.push([j, sum.map((s) => s / n)]);
      }
    }
    for (const [j, v] of fill) { invalid[j] = 0; for (let g = 0; g < GROUPS; g++) total[j * GROUPS + g] = v[g]; }
  }

  // Square root spends the 8 bits where the eye notices them: in the dark.
  const scale = [];
  const grey = Buffer.alloc(width * height * GROUPS);
  for (let g = 0; g < GROUPS; g++) {
    const values = [];
    for (let j = 0; j < width * height; j++) if (total[j * GROUPS + g] > 0) values.push(total[j * GROUPS + g]);
    values.sort((p, q) => p - q);
    scale[g] = Number(values[Math.floor(values.length * 0.997)].toFixed(4));
    for (let j = 0; j < width * height; j++) grey[g * width * height + j] = Math.min(255, Math.round(255 * Math.sqrt(total[j * GROUPS + g] / scale[g])));
    console.log(`group ${g}: median ${values[values.length >> 1].toFixed(3)}, white at ${scale[g]}`);
  }
  mkdirSync(join(HERE, '../src/assets'), { recursive: true });
  const file = join(HERE, '../src/assets/lightmap.webp');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${width}x${height * GROUPS}`, '-i', '-', '-c:v', 'libwebp', '-quality', '88', '-compression_level', '6', file], { input: grey });
  const level = createHash('sha256').update(readFileSync(join(HERE, '../src/sim/level.js'), 'utf8').replaceAll('\r\n', '\n')).digest('hex').slice(0, 16);
  writeFileSync(join(HERE, '../src/lightmap.json'), JSON.stringify({ level, width, height, scale }) + '\n');
  console.log(`wrote ${file}: ${width}x${height}, ${(readFileSync(file).length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
