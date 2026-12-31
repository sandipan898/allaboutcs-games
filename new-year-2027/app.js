(() => {
  'use strict';

  const DEFAULT_NOTE = "You make ordinary days a lot funnier than they have any right to be. I hope 2027 is loud, silly and very kind to you, and that I get to hear about the best bits.";

  const EXCUSES = [
    'five more minutes.',
    '6? never met him. I’m 9.',
    'fine. but you’ll miss me by March.',
  ];
  const POKES = ['don’t poke me.', 'ow. rude.'];

  const ITEMS = [
    ['trips nobody planned', 'great. I’ll tell no one, including us.'],
    ['laughing till it hurts', 'packing a spare stomach.'],
    ['3 am snacks', 'the only meal that counts.'],
    ['dancing badly in public', 'I have no knees. I’m in.'],
    ['one good plot twist', 'I shook the box. it’s a good one.'],
    ['singing loudly in cars', 'I’ve warned the neighbours.'],
    ['saying yes too fast', 'yes! wait, to what?'],
    ['a whole day of nothing', 'finally, something I’m qualified for.'],
  ];

  const COUPONS = ['Coffee and endless gossip', 'Ice cream in the cold', 'A walk with no plan', 'A terrible movie', 'A concert night'];

  const $ = (s, root = document) => root.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* unsupported */ } };

  /* ---------- Characters ---------- */
  const SHAPES = {
    2: { d: 'M28 48C28 14 92 14 92 48C92 74 40 84 28 118H94', c: '#2443e6', eyes: [49, 71, 25], legs: [46, 78] },
    0: { d: 'M60 24C88 24 94 46 94 71C94 98 88 118 60 118C32 118 26 98 26 71C26 46 32 24 60 24Z', c: '#ff5fa8', eyes: [49, 71, 26], legs: [48, 72] },
    6: { d: 'M84 24C52 26 28 52 28 84C28 106 42 118 60 118C78 118 92 106 92 88C92 70 78 60 62 60C46 60 32 70 29 84', c: '#a29db8', eyes: [49, 73, 60], legs: [48, 73] },
    7: { d: 'M26 28H94C84 58 58 84 52 118', c: '#ff7a1a', eyes: [48, 74, 25], legs: [43, 61] },
  };
  function draw(ch) {
    const { d, c, eyes: [l, r, y], legs: [a, b] } = SHAPES[ch];
    const ink = '#1a1433', mid = (l + r) / 2;
    const eye = (x) => `<circle cx="${x}" cy="${y}" r="9" fill="#fff"/><circle cx="${x + (ch === '6' || ch === '7' ? 0 : 3)}" cy="${y + 1}" r="4.6" fill="${ink}"/>`;
    const lids = ch === '6' ? [l, r].map((x) => `<path d="M${x - 10} ${y}a10 10 0 0 1 20 0z" fill="#7d7796"/>`).join('') : '';
    const mouth = ch === '6' ? `<path d="M${mid - 6} ${y + 14}h12"/>` : `<path d="M${mid - 6} ${y + 11}q6 7 12 0"/>`;
    const arms = ch === '7' ? `<path d="M46 92 20 104"/><path class="wave" d="M72 92 112 80"/>` : '';
    return `<svg viewBox="0 0 120 170" aria-hidden="true"><g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">
      <g class="limbs" stroke-width="8"><path d="M${a} 130V162h-8M${b} 130V162h8"/>${arms}</g>
      <g class="glyph"><path d="${d}" stroke-width="42"/><path d="${d}" stroke="${c}" stroke-width="32"/></g>
      <g class="face" stroke-width="4"><g class="eyes" stroke="none">${eye(l)}${eye(r)}${lids}</g>${mouth}
      <path class="tache" fill="${ink}" d="M${mid} ${y + 11}c-5-6-16-3-19 5c7 3 15 2 19-2c4 4 12 5 19 2c-3-8-14-11-19-5z"/></g></g></svg>`;
  }
  document.querySelectorAll('[data-digit]').forEach((el) => { el.innerHTML = draw(el.dataset.digit); });

  /* ---------- Sound (all synthesised) ---------- */
  let ac = null, out = null, muted = false;
  function startAudio() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    out = ac.createGain();
    out.gain.value = 0.5;
    out.connect(ac.destination);
    $('#mute').hidden = false;
  }
  function tone(freq, { at = 0, len = 0.12, type = 'triangle', vol = 0.3, to = freq } = {}) {
    if (!ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + len + 0.02);
  }
  function boom(vol = 0.5, at = 0) {
    if (!ac) return;
    const len = 0.9, t = ac.currentTime + at;
    const buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = vol;
    s.connect(f).connect(g).connect(out);
    s.start(t);
    tone(110, { at, len: 0.4, type: 'sine', vol, to: 40 });
  }
  const sfx = {
    blip: (low) => tone((low ? 170 : 480) + Math.random() * (low ? 60 : 200), { len: 0.055, type: low ? 'sawtooth' : 'triangle', vol: low ? 0.1 : 0.16 }),
    pop: () => tone(420, { len: 0.1, to: 860 }),
    throw: () => tone(260, { len: 0.5, to: 1300, type: 'sine' }),
    thud: () => tone(170, { len: 0.22, to: 55, type: 'sine', vol: 0.7 }),
    yay: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.09, len: 0.22 })),
  };
  // Auld Lang Syne, the public-domain tune: [semitones from F4, beats]
  const TUNE = [[-5, 1], [0, 1.5], [0, .5], [0, 1], [4, 1], [2, 1.5], [0, .5], [2, 1], [4, 1], [0, 1.5], [0, .5], [4, 1], [7, 1], [9, 3],
    [9, 1], [7, 1.5], [4, .5], [4, 1], [0, 1], [2, 1.5], [0, .5], [2, 1], [4, 1], [0, 1.5], [-3, .5], [-3, 1], [-5, 1], [0, 3]];
  function playTune() {
    let at = 0.9;
    for (const [n, beats] of TUNE) {
      const f = 349.23 * 2 ** (n / 12), len = beats * 0.4;
      tone(f * 2, { at, len: len + 0.35, vol: 0.2 });
      tone(f, { at, len: len + 0.2, vol: 0.12, type: 'sine' });
      at += len;
    }
  }
  $('#mute').onclick = (e) => {
    muted = !muted;
    out.gain.value = muted ? 0 : 0.5;
    e.currentTarget.textContent = muted ? 'Sound off' : 'Sound on';
    e.currentTarget.setAttribute('aria-pressed', muted);
  };

  /* ---------- Scenes and dialogue ---------- */
  let scene = null;
  const DARK = { call: '#2443e6', midnight: '#0c1030' };
  const LIGHT = { make: '#ffd23f', evict: '#ffd23f', pack: '#ff9ecb' };
  let px = innerWidth / 2, py = innerHeight / 2;
  addEventListener('pointerdown', (e) => { px = e.clientX; py = e.clientY; }, true);

  function go(id) {
    const prev = scene;
    scene = $('#' + id);
    scene.style.setProperty('--x', px + 'px');
    scene.style.setProperty('--y', py + 'px');
    scene.hidden = false;
    $('meta[name=theme-color]').content = DARK[id] || LIGHT[id];
    $('#mute').classList.toggle('light', id in DARK);
    $('#tap').classList.toggle('light', id in DARK);
    if (!prev) return Promise.resolve();
    scene.classList.add('in');
    return wait(calm ? 0 : 720).then(() => { prev.hidden = true; scene.classList.remove('in'); });
  }

  let sayId = 0;
  // Types a line into the scene's bubble. `skip` lets a tap finish it early.
  async function say(text, { low = false, skip = null } = {}) {
    const id = ++sayId, bubble = $('.bubble', scene), who = low ? $('#six') : $('.hero', scene);
    bubble.hidden = false;
    bubble.innerHTML = '<span class="sr" aria-live="polite"></span><span aria-hidden="true"></span>';
    const [sr, shown] = bubble.children;
    sr.textContent = text;
    if (!calm) {
      who && who.classList.add('talking');
      for (let i = 1; i <= text.length && id === sayId && !(skip && skip.done); i++) {
        shown.textContent = text.slice(0, i);
        if (i % 3 === 1) sfx.blip(low);
        await wait(26);
      }
      who && who.classList.remove('talking');
    }
    if (id === sayId) shown.textContent = text;
  }
  // Says a line, then waits for a tap. A tap mid-line finishes the line first.
  async function sayTap(text) {
    const here = scene, skip = { done: false };
    let next, typed = false;
    const tapped = new Promise((r) => { next = r; });
    const onTap = (e) => {
      if (e.target.closest('#mute')) return;
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      if (!typed) { skip.done = true; return; }
      next();
    };
    here.addEventListener('click', onTap);
    addEventListener('keydown', onTap);
    await say(text, { skip });
    typed = true;
    $('#tap').hidden = false;
    await tapped;
    $('#tap').hidden = true;
    here.removeEventListener('click', onTap);
    removeEventListener('keydown', onTap);
  }
  const clicked = (el) => new Promise((r) => el.addEventListener('click', r, { once: true }));

  /* ---------- 1. The call ---------- */
  async function call(card) {
    await go('call');
    const no = $('#decline'), label = $('#declineText');
    const excuses = ['Too slow', 'Nope', 'Other one', 'Fine, answer'];
    let dodges = 0;
    await new Promise((answered) => {
      $('#answer').onclick = answered;
      no.onclick = () => {
        if (dodges >= excuses.length) return answered();
        label.textContent = excuses[dodges++];
        buzz(20);
        if (dodges === excuses.length) {
          no.style.transform = '';
          no.className = 'round yes';
          no.innerHTML = $('#answer').innerHTML;
          no.setAttribute('aria-label', 'Answer');
          return;
        }
        const home = no.parentElement.getBoundingClientRect(), size = 76;
        const hx = home.left + (home.width - size) / 2;
        const tx = 16 + Math.random() * (innerWidth - size - 32), ty = innerHeight * (0.12 + Math.random() * 0.5);
        no.style.transform = `translate(${tx - hx}px, ${ty - home.top}px)`;
      };
    });
    startAudio();
    sfx.pop();
    buzz(30);
    $('.callbar').hidden = true;
    scene.classList.add('live');
    $('.hero', scene).classList.remove('ringing');
    $('#callState').textContent = '7 from 2027';
    const t0 = Date.now(), sub = $('#callSub');
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); sub.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
    tick();
    const clock = setInterval(tick, 500);

    await sayTap(`hi! is this ${card.to}?`);
    await sayTap(card.joke ? `${card.from} warned me about you. something about “${card.joke}”?` : `${card.from} said to call you first. apparently you’re the fun one.`);
    await sayTap('I’m 7. the new bit of 2027. it’s my first day and I ironed everything.');
    await say('one tiny problem. 6 won’t get out of my spot.');
    const next = $('.next', scene);
    next.hidden = false;
    await clicked(next);
    clearInterval(clock);
  }

  /* ---------- 2. Throw 6 out ---------- */
  async function evict() {
    await go('evict');
    const six = $('#six'), hint = $('#evictHint');
    for (let round = 0; round < EXCUSES.length; round++) {
      six.classList.toggle('as9', round === 1);
      await throwRound(six, round);
      hint.textContent = ['He’s back', 'One more time', ''][round];
      $('.bubble', scene).hidden = true;
      sayId++;
      await wait(650);
    }
    six.hidden = true;
    const seven = $('#seven');
    seven.hidden = false;
    seven.classList.add('land', 'hero-7');
    await wait(calm ? 0 : 310);
    sfx.thud(); buzz([40, 40, 60]);
    if (!calm) $('.year').classList.add('jolt');
    await wait(420);
    sfx.yay();
    await sayTap('you just threw out an entire year.');
    await sayTap('I’m a little scared of you. this is going to be great.');
  }

  function throwRound(six, round) {
    return new Promise((done) => {
      const s = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, mode: 'spring' };
      if (round === 1) s.y = -innerHeight;
      if (round === 2) s.x = innerWidth;
      let taps = 0, last = performance.now(), grab = null, trail = [], thrownAt = 0;
      const line = say(EXCUSES[round], { low: true });
      void line;

      const fling = (vx, vy) => {
        const speed = Math.hypot(vx, vy) || 1, k = Math.min(3200, Math.max(1500, speed)) / speed;
        Object.assign(s, { vx: vx * k, vy: vy * k, vr: (vx >= 0 ? 1 : -1) * 900, mode: 'fly' });
        thrownAt = performance.now();
        sfx.throw(); buzz(40);
      };
      six.onpointerdown = (e) => {
        if (s.mode === 'fly') return;
        try { six.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
        grab = { id: e.pointerId, x: e.clientX - s.x, y: e.clientY - s.y, sx: e.clientX, sy: e.clientY };
        trail = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
        s.mode = 'drag';
      };
      six.onpointermove = (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        s.x = e.clientX - grab.x; s.y = e.clientY - grab.y;
        trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
        if (trail.length > 6) trail.shift();
      };
      six.onpointerup = six.onpointercancel = (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        const dx = e.clientX - grab.sx, dy = e.clientY - grab.sy, moved = Math.hypot(dx, dy);
        const a = trail[0], b = trail[trail.length - 1], dt = Math.max(16, performance.now() - a.t) / 1000;
        const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
        grab = null;
        s.mode = 'spring'; s.vx = vx; s.vy = vy;
        if (e.type === 'pointercancel') return;
        if (moved < 10) {
          if (taps >= POKES.length) fling(900, -1400);
          else say(POKES[taps++], { low: true });
        } else if (Math.hypot(vx, vy) > 450) fling(vx, vy);
        else if (moved > innerWidth * 0.3) fling(dx, dy);
      };
      // Keyboard and assistive tech: activating 6 throws him.
      six.onclick = (e) => { if (e.detail === 0 && s.mode !== 'fly') fling(900, -1400); };

      requestAnimationFrame(function step(now) {
        const dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        if (s.mode === 'spring') {
          s.vx += (-170 * s.x - 15 * s.vx) * dt; s.vy += (-170 * s.y - 15 * s.vy) * dt;
          s.x += s.vx * dt; s.y += s.vy * dt; s.r *= 0.85;
        } else if (s.mode === 'drag') {
          s.r += (Math.max(-28, Math.min(28, s.x * 0.12)) - s.r) * 0.25;
        } else {
          s.vy += 1500 * dt;
          s.x += s.vx * dt; s.y += s.vy * dt; s.r += s.vr * dt;
        }
        six.style.transform = `translate(${s.x}px, ${s.y}px) rotate(${s.r}deg)`;
        if (s.mode === 'fly') {
          const b = six.getBoundingClientRect();
          const gone = b.right < 0 || b.left > innerWidth || b.top > innerHeight || now - thrownAt > 2600;
          if (gone) {
            six.onpointerdown = six.onpointermove = six.onpointerup = six.onpointercancel = six.onclick = null;
            six.style.transform = 'translate(-300vw, 0)';
            return done();
          }
        }
        requestAnimationFrame(step);
      });
    });
  }

  /* ---------- 3. Pack for the year ---------- */
  async function pack() {
    const box = $('#items'), next = $('#pack .next'), picks = [];
    for (const [name, reply] of ITEMS) {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = name;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        const at = picks.indexOf(name);
        if (at < 0 && picks.length === 3) { say('my bag only has room for 3.'); return; }
        if (at < 0) { picks.push(name); sfx.pop(); buzz(15); } else picks.splice(at, 1);
        b.setAttribute('aria-pressed', at < 0);
        next.disabled = picks.length < 3;
        next.textContent = next.disabled ? `Pick ${3 - picks.length}${picks.length ? ' more' : ''}` : 'Zip the bag';
        say(at < 0 ? (picks.length === 3 ? 'that’s not a plan, that’s a police report. perfect.' : reply) : 'ok, unpacking that.');
      };
      box.append(b);
    }
    await go('pack');
    say('help me pack for the year. what are we bringing?');
    await clicked(next);
    return picks;
  }

  /* ---------- 4. Midnight ---------- */
  const COLORS = ['#ffd23f', '#ff5fa8', '#ff7a1a', '#7fe3ff', '#fff8e7', '#8dff9e'];
  function makeSky(name) {
    const cv = $('#sky'), c = cv.getContext('2d');
    let W, H, dpr, parts = [], charge = 0, last = performance.now(), nameAt = Infinity;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    addEventListener('resize', resize);

    const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];
    function burst(x, y, n = 70) {
      if (parts.length > 1500) return;
      const a = pick(), b = pick(), power = 150 + Math.random() * 130, ringed = Math.random() < 0.35;
      for (let i = 0; i < n; i++) {
        const t = Math.random() * Math.PI * 2, v = power * (ringed ? 1 : Math.sqrt(Math.random()));
        parts.push({ x, y, vx: Math.cos(t) * v, vy: Math.sin(t) * v, life: 0, max: 1 + Math.random() * 0.8, color: i % 3 ? a : b, size: 2.6 });
      }
    }
    function rocket(x, y) {
      parts.push({ x, y: H, vx: 0, vy: 0, life: 0, max: 0.45, color: '#fff8e7', size: 3, rocket: y });
    }
    // Spark positions that spell the name, sampled from the text drawn off-screen.
    function namePoints() {
      const o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true });
      const font = (px) => `${px}px Bagel, Gabarito, sans-serif`;
      g.font = font(100);
      const lines = name.length > 9 ? name.split(/\s+/) : [name];
      const widest = Math.max(...lines.map((l) => g.measureText(l).width));
      const size = Math.min(150 / lines.length ** 0.7, 100 * (Math.min(W, 640) * 0.86) / widest);
      o.width = W; o.height = Math.ceil(size * (lines.length + 0.6));
      g.font = font(size); g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, W / 2, o.height / 2 + (i - (lines.length - 1) / 2) * size));
      const data = g.getImageData(0, 0, o.width, o.height).data, pts = [];
      const gap = Math.max(2.5, size / 24);
      for (let y = 0; y < o.height; y += gap) for (let x = 0; x < W; x += gap) {
        if (data[((y | 0) * o.width + (x | 0)) * 4 + 3] > 128) pts.push([x, y - o.height / 2]);
      }
      return { pts, gap };
    }
    function spell() {
      const cx = W / 2, cy = H * 0.24 + 20, { pts, gap } = namePoints();
      for (const [x, y] of pts) {
        parts.push({ x: cx, y: cy, cx, cy, tx: x, ty: cy + y, vx: 0, vy: 0, life: 0, max: 8.2 + Math.random() * 0.9, hold: 7 + Math.random() * 0.5,
          color: COLORS[Math.floor((x / W) * 4 + Math.random() * 0.8) % COLORS.length], size: Math.max(2.2, gap * 0.72), ph: Math.random() * 6 });
      }
      nameAt = 9.4;
    }

    (function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000 || 0);
      last = now;
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = 'rgba(0,0,0,.24)';
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
      if (charge > 0) {
        const h = $('#hold').getBoundingClientRect(), hx = h.left + h.width / 2, hy = h.top + h.height / 2;
        for (let i = 0; i < 1 + charge * 5; i++) {
          const t = Math.random() * Math.PI * 2, d = 120 + Math.random() * 180;
          parts.push({ x: hx + Math.cos(t) * d, y: hy + Math.sin(t) * d, vx: -Math.cos(t) * d * 2.2, vy: -Math.sin(t) * d * 2.2, life: 0, max: 0.42, color: pick(), size: 2.6, free: true });
        }
      }
      nameAt -= dt;
      if (nameAt <= 0) spell();
      const alive = [];
      for (const p of parts) {
        p.life += dt;
        if (p.life >= p.max) { if (p.rocket !== undefined) { burst(p.x, p.rocket); boom(0.28); } continue; }
        let alpha = 1;
        if (p.rocket !== undefined) p.y = H + (p.rocket - H) * (1 - (1 - p.life / p.max) ** 2);
        else if (p.tx !== undefined && p.life < p.hold) {
          const k = calm ? 1 : 1 - 2 ** (-9 * Math.min(1, p.life / 1.1));
          p.x = p.cx + (p.tx - p.cx) * k; p.y = p.cy + (p.ty - p.cy) * k;
          alpha = 0.78 + 0.22 * Math.sin(p.life * 5 + p.ph);
        } else {
          if (!p.free) { p.vy += 130 * dt; p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.5 * dt; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          alpha = p.tx !== undefined ? 1 - (p.life - p.hold) / (p.max - p.hold) : 1 - (p.life / p.max) ** 2;
        }
        c.globalAlpha = Math.max(0, alpha);
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size / 1.6, 0, 7); c.fill();
        alive.push(p);
      }
      c.globalAlpha = 1;
      parts = alive;
      requestAnimationFrame(frame);
    })(last);

    return { burst, rocket, spell, setCharge: (v) => { charge = v; }, size: () => [W, H] };
  }

  function holdToStart(sky) {
    const btn = $('#hold'), ring = $('#ring'), text = $('#holdText'), NEED = 2700;
    btn.hidden = false;
    return new Promise((done) => {
      let from = 0, count = 0, finished = false;
      const down = () => { if (from || finished) return; from = performance.now(); count = 0; btn.classList.add('down'); requestAnimationFrame(step); };
      const up = () => {
        if (!from || finished) return;
        from = 0; sky.setCharge(0); ring.style.strokeDashoffset = 100;
        btn.classList.remove('down'); text.textContent = 'Hold';
        say('don’t let go! it’s holding up the whole year.');
      };
      function step(now) {
        if (!from) return;
        const k = Math.min(1, Math.max(0, now - from) / NEED), n = Math.min(3, Math.floor(k * 3) + 1);
        ring.style.strokeDashoffset = 100 - k * 100;
        sky.setCharge(calm ? 0 : k);
        if (n !== count) { count = n; text.textContent = 4 - n; tone(330 * 1.26 ** n, { len: 0.2, vol: 0.4 }); buzz(30); }
        if (k < 1) return requestAnimationFrame(step);
        finished = true;
        sky.setCharge(0);
        btn.hidden = true;
        done();
      }
      btn.onpointerdown = (e) => { try { btn.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } down(); };
      btn.onpointerup = btn.onpointercancel = up;
      btn.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) down(); } };
      btn.onkeyup = btn.onblur = up;
      btn.oncontextmenu = (e) => e.preventDefault();
    });
  }

  async function midnight(card, picks) {
    const sky = makeSky(card.to);
    await go('midnight');
    const early = new Date() < new Date(2027, 0, 1);
    await sayTap(early ? 'it’s not midnight yet. let’s do it early. I won’t tell.' : 'bag’s packed. it’s officially my turn.');
    say('this last bit needs a human. hold the button.');
    await holdToStart(sky);

    sayId++;
    $('.bubble', scene).hidden = true;
    scene.classList.add('lit');
    await document.fonts.load('80px Bagel', card.to).catch(() => {});
    boom(0.9); buzz([80, 40, 160]);
    sky.spell();
    playTune();
    $('#hny').hidden = false;
    const show = () => { const [w, h] = sky.size(); sky.rocket(w * (0.12 + Math.random() * 0.76), h * (0.06 + Math.random() * 0.34)); };
    if (!calm) { [350, 700, 1000, 1500, 2100].forEach((ms) => setTimeout(show, ms)); setInterval(() => { if (!document.hidden) show(); }, 2600); }
    $('#sky').onpointerdown = (e) => { sky.burst(e.clientX, e.clientY, 80); boom(0.35); buzz(20); };

    await wait(3200);
    $('#skyHint').hidden = false;
    await wait(3200);
    const next = $('.next', scene);
    next.textContent = `Read ${card.from}’s note`;
    next.hidden = false;
    await clicked(next);
    next.hidden = true;
    $('#skyHint').hidden = true;
    note(card, picks);
  }

  /* ---------- 5. The note ---------- */
  function note(card, picks) {
    $('#noteTo').textContent = `${card.to},`;
    $('#noteText').textContent = card.note;
    $('#noteFrom').textContent = card.from;
    let choice = null;
    const reply = $('#reply');
    reply.textContent = `Tell ${card.from} that 6 is gone`;
    COUPONS.forEach((name) => {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = name; b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        choice = choice === name ? null : name;
        [...$('#coupons').children].forEach((x) => x.setAttribute('aria-pressed', x.textContent === choice));
        reply.textContent = choice ? `Claim it from ${card.from}` : `Tell ${card.from} that 6 is gone`;
        sfx.pop();
      };
      $('#coupons').append(b);
    });
    reply.onclick = async () => {
      const text = `I threw 6 out. 2027 is packed with ${picks[0]}, ${picks[1]} and ${picks[2]}.` + (choice ? ` Also, I'm claiming ${choice[0].toLowerCase() + choice.slice(1)}.` : '') + ' Happy New Year!';
      if (navigator.share) {
        try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    };
    $('#again').onclick = () => location.reload();
    try { $('#edit').hidden = !sessionStorage.getItem('newYear2027.maker'); } catch (e) { /* storage blocked */ }
    $('#note').hidden = false;
  }

  /* ---------- Making the link ---------- */
  // The card lives in the part after #, which browsers never send to a server.
  const encode = (card) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(card)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function decode(hash) {
    try {
      const raw = atob(hash.replace(/-/g, '+').replace(/_/g, '/'));
      const card = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (ch) => ch.charCodeAt(0))));
      const s = (v, max) => String(v || '').trim().slice(0, max);
      const clean = { to: s(card.to, 18), from: s(card.from, 24), joke: s(card.joke, 60), note: s(card.note, 420) };
      return clean.to && clean.from && clean.note ? clean : null;
    } catch (e) { return null; }
  }
  function make() {
    go('make');
    const form = $('#form'), made = $('#made'), link = $('#link'), copy = $('#copy');
    form.note.value = DEFAULT_NOTE;
    try {
      const draft = JSON.parse(localStorage.getItem('newYear2027.draft') || 'null');
      if (draft) for (const k of ['to', 'from', 'joke', 'note']) form[k].value = draft[k] || '';
    } catch (e) { /* storage blocked */ }
    form.oninput = () => { made.hidden = true; };
    form.onsubmit = (e) => {
      e.preventDefault();
      const card = {};
      for (const k of ['to', 'from', 'joke', 'note']) card[k] = form[k].value.trim();
      const hash = encode(card);
      if (!decode(hash)) return;
      try { localStorage.setItem('newYear2027.draft', JSON.stringify(card)); sessionStorage.setItem('newYear2027.maker', '1'); } catch (err) { /* storage blocked */ }
      link.value = location.href.split('#')[0] + '#' + hash;
      $('#preview').href = '#' + hash;
      $('#localwarn').hidden = !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/.test(location.hostname);
      copy.textContent = 'Copy link';
      made.hidden = false;
      made.scrollIntoView({ block: 'end' });
    };
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(link.value); } catch (e) { link.select(); document.execCommand('copy'); }
      copy.textContent = 'Copied';
    };
  }

  addEventListener('hashchange', () => location.reload());
  const card = decode(location.hash.slice(1));
  if (!card) make();
  else (async () => { await call(card); await evict(); const picks = await pack(); await midnight(card, picks); })();
})();
