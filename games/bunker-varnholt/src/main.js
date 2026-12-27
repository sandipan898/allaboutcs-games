// Starts the game, runs the clock, and connects the rules to the picture, the
// sound and the player.
import { Vector3 } from 'three';
import { STEP, DIFFICULTIES, CHECKPOINTS, WEAPONS, createMission, carryFrom, step, rankFor } from './sim/mission.js';
import { TAPES } from './sim/story.js';
import { PEOPLE } from './sim/extras.js';
import { settings, store, save, persist, track, isTouch } from './settings.js';
import { TIERS, guessTier } from './render/tiers.js';
import { createView } from './render/view.js';
import { createPhysics } from './physics.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createQuality, firstTier } from './quality.js';
import { createAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $('game');
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const DEATHS = {
  shot: ['Moth is down', 'The clockwork winds itself back up. So do you.'],
  buried: ['Buried', 'The mountain came down before you reached the lift.'],
  broadcast: ['It finished counting', 'Somewhere far away, another station switched on its lights.'],
};

let view = null;
let quality = null;
let s = null;
let mode = 'load';
let screenStack = [];
let saved = null; // what you carried into the last checkpoint
let acc = 0;
let lastT = 0;
let prev = { x: 0, y: 0, z: 0 };
let slow = 1;
let wonT = 0;
let menuT = 0;
const audio = createAudio();
const hud = createHud();
const physics = createPhysics();
const input = createInput(canvas, {
  lost: () => { if (mode === 'play') pause(); },
  pause: () => (mode === 'play' ? pause() : mode === 'pause' && resume()),
  key: onKey,
});

// ------------------------------------------------------------------ screens

function showScreen(name) {
  document.querySelectorAll('#screens section').forEach((n) => n.classList.toggle('show', n.dataset.screen === name));
  if (name === 'menu') fillMenu();
  if (name === 'tapes') fillTapes();
  const first = document.querySelector('#screens section.show .go');
  if (first && !isTouch) first.focus({ preventScroll: true });
}

function setMode(m) {
  mode = m;
  document.body.classList.remove('menu', 'play', 'pause', 'dead', 'won', 'load', 'sorry');
  document.body.classList.add(m);
  input.active = m === 'play';
  if (m !== 'play') { input.clear(); input.unlock(); }
  audio.setMode(m);
}

function fillMenu() {
  const box = $('diffs');
  box.textContent = '';
  for (const d of Object.values(DIFFICULTIES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(store.difficulty === d.id));
    b.textContent = d.name;
    b.onclick = () => { store.difficulty = d.id; save('difficulty', d.id); audio.ui(); fillMenu(); };
    box.append(b);
  }
  const c = store.checkpoint;
  const button = document.querySelector('[data-do="continue"]');
  button.hidden = !(c && c.index > 0 && CHECKPOINTS[c.index]);
  if (!button.hidden) button.textContent = `Continue: ${CHECKPOINTS[c.index].name}`;
  const r = store.records[store.difficulty];
  $('records').textContent = r ? `Best on ${DIFFICULTIES[store.difficulty].name}: ${fmt(r.time)}, rank ${r.rank}` : 'About seven minutes, start to finish.';
}

function fillTapes() {
  $('tapes').textContent = '';
  TAPES.forEach((t, i) => {
    const a = document.createElement('article');
    const has = store.tapes.includes(i);
    const b = document.createElement('b');
    b.textContent = has ? t.title : `Tape ${i + 1}`;
    const p = document.createElement('p');
    p.textContent = has ? t.text : 'Not found yet.';
    if (!has) a.className = 'gone';
    a.append(b, p);
    $('tapes').append(a);
  });
}

function fillSettings() {
  const rows = [
    ['Quality', 'quality', ['auto', 'low', 'medium', 'high', 'ultra']], ['Motion blur', 'motionBlur'],
    ['Look sensitivity', 'sens', [0.3, 2.5, 0.05]], ['Invert look', 'invert'],
    ['Auto-fire on touch', 'autoFire'], ['Aim assist', 'assist'],
    ['Screen shake', 'shake', [0, 1, 0.1]], ['Volume', 'volume', [0, 1, 0.05]], ['Music', 'music', [0, 1, 0.05]], ['Background sound', 'ambience', [0, 1, 0.05]],
    ['Show frame rate', 'stats'],
  ];
  const box = $('settings');
  box.textContent = '';
  for (const [label, key, opt] of rows) {
    const l = document.createElement('label');
    l.append(label);
    let n;
    if (!opt) { n = document.createElement('input'); n.type = 'checkbox'; n.checked = settings[key]; n.onchange = () => apply(key, n.checked); } else if (typeof opt[0] === 'string') {
      n = document.createElement('select');
      for (const o of opt) { const q = document.createElement('option'); q.value = o; q.textContent = o === 'auto' ? 'Automatic' : TIERS[o].name; n.append(q); }
      n.value = settings[key];
      n.onchange = () => apply(key, n.value);
    } else {
      n = document.createElement('input');
      n.type = 'range';
      [n.min, n.max, n.step] = opt;
      n.value = settings[key];
      n.oninput = () => apply(key, Number(n.value));
    }
    l.append(n);
    box.append(l);
  }
}

function apply(key, value) {
  settings[key] = value;
  persist();
  if (key === 'quality') quality.choose();
  view.blur = settings.motionBlur;
  audio.levels();
}

function fillHelp() {
  const rows = isTouch
    ? [['Left thumb', 'Move, push far to run'], ['Right thumb', 'Look'], ['Fire', 'Automatic when aimed, or hold the button'], ['Swap button', 'Change between your two guns'], ['Tap the ammo count', 'Reload'], ['Tap the swap message', 'Take a gun from the floor'], ['Stand next to things', 'Use them, or untie people']]
    : [['Move', 'W A S D'], ['Look and shoot', 'Mouse, left button'], ['Aim', 'Right button'], ['Run', 'Shift'], ['Jump', 'Space'], ['Reload', 'R'], ['Grenade', 'G'], ['Change gun', 'Q, wheel, 1 or 2'], ['Take a gun from the floor', 'E'], ['Pause, sound', 'Esc, M'], ['Gamepad', 'Sticks, triggers, A X Y and bumpers'], ['Use things, untie people', 'Stand next to them']];
  $('help').innerHTML = rows.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
}

function onKey(e) {
  if (e.code === 'KeyM' && !e.repeat) { audio.toggleMute(); return true; }
  if (e.code === 'F3') { settings.stats = !settings.stats; persist(); return true; }
  if (e.code === 'KeyP' && mode === 'play') { pause(); return true; }
  if ((e.code === 'KeyP' || e.code === 'Escape') && mode === 'pause') { screenStack.length > 1 ? back() : resume(); return true; }
  if (mode === 'won' && !screenStack.length && wonT > 1.5 && /^(Enter|Space|Escape)$/.test(e.code)) { wonT = OUTSIDE + 8.5; return true; }
  if (e.code === 'Escape' && screenStack.length > 1) { back(); return true; }
  if (e.code === 'Escape' && mode === 'play') { pause(); return true; }
  return false;
}

function open(name) { screenStack.push(name); showScreen(name); }
function back() { screenStack.pop(); showScreen(screenStack.at(-1) || null); }
function only(name) { screenStack = name ? [name] : []; showScreen(name); }

const ACTIONS = {
  start: () => { store.checkpoint = null; save('checkpoint', null); begin(0, null); },
  continue: () => { const c = store.checkpoint; store.difficulty = c.difficulty; begin(c.index, c.carry); },
  retry: () => begin(saved.index, saved.carry, true),
  resume: () => resume(),
  again: () => { only('menu'); toMenu(); },
  quit: () => toMenu(),
  settings: () => open('settings'), help: () => open('help'), tapes: () => open('tapes'), back: () => back(),
};
$('screens').addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  audio.start();
  audio.ui();
  ACTIONS[b.dataset.do]();
});
$('btnPause').addEventListener('click', () => pause());

function pause() {
  if (mode !== 'play') return;
  setMode('pause');
  $('pauseGoal').textContent = s.objective || '';
  only('pause');
}
function resume() { only(null); setMode('play'); input.lock(); lastT = performance.now(); }

function toMenu() {
  s = createMission({ difficulty: 'easy', checkpoint: 0 });
  s.enemies.length = 0;
  view.begin(s, physics);
  physics.reset(s.world, view.levelMeshes);
  hud.reset();
  $('fade').className = '';
  menuT = 0;
  setMode('menu');
  only('menu');
  quality.watch(true);
}

function begin(index, carry, retry = false) {
  const d = store.difficulty;
  s = createMission({ difficulty: d, checkpoint: index, seed: (Math.random() * 1e6) | 0, carry });
  if (retry && saved) s.stats.deaths = saved.deaths || 0;
  saved = { index, carry, deaths: s.stats.deaths };
  view.begin(s, physics);
  physics.reset(s.world, view.levelMeshes);
  hud.reset();
  input.yaw = s.player.yaw;
  input.pitch = 0;
  prev = { x: s.player.x, y: s.player.y, z: s.player.z };
  acc = 0;
  slow = 1;
  $('fade').className = '';
  only(null);
  setMode('play');
  input.lock();
  quality.watch(false);
  track('game-start', { difficulty: d, checkpoint: CHECKPOINTS[index].stage, tier: view.tier.id, controls: input.mode });
}

// ------------------------------------------------------------------ what happened this step

const A = new Vector3();
const B = new Vector3();

function handle(e) {
  const p = s.player;
  const { fx, gun, actors } = view;
  audio.event(e, s);
  switch (e.type) {
    case 'radio': hud.say(e.lines); break;
    case 'objective': hud.objective(e.text); break;
    case 'checkpoint': {
      const carry = carryFrom(s);
      saved = { index: e.index, carry, deaths: s.stats.deaths };
      store.checkpoint = { index: e.index, carry, difficulty: s.diff.id };
      save('checkpoint', store.checkpoint);
      hud.toast('Checkpoint', e.name);
      break;
    }
    case 'shot': {
      gun.shot(e.weapon);
      gun.muzzleAt(A);
      const { big } = WEAPONS[e.weapon];
      if (e.weapon === 'arc') {
        fx.light(0, A.x, A.y, A.z, 9, 0x6fd8ff);
        fx.glow(A.x, A.y, A.z, 0.1, 0.8, 2.6, 4, 0.02);
        fx.zap({ x: A.x, y: A.y, z: A.z }, e.rays[0]);
        view.shake(0.05);
        rumble(40, 0.2);
        break;
      }
      fx.light(0, A.x, A.y, A.z, big ? 14 : 7, 0xffb870);
      fx.glow(A.x, A.y, A.z, big ? 0.13 : 0.08, 3.2, 1.7, 0.6, 0.02);
      if (big) fx.smoke(A.x, A.y, A.z, 2, 0.08, 0.12, 0.3, 0.2, 0.9);
      e.rays.forEach((q, i) => {
        if (e.rays.length === 1 || i % 2 === 0) fx.tracer({ x: A.x, y: A.y, z: A.z }, q);
        physics.ray(p.x, p.y + 1.62, p.z, q.x, q.y, q.z, big ? 0.6 : 1);
      });
      gun.ejectAt(B);
      const c = Math.cos(p.yaw);
      const n = Math.sin(p.yaw);
      // A revolver keeps its cases until it is reloaded.
      if (e.weapon !== 'magnum') fx.casing(B.x, B.y, B.z, c * (1.4 + Math.random()), 1.6 + Math.random(), -n * (1.4 + Math.random()), big);
      view.shake(big ? 0.3 : 0.1);
      if (big) rumble(120, 0.7); else rumble(50, 0.3);
      break;
    }
    case 'impact': fx.impact(e); break;
    case 'hit':
      fx.sparks(e.x, e.y, e.z, -e.dx, 0.2, -e.dz, e.armour ? 5 : e.crit ? 20 : 11, e.crit ? 7 : 5);
      if (!e.armour) fx.smoke(e.x, e.y, e.z, 2, 0.12, 0.05, 0.4, 0.2, 0.7);
      hud.hitMark(e.killed ? 'kill' : e.crit ? 'crit' : e.armour ? 'soft' : 'body');
      break;
    case 'armour': fx.sparks(e.x, e.y, e.z, -e.dx, 0.3, -e.dz, e.shield ? 12 : 5, e.shield ? 7 : 5); if (e.shield) hud.hitMark('soft'); break;
    case 'shieldBreak':
      fx.sparks(e.x, e.y, e.z, -e.dx, 0.6, -e.dz, 34, 8);
      for (let i = 0; i < 9; i++) fx.debris('metal', e.x - e.dx * 0.5, e.y + (Math.random() - 0.5), e.z - e.dz * 0.5, 0.12 + Math.random() * 0.25, 0.03, 0.12 + Math.random() * 0.25, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5);
      view.shake(0.25);
      break;
    case 'arc': fx.zap({ x: e.fx, y: e.fy, z: e.fz }, { x: e.x, y: e.y, z: e.z }, 0.13, 0.013); fx.sparks(e.x, e.y, e.z, 0, 0.5, 0, 6, 4, 2, 7, 10); break;
    case 'heal': for (let i = 0; i < 3; i++) fx.sparks(p.x - Math.sin(p.yaw) * 0.7, p.y + 1 + Math.random() * 0.5, p.z - Math.cos(p.yaw) * 0.7, 0, 0.4, 0, 1, 1.2, 0.6, 4, 1.6); break;
    case 'personHit': fx.smoke(e.x, e.y, e.z, 3, 0.1, 0.16, 0.3, 0.3, 0.6); break;
    case 'freed': {
      const gift = { health: 'Bandages', ammo: 'Ammunition', grenades: 'Two grenades' }[e.gift];
      hud.toast(`${e.name} is free`, `${gift}. ${e.n} of ${e.of} of the crew found.`, 4);
      break;
    }
    case 'kill': {
      actors.kill(e, physics);
      const h = { warden: 1.7, tick: 0.4, drone: 0.25 }[e.kind] || 1.2;
      fx.sparks(e.x, e.y + h, e.z, -e.dx * 0.5, 0.8, -e.dz * 0.5, 26, 7);
      fx.smoke(e.x, e.y + h, e.z, 6, 0.3, 0.06, 0.9, 0.4, 1.5);
      for (let i = 0; i < 4; i++) fx.debris('metal', e.x, e.y + h, e.z, 0.04 + Math.random() * 0.07, 0.02, 0.04 + Math.random() * 0.07, e.dx * 2 + (Math.random() - 0.5) * 4, 2 + Math.random() * 2, e.dz * 2 + (Math.random() - 0.5) * 4);
      if (e.kind === 'warden') { fx.explosion(e.x, e.y + 1.6, e.z, 4); view.shake(1); slow = 0.3; }
      break;
    }
    case 'hurt':
      view.hurt(0.35 + e.dmg / 40);
      view.shake(0.25 + e.dmg / 60);
      hud.hurtFrom(Math.atan2(-(e.x - p.x), -(e.z - p.z)));
      rumble(140, 0.8);
      break;
    case 'dead': die(e.cause); break;
    case 'explosion': {
      fx.explosion(e.x, e.y, e.z, e.radius);
      physics.blast(e.x, e.y, e.z, e.radius);
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      view.shake(Math.max(0, 1 - d / 22));
      if (d < 12) rumble(260, 1);
      break;
    }
    case 'break':
      view.props.remove(e.kind, e.index);
      physics.removeFixed(e.index);
      fx.breakUp(e.kind, e.x, e.y, e.z, e.fx, e.fz);
      break;
    case 'relay': hud.toast(e.n < 3 ? `Relay ${e.n} of 3 down` : 'All relays down'); view.shake(0.5); break;
    case 'relayHit': hud.hitMark('body'); break;
    case 'enemyShot': {
      const m = actors.muzzle(e.id, A) || A.set(e.x, e.y, e.z);
      fx.light(0, m.x, m.y, m.z, 9, 0xff8038);
      fx.fire(m.x, m.y, m.z, 2, e.heavy ? 0.12 : 0.07, 0.5);
      break;
    }
    case 'land': case 'slam':
      fx.smoke(e.x, e.y + 0.1, e.z, e.type === 'slam' ? 16 : 6, e.type === 'slam' ? 0.8 : 0.4, 0.09, 0.4, e.type === 'slam' ? 3 : 1.2, 1);
      if (e.type === 'slam') view.shake(Math.max(0, 1 - Math.hypot(e.x - p.x, e.z - p.z) / 14));
      break;
    case 'hatch': fx.smoke(e.x, e.y, e.z, 5, 0.4, 0.09, -0.5, 0.5, 1); fx.chips(e.x, e.y, e.z, 0, -1, 0, 8, 0.12); break;
    case 'vent': for (let i = 0; i < 10; i++) fx.steam(e.x, e.y, e.z, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3); break;
    case 'landed': gun.landed(e.v); if (e.v > 5) view.shake(0.2); break;
    case 'door': view.shake(Math.max(0, 0.3 - Math.hypot(e.x - p.x, e.z - p.z) / 40)); break;
    case 'power': view.powerOn(); view.shake(0.4); break;
    case 'collapse': view.shake(1); break;
    case 'slabWarn': fx.chips(e.x, e.y, e.z, 0, -1, 0, 20, 0.14); fx.smoke(e.x, e.y - 0.3, e.z, 5, 0.5, 0.1, -0.8, 0.8, 1); break;
    case 'slab': {
      const i = s.slabs.findIndex((q) => q.x === e.x && q.z === e.z);
      view.slabDown(i);
      physics.addFixed(s.slabs[i].ob);
      fx.smoke(e.x, e.y + 0.3, e.z, 18, 0.9, 0.1, 0.8, 2, 1.8);
      view.shake(0.6);
      break;
    }
    case 'pickup':
      if (e.kind === 'tape') {
        if (!store.tapes.includes(e.id)) { store.tapes.push(e.id); save('tapes', store.tapes); }
        hud.toast(TAPES[e.id].title, TAPES[e.id].text, 9);
      } else hud.toast({ health: 'Patched up', ammo: 'Ammunition', grenades: 'Grenades', smg: 'Rasp submachine gun', shotgun: 'Barker shotgun', pistol: 'Stoat pistol', magnum: 'Magpie revolver', rifle: 'Longbill rifle', lmg: 'Drummer machine gun', arc: 'Halo coil' }[e.kind], { magnum: 'Six slow, heavy shots', rifle: 'Aim to use the telescope. Goes through shields', lmg: 'Eighty rounds. Slows you down', arc: 'Short reach. Jumps between machines' }[e.kind] || '', e.kind in WEAPONS ? 2.6 : 1.4);
      break;
    case 'won': win(); break;
    default: break;
  }
}

function rumble(ms, k) {
  if (settings.shake === 0) return;
  if (input.mode === 'touch' && ms > 100) navigator.vibrate?.(Math.min(60, ms * 0.3));
  if (input.mode !== 'pad') return;
  for (const g of navigator.getGamepads?.() || []) g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: k * 0.6 })?.catch?.(() => {});
}

const summary = () => ({ difficulty: s.diff.id, checkpoint: CHECKPOINTS[s.checkpoint].stage, length: Math.round(s.stats.time), kills: s.stats.kills, tier: view.tier.id });

function die(cause) {
  setMode('dead');
  saved.deaths = s.stats.deaths;
  if (saved.carry) saved.carry = { ...saved.carry, stats: { ...saved.carry.stats, deaths: s.stats.deaths } };
  const [title, text] = DEATHS[cause];
  $('deadTitle').textContent = title;
  $('deadText').textContent = text;
  setTimeout(() => { if (mode === 'dead') only('dead'); }, 900);
  track('game-over', { ...summary(), cause, score: s.stats.kills });
}

function win() {
  setMode('won');
  hud.hush();
  wonT = 0;
  $('fade').className = 'white on';
  const { rank, score, accuracy } = rankFor(s.stats, s.diff.id);
  const old = store.records[s.diff.id];
  const best = !old || s.stats.time < old.time;
  store.records[s.diff.id] = { time: Math.min(s.stats.time, old?.time ?? Infinity), rank: old && 'SABC'.indexOf(old.rank) < 'SABC'.indexOf(rank) ? old.rank : rank };
  save('records', store.records);
  store.checkpoint = null;
  save('checkpoint', null);
  const rows = [['Time', fmt(s.stats.time) + (best && old ? ' (new best)' : '')], ['Machines broken', s.stats.kills], ['Accuracy', `${Math.round(accuracy * 100)}%`], ['Times down', s.stats.deaths], ['Crew freed', `${s.freed.length} of ${PEOPLE.length}`], ['Tapes found', `${store.tapes.length} of 4`], ['Difficulty', s.diff.name]];
  $('result').innerHTML = `<div><span>Rank</span><span class="rank">${rank}</span></div>` + rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  track('game-over', { ...summary(), cause: 'won', score, rank });
}

// ------------------------------------------------------------------ the clock

const OUTSIDE = 0.7; // seconds of white before the snow
// Any press during the ending brings the results up at once.
addEventListener('pointerdown', () => { if (mode === 'won' && wonT > 1.5) wonT = Math.max(wonT, OUTSIDE + 8.5); });

function project(m) {
  // Keeps the marker on screen: things behind you slide along the edge.
  A.set(m.x, m.y, m.z).applyMatrix4(view.camera.matrixWorldInverse);
  const behind = A.z > -0.1;
  if (behind) { A.z = -0.1; A.y = -Math.abs(A.y) - 1; A.x *= 20; }
  A.applyMatrix4(view.camera.projectionMatrix);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  return { x: clamp((A.x * 0.5 + 0.5) * w, 26, w - 26), y: clamp((0.5 - A.y * 0.5) * h, h * 0.16, h * 0.7) };
}

function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - lastT;
  lastT = now;
  const dt = Math.min(0.1, Math.max(0, ms / 1000));
  quality.frame(ms);
  const pad = mode === 'play' ? null : input.padMenu();
  if (pad) padScreen(pad);
  if (document.hidden) return;

  view.fx.beginFrame();
  const p = s.player;
  if (mode === 'play') {
    slow = Math.min(1, slow + dt * 0.5);
    input.zoom = WEAPONS[p.weapon].scope ? 0.58 : 0.8;
    input.turn(s, dt);
    acc += dt * slow;
    while (acc >= STEP && mode === 'play') {
      acc -= STEP;
      prev = { x: p.x, y: p.y, z: p.z };
      step(s, STEP, input.sample(s));
      for (const e of s.events) handle(e);
      s.events.length = 0;
    }
  } else if (mode === 'dead') { step(s, dt, {}); s.events.length = 0; }

  if (mode === 'menu') {
    menuT += dt;
    view.stroll(menuT);
  } else {
    const k = Math.min(1, acc / STEP);
    const look = { x: prev.x + (p.x - prev.x) * k, y: prev.y + (p.y - prev.y) * k, z: prev.z + (p.z - prev.z) * k, yaw: input.yaw, pitch: input.pitch };
    if (Math.abs(p.y - prev.y) > 0.5) look.y = p.y;
    if (mode === 'dead') { p.fall = Math.min(1, (p.fall || 0) + dt * 1.6); look.y -= p.fall * p.fall * 1.25; p.lean = p.fall * 0.6; }
    view.aim(p, look, mode === 'pause' ? 0 : dt, settings.shake);
  }
  const live = mode === 'pause' ? 0 : dt * (mode === 'play' ? slow : 1);
  physics.step(live);
  quality.begin();
  if (mode === 'won' && wonT > OUTSIDE) view.finale(wonT - OUTSIDE);
  else view.draw(s, live);
  quality.end();
  if (mode === 'play') hud.update(s, dt, input, project);
  if (mode === 'won') {
    wonT += dt;
    hud.speak(dt);
    if (wonT > OUTSIDE) $('fade').className = 'white';
    if (wonT > OUTSIDE + 8.5 && !screenStack.length) { hud.hush(); only('won'); }
  }
  if (view.tier.id === 'low') $('lowfx').style.setProperty('--hurt', view.hurtLevel.toFixed(2));
  audio.frame(s, dt, input, mode);
  if (settings.stats || params.has('fps')) {
    if ((statT -= dt) <= 0) { statT = 0.5; $('stats').hidden = false; $('stats').textContent = quality.report() + (physics.ready ? '' : '\nphysics not loaded'); }
  } else $('stats').hidden = true;
  const low = view.tier.id === 'low';
  if (low !== wasLow) { wasLow = low; document.body.classList.toggle('low', low); }
}
let statT = 0;
let wasLow = null;

function padScreen(press) {
  const list = [...document.querySelectorAll('#screens section.show button:not([hidden]), #screens section.show input, #screens section.show select, #screens section.show a')];
  const i = list.indexOf(document.activeElement);
  if (press === 'down') list[(i + 1) % list.length]?.focus();
  else if (press === 'up') list[(Math.max(i, 0) - 1 + list.length) % list.length]?.focus();
  else if (press === 'left' || press === 'right') nudge(list[i], press === 'right' ? 1 : -1);
  else if (press === 'ok') (list[i] || list.find((q) => q.classList.contains('go')))?.click();
  else if (press === 'start' && mode === 'pause') resume();
  else if (press === 'back' && screenStack.length > 1) back();
}

// Changes a slider or a list by one step, for players with only a gamepad.
function nudge(el, by) {
  if (el?.matches('input[type=range]')) el.value = Number(el.value) + by * (el.max - el.min) / 10;
  else if (el?.matches('select')) el.selectedIndex = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + by));
  else return;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// ------------------------------------------------------------------ start

function sorry(text) { $('sorryText').textContent = text; setMode('sorry'); only('sorry'); }

async function boot() {
  only('load');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl) { sorry('The game needs WebGL 2, which this browser does not offer. Try the newest version of Chrome, Edge, Firefox or Safari.'); return; }
  const t0 = performance.now();
  const progress = (text, k) => { $('loadText').textContent = `${text}\u2026`; $('loadBar').style.transform = `scaleX(${k.toFixed(3)})`; };
  view = await createView(canvas, gl, progress, ['high', 'ultra'].includes(firstTier(guessTier(gl))));
  view.blur = settings.motionBlur;
  const t1 = performance.now();
  quality = createQuality(gl, view);
  quality.choose();
  fillSettings();
  fillHelp();
  const t2 = performance.now();
  hud.onLine((who, text) => audio.line(who, text), () => audio.talking);
  s = createMission({ difficulty: 'easy', checkpoint: 0 });
  view.begin(s, physics);
  view.fx.beginFrame();
  await view.warm(s);
  const t3 = performance.now();
  toMenu();
  quality.loaded = `load ${((t3 - t0) / 1000).toFixed(1)} s: surface shaders ${(t1 - t0).toFixed(0)}, drawing ${(t2 - t1).toFixed(0)}, scene shaders ${(t3 - t2).toFixed(0)} ms`;
  addEventListener('resize', () => view.resize());
  screen.orientation?.addEventListener?.('change', () => setTimeout(() => view.resize(), 200));
  addEventListener('pagehide', () => audio.line(null)); // a voice can outlive its page
  view.fx.onCasing = (it) => audio.event({ type: 'casing', x: it.x, y: it.y, z: it.z, big: it.sy > 0.04 }, s);
  document.addEventListener('visibilitychange', () => { audio.sleep(document.hidden); if (document.hidden && mode === 'play') pause(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); sorry('The graphics driver stopped. Reload the page to carry on from your last checkpoint.'); });
  lastT = performance.now();
  requestAnimationFrame(frame);
  physics.load().catch(() => { /* ragdolls stay off and the game plays on */ });
  // Read-only view of the game for automated captures.
  if (params.has('debug')) window.__varnholt = { begin, handle, audio, get s() { return s; }, get mode() { return mode; }, view, input, physics, quality };
}
boot().catch((e) => { console.error(e); sorry('Something went wrong while loading. Reload the page to try again.'); });
