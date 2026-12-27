// Scenery with no effect on the rules: what people left behind, posters, and the
// parts of the bunker that move by themselves.
import * as THREE from 'three';
import { LEVEL, R, S, cellIndex } from '../sim/level.js';
import { Builder } from './builder.js';

const C = { steel: 0x5d6468, dark: 0x2b2f33, olive: 0x5f6a45, rust: 0x7d4526, brass: 0xb58d45, cream: 0xcfc6a4, red: 0xa8301f, wood: 0xc9a878, black: 0x15171a, copper: 0xa5613a };
const floorAt = (x, n) => LEVEL.floor[cellIndex(x, n)];

// art, x, y, n, facing (0 south, 1 west, 2 north, 3 east), height, room
const POSTERS = [
  [0, 0, 1.62, 11.5, 3, 1.0, 'tunnel'], [3, 5, 1.62, 5.6, 1, 0.95, 'tunnel'],
  [1, -5, 1.75, 21.4, 3, 1.05, 'guard'], [4, -5, 1.75, 27.6, 3, 1.0, 'guard'], [2, -2.6, 1.75, 17, 2, 1.0, 'guard'],
  [5, 0, 1.6, 35, 3, 0.95, 'landing'],
  [3, -10, 1.75, 39.4, 3, 1.05, 'generator'], [1, 15, 1.75, 40.4, 1, 1.05, 'generator'],
  [0, -12, -1.35, 70.5, 3, 1.1, 'stores'], [5, 17, -1.35, 66, 1, 1.05, 'stores'], [2, 9.5, -1.3, 87, 0, 1.05, 'stores'],
  [4, 0, -1.4, 90.5, 3, 0.95, 'quiet'],
  [2, -8, -1.3, 110.5, 3, 1.05, 'lab'], [0, 13, -1.3, 113.5, 1, 1.05, 'lab'], [1, -4.6, -1.3, 120, 0, 1.05, 'lab'],
];
const FACE = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // which way the wall looks, in x and z
const TURN = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

function posterArt() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1024;
  const g = c.getContext('2d');
  const big = (t, x, y, size, color) => { g.fillStyle = color; g.font = `900 ${size}px Impact, "Arial Narrow", "Roboto Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, 236); };
  const disc = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const line = (w, color, ...p) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const ink = '#22282a';
  const sheets = [
    // A finger on the lips.
    () => { disc(128, 210, 92, '#c8563c'); disc(128, 200, 62, '#e8d6b4'); disc(106, 190, 8, ink); disc(150, 190, 8, ink); line(14, ink, [128, 190], [128, 292]); big('QUIET', 128, 372, 76, ink); big('THE WALLS TAKE NOTES', 128, 440, 27, ink); },
    // A winding key.
    () => { line(20, '#b98a34', [128, 190], [128, 300]); g.strokeStyle = '#b98a34'; g.lineWidth = 20; for (const x of [88, 168]) { g.beginPath(); g.arc(x, 160, 36, 0, 7); g.stroke(); } big('WIND THEM', 128, 360, 54, ink); big('EVERY MORNING', 128, 416, 34, ink); big('30 TURNS. NO MORE.', 128, 462, 24, '#8a3020'); },
    // Radio waves from a mast.
    () => { g.fillStyle = '#35566a'; g.fillRect(16, 60, 224, 260); line(8, '#e8d6b4', [128, 120], [92, 306], [164, 306], [128, 120]); for (const r of [34, 62, 90]) { g.strokeStyle = '#e8d6b4'; g.lineWidth = 7; g.beginPath(); g.arc(128, 120, r, -0.6, 0.6); g.stroke(); g.beginPath(); g.arc(128, 120, r, 2.54, 3.74); g.stroke(); } big('IT COUNTS', 128, 372, 56, ink); big('SO WE DO NOT HAVE TO', 128, 432, 26, ink); },
    // Shut the door.
    () => { g.fillStyle = '#4c5a46'; g.fillRect(62, 74, 132, 230); g.fillStyle = '#d9a92e'; g.fillRect(62, 252, 132, 24); g.strokeStyle = '#e8d6b4'; g.lineWidth = 9; g.beginPath(); g.arc(128, 164, 30, 0, 7); g.stroke(); big('SHUT IT', 128, 362, 68, '#8a3020'); big('BEHIND YOU', 128, 424, 44, ink); },
    // A shift plan, with the last week crossed out by hand.
    () => { big('SHIFT PLAN', 128, 92, 44, ink); for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) { g.strokeStyle = '#7a7664'; g.lineWidth = 2; g.strokeRect(20 + k * 43, 132 + r * 42, 43, 42); if (r > 3) line(3, '#a02a1c', [26 + k * 43, 138 + r * 42], [57 + k * 43, 168 + r * 42]); else if ((r * 3 + k) % 4) { g.fillStyle = '#5a6a72'; g.fillRect(28 + k * 43, 148 + r * 42, 26, 8); } } big('nobody came back', 128, 456, 24, '#a02a1c'); },
    // An ear.
    () => { g.strokeStyle = '#c8563c'; g.lineWidth = 22; g.beginPath(); g.arc(128, 170, 66, 2.6, 7.2); g.stroke(); g.lineWidth = 14; g.beginPath(); g.arc(132, 180, 30, 2.8, 7); g.stroke(); line(20, '#c8563c', [168, 222], [130, 290]); big('IF IT SAYS', 128, 362, 42, ink); big('YOUR NAME', 128, 408, 42, ink); big('DO NOT ANSWER', 128, 454, 28, '#8a3020'); },
  ];
  sheets.forEach((draw, i) => {
    g.save();
    g.translate((i % 3) * 256, Math.floor(i / 3) * 512);
    g.fillStyle = '#e6ddc2';
    g.fillRect(0, 0, 256, 512);
    g.strokeStyle = '#8a836c';
    g.lineWidth = 5;
    g.strokeRect(10, 40, 236, 440);
    draw();
    // Damp, folds and flaking.
    for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${k % 3 ? '96,84,58' : '236,228,204'},${Math.random() * 0.22})`; const s = Math.random() * 9; g.fillRect(Math.random() * 256, Math.random() * 512, s, s); }
    g.fillStyle = 'rgba(70,60,40,.16)';
    g.fillRect(0, 254, 256, 3);
    g.fillRect(127, 0, 2, 512);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The print multiplies with a sheet of lit paper behind it, so posters go dark with the room.
export function posters(signs) {
  const mat = new THREE.MeshBasicMaterial({ map: posterArt(), blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: false });
  for (const [art, x, y, n, face, h, room] of POSTERS) {
    const g = new THREE.PlaneGeometry(h / 2 * 1.36, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, ((art % 3) + uv.getX(i)) / 3, 1 - (Math.floor(art / 3) + 1 - uv.getY(i)) / 2);
    const m = new THREE.Mesh(g, mat);
    m.rotation.y = TURN[face];
    m.position.set(x + FACE[face][0] * 0.032, y, -n + FACE[face][1] * 0.032);
    signs[R[room]].push(m);
  }
}

function helmet(b, x, y, z, color = 0x4d553f) {
  b.ball(0.15, { at: [x, y, z], color, metal: 0.4, to: Math.PI * 0.5, stretch: [1, 0.9, 1.15], seg: 14 });
  b.cyl(0.2, 0.155, 0.045, 14, { at: [x, y, z], color, metal: 0.4, open: true });
}
// Things that hang on a wall. `face` as for posters.
const onWall = (b, x, y, n, face, f) => { b.at(x + FACE[face][0] * 0.02, y, -n + FACE[face][1] * 0.02, TURN[face]); f(b); b.at(); };
const extinguisher = (b) => {
  b.box(0.3, 0.72, 0.03, { at: [0, 0, 0.015], color: 0xd8d2bc });
  b.cyl(0.075, 0.075, 0.42, 14, { at: [0, -0.06, 0.11], color: C.red, metal: 0.3 });
  b.ball(0.075, { at: [0, 0.15, 0.11], color: C.red, metal: 0.3, seg: 14, to: Math.PI / 2 });
  b.cyl(0.02, 0.02, 0.08, 8, { at: [0, 0.25, 0.11], color: C.dark, metal: 0.7 });
  b.pipe([[0.02, 0.27, 0.12], [0.11, 0.22, 0.13], [0.11, -0.12, 0.13]], 0.013, { color: C.black, seg: 6 });
};
const gauges = (k) => (b) => {
  b.box(0.3 * k + 0.12, 0.42, 0.05, { at: [0, 0, 0.025], color: 0x46504c, metal: 0.5, bevel: 0.015 });
  for (let i = 0; i < k; i++) {
    const x = (i - (k - 1) / 2) * 0.3;
    b.cyl(0.115, 0.115, 0.05, 20, { at: [x, 0.03, 0.06], rot: [Math.PI / 2, 0, 0], color: C.brass, metal: 0.9 });
    b.cyl(0.098, 0.098, 0.056, 20, { at: [x, 0.03, 0.06], rot: [Math.PI / 2, 0, 0], color: 0xe5dcc0, glow: 0.07 });
    b.box(0.008, 0.085, 0.008, { at: [x + 0.02, 0.05, 0.09], rot: [0, 0, 0.9 - i * 1.1], color: C.red });
    b.cyl(0.018, 0.018, 0.2, 8, { at: [x, -0.2, 0.03], color: C.copper, metal: 0.9 });
  }
};
const breaker = (b) => {
  b.box(0.62, 0.86, 0.16, { at: [0, 0, 0.08], color: 0x59625f, metal: 0.5, bevel: 0.02 });
  for (let i = 0; i < 6; i++) { const up = i !== 4; b.box(0.09, 0.2, 0.03, { at: [-0.18 + (i % 3) * 0.18, 0.16 - Math.floor(i / 3) * 0.3, 0.17], color: C.dark }); b.box(0.035, 0.1, 0.05, { at: [-0.18 + (i % 3) * 0.18, 0.16 - Math.floor(i / 3) * 0.3 + (up ? 0.03 : -0.03), 0.19], rot: [up ? -0.4 : 0.4, 0, 0], color: up ? C.cream : C.red }); }
  b.box(0.05, 0.05, 0.03, { at: [0, 0.36, 0.17], color: 0xffb347, glow: 0.8 });
  for (const x of [-0.18, 0, 0.18]) b.cyl(0.025, 0.025, 1.2, 8, { at: [x, 1.02, 0.06], color: C.steel, metal: 0.6 });
};
const coats = (b) => {
  b.box(1.3, 0.1, 0.03, { at: [0, 0.6, 0.015], layer: S.plank, color: 0x9a815c });
  [[-0.45, 0x4c533d], [0, 0x5a4a34], [0.45, 0x3a4450]].forEach(([x, color], i) => {
    b.cyl(0.01, 0.01, 0.08, 6, { at: [x, 0.6, 0.06], rot: [Math.PI / 2, 0, 0], color: C.brass, metal: 0.8 });
    if (i === 1) { helmet(b, x, 0.56, 0.17); return; }
    b.box(0.34, 0.95, 0.12, { at: [x, 0.08, 0.09], color, layer: S.rock, scale: 0.18, bevel: 0.05, taper: 0.62 });
    for (const s of [-1, 1]) b.cyl(0.04, 0.055, 0.6, 8, { at: [x + s * 0.17, 0.2, 0.09], rot: [0, 0, s * 0.1], color, layer: S.rock, scale: 0.18 });
  });
};
const vent = (b) => { b.box(0.9, 0.5, 0.05, { at: [0, 0, 0.025], color: C.steel, metal: 0.6 }); for (let i = 0; i < 6; i++) b.box(0.8, 0.02, 0.06, { at: [0, -0.19 + i * 0.076, 0.05], rot: [0.6, 0, 0], color: C.dark, metal: 0.6 }); };
const radiator = (b) => { for (let i = 0; i < 9; i++) b.box(0.075, 0.62, 0.1, { at: [-0.4 + i * 0.1, 0, 0.1], color: 0xb9b39c, metal: 0.2, bevel: 0.025 }); b.pipe([[-0.5, -0.24, 0.1], [0.55, -0.24, 0.1], [0.55, -0.4, 0.1]], 0.025, { color: C.copper, metal: 0.8 }); };
const tally = (b) => { for (let k = 0; k < 23; k++) { const cross = k % 5 === 4; b.box(0.012, cross ? 0.2 : 0.14, 0.004, { at: [-0.5 + Math.floor(k / 5) * 0.2 + (cross ? 0.055 : (k % 5) * 0.036), (k % 2) * 0.01, 0.004], rot: [0, 0, cross ? 1.05 : (k % 3) * 0.05], color: 0xd8d4c6 }); } };
const pipesUp = (h) => (b) => { for (const [x, r, c] of [[-0.16, 0.07, C.rust], [0.02, 0.045, C.copper], [0.16, 0.055, C.steel]]) { b.cyl(r, r, h, 10, { at: [x, 0, 0.1], color: c, metal: 0.5 }); for (const y of [-h * 0.3, h * 0.25]) b.cyl(r * 1.35, r * 1.35, 0.05, 10, { at: [x, y, 0.1], color: C.dark, metal: 0.6 }); } b.ring(0.11, 0.018, { at: [-0.16, 0.05, 0.2], color: C.red, metal: 0.4, seg: 16 }); };

function papers(b, x, n, count, spread, seed) {
  const y = floorAt(x, n);
  for (let k = 0; k < count; k++) {
    const a = Math.sin(seed + k * 12.98) * 43758.5; const u = a - Math.floor(a);
    const c = Math.sin(seed + k * 78.23) * 12543.1; const v = c - Math.floor(c);
    b.box(0.2, 0.003, 0.28, { at: [x + (u - 0.5) * spread, y + 0.006 + k * 0.0012, -n + (v - 0.5) * spread], rot: [0, u * 6, 0], color: k % 4 ? 0xcfc6a4 : 0xb9ad8a });
  }
}
function bucket(b, x, n) { const y = floorAt(x, n); b.cyl(0.13, 0.17, 0.3, 14, { at: [x, y + 0.15, -n], color: C.steel, metal: 0.7, open: true }); b.cyl(0.15, 0.15, 0.02, 14, { at: [x, y + 0.2, -n], color: 0x1c2a30, rough: 0.05 }); b.ring(0.16, 0.008, { at: [x, y + 0.3, -n], color: C.dark, metal: 0.7, arc: Math.PI, seg: 14 }); }

// Adds everything that stands still to the room it belongs to.
export function dress(add) {
  for (const [, x, y, n, face, h, room] of POSTERS) onWall(add[R[room]], x, y, n, face, (b) => b.box((h / 2) * 1.36 + 0.04, h + 0.03, 0.006, { at: [0, 0, 0.004], color: 0xffffff }));

  let b = add[R.tunnel];
  onWall(b, 0, 1.3, 3, 3, extinguisher);
  onWall(b, 5, 1.55, 14.8, 1, gauges(2));
  papers(b, 1.0, 6.5, 6, 1.6, 3);
  bucket(b, 0.6, 14.2);

  b = add[R.guard];
  onWall(b, -5, 1.3, 18.4, 3, coats);
  onWall(b, 10, 1.4, 19.4, 1, breaker);
  onWall(b, 6.6, 1.3, 17, 2, extinguisher);
  onWall(b, -3.2, 0.5, 30, 0, radiator);
  onWall(b, -4.95, 1.0, 24.5, 3, tally);
  papers(b, 7.5, 22.5, 9, 2.4, 5);
  helmet(b, 6.0, 0.78, -17.95);

  b = add[R.landing];
  onWall(b, 5, 1.6, 31.9, 1, gauges(1));
  papers(b, 3.6, 34.6, 4, 1.1, 8);

  b = add[R.generator];
  onWall(b, 15, 1.4, 38.9, 1, breaker);
  onWall(b, -10, 1.35, 41.4, 3, extinguisher);
  onWall(b, 9.6, -1.35, 63, 0, gauges(3));
  onWall(b, -4.6, -1.3, 63, 0, pipesUp(3.2));
  papers(b, 9, 46.8, 6, 2, 11);
  bucket(b, -8.8, 53.4);
  bucket(b, 13.8, 61.6);

  b = add[R.stores];
  onWall(b, -12, -1.45, 74.8, 3, vent);
  onWall(b, 17, -1.4, 85, 1, gauges(2));
  onWall(b, -6, -1.7, 64, 2, extinguisher);
  onWall(b, -12, -1.5, 83.6, 3, pipesUp(3.6));
  papers(b, 6, 74.5, 10, 3, 13);
  papers(b, -9.4, 80, 7, 2, 17);
  bucket(b, 16.4, 78.6);

  b = add[R.quiet];
  onWall(b, 5, -2.55, 97.6, 1, radiator);
  onWall(b, 0, -1.5, 94.6, 3, gauges(1));
  papers(b, 2.4, 91, 8, 1.8, 19);

  b = add[R.lab];
  onWall(b, -8, -1.4, 114.6, 3, vent);
  onWall(b, 13, -1.45, 102.8, 1, extinguisher);
  onWall(b, 13, -1.35, 118, 1, gauges(3));
  onWall(b, 9.6, -1.35, 120, 0, breaker);
  papers(b, 6.4, 106.8, 10, 2.6, 23);
  papers(b, -4.8, 104, 5, 1.4, 27);
  bucket(b, 12.3, 116);
  // Notes in chalk on the board, rubbed out in a hurry.
  for (let k = 0; k < 7; k++) b.box(0.006, 0.02, 0.3 + (k % 3) * 0.3, { at: [-2.02, -0.92 - k * 0.1, -104.2 - (k % 2) * 0.35], color: 0xd8d4c6 });

  b = add[R.core];
  onWall(b, -14, -4.4, 145, 3, breaker);
  onWall(b, 19, -4.4, 145.4, 1, gauges(3));
  onWall(b, -14, -4.2, 153, 3, pipesUp(3.6));
  onWall(b, 19, -4.4, 154, 1, vent);
  papers(b, 6, 136, 9, 3, 31);

  // Old light fittings with no bulbs, and a wheelbarrow nobody took along.
  b = add[R.service];
  for (const n of [103, 113, 123]) { const y = floorAt(34, n) + 3.1; b.pipe([[34.5, y + 0.5, -n], [34.5, y, -n]], 0.01, { color: C.black, seg: 5 }); b.cyl(0.16, 0.03, 0.12, 14, { at: [34.5, y, -n], color: 0x46504c, metal: 0.5, open: true }); }
  const y = floorAt(33, 108.5);
  b.at(33.1, y, -108.5, 0.4);
  b.box(0.55, 0.28, 0.7, { at: [0, 0.42, 0], color: C.rust, metal: 0.4, bevel: 0.04, taper: 1.25 });
  b.cyl(0.17, 0.17, 0.07, 16, { at: [0, 0.17, -0.5], rot: [0, 0, Math.PI / 2], color: C.black });
  for (const s of [-1, 1]) b.pipe([[s * 0.06, 0.2, -0.5], [s * 0.26, 0.34, 0.2], [s * 0.3, 0.5, 0.95]], 0.02, { layer: S.plank, color: 0x9a815c, seg: 6 });
  b.ball(0.24, { at: [0, 0.56, 0], layer: S.rock, scale: 0.4, stretch: [1, 0.5, 1.2] });
  b.at();
}

// Fans, reels, the flywheel, chains, a clock and the only living things that stayed.
export function createMoving(scene, materials) {
  const list = [];
  const add = (room, x, y, z, ry, build, move) => {
    const b = new Builder();
    build(b);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const m = new THREE.Mesh(b.build(), materials.things);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    scene.add(g);
    list.push({ g, m, room: R[room], move, a: Math.random() * 6, v: 0 });
  };

  // Fans in the six round openings of the generator hall. They run down when the current is off.
  const blades = (b) => { for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(0.16, 0.5, 0.02, { at: [-Math.sin(a) * 0.34, Math.cos(a) * 0.34, 0], rot: [0, 0.5, a, 'ZYX'], color: 0x8b949a, metal: 0.7 }); } b.cyl(0.1, 0.1, 0.12, 14, { rot: [Math.PI / 2, 0, 0], color: C.brass, metal: 0.9 }); };
  const spin = (speed) => (q, dt, s) => { q.v += ((s.power ? speed : 0.25) - q.v) * Math.min(1, dt * 0.7); q.m.rotation.z += q.v * dt; };
  for (const x of [-10.82, 15.82]) for (const n of [54.5, 57.5, 60.5]) add('generator', x, -1.6, -n, x < 0 ? Math.PI / 2 : -Math.PI / 2, blades, spin(5 + (n % 3)));

  // The generator's flywheel gets spokes, so you can see it turn.
  const gen = LEVEL.props.find((p) => p.kind === 'generator');
  if (gen) add('generator', gen.x + 3.56, gen.y + 1.7, gen.z, Math.PI / 2, (b) => {
    for (let k = 0; k < 6; k++) b.box(0.1, 1.05, 0.05, { at: [-Math.sin(k * 1.047) * 0.58, Math.cos(k * 1.047) * 0.58, 0], rot: [0, 0, k * 1.047], color: C.steel, metal: 0.7 });
    b.cyl(0.2, 0.2, 0.12, 16, { rot: [Math.PI / 2, 0, 0], color: C.brass, metal: 0.9 });
    b.box(0.16, 0.12, 0.06, { at: [0, 1.06, 0.02], color: 0xd9a92e });
  }, spin(7));

  // Tape reels in the quiet room. They stutter while the station listens in.
  for (const y of [-1.65, -2.2]) add('quiet', 4.37, y, -92.2, -Math.PI / 2, (b) => {
    b.cyl(0.13, 0.13, 0.03, 22, { rot: [Math.PI / 2, 0, 0], color: 0x5a3420, rough: 0.4 });
    for (const z of [-0.02, 0.02]) { b.ring(0.2, 0.012, { at: [0, 0, z], color: C.brass, metal: 0.9, seg: 26 }); for (let k = 0; k < 3; k++) b.box(0.05, 0.2, 0.006, { at: [-Math.sin(k * 2.094) * 0.1, Math.cos(k * 2.094) * 0.1, z], rot: [0, 0, k * 2.094], color: C.brass, metal: 0.9 }); }
  }, (q, dt, s, t) => { q.m.rotation.z -= dt * (s.jam ? (Math.sin(t * 17) > 0 ? 4 : -1) : 1.5); });

  // Chains hang from the girders and answer to explosions.
  const chain = (links, hook) => (b) => { for (let k = 0; k < links; k++) b.ring(0.035, 0.009, { at: [0, -0.06 - k * 0.075, 0], rot: [0, k % 2 ? Math.PI / 2 : 0, 0], color: 0x6b747a, metal: 0.8, seg: 10, tubeSeg: 5 }); const y = -0.1 - links * 0.075; if (hook) { b.box(0.07, 0.1, 0.05, { at: [0, y, 0], color: 0xc99a2c, metal: 0.4, bevel: 0.01 }); b.ring(0.075, 0.018, { at: [0, y - 0.12, 0], color: C.dark, metal: 0.8, arc: 4.4, seg: 14 }); } };
  const sway = (q, dt, s, t, kick) => { q.v += kick * 0.5; q.v *= Math.exp(-dt * 0.8); const k = 0.02 + Math.min(0.35, q.v); q.m.rotation.x = Math.sin(t * 1.35 + q.a) * k; q.m.rotation.z = Math.cos(t * 1.1 + q.a * 2) * k * 0.8; };
  for (const [x, n, l] of [[-5.5, 48.5, 34], [10.6, 48.5, 28], [-8.2, 59.5, 40], [11.8, 54, 30], [2.4, 43, 20]]) add('generator', x, 4.35, -n, 0, chain(l, l > 24), sway);
  for (const [x, n, l] of [[3.8, 71, 16], [-8.4, 76, 18], [12.5, 81, 14]]) add('stores', x, 0.8, -n, 0, chain(l, true), sway);
  for (const [x, n, l] of [[-6.8, 141, 52], [12.4, 156, 60]]) add('core', x, 3.4, -n, 0, chain(l, true), sway);

  // A clock in the guard post. Its pendulum still swings and its hands still stand at the same minute.
  add('guard', 3.4, 2.0, -17.12, Math.PI, (b) => {
    b.box(0.42, 0.95, 0.14, { layer: S.plank, color: 0x7a5433, bevel: 0.02 });
    b.cyl(0.17, 0.17, 0.02, 24, { at: [0, 0.24, 0.075], rot: [Math.PI / 2, 0, 0], color: 0xe5dcc0, glow: 0.06 });
    for (let k = 0; k < 12; k++) b.box(0.008, 0.024, 0.006, { at: [Math.sin(k * 0.5236) * 0.145, 0.24 + Math.cos(k * 0.5236) * 0.145, 0.088], rot: [0, 0, -k * 0.5236], color: C.black });
    b.box(0.012, 0.09, 0.006, { at: [0.028, 0.275, 0.09], rot: [0, 0, -0.65], color: C.black });
    b.box(0.008, 0.13, 0.006, { at: [-0.05, 0.275, 0.092], rot: [0, 0, 0.95], color: C.black });
    b.box(0.26, 0.4, 0.02, { at: [0, -0.22, 0.065], color: 0x1c1916 });
  }, () => {});
  add('guard', 3.4, 2.02, -17.22, Math.PI, (b) => { b.box(0.012, 0.32, 0.008, { at: [0, -0.17, 0], color: C.brass, metal: 0.9 }); b.cyl(0.05, 0.05, 0.014, 18, { at: [0, -0.35, 0], rot: [Math.PI / 2, 0, 0], color: C.brass, metal: 0.9 }); }, (q, dt, s, t) => { q.m.rotation.z = Math.sin(t * Math.PI) * 0.2; });

  // Rats keep to the walls, and leave when you come close.
  const rat = (b) => {
    b.ball(0.055, { at: [0, 0.055, 0.02], color: 0x3a302a, rough: 0.9, stretch: [0.85, 0.85, 1.7], seg: 12 });
    b.ball(0.034, { at: [0, 0.06, -0.09], color: 0x42372f, rough: 0.9, stretch: [0.85, 0.85, 1.4], seg: 10 });
    for (const x of [-0.022, 0.022]) { b.ball(0.014, { at: [x, 0.09, -0.075], color: 0x6a4a44, seg: 7, rings: 5 }); b.ball(0.005, { at: [x * 0.8, 0.07, -0.118], color: 0xffb060, glow: 0.35, seg: 6, rings: 4 }); }
    b.pipe([[0, 0.05, 0.1], [0.015, 0.025, 0.19], [-0.015, 0.012, 0.28]], 0.006, { color: 0x6a4a44, seg: 5 });
  };
  const runs = [['guard', 9.7, 18, 9.7, 29], ['stores', -11.7, 65, -11.7, 86], ['stores', 16.7, 86, 16.7, 70], ['lab', -7.7, 119, -7.7, 102], ['service', 32.4, 98, 32.4, 116], ['generator', 14.7, 62.6, 9, 62.7]];
  for (const [room, x0, n0, x1, n1] of runs) add(room, x0, floorAt(x0, n0), -n0, 0, rat, (q, dt, s, t) => {
    // Runs a little, stops to sniff, and waits out of sight between trips.
    q.k ??= Math.random();
    q.go ??= 1;
    q.wait = (q.wait ?? Math.random() * 6) - dt;
    const p = s.player;
    const close = Math.hypot(q.g.position.x - p.x, q.g.position.z - p.z) < 5;
    if (q.wait <= 0) { q.moving = !q.moving; q.wait = q.moving ? 0.5 + Math.random() * 1.6 : 0.6 + Math.random() * 4; }
    const speed = close ? 3.6 : q.moving ? 1.8 : 0;
    const len = Math.hypot(x1 - x0, n1 - n0);
    q.k += (q.go * speed * dt) / len;
    if (q.k > 1 || q.k < 0) { q.k = Math.max(0, Math.min(1, q.k)); q.go = -q.go; }
    const x = x0 + (x1 - x0) * q.k;
    const n = n0 + (n1 - n0) * q.k;
    q.g.position.set(x, floorAt(x, n) + (speed ? Math.abs(Math.sin(t * 24)) * 0.012 : 0), -n);
    q.g.rotation.y = Math.atan2(-(x1 - x0) * q.go, (n1 - n0) * q.go);
    q.m.rotation.y = speed ? Math.sin(t * 24) * 0.12 : Math.sin(t * 5) * 0.06;
  });

  return {
    update(s, dt, t, vis, kick) {
      for (const q of list) {
        q.g.visible = vis[q.room] === 1;
        if (q.g.visible) q.move(q, dt, s, t, kick);
      }
    },
  };
}
