// Every sound is made here from noise and oscillators, so nothing is downloaded.
import { settings } from './settings.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export function createAudio(makeContext = () => new (window.AudioContext || window.webkitAudioContext)()) {
  let c = null;
  let out; let sfx; let hall; let music; let talk; let noise; let brown;
  let mode = 'load';
  let muted = false;
  let state = null;
  let voices = 0;
  let beat = 0;
  let nextBeat = 0;
  let heat = 0;
  let hum = null;
  let dripT = 3;
  let tickT = 0;
  let heartT = 0;
  let talkUntil = 0;

  function build() {
    c = makeContext();
    out = c.createGain();
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14; limit.knee.value = 10; limit.ratio.value = 9; limit.attack.value = 0.002; limit.release.value = 0.16;
    out.connect(limit).connect(c.destination);
    const bus = (g) => { const n = c.createGain(); n.gain.value = g; n.connect(out); return n; };
    sfx = bus(1);
    music = bus(0);
    talk = bus(0.5);

    const len = c.sampleRate * 2;
    noise = c.createBuffer(1, len, c.sampleRate);
    brown = c.createBuffer(1, len, c.sampleRate);
    const w = noise.getChannelData(0);
    const b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }

    // A concrete corridor: a few hard early echoes, then a dark tail.
    const room = c.createBuffer(2, c.sampleRate * 1.5, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = room.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / c.sampleRate;
        low += ((Math.random() * 2 - 1) - low) * (0.5 * Math.exp(-t * 2.5) + 0.06);
        d[i] = low * Math.exp(-t * 4.6) * (t < 0.012 ? 0 : 1);
      }
      for (const [t, g] of [[0.017, 0.7], [0.029, 0.5], [0.043, 0.4]]) d[Math.floor((t + ch * 0.003) * c.sampleRate)] += g;
    }
    hall = c.createConvolver();
    hall.buffer = room;
    const wet = c.createGain();
    wet.gain.value = 0.55;
    hall.connect(wet).connect(sfx);

    // The station's breath: a low rumble, and a mains hum that follows the power.
    hum = { air: c.createGain(), mains: c.createGain(), alarm: c.createGain() };
    const air = loop(brown, 0.6);
    const f = filter('lowpass', 240);
    air.connect(f).connect(hum.air).connect(sfx);
    for (const [hz, g] of [[50, 0.5], [100, 0.3], [150, 0.09]]) { const o = osc('sine', hz); const q = c.createGain(); q.gain.value = g; o.connect(q).connect(hum.mains); o.start(); }
    hum.mains.connect(sfx);
    const siren = osc('sawtooth', 330);
    const wob = osc('sine', 0.42);
    const depth = c.createGain();
    depth.gain.value = 110;
    wob.connect(depth).connect(siren.frequency);
    siren.connect(filter('bandpass', 700, 1.2)).connect(hum.alarm);
    hum.alarm.connect(sfx);
    hum.alarm.connect(hall);
    siren.start(); wob.start();
    hum.air.gain.value = 0.025;
    hum.mains.gain.value = hum.alarm.gain.value = 0;
    nextBeat = c.currentTime + 0.1;
    levels();
  }

  const osc = (type, hz) => { const o = c.createOscillator(); o.type = type; o.frequency.value = hz; return o; };
  const filter = (type, hz, q = 0.7) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
  function loop(buffer, rate = 1) { const n = c.createBufferSource(); n.buffer = buffer; n.loop = true; n.playbackRate.value = rate; n.start(0, Math.random()); return n; }
  function levels() {
    if (!c) return;
    const t = c.currentTime;
    out.gain.setTargetAtTime(muted ? 0 : settings.volume ** 1.5 * 1.1, t, 0.03);
    music.gain.setTargetAtTime(settings.music * 0.5, t, 0.1);
  }

  // Where a sound comes from: louder when near, duller when far, left or right.
  function place(x, y, z, reach = 9) {
    const g = c.createGain();
    if (x === undefined || !state) { g.connect(sfx); return { to: g, far: 0 }; }
    const p = state.player;
    const dx = x - p.x; const dz = z - p.z;
    const d = Math.hypot(dx, dz, (y ?? p.y) - p.y - 1.6);
    g.gain.value = 1 / (1 + (d / reach) ** 2);
    const pan = c.createStereoPanner();
    pan.pan.value = d < 0.5 ? 0 : 0.8 * ((dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / Math.max(1, Math.hypot(dx, dz)));
    const dull = filter('lowpass', 16000 / (1 + d * 0.12));
    g.connect(dull).connect(pan).connect(sfx);
    const send = c.createGain();
    send.gain.value = Math.min(1, 0.25 + d * 0.03);
    dull.connect(send).connect(hall);
    return { to: g, far: d };
  }
  const near = (wet = 0.25) => { const g = c.createGain(); g.connect(sfx); const s = c.createGain(); s.gain.value = wet; g.connect(s).connect(hall); return { to: g, far: 0 }; };

  // A burst of filtered noise.
  function hiss(p, { t = 0, len = 0.2, gain = 0.5, type = 'lowpass', from = 4000, to = from, q = 0.7, attack = 0.001, buf = noise, rate = 1 }) {
    if (voices > 46) return;
    // A narrow band keeps little of the noise, so make up for what the filter takes.
    if (type === 'bandpass') gain *= 1.7 * Math.sqrt(q);
    else if (type === 'lowpass' && buf === noise && from < 3000) gain *= Math.sqrt(3000 / from);
    const at = c.currentTime + t;
    const n = c.createBufferSource();
    n.buffer = buf; n.loop = true; n.playbackRate.value = rate;
    const f = filter(type, from, q);
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, at + attack + len);
    n.connect(f).connect(g).connect(p.to);
    n.start(at, Math.random());
    n.stop(at + attack + len + 0.02);
    voices++;
    n.onended = () => { voices--; g.disconnect(); };
  }
  // A pitched note that can slide.
  function tone(p, { t = 0, len = 0.2, gain = 0.4, type = 'sine', from = 200, to = from, attack = 0.002, cut = 0 }) {
    if (voices > 46) return;
    const at = c.currentTime + t;
    const o = osc(type, from);
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(18, to), at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, at + attack + len);
    (cut ? o.connect(filter('lowpass', cut)) : o).connect(g).connect(p.to);
    o.start(at);
    o.stop(at + attack + len + 0.02);
    voices++;
    o.onended = () => { voices--; g.disconnect(); };
  }
  // Struck metal: a few partials that do not line up.
  const clang = (p, hz, len, gain, t = 0) => [1, 2.76, 5.4, 8.93].forEach((k, i) => tone(p, { t, from: hz * k * rnd(0.99, 1.01), len: len / (1 + i * 0.7), gain: (1.9 * gain) / (1 + i * 0.9) }));

  const GUNS = {
    pistol(p) { hiss(p, { len: 0.13, gain: 0.95, from: 7500, to: 700 }); hiss(p, { len: 0.03, gain: 0.7, type: 'highpass', from: 3500 }); tone(p, { from: 210, to: 48, len: 0.12, gain: 0.85 }); },
    smg(p) { hiss(p, { len: 0.085, gain: 0.75, from: 6000, to: 900 }); hiss(p, { len: 0.02, gain: 0.5, type: 'highpass', from: 4000 }); tone(p, { from: 170, to: 55, len: 0.08, gain: 0.7 }); },
    shotgun(p) { hiss(p, { len: 0.34, gain: 1.2, from: 5200, to: 260 }); tone(p, { from: 140, to: 32, len: 0.3, gain: 1.2 }); hiss(p, { t: 0.34, len: 0.05, gain: 0.28, type: 'bandpass', from: 1900, q: 3 }); hiss(p, { t: 0.5, len: 0.06, gain: 0.32, type: 'bandpass', from: 1300, q: 3 }); },
  };
  const click = (t, hz, gain = 0.25) => hiss(near(0.1), { t, len: 0.03, gain, type: 'bandpass', from: hz, q: 4 });

  const EVENTS = {
    shot: (e) => GUNS[e.weapon](near(e.weapon === 'shotgun' ? 0.6 : 0.4)),
    enemyShot(e) { const p = place(e.x, e.y, e.z, 13); hiss(p, { len: 0.12, gain: 0.7, from: 3000, to: 500 }); tone(p, { from: e.heavy ? 190 : 420, to: e.heavy ? 50 : 110, len: 0.13, gain: 0.5, type: 'square', cut: 1500 }); },
    impact(e) {
      const p = place(e.x, e.y, e.z, 6);
      if (/crate|shelf|desk|table/.test(e.on)) hiss(p, { len: 0.07, gain: 0.5, type: 'bandpass', from: 700, to: 300, q: 1.5 });
      else if (/drum|locker|door|relay|metal|pipe/.test(e.on)) clang(p, rnd(500, 900), 0.18, 0.18);
      else { hiss(p, { len: 0.06, gain: 0.8, type: 'highpass', from: 2200 }); if (Math.random() < 0.2) tone(p, { from: rnd(1800, 3200), to: 700, len: 0.22, gain: 0.05 }); }
    },
    hit(e) { const p = place(e.x, e.y, e.z, 12); clang(p, e.crit ? 1250 : 620, e.crit ? 0.25 : 0.12, 0.22); if (!e.armour) tone(near(0), { from: e.killed ? 660 : 990, to: e.killed ? 1320 : 990, len: e.killed ? 0.11 : 0.035, gain: 0.09, type: 'triangle' }); },
    armour(e) { clang(place(e.x, e.y, e.z, 10), 1700, 0.3, 0.12); },
    kill(e) {
      const p = place(e.x, e.y + 1, e.z, 13);
      // The mainspring lets go, then the parts hit the floor.
      const big = e.kind === 'warden';
      tone(p, { from: big ? 300 : 900, to: 60, len: big ? 1.6 : 0.5, gain: 0.25, type: 'sawtooth', cut: 1800 });
      for (let i = 0; i < 7; i++) clang(p, rnd(300, 1100), 0.12, 0.12, 0.1 + i * rnd(0.05, 0.09));
      hiss(p, { t: 0.36, len: 0.16, gain: 0.5, from: 500, to: 90 });
      if (big) EVENTS.explosion({ ...e, radius: 5 });
    },
    explosion(e) { const p = place(e.x, e.y, e.z, 20); hiss(p, { len: 1.1, gain: 1.7, from: 2600, to: 60 }); hiss(p, { len: 1.6, gain: 1.1, buf: brown, from: 500, to: 60 }); tone(p, { from: 100, to: 24, len: 0.7, gain: 1.4 }); },
    break(e) { const p = place(e.x, e.y, e.z, 9); for (let i = 0; i < 6; i++) hiss(p, { t: i * rnd(0.01, 0.05), len: 0.08, gain: 0.4, type: 'bandpass', from: rnd(400, 1700), q: 2 }); },
    reload(e) { click(0.06, 1500); click(e.time * 0.45, 900, 0.3); click(e.time * 0.86, 2100, 0.34); click(e.time * 0.93, 1400, 0.3); },
    dry: () => click(0, 2600, 0.3),
    swap: () => { click(0, 800, 0.2); click(0.12, 1700, 0.2); },
    step(e) { hiss(near(0.2), { len: 0.07, gain: e.run ? 0.5 : 0.32, from: rnd(500, 800), to: 160 }); },
    jump: () => hiss(near(0.1), { len: 0.1, gain: 0.3, from: 900, to: 300, attack: 0.02 }),
    landed: (e) => hiss(near(0.3), { len: 0.12, gain: Math.min(1.2, 0.3 + e.v * 0.09), from: 420, to: 90 }),
    throw: () => hiss(near(0.1), { len: 0.18, gain: 0.14, type: 'bandpass', from: 600, to: 1700, attack: 0.05 }),
    bounce: (e) => clang(place(e.x, e.y, e.z, 8), rnd(900, 1300), 0.1, 0.12),
    hurt() { hiss(near(0), { len: 0.16, gain: 0.6, from: 900, to: 120 }); tone(near(0), { from: 150, to: 60, len: 0.18, gain: 0.55 }); },
    dead() { tone(near(0.6), { from: 220, to: 28, len: 2, gain: 0.6, type: 'sawtooth', cut: 500 }); hiss(near(0.6), { len: 0.5, gain: 0.5, from: 500, to: 60 }); },
    wake(e) { const p = place(e.x, e.y, e.z, 12); for (let i = 0; i < 5; i++) hiss(p, { t: i * 0.055, len: 0.025, gain: 0.3, type: 'bandpass', from: 2300 + i * 150, q: 6 }); },
    aim(e) { tone(place(e.x, e.y, e.z, 12), { from: e.heavy ? 160 : 500, to: e.heavy ? 620 : 1300, len: e.heavy ? 0.7 : 0.32, gain: 0.12, type: 'triangle', attack: 0.05 }); },
    tickWindup(e) { for (let i = 0; i < 6; i++) hiss(place(e.x, e.y, e.z, 9), { t: i * 0.045, len: 0.02, gain: 0.35, type: 'bandpass', from: 3600, q: 7 }); },
    slamWindup(e) { tone(place(e.x, e.y, e.z, 14), { from: 70, to: 240, len: 0.6, gain: 0.4, type: 'sawtooth', attack: 0.1, cut: 700 }); },
    slam(e) { const p = place(e.x, e.y, e.z, 18); hiss(p, { len: 0.5, gain: 1.2, from: 700, to: 50 }); tone(p, { from: 90, to: 26, len: 0.45, gain: 1.2 }); },
    land(e) { const p = place(e.x, e.y, e.z, 12); hiss(p, { len: 0.18, gain: 0.7, from: 500, to: 70 }); clang(p, 380, 0.2, 0.12); },
    hatch(e) { const p = place(e.x, e.y, e.z, 12); clang(p, 210, 0.6, 0.3); hiss(p, { len: 0.4, gain: 0.3, type: 'bandpass', from: 500, to: 1500, q: 2 }); },
    door(e) { const p = place(e.x, e.y, e.z, 16); clang(p, 120, 0.7, 0.35); hiss(p, { t: 0.1, len: 1.7, gain: 0.55, buf: brown, from: 900, to: 300, attack: 0.2 }); for (let i = 0; i < 9; i++) hiss(p, { t: 0.2 + i * 0.16, len: 0.05, gain: 0.25, type: 'bandpass', from: 650, q: 4 }); clang(p, 95, 0.9, 0.5, 1.9); },
    vent(e) { hiss(place(e.x, e.y, e.z, 14), { len: 1.3, gain: 0.6, type: 'highpass', from: 1600, to: 3800, attack: 0.05 }); },
    steam(e) { hiss(place(e.x, e.y, e.z, 9), { len: 1.4, gain: 0.5, type: 'bandpass', from: 3200, to: 2200, attack: 0.08 }); },
    power() { const p = near(0.8); tone(p, { from: 28, to: 100, len: 2.6, gain: 0.4, type: 'sawtooth', attack: 0.4, cut: 420 }); for (let i = 0; i < 5; i++) clang(p, 170 + i * 20, 0.4, 0.3, 0.3 + i * 0.27); },
    relay(e) { const p = place(e.x, e.y, e.z, 20); hiss(p, { len: 0.7, gain: 0.9, type: 'highpass', from: 900, to: 4000 }); tone(p, { from: 1300, to: 40, len: 0.9, gain: 0.4, type: 'square', cut: 1800 }); },
    relayHit: () => clang(near(0.3), 700, 0.16, 0.14),
    phone() { for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) clang(near(0.4), i % 2 ? 1180 : 1420, 0.1, 0.1, k * 0.8 + i * 0.05); },
    jam: (e) => hiss(near(0.2), { len: e.on ? 1.6 : 0.4, gain: 0.35, type: 'bandpass', from: 400, to: 4200, q: 3 }),
    countdown: () => { for (let i = 0; i < 3; i++) tone(near(0.7), { t: i * 0.42, from: 392, len: 0.3, gain: 0.25, type: 'square', cut: 1500 }); },
    collapse() { hiss(near(0.9), { len: 3.6, gain: 2.2, buf: brown, from: 420, to: 60, attack: 0.3 }); EVENTS.explosion({ x: undefined, radius: 4 }); },
    slabWarn(e) { for (let i = 0; i < 5; i++) hiss(place(e.x, e.y, e.z, 12), { t: i * rnd(0.05, 0.12), len: 0.07, gain: 0.45, type: 'bandpass', from: rnd(500, 1600), q: 2 }); },
    slab(e) { EVENTS.slam(e); },
    pickup(e) { const p = near(0.2); const n = e.kind === 'health' ? [67, 72] : e.kind === 'tape' ? [62, 69, 74] : e.kind === 'smg' || e.kind === 'shotgun' ? [55, 62, 67] : [60, 67]; n.forEach((k, i) => tone(p, { t: i * 0.07, from: midi(k), len: 0.16, gain: 0.16, type: 'triangle' })); click(0, 1700, 0.2); },
    checkpoint: () => [62, 65, 69].forEach((k, i) => tone(near(0.6), { t: i * 0.09, from: midi(k), len: 0.7, gain: 0.09, type: 'triangle', attack: 0.02 })),
    won() { [50, 57, 62, 66, 69].forEach((k, i) => tone(near(0.8), { t: 0.4 + i * 0.22, from: midi(k), len: 3.4, gain: 0.13, type: 'triangle', attack: 0.3 })); },
  };

  // Radio talk is a murmur in the rhythm of the words. The words are in the subtitles.
  const WHO = {
    lantern: { hz: 178, type: 'sawtooth', lo: 1250, q: 1.1, gain: 0.5, bend: 0.12 },
    real: { hz: 168, type: 'sawtooth', lo: 1500, q: 0.9, gain: 0.5, bend: 0.2 },
    moth: { hz: 208, type: 'triangle', lo: 1000, q: 0.5, gain: 0.3, bend: 0.16 },
    station: { hz: 118, type: 'square', lo: 850, q: 3, gain: 0.42, bend: 0 },
  };
  function line(who, text) {
    if (!c || muted) return;
    const v = WHO[who];
    const at = Math.max(c.currentTime + 0.05, talkUntil);
    const radio = who !== 'moth';
    const g = c.createGain();
    g.gain.value = 0;
    const o = osc(v.type, v.hz);
    const f1 = filter('bandpass', 600, 5);
    const f2 = filter('bandpass', v.lo, v.q);
    const mix = c.createGain();
    o.connect(f1).connect(mix);
    o.connect(f2).connect(mix);
    mix.connect(g).connect(filter('highpass', radio ? 420 : 160)).connect(talk);
    let t = at + (radio ? 0.12 : 0);
    const start = t;
    for (const word of text.split(/\s+/)) {
      const beats = Math.max(1, Math.round(word.replace(/[^a-z]/gi, '').length / 2.8));
      for (let i = 0; i < beats && t < start + 6; i++) {
        const len = who === 'station' ? 0.15 : rnd(0.09, 0.14);
        g.gain.setTargetAtTime(v.gain * rnd(0.7, 1), t, 0.012);
        g.gain.setTargetAtTime(0.02, t + len * 0.62, 0.018);
        f1.frequency.setTargetAtTime(rnd(320, 860), t, 0.02);
        f2.frequency.setTargetAtTime(v.lo * rnd(0.75, 1.5), t, 0.02);
        o.frequency.setTargetAtTime(v.hz * (1 + v.bend * rnd(-0.6, 1) - v.bend * 0.5 * Math.min(1, (t - start) / 3)), t, 0.03);
        t += len;
      }
      t += /[.,!?]$/.test(word) ? 0.17 : 0.03;
    }
    g.gain.setTargetAtTime(0, t, 0.02);
    o.start(at);
    o.stop(t + 0.2);
    if (radio) {
      const p = { to: talk };
      const off = at - c.currentTime;
      hiss(p, { t: off, len: 0.07, gain: 0.35, type: 'bandpass', from: 2200, q: 1 });
      hiss(p, { t: off + 0.1, len: t - at, gain: 0.05, type: 'bandpass', from: 1900, q: 0.8 });
      hiss(p, { t: t - c.currentTime + 0.06, len: 0.1, gain: 0.3, type: 'bandpass', from: 1700, q: 1 });
    }
    talkUntil = t + 0.2;
  }

  // The score: D minor, one bar repeated, with layers added as the danger rises.
  const BASS = [38, 38, 38, 38, 34, 34, 36, 36];
  const TUNE = [62, 0, 65, 0, 69, 0, 68, 0, 65, 0, 62, 0, 61, 0, 0, 0];
  function score() {
    const calm = mode === 'menu' || mode === 'won';
    const tempo = state?.stage === 'escape' ? 0.105 : 0.14 - heat * 0.018;
    const p = { to: music };
    while (nextBeat < c.currentTime + 0.12) {
      const t = Math.max(0, nextBeat - c.currentTime);
      const i = beat % 16;
      const bar = Math.floor(beat / 16) % 8;
      const root = BASS[bar];
      if (i === 0) for (const k of [0, 7, calm ? 15 : 12]) tone(p, { t, from: midi(root + 12 + k), len: tempo * 17, gain: 0.1, type: 'sawtooth', attack: tempo * 5, cut: 380 + heat * 500 });
      // The number station's little tune turns up in the menu and whenever it is quiet.
      if ((calm || heat < 0.15) && bar % 4 === 0 && TUNE[i]) tone(p, { t, from: midi(TUNE[i] + 12), len: 0.5, gain: 0.075, type: 'sine', attack: 0.01 });
      if (!calm && i % 4 === 0) hiss(p, { t, len: 0.025, gain: 0.05 + heat * 0.09, type: 'bandpass', from: i % 8 ? 2900 : 3700, q: 9 });
      if (heat > 0.25) {
        if (i % 2 === 0) tone(p, { t, from: midi(root + (i % 8 === 6 ? 12 : 0)), len: 0.16, gain: 0.3 * heat + 0.08, type: 'sawtooth', cut: 420 + heat * 700 });
        if (i % 8 === 0) tone(p, { t, from: 120, to: 38, len: 0.18, gain: 0.55 * heat });
        if (i % 8 === 4) hiss(p, { t, len: 0.12, gain: 0.22 * heat, type: 'bandpass', from: 1500, to: 900, q: 0.8 });
      }
      if (heat > 0.6) {
        hiss(p, { t, len: 0.03, gain: i % 2 ? 0.05 : 0.08, type: 'highpass', from: 7000 });
        if (i % 8 === 3 || i % 8 === 6) tone(p, { t, from: midi(root + 24 + [0, 3, 7, 8][(bar + i) % 4]), len: 0.2, gain: 0.09, type: 'square', cut: 1500 });
      }
      beat++;
      nextBeat += tempo;
    }
  }

  const api = {
    get context() { return c; },
    get output() { return out; },
    // Browsers only allow sound after a press.
    start() { try { if (!c) build(); if (c.state === 'suspended') c.resume(); } catch { c = null; } },
    setMode(m) {
      mode = m;
      if (!c) return;
      if (m === 'pause') c.suspend?.(); else if (c.state === 'suspended') c.resume();
    },
    levels,
    toggleMute() { muted = !muted; levels(); return muted; },
    ui() { if (c && !muted && c.state === 'running') click(0, 1800, 0.16); },
    event(e, s) {
      if (!c || muted) return;
      state = s;
      try { EVENTS[e.type]?.(e); } catch { /* a sound must never stop the game */ }
    },
    line,
    frame(s, dt, input, m) {
      if (!c || c.state !== 'running') return;
      state = s;
      const t = c.currentTime;
      const p = s.player;
      let danger = 0;
      if (m === 'play') {
        for (const e of s.enemies) if (e.hp > 0 && e.state !== 'dormant' && e.state !== 'drop' && Math.hypot(e.x - p.x, e.z - p.z) < 26) danger += e.type === 'warden' ? 1 : 0.3;
        if (s.stage === 'escape') danger = 1;
      }
      heat += (Math.min(1, danger) - heat) * Math.min(1, dt * (danger > heat ? 1.6 : 0.35));
      if (nextBeat < t - 0.5) nextBeat = t + 0.05;
      score();
      hum.mains.gain.setTargetAtTime(m === 'menu' ? 0.004 : s.power ? 0.014 : 0.002, t, 0.4);
      hum.air.gain.setTargetAtTime(m === 'won' ? 0.012 : s.stage === 'escape' ? 0.14 : 0.03, t, 0.5);
      hum.alarm.gain.setTargetAtTime(m === 'play' && s.alarm ? 0.03 : 0, t, 0.3);
      if ((dripT -= dt) < 0 && m !== 'won') { dripT = rnd(2.5, 7); const a = rnd(0, 6.3); tone(place(p.x + Math.cos(a) * 7, p.y, p.z + Math.sin(a) * 7, 6), { from: rnd(900, 1500), to: rnd(1700, 2300), len: 0.06, gain: 0.1 }); }
      // Clockwork ticks inside each machine give it away before you see it.
      if (m === 'play' && (tickT -= dt) < 0) {
        tickT = 0.24;
        let best = null; let bd = 11;
        for (const e of s.enemies) if (e.hp > 0) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } }
        if (best) hiss(place(best.x, best.y + 1, best.z, 5), { len: 0.018, gain: 0.3, type: 'bandpass', from: best.type === 'tick' ? 4200 : 2500, q: 8 });
      }
      if (m === 'play' && p.hp < 30 && (heartT -= dt) < 0) { heartT = 0.85; for (const q of [0, 0.17]) tone(near(0), { t: q, from: 62, to: 40, len: 0.12, gain: 0.5 }); }
    },
  };
  return api;
}
