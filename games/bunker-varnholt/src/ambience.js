// The sound that never stops: slow chords that melt into each other, a deep note
// under them, air moving through long tunnels, and now and then a single glass
// note. Calm on purpose, and never quite at rest: the chords share notes, so no
// change is ever sudden, but none of them settles for good either.
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

// Each chord with the glass notes that sound well over it. All sit around D.
const CHORDS = [
  { pad: [50, 57, 64, 65], glass: [74, 76, 81, 84] }, // D minor, with its ninth
  { pad: [46, 53, 62, 69], glass: [77, 81, 84, 86] }, // B flat, open and bright
  { pad: [53, 57, 60, 67], glass: [72, 76, 79, 81] }, // F
  { pad: [48, 55, 62, 64], glass: [74, 76, 79, 86] }, // C, leaning
  { pad: [43, 55, 58, 65], glass: [74, 77, 82, 84] }, // G minor
  { pad: [50, 55, 60, 69], glass: [72, 74, 79, 81] }, // D, waiting
];
const ORDER = [0, 1, 0, 3, 4, 1, 2, 5];
const STEP = 13; // seconds from one chord to the next
const SWELL = 6; // seconds a chord takes to arrive
const FALL = 9; // and to leave again

export function createAmbience(c, out) {
  const bus = c.createGain();
  bus.gain.value = 0;
  bus.connect(out);

  // A hall far larger than any room down here.
  const len = Math.floor(c.sampleRate * 6);
  const room = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = room.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      low += (Math.random() * 2 - 1 - low) * (0.32 * Math.exp(-t * 0.9) + 0.03);
      d[i] = low * Math.min(1, t / 0.09) * Math.exp(-t * 0.95);
    }
  }
  const hall = c.createConvolver();
  hall.buffer = room;
  const wet = c.createGain();
  wet.gain.value = 0.85;
  hall.connect(wet).connect(bus);

  const osc = (type, hz, detune = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = hz; o.detune.value = detune; return o; };
  const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
  const lfo = (hz, depth, target) => { const o = osc('sine', hz); o.connect(gain(depth)).connect(target); o.start(); };

  // The chords go through one filter that opens and closes like slow breathing.
  const warm = c.createBiquadFilter();
  warm.type = 'lowpass';
  warm.frequency.value = 1250;
  warm.Q.value = 0.4;
  lfo(0.043, 380, warm.frequency);
  lfo(0.017, 240, warm.frequency);
  warm.connect(gain(0.55)).connect(bus);
  warm.connect(hall);

  // The deep note, and its fifth coming and going.
  for (const [n, v, hz, depth] of [[38, 0.034, 0.031, 0.01], [45, 0.017, 0.019, 0.011]]) {
    const g = gain(v);
    lfo(hz, depth, g.gain);
    const o = osc('triangle', midi(n));
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    o.connect(f).connect(g).connect(bus);
    o.start();
  }

  // Air in the tunnels. Two bands drift on their own, so the sound never repeats.
  const noise = c.createBuffer(2, c.sampleRate * 7, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = noise.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.05 * (Math.random() * 2 - 1)) / 1.05; d[i] = last * 2.4; }
    // Blend the end into the start, or the loop would click.
    const n = Math.floor(c.sampleRate * 0.5);
    for (let i = 0; i < n; i++) { const k = i / n; d[d.length - n + i] = d[d.length - n + i] * (1 - k) + d[i] * k; }
  }
  for (const [hz, q, v, slow] of [[420, 1.6, 0.13, 0.053], [980, 2.4, 0.11, 0.037]]) {
    const n = c.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    n.loopStart = 0.5;
    n.loopEnd = 7;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hz;
    f.Q.value = q;
    lfo(slow, hz * 0.3, f.frequency);
    const g = gain(v);
    lfo(slow * 0.61, v * 0.6, g.gain);
    n.connect(f).connect(g);
    g.connect(bus);
    g.connect(hall);
    n.start();
  }

  function pad(chord, at) {
    chord.pad.forEach((n, i) => {
      const g = gain(0);
      const top = [0.02, 0.026, 0.03, 0.026][i]; // the lowest note is quiet, or small speakers rattle
      const start = at + i * 0.7; // the notes come in one after another
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(top, start + SWELL);
      g.gain.setValueAtTime(top, at + STEP);
      g.gain.linearRampToValueAtTime(0, at + STEP + FALL);
      const pan = c.createStereoPanner();
      pan.pan.value = [-0.15, 0.45, -0.5, 0.2][i];
      g.connect(pan).connect(warm);
      for (const [type, cents, v, up] of [['triangle', -5, 1, 0], ['triangle', 5, 1, 0], ['sawtooth', 2, 0.22, 0], ['sine', -3, 0.5, 12], ['sine', 4, 0.12, 24]]) {
        const o = osc(type, midi(n + up), cents + rnd(-1.5, 1.5));
        o.connect(gain(v)).connect(g);
        o.start(start);
        o.stop(at + STEP + FALL + 0.1);
        o.onended = () => pan.disconnect();
      }
    });
  }

  function glass(n, at, v) {
    const pan = c.createStereoPanner();
    pan.pan.value = rnd(-0.7, 0.7);
    pan.connect(gain(0.35)).connect(bus);
    pan.connect(hall);
    for (const [k, level, life] of [[1, 1, 3.6], [2.003, 0.28, 2.2], [3.01, 0.1, 1.2], [5.4, 0.03, 0.5]]) {
      const g = gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * level, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.00005, at + life);
      const o = osc('sine', midi(n) * k);
      o.connect(g).connect(pan);
      o.start(at);
      o.stop(at + life + 0.05);
      if (k === 1) o.onended = () => pan.disconnect();
    }
  }

  let nextPad = c.currentTime + 0.1;
  let nextGlass = c.currentTime + 7;
  let index = 0;
  let chord = CHORDS[0];
  return {
    bus,
    // Plans everything that starts before `until`. Call it often with a time just ahead.
    plan(until) {
      const now = c.currentTime;
      if (nextPad < now - 1) nextPad = now + 0.05; // the tab was asleep
      while (nextPad < until) {
        chord = CHORDS[ORDER[index++ % ORDER.length]];
        pad(chord, nextPad);
        nextPad += STEP;
      }
      if (nextGlass < now) nextGlass = now + rnd(0.5, 3);
      while (nextGlass < until) {
        const pick = () => chord.glass[Math.floor(Math.random() * chord.glass.length)];
        const n = pick();
        glass(n, nextGlass, rnd(0.026, 0.046));
        // Sometimes a second note answers the first.
        if (Math.random() < 0.4) glass(pick(), nextGlass + rnd(0.7, 1.4), 0.022);
        nextGlass += rnd(4, 10);
      }
    },
    level(v, t = 0.8) { bus.gain.setTargetAtTime(v, c.currentTime, t); },
  };
}
