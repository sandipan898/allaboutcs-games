// Sling Puck rules: no DOM, no clock, no Math.random, so the same inputs always replay the same match.
//
// Seat 0 plays from the bottom, seat 1 from the top. Bands, grabs and bots work in seat-local
// coordinates, where your own band is always at the bottom; local() converts either way.

export const W = 100;
export const H = 184;
export const MID = H / 2;
export const WALL = 5;
export const R = 4.2;
export const GAP = 14.5;
export const GAP_MAX = 26;
// The gap starts to widen this far into a round.
export const WIDEN_AT = 2 / 3;
// At the buzzer the side with fewer pucks wins. If level, the next puck through decides it.
export const BUZZER = 60;
export const BAND_Y = H - 28;
export const REST_Y = BAND_Y - R;
export const MAX_PULL = 24;
export const MIN_PULL = 3;
export const MAX_SPEED = 340;
export const STEP = 1 / 120;
export const PUCKS = 6;
export const ROUNDS_TO_WIN = 2;
export const COUNTDOWN = 2.4;
export const ROUND_PAUSE = 2.2;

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
export const PROBLEMS = {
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
export const SCOPE_MAX = 5.6;
const SCOPE_RATE = 0.09;
const BLAST_REACH = 30;
const BLAST_SPEED = 190;
const PULL_REACH = 22;
const PULL_FORCE = 130;

// Table layouts, one per round. Positions are seat-local, so both desks get the same furniture.
export const MUG_R = 4.6;
const MUG_KICK = 45;
const SPILL_DRAG = 4;
export const STAGES = [
  { id: 'monday', name: 'Monday morning', mugs: [[21, 115], [79, 115]], spills: [], sway: 0 },
  { id: 'coffee', name: 'Coffee spill', mugs: [[21, 113]], spills: [[73, 121, 12]], sway: 0 },
  { id: 'deadline', name: 'Moving deadline', mugs: [], spills: [], sway: 18 },
];
const SWAY_PERIOD = 7;

// think: pause between shots. speed: how fast the hand moves. err: aim error in radians.
export const BOTS = {
  easy: { label: 'Easy', who: 'Intern', think: [1.4, 2.6], speed: 65, err: 0.17, power: [0.55, 0.85], hold: 0.4, look: false },
  normal: { label: 'Normal', who: 'Manager', think: [0.7, 1.3], speed: 95, err: 0.11, power: [0.65, 0.95], hold: 0.28, look: false },
  hard: { label: 'Hard', who: 'The VP', think: [0.45, 0.9], speed: 115, err: 0.08, power: [0.7, 1], hold: 0.22, look: true },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function local(seat, x, y) {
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

export function createMatch({ seed = 1, bots = [null, 'normal'], stage = 0, limit = BUZZER } = {}) {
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

export const countOn = (m, seat) => m.pucks.reduce((n, p) => n + (p.side === seat ? 1 : 0), 0);

// ---------- Input: the only three things a player can do ----------

export function grab(m, seat, x, y) {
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

export function drag(m, seat, x, y) {
  const p = m.held[seat];
  if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
  p.tx = x;
  p.ty = y;
}

// The pull of a held puck in local coordinates, or null while it is not against the band.
export function pullOf(m, seat) {
  const p = m.held[seat];
  if (!p || p.grip === null) return null;
  const at = local(seat, p.x, p.y);
  const dx = p.grip - at.x;
  const dy = rest(p) - at.y;
  const len = Math.hypot(dx, dy);
  return { dx, dy, len, power: Math.min(1, len / MAX_PULL) };
}

// cancel puts the puck down without slinging it.
export function release(m, seat, cancel = false) {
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

export function step(m, dt = STEP) {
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

export function createHost(m) {
  return { m, inbox: [], ack: 0, margin: AHEAD, heard: 0, told: [] };
}
// A message from the guest: its clock, and moves as [number, tick, action, x or puck id, y].
export function hostReceive(h, msg) {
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
export function hostStep(h) {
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
export function hostSnapshot(h) {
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

export function createGuest() {
  return { m: Object.assign(createMatch({ bots: [null, null] }), { follow: true }), moves: [], unsent: [], count: 0, rate: 1, jumped: -1, fresh: true };
}
// The guest's own move: applied at once, and queued for the host.
export function guestMove(g, action, x = 0, y = 0) {
  const move = [++g.count, g.m.tick, action, x, y];
  play(g.m, 0, move);
  g.moves.push(move);
  g.unsent.push(move);
}
export const guestMessage = (g) => ({ k: g.m.tick, i: g.unsent.splice(0) });
export function guestStep(g) {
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
export function guestReceive(g, s) {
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

export function normalizeProfile(raw) {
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
export function recordMatch(profile, m, difficulty) {
  const won = m.winner === 0;
  profile.games++;
  profile.streak = won ? profile.streak + 1 : 0;
  if (won) profile.wins[difficulty]++;
  profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
  const newFastest = m.fastest[0] < (profile.fastest ?? Infinity);
  if (newFastest) profile.fastest = m.fastest[0];
  return { won, newFastest };
}
