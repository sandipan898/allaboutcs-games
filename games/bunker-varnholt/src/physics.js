// Ragdolls and loose debris, run by the Rapier physics engine. It downloads after
// the menu appears, and the game plays on without it if that fails: nothing in
// here can change who wins a fight.
import * as THREE from 'three';
import { LEVEL } from './sim/level.js';

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
// Machine parts hit the level and debris, but not each other.
const LEVEL_G = 0x0001ffff;
const PART_G = 0x00020001;
const DEBRIS_G = 0x00040005;

export function createPhysics() {
  let R = null;
  let world = null;
  let fixed = [];
  let left = 0;
  let geometry = null;
  let pending = null;

  const api = {
    ready: false,
    async load() {
      const [{ default: url }, bg] = await Promise.all([
        import('@dimforge/rapier3d/rapier_wasm3d_bg.wasm?url'),
        import('@dimforge/rapier3d/rapier_wasm3d_bg.js'),
      ]);
      const imports = { './rapier_wasm3d_bg.js': bg };
      let made;
      try {
        made = await WebAssembly.instantiateStreaming(fetch(url), imports);
      } catch {
        // Some servers send .wasm with the wrong content type.
        made = await WebAssembly.instantiate(await (await fetch(url)).arrayBuffer(), imports);
      }
      bg.__wbg_set_wasm(made.instance.exports);
      R = await import('@dimforge/rapier3d');
      api.loaded = true;
      if (pending) api.reset(...pending);
    },
    // Builds the level's walls for a new run. Called before anything has loaded, it waits.
    reset(sim, meshes) {
      pending = [sim, meshes];
      if (!R) return;
      world?.free();
      world = new R.World({ x: 0, y: -15, z: 0 });
      world.timestep = 1 / 60;
      if (!geometry) {
        const pos = [];
        const idx = [];
        for (const m of meshes) {
          if (!m) continue;
          const base = pos.length / 3;
          for (const v of m.geometry.attributes.position.array) pos.push(v);
          for (const i of m.geometry.index.array) idx.push(base + i);
        }
        geometry = [new Float32Array(pos), new Uint32Array(idx)];
      }
      world.createCollider(R.ColliderDesc.trimesh(...geometry).setCollisionGroups(LEVEL_G).setFriction(0.9));
      fixed = [];
      for (const o of sim.obs) if (o.alive && o.kind !== 'door') api.addFixed(o);
      api.ready = true;
    },
    addFixed(o) {
      if (!world) return;
      fixed[o.index] = world.createCollider(R.ColliderDesc.cuboid((o.x1 - o.x0) / 2, (o.y1 - o.y0) / 2, (o.z1 - o.z0) / 2)
        .setTranslation((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, (o.z0 + o.z1) / 2).setCollisionGroups(LEVEL_G).setFriction(0.8));
    },
    removeFixed(index) {
      if (!fixed[index]) return;
      world.removeCollider(fixed[index], true);
      fixed[index] = null;
    },
    addBox(it) {
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(it.x, it.y, it.z).setRotation(it.q)
        .setLinvel(it.vx, it.vy, it.vz).setAngvel({ x: it.wx, y: it.wy, z: it.wz }).setLinearDamping(0.15).setAngularDamping(0.5));
      world.createCollider(R.ColliderDesc.cuboid(Math.max(0.015, it.sx / 2), Math.max(0.015, it.sy / 2), Math.max(0.015, it.sz / 2))
        .setCollisionGroups(DEBRIS_G).setDensity(0.5).setFriction(0.7).setRestitution(0.25), body);
      return body;
    },
    remove(body) { if (world) world.removeRigidBody(body); },
    read(body, it) {
      const p = body.translation();
      const q = body.rotation();
      it.x = p.x; it.y = p.y; it.z = p.z;
      it.q.set(q.x, q.y, q.z, q.w);
    },
    // Hands a machine's bones to the engine, already moving the way it was hit.
    addRagdoll(rig, bones, hit) {
      const bodies = [];
      const blast = hit.part === 'blast';
      const big = hit.kind === 'warden';
      rig.forEach(([parent, x, y, z, half, centre, joint], i) => {
        if (!half) { bodies.push(null); return; }
        bones[i].matrixWorld.decompose(V, Q, S);
        const k = blast ? 3.4 : i <= 2 ? 1.7 : 1.1;
        const f = hit.force * k * (big ? 0.35 : 1);
        const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(V.x, V.y, V.z).setRotation(Q)
          .setLinvel(hit.dx * f + (blast ? (Math.random() - 0.5) * 2 : 0), Math.max(0, hit.dy) * f + (blast ? 3 : 0.4), hit.dz * f + (blast ? (Math.random() - 0.5) * 2 : 0))
          .setAngvel({ x: (Math.random() - 0.5) * 4 * hit.force, y: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 4 * hit.force })
          .setLinearDamping(0.1).setAngularDamping(1.6));
        world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(...centre).setCollisionGroups(PART_G).setDensity(1).setFriction(0.9).setRestitution(0.1), body);
        bodies.push(body);
        if (parent < 0 || !bodies[parent]) return;
        // A shot to the head knocks it clean off. Explosions take arms and legs too.
        const off = (hit.part === 'head' && i === 2 && rig.length > 10 && !big) || (blast && !big && i > 1 && Math.random() < 0.4);
        if (off) { body.setLinvel({ x: hit.dx * 3 * hit.force, y: 3.2 + Math.random() * 1.5, z: hit.dz * 3 * hit.force }, true); return; }
        const a = { x, y, z };
        const b = { x: 0, y: 0, z: 0 };
        const data = joint === 'hinge' ? R.JointData.revolute(a, b, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a, b);
        if (joint === 'hinge') { const leg = i > 6; data.limitsEnabled = true; data.limits = leg ? [-2.2, 0.05] : [-0.05, 2.3]; }
        world.createImpulseJoint(data, bodies[parent], body, true);
      });
      return { bodies, rig };
    },
    removeRagdoll(r) { if (world) for (const b of r.bodies) if (b && world.bodies.contains(b.handle)) world.removeRigidBody(b); },
    readRagdoll(r, bones, sink) {
      r.bodies.forEach((b, i) => {
        if (b) {
          const p = b.translation();
          const q = b.rotation();
          bones[i].matrixWorld.compose(V.set(p.x, p.y - (sink || 0), p.z), Q.set(q.x, q.y, q.z, q.w), S.set(1, 1, 1));
        } else {
          bones[i].updateMatrix();
          bones[i].matrixWorld.multiplyMatrices(bones[r.rig[i][0]].matrixWorld, bones[i].matrix);
        }
      });
    },
    // Bullets shove whatever wreckage they pass through.
    ray(ax, ay, az, bx, by, bz, power) {
      if (!api.ready) return;
      V.set(bx - ax, by - ay, bz - az);
      const len = V.length();
      V.divideScalar(len || 1);
      const hit = world.castRay(new R.Ray({ x: ax, y: ay, z: az }, V), len, true, undefined, 0x00010006);
      const body = hit?.collider.parent();
      if (!body?.isDynamic()) return;
      const t = hit.timeOfImpact ?? hit.toi;
      const m = Math.min(body.mass() * 5, 0.09) * power;
      body.applyImpulseAtPoint({ x: V.x * m, y: V.y * m + m * 0.3, z: V.z * m }, { x: ax + V.x * t, y: ay + V.y * t, z: az + V.z * t }, true);
    },
    blast(x, y, z, radius) {
      if (!api.ready) return;
      world.forEachRigidBody((b) => {
        const p = b.translation();
        V.set(p.x - x, p.y - y + 0.4, p.z - z);
        const d = V.length();
        if (d > radius * 1.3 || !b.isDynamic()) return;
        const k = (b.mass() * 9 * (1 - d / (radius * 1.3))) / Math.max(d, 0.2);
        b.applyImpulse({ x: V.x * k, y: V.y * k + b.mass() * 2, z: V.z * k }, true);
      });
    },
    step(dt) {
      if (!api.ready) return;
      left = Math.min(left + dt, 0.05);
      while (left >= 1 / 60) { world.step(); left -= 1 / 60; }
    },
  };
  return api;
}
