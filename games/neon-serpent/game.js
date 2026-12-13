(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------------
  const BOARDS = {
    '24x16': { cols: 24, rows: 16 },
    '30x20': { cols: 30, rows: 20 },
    '36x24': { cols: 36, rows: 24 },
    '45x30': { cols: 45, rows: 30 },
  };
  const BOARD_ORDER = ['24x16', '30x20', '36x24', '45x30'];
  const DEFAULT_BOARD = '36x24';
  // Speeds are in moves per second. The chosen tier is the starting speed; every level adds
  // MPS_PER_LEVEL, so the snake climbs through the tiers as you progress.
  const SPEED_MPS = { chill: 6, normal: 8, fast: 10.5, insane: 13.5 };
  const SPEED_ORDER = ['chill', 'normal', 'fast', 'insane'];
  const SPEED_LABEL = { chill: 'Chill', normal: 'Normal', fast: 'Fast', insane: 'Insane' };
  const MPS_PER_LEVEL = 0.55;
  const MAX_MPS = 16;
  const DEFAULT_SPEED = 'chill';

  // Obstacle density multiplies how many blockers each level adds. Like speed, the chosen tier is
  // the starting density and it grows by OBSTACLE_PER_LEVEL every level.
  const OBSTACLE_LEVEL = { sparse: 0.6, normal: 1, dense: 1.45, chaos: 2 };
  const OBSTACLE_ORDER = ['sparse', 'normal', 'dense', 'chaos'];
  const OBSTACLE_LABEL = { sparse: 'Sparse', normal: 'Normal', dense: 'Dense', chaos: 'Chaos' };
  const OBSTACLE_PER_LEVEL = 0.12;
  const MAX_OBSTACLE = 2.6;
  const DEFAULT_OBSTACLES = 'normal';
  const SETTINGS_VERSION = 2;
  const CONTROL_LABEL = { both: 'Keyboard + Mouse', keys: 'Keyboard', mouse: 'Mouse' };

  let COLS = BOARDS[DEFAULT_BOARD].cols;
  let ROWS = BOARDS[DEFAULT_BOARD].rows;

  const FOODS_PER_LEVEL = 5;
  const POWER_MS = 6000;
  const TOP_LIMIT = 5;
  const RECENT_LIMIT = 10;
  const HISTORY_KEY = 'neonSerpent.history.v1';
  const SETTINGS_KEY = 'neonSerpent.settings.v1';
  const MAX_PARTICLES = 700;
  const PI2 = Math.PI * 2;
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, Arial, sans-serif';

  const DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };
  const KEY_CODES = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  const KEY_NAMES = {
    ArrowUp: 'up', Up: 'up', w: 'up', W: 'up',
    ArrowDown: 'down', Down: 'down', s: 'down', S: 'down',
    ArrowLeft: 'left', Left: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', Right: 'right', d: 'right', D: 'right',
  };
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  const SHAPES = [
    [[0, 0]],
    [[0, 0], [1, 0]],
    [[0, 0], [0, 1]],
    [[0, 0], [1, 0], [2, 0]],
    [[0, 0], [0, 1], [0, 2]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [1, 1]],
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
  ];

  const ITEMS = [
    { type: 'star', weight: 40, life: 6500 },
    { type: 'ghost', weight: 20, life: 7000 },
    { type: 'slow', weight: 20, life: 7000 },
    { type: 'shrink', weight: 20, life: 7000 },
  ];

  const FRUITS = [
    { light: '#ffd1dc', mid: '#ff2d6f', dark: '#9f0a3d', leaf: '#4ade80', glow: 'red', burst: '#ff5c8a' },
    { light: '#ffe8b8', mid: '#ff8a1f', dark: '#c2410c', leaf: '#22c55e', glow: 'orange', burst: '#ffb347' },
    { light: '#f4ffc9', mid: '#a3e635', dark: '#3f6212', leaf: '#15803d', glow: 'lime', burst: '#d9f99d' },
    { light: '#dbeafe', mid: '#3b82f6', dark: '#1e3a8a', leaf: '#34d399', glow: 'blue', burst: '#93c5fd' },
    { light: '#fae8ff', mid: '#d946ef', dark: '#701a75', leaf: '#4ade80', glow: 'pink', burst: '#f0abfc' },
  ];

  const CRYSTAL_HUES = [190, 275, 322, 95, 45];
  const CRYSTAL_GLOW = ['cyan', 'purple', 'pink', 'lime', 'gold'];
  const MOSS = ['rgba(110,231,183,0.8)', 'rgba(244,114,182,0.8)', 'rgba(250,204,21,0.8)'];
  const DRONE_COLORS = [
    { ring: '#ff2d6f', dot: '#ffb3c9', glow: 'drone' },
    { ring: '#ff8a1f', dot: '#ffd8a8', glow: 'orange' },
    { ring: '#22d3ff', dot: '#bdf3ff', glow: 'cyan' },
    { ring: '#a855f7', dot: '#ead9ff', glow: 'purple' },
  ];
  const POOLS = {
    lava: { edge: '#7a1d06', body: '#ff5a1f', core: '255,210,90', bubble: '255,240,180', glow: 'orange' },
    acid: { edge: '#14532d', body: '#4ade30', core: '230,255,120', bubble: '240,255,200', glow: 'lime' },
  };

  const CAUSES = {
    wall: 'You crashed into the force-field wall.',
    self: 'You bit your own tail!',
    crystal: 'Shattered against a crystal.',
    rock: 'Smashed into a boulder.',
    lava: 'Melted in a lava pool.',
    acid: 'Dissolved in a toxic acid pool.',
    drone: 'Caught by a patrol drone.',
    saw: 'Sliced by a buzz-saw.',
    laser: 'Zapped by a laser gate.',
    emitter: 'Crashed into a laser emitter.',
  };

  const THEMES = {
    dark: {
      clear: '#070720', bgInner: '#1d1452', bgOuter: '#06061a', washA: 'rgba(255,45,140,0.10)', washB: 'rgba(34,211,255,0.10)',
      checkerA: 0.06, checkerS: 95, dotL: 72, dotA: 0.28, vignette: 'rgba(0,0,0,0.45)', border: 'rgba(190,150,255,0.45)',
      blend: 'lighter', snakeL: 56, snakeS: 95, snakeOutline: null, outline: null, glowMul: 1,
      textStroke: 'rgba(0,0,0,0.6)', subText: '#f1eeff', subStroke: 'rgba(0,0,0,0.6)', flash: '#ffffff',
      laserOff: 'rgba(255,80,140,0.18)', emitter: '#2a2458', emitterStroke: '#6b5fb5', droneBody: '#1b1035',
      pointer: '255,61,154', meta: '#070720',
    },
    // Light mode: calm neutral board, dark outlines and softer glows so colours read as solid shapes.
    light: {
      clear: '#f3f1fa', bgInner: '#fdfcff', bgOuter: '#e6e1f5', washA: 'rgba(255,45,140,0.04)', washB: 'rgba(34,180,255,0.05)',
      checkerA: 0.05, checkerS: 55, dotL: 45, dotA: 0.22, vignette: 'rgba(60,40,140,0.10)', border: 'rgba(110,60,220,0.5)',
      blend: 'source-over', snakeL: 44, snakeS: 90, snakeOutline: 'rgba(28,14,64,0.7)', outline: 'rgba(32,18,72,0.75)', glowMul: 0.4,
      textStroke: 'rgba(32,18,72,0.85)', subText: '#2a1a5e', subStroke: 'rgba(255,255,255,0.95)', flash: '#7a3cf0',
      laserOff: 'rgba(200,30,90,0.35)', emitter: '#ffffff', emitterStroke: '#4c3d8f', droneBody: '#ffffff',
      pointer: '200,10,100', meta: '#f6f3ff',
    },
  };

  // ---------------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx;
  const stage = $('stage');
  const ui = {
    score: $('score'), best: $('best'), level: $('level'), length: $('length'),
    overlay: $('overlay'), power: $('power'), powerName: $('powerName'), powerBar: $('powerBar'),
    history: $('history'), games: $('games'), bestBig: $('bestBig'), bestMeta: $('bestMeta'),
    finalScore: $('finalScore'), finalBest: $('finalBest'), finalLevel: $('finalLevel'),
    finalLength: $('finalLength'), deathCause: $('deathCause'), newRecord: $('newRecord'),
    btnPause: $('btnPause'), btnMute: $('btnMute'), btnTheme: $('btnTheme'), boardInfo: $('boardInfo'),
    speedFill: $('speedFill'), speedNow: $('speedNow'), speedLevel: $('speedLevel'), speedMeter: $('speedMeter'),
    obstacleFill: $('obstacleFill'), obstacleNow: $('obstacleNow'), obstacleLevel: $('obstacleLevel'), obstacleMeter: $('obstacleMeter'),
    topbar: document.querySelector('.topbar'),
  };

  // ---------------------------------------------------------------------------
  // Utils
  // ---------------------------------------------------------------------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const cellKey = (x, y) => y * COLS + x;
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  const areaScale = () => (COLS * ROWS) / 600;
  const easeOutBack = (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  const prng = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function poly(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  }
  function starPath(c, spikes, R, r) {
    c.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + (i * Math.PI) / spikes;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
  }
  function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, PI2);
  }

  // ---------------------------------------------------------------------------
  // Settings & storage
  // ---------------------------------------------------------------------------
  const settings = (() => {
    const systemTheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    const out = {
      v: SETTINGS_VERSION, control: 'both', muted: false, speed: DEFAULT_SPEED,
      obstacles: DEFAULT_OBSTACLES, board: DEFAULT_BOARD, theme: systemTheme,
    };
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY));
      if (s && typeof s === 'object') {
        if (CONTROL_LABEL[s.control]) out.control = s.control;
        // Older saves predate the Chill default, so only honour speeds saved by this version.
        if (s.v === SETTINGS_VERSION && SPEED_MPS[s.speed]) out.speed = s.speed;
        if (OBSTACLE_LEVEL[s.obstacles]) out.obstacles = s.obstacles;
        if (BOARDS[s.board]) out.board = s.board;
        if (THEMES[s.theme]) out.theme = s.theme;
        out.muted = !!s.muted;
      }
    } catch (e) { /* storage unavailable */ }
    return out;
  })();
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }
  let P = THEMES[settings.theme];

  let memHistory = null;
  function emptyHistory() { return { top: [], recent: [], games: 0 }; }
  function loadHistory() {
    let h = null;
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) h = JSON.parse(raw);
    } catch (e) { h = null; }
    if (!h || !Array.isArray(h.top) || !Array.isArray(h.recent)) h = memHistory || emptyHistory();
    h.top = h.top.slice(0, TOP_LIMIT);
    return h;
  }
  function saveHistory(h) {
    memHistory = h;
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (e) { /* ignore */ }
  }
  let bestCache = (() => { const h = loadHistory(); return h.top.length ? h.top[0].score : 0; })();

  // ---------------------------------------------------------------------------
  // Sound (tiny Web Audio synth, no assets)
  // ---------------------------------------------------------------------------
  const Sound = (() => {
    let ac = null;
    function ensure() {
      try {
        if (!ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) ac = new AC();
        }
        if (ac && ac.state === 'suspended') ac.resume();
      } catch (e) { ac = null; }
    }
    function tone(freq, dur, type, vol, slideTo, delay) {
      if (settings.muted || !ac) return;
      try {
        const t = ac.currentTime + (delay || 0);
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g);
        g.connect(ac.destination);
        o.start(t);
        o.stop(t + dur + 0.05);
      } catch (e) { /* ignore */ }
    }
    return {
      ensure,
      eat() { tone(660, 0.09, 'square', 0.045, 990); },
      bonus() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, 0, i * 0.06)); },
      power() { tone(300, 0.35, 'sine', 0.07, 900); tone(450, 0.3, 'triangle', 0.03, 1200, 0.05); },
      shrink() { tone(900, 0.25, 'sine', 0.06, 300); },
      level() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.035, 0, i * 0.08)); },
      record() { [659, 880, 1319].forEach((f, i) => tone(f, 0.2, 'triangle', 0.06, 0, i * 0.09)); },
      die() { tone(260, 0.6, 'sawtooth', 0.07, 60); tone(130, 0.5, 'square', 0.04, 40, 0.05); },
      turn() { tone(420, 0.03, 'triangle', 0.012); },
      zap() { tone(1400, 0.12, 'sawtooth', 0.01, 700); },
      poof() { tone(500, 0.12, 'sine', 0.025, 200); },
      click() { tone(880, 0.05, 'triangle', 0.03); },
    };
  })();

  // ---------------------------------------------------------------------------
  // Sizing, background and sprite cache
  // ---------------------------------------------------------------------------
  let cell = 24, W = 0, H = 0, dpr = 1;
  const bg = document.createElement('canvas');
  const sprites = { glow: {} };

  const compactQuery = window.matchMedia ? window.matchMedia('(max-width: 820px), (max-height: 520px)') : null;
  const isCompact = () => (compactQuery ? compactQuery.matches : window.innerWidth <= 820);

  // On phones the board takes 90% of the screen height (the compact header fits in the rest).
  function availableBoardSize() {
    const w = stage.clientWidth || window.innerWidth;
    if (isCompact()) {
      const top = ui.topbar.offsetHeight || 0;
      const h = Math.floor(Math.min(window.innerHeight * 0.9, window.innerHeight - top - 14));
      return { w, h: Math.max(200, h) };
    }
    const docTop = stage.getBoundingClientRect().top + (window.pageYOffset || 0);
    const infoH = ui.boardInfo.offsetHeight || 0;
    return { w, h: Math.max(260, window.innerHeight - docTop - infoH - 30) };
  }

  // Desktop boards are fixed 3:2 grids. On compact screens the density setting fixes the number
  // of cells across the short side and the long side stretches to fill the available area.
  function computeGrid() {
    const b = BOARDS[settings.board];
    if (!isCompact()) return { cols: b.cols, rows: b.rows };
    const a = availableBoardSize();
    const short = b.rows;
    const long = clamp(Math.round(short * Math.max(a.w, a.h) / Math.min(a.w, a.h)), short, short * 3);
    return a.h >= a.w ? { cols: short, rows: long } : { cols: long, rows: short };
  }

  // The canvas keeps the same on-screen size for every board density; denser boards simply
  // get smaller cells, i.e. the view "zooms out".
  function fitCanvas() {
    const a = availableBoardSize();
    cell = Math.max(7, Math.min(a.w / COLS, a.h / ROWS));
    W = cell * COLS;
    H = cell * ROWS;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    buildBackground();
    buildSprites();
    renderLegendIcons();
  }

  function buildBackground() {
    bg.width = canvas.width;
    bg.height = canvas.height;
    const b = bg.getContext('2d');
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = b.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, P.bgInner);
    g.addColorStop(1, P.bgOuter);
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);

    const wash = b.createLinearGradient(0, 0, W, H);
    wash.addColorStop(0, P.washA);
    wash.addColorStop(0.5, 'rgba(0,0,0,0)');
    wash.addColorStop(1, P.washB);
    b.fillStyle = wash;
    b.fillRect(0, 0, W, H);

    // A soft rainbow drifts diagonally across the checkerboard.
    const span = COLS + ROWS;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if ((x + y) % 2 !== 0) continue;
        const hue = Math.round(((x + y) / span) * 300 + 300) % 360;
        b.fillStyle = 'hsla(' + hue + ',' + P.checkerS + '%,62%,' + P.checkerA + ')';
        b.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    const dot = Math.max(0.7, cell * 0.045);
    for (let y = 1; y < ROWS; y++) {
      for (let x = 1; x < COLS; x++) {
        const hue = Math.round(((x + y) / span) * 300 + 300) % 360;
        b.fillStyle = 'hsla(' + hue + ',90%,' + P.dotL + '%,' + P.dotA + ')';
        circle(b, x * cell, y * cell, dot);
        b.fill();
      }
    }
    const v = b.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, P.vignette);
    b.fillStyle = v;
    b.fillRect(0, 0, W, H);
    b.strokeStyle = P.border;
    b.lineWidth = 2;
    b.strokeRect(1, 1, W - 2, H - 2);
  }

  // Sprites are rendered once per resize at the current cell size; `mul` is the sprite
  // size in cells so they can be blitted at any cell size (used by the legend icons).
  function makeSprite(mul, draw) {
    const size = Math.ceil(cell * mul);
    const c = document.createElement('canvas');
    c.width = Math.ceil(size * dpr);
    c.height = Math.ceil(size * dpr);
    const s = c.getContext('2d');
    s.setTransform(dpr, 0, 0, dpr, (size / 2) * dpr, (size / 2) * dpr);
    draw(s, cell);
    return { c, mul };
  }
  function blit(sp, cx, cy, scale, alpha) {
    const sz = sp.mul * cell * (scale === undefined ? 1 : scale);
    if (sz <= 0) return;
    const prev = ctx.globalAlpha;
    if (alpha !== undefined) ctx.globalAlpha = prev * alpha;
    ctx.drawImage(sp.c, cx - sz / 2, cy - sz / 2, sz, sz);
    ctx.globalAlpha = prev;
  }

  const GLOWS = {
    red: '255,45,111', gold: '255,200,40', purple: '168,85,247', cyan: '34,211,255',
    pink: '236,72,220', green: '74,222,128', lime: '163,230,53', blue: '59,130,246',
    orange: '255,120,30', drone: '255,45,111', saw: '255,170,60',
  };

  function outline(s, c, width) {
    if (!P.outline) return;
    s.strokeStyle = P.outline;
    s.lineWidth = Math.max(1, c * (width || 0.06));
    s.lineJoin = 'round';
    s.stroke();
  }

  function buildSprites() {
    const gm = P.glowMul;
    Object.keys(GLOWS).forEach((k) => {
      const rgb = GLOWS[k];
      sprites.glow[k] = makeSprite(3, (s, c) => {
        const r = c * 1.5;
        const g = s.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, 'rgba(' + rgb + ',' + (0.6 * gm).toFixed(3) + ')');
        g.addColorStop(0.4, 'rgba(' + rgb + ',' + (0.2 * gm).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + rgb + ',0)');
        s.fillStyle = g;
        s.fillRect(-r, -r, r * 2, r * 2);
      });
    });

    sprites.crystal = CRYSTAL_HUES.map((hue) => makeSprite(1.2, (s, c) => drawCrystal(s, c, hue)));
    sprites.rock = [1.7, 5.3, 9.1].map((seed, i) => makeSprite(1.2, (s, c) => drawRock(s, c, seed, MOSS[i])));
    sprites.fruit = FRUITS.map((f) => makeSprite(1.4, (s, c) => drawFruit(s, c, f)));

    sprites.star = makeSprite(1.4, (s, c) => {
      const R = c * 0.46;
      const g = s.createRadialGradient(-R * 0.2, -R * 0.3, R * 0.1, 0, 0, R);
      g.addColorStop(0, '#fffbe0');
      g.addColorStop(0.45, '#ffd23f');
      g.addColorStop(1, '#f07800');
      s.fillStyle = g;
      starPath(s, 5, R, R * 0.46);
      s.fill();
      s.strokeStyle = P.outline || 'rgba(255,255,255,0.9)';
      s.lineWidth = Math.max(1, c * 0.045);
      s.lineJoin = 'round';
      s.stroke();
    });

    sprites.ghost = makeSprite(1.4, (s, c) => {
      const r = orb(s, c, '#c084fc', '#5b21b6');
      const gw = r * 0.55;
      s.fillStyle = 'rgba(255,255,255,0.95)';
      s.beginPath();
      s.arc(0, -gw * 0.15, gw, Math.PI, 0);
      s.lineTo(gw, gw * 0.75);
      const step = gw * 0.5;
      for (let k = 0; k < 4; k++) {
        s.lineTo(gw - (k + 0.5) * step, gw * 0.45);
        s.lineTo(gw - (k + 1) * step, gw * 0.75);
      }
      s.closePath();
      s.fill();
      s.fillStyle = '#3b0764';
      circle(s, -gw * 0.35, -gw * 0.15, gw * 0.18); s.fill();
      circle(s, gw * 0.35, -gw * 0.15, gw * 0.18); s.fill();
    });

    sprites.shrink = makeSprite(1.4, (s, c) => {
      const r = orb(s, c, '#67e8f9', '#0e7490');
      s.strokeStyle = '#fff';
      s.lineWidth = Math.max(1.2, c * 0.07);
      s.lineCap = 'round';
      s.lineJoin = 'round';
      const a = r * 0.28;
      s.beginPath();
      s.moveTo(-r * 0.62, -a); s.lineTo(-r * 0.3, 0); s.lineTo(-r * 0.62, a);
      s.moveTo(r * 0.62, -a); s.lineTo(r * 0.3, 0); s.lineTo(r * 0.62, a);
      s.moveTo(-r * 0.1, 0); s.lineTo(r * 0.1, 0);
      s.stroke();
    });

    sprites.slow = makeSprite(1.4, (s, c) => {
      const r = orb(s, c, '#86efac', '#15803d');
      s.strokeStyle = '#fff';
      s.lineWidth = Math.max(1.2, c * 0.06);
      s.lineCap = 'round';
      circle(s, 0, 0, r * 0.55);
      s.stroke();
      s.beginPath();
      s.moveTo(0, 0); s.lineTo(0, -r * 0.38);
      s.moveTo(0, 0); s.lineTo(r * 0.26, r * 0.1);
      s.stroke();
    });

    sprites.saw = makeSprite(1.3, (s, c) => {
      const R = c * 0.47, r = c * 0.35, teeth = 10;
      s.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i * Math.PI) / teeth + (i % 2 ? 0 : 0.12);
        const rad = i % 2 ? r : R;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        if (i) s.lineTo(x, y); else s.moveTo(x, y);
      }
      s.closePath();
      const g = s.createLinearGradient(-R, -R, R, R);
      g.addColorStop(0, '#fdf4ff');
      g.addColorStop(0.5, '#a5b4fc');
      g.addColorStop(1, '#3730a3');
      s.fillStyle = g;
      s.fill();
      outline(s, c, 0.1);
      s.strokeStyle = '#ff8a1f';
      s.lineWidth = Math.max(1, c * 0.045);
      s.stroke();
      s.strokeStyle = 'rgba(30,27,75,0.5)';
      circle(s, 0, 0, r * 0.62);
      s.stroke();
      s.fillStyle = '#1e1b4b';
      circle(s, 0, 0, r * 0.3); s.fill();
      s.fillStyle = '#ff2d6f';
      circle(s, 0, 0, r * 0.13); s.fill();
    });
  }

  function orb(s, c, inner, outer) {
    const r = c * 0.36;
    const g = s.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, inner);
    g.addColorStop(1, outer);
    s.fillStyle = g;
    circle(s, 0, 0, r);
    s.fill();
    s.strokeStyle = P.outline || 'rgba(255,255,255,0.7)';
    s.lineWidth = Math.max(1, c * (P.outline ? 0.06 : 0.04));
    s.stroke();
    return r;
  }

  function drawFruit(s, c, f) {
    const r = c * 0.36;
    const g = s.createRadialGradient(-r * 0.35, -r * 0.3, r * 0.1, 0, r * 0.08, r);
    g.addColorStop(0, f.light);
    g.addColorStop(0.38, f.mid);
    g.addColorStop(1, f.dark);
    s.fillStyle = g;
    circle(s, 0, r * 0.1, r);
    s.fill();
    outline(s, c, 0.06);
    s.strokeStyle = '#6b3b1f';
    s.lineWidth = Math.max(1.2, c * 0.07);
    s.lineCap = 'round';
    s.beginPath();
    s.moveTo(0, -r * 0.7);
    s.quadraticCurveTo(r * 0.1, -r * 1.1, r * 0.25, -r * 1.2);
    s.stroke();
    s.fillStyle = f.leaf;
    s.beginPath();
    s.ellipse(r * 0.5, -r * 0.95, r * 0.38, r * 0.17, -0.5, 0, PI2);
    s.fill();
    s.fillStyle = 'rgba(255,255,255,0.7)';
    s.beginPath();
    s.ellipse(-r * 0.4, -r * 0.25, r * 0.16, r * 0.26, 0.6, 0, PI2);
    s.fill();
  }

  function drawCrystal(s, c, hue) {
    const r = c * 0.46;
    s.fillStyle = 'rgba(0,0,0,0.3)';
    s.beginPath();
    s.ellipse(0, r * 0.88, r * 0.75, r * 0.22, 0, 0, PI2);
    s.fill();
    const pts = [[0, -r], [r * 0.72, -r * 0.35], [r * 0.6, r * 0.7], [0, r * 0.95], [-r * 0.6, r * 0.7], [-r * 0.72, -r * 0.35]];
    const g = s.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, 'hsl(' + hue + ',100%,84%)');
    g.addColorStop(0.5, 'hsl(' + hue + ',95%,58%)');
    g.addColorStop(1, 'hsl(' + hue + ',90%,30%)');
    s.fillStyle = g;
    poly(s, pts);
    s.fill();
    outline(s, c, 0.11);
    s.strokeStyle = 'hsla(' + hue + ',100%,92%,0.95)';
    s.lineWidth = Math.max(1, c * 0.05);
    s.lineJoin = 'round';
    s.stroke();
    s.strokeStyle = 'hsla(' + hue + ',100%,96%,0.5)';
    s.lineWidth = Math.max(0.8, c * 0.03);
    s.beginPath();
    s.moveTo(0, -r); s.lineTo(0, r * 0.95);
    s.moveTo(-r * 0.72, -r * 0.35); s.lineTo(0, r * 0.1); s.lineTo(r * 0.72, -r * 0.35);
    s.moveTo(-r * 0.6, r * 0.7); s.lineTo(0, r * 0.1); s.lineTo(r * 0.6, r * 0.7);
    s.stroke();
    s.fillStyle = 'rgba(255,255,255,0.3)';
    poly(s, [[0, -r], [-r * 0.72, -r * 0.35], [0, r * 0.1]]);
    s.fill();
  }

  function drawRock(s, c, seed, moss) {
    const r = c * 0.44;
    s.fillStyle = 'rgba(0,0,0,0.35)';
    s.beginPath();
    s.ellipse(0, r * 0.85, r * 0.85, r * 0.25, 0, 0, PI2);
    s.fill();
    const n = 9;
    s.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI2;
      const rad = r * (0.8 + 0.2 * prng(seed + i));
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad * 0.92;
      if (i) s.lineTo(x, y); else s.moveTo(x, y);
    }
    s.closePath();
    const g = s.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
    g.addColorStop(0, '#d4d0ee');
    g.addColorStop(0.5, '#7a7499');
    g.addColorStop(1, '#2f2b45');
    s.fillStyle = g;
    s.fill();
    s.strokeStyle = '#1d1a2e';
    s.lineWidth = Math.max(1, c * 0.04);
    s.stroke();
    s.strokeStyle = 'rgba(25,22,40,0.7)';
    s.lineWidth = Math.max(0.8, c * 0.03);
    s.beginPath();
    s.moveTo(r * 0.1, -r * 0.5);
    s.lineTo(-r * 0.05, -r * 0.1);
    s.lineTo(r * 0.2, r * 0.25);
    s.moveTo(-r * 0.05, -r * 0.1);
    s.lineTo(-r * 0.35, r * 0.1);
    s.stroke();
    s.fillStyle = moss;
    s.beginPath();
    s.ellipse(r * 0.35, -r * 0.45, r * 0.24, r * 0.11, 0.4, 0, PI2);
    s.fill();
    s.beginPath();
    s.ellipse(-r * 0.4, r * 0.35, r * 0.14, r * 0.07, -0.3, 0, PI2);
    s.fill();
  }

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  let mode = 'menu'; // menu | playing | paused | over
  let S = null;
  let animT = 0;
  let shake = 0;
  let banner = null;
  const particles = [];
  const floaters = [];
  const pointer = { x: 0, y: 0, active: false, accum: 0, lastX: null, lastY: null };
  let touchStart = null;

  function newGame() {
    const g = computeGrid();
    if (g.cols !== COLS || g.rows !== ROWS || !W) {
      COLS = g.cols;
      ROWS = g.rows;
      fitCanvas();
    }
    const sy = Math.floor(ROWS / 2);
    const snake = [];
    for (let i = 0; i < 4; i++) snake.push({ x: 6 - i, y: sy });
    S = {
      snake,
      prev: snake.map((c) => ({ x: c.x, y: c.y })),
      dir: DIRS.right,
      queue: [],
      grow: 0,
      score: 0,
      level: 1,
      eaten: 0,
      acc: 0,
      time: 0,
      statics: new Map(),
      movers: [],
      lasers: [],
      food: null,
      item: null,
      ghostUntil: 0,
      slowUntil: 0,
      headAngle: 0,
      deathTime: 0,
      cause: '',
      bestAnnounced: false,
    };
    particles.length = 0;
    floaters.length = 0;
    banner = null;
    shake = 0;
    addBlockers(1);
    spawnFood();
  }

  const mpsFor = (level) => Math.min(MAX_MPS, SPEED_MPS[settings.speed] + (level - 1) * MPS_PER_LEVEL);
  const densityFor = (level) => Math.min(MAX_OBSTACLE, OBSTACLE_LEVEL[settings.obstacles] + (level - 1) * OBSTACLE_PER_LEVEL);
  const tierIn = (table, order, value) => {
    let tier = order[0];
    for (let i = 0; i < order.length; i++) if (value >= table[order[i]] - 1e-6) tier = order[i];
    return tier;
  };
  const tierFor = (mps) => tierIn(SPEED_MPS, SPEED_ORDER, mps);
  const obstacleTierFor = (d) => tierIn(OBSTACLE_LEVEL, OBSTACLE_ORDER, d);
  const stepFor = (level) => 1000 / mpsFor(level);
  const getStep = () => stepFor(S.level) * (S.time < S.slowUntil ? 1.6 : 1);
  const isGhost = () => S.time < S.ghostUntil;
  const keysEnabled = () => settings.control !== 'mouse';
  const mouseEnabled = () => settings.control !== 'keys';

  // ---------------------------------------------------------------------------
  // Occupancy & hazards
  // ---------------------------------------------------------------------------
  function moverAt(x, y) {
    for (let i = 0; i < S.movers.length; i++) {
      const m = S.movers[i];
      if (m.x === x && m.y === y) return m;
      // The cell a mover is leaving stays dangerous during the first half of its glide.
      if (m.px === x && m.py === y && (m.t + 1) / m.every <= 0.5) return m;
    }
    return null;
  }
  function laserHit(x, y, includeInactive) {
    for (let i = 0; i < S.lasers.length; i++) {
      const l = S.lasers[i];
      if ((l.ax === x && l.ay === y) || (l.bx === x && l.by === y)) return 'emitter';
      if (includeInactive || l.state === 'on') {
        for (let j = 0; j < l.cells.length; j++) {
          if (l.cells[j].x === x && l.cells[j].y === y) return 'laser';
        }
      }
    }
    return null;
  }
  function hazardType(x, y) {
    const st = S.statics.get(cellKey(x, y));
    if (st) return st.type;
    const m = moverAt(x, y);
    if (m) return m.kind;
    return laserHit(x, y, false);
  }
  function snakeOnCells(cells) {
    for (let i = 0; i < S.snake.length; i++) {
      const s = S.snake[i];
      for (let j = 0; j < cells.length; j++) if (cells[j].x === s.x && cells[j].y === s.y) return true;
    }
    return false;
  }
  function buildOccupancy() {
    const occ = new Set();
    S.snake.forEach((s) => occ.add(cellKey(s.x, s.y)));
    S.statics.forEach((v, k) => occ.add(k));
    S.movers.forEach((m) => { occ.add(cellKey(m.x, m.y)); occ.add(cellKey(m.px, m.py)); });
    S.lasers.forEach((l) => {
      occ.add(cellKey(l.ax, l.ay));
      occ.add(cellKey(l.bx, l.by));
      l.cells.forEach((c) => occ.add(cellKey(c.x, c.y)));
    });
    if (S.food) occ.add(cellKey(S.food.x, S.food.y));
    if (S.item) occ.add(cellKey(S.item.x, S.item.y));
    return occ;
  }
  function buildSolid() {
    const solid = new Set();
    S.statics.forEach((v, k) => solid.add(k));
    S.lasers.forEach((l) => {
      solid.add(cellKey(l.ax, l.ay));
      solid.add(cellKey(l.bx, l.by));
      l.cells.forEach((c) => solid.add(cellKey(c.x, c.y)));
    });
    return solid;
  }
  function nearHead(x, y, minDist) {
    const h = S.snake[0];
    if (Math.abs(x - h.x) + Math.abs(y - h.y) < minDist) return true;
    const d = S.dir;
    for (let i = 1; i <= 7; i++) {
      const fx = h.x + d.x * i, fy = h.y + d.y * i;
      if (Math.abs(x - fx) <= 1 && Math.abs(y - fy) <= 1) return true;
    }
    return false;
  }
  // Blockers keep a one-cell gap from walls and from each other so they never seal off areas.
  function placeable(x, y, occ, solid, minDist) {
    if (x < 1 || y < 1 || x > COLS - 2 || y > ROWS - 2) return false;
    if (occ.has(cellKey(x, y))) return false;
    if (nearHead(x, y, minDist)) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (solid.has(cellKey(x + dx, y + dy))) return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Spawning
  // ---------------------------------------------------------------------------
  function tryPlaceCluster(type, occ, solid) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const shape = pick(SHAPES);
      const ox = randInt(1, COLS - 4), oy = randInt(1, ROWS - 4);
      const cells = shape.map((o) => ({ x: ox + o[0], y: oy + o[1] }));
      if (!cells.every((c) => placeable(c.x, c.y, occ, solid, 5))) continue;
      const variant = type === 'crystal' ? randInt(0, CRYSTAL_HUES.length - 1) : randInt(0, 2);
      cells.forEach((c, i) => {
        const k = cellKey(c.x, c.y);
        S.statics.set(k, { type, x: c.x, y: c.y, born: animT + i * 70, variant, seed: Math.random() * 100 });
        occ.add(k);
      });
      cells.forEach((c) => solid.add(cellKey(c.x, c.y)));
      return true;
    }
    return false;
  }

  function tryPlaceMover(kind, occ) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const x = randInt(1, COLS - 2), y = randInt(1, ROWS - 2);
      if (occ.has(cellKey(x, y)) || nearHead(x, y, 8)) continue;
      const horiz = Math.random() < 0.5;
      let run = 0;
      for (let i = -4; i <= 4; i++) {
        const cx = x + (horiz ? i : 0), cy = y + (horiz ? 0 : i);
        if (inBounds(cx, cy) && !occ.has(cellKey(cx, cy))) run++;
      }
      if (run < 6) continue;
      const sgn = Math.random() < 0.5 ? -1 : 1;
      S.movers.push({
        kind, x, y, px: x, py: y,
        dx: horiz ? sgn : 0, dy: horiz ? 0 : sgn,
        t: 0, every: kind === 'saw' ? 3 : 2, born: animT,
        color: randInt(0, DRONE_COLORS.length - 1),
      });
      occ.add(cellKey(x, y));
      return true;
    }
    return false;
  }

  function tryPlaceLaser(occ, solid) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const horiz = Math.random() < 0.5;
      const len = randInt(3, 6);
      const ax = horiz ? randInt(1, COLS - 3 - len) : randInt(1, COLS - 2);
      const ay = horiz ? randInt(1, ROWS - 2) : randInt(1, ROWS - 3 - len);
      const all = [];
      for (let i = 0; i <= len + 1; i++) all.push({ x: horiz ? ax + i : ax, y: horiz ? ay : ay + i });
      if (!all.every((c) => placeable(c.x, c.y, occ, solid, 6))) continue;
      const last = all[all.length - 1];
      S.lasers.push({
        ax, ay, bx: last.x, by: last.y, horiz,
        cells: all.slice(1, -1),
        state: 'off', timer: rand(1500, 4000), born: animT,
      });
      all.forEach((c) => { const k = cellKey(c.x, c.y); occ.add(k); solid.add(k); });
      return true;
    }
    return false;
  }

  // Blocker counts scale with board area (so every board size feels equally busy) and with the
  // obstacle density for this level.
  function addBlockers(level) {
    const occ = buildOccupancy();
    const solid = buildSolid();
    const as = areaScale();
    const dens = densityFor(level);
    const cap = Math.floor(COLS * ROWS * Math.min(0.3, 0.16 * dens));
    const base = level === 1 ? 4 : 2 + (level >= 6 ? 1 : 0);
    const clusters = Math.max(1, Math.round(base * as * dens));
    const types = level >= 2 ? ['crystal', 'rock', 'lava', 'acid', 'crystal', 'rock'] : ['crystal', 'rock'];
    for (let i = 0; i < clusters && S.statics.size < cap; i++) tryPlaceCluster(pick(types), occ, solid);
    if (level >= 2) {
      const moverCap = Math.round(7 * as * Math.sqrt(dens));
      const add = Math.max(1, Math.round((as > 1.6 ? 2 : 1) * dens * 0.8));
      for (let i = 0; i < add && S.movers.length < moverCap; i++) {
        tryPlaceMover(level >= 4 && Math.random() < 0.5 ? 'saw' : 'drone', occ);
      }
    }
    if (level >= 3) {
      const laserCap = Math.round(4 * as * dens);
      const add = dens >= 1.8 ? 2 : 1;
      for (let i = 0; i < add && S.lasers.length < laserCap; i++) tryPlaceLaser(occ, solid);
    }
  }

  function findFreeCell() {
    const occ = buildOccupancy();
    const h = S.snake[0];
    const free = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (occ.has(cellKey(x, y))) continue;
        if (Math.abs(x - h.x) + Math.abs(y - h.y) < 3) continue;
        let open = 0;
        for (let i = 0; i < 4; i++) {
          const nx = x + N4[i][0], ny = y + N4[i][1];
          if (inBounds(nx, ny) && !occ.has(cellKey(nx, ny))) open++;
        }
        if (open >= 2) free.push({ x, y });
      }
    }
    return free.length ? pick(free) : null;
  }

  function spawnFood() {
    const c = findFreeCell();
    S.food = c ? { x: c.x, y: c.y, born: animT, variant: randInt(0, FRUITS.length - 1) } : null;
  }

  function maybeSpawnItem() {
    if (S.item || Math.random() > 0.32) return;
    const total = ITEMS.reduce((a, it) => a + it.weight, 0);
    let r = Math.random() * total;
    let def = ITEMS[0];
    for (let i = 0; i < ITEMS.length; i++) {
      r -= ITEMS[i].weight;
      if (r <= 0) { def = ITEMS[i]; break; }
    }
    const c = findFreeCell();
    if (!c) return;
    S.item = { type: def.type, x: c.x, y: c.y, born: animT, life: def.life, expires: S.time + def.life };
  }

  // ---------------------------------------------------------------------------
  // Simulation
  // ---------------------------------------------------------------------------
  function queueDir(name) {
    const d = DIRS[name];
    const lastD = S.queue.length ? S.queue[S.queue.length - 1] : S.dir;
    if (d === lastD || (d.x === -lastD.x && d.y === -lastD.y)) return;
    if (S.queue.length < 3) {
      S.queue.push(d);
      Sound.turn();
    }
  }

  function steerTowardPointer() {
    const h = S.snake[0];
    const dx = pointer.x - (h.x + 0.5), dy = pointer.y - (h.y + 0.5);
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx < 0.6 && ady < 0.6) return;
    const hDir = adx > 0.5 ? (dx > 0 ? DIRS.right : DIRS.left) : null;
    const vDir = ady > 0.5 ? (dy > 0 ? DIRS.down : DIRS.up) : null;
    const order = adx > ady ? [hDir, vDir] : [vDir, hDir];
    const cur = S.dir;
    for (let i = 0; i < 2; i++) {
      const d = order[i];
      if (!d) continue;
      if (d === cur) return;
      if (d.x === -cur.x && d.y === -cur.y) continue;
      S.dir = d;
      return;
    }
    // Target is directly behind: start a U-turn by turning sideways.
    if (cur.x !== 0) S.dir = dy >= 0 ? DIRS.down : DIRS.up;
    else S.dir = dx >= 0 ? DIRS.right : DIRS.left;
  }

  function tick() {
    if (S.queue.length) S.dir = S.queue.shift();
    else if (mouseEnabled() && pointer.active) steerTowardPointer();

    const head = S.snake[0];
    const nx = head.x + S.dir.x, ny = head.y + S.dir.y;

    if (!inBounds(nx, ny)) return die('wall');
    const growing = S.grow > 0;
    const len = S.snake.length;
    const checkLen = growing ? len : len - 1;
    for (let i = 0; i < checkLen; i++) {
      if (S.snake[i].x === nx && S.snake[i].y === ny) return die('self');
    }
    if (!isGhost()) {
      const hz = hazardType(nx, ny);
      if (hz) return die(hz);
    }

    const old = S.snake;
    const moved = [{ x: nx, y: ny }];
    for (let i = 0; i < len - 1; i++) moved.push(old[i]);
    if (growing) {
      moved.push(old[len - 1]);
      S.grow--;
    }
    // prev[i] is where segment i was last tick; the renderer interpolates prev -> current.
    S.prev = moved.map((_, i) => {
      const o = old[Math.min(i, len - 1)];
      return { x: o.x, y: o.y };
    });
    S.snake = moved;

    if (S.food && nx === S.food.x && ny === S.food.y) eatFood();
    if (S.item && nx === S.item.x && ny === S.item.y) eatItem();
    if (!S.food) spawnFood();

    updateMovers();
  }

  function moverFree(tx, ty, self) {
    if (!inBounds(tx, ty)) return false;
    const k = cellKey(tx, ty);
    if (S.statics.has(k)) return false;
    if (laserHit(tx, ty, true)) return false;
    if (S.food && S.food.x === tx && S.food.y === ty) return false;
    if (S.item && S.item.x === tx && S.item.y === ty) return false;
    for (let i = 0; i < S.movers.length; i++) {
      const m = S.movers[i];
      if (m === self) continue;
      if ((m.x === tx && m.y === ty) || (m.px === tx && m.py === ty)) return false;
    }
    for (let i = 0; i < S.snake.length; i++) {
      if (S.snake[i].x === tx && S.snake[i].y === ty) return false;
    }
    // Never step right into the snake's face: the player couldn't react in time.
    const h = S.snake[0], d = S.dir;
    if (Math.abs(tx - h.x) + Math.abs(ty - h.y) <= 1) return false;
    if (tx === h.x + d.x * 2 && ty === h.y + d.y * 2) return false;
    return true;
  }

  function updateMovers() {
    for (let i = 0; i < S.movers.length; i++) {
      const m = S.movers[i];
      m.t++;
      if (m.t < m.every) continue;
      m.t = 0;
      let tx = m.x + m.dx, ty = m.y + m.dy;
      if (!moverFree(tx, ty, m)) {
        m.dx = -m.dx;
        m.dy = -m.dy;
        tx = m.x + m.dx;
        ty = m.y + m.dy;
        if (!moverFree(tx, ty, m)) {
          m.px = m.x;
          m.py = m.y;
          continue;
        }
      }
      m.px = m.x;
      m.py = m.y;
      m.x = tx;
      m.y = ty;
    }
  }

  function updateTimed(dt) {
    for (let i = 0; i < S.lasers.length; i++) {
      const l = S.lasers[i];
      l.timer -= dt;
      if (l.state === 'on' && Math.random() < dt * 0.01) {
        const c = pick(l.cells);
        burst(c.x + 0.5, c.y + 0.5, '#ff8fc0', 1, 0.004, 0.08, 300);
      }
      if (l.timer > 0) continue;
      if (l.state === 'off') {
        l.state = 'warn';
        l.timer = 1100;
      } else if (l.state === 'warn') {
        // Never fire through the snake's body; hold the warning until the beam is clear.
        if (snakeOnCells(l.cells)) {
          l.timer = 120;
        } else {
          l.state = 'on';
          l.timer = rand(1800, 3000);
          Sound.zap();
        }
      } else {
        l.state = 'off';
        l.timer = rand(2200, 4200);
      }
    }

    if (S.item && S.time > S.item.expires) {
      burst(S.item.x + 0.5, S.item.y + 0.5, P.flash, 14, 0.006, 0.1, 500);
      Sound.poof();
      S.item = null;
    }
  }

  function addScore(n) {
    S.score += n;
    bump(ui.score);
    if (!S.bestAnnounced && bestCache > 0 && S.score > bestCache) {
      S.bestAnnounced = true;
      const h = S.snake[0];
      floater(h.x + 0.5, h.y - 0.5, 'NEW BEST!', '#ffc21a', 0.9);
      bump(ui.best);
      Sound.record();
    }
  }

  function eatFood() {
    const f = S.food;
    const fruit = FRUITS[f.variant];
    const pts = 10 + (S.level - 1) * 2;
    S.grow += 1;
    S.eaten++;
    addScore(pts);
    burst(f.x + 0.5, f.y + 0.5, fruit.mid, 18, 0.009, 0.14, 650);
    burst(f.x + 0.5, f.y + 0.5, fruit.burst, 10, 0.005, 0.1, 500);
    floater(f.x + 0.5, f.y, '+' + pts, fruit.mid);
    Sound.eat();
    S.food = null;
    spawnFood();
    if (S.eaten % FOODS_PER_LEVEL === 0) levelUp();
    maybeSpawnItem();
  }

  function eatItem() {
    const it = S.item;
    const x = it.x + 0.5, y = it.y + 0.5;
    S.item = null;
    switch (it.type) {
      case 'star':
        S.grow += 2;
        addScore(50);
        burst(x, y, '#ffd23f', 30, 0.012, 0.16, 800);
        burst(x, y, '#ff8a1f', 14, 0.008, 0.12, 700);
        floater(x, y - 0.5, '+50', '#ffb000', 0.8);
        Sound.bonus();
        break;
      case 'ghost':
        S.ghostUntil = S.time + POWER_MS;
        addScore(15);
        burst(x, y, '#c084fc', 30, 0.01, 0.14, 800);
        floater(x, y - 0.5, 'GHOST MODE', '#a855f7', 0.6);
        Sound.power();
        break;
      case 'slow':
        S.slowUntil = S.time + POWER_MS;
        addScore(15);
        burst(x, y, '#4ade80', 30, 0.01, 0.14, 800);
        floater(x, y - 0.5, 'SLOW-MO', '#22c55e', 0.6);
        Sound.power();
        break;
      case 'shrink': {
        const cut = Math.min(3, S.snake.length - 3);
        for (let i = 0; i < cut; i++) {
          const seg = S.snake[S.snake.length - 1 - i];
          burst(seg.x + 0.5, seg.y + 0.5, '#22d3ff', 8, 0.007, 0.12, 600);
        }
        if (cut > 0) {
          S.snake.splice(S.snake.length - cut, cut);
          S.prev.splice(S.prev.length - cut, cut);
        }
        S.grow = 0;
        addScore(20);
        floater(x, y - 0.5, 'SHRINK', '#0ea5e9', 0.6);
        Sound.shrink();
        break;
      }
    }
  }

  function levelHint(l) {
    if (l === 2) return 'Lava, acid and patrol drones appear';
    if (l === 3) return 'Beware the laser gates';
    if (l === 4) return 'Buzz-saws join the hunt';
    return 'Faster and trickier. Keep going!';
  }

  function levelUp() {
    const prevSpeed = tierFor(mpsFor(S.level));
    const prevObs = obstacleTierFor(densityFor(S.level));
    S.level++;
    addBlockers(S.level);
    const speed = tierFor(mpsFor(S.level));
    const obs = obstacleTierFor(densityFor(S.level));
    const speedUp = speed !== prevSpeed, obsUp = obs !== prevObs;
    let sub = levelHint(S.level);
    if (speedUp && obsUp) sub = 'Speed ' + SPEED_LABEL[speed] + ' \u00b7 Obstacles ' + OBSTACLE_LABEL[obs];
    else if (speedUp) sub = 'Speed up! Now ' + SPEED_LABEL[speed];
    else if (obsUp) sub = 'More obstacles! Now ' + OBSTACLE_LABEL[obs];
    banner = { text: 'LEVEL ' + S.level, sub, t0: animT };
    bump(ui.level);
    if (speedUp) bump(ui.speedMeter);
    if (obsUp) bump(ui.obstacleMeter);
    Sound.level();
  }

  // Umami custom events. The tracker is injected at build time and may be blocked or absent.
  function track(name, data) {
    try {
      if (window.umami && typeof window.umami.track === 'function') {
        window.umami.track(name, Object.assign({ game: 'neon-serpent' }, data));
      }
    } catch (e) { /* analytics must never break the game */ }
  }
  function playSettings() {
    return { board: COLS + 'x' + ROWS, speed: settings.speed, obstacles: settings.obstacles, control: settings.control, theme: settings.theme };
  }

  function die(cause) {
    track('game-over', Object.assign({ score: S.score, level: S.level, length: S.snake.length, cause }, playSettings()));
    mode = 'over';
    S.cause = cause;
    S.deathTime = animT;
    S.prev = S.snake.map((p) => ({ x: p.x, y: p.y }));
    shake = cell * 0.45;
    Sound.die();
    const hue0 = snakeHueBase();
    S.snake.forEach((s, i) => {
      burst(s.x + 0.5, s.y + 0.5, 'hsl(' + ((hue0 + i * 11) % 360) + ',95%,60%)', 5, 0.006, 0.12, 900);
    });
    burst(S.snake[0].x + 0.5, S.snake[0].y + 0.5, P.flash, 26, 0.012, 0.12, 700);
    const result = recordScore();
    updatePauseButton();
    const deathTime = S.deathTime;
    setTimeout(() => {
      if (mode === 'over' && S.deathTime === deathTime) showGameOver(result);
    }, 750);
  }

  // ---------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------
  function burst(gx, gy, color, count, spd, size, life) {
    for (let i = 0; i < count; i++) {
      if (particles.length >= MAX_PARTICLES) break;
      const a = Math.random() * PI2;
      const v = spd * rand(0.3, 1);
      const l = life * rand(0.6, 1);
      particles.push({
        x: gx, y: gy,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: l, max: l, size: size * rand(0.6, 1.3), color,
      });
    }
  }

  function floater(gx, gy, text, color, size) {
    floaters.push({ x: gx, y: gy, text, color, size: size || 0.55, life: 1000, max: 1000 });
  }

  function updateEffects(dt) {
    const drag = Math.pow(0.996, dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 0.0012 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
    shake *= Math.pow(0.9, dt / 16.67);
    if (shake < 0.1) shake = 0;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  // Text and outline sizes are clamped so they stay readable on dense (tiny-cell) boards.
  const uiCell = () => Math.max(cell, 18);

  function currentAlpha() {
    if (!S || mode === 'over') return 1;
    return clamp(S.acc / getStep(), 0, 1);
  }

  function render(dt) {
    const alpha = currentAlpha();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = P.clear;
    ctx.fillRect(0, 0, W, H);
    if (shake > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, rand(-shake, shake) * dpr, rand(-shake, shake) * dpr);
    }
    ctx.drawImage(bg, 0, 0, W, H);

    drawLasers();
    drawStatics();
    drawMovers(alpha);
    drawFood();
    drawItem();
    drawSnake(alpha, dt);
    drawParticles();
    drawFloaters();
    drawBanner();
    drawPointer();
  }

  function drawStatics() {
    const pools = [];
    const solids = [];
    S.statics.forEach((st) => (st.type === 'lava' || st.type === 'acid' ? pools : solids).push(st));
    for (let i = 0; i < pools.length; i++) {
      const st = pools[i];
      const t = clamp((animT - st.born) / 450, 0, 1);
      if (t <= 0) continue;
      drawPoolAt((st.x + 0.5) * cell, (st.y + 0.5) * cell, easeOutBack(t), st.seed, POOLS[st.type]);
    }
    for (let i = 0; i < solids.length; i++) {
      const st = solids[i];
      const t = clamp((animT - st.born) / 450, 0, 1);
      if (t <= 0) continue;
      const sc = easeOutBack(t);
      const cx = (st.x + 0.5) * cell, cy = (st.y + 0.5) * cell;
      if (st.type === 'crystal') {
        blit(sprites.glow[CRYSTAL_GLOW[st.variant]], cx, cy, 0.5 * sc, 0.45 + 0.15 * Math.sin(animT * 0.002 + st.seed));
        blit(sprites.crystal[st.variant], cx, cy, sc);
        const tw = (animT * 0.0007 + st.seed) % 4;
        if (tw < 0.3) drawSparkle(cx + cell * 0.12, cy - cell * 0.28, cell * 0.2 * Math.sin((tw / 0.3) * Math.PI));
      } else {
        blit(sprites.rock[st.variant % 3], cx, cy, sc);
      }
    }
  }

  function drawSparkle(x, y, s) {
    if (s <= 0) return;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s * 0.22, y - s * 0.22);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s * 0.22, y + s * 0.22);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s * 0.22, y + s * 0.22);
    ctx.lineTo(x - s, y);
    ctx.lineTo(x - s * 0.22, y - s * 0.22);
    ctx.closePath();
    ctx.fill();
  }

  function drawPoolAt(cx, cy, sc, seed, pal) {
    const t = animT * 0.001;
    blit(sprites.glow[pal.glow], cx, cy, 0.75 * sc, 0.55 + 0.15 * Math.sin(t * 3 + seed));
    const s = cell * 0.98 * sc;
    ctx.fillStyle = pal.edge;
    roundRectPath(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.28);
    ctx.fill();
    const s2 = s * 0.82;
    ctx.fillStyle = pal.body;
    roundRectPath(ctx, cx - s2 / 2, cy - s2 / 2, s2, s2, cell * 0.24);
    ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(t * 4 + seed);
    const s3 = s * (0.4 + 0.12 * pulse);
    ctx.fillStyle = 'rgba(' + pal.core + ',' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
    roundRectPath(ctx, cx - s3 / 2, cy - s3 / 2, s3, s3, s3 * 0.4);
    ctx.fill();
    for (let i = 0; i < 2; i++) {
      const ph = (t * 0.8 + seed * 0.37 + i * 0.5) % 1;
      const bx = cx + Math.sin(seed + i * 2.3) * s * 0.25;
      const by = cy + s * 0.25 - ph * s * 0.5;
      ctx.fillStyle = 'rgba(' + pal.bubble + ',' + (1 - ph).toFixed(3) + ')';
      circle(ctx, bx, by, cell * 0.07 * (1 - ph) + cell * 0.02);
      ctx.fill();
    }
  }

  function drawMovers(alpha) {
    for (let i = 0; i < S.movers.length; i++) {
      const m = S.movers[i];
      const f = clamp((m.t + alpha) / m.every, 0, 1);
      const cx = (lerp(m.px, m.x, f) + 0.5) * cell;
      const cy = (lerp(m.py, m.y, f) + 0.5) * cell;
      const sc = easeOutBack(clamp((animT - m.born) / 500, 0, 1));
      if (sc <= 0) continue;
      if (m.kind === 'saw') drawSaw(cx, cy, sc);
      else drawDrone(cx, cy, sc, m.dx, m.dy, m.color);
    }
  }

  function drawSaw(cx, cy, sc) {
    blit(sprites.glow.saw, cx, cy, 0.6 * sc, 0.55);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(animT * 0.012);
    blit(sprites.saw, 0, 0, sc);
    ctx.restore();
  }

  function drawDrone(cx, cy, sc, dx, dy, colorIdx) {
    const col = DRONE_COLORS[colorIdx || 0];
    const t = animT;
    blit(sprites.glow[col.glow], cx, cy, 0.85 * sc, 0.6 + 0.2 * Math.sin(t * 0.008));
    const r = cell * 0.32 * sc;
    ctx.fillStyle = P.droneBody;
    circle(ctx, cx, cy, r);
    ctx.fill();
    if (P.outline) {
      ctx.strokeStyle = P.outline;
      ctx.lineWidth = Math.max(2, cell * 0.14);
      ctx.stroke();
    }
    ctx.strokeStyle = col.ring;
    ctx.lineWidth = Math.max(1.2, cell * 0.08);
    ctx.stroke();
    ctx.fillStyle = col.ring;
    for (let k = 0; k < 3; k++) {
      const a = t * 0.005 + (k * PI2) / 3;
      circle(ctx, cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3, cell * 0.065 * sc);
      ctx.fill();
    }
    const ex = cx + dx * r * 0.3, ey = cy + dy * r * 0.3;
    ctx.fillStyle = col.dot;
    circle(ctx, ex, ey, r * 0.45);
    ctx.fill();
    ctx.fillStyle = col.ring;
    circle(ctx, ex + dx * r * 0.15, ey + dy * r * 0.15, r * 0.24);
    ctx.fill();
  }

  function drawEmitter(cx, cy, state) {
    const s = cell * 0.7;
    ctx.fillStyle = P.emitter;
    roundRectPath(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.15);
    ctx.fill();
    ctx.strokeStyle = P.emitterStroke;
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.stroke();
    let col = '#6b2a4a';
    if (state === 'on') {
      col = '#ff2d6f';
      blit(sprites.glow.drone, cx, cy, 0.55, 0.9);
    } else if (state === 'warn') {
      col = Math.floor(animT / 110) % 2 ? '#ffd23f' : '#8a6a10';
    }
    ctx.fillStyle = col;
    circle(ctx, cx, cy, cell * 0.17);
    ctx.fill();
  }

  function strokeLine(ax, ay, bx, by) {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  function drawLaserBeam(ax, ay, bx, by, state) {
    ctx.lineCap = 'round';
    if (state === 'on') {
      const jit = Math.sin(animT * 0.05) * cell * 0.05;
      ctx.strokeStyle = 'rgba(255,40,130,0.28)';
      ctx.lineWidth = cell * 0.6 + jit;
      strokeLine(ax, ay, bx, by);
      ctx.strokeStyle = 'rgba(255,60,120,0.9)';
      ctx.lineWidth = cell * 0.26;
      strokeLine(ax, ay, bx, by);
      ctx.strokeStyle = '#fff6fb';
      ctx.lineWidth = cell * 0.08;
      strokeLine(ax, ay, bx, by);
    } else if (state === 'warn') {
      ctx.setLineDash([cell * 0.2, cell * 0.2]);
      ctx.lineDashOffset = -animT * 0.05;
      ctx.strokeStyle = 'rgba(255,190,20,' + (0.5 + 0.3 * Math.sin(animT * 0.03)).toFixed(3) + ')';
      ctx.lineWidth = cell * 0.1;
      strokeLine(ax, ay, bx, by);
      ctx.setLineDash([]);
    } else {
      ctx.setLineDash([cell * 0.08, cell * 0.22]);
      ctx.strokeStyle = P.laserOff;
      ctx.lineWidth = cell * 0.06;
      strokeLine(ax, ay, bx, by);
      ctx.setLineDash([]);
    }
  }

  function drawLasers() {
    for (let i = 0; i < S.lasers.length; i++) {
      const l = S.lasers[i];
      const sc = clamp((animT - l.born) / 400, 0, 1);
      if (sc <= 0) continue;
      const ax = (l.ax + 0.5) * cell, ay = (l.ay + 0.5) * cell;
      const bx = (l.bx + 0.5) * cell, by = (l.by + 0.5) * cell;
      ctx.save();
      ctx.globalAlpha = sc;
      drawLaserBeam(ax, ay, bx, by, l.state);
      drawEmitter(ax, ay, l.state);
      drawEmitter(bx, by, l.state);
      ctx.restore();
    }
  }

  function drawFood() {
    const f = S.food;
    if (!f) return;
    const cx = (f.x + 0.5) * cell, cy = (f.y + 0.5) * cell;
    const pop = easeOutBack(clamp((animT - f.born) / 350, 0, 1));
    const bob = 1 + 0.08 * Math.sin(animT * 0.006);
    blit(sprites.glow[FRUITS[f.variant].glow], cx, cy, 0.9 * pop, 0.6 + 0.25 * Math.sin(animT * 0.006));
    blit(sprites.fruit[f.variant], cx, cy - Math.sin(animT * 0.004) * cell * 0.05, pop * bob);
  }

  function drawItem() {
    const it = S.item;
    if (!it) return;
    const cx = (it.x + 0.5) * cell, cy = (it.y + 0.5) * cell;
    const remaining = clamp((it.expires - S.time) / it.life, 0, 1);
    if (remaining < 0.3 && Math.floor(animT / 120) % 2 === 0) return;
    const pop = easeOutBack(clamp((animT - it.born) / 400, 0, 1));
    const glowKey = { star: 'gold', ghost: 'purple', slow: 'green', shrink: 'cyan' }[it.type];
    const color = { star: '#ffc21a', ghost: '#a855f7', slow: '#22c55e', shrink: '#06b6d4' }[it.type];
    blit(sprites.glow[glowKey], cx, cy, 1.0 * pop, 0.75);
    ctx.save();
    ctx.translate(cx, cy);
    if (it.type === 'star') ctx.rotate(Math.sin(animT * 0.003) * 0.4);
    blit(sprites[it.type], 0, Math.sin(animT * 0.005) * cell * 0.06, pop * (1 + 0.06 * Math.sin(animT * 0.008)));
    ctx.restore();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, cell * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.62 * pop, -Math.PI / 2, -Math.PI / 2 + PI2 * remaining);
    ctx.stroke();
  }

  function snakePoints(alpha) {
    const sn = S.snake, pv = S.prev, n = sn.length;
    const pts = new Array(n + 1);
    pts[0] = { x: (lerp(pv[0].x, sn[0].x, alpha) + 0.5) * cell, y: (lerp(pv[0].y, sn[0].y, alpha) + 0.5) * cell };
    for (let i = 1; i < n; i++) pts[i] = { x: (sn[i].x + 0.5) * cell, y: (sn[i].y + 0.5) * cell };
    pts[n] = { x: (lerp(pv[n - 1].x, sn[n - 1].x, alpha) + 0.5) * cell, y: (lerp(pv[n - 1].y, sn[n - 1].y, alpha) + 0.5) * cell };
    return pts;
  }

  // The body is a rainbow that slowly flows from head to tail.
  const snakeHueBase = () => (150 + animT * 0.025) % 360;

  function drawSnake(alpha, dt) {
    const pts = snakePoints(alpha);
    const n = pts.length;
    const ghost = isGhost();
    let bodyAlpha = 1;
    if (ghost) bodyAlpha = S.ghostUntil - S.time < 1500 && Math.floor(animT / 120) % 2 ? 0.85 : 0.5;
    if (mode === 'over') {
      const t = animT - S.deathTime;
      bodyAlpha = t < 360 ? (Math.floor(t / 60) % 2 ? 1 : 0.25) : 0.35;
    }

    const sn = S.snake;
    const hd = sn.length > 1 ? { x: sn[0].x - sn[1].x, y: sn[0].y - sn[1].y } : S.dir;
    const target = Math.atan2(hd.y, hd.x);
    const diff = Math.atan2(Math.sin(target - S.headAngle), Math.cos(target - S.headAngle));
    S.headAngle += diff * Math.min(1, dt * 0.02);

    const hue0 = snakeHueBase();
    const L = P.snakeL;
    const hueAt = (i) => (ghost ? 265 + (i / n) * 50 : (hue0 + i * 11) % 360);
    const w = cell * 0.78;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalAlpha = 0.18 * bodyAlpha * P.glowMul;
    ctx.strokeStyle = 'hsl(' + hueAt(0) + ',100%,60%)';
    ctx.lineWidth = w * 1.9;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.globalAlpha = bodyAlpha;
    if (P.snakeOutline) {
      ctx.strokeStyle = P.snakeOutline;
      for (let i = n - 2; i >= 0; i--) {
        ctx.lineWidth = w * (1 - (i / (n - 1)) * 0.45) + Math.max(2.5, cell * 0.14);
        strokeLine(pts[i + 1].x, pts[i + 1].y, pts[i].x, pts[i].y);
      }
    }
    for (let i = n - 2; i >= 0; i--) {
      const t = i / (n - 1);
      ctx.strokeStyle = ghost ? 'hsl(' + hueAt(i) + ',80%,' + (L + 12) + '%)' : 'hsl(' + hueAt(i) + ',' + P.snakeS + '%,' + L + '%)';
      ctx.lineWidth = w * (1 - t * 0.45);
      strokeLine(pts[i + 1].x, pts[i + 1].y, pts[i].x, pts[i].y);
    }

    ctx.fillStyle = 'rgba(20,0,50,0.28)';
    for (let i = 2; i < n - 1; i += 2) {
      const t = i / (n - 1);
      circle(ctx, pts[i].x, pts[i].y, w * 0.16 * (1 - t * 0.45));
      ctx.fill();
    }
    ctx.globalAlpha = 0.35 * bodyAlpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = w * 0.16;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.globalAlpha = bodyAlpha;
    const hp = pts[0];
    const hr = w * 0.6;
    ctx.translate(hp.x, hp.y);
    ctx.rotate(S.headAngle);

    if (mode === 'playing' && animT % 1800 < 260) {
      ctx.strokeStyle = '#ff2d6f';
      ctx.lineWidth = Math.max(1, cell * 0.06);
      ctx.beginPath();
      ctx.moveTo(hr * 1.1, 0);
      ctx.lineTo(hr * 1.7, 0);
      ctx.lineTo(hr * 1.95, -hr * 0.22);
      ctx.moveTo(hr * 1.7, 0);
      ctx.lineTo(hr * 1.95, hr * 0.22);
      ctx.stroke();
    }

    ctx.fillStyle = ghost ? '#c9a6ff' : 'hsl(' + hueAt(0) + ',' + P.snakeS + '%,' + (L + 6) + '%)';
    ctx.beginPath();
    ctx.ellipse(hr * 0.2, 0, hr * 1.05, hr * 0.92, 0, 0, PI2);
    ctx.fill();
    if (P.snakeOutline) {
      ctx.strokeStyle = P.snakeOutline;
      ctx.lineWidth = Math.max(1.5, cell * 0.08);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.ellipse(hr * 0.1, -hr * 0.35, hr * 0.6, hr * 0.25, 0, 0, PI2);
    ctx.fill();

    const blink = animT % 4200 < 130;
    for (let s = -1; s <= 1; s += 2) {
      const ex = hr * 0.45, ey = s * hr * 0.48;
      if (mode === 'over') {
        ctx.strokeStyle = '#0b1020';
        ctx.lineWidth = Math.max(1, cell * 0.06);
        const k = hr * 0.18;
        strokeLine(ex - k, ey - k, ex + k, ey + k);
        strokeLine(ex - k, ey + k, ex + k, ey - k);
      } else if (blink) {
        ctx.strokeStyle = '#0b1020';
        ctx.lineWidth = Math.max(1, cell * 0.05);
        strokeLine(ex - hr * 0.2, ey, ex + hr * 0.2, ey);
      } else {
        ctx.fillStyle = '#ffffff';
        circle(ctx, ex, ey, hr * 0.3);
        ctx.fill();
        ctx.fillStyle = '#0b1020';
        circle(ctx, ex + hr * 0.09, ey, hr * 0.16);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        circle(ctx, ex + hr * 0.13, ey - hr * 0.06, hr * 0.05);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = P.blend;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = p.life / p.max;
      ctx.fillStyle = p.color;
      circle(ctx, p.x * cell, p.y * cell, p.size * cell * (0.4 + 0.6 * (p.life / p.max)));
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFloaters() {
    if (!floaters.length) return;
    const uc = uiCell();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      const k = f.life / f.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.font = '900 ' + Math.round(uc * f.size * (1 + (1 - k) * 0.2)) + 'px ' + FONT;
      ctx.lineWidth = Math.max(2, uc * 0.14);
      ctx.strokeStyle = P.textStroke;
      const x = clamp(f.x * cell, uc * 2, W - uc * 2);
      const y = Math.max(uc * 0.6, f.y * cell);
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
    }
    ctx.restore();
  }

  function drawBanner() {
    if (!banner) return;
    const t = animT - banner.t0;
    if (t > 2000) { banner = null; return; }
    const uc = uiCell();
    const a = t < 1500 ? 1 : 1 - (t - 1500) / 500;
    const s = easeOutBack(clamp(t / 400, 0, 1));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, H / 2);
    ctx.scale(s, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.round(uc * 1.8) + 'px ' + FONT;
    ctx.lineWidth = uc * 0.22;
    ctx.strokeStyle = P.textStroke;
    ctx.strokeText(banner.text, 0, -uc * 0.3);
    const g = ctx.createLinearGradient(-uc * 5, 0, uc * 5, 0);
    g.addColorStop(0, '#ff2d8a');
    g.addColorStop(0.25, '#ff8a1f');
    g.addColorStop(0.5, '#ffd23f');
    g.addColorStop(0.75, '#22d3ff');
    g.addColorStop(1, '#9b5cff');
    ctx.fillStyle = g;
    ctx.fillText(banner.text, 0, -uc * 0.3);
    ctx.font = '700 ' + Math.round(uc * 0.6) + 'px ' + FONT;
    ctx.lineWidth = uc * 0.16;
    ctx.strokeStyle = P.subStroke;
    ctx.strokeText(banner.sub, 0, uc * 1.1);
    ctx.fillStyle = P.subText;
    ctx.fillText(banner.sub, 0, uc * 1.1);
    ctx.restore();
  }

  function drawPointer() {
    if (mode !== 'playing' || !mouseEnabled() || !pointer.active) return;
    if (pointer.x < 0 || pointer.y < 0 || pointer.x > COLS || pointer.y > ROWS) return;
    const uc = uiCell();
    const x = pointer.x * cell, y = pointer.y * cell;
    const r = uc * (0.35 + 0.05 * Math.sin(animT * 0.008));
    ctx.save();
    ctx.strokeStyle = 'rgba(' + P.pointer + ',0.65)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([uc * 0.15, uc * 0.12]);
    ctx.lineDashOffset = animT * 0.02;
    circle(ctx, x, y, r);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(' + P.pointer + ',0.9)';
    circle(ctx, x, y, Math.max(1.5, uc * 0.06));
    ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Legend icons (reuse the in-game drawing code on small canvases)
  // ---------------------------------------------------------------------------
  function renderLegendIcons() {
    const icons = document.querySelectorAll('canvas[data-icon]');
    const savedCtx = ctx, savedCell = cell;
    const r = Math.min(window.devicePixelRatio || 1, 2);
    const size = 30;
    for (let i = 0; i < icons.length; i++) {
      const cv = icons[i];
      cv.width = size * r;
      cv.height = size * r;
      const c = cv.getContext('2d');
      c.setTransform(r, 0, 0, r, 0, 0);
      c.clearRect(0, 0, size, size);
      ctx = c;
      cell = 22;
      const m = size / 2;
      switch (cv.getAttribute('data-icon')) {
        case 'food': blit(sprites.glow.red, m, m, 0.5, 0.8); blit(sprites.fruit[0], m, m); break;
        case 'star': blit(sprites.glow.gold, m, m, 0.5, 0.8); blit(sprites.star, m, m); break;
        case 'ghost': blit(sprites.ghost, m, m); break;
        case 'slow': blit(sprites.slow, m, m); break;
        case 'shrink': blit(sprites.shrink, m, m); break;
        case 'crystal': blit(sprites.glow.pink, m, m, 0.4, 0.5); blit(sprites.crystal[2], m, m); break;
        case 'rock': blit(sprites.rock[1], m, m); break;
        case 'lava': drawPoolAt(m, m, 1, 2.2, POOLS.lava); break;
        case 'acid': drawPoolAt(m, m, 1, 4.4, POOLS.acid); break;
        case 'drone': drawDrone(m, m, 1, 1, 0, 2); break;
        case 'saw': blit(sprites.saw, m, m); break;
        case 'laser':
          cell = 14;
          drawLaserBeam(6, m, size - 6, m, 'on');
          drawEmitter(6, m, 'on');
          drawEmitter(size - 6, m, 'on');
          break;
      }
    }
    ctx = savedCtx;
    cell = savedCell;
  }

  // ---------------------------------------------------------------------------
  // UI: HUD, screens, history, settings
  // ---------------------------------------------------------------------------
  const hudCache = {};
  function setText(el, key, val) {
    if (hudCache[key] !== val) {
      hudCache[key] = val;
      el.textContent = val;
    }
  }
  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function updateHUD() {
    setText(ui.score, 'score', String(S.score));
    setText(ui.best, 'best', String(Math.max(bestCache, S.score)));
    setText(ui.level, 'level', String(S.level));
    setText(ui.length, 'length', String(S.snake.length));

    let name = null, frac = 0, kind = '';
    if (mode === 'playing' || mode === 'paused') {
      if (S.time < S.ghostUntil) { name = 'Ghost'; frac = (S.ghostUntil - S.time) / POWER_MS; kind = 'ghost'; }
      else if (S.time < S.slowUntil) { name = 'Slow-mo'; frac = (S.slowUntil - S.time) / POWER_MS; kind = 'slow'; }
    }
    if (!name) {
      if (!ui.power.classList.contains('hidden')) ui.power.classList.add('hidden');
      return;
    }
    ui.power.classList.remove('hidden');
    if (ui.power.getAttribute('data-kind') !== kind) ui.power.setAttribute('data-kind', kind);
    setText(ui.powerName, 'power', name + ' ' + (frac * POWER_MS / 1000).toFixed(1) + 's');
    ui.powerBar.style.transform = 'scaleX(' + frac.toFixed(3) + ')';
  }

  function showScreen(name) {
    ui.overlay.classList.toggle('hidden', !name);
    const screens = ui.overlay.querySelectorAll('[data-screen]');
    for (let i = 0; i < screens.length; i++) {
      screens[i].classList.toggle('hidden', screens[i].getAttribute('data-screen') !== name);
    }
  }

  function showGameOver(result) {
    ui.finalScore.textContent = S.score;
    ui.finalBest.textContent = result.best;
    ui.finalLevel.textContent = S.level;
    ui.finalLength.textContent = S.snake.length;
    ui.deathCause.textContent = CAUSES[S.cause] || 'The serpent has fallen.';
    ui.newRecord.classList.toggle('hidden', !result.isBest);
    showScreen('over');
  }

  function updatePauseButton() {
    ui.btnPause.classList.toggle('is-paused', mode === 'paused');
  }

  function recordScore() {
    const h = loadHistory();
    const entry = {
      score: S.score, level: S.level, length: S.snake.length, date: Date.now(),
      board: COLS + 'x' + ROWS, speed: settings.speed, obstacles: settings.obstacles,
    };
    const prevBest = h.top.length ? h.top[0].score : 0;
    h.games = (h.games || 0) + 1;
    h.recent.unshift(entry);
    h.recent = h.recent.slice(0, RECENT_LIMIT);
    if (entry.score > 0) {
      h.top.push(entry);
      h.top.sort((a, b) => b.score - a.score || b.date - a.date);
      h.top = h.top.slice(0, TOP_LIMIT);
    }
    saveHistory(h);
    bestCache = h.top.length ? h.top[0].score : 0;
    renderHistory(entry);
    return { isBest: entry.score > 0 && entry.score > prevBest, best: Math.max(prevBest, entry.score) };
  }

  let historyTab = 'top';
  let lastEntry = null;

  function fmtDate(ts) {
    try {
      const d = new Date(ts);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' +
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function entryDetails(e) {
    const parts = ['Lv ' + e.level];
    if (e.board) parts.push(e.board.replace('x', '\u00d7'));
    if (e.speed && SPEED_LABEL[e.speed]) parts.push(SPEED_LABEL[e.speed]);
    if (e.obstacles && OBSTACLE_LABEL[e.obstacles]) parts.push(OBSTACLE_LABEL[e.obstacles] + ' obstacles');
    return parts.join(' \u00b7 ');
  }

  function renderHistory(highlight) {
    if (highlight) lastEntry = highlight;
    const h = loadHistory();
    const list = historyTab === 'top' ? h.top : h.recent;
    ui.history.innerHTML = '';
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = historyTab === 'top' ? 'No scores yet. Be the first legend!' : 'No games played yet.';
      ui.history.appendChild(li);
    }
    list.forEach((e, i) => {
      const li = document.createElement('li');
      if (lastEntry && e.date === lastEntry.date && e.score === lastEntry.score) li.className = 'new';
      const rank = document.createElement('span');
      rank.className = 'rank' + (historyTab === 'top' ? ' medal' : '');
      rank.textContent = String(i + 1);
      const pts = document.createElement('span');
      pts.className = 'pts';
      pts.textContent = e.score + ' pts';
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = entryDetails(e);
      pts.appendChild(sub);
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = fmtDate(e.date);
      li.appendChild(rank);
      li.appendChild(pts);
      li.appendChild(meta);
      ui.history.appendChild(li);
    });
    ui.games.textContent = h.games + ' game' + (h.games === 1 ? '' : 's') + ' played';
    const best = h.top[0];
    ui.bestBig.textContent = best ? best.score : 0;
    ui.bestMeta.textContent = best ? entryDetails(best) + ' \u00b7 ' + fmtDate(best.date) : 'No games played yet';
  }

  const speedLevel = () => (S && mode !== 'menu' ? S.level : 1);

  function updateBoardInfo() {
    const mps = mpsFor(speedLevel());
    const dens = densityFor(speedLevel());
    ui.boardInfo.innerHTML = '';
    const parts = [
      ['Board ', COLS + ' \u00d7 ' + ROWS],
      ['Speed ', SPEED_LABEL[tierFor(mps)] + ' ' + mps.toFixed(1) + '/s'],
      ['Obstacles ', OBSTACLE_LABEL[obstacleTierFor(dens)] + ' \u00d7' + dens.toFixed(2)],
      ['Controls ', CONTROL_LABEL[settings.control]],
    ];
    parts.forEach((p, i) => {
      if (i) {
        const dot = document.createElement('span');
        dot.className = 'dot';
        ui.boardInfo.appendChild(dot);
      }
      ui.boardInfo.appendChild(document.createTextNode(p[0]));
      const strong = document.createElement('b');
      strong.textContent = p[1];
      ui.boardInfo.appendChild(strong);
    });
  }

  function syncSettingsUI() {
    const segs = document.querySelectorAll('.seg[data-setting]');
    for (let i = 0; i < segs.length; i++) {
      const key = segs[i].getAttribute('data-setting');
      if (key === 'speed' || key === 'obstacles') continue;
      const btns = segs[i].querySelectorAll('button[data-value]');
      for (let j = 0; j < btns.length; j++) {
        btns[j].classList.toggle('active', btns[j].getAttribute('data-value') === String(settings[key]));
      }
    }
    ui.btnMute.classList.toggle('is-muted', settings.muted);
    canvas.style.cursor = settings.control === 'keys' ? 'default' : 'crosshair';
    speedCache = '';
    updateSpeedUI();
  }

  // The speed and obstacle selectors each show two markers: an outline on the chosen starting tier
  // and a filled highlight on the tier actually reached at the current level.
  function markTiers(setting, startTier, currentTier) {
    const btns = document.querySelectorAll('.seg[data-setting="' + setting + '"] button[data-value]');
    for (let i = 0; i < btns.length; i++) {
      const v = btns[i].getAttribute('data-value');
      btns[i].classList.toggle('active', v === currentTier);
      btns[i].classList.toggle('start', v === startTier && v !== currentTier);
    }
  }
  function levelNote(lvl, boost, digits, atMax) {
    return 'Lv ' + lvl + (boost > 0.001 ? ' \u00b7 +' + boost.toFixed(digits) : '') + (atMax ? ' \u00b7 max' : '');
  }

  let speedCache = '';
  function updateSpeedUI() {
    const lvl = speedLevel();
    const mps = mpsFor(lvl);
    const dens = densityFor(lvl);
    const key = [settings.speed, settings.obstacles, lvl, COLS, ROWS, settings.control].join('|');
    if (key === speedCache) return;
    speedCache = key;

    const tier = tierFor(mps);
    markTiers('speed', settings.speed, tier);
    const lo = SPEED_MPS[SPEED_ORDER[0]];
    ui.speedFill.style.width = (clamp((mps - lo) / (MAX_MPS - lo), 0, 1) * 100).toFixed(1) + '%';
    ui.speedNow.textContent = SPEED_LABEL[tier] + ' \u00b7 ' + mps.toFixed(1) + ' moves/s';
    ui.speedLevel.textContent = levelNote(lvl, mps - SPEED_MPS[settings.speed], 1, mps >= MAX_MPS);

    const oTier = obstacleTierFor(dens);
    markTiers('obstacles', settings.obstacles, oTier);
    const oLo = OBSTACLE_LEVEL[OBSTACLE_ORDER[0]];
    ui.obstacleFill.style.width = (clamp((dens - oLo) / (MAX_OBSTACLE - oLo), 0, 1) * 100).toFixed(1) + '%';
    ui.obstacleNow.textContent = OBSTACLE_LABEL[oTier] + ' \u00b7 \u00d7' + dens.toFixed(2);
    ui.obstacleLevel.textContent = levelNote(lvl, dens - OBSTACLE_LEVEL[settings.obstacles], 2, dens >= MAX_OBSTACLE);

    updateBoardInfo();
  }

  function applySetting(key, value) {
    if (settings[key] === value) return;
    if (key === 'board') {
      if (!BOARDS[value]) return;
      if (mode === 'playing' || mode === 'paused') {
        const wasPlaying = mode === 'playing';
        pauseGame();
        if (!window.confirm('Changing the board density starts a new game. Continue?')) {
          if (wasPlaying) resumeGame();
          return;
        }
      }
      settings.board = value;
      saveSettings();
      mode = 'menu';
      newGame();
      syncSettingsUI();
      showScreen('menu');
      updatePauseButton();
      return;
    }
    if (key === 'speed' && SPEED_MPS[value]) settings.speed = value;
    else if (key === 'obstacles' && OBSTACLE_LEVEL[value]) {
      // A running game picks the new density up from the next level; the menu preview is rebuilt now.
      settings.obstacles = value;
      if (mode === 'menu') newGame();
    } else if (key === 'control' && CONTROL_LABEL[value]) {
      settings.control = value;
      if (value === 'keys') pointer.active = false;
    } else if (key === 'theme' && THEMES[value]) {
      settings.theme = value;
      applyTheme();
    } else return;
    saveSettings();
    syncSettingsUI();
  }

  function applyTheme() {
    P = THEMES[settings.theme];
    document.documentElement.setAttribute('data-theme', settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', P.meta);
    buildBackground();
    buildSprites();
    renderLegendIcons();
  }

  function zoomBoard(delta) {
    const i = BOARD_ORDER.indexOf(settings.board);
    const next = BOARD_ORDER[clamp(i + delta, 0, BOARD_ORDER.length - 1)];
    if (next !== settings.board) applySetting('board', next);
  }

  // ---------------------------------------------------------------------------
  // Game flow
  // ---------------------------------------------------------------------------
  function startGame(initialDir) {
    Sound.ensure();
    newGame();
    track('game-start', playSettings());
    mode = 'playing';
    pointer.active = false;
    pointer.accum = 0;
    if (initialDir) queueDir(initialDir);
    showScreen(null);
    updatePauseButton();
  }
  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    showScreen('paused');
    updatePauseButton();
  }
  function resumeGame() {
    if (mode !== 'paused') return;
    Sound.ensure();
    mode = 'playing';
    showScreen(null);
    updatePauseButton();
  }
  const canRestart = () => mode === 'over' && animT - S.deathTime > 700;

  function toggleMute() {
    settings.muted = !settings.muted;
    saveSettings();
    ui.btnMute.classList.toggle('is-muted', settings.muted);
    if (!settings.muted) Sound.ensure();
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code || '';
    const key = e.key || '';
    const dirName = KEY_CODES[code] || KEY_NAMES[key];

    if (dirName) {
      e.preventDefault();
      if (!keysEnabled()) return;
      if (mode === 'playing') {
        queueDir(dirName);
        pointer.active = false;
        pointer.accum = 0;
      } else if (mode === 'menu' || canRestart()) {
        startGame(dirName);
      }
      return;
    }
    if (code === 'Space' || key === ' ' || key === 'Spacebar' || code === 'KeyP' || key === 'p' || key === 'P') {
      e.preventDefault();
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') resumeGame();
      else if (mode === 'menu' || canRestart()) startGame();
      return;
    }
    if (code === 'Enter' || key === 'Enter') {
      e.preventDefault();
      if (mode === 'menu' || canRestart()) startGame();
      else if (mode === 'paused') resumeGame();
      return;
    }
    if (code === 'Escape' || key === 'Escape') {
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') resumeGame();
      return;
    }
    if (key === '+' || key === '=' || code === 'NumpadAdd') { zoomBoard(-1); return; }
    if (key === '-' || key === '_' || code === 'NumpadSubtract') { zoomBoard(1); return; }
    if (code === 'KeyT' || key === 't' || key === 'T') { applySetting('theme', settings.theme === 'dark' ? 'light' : 'dark'); return; }
    if (code === 'KeyM' || key === 'm' || key === 'M') toggleMute();
  });

  function onPointerMove(clientX, clientY, isTouch) {
    if (isTouch) {
      if (!touchStart || mode !== 'playing') return;
      const dx = clientX - touchStart.x, dy = clientY - touchStart.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 22) {
        queueDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
        touchStart = { x: clientX, y: clientY };
      }
      return;
    }
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    pointer.x = ((clientX - r.left) / r.width) * COLS;
    pointer.y = ((clientY - r.top) / r.height) * ROWS;
    if (pointer.lastX !== null && !pointer.active) {
      pointer.accum += Math.abs(clientX - pointer.lastX) + Math.abs(clientY - pointer.lastY);
      // Require deliberate movement so a stray nudge doesn't override keyboard steering.
      if (pointer.accum > 14 && mode === 'playing' && mouseEnabled()) pointer.active = true;
    }
    pointer.lastX = clientX;
    pointer.lastY = clientY;
  }

  function onCanvasPress(clientX, clientY, isTouch) {
    if (isTouch) touchStart = { x: clientX, y: clientY };
    if (mode === 'paused') resumeGame();
  }

  if (window.PointerEvent) {
    window.addEventListener('pointermove', (e) => onPointerMove(e.clientX, e.clientY, e.pointerType === 'touch'));
    canvas.addEventListener('pointerdown', (e) => onCanvasPress(e.clientX, e.clientY, e.pointerType === 'touch'));
    window.addEventListener('pointerup', () => { touchStart = null; });
    window.addEventListener('pointercancel', () => { touchStart = null; });
  } else {
    window.addEventListener('mousemove', (e) => onPointerMove(e.clientX, e.clientY, false));
    canvas.addEventListener('mousedown', (e) => onCanvasPress(e.clientX, e.clientY, false));
    canvas.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      if (t) onCanvasPress(t.clientX, t.clientY, true);
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      if (t) onPointerMove(t.clientX, t.clientY, true);
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchend', () => { touchStart = null; });
  }

  ui.overlay.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'start') startGame();
    else if (action === 'resume') resumeGame();
  });

  ui.btnPause.addEventListener('click', () => {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
    else if (mode === 'menu' || canRestart()) startGame();
    ui.btnPause.blur();
  });
  ui.btnMute.addEventListener('click', () => { toggleMute(); ui.btnMute.blur(); });
  ui.btnTheme.addEventListener('click', () => {
    applySetting('theme', settings.theme === 'dark' ? 'light' : 'dark');
    ui.btnTheme.blur();
  });

  document.querySelector('.settings').addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('button[data-value]') : null;
    if (!btn) return;
    const seg = btn.closest('.seg[data-setting]');
    if (!seg) return;
    Sound.ensure();
    Sound.click();
    applySetting(seg.getAttribute('data-setting'), btn.getAttribute('data-value'));
    btn.blur();
  });

  document.getElementById('historyTabs').addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('button[data-tab]') : null;
    if (!btn) return;
    historyTab = btn.getAttribute('data-tab');
    const btns = document.querySelectorAll('#historyTabs button');
    for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i] === btn);
    renderHistory();
    btn.blur();
  });

  document.getElementById('btnClear').addEventListener('click', () => {
    if (!window.confirm('Clear all saved scores and history?')) return;
    memHistory = emptyHistory();
    try { localStorage.removeItem(HISTORY_KEY); } catch (e) { /* ignore */ }
    bestCache = 0;
    lastEntry = null;
    renderHistory();
  });

  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  window.addEventListener('blur', pauseGame);

  // A running game keeps its grid and is just re-fitted; on the menu the preview board is
  // regenerated when the layout calls for a different grid (e.g. phone rotated).
  function onResize() {
    if (mode === 'menu' && S) {
      const g = computeGrid();
      if (g.cols !== COLS || g.rows !== ROWS) {
        newGame();
        return;
      }
    }
    fitCanvas();
  }
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(onResize, 80);
  });
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

  // ---------------------------------------------------------------------------
  // Main loop: fixed-step simulation, interpolated rendering every frame
  // ---------------------------------------------------------------------------
  let lastFrame = performance.now();
  function frame(now) {
    let dt = now - lastFrame;
    lastFrame = now;
    if (dt > 100) dt = 100;
    if (dt < 0) dt = 0;
    animT += dt;

    if (mode === 'playing') {
      S.time += dt;
      S.acc += dt;
      let guard = 0;
      while (mode === 'playing' && S.acc >= getStep() && guard++ < 5) {
        S.acc -= getStep();
        tick();
      }
      if (mode === 'playing') updateTimed(dt);
    }

    updateEffects(dt);
    render(dt);
    updateHUD();
    updateSpeedUI();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  document.documentElement.setAttribute('data-theme', settings.theme);
  saveSettings();
  syncSettingsUI();
  newGame();
  renderHistory();
  showScreen('menu');
  requestAnimationFrame((t) => {
    lastFrame = t;
    requestAnimationFrame(frame);
  });
})();
