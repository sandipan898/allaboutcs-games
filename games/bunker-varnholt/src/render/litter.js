// Small stones, broken tiles and lost bolts along the foot of the walls. Thousands
// of pieces, but only three draw calls in each room that is in view.
import * as THREE from 'three';
import { LEVEL, ROOMS, W, H, OX, ON, S } from '../sim/level.js';
import { Builder } from './builder.js';

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const K = new THREE.Vector3();

export function createLitter(material) {
  // The same mess every time the game is opened.
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const stone = new THREE.IcosahedronGeometry(0.5, 1);
  const p = stone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i);
    const k = 0.82 + 0.3 * Math.sin(P.x * 7 + 1) * Math.sin(P.y * 6 + 2) + 0.16 * Math.sin(P.z * 11);
    p.setXYZ(i, P.x * k, P.y * k * 0.62, P.z * k);
  }
  stone.computeVertexNormals();
  const shapes = [
    new Builder().geo(stone, { layer: S.rock, scale: 0.25, color: 0xd8d4cc }).build(),
    new Builder().box(1, 0.12, 0.7, { layer: S.tile, scale: 0.5, color: 0xc8ccc4, bevel: 0.03 }).build(),
    new Builder().cyl(0.16, 0.16, 1, 7, { color: 0xb08a4c, metal: 0.9, rot: [0, 0, Math.PI / 2] }).cyl(0.3, 0.3, 0.24, 6, { color: 0x8b8f90, metal: 0.8, rot: [0, 0, Math.PI / 2], at: [0.5, 0.02, 0] }).build(),
  ];

  const places = ROOMS.map(() => shapes.map(() => []));
  const open = (r, c) => r >= 0 && c >= 0 && r < H && c < W && !LEVEL.solid[r * W + c];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (!open(r, c)) continue;
    const i = r * W + c;
    const y = LEVEL.floor[i];
    const walls = [];
    let level = true;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!open(r + dr, c + dc)) walls.push([dr, dc]);
      else if (LEVEL.floor[i + dr * W + dc] !== y) level = false;
    }
    if (!level) continue;
    const n = walls.length ? 2 + Math.floor(rnd() * 7) : rnd() < 0.3 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      let u = rnd();
      let v = rnd();
      if (walls.length) {
        // Swept against the wall over the years.
        const [dr, dc] = walls[Math.floor(rnd() * walls.length)];
        const near = 0.04 + 0.5 * rnd() ** 2.2;
        if (dr) v = dr > 0 ? 1 - near : near; else u = dc > 0 ? 1 - near : near;
      }
      const kind = rnd() < 0.66 ? 0 : rnd() < 0.62 ? 1 : 2;
      const size = kind === 0 ? 0.018 + 0.075 * rnd() ** 3 : kind === 1 ? 0.03 + 0.05 * rnd() : 0.025 + 0.02 * rnd();
      const lie = kind === 0 ? size * 0.22 : kind === 1 ? size * 0.06 : size * 0.16;
      places[LEVEL.room[i]][kind].push([c + OX + u, y + lie, -(r + ON + v), rnd() * 6.28, kind === 0 ? rnd() * 0.6 : 0, size]);
    }
  }

  const group = new THREE.Group();
  const rooms = places.map((kinds) => kinds.map((list, k) => {
    if (!list.length) return null;
    // Shuffled, so that drawing only a part of the list thins it out evenly.
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const mesh = new THREE.InstancedMesh(shapes[k], material, list.length);
    list.forEach(([x, y, z, turn, tip, size], i) => mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(tip, turn, 0, 'YXZ')), K.setScalar(size))));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.all = list.length;
    group.add(mesh);
    return mesh;
  }).filter(Boolean));

  return {
    group,
    setTier(t) { for (const m of group.children) m.count = Math.round(m.userData.all * t.litter); },
    show(vis) { rooms.forEach((list, r) => { for (const m of list) m.visible = vis[r] === 1 && m.count > 0; }); },
  };
}
