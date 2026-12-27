// Collects simple shapes into one geometry in the format the materials expect:
// colour, surface layer, roughness, metalness and glow per vertex, plus an
// optional bone for machines whose parts move.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAINT, TILE } from './surfaces.js';

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const N = new THREE.Vector3();
const C = new THREE.Color();
const ONE = new THREE.Vector3(1, 1, 1);

// How finely curves are divided. Set once at start, before any model is built.
let fine = false;
export const setDetail = (on) => { fine = on; };
const round = (n) => (fine ? Math.min(64, Math.round(n * 2)) : n);

// Painted steel and varnished wood carry a clear coat unless a model says otherwise.
function coatOf(layer, metal, o) {
  if (o.coat !== undefined) return o.coat;
  if (o.glow || o.rough !== undefined) return 0;
  return layer === PAINT && metal >= 0.25 && metal <= 0.55 ? 0.75 : 0;
}

// Glow values: 0 none, up to 1 always lit. 2, 3 and 4 follow the room's mains,
// emergency and alarm lights.
export class Builder {
  constructor(bones = false) {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.idx = []; this.bone = bones ? [] : null;
    this.base = new THREE.Matrix4();
  }

  // Moves everything added until the next call.
  at(x = 0, y = 0, z = 0, ry = 0) {
    this.base.makeRotationY(ry).setPosition(x, y, z);
    return this;
  }

  geo(g, o = {}) {
    const [x = 0, y = 0, z = 0] = o.at || [];
    const [rx = 0, ry = 0, rz = 0] = o.rot || [];
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE).premultiply(this.base);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const layer = o.layer ?? PAINT;
    const tile = TILE[layer] * (o.scale || 1);
    const start = this.pos.length / 3;
    C.set(o.color ?? 0xffffff);
    const shift = o.shift || 0;
    const metal = (o.metal ?? 0) + 2 * Math.round(coatOf(layer, o.metal ?? 0, o) * 8);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i);
      N.fromBufferAttribute(n, i);
      const ax = Math.abs(N.x); const ay = Math.abs(N.y); const az = Math.abs(N.z);
      const u = ax > ay && ax > az ? V.z : V.x;
      const v = ay >= ax && ay >= az ? V.z : V.y;
      this.uv.push(u / tile + shift + 0.5, v / tile + shift * 0.7 + 0.5);
      // A little baked darkness toward the bottom of each part grounds it.
      const dark = o.shade ? 1 - o.shade * (0.5 - V.y / (o.high || 1)) : 1;
      this.col.push(C.r * dark, C.g * dark, C.b * dark);
      V.applyMatrix4(M);
      N.transformDirection(M);
      this.pos.push(V.x, V.y, V.z);
      this.nor.push(N.x, N.y, N.z);
      this.mat.push(layer, o.rough ?? 1, metal, o.glow ?? 0);
      if (this.bone) this.bone.push(o.bone || 0);
    }
    if (g.index) for (const i of g.index.array) this.idx.push(start + i);
    else for (let i = 0; i < p.count; i++) this.idx.push(start + i);
    g.dispose();
    return this;
  }

  box(w, h, d, o = {}) {
    // No real edge is perfectly sharp: a narrow chamfer catches the light.
    const thin = Math.min(w, h, d);
    const bevel = o.bevel || (fine && thin > 0.018 ? Math.min(0.014, thin * 0.16) : 0);
    const g = bevel ? new RoundedBoxGeometry(w, h, d, fine && o.bevel ? 3 : 1, Math.min(bevel, thin / 2.01)) : new THREE.BoxGeometry(w, h, d);
    if (o.taper) {
      // Scales the top face, for coats, plinths and helmets.
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + (o.taper - 1) * (p.getY(i) / h + 0.5);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    return this.geo(g, { high: h, ...o });
  }

  cyl(r0, r1, h, seg = 12, o = {}) { return this.geo(new THREE.CylinderGeometry(r1, r0, h, round(seg), 1, !!o.open), { high: h, ...o }); }

  ball(r, o = {}) {
    const g = new THREE.SphereGeometry(r, round(o.seg || 12), round(o.rings || 8), 0, Math.PI * 2, o.from || 0, o.to || Math.PI);
    if (o.stretch) g.scale(...o.stretch);
    return this.geo(g, { high: r * 2, ...o });
  }

  ring(r, tube, o = {}) { return this.geo(new THREE.TorusGeometry(r, tube, round(o.tubeSeg || 6), round(o.seg || 16), o.arc || Math.PI * 2), o); }

  // A pipe along straight pieces between points, with a joint at each bend.
  pipe(points, r, o = {}) {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i + 1 < points.length; i++) {
      a.fromArray(points[i]);
      b.fromArray(points[i + 1]);
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r, r, len, round(o.seg || 8), 1, true);
      const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
      g.applyQuaternion(q);
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      this.geo(g, o);
      if (i > 0) this.ball(r * 1.25, { ...o, at: points[i], seg: 8, rings: 6 });
    }
    return this;
  }

  get empty() { return this.pos.length === 0; }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    if (this.bone) {
      const ids = new Uint16Array(this.bone.length * 4);
      const w = new Float32Array(this.bone.length * 4);
      this.bone.forEach((b, i) => { ids[i * 4] = b; w[i * 4] = 1; });
      g.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
