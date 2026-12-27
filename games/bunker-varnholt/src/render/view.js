// Owns the renderer and draws the game state. The rules never look in here.
import * as THREE from 'three';
import { LEVEL, ROOMS, R, S } from '../sim/level.js';
import { WEAPONS, EYE } from '../sim/mission.js';
import { roomAt, cellAt, inGrid, raycast } from '../sim/world.js';
import lightUrl from '../assets/lightmap.webp?url';
import lightInfo from '../lightmap.json';
import { TIERS } from './tiers.js';
import { createSurfaces, compileAll, flatCamera, foldLightmap } from './surfaces.js';
import { createMaterials } from './materials.js';
import { atlas, buildRooms, roomMap, visibleRooms } from './levelmesh.js';
import { buildProps } from './props.js';
import { createActors } from './actors.js';
import { createPeople } from './people.js';
import { createMoving } from './decor.js';
import { createEffects } from './effects.js';
import { createViewmodel } from './viewmodel.js';
import { createEnding } from './ending.js';
import { createLitter } from './litter.js';
import { createPost } from './post.js';
import { createReflections } from './reflect.js';
import { Builder, setDetail } from './builder.js';

const N = ROOMS.length;
const col = (hex) => new THREE.Color(hex);

// What each room's three light circuits look like when fully on.
const MAINS = { quiet: 0xbfe6d2, lab: 0xcff2e2, armoury: 0xffe2b0, core: 0xb8d8ff, service: 0xffd9a0, lift: 0xffe9c8 };
const PAINTS = { tunnel: 0x5c6a4a, guard: 0x5a6b4c, landing: 0x5f5436, generator: 0x6b5a2e, stores: 0x35586a, armoury: 0x6b2f22, quiet: 0x3f6b5f, lab: 0x3f7468, descent: 0x6b3a22, core: 0x32414a, service: 0x5a4a34, lift: 0x5a5a4a };

// `fine` builds every model with rounder curves and chamfered edges.
export async function createView(canvas, gl, progress = () => {}, fine = false) {
  setDetail(fine);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The torch's shadows are drawn once a frame, not again for every reflection.
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  // Asking for shader logs makes the page wait for each compile.
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 120);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const painter = createSurfaces(renderer);
  await compileAll(renderer, painter.scene, flatCamera, null, (k) => progress('Mixing the concrete', k * 0.45));

  const materials = createMaterials();
  const { shared } = materials;
  const image = new Image();
  image.src = lightUrl;
  await image.decode();
  shared.uLightmap.value = foldLightmap(renderer, image, lightInfo.width, lightInfo.height);
  shared.uScale.value.fromArray(lightInfo.scale);
  shared.uProbe.value.set(atlas.probes.px, atlas.probes.py, 1 / lightInfo.width, 1 / lightInfo.height);
  shared.uRoomMap.value = roomMap();
  shared.uNoise.value = painter.noise();
  ROOMS.forEach((name, i) => shared.uPaint.value[i].set(PAINTS[name] || 0x555555));

  const rooms = buildRooms(materials.world);
  const props = buildProps(materials);
  rooms.forEach((m, i) => {
    if (!m) return;
    scene.add(m);
    if (props.statics[i]) scene.add(props.statics[i]);
    for (const q of props.signs[i]) scene.add(q);
  });
  for (const m of Object.values(props.instanced)) scene.add(m);
  for (const m of Object.values(props.doors)) scene.add(m);
  const litter = createLitter(materials.things);
  scene.add(litter.group);
  const fx = createEffects(scene, materials);
  const actors = createActors(scene, materials, fx);
  const people = createPeople(scene, materials, fx);
  const moving = createMoving(scene, materials);
  const gun = createViewmodel(materials);
  camera.add(gun.group);
  const post = createPost(renderer, shared);
  const reflections = createReflections(renderer, scene, shared);
  const ending = createEnding();

  // Pickups and grenades.
  const pickModels = {
    health(b) { b.box(0.34, 0.2, 0.2, { color: 0xd8d2bc, bevel: 0.03 }); b.box(0.13, 0.04, 0.21, { color: 0xb02a1c }); b.box(0.04, 0.13, 0.21, { color: 0xb02a1c }); b.ring(0.06, 0.012, { at: [0, 0.11, 0], color: 0x333333, arc: Math.PI }); },
    ammo(b) { b.box(0.34, 0.2, 0.18, { color: 0x5f6a45, metal: 0.4, bevel: 0.015 }); b.box(0.35, 0.05, 0.19, { at: [0, 0.07, 0], color: 0x4a5336, metal: 0.4 }); b.box(0.2, 0.05, 0.185, { at: [0, -0.02, 0], color: 0xd9a92e }); },
    grenades(b) { for (const x of [-0.08, 0.08]) { b.ball(0.065, { at: [x, 0, 0], color: 0x46503a, metal: 0.4, stretch: [1, 1.25, 1] }); b.cyl(0.02, 0.02, 0.05, 8, { at: [x, 0.09, 0], color: 0xb58d45, metal: 0.8 }); } },
    tape(b) { b.box(0.22, 0.03, 0.15, { color: 0x2b2f33, bevel: 0.008 }); for (const x of [-0.055, 0.055]) { b.cyl(0.05, 0.05, 0.025, 16, { at: [x, 0.025, 0], color: 0x8b5a2b, metal: 0.4 }); b.cyl(0.018, 0.018, 0.03, 10, { at: [x, 0.026, 0], color: 0xe8e0c8 }); } },
    smg(b) { b.box(0.05, 0.07, 0.5, { color: 0x34393d, metal: 0.7, bevel: 0.01 }); b.cyl(0.02, 0.02, 0.25, 8, { at: [0, 0.01, -0.35], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.8 }); b.box(0.03, 0.2, 0.05, { at: [0, -0.12, -0.06], color: 0x2c3033, metal: 0.7 }); b.box(0.04, 0.1, 0.05, { at: [0, -0.07, 0.12], layer: S.plank }); },
    shotgun(b) { for (const x of [-0.02, 0.02]) b.cyl(0.02, 0.02, 0.6, 10, { at: [x, 0.02, -0.25], rot: [Math.PI / 2, 0, 0], color: 0x3b4146, metal: 0.8 }); b.box(0.06, 0.08, 0.2, { at: [0, 0, 0.1], color: 0x34393d, metal: 0.7 }); b.box(0.045, 0.08, 0.28, { at: [0, -0.04, 0.32], rot: [-0.25, 0, 0], layer: S.plank, color: 0x7a4d28 }); },
  };
  const STEEL = { color: 0x3b4146, metal: 0.8 };
  Object.assign(pickModels, {
    pistol(b) { b.box(0.035, 0.05, 0.24, { ...STEEL, bevel: 0.006 }); b.box(0.034, 0.13, 0.055, { at: [0, -0.08, 0.08], rot: [0.22, 0, 0], layer: S.plank, color: 0x7c6748 }); },
    magnum(b) { b.cyl(0.018, 0.018, 0.28, 10, { at: [0, 0.03, -0.18], rot: [Math.PI / 2, 0, 0], color: 0x6a7278, metal: 0.9 }); b.cyl(0.038, 0.038, 0.09, 14, { at: [0, 0.01, 0], rot: [Math.PI / 2, 0, 0], color: 0x747d84, metal: 0.9 }); b.box(0.034, 0.05, 0.14, { at: [0, 0.01, 0.04], color: 0x596066, metal: 0.8, bevel: 0.006 }); b.box(0.04, 0.14, 0.06, { at: [0, -0.08, 0.1], rot: [0.32, 0, 0], layer: S.plank, color: 0x8a5a34, bevel: 0.012 }); },
    rifle(b) { b.cyl(0.016, 0.02, 0.8, 10, { at: [0, 0.02, -0.4], rot: [-Math.PI / 2, 0, 0], ...STEEL }); b.box(0.05, 0.06, 0.5, { at: [0, -0.02, -0.12], layer: S.plank, color: 0x7a5433, bevel: 0.014 }); b.box(0.045, 0.1, 0.32, { at: [0, -0.05, 0.28], rot: [-0.2, 0, 0], layer: S.plank, color: 0x7a5433, bevel: 0.014 }); b.cyl(0.026, 0.026, 0.3, 12, { at: [0, 0.085, 0], rot: [Math.PI / 2, 0, 0], color: 0x2c3033, metal: 0.7 }); b.cyl(0.028, 0.028, 0.01, 12, { at: [0, 0.085, -0.155], rot: [Math.PI / 2, 0, 0], color: 0x7fd0ff, glow: 0.4 }); },
    lmg(b) { b.box(0.07, 0.1, 0.4, { ...STEEL, bevel: 0.01 }); b.cyl(0.034, 0.034, 0.4, 12, { at: [0, 0.02, -0.38], rot: [Math.PI / 2, 0, 0], ...STEEL }); b.cyl(0.11, 0.11, 0.07, 20, { at: [0, -0.1, -0.05], rot: [Math.PI / 2, 0, 0], color: 0x3f474c, metal: 0.7 }); b.ring(0.11, 0.008, { at: [0, -0.1, -0.012], color: 0xb58d45, metal: 0.9, seg: 20 }); b.box(0.05, 0.1, 0.24, { at: [0, -0.03, 0.3], layer: S.plank, color: 0x6b5740, bevel: 0.014 }); },
    arc(b) { b.box(0.065, 0.09, 0.28, { at: [0, 0, 0.06], color: 0x4b5558, metal: 0.6, bevel: 0.012 }); b.cyl(0.016, 0.016, 0.4, 10, { at: [0, 0.02, -0.26], rot: [Math.PI / 2, 0, 0], color: 0x2fcfff, glow: 0.6 }); for (let k = 0; k < 6; k++) b.ring(0.044 - k * 0.003, 0.008, { at: [0, 0.02, -0.12 - k * 0.055], color: 0xa5613a, metal: 0.95, seg: 18 }); b.box(0.04, 0.12, 0.055, { at: [0, -0.09, 0.12], rot: [0.3, 0, 0], layer: S.plank, color: 0x7c6748 }); },
  });
  const pickGeo = Object.fromEntries(Object.entries(pickModels).map(([k, f]) => { const b = new Builder(); f(b); return [k, b.build()]; }));
  const PICK_GLOW = { health: [0.4, 1.7, 0.7], ammo: [1.7, 1.2, 0.3], grenades: [0.9, 1.4, 0.4], tape: [0.5, 1.2, 2.2], smg: [2.2, 1.5, 0.5], shotgun: [2.2, 1.5, 0.5], pistol: [1.6, 1.3, 0.8], magnum: [2.4, 1.3, 0.5], rifle: [0.9, 1.7, 2.3], lmg: [2.6, 1.0, 0.4], arc: [0.5, 1.9, 2.8] };
  let pickMeshes = [];
  let kick = 0; // how hard the last blast shook the scenery
  const nadeGeo = new Builder().ball(0.06, { color: 0x46503a, metal: 0.4, stretch: [1, 1.25, 1] }).cyl(0.02, 0.02, 0.05, 8, { at: [0, 0.08, 0], color: 0xb58d45, metal: 0.8 }).build();
  const nadeMeshes = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(nadeGeo, materials.things); m.visible = false; m.castShadow = true; scene.add(m); return m; });

  // Flashlight, clipped to the left shoulder so its shadows can be seen.
  const torch = new THREE.SpotLight(0xffeed2, 14, 34, 0.5, 0.75, 1.5);
  torch.position.set(-0.28, -0.12, 0.05);
  torch.target.position.set(0.1, -0.2, -6);
  torch.shadow.camera.near = 0.25;
  torch.shadow.camera.far = 30;
  torch.shadow.bias = -0.0008;
  torch.shadow.normalBias = 0.02;
  torch.shadow.radius = 2.5;
  camera.add(torch, torch.target);

  let tier = null;
  let scale = 1;
  let surfaces = null;
  let size = { w: 1, h: 1 };
  let baseFov = 74;
  const vis = new Uint8Array(N);
  const level = { mains: new Float32Array(N), emerg: new Float32Array(N).fill(1), alarm: new Float32Array(N) };
  const lampColor = [
    ROOMS.map((n) => col(MAINS[n] || 0xffe0b0)),
    ROOMS.map((n) => (n === 'core' ? col(0x3fc4ff) : n === 'lift' ? col(0xffd59a) : col(0xff9440))),
    ROOMS.map(() => col(0xff2410)),
  ];
  let powerT = 99;
  let shake = 0;
  let trauma = 0;
  let hurt = 0;
  let jam = 0;
  const near = LEVEL.lamps.map((l) => ({ l, d: 0, k: 0 }));
  let nearT = 0;
  let chosen = [];
  const tmp = new THREE.Vector3();
  const slabs = LEVEL.slabs.map(() => ({ y: 0, v: 0 }));
  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  const ball = new THREE.Sphere();

  function applyLamps(s, dt) {
    const t = fx.time.value;
    powerT += dt;
    const on = s ? s.power : 1;
    const alarm = s ? s.alarm : 0;
    const jamK = s?.jam ? 1 : 0;
    jam += (jamK - jam) * Math.min(1, dt * 2);
    for (let r = 1; r < N; r++) {
      const name = ROOMS[r];
      let m = on;
      if (on && powerT < 2.6) {
        // Tubes strike one after another as the current comes back.
        const start = 0.15 + ((r * 7) % 5) * 0.25;
        m = powerT < start ? 0 : powerT < start + 0.8 ? (Math.sin(powerT * 61 + r) > 0.1 ? 0.9 : 0.08) : 1;
      }
      if (jamK && (name === 'quiet' || name === 'lab')) m *= Math.sin(t * 13 + r * 3) * Math.sin(t * 4.7 + r) > -0.55 ? 0.8 : 0.12;
      else if (on) m *= Math.sin(t * 2.3 + r * 5) > 0.985 ? 0.55 : 1;
      if (name === 'core') m *= 0.55;
      if (name === 'lift') m = Math.max(m, 0.55);
      let e = on ? 0.5 : 1;
      if (name === 'core') e = 0.75 + 0.25 * Math.sin(t * (s?.stage === 'relays' || s?.stage === 'warden' ? 6 : 2.2));
      if (alarm) e *= Math.sin(t * 9 + r * 2) > -0.7 ? 0.9 : 0.35;
      let a = 0;
      const beat = 0.5 + 0.5 * Math.sin(t * 5.2);
      if (alarm) a = 0.35 + 0.85 * beat;
      else if (s && (s.stage === 'relays' || s.stage === 'warden') && name === 'core') a = 0.12 + 0.35 * beat;
      else if (s?.stage === 'ambush' && name === 'generator') a = 0.7 * beat;
      const k = Math.min(1, dt * 30);
      level.mains[r] += (m - level.mains[r]) * k;
      level.emerg[r] += (e - level.emerg[r]) * k;
      level.alarm[r] += (a - level.alarm[r]) * k;
      const set = (g, v) => { const c = lampColor[g][r]; shared.uLamp.value[g * N + r].set(c.r * v, c.g * v, c.b * v); };
      set(0, level.mains[r] * 0.95);
      set(1, level.emerg[r] * (name === 'core' ? 1.25 : 0.9));
      set(2, level.alarm[r] * 1.25);
    }
  }

  function chooseLamps(dt) {
    nearT -= dt;
    if (nearT <= 0) {
      nearT = 0.12;
      const f = camera.getWorldDirection(tmp);
      for (const q of near) {
        const dx = q.l.x - camera.position.x; const dy = q.l.y - camera.position.y; const dz = q.l.z - camera.position.z;
        const c = shared.uLamp.value[q.l.group * N + q.l.room];
        const lit = Math.max(c.x, c.y, c.z) * q.l.power;
        const d2 = dx * dx + dy * dy + dz * dz;
        const ahead = dx * f.x + dy * f.y + dz * f.z > -2 ? 1 : 0.25;
        q.d = vis[q.l.room] && lit > 0.02 ? (lit * ahead) / (3 + d2) : 0;
      }
      near.sort((a, b) => b.d - a.d);
      const next = near.slice(0, 6);
      for (const q of next) if (!chosen.includes(q)) q.k = 0;
      chosen = next;
    }
    // A lamp that has just come close enough fades in.
    chosen.forEach((q, i) => {
      const { l } = q;
      q.k = dt ? Math.min(1, q.k + dt * 4) : 1;
      shared.uNearCol.value[i].copy(shared.uLamp.value[l.group * N + l.room]).multiplyScalar(l.power * 0.9 * q.k);
      post.air.uLampAt.value[i].set(l.x, l.y, l.z, l.room + l.group * 0.25);
    });
  }

  // The shader wants the lamps as seen from the camera that is drawing.
  function placeLamps(cam) {
    chosen.forEach(({ l }, i) => {
      tmp.set(l.x, l.y, l.z).applyMatrix4(cam.matrixWorldInverse);
      shared.uNear.value[i].set(tmp.x, tmp.y, tmp.z, l.room);
    });
  }

  let fresh = true; // the player has just appeared, so nothing from the last frame holds
  const lastPv = new THREE.Matrix4();
  const lastAt = new THREE.Vector3();

  function lightTheAir(dt) {
    const a = post.air;
    const u = post.uniforms;
    a.uCamera.value.copy(camera.matrixWorld);
    a.uMist.value = shared.uFog.value.w;
    a.uTorchAt.value.setFromMatrixPosition(torch.matrixWorld);
    a.uTorchDir.value.setFromMatrixPosition(torch.target.matrixWorld).sub(a.uTorchAt.value).normalize();
    a.uTorchCol.value.set(torch.color.r, torch.color.g, torch.color.b).multiplyScalar(torch.intensity);
    a.uCone.value.set(Math.cos(torch.angle), Math.cos(torch.angle * (1 - torch.penumbra)));
    a.uShadow.value = torch.shadow.map?.depthTexture || null;
    a.uShadowMat.value = torch.shadow.matrix;
    a.uShadowOn.value = a.uShadow.value ? 1 : 0;
    fx.flash.forEach((l, i) => { a.uFlashAt.value[i].set(l.position.x, l.position.y, l.position.z, l.intensity); a.uFlashCol.value[i].copy(l.color); });
    u.uAirK.value = 1;
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // The shutter stays open for about a 125th of a second, however slow the frame was.
    const still = fresh || dt <= 0 || !view.blur || lastAt.distanceToSquared(camera.position) > 1;
    u.uBlur.value = still ? 0 : Math.min(1, 0.008 / dt);
    u.uBack.value.multiplyMatrices(lastPv, camera.matrixWorld);
    lastPv.copy(pv);
    lastAt.copy(camera.position);
  }

  function reflect(room, dt) {
    if (!tier.env && !tier.mirror) return;
    const held = gun.group.visible;
    const power = torch.intensity;
    gun.group.visible = false;
    fx.dust.visible = litter.group.visible = false;
    torch.intensity = 0;
    reflections.draw(camera, room, dt, (cam) => {
      // The torch shows in the floor, but not in the picture of the room: that is
      // shared by everything around the player, wherever the torch points.
      if (cam.parent === null) torch.intensity = power;
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      placeLamps(cam);
    }, fresh);
    torch.intensity = power;
    gun.group.visible = held;
    fx.dust.visible = litter.group.visible = true;
  }

  function show(what, from, t) {
    renderer.setRenderTarget(tier.post ? post.target : null);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.shadowMap.needsUpdate = true;
    renderer.render(what, from);
    if (!tier.post) return;
    const u = post.uniforms;
    u.uTime.value = t % 100;
    u.uHurt.value = hurt;
    u.uJam.value = jam;
    u.uExposure.value = 1.7; // three's own curve on Low also divides by 0.6
    post.render(from);
  }

  const visibleAt = (x, z) => inGrid(x, z) && vis[LEVEL.room[cellAt(x, z)]] === 1;

  const view = {
    renderer, scene, camera, fx, actors, gun, props, materials, vis, post,
    get tier() { return tier; },
    get scale() { return scale; },
    get size() { return size; },
    levelMeshes: rooms,
    blur: true,
    setTier(id) {
      tier = TIERS[id];
      const old = surfaces;
      surfaces = painter.draw(tier.surf, tier.relief);
      old?.dispose();
      shared.uSurf.value = surfaces.color;
      shared.uRelief.value = surfaces.relief;
      renderer.shadowMap.enabled = tier.shadow > 0;
      torch.castShadow = tier.shadow > 0;
      if (tier.shadow) {
        torch.shadow.mapSize.set(tier.shadow, tier.shadow);
        torch.shadow.map?.dispose();
        torch.shadow.map = null;
      }
      renderer.toneMapping = tier.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      materials.setTier(tier);
      scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      fx.setTier(tier);
      ending.setTier(tier);
      actors.setTier(tier);
      litter.setTier(tier);
      view.resize();
    },
    setScale(k) { scale = k; view.resize(); },
    resize() {
      const w = canvas.clientWidth || innerWidth;
      const h = canvas.clientHeight || innerHeight;
      const dpr = Math.min(devicePixelRatio || 1, tier.scale) * scale;
      size = { w: Math.max(2, Math.round(w * dpr)), h: Math.max(2, Math.round(h * dpr)) };
      renderer.setPixelRatio(1);
      renderer.setSize(size.w, size.h, false);
      camera.aspect = w / h;
      // Tall screens would see almost nothing to the sides, so open the view up.
      baseFov = Math.min(98, Math.max(68, (2 * Math.atan(Math.tan((92 * Math.PI) / 360) / Math.max(camera.aspect, 0.01)) * 180) / Math.PI));
      if (camera.aspect < 1) baseFov = Math.max(baseFov, 84);
      camera.updateProjectionMatrix();
      post.resize(size.w, size.h, tier);
      reflections.resize(size.w, size.h, tier);
      fresh = true;
    },
    // Gets every shader ready before the first frame needs it.
    async warm(s) {
      actors.update(s, 0, () => true);
      const step = (k) => progress('Winding the clockwork', 0.5 + k * 0.5);
      if (tier.post) await compileAll(renderer, post.scene, flatCamera, null);
      await compileAll(renderer, ending.scene, ending.camera, tier.post ? post.target : null);
      await compileAll(renderer, scene, camera, tier.post ? post.target : null, step);
      const p = s.player;
      view.aim(p, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0 }, 0, 0);
      view.draw(s, 0);
    },
    begin(s, physics) {
      props.reset(s.world.obs);
      actors.reset();
      people.reset();
      fx.setWorld(s.world, physics);
      for (const m of pickMeshes) scene.remove(m);
      pickMeshes = [];
      powerT = 99;
      fresh = true;
      hurt = trauma = 0;
      slabs.forEach((q, i) => { q.y = 40; q.v = 0; props.slab(i, 40, 0); });
      for (let r = 1; r < N; r++) { level.mains[r] = s.power; }
    },
    powerOn() { powerT = 0; },
    // A value that is not a number would stick here and turn the whole view black.
    shake(k) { if (Number.isFinite(k)) { trauma = Math.min(1, trauma + k); kick = Math.max(kick, k - 0.35); } },
    hurt(k) { if (Number.isFinite(k)) hurt = Math.min(1, hurt + k); },
    slabDown(i) { slabs[i].v = 0.001; slabs[i].y = LEVEL.slabs[i].y + 4.2; },
    // Points the camera. `look` is where the player is aiming right now, which can
    // be newer than the last step of the rules.
    aim(p, look, dt, shakeScale) {
      const k = WEAPONS[p.weapon].zoom;
      const fov = baseFov * (1 - (1 - k) * p.ads) * (p.sprint ? 1.04 : 1);
      if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
      trauma = Math.max(0, trauma - dt * 1.5);
      shake += dt * 26;
      const j = trauma * trauma * shakeScale;
      const w = p.walk * 2.99;
      const bob = Math.min(1, p.speed / 4.3) * (1 - 0.7 * p.ads) * shakeScale;
      camera.position.set(look.x + Math.sin(w * 0.5) * 0.014 * bob * Math.cos(look.yaw), look.y + EYE + Math.abs(Math.sin(w * 0.5)) * 0.03 * bob - 0.015 * bob, look.z);
      camera.rotation.set(look.pitch + p.kick * 0.6 + Math.sin(shake * 1.1) * 0.03 * j, look.yaw + Math.sin(shake * 1.7 + 2) * 0.03 * j, Math.sin(shake * 1.3 + 4) * 0.03 * j - (p.lean || 0));
      camera.updateMatrixWorld(true);
      gun.group.visible = true;
      gun.update(p, dt, { yaw: look.yaw, pitch: look.pitch, aspect: camera.aspect });
      camera.updateMatrixWorld(true);
    },
    // The slow walk behind the menu.
    stroll(t) {
      const k = 0.5 - 0.5 * Math.cos(t * 0.09);
      camera.fov = baseFov * 0.86;
      camera.updateProjectionMatrix();
      camera.position.set(2.9 + Math.sin(t * 0.21) * 0.5, 1.5 + Math.sin(t * 0.4) * 0.03, 0.4 - k * 8);
      camera.rotation.set(0.02 + Math.sin(t * 0.17) * 0.03, Math.sin(t * 0.13) * 0.16 - 0.06, 0);
      gun.group.visible = false;
      camera.updateMatrixWorld(true);
    },
    draw(s, dt) {
      renderer.info.reset();
      const t = fx.time.value;
      shared.uTime.value = t;
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      applyLamps(s, dt);
      const room = roomAt(camera.position.x, camera.position.z) || 1;
      const doorOpen = (id) => { const o = s.world.obs.find((q) => q.kind === 'door' && q.id === id); return o ? o.open : 1; };
      visibleRooms(room, doorOpen, camera, vis);
      for (let r = 1; r < N; r++) {
        rooms[r].visible = vis[r] === 1;
        if (props.statics[r]) props.statics[r].visible = vis[r] === 1;
        for (const q of props.signs[r]) q.visible = vis[r] === 1;
      }
      litter.show(vis);
      for (const o of s.world.obs) {
        if (o.kind !== 'door') continue;
        const m = props.doors[o.id];
        m.position.y = o.base + 2.75 * o.open;
        m.visible = visibleAt(m.position.x - 1.2, m.position.z) || visibleAt(m.position.x + 1.2, m.position.z) || visibleAt(m.position.x, m.position.z + 1.2) || visibleAt(m.position.x, m.position.z - 1.2);
        if (m.visible && o.open < 0.9) {
          const locked = o.locked;
          for (const [ox, oz] of m.rotation.y ? [[-0.55, 0], [0.55, 0]] : [[0, -0.55], [0, 0.55]]) fx.glow(m.position.x + ox, o.base + 2.68, m.position.z + oz, 0.22, locked ? 3 : 0.4, locked ? 0.35 : 2.6, locked ? 0.15 : 0.9, 0.1);
        }
      }
      slabs.forEach((q, i) => {
        if (!q.v) return;
        const floor = LEVEL.slabs[i].y;
        q.v += 30 * dt;
        q.y = Math.max(floor, q.y - q.v * dt);
        props.slab(i, q.y, 0);
        if (q.y === floor) q.v = 0;
      });
      s.pickups.forEach((p, i) => {
        let m = pickMeshes[i];
        if (m && m.userData.kind !== p.kind) { scene.remove(m); m = null; }
        if (!m) { m = pickMeshes[i] = new THREE.Mesh(pickGeo[p.kind], materials.things); m.castShadow = true; m.receiveShadow = true; m.userData.kind = p.kind; scene.add(m); }
        m.visible = !p.taken && visibleAt(p.x, p.z);
        if (!m.visible) return;
        m.position.set(p.x, p.y - 0.12 + Math.sin(t * 2.2 + i) * 0.035, p.z);
        m.rotation.y = t * 1.1 + i;
        const g = PICK_GLOW[p.kind];
        fx.glow(p.x, p.y - 0.1, p.z, 0.5, g[0] * 0.55, g[1] * 0.55, g[2] * 0.55, 0.3);
      });
      nadeMeshes.forEach((m, i) => {
        const g = s.nades[i];
        m.visible = !!g;
        if (!g) return;
        m.position.set(g.x, g.y, g.z);
        m.rotation.set(t * 9, t * 7, 0);
        if (Math.sin(g.t * g.t * 22) > 0) fx.glow(g.x, g.y + 0.06, g.z, 0.25, 6, 0.8, 0.3, 0.1);
      });
      for (const b of s.shots) {
        const v = Math.hypot(b.vx, b.vy, b.vz);
        const l = (b.heavy ? 1.1 : 0.8) / v;
        fx.beam(b.x - b.vx * l, b.y - b.vy * l, b.z - b.vz * l, b.x, b.y, b.z, b.heavy ? 0.075 : 0.05, 8, b.heavy ? 2.4 : 3.6, 0.8);
        fx.glow(b.x, b.y, b.z, b.heavy ? 0.42 : 0.3, 6, 2, 0.5, 0.05);
      }
      for (const j of s.steam) if (j.on && visibleAt(j.x, j.z)) for (let k = 0; k < (tier.id === 'low' ? 1 : 3); k++) fx.steam(j.x + 2.2, j.y + 0.3 + Math.random() * 2, j.z, -7, 0, 0);
      actors.update(s, dt, visibleAt);
      people.update(s, dt, visibleAt);
      moving.update(s, dt, t, vis, kick);
      kick = 0;
      for (const q of s.points) {
        if (!visibleAt(q.x, q.z)) continue;
        // The lamp fades as the supply runs down.
        const w = (0.25 + 0.75 * (q.left / q.full)) * (q.left > 0 ? 0.8 + 0.2 * Math.sin(t * 2.4) : 0.15);
        if (q.kind === 'med') fx.glow(q.lx, q.y + 1.42, q.lz, 0.5, 0.12 * w, 0.6 * w, 0.26 * w, 0.1);
        else fx.glow(q.lx, q.y + 0.5, q.lz, 0.6, 1.6 * w, 0.95 * w, 0.25 * w, 0.1);
      }
      for (const e of s.enemies) {
        if (e.hp <= 0 || !visibleAt(e.x, e.z)) continue;
        if (e.type === 'marksman' && e.state === 'aim' && e.lock) {
          const m = actors.muzzle(e.id, tmp);
          if (!m) continue;
          const hot = e.locked ? 1 : 0.35 + 0.45 * e.glow;
          const { x, y, z } = m;
          fx.beam(x, y, z, e.lock.x, e.lock.y, e.lock.z, e.locked ? 0.022 : 0.011, 7 * hot, e.locked ? 2.6 : 0.35, e.locked ? 2 : 0.2);
          fx.beam(e.lock.x, e.lock.y, e.lock.z, x, y, z, e.locked ? 0.022 : 0.011, 7 * hot, e.locked ? 2.6 : 0.35, e.locked ? 2 : 0.2);
          fx.glow(e.lock.x, e.lock.y, e.lock.z, 0.1, 6 * hot, 0.4, 0.2, 0.2);
        } else if (e.type === 'stoker' && e.state === 'fire' && dt > 0) {
          const m = actors.muzzle(e.id, tmp);
          if (!m) continue;
          const { x, y, z } = m;
          for (let k = 0; k < (tier.id === 'low' ? 1 : 2); k++) fx.flame(x, y, z, -Math.sin(e.yaw), (s.player.y + 0.9 - y) / 6, -Math.cos(e.yaw));
          fx.light(1, x - Math.sin(e.yaw) * 1.6, y + 0.2, z - Math.cos(e.yaw) * 1.6, 6 + Math.random() * 4, 0xff8a3a);
        }
      }
      if (s.boss && s.boss.hp > 0 && s.boss.hp < s.boss.max * 0.5 && Math.random() < dt * 14) fx.smoke(s.boss.x, s.boss.y + 2.4, s.boss.z, 1, 0.4, 0.05, 1.4, 0.3, 1.6);

      // The air takes on the colour of the room.
      const lamp = shared.uLamp.value;
      const fog = shared.uFog.value;
      const k = Math.min(1, dt * 3);
      const mix = (c) => (lamp[room][c] * 0.028 + lamp[N + room][c] * 0.022 + lamp[N * 2 + room][c] * 0.03) + [0.0012, 0.0018, 0.0026]['xyz'.indexOf(c)];
      fog.x += (mix('x') - fog.x) * k; fog.y += (mix('y') - fog.y) * k; fog.z += (mix('z') - fog.z) * k;
      fog.w += ((room === R.core || room === R.lift ? 0.013 : room === R.generator || room === R.service ? 0.02 : 0.026) - fog.w) * k;
      fx.dustU.uColor.value.setRGB(fog.x * 5 + 0.02, fog.y * 5 + 0.02, fog.z * 5 + 0.02);
      // The torch matters in the dark and gets out of the way in bright rooms.
      const bright = lamp[room].x;
      // Close surfaces would burn out, so it dims as your eyes would.
      const cp = Math.cos(camera.rotation.x);
      let ahead = raycast(s.world, camera.position.x, camera.position.y, camera.position.z,
        -Math.sin(camera.rotation.y) * cp, Math.sin(camera.rotation.x), -Math.cos(camera.rotation.y) * cp, 7).t;
      for (const q of s.people) {
        const dx = q.x - camera.position.x;
        const dz = q.z - camera.position.z;
        const d = Math.hypot(dx, dz);
        if (d < ahead && -dx * Math.sin(camera.rotation.y) - dz * Math.cos(camera.rotation.y) > d * 0.8) ahead = Math.max(0.6, d);
      }
      const near = Math.max(0.05, Math.min(1, ahead / 7) ** 1.4);
      torch.intensity += ((bright > 0.5 ? 7 : 20) * near - torch.intensity) * Math.min(1, dt * 9);

      chooseLamps(dt);
      fx.update(dt, size.h);
      hurt = Math.max(0, hurt - dt * 1.6);
      reflect(room, dt);
      placeLamps(camera);
      if (tier.air) lightTheAir(dt);
      show(scene, camera, t);
      fresh = false;
    },
    // Outside at last, `t` seconds after the lift.
    finale(t) {
      renderer.info.reset();
      hurt = jam = 0;
      post.uniforms.uAirK.value = post.uniforms.uBlur.value = 0;
      ending.update(t, camera.aspect, size.h);
      show(ending.scene, ending.camera, t);
    },
    get jamLevel() { return jam; },
    get hurtLevel() { return hurt; },
    inView(x, y, z, r) {
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
      return frustum.intersectsSphere(ball.set(tmp.set(x, y, z), r));
    },
  };
  return view;
}
