// Turns the level grid into one mesh per room, and works out which rooms can be
// seen through the open doorways.
import * as THREE from 'three';
import { LEVEL, ROOMS, W, H, OX, ON } from '../sim/level.js';
import { cellAt } from '../sim/world.js';
import { SIDES, buildCharts, chartUV } from '../charts.js';
import { TILE } from './surfaces.js';

export const atlas = buildCharts();

export function buildRooms(material) {
  const parts = ROOMS.map(() => ({ pos: [], nor: [], uv: [], light: [], mat: [], info: [], idx: [] }));

  const quad = (room, corners, normal, layer, info, uvs, lights) => {
    const p = parts[room];
    const k = p.pos.length / 3;
    corners.forEach((c, i) => {
      p.pos.push(...c);
      p.nor.push(...normal);
      p.uv.push(uvs[i][0] / TILE[layer], uvs[i][1] / TILE[layer]);
      p.light.push(...lights[i]);
      p.mat.push(layer, 1, layer === 1 || layer === 4 ? 0.55 : 0, 0);
      p.info.push(room, info[i], info[4]);
    });
    p.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };

  // Floors and ceilings: grow each rectangle while height, room and surface match.
  for (const kind of ['floor', 'ceil']) {
    const heights = LEVEL[kind];
    const tex = LEVEL[kind + 'Tex'];
    const done = new Uint8Array(W * H);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const i = r * W + c;
        if (LEVEL.solid[i] || done[i]) continue;
        const same = (j) => !LEVEL.solid[j] && !done[j] && heights[j] === heights[i] && tex[j] === tex[i] && LEVEL.room[j] === LEVEL.room[i];
        let w = 1;
        while (c + w < W && same(i + w)) w++;
        let h = 1;
        grow: while (r + h < H) {
          for (let k = 0; k < w; k++) if (!same(i + h * W + k)) break grow;
          h++;
        }
        for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[i + b * W + a] = 1;
        const x0 = c + OX;
        const n0 = r + ON;
        const y = heights[i];
        const chart = atlas.flat[kind][LEVEL.room[i]];
        const at = (x, n) => chartUV(atlas, chart, x - chart.x0, n - chart.n0);
        let pts = [[x0, n0], [x0 + w, n0], [x0 + w, n0 + h], [x0, n0 + h]];
        if (kind === 'ceil') pts = [pts[0], pts[3], pts[2], pts[1]];
        quad(LEVEL.room[i], pts.map(([x, n]) => [x, y, -n]), [0, kind === 'floor' ? 1 : -1, 0], tex[i], [0, 0, 0, 0, kind === 'floor' ? 1 : 2], pts, pts.map(([x, n]) => at(x, n)));
      }
    }
  }

  for (const c of atlas.charts) {
    if (c.kind !== 'wall') continue;
    const s = SIDES[c.side];
    // Walk the run and split it where the surface or the floor height changes.
    let start = 0;
    const cell = (k) => (s.dr ? c.line * W + c.from + k : (c.from + k) * W + c.line);
    const key = (k) => LEVEL.wallTex[cell(k)] * 1000 + LEVEL.floor[cell(k)];
    for (let k = 1; k <= c.uLen; k++) {
      if (k < c.uLen && key(k) === key(start)) continue;
      const i = cell(start);
      const base = LEVEL.floor[i];
      const point = s.dr
        ? (u) => [c.from + OX + u, -(c.line + ON + (s.dr > 0 ? 1 : 0))]
        : (u) => [c.line + OX + (s.dc > 0 ? 1 : 0), -(c.from + ON + u)];
      const flip = c.side === 0 || c.side === 3;
      const [u0, u1] = flip ? [k, start] : [start, k];
      const pts = [[u0, 0], [u1, 0], [u1, c.vLen], [u0, c.vLen]];
      quad(c.room, pts.map(([u, v]) => { const [x, z] = point(u); return [x, c.y0 + v, z]; }), [s.nx, 0, s.nz], LEVEL.wallTex[i],
        [...pts.map(([, v]) => c.y0 + v - base), 0],
        pts.map(([u, v]) => [c.from + u, c.y0 + v]), pts.map(([u, v]) => chartUV(atlas, c, u, v)));
      start = k;
    }
  }

  return parts.map((p, room) => {
    if (!room) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(p.uv, 2));
    g.setAttribute('aLight', new THREE.Float32BufferAttribute(p.light, 2));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(p.mat, 4));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(p.info, 3));
    g.setIndex(p.idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
}

export function roomMap() {
  const t = new THREE.DataTexture(new Uint8Array(LEVEL.room), W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// Which rooms each doorway joins.
const portals = LEVEL.doors.map((d) => {
  const alongN = d.x1 - d.x0 > d.z1 - d.z0;
  const cx = (d.x0 + d.x1) / 2;
  const cz = (d.z0 + d.z1) / 2;
  const a = alongN ? cellAt(cx, d.z1 + 0.5) : cellAt(d.x0 - 0.5, cz);
  const b = alongN ? cellAt(cx, d.z0 - 0.5) : cellAt(d.x1 + 0.5, cz);
  return { door: d, a: LEVEL.room[a], b: LEVEL.room[b], alongN };
});

const P = new THREE.Vector4();
const clip = new THREE.Matrix4();

// Follows open doorways outward from the camera, narrowing the view each time.
export function visibleRooms(room, doorOpen, camera, out) {
  out.fill(0);
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const visit = (r, x0, y0, x1, y1, depth, from) => {
    out[r] = 1;
    if (depth > 6) return;
    for (const p of portals) {
      if (p === from || (p.a !== r && p.b !== r)) continue;
      const other = p.a === r ? p.b : p.a;
      const d = p.door;
      const lift = doorOpen(d.id);
      if (lift <= 0.001) continue;
      const near = camera.position.x > d.x0 - 0.8 && camera.position.x < d.x1 + 0.8 && camera.position.z > d.z0 - 0.8 && camera.position.z < d.z1 + 0.8;
      let a0 = x0; let b0 = y0; let a1 = x1; let b1 = y1;
      if (!near) {
        let l = Infinity; let t = -Infinity; let rr = -Infinity; let b = Infinity; let behind = 0;
        for (let k = 0; k < 8; k++) {
          P.set(k & 1 ? d.x1 : d.x0, k & 2 ? d.y1 : d.y0, k & 4 ? d.z1 : d.z0, 1).applyMatrix4(clip);
          if (P.w < 0.05) { behind++; continue; }
          l = Math.min(l, P.x / P.w); rr = Math.max(rr, P.x / P.w);
          b = Math.min(b, P.y / P.w); t = Math.max(t, P.y / P.w);
        }
        if (behind === 8) continue;
        if (!behind) { a0 = Math.max(x0, l); a1 = Math.min(x1, rr); b0 = Math.max(y0, b); b1 = Math.min(y1, t); }
        if (a0 >= a1 || b0 >= b1) continue;
      }
      visit(other, a0, b0, a1, b1, depth + 1, p);
    }
  };
  visit(room, -1, -1, 1, 1, 0, null);
  return out;
}
