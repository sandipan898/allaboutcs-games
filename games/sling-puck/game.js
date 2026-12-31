/* Generated from sim.mjs and game.mjs. Edit those files, then run npm run check. */
(function () {
  const sim = (function () {
// Sling Puck rules: no DOM, no clock, no Math.random, so the same inputs always replay the same match.
//
// Seat 0 plays from the bottom, seat 1 from the top. Bands, grabs and bots work in seat-local
// coordinates, where your own band is always at the bottom; local() converts either way.

const W = 100;
const H = 184;
const MID = H / 2;
const WALL = 5;
const R = 4.2;
const GAP = 14.5;
const GAP_MAX = 26;
// The gap starts to widen this far into a round.
const WIDEN_AT = 2 / 3;
// At the buzzer the side with fewer pucks wins. If level, the next puck through decides it.
const BUZZER = 60;
const BAND_Y = H - 28;
const REST_Y = BAND_Y - R;
const MAX_PULL = 24;
const MIN_PULL = 3;
const MAX_SPEED = 340;
const STEP = 1 / 120;
const PUCKS = 6;
const ROUNDS_TO_WIN = 2;
const COUNTDOWN = 2.4;
const ROUND_PAUSE = 2.2;

const FRICTION = 45;
const DRAG = 0.5;
const WALL_BOUNCE = 0.8;
const PUCK_BOUNCE = 0.92;
const BAND_K = 400;
// Bands soak up most of an incoming shot, or a perfect one would bounce straight back through the gap.
const BAND_RETURN = 0.12;
const HOLD_SPEED = 420;
// A held puck may nudge others aside, but not bat them through the gap.
const SHOVE_SPEED = 40;
const GRAB_REACH = 11;
// How much rubbing against something turns speed into spin.
const GRIP = 0.12;

// Every puck is an office problem. quip is what it says when it lands on your desk.
// Traits: mass, slide (friction factor), bounce (off walls), launch (speed factor), r (size),
// blast (explodes after being passed on), grows (until passed on), pulls (drags neighbours along).
const PROBLEMS = {
  replyall: { name: 'Reply-all', quip: '+347 people looped in' },
  monday: { name: 'Monday 9 AM', quip: 'Cameras on, please' },
  timesheet: { name: 'Timesheets', quip: 'Due yesterday' },
  appraisal: { name: 'Appraisal', quip: 'Meets expectations' },
  email: { name: 'Per my last email', quip: 'As already mentioned...' },
  printer: { name: 'Printer jam', quip: 'You touched it last' },
  weekend: { name: 'Weekend work', quip: 'Just a small favour' },
  oneonone: { name: 'Surprise 1:1', quip: 'Nothing to worry about' },
  mute: { name: 'You are on mute', quip: 'Still on mute' },
  pizza: { name: 'Pizza party', quip: 'Instead of a bonus' },
  circle: { name: 'Circle back', quip: 'Nobody ever will' },
  fun: { name: 'Mandatory fun', quip: 'Saturday, 9 AM' },
  deploy: { name: 'Friday deploy', quip: 'What could go wrong?', trait: 'explodes when it lands', blast: true },
  legacy: { name: 'Legacy code', quip: 'Do not touch. Ever.', trait: 'heavy, shoves everything', mass: 2.6, launch: 0.88, r: 4.8 },
  scope: { name: 'Scope creep', quip: 'One tiny change', trait: 'grows until you pass it on', grows: true },
  client: { name: 'Clingy client', quip: 'Any update? Any update?', trait: 'drags the others along', pulls: true },
  call: { name: 'Quick call?', quip: 'It will not be quick', trait: 'never stops bouncing', slide: 0.5, bounce: 1, mass: 0.7 },
};
const SPECIAL = Object.keys(PROBLEMS).filter((k) => PROBLEMS[k].trait);
const PLAIN = Object.keys(PROBLEMS).filter((k) => !PROBLEMS[k].trait);
const SCOPE_MAX = 5.6;
const SCOPE_RATE = 0.09;
const BLAST_REACH = 30;
const BLAST_SPEED = 190;
const PULL_REACH = 22;
const PULL_FORCE = 130;

// Table layouts, one per round. Positions are seat-local, so both desks get the same furniture.
const MUG_R = 4.6;
const MUG_KICK = 45;
const SPILL_DRAG = 4;
const STAGES = [
  { id: 'monday', name: 'Monday morning', mugs: [[21, 115], [79, 115]], spills: [], sway: 0 },
  { id: 'coffee', name: 'Coffee spill', mugs: [[21, 113]], spills: [[73, 121, 12]], sway: 0 },
  { id: 'deadline', name: 'Moving deadline', mugs: [], spills: [], sway: 18 },
];
const SWAY_PERIOD = 7;

// think: pause between shots. speed: how fast the hand moves. err: aim error in radians.
const BOTS = {
  easy: { label: 'Easy', who: 'Intern', think: [1.4, 2.6], speed: 65, err: 0.17, power: [0.55, 0.85], hold: 0.4, look: false },
  normal: { label: 'Normal', who: 'Manager', think: [0.7, 1.3], speed: 95, err: 0.11, power: [0.65, 0.95], hold: 0.28, look: false },
  hard: { label: 'Hard', who: 'The VP', think: [0.45, 0.9], speed: 115, err: 0.08, power: [0.7, 1], hold: 0.22, look: true },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function local(seat, x, y) {
  return seat === 0 ? { x, y } : { x: W - x, y: H - y };
}

function rand(m) {
  m.rng = (m.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(m.rng ^ (m.rng >>> 15), 1 | m.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (m, [lo, hi]) => lo + (hi - lo) * rand(m);
function shuffled(m, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(m) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// Where a puck's centre sits when it touches its band.
const rest = (p) => BAND_Y - p.r;
const gapAt = (m, time) => W / 2 + (m.follow ? -1 : 1) * m.stage.sway * Math.sin((time / SWAY_PERIOD) * Math.PI * 2);

function createMatch({ seed = 1, bots = [null, 'normal'], stage = 0, limit = BUZZER } = {}) {
  const m = {
    rng: seed | 0,
    firstStage: stage,
    limit, // seconds in a round
    bots: bots.map((id) => (id ? { id, phase: 'think', t: 0 } : null)),
    score: [0, 0],
    round: 0,
    shots: [0, 0],
    through: [0, 0],
    fastest: [Infinity, Infinity],
    time: 0,
    tick: 0,
    winner: -1,
    events: [],
  };
  startRound(m);
  return m;
}

function furnish(m, stage) {
  const place = (list) => [0, 1].flatMap((seat) => list.map(([x, y, r]) => ({ ...local(seat, x, y), r })));
  m.stage = stage;
  m.mugs = place(stage.mugs);
  m.spills = place(stage.spills);
}

function startRound(m) {
  m.round++;
  m.phase = 'countdown';
  m.phaseTime = 0;
  m.roundTime = 0;
  m.roundWinner = -1;
  m.gap = GAP;
  m.gapX = W / 2;
  furnish(m, STAGES[(m.firstStage + m.round - 1) % STAGES.length]);
  // Both desks start with the same three troublemakers in the same places.
  const special = shuffled(m, SPECIAL);
  const plain = shuffled(m, PLAIN);
  m.held = [null, null];
  m.pucks = [];
  for (let seat = 0; seat < 2; seat++) {
    for (let i = 0; i < PUCKS; i++) {
      const kind = i % 2 ? special[(i - 1) / 2] : plain[seat * 3 + i / 2];
      const r = PROBLEMS[kind].r || R;
      // Four against the band, two staggered in front, so every name has room.
      const at = i < 4 ? local(seat, 14 + i * 24, BAND_Y - r - 0.5) : local(seat, 26 + (i - 4) * 48, BAND_Y - r - 18);
      m.pucks.push({ id: m.pucks.length, kind, r, a: 0, w: 0, armed: false, x: at.x, y: at.y, vx: 0, vy: 0, side: seat, held: false, grip: null, flung: false, tx: 0, ty: 0 });
    }
  }
  for (const b of m.bots) if (b) { b.phase = 'think'; b.t = between(m, BOTS[b.id].think) * 0.6; }
}

const countOn = (m, seat) => m.pucks.reduce((n, p) => n + (p.side === seat ? 1 : 0), 0);

// ---------- Input: the only three things a player can do ----------

function grab(m, seat, x, y) {
  if (m.phase !== 'play' || m.held[seat]) return null;
  let best = null;
  let bestD = GRAB_REACH;
  for (const p of m.pucks) {
    if (p.side !== seat || p.held) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { best = p; bestD = d; }
  }
  if (!best) return null;
  Object.assign(best, { held: true, grip: null, flung: false, vx: 0, vy: 0, a: 0, w: 0, tx: best.x, ty: best.y });
  m.held[seat] = best;
  return best;
}

function drag(m, seat, x, y) {
  const p = m.held[seat];
  if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
  p.tx = x;
  p.ty = y;
}

// The pull of a held puck in local coordinates, or null while it is not against the band.
function pullOf(m, seat) {
  const p = m.held[seat];
  if (!p || p.grip === null) return null;
  const at = local(seat, p.x, p.y);
  const dx = p.grip - at.x;
  const dy = rest(p) - at.y;
  const len = Math.hypot(dx, dy);
  return { dx, dy, len, power: Math.min(1, len / MAX_PULL) };
}

// cancel puts the puck down without slinging it.
function release(m, seat, cancel = false) {
  const p = m.held[seat];
  if (!p) return;
  const pull = pullOf(m, seat);
  m.held[seat] = null;
  p.held = false;
  p.grip = null;
  p.vx = 0;
  p.vy = 0;
  if (cancel && pull) {
    // Back in front of the band, which would otherwise fling it.
    const at = local(seat, p.x, p.y);
    p.y = local(seat, at.x, rest(p)).y;
  }
  if (cancel || !pull || pull.len < MIN_PULL) return;
  const k = (MAX_SPEED / MAX_PULL) * (PROBLEMS[p.kind].launch || 1) * (seat === 0 ? 1 : -1);
  p.vx = pull.dx * k;
  p.vy = pull.dy * k;
  p.flung = true;
  m.shots[seat]++;
  m.events.push({ type: 'sling', seat, power: pull.power, x: p.x, y: p.y });
}

// ---------- Physics ----------

function moveHeld(p, seat, dt) {
  const at = local(seat, p.x, p.y);
  const to = local(seat, p.tx, p.ty);
  const line = rest(p);
  to.x = clamp(to.x, p.r, W - p.r);
  to.y = clamp(to.y, MID + WALL / 2 + p.r, H - p.r);
  const dx = to.x - at.x;
  const dy = to.y - at.y;
  const d = Math.hypot(dx, dy);
  const k = d > HOLD_SPEED * dt ? (HOLD_SPEED * dt) / d : 1;
  const next = { x: at.x + dx * k, y: at.y + dy * k };
  if (next.y <= line) p.grip = null;
  else if (p.grip === null) {
    const f = at.y < line ? (line - at.y) / (next.y - at.y) : 0;
    p.grip = at.x + (next.x - at.x) * f;
  }
  if (p.grip !== null) {
    const px = next.x - p.grip;
    const py = next.y - line;
    const len = Math.hypot(px, py);
    if (len > MAX_PULL) {
      next.x = p.grip + (px / len) * MAX_PULL;
      next.y = line + (py / len) * MAX_PULL;
    }
  }
  const back = local(seat, next.x, next.y);
  const vx = (back.x - p.x) / dt;
  const vy = (back.y - p.y) / dt;
  const cap = Math.min(1, SHOVE_SPEED / (Math.hypot(vx, vy) || 1));
  p.x = back.x;
  p.y = back.y;
  p.vx = vx * cap;
  p.vy = vy * cap;
}

function moveFree(m, p, dt) {
  const trait = PROBLEMS[p.kind];
  // Both bands are springs. A slung puck ignores them until it has left its own.
  let onBand = false;
  for (let seat = 0; seat < 2; seat++) {
    const sign = seat === 0 ? 1 : -1;
    const deep = local(seat, p.x, p.y).y - rest(p);
    if (deep <= 0) continue;
    onBand = true;
    if (!p.flung) p.vy -= sign * BAND_K * deep * dt * (p.vy * sign > 0 ? 1 : BAND_RETURN);
  }
  const speed = Math.hypot(p.vx, p.vy);
  if (!onBand || speed < 30) p.flung = false;
  // A puck that dawdles in the gap slides out on whichever side it has reached.
  if (Math.abs(p.y - MID) < WALL / 2 + p.r * 0.6 && speed < 15) p.vy += (p.y < MID ? -1 : 1) * 120 * dt;
  else if (speed > 0) {
    const wet = m.spills.some((s) => Math.hypot(p.x - s.x, p.y - s.y) < s.r) ? SPILL_DRAG * speed : 0;
    const k = Math.max(0, speed - ((FRICTION + DRAG * speed) * (trait.slide || 1) + wet) * dt) / speed;
    p.vx *= k;
    p.vy *= k;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.w *= 1 - 1.5 * dt;
  p.a += p.w * dt;
  // Slow pucks turn upright again, so their icon can be read.
  if (speed < 25) p.a -= Math.sin(p.a) * 6 * dt;
}

// Friction against something fixed, n pointing at the puck: trades sliding speed for spin.
function rub(p, nx, ny, push) {
  if (p.held) return;
  const slip = p.vy * nx - p.vx * ny - p.w * p.r;
  const f = clamp(slip / 3, -GRIP * push, GRIP * push);
  p.vx += f * ny;
  p.vy -= f * nx;
  p.w += (2 * f) / p.r;
}

function hitBounds(m, p) {
  let hit = 0;
  const { r } = p;
  const bounce = PROBLEMS[p.kind].bounce || WALL_BOUNCE;
  const off = (nx, ny) => {
    const into = -(p.vx * nx + p.vy * ny);
    if (into <= 0) return;
    hit = Math.max(hit, into);
    p.vx += (1 + bounce) * into * nx;
    p.vy += (1 + bounce) * into * ny;
    rub(p, nx, ny, (1 + bounce) * into);
  };
  if (p.x < r) { p.x = r; off(1, 0); }
  if (p.x > W - r) { p.x = W - r; off(-1, 0); }
  if (p.y < r) { p.y = r; off(0, 1); }
  if (p.y > H - r) { p.y = H - r; off(0, -1); }
  if (hit > 25 && !p.held) m.events.push({ type: 'wall', x: p.x, y: p.y, force: hit });
}

function hitDivider(m, p) {
  if (Math.abs(p.y - MID) >= WALL / 2 + p.r) return;
  const left = m.gapX - m.gap / 2;
  const right = m.gapX + m.gap / 2;
  const cy = clamp(p.y, MID - WALL / 2, MID + WALL / 2);
  for (const cx of [Math.min(p.x, left), Math.max(p.x, right)]) {
    let nx = p.x - cx;
    let ny = p.y - cy;
    let d = Math.hypot(nx, ny);
    if (d >= p.r) continue;
    if (d < 1e-6) { nx = 0; ny = p.side === 0 ? 1 : -1; d = 1; p.y = MID + ny * (WALL / 2); }
    nx /= d;
    ny /= d;
    p.x = cx + nx * p.r;
    p.y = cy + ny * p.r;
    const into = p.vx * nx + p.vy * ny;
    if (into >= 0) continue;
    p.vx -= (1 + WALL_BOUNCE) * into * nx;
    p.vy -= (1 + WALL_BOUNCE) * into * ny;
    rub(p, nx, ny, -(1 + WALL_BOUNCE) * into);
    if (into < -25 && !p.held) {
      const post = cx === left || cx === right;
      m.events.push({ type: post ? 'post' : 'wall', x: cx, y: cy, force: -into, seat: p.side });
    }
  }
}

// Mugs kick back harder than they are hit.
function hitMugs(m, p) {
  m.mugs.forEach((mug, i) => {
    let nx = p.x - mug.x;
    let ny = p.y - mug.y;
    const d = Math.hypot(nx, ny) || 1;
    if (d >= p.r + MUG_R) return;
    nx /= d;
    ny /= d;
    p.x = mug.x + nx * (p.r + MUG_R);
    p.y = mug.y + ny * (p.r + MUG_R);
    const into = -(p.vx * nx + p.vy * ny);
    if (p.held || into <= 0) return;
    const out = into + (into > 25 ? into * 0.9 + MUG_KICK : into * 0.5);
    p.vx += out * nx;
    p.vy += out * ny;
    rub(p, nx, ny, out);
    if (into > 25) m.events.push({ type: 'mug', i, x: mug.x + nx * MUG_R, y: mug.y + ny * MUG_R, force: into });
  });
}

function pullNeighbours(m, dt) {
  for (const c of m.pucks) {
    if (!PROBLEMS[c.kind].pulls) continue;
    for (const p of m.pucks) {
      if (p === c || p.held || p.side !== c.side) continue;
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > PULL_REACH || d < c.r + p.r + 0.3) continue;
      const a = (PULL_FORCE * (1 - d / PULL_REACH) + 20) * dt;
      p.vx += (dx / d) * a;
      p.vy += (dy / d) * a;
    }
  }
}

function explode(m, bomb) {
  bomb.armed = false;
  m.events.push({ type: 'blast', x: bomb.x, y: bomb.y, seat: bomb.side });
  for (const p of m.pucks) {
    if (p === bomb || p.held) continue;
    const dx = p.x - bomb.x;
    const dy = p.y - bomb.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > BLAST_REACH) continue;
    const v = (BLAST_SPEED * (1 - (d / BLAST_REACH) * 0.6)) / (PROBLEMS[p.kind].mass || 1);
    p.vx += (dx / d) * v;
    p.vy += (dy / d) * v;
  }
}

function hitPucks(m) {
  const ps = m.pucks;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      let nx = b.x - a.x;
      let ny = b.y - a.y;
      let d = Math.hypot(nx, ny);
      const reach = a.r + b.r;
      if (d >= reach || (a.held && b.held)) continue;
      if (d < 1e-6) { nx = 1; ny = 0; d = 1; }
      nx /= d;
      ny /= d;
      const ia = a.held ? 0 : 1 / (PROBLEMS[a.kind].mass || 1);
      const ib = b.held ? 0 : 1 / (PROBLEMS[b.kind].mass || 1);
      const wa = ia / (ia + ib);
      const wb = 1 - wa;
      const over = reach - d;
      a.x -= nx * over * wa;
      a.y -= ny * over * wa;
      b.x += nx * over * wb;
      b.y += ny * over * wb;
      const into = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (into <= 0) continue;
      const imp = (1 + PUCK_BOUNCE) * into;
      a.vx -= imp * wa * nx;
      a.vy -= imp * wa * ny;
      b.vx += imp * wb * nx;
      b.vy += imp * wb * ny;
      // Off-centre hits set both pucks spinning.
      const slip = (a.vy - b.vy) * nx - (a.vx - b.vx) * ny + a.w * a.r + b.w * b.r;
      const most = (GRIP * imp) / (ia + ib);
      const f = clamp(slip / (3 * (ia + ib)), -most, most);
      a.vx += f * ny * ia;
      a.vy -= f * nx * ia;
      b.vx -= f * ny * ib;
      b.vy += f * nx * ib;
      a.w -= (2 * f * ia) / a.r;
      b.w -= (2 * f * ib) / b.r;
      if (into > 25) m.events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, force: into });
    }
  }
}

function physics(m, dt) {
  m.gapX = gapAt(m, m.roundTime);
  pullNeighbours(m, dt);
  for (const p of m.pucks) {
    if (PROBLEMS[p.kind].grows) p.r = Math.min(SCOPE_MAX, p.r + SCOPE_RATE * dt);
    if (p.held) moveHeld(p, p.side, dt);
    else moveFree(m, p, dt);
  }
  const before = m.pucks.map((p) => (p.armed ? [p.vx, p.vy] : null));
  hitPucks(m);
  for (const p of m.pucks) {
    hitMugs(m, p);
    hitDivider(m, p);
    hitBounds(m, p);
    // A puck changes sides only once its centre is clear of the divider.
    const other = 1 - p.side;
    if (!p.held && local(other, p.x, p.y).y > MID + WALL / 2) {
      const from = p.side;
      p.side = other;
      p.armed = !!PROBLEMS[p.kind].blast;
      if (PROBLEMS[p.kind].grows) p.r = R;
      m.through[from]++;
      m.events.push({ type: 'through', seat: from, kind: p.kind, left: countOn(m, from), x: p.x, y: p.y });
    }
  }
  // A passed-on deploy goes off at the first real knock, or once it settles.
  m.pucks.forEach((p, i) => {
    if (!p.armed) return;
    const jolt = before[i] ? Math.hypot(p.vx - before[i][0], p.vy - before[i][1]) : 0;
    if (p.held || jolt > 40 || Math.hypot(p.vx, p.vy) < 25) explode(m, p);
  });
}

// ---------- Bots: they play through grab, drag and release like anyone else ----------

function laneBlocked(m, seat, id, gx, aim) {
  const dx = aim - gx;
  const dy = MID - REST_Y;
  const len = Math.hypot(dx, dy);
  return [...m.pucks, ...m.mugs].some((p) => {
    if (p.id === id) return false;
    const at = local(seat, p.x, p.y);
    const along = ((at.x - gx) * dx + (at.y - REST_Y) * dy) / len;
    const off = Math.abs((at.x - gx) * dy - (at.y - REST_Y) * dx) / len;
    return along > 0 && along < len + 12 && off < 2 * R;
  });
}

function botStep(m, seat, dt) {
  const b = m.bots[seat];
  const skill = BOTS[b.id];
  b.t -= dt;
  if (b.phase === 'think') {
    if (b.t > 0) return;
    const mine = m.pucks.filter((p) => p.side === seat && Math.hypot(p.vx, p.vy) < 50 && Math.abs(p.y - MID) > WALL);
    if (!mine.length) { b.t = 0.1; return; }
    // Aim at where the gap will be when the shot gets there.
    const gapIn = (dist) => local(seat, gapAt(m, m.roundTime + dist / skill.speed + skill.hold + 0.25), 0).x;
    let pick = null;
    let pickCost = Infinity;
    for (const p of mine) {
      const at = local(seat, p.x, p.y);
      const aim = gapIn(MAX_PULL * 0.85 + Math.hypot(at.x - 50, at.y - rest(p)));
      for (const gx of skill.look ? [30, 40, 50, 60, 70] : [clamp(at.x, 28, 72)]) {
        const cost = Math.hypot(at.x - gx, at.y - REST_Y) + Math.abs(gx - aim) * 0.3 + rand(m) * 15 + (skill.look && laneBlocked(m, seat, p.id, gx, aim) ? 60 : 0);
        if (cost < pickCost) { pick = { p, gx, aim }; pickCost = cost; }
      }
    }
    if (!grab(m, seat, pick.p.x, pick.p.y)) { b.t = 0.1; return; }
    const held = m.held[seat];
    const line = rest(held);
    const angle = Math.atan2(pick.aim - pick.gx, line - MID) + (rand(m) + rand(m) + rand(m) - 1.5) * 2 * skill.err;
    const pull = MAX_PULL * between(m, skill.power);
    b.hand = local(seat, held.x, held.y);
    b.path = [
      { x: pick.gx, y: line - 0.2 },
      { x: pick.gx - Math.sin(angle) * pull, y: line + Math.cos(angle) * pull },
    ];
    b.phase = 'pull';
    b.t = 3;
    return;
  }
  if (!m.held[seat]) { b.phase = 'think'; b.t = between(m, skill.think); return; }
  if (b.phase === 'pull') {
    const to = b.path[0];
    const d = Math.hypot(to.x - b.hand.x, to.y - b.hand.y);
    const k = Math.min(1, (skill.speed * dt) / (d || 1));
    b.hand.x += (to.x - b.hand.x) * k;
    b.hand.y += (to.y - b.hand.y) * k;
    const out = local(seat, b.hand.x, b.hand.y);
    drag(m, seat, out.x, out.y);
    if (k === 1) b.path.shift();
    if (!b.path.length || b.t <= 0) { b.phase = 'hold'; b.t = skill.hold; }
    return;
  }
  if (b.t <= 0) {
    release(m, seat);
    b.phase = 'think';
    b.t = between(m, skill.think);
  }
}

// ---------- Match flow ----------

function step(m, dt = STEP) {
  if (m.phase === 'over') return;
  const before = m.phaseTime;
  m.phaseTime += dt;
  m.time += dt;
  m.tick++;
  if (m.phase === 'countdown') {
    const beat = COUNTDOWN / 3;
    if (before === 0 || Math.floor(before / beat) !== Math.floor(m.phaseTime / beat)) {
      const n = 3 - Math.floor(m.phaseTime / beat);
      if (n > 0) m.events.push({ type: 'count', n });
    }
    if (m.phaseTime >= COUNTDOWN) {
      m.phase = 'play';
      m.phaseTime = 0;
      m.events.push({ type: 'go' });
    }
    return;
  }
  if (m.phase === 'play') {
    m.roundTime += dt;
    const left = m.limit - m.roundTime;
    if (left > 0 && left < 5 && Math.ceil(left) !== Math.ceil(left + dt)) m.events.push({ type: 'tick', n: Math.ceil(left) });
    if (left <= 0 && left + dt > 0 && countOn(m, 0) === countOn(m, 1)) m.events.push({ type: 'sudden' });
    if (m.roundTime > m.limit * WIDEN_AT) {
      if (m.gap === GAP) m.events.push({ type: 'widen' });
      m.gap = Math.min(GAP_MAX, GAP + (m.roundTime - m.limit * WIDEN_AT) * 0.5);
    }
    for (let seat = 0; seat < 2; seat++) if (m.bots[seat]) botStep(m, seat, dt);
  }
  physics(m, dt);
  if (m.follow) return; // only the host decides who wins
  if (m.phase === 'play') {
    const n = [countOn(m, 0), countOn(m, 1)];
    const cleared = n[0] === 0 || n[1] === 0;
    if (cleared || (m.roundTime >= m.limit && n[0] !== n[1])) {
      const winner = n[0] < n[1] ? 0 : 1;
      m.phase = 'round';
      m.phaseTime = 0;
      m.roundWinner = winner;
      m.score[winner]++;
      if (cleared) m.fastest[winner] = Math.min(m.fastest[winner], m.roundTime);
      for (const p of m.pucks) if (p.held) { p.held = false; p.grip = null; p.vx = 0; p.vy = 0; }
      m.held = [null, null];
      m.events.push({ type: 'round', winner, time: m.roundTime, cleared });
    }
  } else if (m.phaseTime >= ROUND_PAUSE) {
    if (m.score[m.roundWinner] >= ROUNDS_TO_WIN) {
      m.phase = 'over';
      m.winner = m.roundWinner;
      m.events.push({ type: 'over', winner: m.winner });
    } else startRound(m);
  }
}

// ---------- Online: the host runs the match, the guest predicts it ----------
//
// The guest's copy is turned round, so both players are seat 0 on their own screen. It runs slightly
// ahead of the host, so its moves arrive just in time. Every snapshot rewinds it to the host's
// state and replays the moves the host has not seen yet. Nothing here knows about the network.

const KINDS = Object.keys(PROBLEMS);
const PHASES = ['countdown', 'play', 'round', 'over'];
// Everything else is only sound and sparks, which the guest works out for itself.
const TOLD = ['sling', 'blast', 'through', 'count', 'go', 'tick', 'widen', 'sudden', 'round', 'over'];
const AHEAD = 4;
const REPLAY_MAX = 150;
const short = (v) => Math.round(v * 1000) / 1000;
const within = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
const isSeat = (v) => v === 0 || v === 1;

function createHost(m) {
  return { m, inbox: [], ack: 0, margin: AHEAD, heard: 0, told: [] };
}
// A message from the guest: its clock, and moves as [number, tick, action, x or puck id, y].
function hostReceive(h, msg) {
  if (!msg || !within(msg.k, 0, 1e9) || !Array.isArray(msg.i) || msg.i.length > 400) return;
  h.margin = msg.k - h.m.tick;
  h.heard = msg.k;
  for (const i of msg.i) {
    if (Array.isArray(i) && within(i[0], 0, 1e9) && within(i[1], 0, 1e9) && within(i[3], -1e3, 1e3) && within(i[4], -1e3, 1e3)) h.inbox.push(i);
  }
}
function play(m, seat, [, , action, x, y]) {
  if (action === 'grab') {
    const p = m.pucks.find((q) => q.id === x);
    if (p) grab(m, seat, p.x, p.y);
  } else if (action === 'drag') {
    const at = local(seat, x, y);
    drag(m, seat, at.x, at.y);
  } else if (action === 'release') release(m, seat);
  else if (action === 'cancel') release(m, seat, true);
}
function hostStep(h) {
  const { m, inbox } = h;
  while (inbox.length && (inbox[0][1] <= m.tick || inbox[0][1] > m.tick + REPLAY_MAX)) {
    const move = inbox.shift();
    play(m, 1, move);
    h.ack = move[0];
  }
  step(m);
  const events = m.events.splice(0);
  h.told.push(...events.filter((e) => TOLD.includes(e.type)));
  return events;
}
// The whole match as the guest sees it, plus what happened since the last snapshot.
function hostSnapshot(h) {
  const { m } = h;
  const flip = (seat) => (isSeat(seat) ? 1 - seat : -1);
  const swap = ([a, b]) => [b, a].map((v) => (Number.isFinite(v) ? short(v) : null));
  return {
    k: m.tick, a: h.ack, c: [h.margin, h.heard], l: m.limit,
    f: PHASES.indexOf(m.phase), g: STAGES.indexOf(m.stage), n: [m.round, flip(m.roundWinner), flip(m.winner)],
    t: [m.phaseTime, m.roundTime, m.time, m.gap].map(short),
    s: [swap(m.score), swap(m.shots), swap(m.through), swap(m.fastest)],
    p: m.pucks.map((p) => {
      const at = local(1, p.x, p.y);
      const to = local(1, p.tx, p.ty);
      return [p.id, KINDS.indexOf(p.kind), 1 - p.side, p.r, at.x, at.y, -p.vx, -p.vy, p.w, (p.held ? 1 : 0) + (p.armed ? 2 : 0) + (p.flung ? 4 : 0), p.grip, to.x, to.y]
        .map((v) => (v === null ? null : short(v)));
    }),
    e: h.told.splice(0).map((e) => {
      const out = { ...e };
      if (isSeat(e.seat)) out.seat = 1 - e.seat;
      if (isSeat(e.winner)) out.winner = 1 - e.winner;
      if ('x' in e) Object.assign(out, local(1, e.x, e.y));
      return out;
    }),
  };
}

function createGuest() {
  return { m: Object.assign(createMatch({ bots: [null, null] }), { follow: true }), moves: [], unsent: [], count: 0, rate: 1, jumped: -1, fresh: true };
}
// The guest's own move: applied at once, and queued for the host.
function guestMove(g, action, x = 0, y = 0) {
  const move = [++g.count, g.m.tick, action, x, y];
  play(g.m, 0, move);
  g.moves.push(move);
  g.unsent.push(move);
}
const guestMessage = (g) => ({ k: g.m.tick, i: g.unsent.splice(0) });
function guestStep(g) {
  step(g.m);
  return g.m.events.splice(0).filter((e) => !TOLD.includes(e.type) || (e.type === 'sling' && e.seat === 0));
}
function readable(s) {
  const pair = (v, ok) => Array.isArray(v) && v.length === 2 && v.every(ok);
  const count = (v) => within(v, 0, 1e6);
  return !!s && within(s.l, 10, 600) && count(s.k) && count(s.a) && Array.isArray(s.c) && within(s.c[0], -1e9, 1e9) && within(s.c[1], 0, 1e9)
    && PHASES[s.f] !== undefined && STAGES[s.g] !== undefined
    && Array.isArray(s.n) && count(s.n[0]) && [s.n[1], s.n[2]].every((v) => v === -1 || isSeat(v))
    && Array.isArray(s.t) && s.t.length === 4 && s.t.every(count)
    && Array.isArray(s.s) && s.s.length === 4 && s.s.every((v, i) => pair(v, (n) => count(n) || (i === 3 && n === null)))
    && Array.isArray(s.p) && s.p.length === PUCKS * 2 && s.p.every((p) => Array.isArray(p) && p.length === 13
      && KINDS[p[1]] !== undefined && isSeat(p[2]) && within(p[3], 1, 10) && p.every((v, i) => within(v, -1e4, 1e4) || (i === 10 && v === null)))
    && Array.isArray(s.e) && s.e.every((e) => e && TOLD.includes(e.type) && (e.seat === undefined || isSeat(e.seat)) && (e.winner === undefined || isSeat(e.winner))
      && (e.kind === undefined || KINDS.includes(e.kind)) && ['x', 'y', 'left', 'power', 'n'].every((k) => e[k] === undefined || within(e[k], -1e4, 1e4)));
}
// Takes the host's state and returns what happened, or null if the message makes no sense.
function guestReceive(g, s) {
  if (!readable(s)) return null;
  const { m } = g;
  const [margin, heard] = s.c;
  let target = m.tick;
  if (g.fresh) {
    target = g.jumped = s.k + AHEAD * 2;
    g.fresh = false;
  } else if (heard > g.jumped) {
    // Drift towards arriving just in time, or jump if the clocks are far apart.
    g.rate = 1 + clamp((AHEAD - margin) * 0.008, -0.1, 0.1);
    if (Math.abs(AHEAD - margin) > 40) target = g.jumped = m.tick + AHEAD - margin;
  }
  const seen = new Map(m.pucks.map((p) => [p.id, p]));
  const sameRound = m.round === s.n[0];
  if (!sameRound || m.stage !== STAGES[s.g]) furnish(m, STAGES[s.g]);
  m.tick = s.k;
  m.limit = s.l;
  m.phase = PHASES[s.f];
  [m.round, m.roundWinner, m.winner] = s.n;
  [m.phaseTime, m.roundTime, m.time, m.gap] = s.t;
  [m.score, m.shots, m.through] = s.s;
  m.fastest = s.s[3].map((v) => v ?? Infinity);
  m.held = [null, null];
  m.pucks = s.p.map(([id, kind, side, r, x, y, vx, vy, w, bits, grip, tx, ty]) => {
    const p = { id, kind: KINDS[kind], side, r, x, y, vx, vy, w, a: 0, held: !!(bits & 1), armed: !!(bits & 2), flung: !!(bits & 4), grip, tx, ty };
    if (p.held) m.held[side] = p;
    return p;
  });
  g.moves = g.moves.filter((move) => move[0] > s.a);
  target = clamp(target, s.k, s.k + REPLAY_MAX);
  let next = 0;
  while (true) {
    while (next < g.moves.length && g.moves[next][1] <= m.tick) play(m, 0, g.moves[next++]);
    if (m.tick >= target || m.phase === 'over') break;
    step(m);
  }
  m.events.length = 0;
  // Remember how far each puck jumped, so the screen can glide there instead.
  for (const p of m.pucks) {
    const was = sameRound && seen.get(p.id);
    p.ox = was ? was.x + (was.ox || 0) - p.x : 0;
    p.oy = was ? was.y + (was.oy || 0) - p.y : 0;
    p.a = was ? was.a : 0;
  }
  return s.e;
}

// ---------- Saved records ----------

function normalizeProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const wins = src.wins && typeof src.wins === 'object' ? src.wins : {};
  return {
    wins: Object.fromEntries(Object.keys(BOTS).map((k) => [k, whole(wins[k])])),
    games: whole(src.games),
    streak: whole(src.streak),
    bestStreak: whole(src.bestStreak),
    fastest: Number.isFinite(src.fastest) && src.fastest > 0 ? src.fastest : null,
    difficulty: Object.hasOwn(BOTS, src.difficulty) ? src.difficulty : 'easy',
    learned: src.learned === true,
  };
}

// Records a finished match against a bot, played from seat 0.
function recordMatch(profile, m, difficulty) {
  const won = m.winner === 0;
  profile.games++;
  profile.streak = won ? profile.streak + 1 : 0;
  if (won) profile.wins[difficulty]++;
  profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
  const newFastest = m.fastest[0] < (profile.fastest ?? Infinity);
  if (newFastest) profile.fastest = m.fastest[0];
  return { won, newFastest };
}

    return { W, H, MID, WALL, R, MUG_R, BAND_Y, STEP, BOTS, BUZZER, COUNTDOWN, PUCKS, PROBLEMS, STAGES, createMatch, step, grab, drag, release, pullOf, local, countOn, normalizeProfile, recordMatch, createHost, hostReceive, hostStep, hostSnapshot, createGuest, guestMove, guestMessage, guestStep, guestReceive };
  })();
  const { W, H, MID, WALL, R, MUG_R, BAND_Y, STEP, BOTS, BUZZER, COUNTDOWN, PUCKS, PROBLEMS, STAGES, createMatch, step, grab, drag, release, pullOf, local, countOn, normalizeProfile, recordMatch, createHost, hostReceive, hostStep, hostSnapshot, createGuest, guestMove, guestMessage, guestStep, guestReceive } = sim;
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

})();
