// Every sound is made here from noise and oscillators, and the radio speaks with
// the device's own voices, so nothing is downloaded.
import { settings } from './settings.js';
import { createAmbience } from './ambience.js';
import { LEVEL, S as SURF } from './sim/level.js';
import { cellAt, inGrid } from './sim/world.js';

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
  let ambience = null;
  let loops = null; // sounds that follow a machine around
  let farT = 9;
  let mixT = 0;
  let dripT = 3;
  let tickT = 0;
  let heartT = 0;
  let talkUntil = 0;
  const speech = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  let spoken = null; // held here because some browsers drop a voice nobody holds before it ends
  let noVoice = false;
  speech?.getVoices(); // the list loads in the background after the first request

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
    // Rotors and burning fuel sound for as long as they last, so they are always running, mostly at zero.
    const follow = () => { const g = c.createGain(); g.gain.value = 0; const pan = c.createStereoPanner(); g.connect(pan).connect(sfx); const w = c.createGain(); w.gain.value = 0.3; g.connect(w).connect(hall); return { g, pan }; };
    loops = { drone: follow(), flame: follow(), beam: follow() };
    const chop = c.createGain();
    chop.gain.value = 0.6;
    const beatOsc = osc('sine', 31);
    const beatDepth = c.createGain();
    beatDepth.gain.value = 0.4;
    beatOsc.connect(beatDepth).connect(chop.gain);
    beatOsc.start();
    for (const [hz, g] of [[118, 0.5], [121.5, 0.5], [242, 0.2]]) { const o = osc('sawtooth', hz); const q = c.createGain(); q.gain.value = g; o.connect(q).connect(chop); o.start(); }
    loop(noise).connect(filter('bandpass', 2400, 1.2)).connect(chop);
    chop.connect(filter('lowpass', 1500)).connect(loops.drone.g);
    loop(noise).connect(filter('lowpass', 1100)).connect(loops.flame.g);
    loop(brown, 1.3).connect(filter('lowpass', 320)).connect(loops.flame.g);
    loops.whine = osc('sine', 700);
    loops.whine.connect(loops.beam.g);
    loops.whine.start();
    ambience = createAmbience(c, out);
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
    // Everything else steps back while someone is speaking.
    const paused = mode === 'pause';
    music.gain.setTargetAtTime(paused ? 0 : settings.music * (spoken ? 0.2 : 0.5), t, 0.1);
    sfx.gain.setTargetAtTime(paused ? 0 : spoken ? 0.55 : 1, t, paused ? 0.05 : 0.1);
    // The background never stops. It only leans back for a voice or a fight.
    ambience.level(settings.ambience * (spoken ? 0.55 : 1 - heat * 0.35), spoken ? 0.25 : 0.9);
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
    if (voices > 76) return;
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
    if (voices > 76) return;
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

  // One gunshot is five sounds: the crack, the blast, the thump you feel, the
  // working parts, and the bunker answering.
  function report(p, { crack, blast, thump, parts = [], tail }) {
    const v = rnd(0.95, 1.05);
    hiss(p, { len: crack[0], gain: crack[1], type: 'highpass', from: crack[2] * v });
    hiss(p, { len: blast[0], gain: blast[1], from: blast[2] * v, to: blast[3] });
    tone(p, { from: thump[2] * v, to: thump[3], len: thump[0], gain: thump[1] });
    for (const [t, hz, gain, len = 0.025] of parts) hiss(p, { t: t * v, len, gain, type: 'bandpass', from: hz * v, q: 5 });
    const far = { to: hall };
    hiss(far, { t: 0.02, len: tail[0], gain: tail[1], from: tail[2], to: 160, attack: 0.02 });
    if (tail[0] > 0.5) hiss(far, { t: 0.09, len: tail[0] * 1.5, gain: tail[1] * 0.7, buf: brown, from: 420, to: 70, attack: 0.05 });
  }
  const GUNS = {
    pistol: (p) => report(p, { crack: [0.025, 0.75, 3600], blast: [0.12, 0.95, 7500, 700], thump: [0.12, 0.85, 210, 48], parts: [[0.035, 3100, 0.22], [0.075, 2300, 0.2]], tail: [0.35, 0.3, 1800] }),
    smg: (p) => report(p, { crack: [0.018, 0.55, 4200], blast: [0.08, 0.75, 6000, 900], thump: [0.08, 0.7, 170, 55], parts: [[0.03, 2600, 0.24, 0.02], [0.052, 1700, 0.18, 0.02]], tail: [0.22, 0.16, 1700] }),
    shotgun: (p) => report(p, { crack: [0.04, 0.8, 2600], blast: [0.34, 1.2, 5200, 260], thump: [0.3, 1.2, 140, 32], parts: [[0.34, 1900, 0.3, 0.06], [0.38, 900, 0.2, 0.04], [0.5, 1300, 0.34, 0.07]], tail: [0.8, 0.6, 1500] }),
    magnum: (p) => report(p, { crack: [0.035, 1, 3000], blast: [0.24, 1.15, 6600, 340], thump: [0.24, 1.15, 165, 36], parts: [[0.2, 3400, 0.16], [0.26, 2500, 0.2]], tail: [0.75, 0.55, 1700] }),
    rifle(p) {
      report(p, { crack: [0.05, 1.15, 2400], blast: [0.3, 1.2, 8200, 240], thump: [0.32, 1.2, 150, 30], parts: [[0.36, 2700, 0.26, 0.04], [0.43, 1500, 0.24, 0.05], [0.62, 1700, 0.26, 0.05], [0.69, 3000, 0.3, 0.03]], tail: [1.1, 0.7, 1300] });
      tone(p, { t: 0.02, from: 2600, to: 700, len: 0.5, gain: 0.05 });
    },
    lmg: (p) => report(p, { crack: [0.022, 0.6, 3300], blast: [0.1, 0.85, 4800, 520], thump: [0.1, 0.95, 130, 42], parts: [[0.028, 1500, 0.3, 0.025], [0.055, 820, 0.26, 0.03]], tail: [0.28, 0.2, 1300] }),
    arc(p) {
      hiss(p, { len: 0.13, gain: 0.4, type: 'bandpass', from: rnd(3200, 5200), to: 1400, q: 1.4 });
      for (let i = 0; i < 4; i++) hiss(p, { t: rnd(0, 0.11), len: 0.012, gain: 0.6, type: 'highpass', from: 3800 });
      tone(p, { from: rnd(190, 230), to: 95, len: 0.14, gain: 0.3, type: 'sawtooth', cut: 1900 });
      tone(p, { from: 1900, to: 620, len: 0.09, gain: 0.07, type: 'square', cut: 4200 });
    },
  };
  const click = (t, hz, gain = 0.25) => hiss(near(0.1), { t, len: 0.03, gain, type: 'bandpass', from: hz, q: 4 });

  const EVENTS = {
    shot: (e) => GUNS[e.weapon](near({ shotgun: 0.6, rifle: 0.7, magnum: 0.6 }[e.weapon] || 0.4)),
    enemyShot(e) {
      const p = place(e.x, e.y, e.z, e.kind === 'marksman' ? 22 : 13);
      if (e.kind === 'marksman') { report(p, { crack: [0.05, 1, 2200], blast: [0.26, 1, 6000, 260], thump: [0.26, 1, 160, 34], tail: [1, 0.5, 1300] }); return; }
      if (e.kind === 'drone') { hiss(p, { len: 0.05, gain: 0.5, type: 'highpass', from: 2600 }); tone(p, { from: 980, to: 240, len: 0.09, gain: 0.32, type: 'square', cut: 2600 }); return; }
      hiss(p, { t: 0.03, len: 0.03, gain: 0.25, type: 'bandpass', from: 1900, q: 6 });
      hiss(p, { len: 0.12, gain: 0.7, from: 3000, to: 500 }); tone(p, { from: e.heavy ? 190 : 420, to: e.heavy ? 50 : 110, len: 0.13, gain: 0.5, type: 'square', cut: 1500 });
    },
    impact(e) {
      const p = place(e.x, e.y, e.z, 6);
      if (/crate|desk|table|spool|phone/.test(e.on)) { hiss(p, { len: 0.07, gain: 0.55, type: 'bandpass', from: rnd(600, 850), to: 300, q: 1.5 }); hiss(p, { t: 0.02, len: 0.09, gain: 0.16, type: 'highpass', from: 2400 }); }
      else if (/sandbags|bunk/.test(e.on)) hiss(p, { len: 0.11, gain: 0.8, from: 620, to: 110 });
      else if (/barrel|locker|door|relay|rail|generator|console|cabinet|bench|pod|column|boiler|cylinders|trolley|rack|shelf|point/.test(e.on)) { clang(p, rnd(480, 980), 0.24, 0.16); hiss(p, { len: 0.03, gain: 0.4, type: 'highpass', from: 3000 }); }
      else {
        hiss(p, { len: 0.06, gain: 0.8, type: 'highpass', from: 2200 });
        hiss(p, { t: 0.04, len: 0.16, gain: 0.14, type: 'bandpass', from: rnd(1200, 2200), to: 700, q: 1 }); // grit falling
        if (Math.random() < 0.28) tone(p, { from: rnd(1800, 3600), to: rnd(500, 900), len: rnd(0.2, 0.42), gain: 0.05 });
      }
    },
    hit(e) { const p = place(e.x, e.y, e.z, 12); clang(p, e.crit ? 1250 : 620, e.crit ? 0.25 : 0.12, 0.22); if (!e.armour) tone(near(0), { from: e.killed ? 660 : 990, to: e.killed ? 1320 : 990, len: e.killed ? 0.11 : 0.035, gain: 0.09, type: 'triangle' }); },
    armour(e) { const p = place(e.x, e.y, e.z, 12); if (e.shield) { clang(p, rnd(300, 380), 0.5, 0.24); hiss(p, { len: 0.03, gain: 0.5, type: 'highpass', from: 2800 }); } else clang(p, 1700, 0.3, 0.12); },
    shieldBreak(e) { const p = place(e.x, e.y, e.z, 18); clang(p, 190, 1.1, 0.5); clang(p, 310, 0.7, 0.35, 0.08); hiss(p, { len: 0.4, gain: 0.8, from: 3200, to: 200 }); for (let i = 0; i < 6; i++) clang(p, rnd(500, 1300), 0.16, 0.1, 0.25 + i * rnd(0.06, 0.1)); },
    lock(e) { const p = place(e.x, e.y, e.z, 24); for (const q of [0, 0.09]) tone(p, { t: q, from: 1760, len: 0.05, gain: 0.16, type: 'square', cut: 5000 }); },
    flame(e) { const p = place(e.x, e.y, e.z, 13); hiss(p, { len: 0.7, gain: 0.9, from: 300, to: 1800, attack: 0.12 }); tone(p, { from: 60, to: 110, len: 0.4, gain: 0.4, attack: 0.08 }); },
    arc(e) { const p = place(e.x, e.y, e.z, 10); for (let i = 0; i < 3; i++) hiss(p, { t: i * 0.03, len: 0.015, gain: 0.45, type: 'highpass', from: 3400 }); },
    whizz(e) { hiss(place(e.x, e.y, e.z, 5), { len: 0.16, gain: 0.55, type: 'bandpass', from: 3400, to: 900, q: 2.2, attack: 0.03 }); },
    casing(e) { const p = place(e.x, e.y, e.z, 4); const hz = e.big ? rnd(1500, 1900) : rnd(3300, 4600); for (const [q, g] of [[0, 0.075], [rnd(0.07, 0.11), 0.04]]) { tone(p, { t: q, from: hz * rnd(0.97, 1.03), len: 0.09, gain: g }); tone(p, { t: q, from: hz * 2.42, len: 0.04, gain: g * 0.5 }); } },
    enemyStep(e) {
      const p = place(e.x, e.y, e.z, e.kind === 'warden' ? 14 : 6);
      if (e.kind === 'warden') { tone(p, { from: 78, to: 30, len: 0.26, gain: 0.9 }); hiss(p, { len: 0.14, gain: 0.5, from: 500, to: 70 }); clang(p, 170, 0.3, 0.12, 0.03); }
      else if (e.kind === 'tick') for (let i = 0; i < 3; i++) hiss(p, { t: i * 0.028, len: 0.012, gain: 0.3, type: 'bandpass', from: rnd(3200, 4600), q: 6 });
      else { const heavy = e.kind === 'bulwark' ? 1.5 : 1; hiss(p, { len: 0.08, gain: 0.45 * heavy, from: 480 / heavy, to: 90 }); clang(p, rnd(420, 560) / heavy, 0.07, 0.05 * heavy, 0.035); hiss(p, { t: 0.09, len: 0.016, gain: 0.16, type: 'bandpass', from: 2600, q: 7 }); }
    },
    heal() { const p = near(0.3); hiss(p, { len: 0.2, gain: 0.1, type: 'bandpass', from: 1500, to: 2600, q: 1, attack: 0.06 }); tone(p, { from: midi(74 + Math.floor(rnd(0, 3)) * 3), len: 0.35, gain: 0.05, attack: 0.05 }); },
    personHit(e) { hiss(place(e.x, e.y, e.z, 8), { len: 0.09, gain: 0.5, from: 500, to: 120 }); },
    freed() { const p = near(0.5); hiss(p, { len: 0.16, gain: 0.35, type: 'bandpass', from: 900, to: 2400, q: 1.4, attack: 0.03 }); hiss(p, { t: 0.18, len: 0.14, gain: 0.25, from: 500, to: 120 }); [62, 69, 74, 77].forEach((k, i) => tone(p, { t: 0.25 + i * 0.1, from: midi(k), len: 0.9, gain: 0.08, type: 'triangle', attack: 0.02 })); },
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
    swap: () => { hiss(near(0.1), { len: 0.14, gain: 0.12, type: 'bandpass', from: 700, to: 1500, attack: 0.04 }); click(0, 800, 0.2); click(0.12, 1700, 0.2); click(0.19, 2600, 0.14); },
    // Heel then toe, on whatever this floor is made of.
    step(e) {
      const { x, z } = state.player;
      const floor = inGrid(x, z) ? LEVEL.floorTex[cellAt(x, z)] : 0;
      const g = (e.run ? 0.5 : 0.32) * rnd(0.85, 1.1);
      const p = near(0.22);
      hiss(p, { len: 0.06, gain: g, from: rnd(480, 760), to: 150 });
      if (floor === SURF.grate) { clang(p, rnd(250, 330), 0.16, g * 0.16); clang(p, rnd(520, 640), 0.1, g * 0.1, 0.05); }
      else if (floor === SURF.tile) { hiss(p, { len: 0.018, gain: g * 0.7, type: 'bandpass', from: rnd(2200, 2800), q: 3 }); hiss(p, { t: 0.055, len: 0.016, gain: g * 0.4, type: 'bandpass', from: 3100, q: 3 }); }
      else { hiss(p, { t: 0.045, len: 0.06, gain: g * 0.3, type: 'bandpass', from: rnd(1300, 1900), to: 900, q: 0.9 }); }
      if (e.run) hiss(p, { t: 0.03, len: 0.07, gain: 0.05, type: 'highpass', from: 4200, attack: 0.02 }); // straps and buckles
    },
    jump: () => hiss(near(0.1), { len: 0.1, gain: 0.3, from: 900, to: 300, attack: 0.02 }),
    landed: (e) => hiss(near(0.3), { len: 0.12, gain: Math.min(1.2, 0.3 + e.v * 0.09), from: 420, to: 90 }),
    throw: () => hiss(near(0.1), { len: 0.18, gain: 0.14, type: 'bandpass', from: 600, to: 1700, attack: 0.05 }),
    bounce: (e) => clang(place(e.x, e.y, e.z, 8), rnd(900, 1300), 0.1, 0.12),
    hurt() { hiss(near(0), { len: 0.16, gain: 0.6, from: 900, to: 120 }); tone(near(0), { from: 150, to: 60, len: 0.18, gain: 0.55 }); },
    dead() { tone(near(0.6), { from: 220, to: 28, len: 2, gain: 0.6, type: 'sawtooth', cut: 500 }); hiss(near(0.6), { len: 0.5, gain: 0.5, from: 500, to: 60 }); },
    wake(e) { const p = place(e.x, e.y, e.z, 12); for (let i = 0; i < 5; i++) hiss(p, { t: i * 0.055, len: 0.025, gain: 0.3, type: 'bandpass', from: 2300 + i * 150, q: 6 }); },
    aim(e) {
      const p = place(e.x, e.y, e.z, 14);
      if (e.kind === 'marksman') { hiss(p, { len: 0.05, gain: 0.3, type: 'bandpass', from: 1700, q: 5 }); tone(p, { from: 440, to: 470, len: 0.3, gain: 0.1, type: 'triangle' }); return; }
      if (e.kind === 'stoker') { for (let i = 0; i < 4; i++) hiss(p, { t: i * 0.11, len: 0.02, gain: 0.45, type: 'bandpass', from: 3000, q: 4 }); hiss(p, { t: 0.1, len: 0.5, gain: 0.3, type: 'highpass', from: 2600, attack: 0.2 }); return; }
      tone(place(e.x, e.y, e.z, 12), { from: e.heavy ? 160 : 500, to: e.heavy ? 620 : 1300, len: e.heavy ? 0.7 : 0.32, gain: 0.12, type: 'triangle', attack: 0.05 });
    },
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
    pickup(e) { const p = near(0.2); const n = e.kind === 'health' ? [67, 72] : e.kind === 'tape' ? [62, 69, 74] : e.kind in GUNS ? [55, 62, 67] : [60, 67]; n.forEach((k, i) => tone(p, { t: i * 0.07, from: midi(k), len: 0.16, gain: 0.16, type: 'triangle' })); click(0, 1700, 0.2); if (e.kind in GUNS || e.kind === 'ammo') { click(0.1, 900, 0.26); click(0.2, 2300, 0.24); } },
    checkpoint: () => [62, 65, 69].forEach((k, i) => tone(near(0.6), { t: i * 0.09, from: midi(k), len: 0.7, gain: 0.09, type: 'triangle', attack: 0.02 })),
    won() { [50, 57, 62, 66, 69].forEach((k, i) => tone(near(0.8), { t: 0.4 + i * 0.22, from: midi(k), len: 3.4, gain: 0.13, type: 'triangle', attack: 0.3 })); },
  };

  // Things that happen somewhere else in the mountain.
  const FAR = [
    (p) => { clang(p, rnd(90, 150), 1.8, 0.16); },
    (p) => { tone(p, { from: rnd(70, 95), to: rnd(52, 66), len: 2.6, gain: 0.14, type: 'sawtooth', attack: 0.9, cut: 300 }); }, // rock settling
    (p) => { for (let i = 0; i < 5; i++) hiss(p, { t: i * 0.42, len: 0.05, gain: 0.3, from: 380, to: 90 }); }, // someone, or something, walking
    (p) => { for (let i = 0; i < 6; i++) tone(p, { t: i * 0.3, from: i % 3 ? 640 : 760, len: 0.16, gain: 0.035, attack: 0.02 }); }, // the count, very far off
    (p) => { hiss(p, { len: 2.4, gain: 0.2, type: 'bandpass', from: 380, to: 620, q: 2.5, attack: 1 }); }, // a draught under a door
    (p) => { for (let i = 0; i < 4; i++) hiss(p, { t: i * rnd(0.08, 0.2), len: 0.05, gain: 0.2, type: 'bandpass', from: rnd(700, 1800), q: 2 }); }, // gravel
    (p) => { tone(p, { from: 330, to: 262, len: 1.2, gain: 0.05, type: 'triangle', attack: 0.3, cut: 900 }); tone(p, { t: 0.2, from: 346, to: 270, len: 1.1, gain: 0.03, type: 'sawtooth', attack: 0.3, cut: 700 }); }, // a hinge
  ];

  // The best voices for each part, by the names systems give them. The station
  // pretends to be Lantern, so they share a voice; it only drops when the mask is off.
  const HIM = ['Daniel', 'Arthur', 'Rishi', 'Alex', 'Microsoft Ryan', 'Microsoft George', 'Microsoft David', 'Microsoft Mark'];
  const HER = ['Samantha', 'Karen', 'Moira', 'Tessa', 'Kathy', 'Microsoft Sonia', 'Microsoft Hazel', 'Microsoft Zira', 'Microsoft Aria'];
  const CAST = {
    lantern: { pitch: 0.95, rate: 1.05 },
    real: { pitch: 1.1, rate: 1.15 },
    station: { pitch: 0.4, rate: 0.85 },
    moth: { pitch: 1, rate: 1.08 },
    // The crew. `pick` steps past the voices that already have a part.
    ines: { her: true, pick: 1, pitch: 1.1, rate: 1.12 },
    tomas: { pick: 1, pitch: 0.8, rate: 1.05 },
    anneli: { her: true, pick: 2, pitch: 0.92, rate: 0.95 },
    piet: { pick: 1, pitch: 1.25, rate: 1.15 },
    oda: { her: true, pick: 3, pitch: 0.75, rate: 1 },
  };
  const RADIO = new Set(['lantern', 'real', 'station']);
  function voiceFor(who) {
    const all = (speech?.getVoices() || []).filter((v) => /^en/i.test(v.lang)).sort((a, b) => b.localService - a.localService);
    const named = (names) => names.map((n) => all.find((v) => v.name.startsWith(n))).find(Boolean);
    const { pick, her } = CAST[who];
    if (pick) {
      const fit = (her ? HER : HIM).map((n) => all.find((v) => v.name.startsWith(n))).filter(Boolean);
      if (fit.length) return fit[pick % fit.length];
    }
    const him = named(HIM) || all.find((v) => v.default) || all[0];
    return who === 'moth' || her ? named(HER) || all.find((v) => v !== him) || him : him;
  }
  const squelch = (hz) => hiss({ to: talk }, { len: 0.08, gain: 0.35, type: 'bandpass', from: hz, q: 1 });
  function hush() {
    if (!spoken) return;
    spoken = null;
    speech.cancel();
    speech.resume(); // a queue cancelled while paused would stay paused
    levels();
  }
  function line(who, text) {
    hush();
    if (!who || !c || muted) return;
    const words = text.replace(/\.{2,}/g, '').trim();
    if (!words) return;
    const voice = noVoice ? null : voiceFor(who);
    if (!voice) { murmur(who, text); return; }
    const u = new SpeechSynthesisUtterance(words);
    const radio = RADIO.has(who);
    let started = false;
    const giveUp = () => { if (spoken !== u) return; noVoice = true; hush(); murmur(who, text); };
    Object.assign(u, { voice, lang: voice.lang, pitch: CAST[who].pitch, rate: CAST[who].rate, volume: Math.min(1, settings.volume * 1.25) });
    u.onstart = () => { started = true; if (radio && spoken === u) squelch(2200); };
    u.onend = () => { if (spoken !== u) return; spoken = null; levels(); if (radio) squelch(1700); };
    u.onerror = giveUp;
    spoken = u;
    levels();
    speech.speak(u);
    // Some browsers list voices that never make a sound.
    setTimeout(() => { if (!started && mode !== 'pause') giveUp(); }, 2500);
  }

  // Without a voice, radio talk is a murmur in the rhythm of the words. The words are in the subtitles.
  const WHO = {
    lantern: { hz: 178, type: 'sawtooth', lo: 1250, q: 1.1, gain: 0.5, bend: 0.12 },
    real: { hz: 168, type: 'sawtooth', lo: 1500, q: 0.9, gain: 0.5, bend: 0.2 },
    moth: { hz: 208, type: 'triangle', lo: 1000, q: 0.5, gain: 0.3, bend: 0.16 },
    station: { hz: 118, type: 'square', lo: 850, q: 3, gain: 0.42, bend: 0 },
  };
  function murmur(who, text) {
    const v = WHO[who] || { ...WHO.moth, hz: CAST[who].her ? 225 : 140 };
    const at = Math.max(c.currentTime + 0.05, talkUntil);
    const radio = RADIO.has(who);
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
      // The chords wait for trouble: until then the background carries the mood alone.
      const tense = Math.min(1, heat * 3);
      if (i === 0 && tense > 0.1) for (const k of [0, 7, 12]) tone(p, { t, from: midi(root + 12 + k), len: tempo * 17, gain: 0.1 * tense, type: 'sawtooth', attack: tempo * 5, cut: 380 + heat * 500 });
      // The number station's little tune turns up in the menu now and then.
      if (calm && bar === 6 && TUNE[i]) tone(p, { t, from: midi(TUNE[i] + 12), len: 0.5, gain: 0.05, type: 'sine', attack: 0.01 });
      if (!calm && i % 4 === 0) hiss(p, { t, len: 0.025, gain: 0.02 + heat * 0.12, type: 'bandpass', from: i % 8 ? 2900 : 3700, q: 9 });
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
      if (m === 'dead') hush();
      if (spoken) { if (m === 'pause') speech.pause(); else speech.resume(); }
      if (!c) return;
      if (c.state === 'suspended') c.resume();
      if (m !== 'play') for (const q of [loops.drone, loops.flame, loops.beam]) q.g.gain.setTargetAtTime(0, c.currentTime, 0.08);
      levels();
    },
    // Quiet while the tab is hidden, then carries on where it was.
    sleep(hidden) { if (c) { if (hidden) c.suspend?.(); else c.resume?.(); } },
    levels,
    toggleMute() { muted = !muted; if (muted) hush(); levels(); return muted; },
    ui() { if (c && !muted && c.state === 'running') click(0, 1800, 0.16); },
    event(e, s) {
      if (!c || muted) return;
      state = s;
      try { EVENTS[e.type]?.(e); } catch { /* a sound must never stop the game */ }
    },
    line,
    get talking() { return !!spoken; },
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
      ambience.plan(t + 1.2);
      if ((mixT -= dt) < 0) { mixT = 0.2; levels(); }
      if (nextBeat < t - 0.5) nextBeat = t + 0.05;
      if (m === 'pause') { nextBeat = Math.max(nextBeat, t); return; }
      score();
      hum.mains.gain.setTargetAtTime(m === 'menu' ? 0.004 : s.power ? 0.014 : 0.002, t, 0.4);
      hum.air.gain.setTargetAtTime(m === 'won' ? 0.012 : s.stage === 'escape' ? 0.14 : 0.03, t, 0.5);
      hum.alarm.gain.setTargetAtTime(m === 'play' && s.alarm ? 0.03 : 0, t, 0.3);
      if ((dripT -= dt) < 0 && m !== 'won') { dripT = rnd(2.5, 7); const a = rnd(0, 6.3); tone(place(p.x + Math.cos(a) * 7, p.y, p.z + Math.sin(a) * 7, 6), { from: rnd(900, 1500), to: rnd(1700, 2300), len: 0.06, gain: 0.1 }); }
      if (m === 'play' && (farT -= dt) < 0) { farT = rnd(9, 24); const a = rnd(0, 6.3); FAR[Math.floor(Math.random() * FAR.length)](place(p.x + Math.cos(a) * 19, p.y, p.z + Math.sin(a) * 19, 17)); }
      if (m === 'play') {
        const track = (loopTo, gain, reach, test) => {
          let e = null; let d = reach * 2.2;
          for (const q of s.enemies) if (q.hp > 0 && test(q)) { const k = Math.hypot(q.x - p.x, q.z - p.z); if (k < d) { d = k; e = q; } }
          loopTo.g.gain.setTargetAtTime(e ? gain / (1 + (d / reach) ** 2) : 0, t, 0.07);
          if (e) loopTo.pan.pan.setTargetAtTime(0.8 * (((e.x - p.x) * Math.cos(p.yaw) - (e.z - p.z) * Math.sin(p.yaw)) / Math.max(1, d)), t, 0.05);
          return e;
        };
        track(loops.drone, 0.13, 7, (e) => e.type === 'drone' && e.state !== 'dormant');
        track(loops.flame, 0.75, 7, (e) => e.type === 'stoker' && e.state === 'fire');
        // The marksman's beam sings higher as it settles on you.
        const eye = track(loops.beam, 0.055, 26, (e) => e.type === 'marksman' && e.state === 'aim');
        if (eye) loops.whine.frequency.setTargetAtTime(520 + 900 * eye.glow ** 2, t, 0.03);
      }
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
