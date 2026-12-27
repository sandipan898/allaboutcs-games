// Splits the bunker's walls, floors and ceilings into flat rectangles and packs
// them into the lightmap. The baker fills these rectangles with light and the
// renderer hangs the visible geometry on the same ones, so both must agree.
import { LEVEL, W, H, OX, ON, ROOMS } from './sim/level.js';

export const DENSITY = 6; // lightmap pixels per metre
const PAD = 1;

// Sides of a cell: the wall seen when looking east, west, north and south.
export const SIDES = [
  { dc: 1, dr: 0, nx: -1, nz: 0 },
  { dc: -1, dr: 0, nx: 1, nz: 0 },
  { dc: 0, dr: 1, nx: 0, nz: 1 },
  { dc: 0, dr: -1, nx: 0, nz: -1 },
];

export function wallSpans(i, side) {
  const c = i % W;
  const r = Math.floor(i / W);
  const { dc, dr } = SIDES[side];
  const f = LEVEL.floor[i];
  const t = LEVEL.ceil[i];
  const cc = c + dc;
  const rr = r + dr;
  const j = rr * W + cc;
  if (cc < 0 || cc >= W || rr < 0 || rr >= H || LEVEL.solid[j]) return [[f, t]];
  const spans = [];
  if (LEVEL.floor[j] > f + 1e-3) spans.push([f, LEVEL.floor[j]]);
  if (LEVEL.ceil[j] < t - 1e-3) spans.push([LEVEL.ceil[j], t]);
  return spans;
}

export function buildCharts() {
  const charts = [];
  const flat = { floor: [], ceil: [] };
  ROOMS.forEach((name, room) => {
    if (!room) return;
    let x0 = Infinity; let x1 = -Infinity; let n0 = Infinity; let n1 = -Infinity;
    for (let i = 0; i < W * H; i++) {
      if (LEVEL.solid[i] || LEVEL.room[i] !== room) continue;
      const x = (i % W) + OX;
      const n = Math.floor(i / W) + ON;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); n0 = Math.min(n0, n); n1 = Math.max(n1, n + 1);
    }
    for (const kind of ['floor', 'ceil']) {
      const chart = { kind, room, x0, n0, uLen: x1 - x0, vLen: n1 - n0 };
      flat[kind][room] = chart;
      charts.push(chart);
    }
  });

  // Walls: join neighbouring cells that share a facing, a height and a room.
  const walls = new Map(); // cell * 4 + side -> charts, bottom first
  for (let side = 0; side < 4; side++) {
    const alongX = SIDES[side].dr !== 0;
    const outer = alongX ? H : W;
    const inner = alongX ? W : H;
    for (let a = 0; a < outer; a++) {
      let open = [];
      for (let b = 0; b < inner; b++) {
        const i = alongX ? a * W + b : b * W + a;
        const next = [];
        if (!LEVEL.solid[i]) {
          for (const [y0, y1] of wallSpans(i, side)) {
            let chart = open.find((q) => q.y0 === y0 && q.y1 === y1 && q.room === LEVEL.room[i]);
            if (!chart) {
              chart = { kind: 'wall', side, room: LEVEL.room[i], line: a, from: b, y0, y1, uLen: 0, vLen: y1 - y0 };
              charts.push(chart);
            }
            chart.uLen++;
            next.push(chart);
            const key = i * 4 + side;
            if (!walls.has(key)) walls.set(key, []);
            walls.get(key).push(chart);
          }
        }
        open = next;
      }
    }
  }

  const probes = { kind: 'probe', w: W, h: H };
  charts.push(probes);
  for (const c of charts) {
    c.w ??= Math.max(2, Math.ceil(c.uLen * DENSITY) + 1);
    c.h ??= Math.max(2, Math.ceil(c.vLen * DENSITY) + 1);
  }

  // Shelf packing, tallest first.
  const width = 1024;
  let x = 0; let y = 0; let shelf = 0;
  for (const c of [...charts].sort((p, q) => q.h - p.h || q.w - p.w)) {
    if (x + c.w + PAD * 2 > width) { x = 0; y += shelf; shelf = 0; }
    c.px = x + PAD;
    c.py = y + PAD;
    x += c.w + PAD * 2;
    shelf = Math.max(shelf, c.h + PAD * 2);
  }
  const height = Math.ceil((y + shelf) / 4) * 4;
  return { charts, flat, walls, probes, width, height };
}

// Lightmap coordinates for a point on a chart, u and v in metres from its corner.
export function chartUV(atlas, c, u, v) {
  return [
    (c.px + 0.5 + (u / c.uLen) * (c.w - 1)) / atlas.width,
    (c.py + 0.5 + (v / c.vLen) * (c.h - 1)) / atlas.height,
  ];
}
