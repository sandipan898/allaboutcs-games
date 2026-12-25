// Plays the mission through the same inputs a person has: turning at a limited
// rate, walking, aiming and firing. The checks use it to prove the mission can be
// finished, and the capture scripts turn its choices into real key presses.
import { EYE, living, aimTarget } from './mission.js';
import { flowField, flowDir, canSee } from './world.js';

export function createAutopilot({ turn = 4.5, react = 0.25, error = 0.02, use = {} } = {}) {
  const field = { cell: '', data: null };
  let seen = null;
  let seenT = 0;
  let strafe = 1;
  let strafeT = 0;
  let noise = 0;
  let nadeT = 4;

  return function pilot(s, dt) {
    const p = s.player;
    const input = { mx: 0, mz: 0, yaw: p.yaw, pitch: p.pitch, fire: false, ads: false, sprint: false, grenade: false, magnet: use.magnet ?? 0.01 };
    let target = null;
    let bestD = Infinity;
    for (const e of living(s)) {
      if (e.state === 'drop') continue;
      const h = e.type === 'tick' ? 0.42 : e.type === 'warden' ? 1.78 : 1.25;
      const d = Math.hypot(e.x - p.x, e.z - p.z) - (e.state === 'aim' || e.state === 'lunge' ? 3 : 0);
      if (d < bestD && canSee(s.world, p.x, p.y + EYE, p.z, e.x, e.y + h, e.z)) {
        bestD = d;
        target = { ref: e, x: e.x, y: e.y + h, z: e.z, dist: Math.hypot(e.x - p.x, e.z - p.z) };
      }
    }
    if (!target && s.stage === 'relays') {
      const r = aimTarget(s, 3.2, p.yaw, p.pitch, 13);
      if (r && r.part === 'relay') target = { ref: r.ref, x: r.x, y: r.y, z: r.z, dist: r.dist, still: true };
    }
    if (target?.ref !== seen) { seen = target?.ref || null; seenT = 0; }
    seenT += dt;
    noise = Math.sin(s.t * 2.7 + (seen ? s.stats.kills : 0)) * error;
    nadeT -= dt;

    const goal = s.marker || (living(s)[0] ? { x: living(s)[0].x, z: living(s)[0].z } : null);
    const hurry = s.stage === 'escape';
    let lookYaw = null;
    let lookPitch = 0;
    if (target) {
      lookYaw = Math.atan2(-(target.x - p.x), -(target.z - p.z)) + noise;
      lookPitch = Math.atan2(target.y - p.y - EYE, Math.hypot(target.x - p.x, target.z - p.z));
      strafeT -= dt;
      if (strafeT <= 0) { strafeT = 0.9; strafe = -strafe; }
    }
    // Look for the nearest item worth a detour when nothing is shooting.
    let spot = goal;
    if (!target && !hurry) {
      let near = 7;
      for (const q of s.pickups) {
        if (q.taken || Math.abs(q.y - p.y) > 1.8) continue;
        const want = q.kind === 'smg' || q.kind === 'shotgun' || q.kind === 'tape' || (q.kind === 'health' && p.hp < 80) || (q.kind === 'ammo' && p.owned.smg && p.res.smg < 120) || (q.kind === 'grenades' && p.grenades < 3);
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (want && d < near && canSee(s.world, p.x, p.y + EYE, p.z, q.x, q.y + 0.2, q.z)) { near = d; spot = q; }
      }
    }
    let wx = 0;
    let wz = 0;
    if (spot && (!target || hurry || target.still)) {
      const key = `${Math.floor(spot.x)},${Math.floor(spot.z)},${s.world.navVersion}`;
      if (field.cell !== key) { field.cell = key; field.data = flowField(s.world, spot.x, spot.z, field.data || undefined); }
      const dir = flowDir(field.data, s.world, p.x, p.z);
      const near = Math.hypot(spot.x - p.x, spot.z - p.z);
      if (dir) { wx = dir.x; wz = dir.z; } else if (near > 0.2) { wx = (spot.x - p.x) / near; wz = (spot.z - p.z) / near; }
      if (target?.still) { wx = 0; wz = 0; }
      if (lookYaw === null) lookYaw = Math.atan2(-wx, -wz);
      input.sprint = !target;
      // Wait for a steam jet to close.
      for (const j of s.steam) if (hurry && j.on && Math.abs(p.x - j.x) < 3 && p.z < j.z && j.z - p.z < 2.4 && j.z - p.z > 0.6) { wx = 0; wz = 0; }
    } else if (target) {
      const e = target.ref;
      const dx = (target.x - p.x) / target.dist;
      const dz = (target.z - p.z) / target.dist;
      const back = e.type === 'tick' && target.dist < 4 ? -1 : e.type === 'warden' && target.dist < 7 ? -1 : target.dist > 14 ? 0.7 : 0;
      wx = dx * back - dz * strafe * 0.8;
      wz = dz * back + dx * strafe * 0.8;
    }
    if (lookYaw !== null) {
      let d = lookYaw - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      input.yaw = p.yaw + Math.max(-turn * dt, Math.min(turn * dt, d * Math.min(1, dt * 14)));
      input.pitch = p.pitch + Math.max(-turn * dt, Math.min(turn * dt, (lookPitch - p.pitch) * Math.min(1, dt * 14)));
      if (target && seenT > react && Math.abs(d) < 0.05 + 0.25 / target.dist) {
        const boss = target.ref.type === 'warden';
        input.fire = !boss || target.ref.open > 0.35 || p.mag[p.weapon] > 20;
        input.ads = target.dist > 7;
      }
    }
    if (target && p.grenades > 0 && nadeT <= 0 && !hurry && target.dist > 6.5 && target.dist < 13 && (target.ref.type === 'warden' || living(s).length > 2)) {
      input.grenade = true;
      nadeT = 7;
    }
    if (p.owned.shotgun && target && target.dist < 6 && (p.mag.shotgun > 0)) input.weapon = 'shotgun';
    else if (p.owned.smg && p.mag.smg + p.res.smg > 0) input.weapon = 'smg';
    else input.weapon = 'pistol';
    if (!target && p.mag[p.weapon] < 12 && p.weapon !== 'pistol') input.reload = true;
    const sin = Math.sin(input.yaw);
    const cos = Math.cos(input.yaw);
    input.mx = wx * cos - wz * sin;
    input.mz = -wx * sin - wz * cos;
    return input;
  };
}
