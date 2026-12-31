import {
  W, H, MID, WALL, R, MUG_R, BAND_Y, STEP, BOTS, BUZZER, COUNTDOWN, PUCKS, PROBLEMS, STAGES,
  createMatch, step, grab, drag, release, pullOf, local, countOn, normalizeProfile, recordMatch,
  createHost, hostReceive, hostStep, hostSnapshot, createGuest, guestMove, guestMessage, guestStep, guestReceive,
} from './sim.mjs';

const PROFILE_KEY = 'slingPuck.profile';
const SETTINGS_KEY = 'slingPuck.settings';
const COLORS = ['#22d3ff', '#ff5cb3'];
// Line icons on a 24 by 24 grid.
const ICONS = {
  replyall: 'M9 6L4 11l5 5M14 6l-5 5 5 5M10 11h5a5 5 0 0 1 5 5v2',
  monday: 'M5 6h14v13H5zM5 10.5h14M9 3.5v4M15 3.5v4',
  timesheet: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M12 7.5v5l3.5 2',
  appraisal: 'M5 4v15h15M8.5 8l4 3.5 2-1.5 4.5 5.5',
  email: 'M4 7h16v11H4zM4 8l8 6 8-6',
  printer: 'M7 9V4h10v5M7 16H4V9h16v7h-3M7 14h10v6H7z',
  weekend: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5 5l14 14',
  oneonone: 'M5.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M13.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M3.5 18c0-5 9-5 9 0M11.5 18c0-5 9-5 9 0',
  mute: 'M9 6.5a3 3 0 0 1 6 0V11a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16',
  pizza: 'M4 7.5c5-3 11-3 16 0L12 21zM9.5 10.5v.1M14 11v.1M12 15v.1',
  circle: 'M18.5 14a7 7 0 1 1-1-6.5M18.5 3.5v4.5H14',
  fun: 'M7 8.5a5 5.5 0 1 0 10 0a5 5.5 0 1 0 -10 0M12 14c-2.5 2.5 2.5 4 0 7',
  deploy: 'M4.5 14.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0M14 10.5l3-3M16 5.5l3 3M20.5 4v.1',
  legacy: 'M5 5h11l3 3v11H5zM8 5v5h7V5M8 19v-5h8v5',
  scope: 'M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6',
  client: 'M6 5v7a6 6 0 0 0 12 0V5h-4v7a2 2 0 0 1-4 0V5zM6 8.5h4M14 8.5h4',
  call: 'M7 4l3 4-2 2.5c1 2.5 3 4.5 5.5 5.5L16 14l4 3c-1 3-3 3.5-5 3C9 18.5 5.5 15 4 9c-.5-2 1-4.5 3-5z',
};
const PASS_LINES = ['Not my job!', 'Looping you in!', 'Over to you!', 'All yours!', 'Can you own this?', 'Per my last email!', 'You got this!', 'Adding you here!'];
// Splits a name into two balanced lines when it has a space.
const LABELS = Object.fromEntries(Object.entries(PROBLEMS).map(([id, p]) => {
  const words = p.name.split(' ');
  let best = [p.name];
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (Math.max(...pair.map((s) => s.length)) < Math.max(...best.map((s) => s.length))) best = pair;
  }
  return [id, best];
}));
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Umami custom events. The tracker is injected at build time and may be blocked, so never rely on it.
function track(name, data) {
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      window.umami.track(name, Object.assign({ game: 'sling-puck' }, data));
    }
  } catch (e) { /* analytics must never break the game */ }
}
function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
}

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const profile = normalizeProfile(load(PROFILE_KEY));
const settings = Object.assign({ muted: false }, load(SETTINGS_KEY) || {});
// Seconds in a round, chosen on the menu.
const TIME = { min: 30, max: 180, step: 15 };
if (!(settings.roundTime >= TIME.min && settings.roundTime <= TIME.max && settings.roundTime % TIME.step === 0)) settings.roundTime = BUZZER;
const asTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

let screen = 'menu';
let mode = 'demo';
let match = null;
let clock = 0;
let shake = 0;
let combo = { n: 0, at: -9 };
let played = profile.games;
const pointers = new Map();
const sparks = [];
const notes = [null, null]; // the message each player sees on the divider
const popups = [null, null];
const trails = new Map();
const twang = [{ at: -9, x: 50, power: 0 }, { at: -9, x: 50, power: 0 }];
const pulse = [-9, -9];
const mugHits = [];
const blasts = [];
let stuckWith = [];
let lastLine = -1;

// ---------- Sound: everything is synthesised ----------

const audio = { ctx: null, noise: null, lastHit: 0 };
function initAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio.ctx = new AC();
  audio.noise = audio.ctx.createBuffer(1, audio.ctx.sampleRate * 0.2, audio.ctx.sampleRate);
  const data = audio.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}
function tone(freq, dur, type = 'sine', vol = 0.15, to = freq, delay = 0) {
  const ac = audio.ctx;
  if (!ac || settings.muted) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur);
}
function knock(freq, vol) {
  const ac = audio.ctx;
  if (!ac || settings.muted || ac.currentTime - audio.lastHit < 0.02) return;
  audio.lastHit = ac.currentTime;
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  src.buffer = audio.noise;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 3;
  gain.gain.setValueAtTime(vol, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.07);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start();
  src.stop(ac.currentTime + 0.08);
}
function buzz(pattern) {
  if (!settings.muted && navigator.vibrate) navigator.vibrate(pattern);
}

// ---------- Match events: sound, sparks and words ----------

function burst(x, y, color, n, speed) {
  if (reduceMotion) return;
  for (let i = 0; i < n && sparks.length < 160; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
  }
}
// Sheets of paper that tumble out of anything dramatic.
function papers(x, y, n, speed) {
  if (reduceMotion) return;
  for (let i = 0; i < n && sparks.length < 160; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.6);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.6, color: '#f4f1ff', paper: true, turn: a, spin: (Math.random() - 0.5) * 14 });
  }
}
// Messages run along the divider, so they never cover the table. The second half shows when
// playing alone; two players on one phone get one side of the divider each.
function say(seat, text, more = '', color = '#ffffff') {
  if (human(seat)) notes[seat] = { text, more, color, at: clock };
}
// Words that pop up in the open space by the gap when a problem is passed on, one at a time per player.
function popup(seat, text, color) {
  if (human(seat)) popups[seat] = { seat, text, color, size: Math.min(9, 160 / text.length), at: clock };
}
const human = (seat) => mode !== 'demo' && !match.bots[seat] && (mode !== 'online' || seat === 0);

function handle(e) {
  const quiet = mode === 'demo';
  if (e.type === 'sling') {
    twang[e.seat] = { at: clock, x: local(e.seat, e.x, e.y).x, power: e.power };
    if (quiet) return;
    tone(150 + e.power * 130, 0.16, 'triangle', 0.22, 70);
    if (human(e.seat)) {
      buzz(8 + Math.round(e.power * 10));
      if (!profile.learned) { profile.learned = true; save(PROFILE_KEY, profile); }
    }
  } else if (e.type === 'hit' || e.type === 'wall' || e.type === 'post') {
    const loud = Math.min(1, e.force / 260);
    burst(e.x, e.y, e.type === 'hit' ? '#ffffff' : '#a79cff', Math.round(loud * 7), 60 * loud);
    if (quiet) return;
    knock(e.type === 'hit' ? 1900 : 700, 0.12 + loud * 0.5);
    if (e.type === 'post' && e.force > 90) say(e.seat, 'So close!', '', '#ffd34d');
  } else if (e.type === 'mug') {
    mugHits[e.i] = clock;
    burst(e.x, e.y, '#c98b52', 8, 70);
    if (!quiet) { tone(1500, 0.12, 'sine', 0.12, 1250); knock(3000, 0.2); }
  } else if (e.type === 'blast') {
    blasts.push({ x: e.x, y: e.y, at: clock });
    burst(e.x, e.y, '#ffb020', 26, 130);
    papers(e.x, e.y, 14, 90);
    if (quiet) return;
    shake = reduceMotion ? 0 : 0.9;
    tone(130, 0.5, 'sawtooth', 0.2, 32);
    knock(260, 0.9);
    buzz([40, 30, 70]);
    say(e.seat, 'Production', 'is down!', '#ffd34d');
  } else if (e.type === 'through') {
    pulse[0] = pulse[1] = clock;
    burst(e.x, MID, COLORS[e.seat], 12, 90);
    papers(e.x, MID, 5, 60);
    if (quiet) return;
    popup(1 - e.seat, PROBLEMS[e.kind].name, '#ffffff');
    say(1 - e.seat, PROBLEMS[e.kind].quip);
    if (human(e.seat)) {
      combo = { n: clock - combo.at < 2.5 && combo.seat === e.seat ? combo.n + 1 : 1, at: clock, seat: e.seat };
      const f = 440 * Math.pow(2, Math.min(9, (PUCKS - e.left) * 1.5 + combo.n) / 12);
      tone(f, 0.18, 'sine', 0.24);
      tone(f * 1.5, 0.26, 'sine', 0.16, f * 1.5, 0.06);
      buzz(18);
      lastLine = (lastLine + 1 + Math.floor(Math.random() * (PASS_LINES.length - 1))) % PASS_LINES.length;
      const line = PASS_LINES[lastLine] + (combo.n > 1 ? ' x' + combo.n : '');
      popup(e.seat, e.left === 1 ? 'Last one!' : line, e.left === 1 ? '#ffd34d' : COLORS[e.seat]);
    } else tone(260, 0.2, 'sawtooth', 0.07, 150);
  } else if (quiet) {
    return;
  } else if (e.type === 'count') tone(330, 0.12, 'square', 0.08);
  else if (e.type === 'go') { tone(660, 0.3, 'square', 0.09); buzz(20); }
  else if (e.type === 'tick') { tone(880, 0.07, 'square', 0.08); buzz(10); }
  else if (e.type === 'widen') for (const seat of [0, 1]) say(seat, 'Gap opening', 'Hurry up');
  else if (e.type === 'sudden') { for (const seat of [0, 1]) say(seat, 'Next one wins', 'Sudden death', '#ffd34d'); tone(520, 0.4, 'sawtooth', 0.1, 260); }
  else if (e.type === 'round') {
    shake = reduceMotion ? 0 : 1;
    stuckWith = match.pucks.filter((p) => p.side !== e.winner).map((p) => p.kind);
    if (human(e.winner)) {
      papers(50, local(e.winner, 0, 125).y, 24, 120);
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.18, f, i * 0.08));
      buzz([30, 40, 60]);
      for (let i = 0; i < 5; i++) burst(15 + i * 17, local(e.winner, 0, 125).y, i % 2 ? '#ffd34d' : COLORS[e.winner], 14, 110);
    } else { tone(300, 0.5, 'triangle', 0.16, 110); buzz(80); }
  } else if (e.type === 'over') finish();
}

// ---------- Screens ----------

function show(name) {
  screen = name;
  $('overlay').classList.toggle('show', name !== 'play');
  for (const el of document.querySelectorAll('[data-screen]')) el.classList.toggle('hidden', el.dataset.screen !== name);
}
function reset(nextMode, bots, given = null) {
  mode = nextMode;
  // Each match opens on the next table, so short matches still see all of them.
  match = given || createMatch({ seed: (Math.random() * 2 ** 31) | 0, bots, stage: played % STAGES.length, limit: settings.roundTime });
  pointers.clear();
  trails.clear();
  popups.fill(null);
  sparks.length = blasts.length = mugHits.length = 0;
  notes.fill(null);
}
function menu() {
  closeRoom();
  reset('demo', ['normal', 'normal']);
  $('diffPicker').innerHTML = Object.entries(BOTS).map(([id, b]) =>
    `<button type="button" class="diff-btn${id === profile.difficulty ? ' on' : ''}" data-diff="${id}" aria-pressed="${id === profile.difficulty}"><b>${b.who}</b><small>${b.label} · ${profile.wins[id]} won</small></button>`).join('');
  const bits = [];
  if (profile.fastest) bits.push(`Fastest clear ${profile.fastest.toFixed(1)}s`);
  if (profile.bestStreak > 1) bits.push(`Best streak ${profile.bestStreak}`);
  $('menuStats').textContent = bits.join(' · ');
  show('menu');
}
function start(nextMode) {
  initAudio();
  if (mode !== 'demo') played++;
  reset(nextMode, [null, nextMode === 'bot' ? profile.difficulty : null]);
  $('nameA').textContent = nextMode === 'bot' ? 'You' : 'P1';
  $('nameB').textContent = nextMode === 'bot' ? BOTS[profile.difficulty].who : 'P2';
  show('play');
  track('game-start', { mode: nextMode, difficulty: nextMode === 'bot' ? profile.difficulty : 'none' });
}
function finish() {
  const [a, b] = match.score;
  const left = stuckWith.length;
  let record = false;
  if (mode === 'bot') {
    const res = recordMatch(profile, match, profile.difficulty);
    save(PROFILE_KEY, profile);
    record = res.newFastest;
    $('overTitle').textContent = res.won ? `You win ${a}–${b}` : `You lose ${a}–${b}`;
    $('overNote').textContent = res.won
      ? (profile.streak > 1 ? `${profile.streak} wins in a row.` : match.roundTime < match.limit ? 'Inbox zero. Go home early.' : 'Won at the buzzer.')
      : (left <= 2 ? `So close: only ${left} problem${left === 1 ? '' : 's'} left.` : 'Looks like overtime.');
  } else if (mode === 'online') {
    $('overTitle').textContent = match.winner === 0 ? `You win ${a}–${b}` : `You lose ${a}–${b}`;
    $('overNote').textContent = match.winner === 0 ? 'Officially someone else\'s problem.' : 'Send them back in a rematch.';
  } else {
    $('overTitle').textContent = match.winner === 0 ? 'Player 1 wins' : 'Player 2 wins';
    $('overNote').textContent = `${Math.max(a, b)}–${Math.min(a, b)}`;
  }
  const solo = mode !== 'duo';
  const rival = mode === 'bot' ? BOTS[profile.difficulty].who : solo ? 'Your friend' : 'Player 2';
  const loser = match.winner === 0 ? `${rival} is` : solo ? 'You are' : 'Player 1 is';
  $('stuckTitle').textContent = `${loser} stuck with`;
  const shown = [...new Set(stuckWith)].slice(0, 4);
  $('stuck').innerHTML = shown.map((k) => `<span><img src="${icon(k, 1 - match.winner)}" alt="" />${PROBLEMS[k].name}</span>`).join('');
  $('record').classList.toggle('hidden', !record);
  const accuracy = (s) => (match.shots[s] ? Math.min(100, Math.round((match.through[s] / match.shots[s]) * 100)) + '%' : '–');
  const best = match.fastest[0];
  const cells = solo
    ? [['Fastest clear', Number.isFinite(best) ? best.toFixed(1) + 's' : '–'], ['Shots', match.shots[0]], ['On target', accuracy(0)]]
    : [['P1 on target', accuracy(0)], ['Time', Math.round(match.time) + 's'], ['P2 on target', accuracy(1)]];
  $('results').innerHTML = cells.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
  show('over');
  rematchButton();
  track('game-over', {
    mode, difficulty: mode === 'bot' ? profile.difficulty : 'none', cause: match.winner === 0 ? 'win' : 'loss',
    score: `${a}-${b}`, length: Math.round(match.time),
  });
}
function pause(on) {
  if (mode === 'online') {
    if (screen !== 'play' && screen !== 'paused') return;
    if (on) letGo();
    net.mine = on;
    send({ t: 'pause', on });
    showOnline();
  } else if (on && screen === 'play') {
    letGo();
    $('pausedTitle').textContent = 'Paused';
    $('pausedNote').textContent = '';
    $('btnResume').hidden = false;
    show('paused');
  } else if (!on && screen === 'paused') show('play');
}
function letGo() {
  for (const f of pointers.values()) put(f.seat, true);
  pointers.clear();
}
function setTime(by) {
  settings.roundTime = Math.max(TIME.min, Math.min(TIME.max, settings.roundTime + by * TIME.step));
  save(SETTINGS_KEY, settings);
  for (const el of document.querySelectorAll('[data-time-value]')) el.textContent = asTime(settings.roundTime);
  for (const el of document.querySelectorAll('[data-time]')) el.disabled = settings.roundTime === (el.dataset.time > 0 ? TIME.max : TIME.min);
}
function mute(on) {
  settings.muted = on;
  save(SETTINGS_KEY, settings);
  $('btnMute').setAttribute('aria-pressed', String(on));
}

document.addEventListener('click', (e) => {
  const diff = e.target.closest('[data-diff]');
  if (diff) { profile.difficulty = diff.dataset.diff; save(PROFILE_KEY, profile); menu(); return; }
  const time = e.target.closest('[data-time]');
  if (time) { setTime(Number(time.dataset.time)); return; }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'bot' || action === 'duo') start(action);
  else if (action === 'again') again();
  else if (action === 'online') lobby(false);
  else if (action === 'create') openRoom('host', newCode());
  else if (action === 'invite') invite();
  else if (action === 'resume') pause(false);
  else if (action === 'menu') menu();
});
$('btnPause').addEventListener('click', () => pause(screen === 'play'));
$('btnMute').addEventListener('click', () => mute(!settings.muted));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'm') mute(!settings.muted);
  else if (k === 'p' || k === 'escape') pause(screen === 'play');
  else if (k === 'enter' && !e.target.closest('button, a')) {
    if (screen === 'menu') start('bot');
    else if (screen === 'over') again();
    else if (screen === 'paused') pause(false);
  }
});

// ---------- Online: two players, each on their own device ----------
//
// Trystero introduces the two browsers through public relays; after that everything goes straight
// between them over WebRTC. Whoever created the room runs the match, see "Online" in sim.mjs.

const VERSION = 2; // raise when the messages change, so an old tab is told to refresh
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes
const asCode = (text) => {
  const code = String(text || '').trim().toUpperCase();
  return code.length === 5 && [...code].every((c) => LETTERS.includes(c)) ? code : '';
};
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
const invited = asCode(new URLSearchParams(location.search).get('room'));
const inviteLink = () => `${location.origin}${location.pathname}?room=${net.code}`;
const SHARE = !!navigator.share && window.matchMedia('(any-pointer: coarse)').matches;
// Lets a player who dropped out take their seat back.
const me = Math.random().toString(36).slice(2);
let net = null;

function loadLibrary() {
  if (window.Trystero) return Promise.resolve();
  return new Promise((done, failed) => {
    const el = document.createElement('script');
    el.src = 'trystero.min.js';
    el.onload = done;
    el.onerror = () => { el.remove(); failed(new Error('not loaded')); };
    document.head.append(el);
  });
}
function send(msg, target = net?.peer) {
  if (net?.action && target) net.action.send(msg, { target }).catch(() => { /* the friend is gone; the silence check deals with it */ });
}
// Create or join a room. Someone who followed an invite link only needs to tap Join.
function lobby(byLink) {
  $('onlineTitle').textContent = byLink ? 'Your friend is waiting' : 'Play a friend';
  $('btnCreate').hidden = byLink;
  $('hostTime').classList.toggle('hidden', byLink);
  $('btnJoin').className = byLink ? 'btn primary' : 'btn ghost';
  $('joinNote').textContent = '';
  show('online');
}
async function openRoom(role, code) {
  initAudio();
  closeRoom();
  const n = net = {
    role, code, room: null, action: null, peer: null, friend: null, host: null, guest: null, game: 0,
    mine: false, theirs: false, gone: '', again: false, friendAgain: false, opened: performance.now(), heard: 0, wait: 0,
  };
  $('roomCode').textContent = code;
  $('btnInvite').hidden = role === 'guest';
  $('btnInvite').textContent = SHARE ? 'Invite a friend' : 'Copy invite link';
  const note = (text) => { if (net === n) $('roomNote').textContent = text; };
  note(role === 'host' ? 'Send this code to a friend. The game starts when they join.' : 'Looking for your friend…');
  show('room');
  if (!window.RTCPeerConnection || !crypto.subtle) { note('Online play needs a secure (https) page and an up-to-date browser.'); return; }
  try {
    await loadLibrary();
    if (net !== n) return;
    n.room = window.Trystero.joinRoom({ appId: 'games.allaboutcs.dev/sling-puck', identity: 'none' }, code);
  } catch (e) { note('Could not go online. Check your connection and try again.'); return; }
  n.action = n.room.makeAction('m');
  n.action.onMessage((msg, { peerId }) => { if (net === n && msg && typeof msg === 'object') receive(msg, peerId); });
  n.room.onPeerJoin(({ peerId }) => { if (net === n) hello(peerId); });
  n.room.onPeerLeave(({ peerId }) => {
    if (net !== n || peerId !== n.peer) return;
    n.peer = null;
    n.gone = n.gone || 'lost';
    showOnline();
  });
  n.room.onError((e) => {
    if (n.peer) return;
    if (e.code === 'peer-connect-failed') note('Your networks would not connect directly. Try again with both of you on Wi-Fi.');
    else if (e.code === 'relay-failed') note('Could not go online. Check your connection and try again.');
  });
}
function closeRoom() {
  if (!net) return;
  if (location.search) history.replaceState(null, '', location.pathname);
  const { room, action, peer } = net;
  net = null;
  if (!room) return;
  const bye = peer ? action.send({ t: 'bye' }, { target: peer }).catch(() => {}) : Promise.resolve();
  bye.then(() => room.leave()).catch(() => {});
}
function hello(peer) {
  if (net.role === 'guest' && !net.peer) send({ t: 'hello', v: VERSION, me }, peer);
}
function receive(msg, peer) {
  const n = net;
  if (n.role === 'host' && msg.t === 'hello') {
    if (msg.v !== VERSION) { send({ t: 'old' }, peer); return; }
    const same = msg.me === n.friend;
    if (n.peer && !same) { send({ t: 'full' }, peer); return; }
    if (n.peer === peer) return;
    n.peer = peer;
    n.friend = msg.me;
    n.heard = performance.now();
    n.gone = '';
    n.theirs = false;
    send({ t: 'hi' });
    if (same && n.host && match.phase !== 'over') {
      // Back after a dropped connection: carry on where the match stopped.
      release(match, 1, true);
      Object.assign(n.host, { inbox: [], ack: 0 });
      send({ t: 'pause', on: n.mine });
      send({ t: 's', n: n.game, s: hostSnapshot(n.host) });
      showOnline();
    } else hostMatch();
    return;
  }
  if (n.role === 'guest' && !n.peer) {
    if (msg.t === 'hi') Object.assign(n, { peer, game: 0, gone: '', theirs: false, heard: performance.now() });
    else if (msg.t === 'full' || msg.t === 'old') {
      closeRoom();
      $('joinNote').textContent = msg.t === 'full' ? 'That room already has two players.' : 'One of you has an older version. Refresh both pages.';
      show('online');
    }
    return;
  }
  if (peer !== n.peer) return;
  n.heard = performance.now();
  if (n.gone === 'quiet') { n.gone = ''; showOnline(); }
  if (msg.t === 's' && n.role === 'guest') {
    if (msg.n !== n.game) {
      const guest = createGuest();
      if (!guestReceive(guest, msg.s)) return;
      n.guest = guest;
      n.game = msg.n;
      beginOnline(guest.m);
      send({ t: 'pause', on: n.mine });
      return;
    }
    for (const e of guestReceive(n.guest, msg.s) || []) handle(e);
  } else if (msg.t === 'i' && n.host) {
    if (msg.n === n.game) hostReceive(n.host, msg);
  } else if (msg.t === 'pause') {
    n.theirs = msg.on === true;
    showOnline();
  } else if (msg.t === 'again') {
    n.friendAgain = true;
    if (n.role === 'host' && n.again) hostMatch();
    else rematchButton();
  } else if (msg.t === 'bye') {
    n.peer = null;
    n.gone = 'left';
    showOnline();
  }
}
function hostMatch() {
  if (mode === 'online') played++;
  net.host = createHost(createMatch({ seed: (Math.random() * 2 ** 31) | 0, bots: [null, null], stage: played % STAGES.length, limit: settings.roundTime }));
  net.game++;
  beginOnline(net.host.m);
  send({ t: 'pause', on: net.mine });
  send({ t: 's', n: net.game, s: hostSnapshot(net.host) });
}
function beginOnline(m) {
  reset('online', null, m);
  // The player may be in another app, sending the code. Wait for them.
  Object.assign(net, { again: false, friendAgain: false, mine: document.hidden });
  owed = 0;
  $('nameA').textContent = 'You';
  $('nameB').textContent = 'Friend';
  screen = 'play';
  showOnline();
  track('game-start', { mode: 'online', difficulty: 'none' });
}
// Play, or why the match is on hold.
function showOnline() {
  const n = net;
  if (mode !== 'online') return;
  if (screen === 'over') { rematchButton(); return; }
  const held = n.gone || n.mine || n.theirs;
  if (!held) { show('play'); return; }
  if (screen === 'play') letGo();
  const [title, note] = n.gone === 'left' ? ['Your friend left', `They can come back with code ${n.code}.`]
    : n.gone ? ['Connection lost', `Waiting for your friend to come back. Room ${n.code}.`]
      : n.mine ? (match.time < 0.2 ? ['Your friend is here', 'Ready when you are.'] : ['Paused', 'Your friend is waiting.'])
        : ['Your friend paused', 'Back in a moment.'];
  $('pausedTitle').textContent = title;
  $('pausedNote').textContent = note;
  $('btnResume').hidden = !!n.gone || !n.mine;
  show('paused');
}
function again() {
  if (mode !== 'online') { start(mode); return; }
  if (net.gone || net.again) return;
  net.again = true;
  send({ t: 'again' });
  if (net.role === 'host' && net.friendAgain) hostMatch();
  else rematchButton();
}
function rematchButton() {
  const n = mode === 'online' ? net : null;
  $('btnAgain').disabled = !!n && (!!n.gone || n.again);
  $('btnAgain').textContent = n?.again && !n.gone ? 'Waiting…' : 'Rematch';
  if (n?.gone) $('overNote').textContent = n.gone === 'left' ? 'Your friend left.' : 'Your friend lost connection.';
  else if (n?.friendAgain) $('overNote').textContent = 'Your friend wants a rematch!';
}
async function invite() {
  const url = inviteLink();
  if (SHARE) {
    try { await navigator.share({ title: 'Sling Puck', text: `I have a few office problems for you. Join my Sling Puck room ${net.code}:`, url }); } catch (e) { /* closed without sharing */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    $('btnInvite').textContent = 'Link copied';
  } catch (e) { window.prompt('Copy this invite link', url); }
}
// Sends this side of the match, about 20 to 25 times a second and at once when something happens.
function sync(dt) {
  const n = net;
  if (mode !== 'online' || !n.peer) return;
  n.wait -= dt;
  if (n.host) {
    if (n.host.told.length || (screen === 'play' && n.wait <= 0)) {
      send({ t: 's', n: n.game, s: hostSnapshot(n.host) });
      n.wait = 0.05;
    }
  } else if (n.guest && (n.guest.unsent.some((i) => i[2] !== 'drag') || (screen === 'play' && n.wait <= 0))) {
    send({ t: 'i', n: n.game, ...guestMessage(n.guest) });
    n.wait = 0.04;
  }
}
setInterval(() => {
  const n = net;
  if (!n?.room) return;
  const now = performance.now();
  if (n.peer) {
    send({ t: 'beat' });
    if (!n.gone && now - n.heard > 6000) { n.gone = 'quiet'; showOnline(); }
  } else if (n.role === 'guest') {
    for (const peer of Object.keys(n.room.getPeers())) hello(peer);
    if (screen === 'room' && now - n.opened > 15000 && $('roomNote').textContent.startsWith('Looking')) $('roomNote').textContent = 'Still looking. Check the code, and ask your friend to keep the game open.';
  }
}, 1000);
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = asCode($('joinCode').value);
  if (code) { $('joinNote').textContent = ''; $('joinCode').blur(); openRoom('guest', code); } else $('joinNote').textContent = 'Room codes are 5 letters and numbers, like K7MPX.';
});

// ---------- Pointers: each finger drives the half it landed on ----------

const view = { w: 1, h: 1, s: 1, ox: 0, oy: 0, dpr: 1 };
function toBoard(e) {
  const box = canvas.getBoundingClientRect();
  return { x: (e.clientX - box.left - view.ox) / view.s, y: (e.clientY - box.top - view.oy) / view.s };
}
canvas.addEventListener('pointerdown', (e) => {
  if (screen !== 'play' || e.button > 0) return;
  const at = toBoard(e);
  const seat = mode === 'duo' && at.y < MID ? 1 : 0;
  const p = grab(match, seat, at.x, at.y);
  if (!p) return;
  if (net?.guest) guestMove(net.guest, 'grab', p.id);
  // Keep the puck where it was under the finger, so grabbing never makes it jump.
  pointers.set(e.pointerId, { seat, dx: p.x - at.x, dy: p.y - at.y });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* the finger already lifted */ }
  if (audio.ctx) knock(2600, 0.12);
});
canvas.addEventListener('pointermove', (e) => {
  const f = pointers.get(e.pointerId);
  if (!f) return;
  const at = toBoard(e);
  const x = Math.max(-W, Math.min(2 * W, at.x + f.dx));
  const y = Math.max(-H, Math.min(2 * H, at.y + f.dy));
  if (net?.guest) guestMove(net.guest, 'drag', Math.round(x * 100) / 100, Math.round(y * 100) / 100);
  else drag(match, f.seat, x, y);
});
function put(seat, cancel) {
  if (net?.guest) guestMove(net.guest, cancel ? 'cancel' : 'release');
  else release(match, seat, cancel);
}
function lift(e, cancel = false) {
  const f = pointers.get(e.pointerId);
  if (!f) return;
  pointers.delete(e.pointerId);
  put(f.seat, cancel);
}
canvas.addEventListener('pointerup', (e) => lift(e));
canvas.addEventListener('pointercancel', (e) => lift(e, true));

// ---------- Drawing ----------

const table = document.createElement('canvas');
const discs = new Map();

function resize() {
  const box = $('wrap').getBoundingClientRect();
  view.w = box.width;
  view.h = box.height;
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.s = Math.min(view.w / (W + 3), view.h / (H + 3));
  view.ox = (view.w - W * view.s) / 2;
  view.oy = (view.h - H * view.s) / 2;
  canvas.width = Math.round(view.w * view.dpr);
  canvas.height = Math.round(view.h * view.dpr);
  paintTable();
  discs.clear();
}
function paintTable() {
  const k = view.s * view.dpr;
  table.width = Math.ceil((W + 5) * k);
  table.height = Math.ceil((H + 5) * k);
  const c = table.getContext('2d');
  c.scale(k, k);
  c.translate(2.5, 2.5);
  c.fillStyle = '#2b2170';
  c.beginPath();
  c.roundRect(-2.5, -2.5, W + 5, H + 5, 6);
  c.fill();
  c.save();
  c.beginPath();
  c.roundRect(0, 0, W, H, 4);
  c.clip();
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a1040');
  g.addColorStop(0.5, '#120e34');
  g.addColorStop(1, '#0a2f4a');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,0.06)';
  c.lineWidth = 0.6;
  for (const r of [16, 30]) { c.beginPath(); c.arc(W / 2, MID, r, 0, Math.PI * 2); c.stroke(); }
  for (let seat = 0; seat < 2; seat++) {
    c.save();
    if (seat === 1) { c.translate(W, H); c.rotate(Math.PI); }
    paintDesk(c, seat);
    c.restore();
  }
  // The strip behind each band.
  c.fillStyle = 'rgba(0,0,0,0.22)';
  c.fillRect(0, BAND_Y, W, H - BAND_Y);
  c.fillRect(0, 0, W, H - BAND_Y);
  c.restore();
}
// Faint office clutter, drawn under everything that moves.
function paintDesk(c, seat) {
  const tilt = (x, y, a, fn) => { c.save(); c.translate(x, y); c.rotate(a); fn(); c.restore(); };
  c.lineCap = 'round';
  tilt(50, 170, 0, () => {
    c.fillStyle = 'rgba(255,255,255,0.05)';
    c.beginPath(); c.roundRect(-25, -8, 50, 17, 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.08)';
    for (let r = 0; r < 3; r++) for (let i = 0; i < 11; i++) c.fillRect(-22.5 + i * 4.1, -6 + r * 4, 3.2, 3);
    c.fillRect(-12, 6, 24, 2);
  });
  tilt(90, 131, 0.12, () => {
    c.fillStyle = 'rgba(255,211,77,0.3)';
    c.fillRect(-7, -7, 14, 14);
    c.fillStyle = 'rgba(255,255,255,0.65)';
    c.font = '800 4px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('ASAP', 0, 1.5);
  });
  tilt(10, 132, -0.16, () => {
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(-7, -9.5, 14, 19);
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.lineWidth = 0.7;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-5, -6 + i * 2.6); c.lineTo(i === 5 ? 0 : 5, -6 + i * 2.6); c.stroke(); }
  });
  tilt(88, 104, 0.7, () => {
    c.strokeStyle = COLORS[seat];
    c.globalAlpha = 0.28;
    c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-8, 0); c.lineTo(7, 0); c.stroke();
    c.globalAlpha = 1;
  });
  c.strokeStyle = 'rgba(201,139,82,0.22)';
  c.lineWidth = 1;
  c.beginPath(); c.arc(34, 133, 5.5, 0.4, Math.PI * 1.9); c.stroke();
}
function disc(kind, seat) {
  const key = kind + seat;
  if (!discs.has(key)) {
    const d = document.createElement('canvas');
    paintDisc(d, kind, seat, view.s * view.dpr * 1.25);
    discs.set(key, d);
  }
  return discs.get(key);
}
function icon(kind, seat) {
  const d = document.createElement('canvas');
  paintDisc(d, kind, seat, 7);
  return d.toDataURL();
}
function paintDisc(d, kind, seat, k) {
  const size = R * 2.3;
  d.width = d.height = Math.ceil(size * k);
  const c = d.getContext('2d');
  c.scale(k, k);
  c.translate(size / 2, size / 2);
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.beginPath(); c.arc(0, 0.5, R, 0, Math.PI * 2); c.fill();
  c.fillStyle = COLORS[seat];
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(10,8,40,0.82)';
  c.beginPath(); c.arc(0, 0, R * 0.78, 0, Math.PI * 2); c.fill();
  // A gold rim marks the problems with a trick up their sleeve.
  const special = !!PROBLEMS[kind].trait;
  c.strokeStyle = special ? '#ffd34d' : 'rgba(255,255,255,0.75)';
  c.lineWidth = special ? 0.8 : 0.55;
  c.beginPath(); c.arc(0, 0, R * (special ? 0.93 : 0.89), special ? 0 : Math.PI * 1.1, special ? Math.PI * 2 : Math.PI * 1.75); c.stroke();
  c.scale(R / 16.5, R / 16.5);
  c.translate(-12, -12);
  c.strokeStyle = '#ffffff';
  c.lineWidth = 2;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D(ICONS[kind]));
}
// Runs fn with that seat's own side at the bottom.
function asSeat(seat, fn) {
  ctx.save();
  if (seat === 1) { ctx.translate(W, H); ctx.rotate(Math.PI); }
  fn();
  ctx.restore();
}
function word(text, x, y, size, color, alpha = 1, edge = 0) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `900 ${size}px Inter, "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (edge) {
    ctx.strokeStyle = 'rgba(8,6,32,0.9)';
    ctx.lineWidth = edge;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

function drawFurniture() {
  for (const s of match.spills) {
    ctx.fillStyle = 'rgba(122,74,38,0.62)';
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = s.r * (0.93 + Math.sin(a * 3 + s.x) * 0.07 + Math.sin(a * 5 + clock * 0.8) * 0.02);
      ctx.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,170,0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.66, 3.5, 4.8); ctx.stroke();
  }
  match.mugs.forEach((mug, i) => {
    const t = clock - (mugHits[i] ?? -9);
    const wob = t < 0.4 ? Math.sin(t * 40) * (1 - t / 0.4) : 0;
    ctx.save();
    ctx.translate(mug.x, mug.y);
    ctx.rotate(wob * 0.25 + (mug.y < MID ? Math.PI : 0));
    ctx.scale(1 + wob * 0.09, 1 - wob * 0.09);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(0.5, 0.9, MUG_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#efeaff';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(MUG_R + 0.7, 0, 1.8, -1.9, 1.9); ctx.stroke();
    ctx.fillStyle = '#efeaff';
    ctx.beginPath(); ctx.arc(0, 0, MUG_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b3f20';
    ctx.beginPath(); ctx.arc(0, 0, MUG_R * 0.76, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,180,0.55)';
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.arc(0, 0, MUG_R * 0.48, clock, clock + 1.6); ctx.stroke();
    ctx.restore();
    if (reduceMotion) return;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.6;
    for (let s = 0; s < 2; s++) {
      const rise = (clock * 0.45 + s * 0.5 + i * 0.2) % 1;
      ctx.globalAlpha = Math.sin(rise * Math.PI) * 0.28;
      const x = mug.x - 1.4 + s * 2.8 + Math.sin(rise * 6 + s) * 0.8;
      ctx.beginPath(); ctx.moveTo(x, mug.y - rise * 7); ctx.quadraticCurveTo(x + 1.2, mug.y - rise * 7 - 1.6, x, mug.y - rise * 7 - 3.2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}
// The cubicle wall, with a gap that some rounds move.
// Drawn under the pucks and their names, so they never hide what you are aiming at.
const POPUP_TIME = 1.3;
function drawPopups() {
  for (const p of popups) {
    if (!p) continue;
    const t = (clock - p.at) / POPUP_TIME;
    if (t >= 1) continue;
    const pop = reduceMotion ? 1 : 1 + 0.35 * Math.max(0, 1 - t / 0.15);
    asSeat(p.seat, () => word(p.text, W / 2, MID + 26 - (reduceMotion ? 0 : t * 5), p.size * pop, p.color, Math.min(1, (1 - t) * 2.5), p.size * 0.2));
  }
}

const NOTE_TIME = 1.8;
function drawWall() {
  const left = match.gapX - match.gap / 2;
  const right = match.gapX + match.gap / 2;
  const moving = match.stage.sway > 0;
  const fresh = notes.map((n) => (n && clock - n.at < NOTE_TIME ? n : null));
  const plain = !fresh[0] && !fresh[1];
  for (const [x, w] of [[0, left], [right, W - right]]) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x, MID - WALL / 2 + 0.8, w, WALL);
    ctx.fillStyle = '#6c5ce0';
    ctx.fillRect(x, MID - WALL / 2, w, WALL);
    ctx.fillStyle = '#8f82f2';
    ctx.fillRect(x, MID - WALL / 2, w, 1);
    ctx.fillStyle = 'rgba(20,14,70,0.35)';
    for (let i = 1; plain && i < w / 11; i++) ctx.fillRect(x === 0 ? left - i * 11 : right + i * 11, MID - WALL / 2 + 1, 0.6, WALL - 1);
  }
  ctx.fillStyle = moving ? '#ff6b4a' : '#c9c1ff';
  ctx.fillRect(left - 1.8, MID - WALL / 2 - 0.6, 1.8, WALL + 1.2);
  ctx.fillRect(right, MID - WALL / 2 - 0.6, 1.8, WALL + 1.2);
  if (moving && plain) {
    word('DEAD', left - 9, MID + 0.3, 3.6, '#ffffff', 0.9);
    word('LINE', right + 9, MID + 0.3, 3.6, '#ffffff', 0.9);
  }
  fresh.forEach((n, seat) => {
    if (!n) return;
    const age = clock - n.at;
    const alpha = Math.min(1, age / 0.12, (NOTE_TIME - age) / 0.3);
    // Each half is centred on its stretch of divider, and dropped if it could not be read there.
    const half = (text, from, to) => {
      const size = Math.min(3.8, (to - from - 4) / (text.length * 0.6));
      if (text && size * view.s >= 9) word(text, (from + to) / 2, MID + 0.4, size, n.color, alpha);
    };
    const a = seat ? W - right : left;
    const b = seat ? W - left : right;
    asSeat(seat, () => {
      half(n.text, 0, a - 1.8);
      if (mode !== 'duo') half(n.more, b + 1.8, W);
    });
  });
}
function drawPuck(p) {
  const trait = PROBLEMS[p.kind];
  if (trait.pulls && !reduceMotion) {
    const t = (clock * 0.8) % 1;
    ctx.strokeStyle = COLORS[p.side];
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = t * 0.4;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 14 * (1 - t), 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const size = p.r * 2.3 * (p.held ? 1.2 : 1);
  const buzzing = trait.slide && !p.held && !reduceMotion && clock % 1.6 < 0.35 ? Math.sin(clock * 70) * 0.14 : 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  // Problems sit upright for whoever has to read them.
  ctx.rotate((p.side === 1 && mode === 'duo' ? Math.PI : 0) + p.a + buzzing);
  ctx.drawImage(disc(p.kind, p.side), -size / 2, -size / 2, size, size);
  ctx.restore();
  if (p.armed) {
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5 + Math.sin(clock * 40) * 0.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 1.4, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
// Names sit under slow pucks, or above or beside them if that covers another puck or name.
// They fade while a puck is flying, when nobody could read them. Never smaller than 12 screen pixels.
function drawLabels() {
  const size = Math.max(3.3, 12 / view.s);
  const taken = [];
  const hits = (b, t) => Math.abs(t.x - b.x) < t.w + b.w && Math.abs(t.y - b.y) < t.h + b.h;
  const discs = match.pucks.map((p) => ({ x: p.x, y: p.y, w: p.r * 0.8, h: p.r * 0.8 }));
  for (const p of [...match.pucks].sort((a, b) => b.held - a.held || a.id - b.id)) {
    const calm = p.held ? 1 : 1 - Math.min(1, Math.hypot(p.vx, p.vy) / 60);
    if (calm <= 0) continue;
    const seat = p.side === 1 && mode === 'duo' ? 1 : 0;
    const at = local(seat, p.x, p.y);
    const lines = LABELS[p.kind];
    // A held puck is under a finger, so its name goes above and grows.
    const lifted = p.held && human(p.side);
    const text = lifted ? 5 : size;
    const row = text * 1.05;
    const half = Math.max(...lines.map((l) => l.length)) * text * 0.29;
    const tall = (lines.length * row) / 2;
    const inX = (x) => Math.max(half + 1, Math.min(W - half - 1, x));
    const above = [inX(at.x), at.y - p.r - (lifted ? 4 : 0.9) - tall];
    const side = p.r + 1 + half;
    const spots = lifted ? [above] : [[inX(at.x), at.y + p.r + 0.9 + tall], above, [inX(at.x + side), at.y], [inX(at.x - side), at.y]];
    const boxes = spots.map(([x, y]) => ({ ...local(seat, x, y), w: half, h: tall, at: [x, y] }));
    const open = boxes.filter((b) => !taken.some((t) => hits(b, t)));
    const box = lifted ? boxes[0] : open.find((b) => !discs.some((d) => hits(b, d)));
    if (!box) continue;
    taken.push(box);
    const [x, y] = box.at;
    asSeat(seat, () => lines.forEach((line, i) => word(line, x, y + (i - (lines.length - 1) / 2) * row, text, '#ffffff', calm, text * 0.28)));
  }
}
// A face per player: calm with a clear desk, sweating under a full one.
function drawFace(id, seat) {
  const c = $(id).getContext('2d');
  const n = countOn(match, seat);
  const mood = Math.max(-1, Math.min(1, (PUCKS - 0.5 - n) / (PUCKS - 1.5)));
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 32, 32);
  const jitter = mood < -0.5 && !reduceMotion ? Math.sin(clock * 45) * 0.7 : 0;
  c.translate(16 + jitter, 16);
  c.fillStyle = COLORS[seat];
  c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
  c.fillStyle = c.strokeStyle = '#10092e';
  c.lineWidth = 2;
  c.lineCap = 'round';
  const blink = (clock + seat * 1.7) % 3.4 < 0.12 ? 0.15 : 1;
  for (const x of [-4.6, 4.6]) { c.beginPath(); c.ellipse(x, -2.5, 1.7, (mood < -0.5 ? 2.8 : 2) * blink, 0, 0, Math.PI * 2); c.fill(); }
  c.beginPath();
  if (mood < -0.7) c.ellipse(0, 6, 3, 2.6, 0, 0, Math.PI * 2);
  else { c.moveTo(-5, 5.5 - mood * 1.5); c.quadraticCurveTo(0, 5.5 + mood * 5, 5, 5.5 - mood * 1.5); }
  c.stroke();
  if (mood < -0.2) {
    c.fillStyle = '#ffffff';
    const drip = reduceMotion ? 0 : (clock * 1.2) % 1;
    c.beginPath(); c.ellipse(10, -6 + drip * 8, 1.6, 2.4, 0, 0, Math.PI * 2); c.fill();
  }
}

function drawBand(seat) {
  const pull = pullOf(match, seat);
  ctx.strokeStyle = COLORS[seat];
  ctx.lineWidth = 1.3;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, BAND_Y);
  if (pull) {
    const p = match.held[seat];
    const at = local(seat, p.x, p.y);
    ctx.arc(at.x, at.y, p.r + 0.5, Math.PI * 0.9, Math.PI * 0.1, true);
    ctx.lineTo(W, BAND_Y);
    ctx.stroke();
    // Aim line: longer and hotter with more power.
    const n = pull.len || 1;
    const reach = 14 + pull.power * 34;
    ctx.fillStyle = pull.power > 0.85 ? '#ffd34d' : '#ffffff';
    for (let d = R + 3; d < R + reach; d += 4) {
      ctx.globalAlpha = 0.75 * (1 - (d - R) / (reach + 4));
      ctx.beginPath();
      ctx.arc(at.x + (pull.dx / n) * d, at.y + (pull.dy / n) * d, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }
  const t = clock - twang[seat].at;
  const wave = t < 0.5 ? Math.cos(t * 70) * (1 - t / 0.5) * 7 * twang[seat].power : 0;
  ctx.quadraticCurveTo(twang[seat].x, BAND_Y + wave * 2, W, BAND_Y);
  ctx.stroke();
}

function draw() {
  const k = view.s * view.dpr;
  const jolt = shake * shake * 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, view.ox * view.dpr + (Math.random() - 0.5) * jolt * k, view.oy * view.dpr + (Math.random() - 0.5) * jolt * k);
  ctx.drawImage(table, -2.5, -2.5, W + 5, H + 5);

  // How many pucks each side still has, big enough to read without looking away.
  for (let seat = 0; seat < 2; seat++) {
    const n = countOn(match, seat);
    const beat = Math.max(0, 1 - (clock - pulse[seat]) / 0.4);
    asSeat(seat === 1 && mode === 'duo' ? 1 : 0, () => {
      const y = seat === 0 || mode === 'duo' ? MID + 30 : MID - 30;
      word(String(n), W / 2, y, 34 + beat * 8, COLORS[seat], n === 1 ? 0.3 + Math.sin(clock * 8) * 0.12 : 0.13 + beat * 0.2);
    });
  }

  drawFurniture();
  drawPopups();
  drawWall();

  for (const p of match.pucks) {
    const trail = trails.get(p.id);
    if (!trail || trail.length < 2) continue;
    ctx.strokeStyle = COLORS[p.side];
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      ctx.globalAlpha = (i / trail.length) * 0.35;
      ctx.lineWidth = R * 1.5 * (i / trail.length);
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (const p of match.pucks) drawPuck(p);
  for (let seat = 0; seat < 2; seat++) asSeat(seat, () => drawBand(seat));
  drawLabels();
  for (const b of blasts) {
    const t = (clock - b.at) / 0.45;
    if (t > 1) continue;
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 5 * (1 - t) + 0.5;
    ctx.beginPath(); ctx.arc(b.x, b.y, 4 + 28 * Math.sqrt(t), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff3cf';
    ctx.globalAlpha = Math.max(0, 0.7 - t * 2);
    ctx.beginPath(); ctx.arc(b.x, b.y, 14, 0, Math.PI * 2); ctx.fill();
  }

  for (const s of sparks) {
    ctx.globalAlpha = Math.min(1, s.life);
    ctx.fillStyle = s.color;
    if (s.paper) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.turn + s.life * s.spin);
      ctx.fillRect(-1.5, -2, 3, 4 * Math.abs(Math.cos(s.life * s.spin * 0.7)) + 0.4);
      ctx.restore();
    } else ctx.fillRect(s.x - 0.6, s.y - 0.6, 1.2, 1.2);
  }
  ctx.globalAlpha = 1;
  if (mode === 'demo') return;
  const seats = mode === 'duo' ? [0, 1] : [0];
  for (const seat of seats) {
    asSeat(seat, () => {
      if (match.phase === 'countdown') {
        const beat = (match.phaseTime / COUNTDOWN) * 3;
        word(String(3 - Math.min(2, Math.floor(beat))), W / 2, MID + 30, 40 - (beat % 1) * 12, '#ffffff', 1 - (beat % 1) * 0.6);
        word(match.stage.name, W / 2, MID + 12, 7, '#ffd34d');
      } else if (match.phase === 'round') {
        const won = match.roundWinner === seat;
        word(won ? 'NOT YOUR PROBLEM' : 'YOUR PROBLEM NOW', W / 2, MID + 30, 8.4, won ? '#ffd34d' : '#ffffff');
      }
      if (!profile.learned && match.phase !== 'round' && !match.held[seat]) {
        word('Drag a problem below the line,', W / 2, BAND_Y + 14, 5, '#ffffff', 0.9);
        word('aim at the gap, let go', W / 2, BAND_Y + 21, 5, '#ffffff', 0.9);
      }
    });
  }
}

function hud() {
  const live = mode !== 'demo';
  drawFace('faceA', 0);
  drawFace('faceB', 1);
  $('scoreA').textContent = live ? match.score[0] : 0;
  $('scoreB').textContent = live ? match.score[1] : 0;
  const left = Math.max(0, Math.ceil(live ? match.limit - match.roundTime : settings.roundTime));
  $('clock').textContent = left > 0 ? asTime(left) : 'Next!';
  $('clock').classList.toggle('hot', left <= 10);
}

let last = performance.now();
let owed = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  if (screen === 'play' || mode === 'demo') {
    owed += dt * (net?.guest ? net.guest.rate : 1);
    while (owed >= STEP) {
      owed -= STEP;
      let events;
      if (net?.host) events = hostStep(net.host);
      else if (net?.guest) events = guestStep(net.guest);
      else { step(match); events = match.events.splice(0); }
      for (const e of events) handle(e);
      if (screen !== 'play' && mode !== 'demo') { owed = 0; break; }
    }
    if (mode === 'demo' && match.phase === 'over') reset('demo', ['normal', 'normal']);
    for (const p of match.pucks) {
      const trail = trails.get(p.id) || [];
      if (Math.hypot(p.vx, p.vy) > 70 && !p.held) trail.push({ x: p.x, y: p.y });
      else trail.shift();
      if (trail.length > 9) trail.shift();
      trails.set(p.id, trail);
    }
  }
  shake = Math.max(0, shake - dt * 2.5);
  for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94; s.life -= dt * 2; }
  while (blasts.length && clock - blasts[0].at > 0.5) blasts.shift();
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
  if (net) sync(dt);
  // A corrected puck glides to its real place instead of jumping there.
  const glide = net?.guest && mode === 'online' ? match.pucks : [];
  for (const p of glide) {
    p.ox = (p.ox || 0) * Math.exp(-12 * dt);
    p.oy = (p.oy || 0) * Math.exp(-12 * dt);
    p.x += p.ox;
    p.y += p.oy;
  }
  draw();
  for (const p of glide) { p.x -= p.ox; p.y -= p.oy; }
  hud();
  requestAnimationFrame(frame);
}

$('legend').innerHTML = Object.keys(PROBLEMS).filter((k) => PROBLEMS[k].trait)
  .map((k) => `<li><img src="${icon(k, 0)}" alt="" /><span><b>${PROBLEMS[k].name}</b> ${PROBLEMS[k].trait}</span></li>`).join('');
new ResizeObserver(resize).observe($('wrap'));
resize();
mute(settings.muted);
setTime(0);
menu();
if (invited) { $('joinCode').value = invited; lobby(true); }
requestAnimationFrame(frame);
