// Keyboard and mouse, gamepad and touch, all turned into the same input the rules take.
import { aimTarget } from './sim/mission.js';
import { settings, isTouch } from './settings.js';

const $ = (id) => document.getElementById(id);
const SLOT_KEYS = { Digit1: 0, Digit2: 1, Numpad1: 0, Numpad2: 1 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createInput(canvas, on) {
  const keys = new Set();
  const NONE = { jump: false, reload: false, grenade: false, take: false, padX: false, slot: null, cycle: 0 };
  const once = { ...NONE };
  const stick = { id: null, x: 0, y: 0, ox: 0, oy: 0, sprint: false };
  const look = { id: null, x: 0, y: 0, moved: 0 };
  const touches = new Map();
  let mouseFire = false;
  let mouseAds = false;
  let padFire = false;
  let padAds = false;
  let touchFire = false;
  let touchAds = false;
  let dx = 0;
  let dy = 0;
  let padWas = [];
  let locked = false;
  let touched = false; // this run has had its first touch
  let onTarget = 0;
  let drag = false;

  const api = {
    yaw: 0, pitch: 0, mode: isTouch ? 'touch' : 'mouse', active: false, zoom: 1, target: null,
    setMode(m) {
      if (api.mode === m) return;
      api.mode = m;
      document.body.classList.toggle('touch', m === 'touch');
    },
    lock() {
      if (api.mode === 'touch' || document.pointerLockElement === canvas) return;
      try {
        // Raw movement skips the system's mouse acceleration where the browser allows it.
        const p = canvas.requestPointerLock({ unadjustedMovement: true });
        p?.catch?.(() => canvas.requestPointerLock()?.catch?.(() => {}));
      } catch { /* dragging with the mouse still works */ }
    },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
    clear() {
      keys.clear();
      mouseFire = mouseAds = touchFire = touchAds = drag = false;
      stick.id = look.id = null;
      stick.x = stick.y = 0;
      touches.clear();
      touched = false;
      Object.assign(once, NONE);
      document.querySelectorAll('#touch .on').forEach((b) => b.classList.remove('on'));
      dropStick();
    },
    // Once per drawn frame: turn the view.
    turn(s, dt) {
      readPad(dt);
      const p = s.player;
      const touchy = api.mode === 'touch';
      const pad = api.mode === 'pad';
      let k = settings.sens * (1 - (1 - api.zoom) * 1.6 * p.ads);
      api.target = null;
      if ((touchy || pad) && settings.assist) {
        // Aim assist: slow down near a target and lean toward it a little.
        const t = aimTarget(s, 0.2, api.yaw, api.pitch, 32);
        api.target = t;
        if (t) {
          const close = 1 - t.angle / 0.2;
          k *= 1 - 0.45 * close;
          const busy = dx || dy || stick.x || stick.y || touchFire || padFire || Math.hypot(p.vx || 0, p.vz || 0) > 0.5;
          if (busy) {
            const pull = Math.min(1, dt * (1.4 + 3.2 * close));
            api.yaw += wrap(t.yaw - api.yaw) * pull;
            api.pitch += (t.pitch - api.pitch) * pull;
          }
        }
      }
      api.yaw = wrap(api.yaw - dx * k);
      api.pitch = Math.max(-1.45, Math.min(1.45, api.pitch - dy * k * (settings.invert ? -1 : 1)));
      dx = dy = 0;
    },
    // Once per step of the rules. Single presses are handed over exactly once.
    sample(s) {
      const k = (...c) => c.some((q) => keys.has(q));
      let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
      let mz = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
      mx += stick.x + pad.x;
      mz += stick.y + pad.y;
      const touchy = api.mode === 'touch';
      const magnet = !settings.assist ? 0 : touchy ? 0.055 : api.mode === 'pad' ? 0.045 : 0.011;
      let auto = false;
      if (touchy && settings.autoFire) {
        const { weapon } = s.player;
        const t = aimTarget(s, weapon === 'shotgun' ? 0.09 : 0.05, api.yaw, api.pitch, { shotgun: 9, arc: 22 }[weapon] || 30);
        // Wait for a steady aim, so it feels like your shot and never fires before you have moved.
        onTarget = t && touched ? onTarget + 1 : 0;
        auto = onTarget > 14 && !(t.ref.type === 'warden' && t.ref.open < 0.35);
      }
      const input = {
        mx, mz, yaw: api.yaw, pitch: api.pitch, magnet,
        fire: mouseFire || padFire || touchFire || auto || keys.has('Enter'),
        ads: mouseAds || padAds || touchAds,
        sprint: k('ShiftLeft', 'ShiftRight') || stick.sprint || pad.sprint,
        jump: once.jump || keys.has('Space'), reload: once.reload || (once.padX && !s.offer), grenade: once.grenade, take: once.take || once.padX, slot: once.slot, cycle: once.cycle,
      };
      Object.assign(once, NONE);
      return input;
    },
  };

  // --- keyboard
  addEventListener('keydown', (e) => {
    if (e.target.matches?.('input, select')) return;
    if (on.key(e)) { e.preventDefault(); return; }
    if (!api.active) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Space|Tab|Digit|Key|Shift)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    api.setMode('mouse');
    keys.add(e.code);
    if (e.code === 'KeyR') once.reload = true;
    if (e.code === 'KeyG') once.grenade = true;
    if (e.code === 'KeyQ') once.cycle = 1;
    if (e.code === 'KeyE') once.take = true;
    if (e.code in SLOT_KEYS) once.slot = SLOT_KEYS[e.code];
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { api.clear(); on.lost(); });

  // --- mouse
  document.addEventListener('pointerlockchange', () => {
    const was = locked;
    locked = document.pointerLockElement === canvas;
    if (was && !locked && api.active) on.lost();
  });
  canvas.addEventListener('mousedown', (e) => {
    if (!api.active) return;
    api.setMode('mouse');
    if (!locked) { api.lock(); drag = true; }
    if (e.button === 0) mouseFire = true;
    if (e.button === 2) mouseAds = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAds = false; drag = false; });
  addEventListener('mousemove', (e) => {
    if (!api.active || api.mode === 'touch' || (!locked && !drag)) return;
    // Some browsers report one huge jump when the pointer is first captured.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    dx += e.movementX * 0.0022;
    dy += e.movementY * 0.0022;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (api.active) once.cycle = e.deltaY > 0 ? 1 : -1; }, { passive: true });

  // --- touch
  const base = $('stick');
  const knob = base.firstElementChild;
  function dropStick() { base.style.cssText = ''; knob.style.transform = ''; base.classList.remove('run'); stick.sprint = false; }
  const press = {
    tFire: (d) => { touchFire = d; },
    tAds: (d, b) => { if (d) { touchAds = !touchAds; } b.classList.toggle('on', touchAds); },
    tNade: (d) => { if (d) once.grenade = true; },
    tJump: (d) => { if (d) once.jump = true; },
    tSwap: (d) => { if (d) once.cycle = 1; },
  };
  const start = (e) => {
    if (!api.active || e.pointerType === 'mouse') return;
    e.preventDefault();
    touched = true;
    api.setMode('touch');
    const button = e.target.closest?.('#touch button');
    if (button) {
      press[button.id](true, button);
      if (button.id !== 'tAds') button.classList.add('on');
      touches.set(e.pointerId, button);
      // The fire button also aims, so one thumb can do both.
      if (look.id === null && (button.id === 'tFire' || button.id === 'tAds')) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
      return;
    }
    if (e.target.closest?.('#ammo')) { once.reload = true; return; }
    if (e.target.closest?.('#use.offer')) { once.take = true; return; }
    if (e.clientX < innerWidth * 0.45 && stick.id === null) {
      Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
      base.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;bottom:auto`;
    } else if (look.id === null || !touches.has(look.id)) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
  };
  const move = (e) => {
    if (e.pointerId === stick.id) {
      let x = e.clientX - stick.ox;
      let y = e.clientY - stick.oy;
      const d = Math.hypot(x, y);
      const max = 50;
      if (d > max) { x *= max / d; y *= max / d; }
      const dead = 7;
      const m = d < dead ? 0 : Math.min(1, (d - dead) / (max - dead));
      stick.x = d ? (x / Math.hypot(x, y)) * m : 0;
      stick.y = d ? (-y / Math.hypot(x, y)) * m : 0;
      stick.sprint = d > max * 1.25 && stick.y > 0.75;
      base.classList.toggle('run', stick.sprint);
      knob.style.transform = `translate(${x}px, ${y}px)`;
    } else if (e.pointerId === look.id) {
      const x = e.clientX - look.x;
      const y = e.clientY - look.y;
      look.x = e.clientX;
      look.y = e.clientY;
      // Fast swipes turn further than slow ones, so a thumb can both aim and spin round.
      const fast = 1 + Math.min(1.2, Math.hypot(x, y) / 26);
      dx += x * 0.0046 * fast;
      dy += y * 0.0038 * fast;
    }
  };
  const end = (e) => {
    const b = touches.get(e.pointerId);
    if (b) { touches.delete(e.pointerId); press[b.id](false, b); if (b.id !== 'tAds') b.classList.remove('on'); }
    if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; dropStick(); }
    if (e.pointerId === look.id) look.id = null;
  };
  addEventListener('pointerdown', start, { passive: false });
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // --- gamepad (standard layout)
  const pad = { x: 0, y: 0, sprint: false };
  let padSprint = false;
  function readPad(dt) {
    const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.connected && q.mapping === 'standard');
    if (!g) { pad.x = pad.y = 0; padFire = padAds = false; return; }
    const curve = (v) => { const a = Math.abs(v); return a < 0.14 ? 0 : Math.sign(v) * ((a - 0.14) / 0.86); };
    pad.x = curve(g.axes[0]);
    pad.y = -curve(g.axes[1]);
    const lx = curve(g.axes[2]);
    const ly = curve(g.axes[3]);
    const down = g.buttons.map((b) => b.pressed || b.value > 0.4);
    const hit = (i) => down[i] && !padWas[i];
    if (lx || ly || pad.x || pad.y || down.some(Boolean)) api.setMode('pad');
    dx += lx * Math.abs(lx) * 3.4 * dt;
    dy += ly * Math.abs(ly) * 2.2 * dt;
    padFire = down[7];
    padAds = down[6];
    if (hit(0)) once.jump = true;
    if (hit(2)) once.padX = true;
    if (hit(3) || hit(5)) once.cycle = 1;
    if (hit(4) || hit(1)) once.grenade = true;
    if (hit(10)) padSprint = !padSprint;
    if (pad.y < 0.4) padSprint = false;
    pad.sprint = padSprint;
    if (hit(9)) on.pause();
    padWas = down;
  }
  api.padMenu = () => {
    const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.connected && q.mapping === 'standard');
    if (!g) return null;
    const down = g.buttons.map((b) => b.pressed);
    const hit = (i) => down[i] && !padWas[i];
    const r = hit(0) ? 'ok' : hit(9) ? 'start' : hit(1) ? 'back' : hit(12) ? 'up' : hit(13) ? 'down' : hit(14) ? 'left' : hit(15) ? 'right' : null;
    padWas = down;
    if (r) api.setMode('pad');
    return r;
  };
  document.body.classList.toggle('touch', isTouch);
  return api;
}
