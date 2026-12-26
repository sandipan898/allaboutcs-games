import {
  COLS, ROWS, TILE, UP, DOWN, LEFT, RIGHT,
  SPEED_PRESETS, DIFF_PRESETS, GHOST_DEFS,
  createMatch, begin, step, loadLevel, applySettings, speedMeter, lightValue, setGrid,
} from './sim.mjs';

const SETTINGS_KEY = 'neonMuncher.settings.v1';
const BEST_KEY = 'neonMuncher.best.v1';
const HISTORY_KEY = 'neonMuncher.history.v1';
const STEP = 1 / 120;
const GRID_LABEL = ['Wide', 'Classic', 'Near', 'Close'];
const GRID_HINT = ['big pieces', 'classic size', 'smaller pieces', 'tiny pieces'];

const canvas = document.getElementById('game');
const wrap = document.getElementById('boardWrap');
const ui = {
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  level: document.getElementById('level'),
  heat: document.getElementById('heatFill'),
  heatLabel: document.getElementById('heatLabel'),
  lives: document.getElementById('lives'),
  mazeName: document.getElementById('mazeName'),
  banner: document.getElementById('banner'),
  bannerTitle: document.getElementById('bannerTitle'),
  bannerSub: document.getElementById('bannerSub'),
  overlay: document.getElementById('overlay'),
  speedFill: document.getElementById('speedFill'),
  speedNow: document.getElementById('speedNow'),
  diffFill: document.getElementById('diffFill'),
  diffNow: document.getElementById('diffNow'),
  gridNow: document.getElementById('gridNow'),
  fact: document.getElementById('fact'),
  finalScore: document.getElementById('finalScore'),
  finalBest: document.getElementById('finalBest'),
  finalLevel: document.getElementById('finalLevel'),
  deathCause: document.getElementById('deathCause'),
  newRecord: document.getElementById('newRecord'),
  history: document.getElementById('history'),
  games: document.getElementById('gamesPlayed'),
  bestMeta: document.getElementById('bestMeta'),
  bestBig: document.getElementById('bestBig'),
  floaters: document.getElementById('floaters'),
  legend: document.getElementById('legend'),
};

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let settings = loadSettings();
let best = loadBest();
let history = loadHistory();
let historyTab = 'top';
let lastEntry = null;
let state = createMatch({ speedIndex: settings.speed, diffIndex: settings.difficulty, gridIndex: settings.grid });
function boardCols() { return state.cols || COLS; }
function boardRows() { return state.rows || ROWS; }
let wish = null;
let paused = false;
let reported = false;
let shake = 0;
let flash = 0;
let factI = 0;
const particles = [];
const floaters = [];
let audio = null;
let view = null;
let acc = 0;
let last = 0;
let shown = {};

function loadSettings() {
  const base = { speed: 1, difficulty: 1, muted: false, control: 'both', grid: 1, console: false, theme: systemTheme() };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!raw) return base;
    const control = raw.control === 'keys' || raw.control === 'mouse' ? raw.control : 'both';
    return {
      speed: clampIndex(raw.speed, 3, 1),
      difficulty: clampIndex(raw.difficulty, 3, 1),
      muted: !!raw.muted,
      control,
      grid: clampIndex(raw.grid, 3, 1),
      console: !!raw.console,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : systemTheme(),
    };
  } catch (e) { return base; }
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}
function loadBest() {
  try { return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0); } catch (e) { return 0; }
}
function emptyHistory() {
  return { top: [], recent: [], games: 0 };
}
function normalizeEntry(row) {
  if (!row || typeof row !== 'object') return null;
  const score = Number(row.score);
  if (!Number.isFinite(score)) return null;
  return {
    score,
    level: Math.max(1, Number(row.level) || 1),
    speed: row.speed || '',
    difficulty: row.difficulty || '',
    date: Number(row.date || row.at) || 0,
  };
}
function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (Array.isArray(raw)) {
      const recent = raw.map(normalizeEntry).filter(Boolean).slice(0, 8);
      const top = [...recent].sort((a, b) => b.score - a.score || b.date - a.date).slice(0, 5);
      return { top, recent, games: recent.length };
    }
    if (raw && typeof raw === 'object') {
      const top = (raw.top || []).map(normalizeEntry).filter(Boolean).slice(0, 5);
      const recent = (raw.recent || []).map(normalizeEntry).filter(Boolean).slice(0, 8);
      return { top, recent, games: Math.max(0, Number(raw.games) || recent.length) };
    }
  } catch (e) { /* ignore */ }
  return emptyHistory();
}
function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* ignore */ }
}
function systemTheme() {
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
function applyTheme(theme) {
  settings.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', settings.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', settings.theme === 'light' ? '#f6f3ec' : '#070814');
  const btn = document.getElementById('btnTheme');
  if (btn) {
    btn.setAttribute('aria-pressed', settings.theme === 'light' ? 'true' : 'false');
    btn.setAttribute('aria-label', settings.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }
}
function clampIndex(v, max, fallback) {
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return n >= 0 && n <= max ? n : fallback;
}

function track(name, data) {
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      window.umami.track(name, Object.assign({ game: 'neon-muncher' }, data));
    }
  } catch (e) { /* analytics must never break the game */ }
}
function playSettings() {
  return { speed: SPEED_PRESETS[settings.speed].id, difficulty: DIFF_PRESETS[settings.difficulty].id };
}

// --- Audio (synthesized — no files to download) ---------------------------

class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.voice = null;
    this.noise = null;
    this.muted = settings.muted;
    this.waka = 0;
  }
  unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
    if (!this.ctx) {
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.22;
      this.master.connect(this.ctx.destination);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = 180;
      g.gain.value = 0;
      o.connect(g);
      g.connect(this.master);
      o.start();
      this.voice = { o, g };
      const len = this.ctx.sampleRate * 0.25;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* audio is optional */ }
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.22, this.ctx.currentTime, 0.03);
  }
  tone(freq, dur, type, vol, slide) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(40, freq), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  burst() {
    if (!this.ctx || this.muted || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.25);
  }
  dot() {
    this.waka ^= 1;
    this.tone(this.waka ? 390 : 310, 0.05, 'square', 0.045);
  }
  power() { this.tone(520, 0.09, 'square', 0.06); this.tone(760, 0.14, 'square', 0.05); }
  ghost(chain) {
    const f = 520 * Math.pow(1.25, Math.min(chain, 4));
    this.tone(f, 0.16, 'square', 0.07, f * 1.6);
  }
  fruit() { this.tone(880, 0.12, 'sine', 0.07); this.tone(1320, 0.18, 'sine', 0.04); }
  die() { this.tone(420, 0.45, 'sawtooth', 0.06, 70); this.burst(); }
  clear() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.12, 'square', 0.05), i * 70)); }
  start() { [392, 523, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.09, 'square', 0.05), i * 60)); }
  life() { this.tone(660, 0.08, 'square', 0.05); this.tone(880, 0.14, 'square', 0.05); }
  siren(playing, remain, fright, now) {
    if (!this.voice || !this.ctx) return;
    const t = this.ctx.currentTime;
    let freq = 150 + (1 - remain) * 460;
    if (fright > 0) freq = 620 + Math.sin(now * 28) * 50;
    this.voice.o.frequency.setTargetAtTime(freq, t, 0.08);
    const vol = !playing || this.muted ? 0 : (fright > 0 ? 0.035 : 0.02);
    this.voice.g.gain.setTargetAtTime(vol, t, 0.06);
  }
}

// --- Rendering ------------------------------------------------------------

function compile(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

const MAZE_VS = 'attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}';
const SPRITE_VS = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute float a_kind;
attribute float a_aux;
attribute float a_aux2;
attribute vec3 a_col;
uniform vec2 u_grid;
uniform vec4 u_fit;
varying vec2 v_uv;
varying float v_kind;
varying float v_aux;
varying float v_aux2;
varying vec3 v_col;
void main(){
  vec2 n=vec2(a_pos.x/u_grid.x*2.0-1.0, 1.0-a_pos.y/u_grid.y*2.0);
  gl_Position=vec4(n*u_fit.xy+u_fit.zw,0.0,1.0);
  v_uv=a_uv; v_kind=a_kind; v_aux=a_aux; v_aux2=a_aux2; v_col=a_col;
}`;

function mazeFS(deriv) {
  return (deriv ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV 1\n' : '') + `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_tiles;
uniform vec2 u_grid;
uniform vec2 u_res;
uniform vec4 u_fit;
uniform vec4 u_flags;
uniform vec4 u_more;
uniform float u_time;
uniform float u_flash;
uniform float u_light;
float idAt(vec2 t){
  if(t.x<0.0||t.y<0.0||t.x>=u_grid.x||t.y>=u_grid.y) return 0.0;
  return floor(texture2D(u_tiles,(t+0.5)/u_grid).r*255.0+0.5);
}
float sdBox(vec2 p, vec2 bmin, vec2 bmax, float rad){
  vec2 c=(bmin+bmax)*0.5;
  vec2 h=max((bmax-bmin)*0.5-vec2(rad), vec2(0.001));
  vec2 q=abs(p-c)-h;
  return length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-rad;
}
void main(){
  vec2 ndc=vec2(gl_FragCoord.x/u_res.x*2.0-1.0, gl_FragCoord.y/u_res.y*2.0-1.0);
  vec2 m=(ndc-u_fit.zw)/max(u_fit.xy, vec2(0.0001));
  vec2 tp=vec2((m.x*0.5+0.5)*u_grid.x, (0.5-m.y*0.5)*u_grid.y);
  float day=step(0.5, u_light);
  vec3 bg=mix(vec3(0.015,0.02,0.055), vec3(0.965,0.945,0.90), day);
  if(tp.x<-0.2||tp.y<-0.2||tp.x>u_grid.x+0.2||tp.y>u_grid.y+0.2){
    gl_FragColor=vec4(bg,1.0); return;
  }
  vec2 tile=floor(tp);
  vec2 l=tp-tile-0.5;
  float id=idAt(tile);
  vec3 col=bg;
  if(id>0.5 && id<1.5){
    float r=0.22;
    float nL=idAt(tile+vec2(-1.0,0.0))==1.0?0.0:r;
    float nR=idAt(tile+vec2(1.0,0.0))==1.0?0.0:r;
    float nU=idAt(tile+vec2(0.0,-1.0))==1.0?0.0:r;
    float nD=idAt(tile+vec2(0.0,1.0))==1.0?0.0:r;
    float outer=0.0;
    if(tile.x<0.5){ nL=0.0; outer=1.0; }
    if(tile.x>u_grid.x-1.5){ nR=0.0; outer=1.0; }
    if(tile.y<0.5){ nU=0.0; outer=1.0; }
    if(tile.y>u_grid.y-1.5){ nD=0.0; outer=1.0; }
    vec2 bmin=vec2(-0.5+nL,-0.5+nU);
    vec2 bmax=vec2(0.5-nR,0.5-nD);
    float rad=outer>0.5?0.0:min(r, min(bmax.x-bmin.x, bmax.y-bmin.y)*0.49);
    float d=sdBox(l,bmin,bmax,max(rad,0.0));
    #ifdef HAS_DERIV
      float aa=fwidth(d)*1.25;
    #else
      float aa=0.025;
    #endif
    float mask=1.0-smoothstep(-aa, aa, d);
    vec3 core=mix(vec3(0.07,0.28,0.92), vec3(0.08,0.18,0.52), day);
    vec3 edge=mix(vec3(0.62,0.88,1.0), vec3(0.15,0.32,0.72), day);
    float rim=smoothstep(0.16,0.0,abs(d));
    vec3 wall=mix(core, edge, rim);
    wall+=vec3(1.0,0.84,0.45)*smoothstep(0.07,0.0,abs(d+0.11))*0.7;
    wall+=vec3(0.35,0.6,1.0)*exp(-abs(d)*7.0)*0.35;
    col=mix(bg, wall, mask);
    col+=mix(vec3(0.25,0.5,1.0), vec3(0.12,0.24,0.62), day)*exp(-max(d,0.0)*9.0)*mix(0.55,0.28,day)*(1.0-mask);
  } else {
    col=mix(vec3(0.012,0.02,0.06), vec3(0.945,0.925,0.875), day);
    float glow=0.0;
    if(idAt(tile+vec2(-1.0,0.0))==1.0) glow=max(glow, exp(-(l.x+0.5)*7.5));
    if(idAt(tile+vec2(1.0,0.0))==1.0) glow=max(glow, exp(-(-l.x+0.5)*7.5));
    if(idAt(tile+vec2(0.0,-1.0))==1.0) glow=max(glow, exp(-(l.y+0.5)*7.5));
    if(idAt(tile+vec2(0.0,1.0))==1.0) glow=max(glow, exp(-(-l.y+0.5)*7.5));
    col+=mix(vec3(0.18,0.4,0.95), vec3(0.16,0.30,0.62), day)*glow*mix(0.45,0.2,day);
    if(id>2.5 && id<3.5) col=mix(vec3(0.05,0.02,0.09), vec3(0.86,0.84,0.93), day);
    if(id>1.5 && id<2.5){
      col=mix(vec3(0.07,0.03,0.1), vec3(0.90,0.86,0.76), day);
      float bar=smoothstep(0.09,0.04,abs(l.y))*step(abs(l.x),0.42);
      col+=vec3(0.72,0.42,0.05)*bar;
    }
    if(id>3.5 && id<4.5 && u_flags.x>0.5){
      float sheen=0.55+0.45*sin(tp.x*2.2+tp.y*1.4+u_time*2.0);
      col+=vec3(0.20,0.55,0.95)*mix(0.22,0.38,day)*sheen;
    }
    if(id>7.5 && id<8.5 && u_flags.y>0.5){
      float spin=sin(atan(l.y,l.x)*5.0+u_time*3.0);
      col+=vec3(0.55,0.22,0.9)*(0.22+0.14*spin);
    }
    if(id>4.5 && id<5.5){
      col+=mix(vec3(0.15,0.35,0.7), vec3(0.25,0.32,0.5), day)*mix(0.12,0.16,day);
    }
    if(id>8.5 && id<9.5 && u_more.x>0.5){
      float pud=length(l*vec2(1.05,1.35))-0.3;
      col=mix(col, vec3(0.42,0.1,0.62), smoothstep(0.1,-0.12,pud));
      col+=vec3(0.7,0.3,1.0)*exp(-abs(pud)*5.0)*0.25;
    }
    if(id>9.5 && id<10.5 && u_more.y>0.5){
      float dia=abs(l.x)+abs(l.y)-0.2;
      col=mix(col, vec3(0.25,1.0,0.82), smoothstep(0.08,0.0,dia));
      col+=vec3(0.4,1.0,0.85)*exp(-abs(dia)*6.0)*0.35;
    }
    if(id>10.5 && id<11.5 && u_more.z>0.5){
      float w=sin(u_time*(3.1+u_more.w*0.28)+tile.x*1.3+tile.y*0.7);
      float hot=smoothstep(0.05,0.35,w);
      float core=length(l)-0.16;
      col=mix(col, mix(vec3(0.12,0.22,0.45), vec3(1.0,0.92,0.35), hot), 0.45);
      if(core<0.0) col=mix(vec3(0.45,0.7,1.0), vec3(1.0,0.95,0.55), hot);
    }
  }
  float vig=smoothstep(1.25,0.55,length(m));
  col*=mix(0.92,1.0,vig);
  col=mix(col, vec3(1.0), clamp(u_flash,0.0,0.45));
  gl_FragColor=vec4(col,1.0);
}`;
}

function spriteFS(deriv) {
  return (deriv ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV 1\n' : '') + `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
varying float v_kind;
varying float v_aux;
varying float v_aux2;
varying vec3 v_col;
uniform float u_time;
uniform float u_light;
float aa(float d){
  #ifdef HAS_DERIV
    return fwidth(d)*1.35;
  #else
    return 0.03;
  #endif
}
float star(vec2 p){
  float an=3.14159265/5.0;
  float bn=mod(atan(p.y,p.x)+3.14159265, 2.0*an)-an;
  return length(p)*cos(bn)-0.46;
}
void main(){
  vec2 p=v_uv*2.0-1.0;
  p.y=-p.y;
  float kind=floor(v_kind+0.5);
  float d=1.0;
  vec3 col=v_col;
  float extra=0.0;
  if(kind<0.5){
    float prize=step(0.5, v_aux);
    d=length(p)-(0.32+prize*0.1);
    col=mix(vec3(1.0,0.94,0.78), vec3(0.86,0.42,0.02), step(0.5,u_light));
    col=mix(col, vec3(1.0,0.78,0.16), prize);
    col+=vec3(1.0)*smoothstep(0.28,0.0,length(p-vec2(-0.1,0.12)))*0.55;
  } else if(kind<1.5){
    float pulse=0.5+0.5*sin(u_time*6.5);
    d=length(p)-(0.32+0.08*pulse);
    float ring=abs(length(p)-(0.62+0.05*pulse))-0.04;
    d=min(d, ring);
    col=mix(vec3(1.0,0.95,0.8), vec3(1.0,0.55,0.85), 0.35+0.35*pulse);
    extra=0.25*pulse;
  } else if(kind<2.5){
    float ca=cos(v_aux);
    float sa=sin(v_aux);
    vec2 faceDir=vec2(ca, -sa);
    vec2 side=vec2(-faceDir.y, faceDir.x);
    if(side.y<0.0) side=-side;
    vec2 upDir=side;
    float faceAng=atan(faceDir.y, faceDir.x);
    float ang=atan(p.y,p.x)-faceAng;
    ang=mod(ang+3.14159265, 6.2831853)-3.14159265;
    float mouth=clamp(v_aux2, 0.02, 1.2);
    float body=length(p)-0.72;
    float bite=mouth-abs(ang);
    float pac=max(body, bite);
    d=pac;
    vec2 eyeC=faceDir*-0.14+upDir*0.26;
    vec2 pupilAt=eyeC+faceDir*0.08;
    float munchEye=length(p-eyeC)-0.2;
    float munchPupil=length(p-pupilAt)-0.09;
    float munchGlint=length(p-eyeC-upDir*0.06+faceDir*0.02)-0.045;
    float cheek=length(p-(eyeC+faceDir*0.22))-0.09;
    col=mix(vec3(1.0,0.9,0.22), vec3(1.0,0.55,0.02), smoothstep(-0.35,0.7,dot(p,faceDir)));
    col=mix(col, vec3(1.0,0.98,0.72), smoothstep(0.02,-0.16,body)*0.7);
    if(body<0.0 && pac>0.0) col=mix(vec3(0.45,0.05,0.1), vec3(1.0,0.42,0.16), smoothstep(mouth,0.0,abs(ang)));
    if(cheek<0.0 && pac<0.0) col=mix(col, vec3(1.0,0.42,0.32), 0.8);
    if(munchEye<0.0 && pac<0.0) col=vec3(0.98,0.99,1.0);
    if(munchPupil<0.0 && pac<0.0) col=vec3(0.14,0.07,0.16);
    if(munchGlint<0.0 && munchEye<0.0 && pac<0.0) col=vec3(1.0);
    extra=0.28;
  } else if(kind<4.5){
    vec2 q=p;
    float wave=-0.58+0.1*sin(q.x*9.0+u_time*8.0+v_aux2);
    vec2 box=abs(q-vec2(0.0,-0.02))-vec2(0.42,0.34);
    float rect=length(max(box,vec2(0.0)))+min(max(box.x,box.y),0.0)-0.16;
    float dome=length(vec2(q.x, max(q.y-0.02,0.0)))-0.46;
    float body=max(min(rect, dome), wave-q.y);
    vec2 eL=vec2(-0.18,0.14);
    vec2 eR=vec2(0.18,0.14);
    if(kind>3.5){
      d=body;
      col=mix(vec3(0.18,0.28,0.95), vec3(1.0), clamp(v_aux,0.0,1.0));
      float eye=min(length(q-eL*vec2(1.0,0.7)), length(q-eR*vec2(1.0,0.7)))-0.07;
      float mouth=abs(q.y+0.18+0.05*sin(q.x*14.0+u_time*10.0))-0.035;
      mouth=max(mouth, abs(q.x)-0.28);
      if(eye<0.0 || mouth<0.0) { col=vec3(0.95,0.97,1.0); d=min(d, min(eye, mouth)); }
    } else {
      vec2 pup=vec2(cos(v_aux), -sin(v_aux))*0.07;
      float eye=min(length(q-eL), length(q-eR))-0.15;
      float pupil=min(length(q-eL-pup), length(q-eR-pup))-0.075;
      d=body;
      if(eye<0.02) { col=vec3(0.97,0.98,1.0); d=eye; }
      if(pupil<0.02 && eye<0.04) { col=vec3(0.08,0.12,0.28); d=pupil; }
    }
    extra=0.18;
  } else if(kind<5.5){
    vec2 q=p*0.75;
    vec2 eL=vec2(-0.22,0.05);
    vec2 eR=vec2(0.22,0.05);
    vec2 pup=vec2(cos(v_aux), -sin(v_aux))*0.08;
    float eye=min(length(q-eL), length(q-eR))-0.2;
    float pupil=min(length(q-eL-pup), length(q-eR-pup))-0.09;
    d=eye;
    col=vec3(0.96);
    if(pupil<0.02) { col=vec3(0.15,0.35,0.95); d=pupil; }
  } else if(kind<6.5){
    float g=floor(v_aux+0.5);
    if(g>6.5){ d=star(p); col=vec3(1.0,0.92,0.45); }
    else if(g>5.5){ d=max(abs(p.x)*0.85+abs(p.y)*0.55, abs(p.y)*0.9)-0.48; col=v_col; }
    else if(g<0.5){
      d=min(length(p-vec2(-0.18,0.05))-0.32, length(p-vec2(0.2,-0.08))-0.3);
      col=vec3(0.95,0.16,0.28);
    } else {
      d=length(p-vec2(0.0,-0.04))-0.42;
      col=v_col;
    }
    float leaf=length(p-vec2(0.12,0.42))-0.12;
    if(leaf<0.0 && g<6.5){ d=min(d, leaf); col=vec3(0.25,0.85,0.4); }
    extra=0.12;
  } else if(kind<7.5){
    float amt=clamp(v_aux,0.0,1.0);
    float reach=0.12+amt*0.78;
    float slabT=abs(p.y-(1.0-reach*0.5))-reach*0.5;
    float slabB=abs(p.y-(-1.0+reach*0.5))-reach*0.5;
    d=min(slabT, slabB);
    d=max(d, abs(p.x)-0.72);
    float slat=abs(fract(p.y*2.2+0.5)-0.5)-0.22;
    col=mix(vec3(0.04,0.10,0.18), vec3(0.45,0.88,1.0), smoothstep(0.16,0.0,slat));
    float seam=abs(p.y)-0.04;
    if(seam<0.0 && amt>0.72){ col=vec3(1.0,0.86,0.32); d=min(d, seam); }
    extra=0.1*amt;
  } else if(kind<8.5){
    vec2 q=abs(p)-vec2(0.62,0.62);
    d=length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-0.12;
    float stripe=smoothstep(0.08,0.0,abs(fract((p.x+p.y+u_time*0.8)*3.0)-0.5)-0.18);
    col=mix(vec3(1.0,0.45,0.12), vec3(0.25,0.08,0.05), stripe);
    extra=0.15;
  } else if(kind<9.5){
    d=length(p)-0.5;
    col=v_col;
    extra=v_aux;
  } else if(kind<10.5){
    float spin=sin(atan(p.y,p.x)*4.0+u_time*3.5);
    d=abs(length(p)-0.42)-0.08;
    d=min(d, length(p)-0.12);
    col=mix(vec3(0.65,0.35,1.0), vec3(0.4,0.9,1.0), 0.5+0.5*spin);
    extra=0.4;
  } else {
    float amt=clamp(v_aux,0.0,1.0);
    vec2 q=abs(p)-vec2(0.18,0.72);
    d=length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-0.08;
    col=vec3(0.7,0.95,1.0);
    extra=0.45*amt;
    if(amt<0.04) d=1.0;
  }
  float w=aa(d);
  float mask=1.0-smoothstep(-w, w, d);
  float glow=exp(-max(d,0.0)*4.2)*(0.35+extra);
  float a=clamp(mask+glow*0.85, 0.0, 1.0);
  if(kind>8.5 && kind<9.5) a*=clamp(v_aux2,0.0,1.0);
  vec3 rgb=col*(mask+glow);
  gl_FragColor=vec4(rgb, a);
}`;
}

class View {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.dpr = 1;
    this.fit = [1, 1, 0, 0];
    this.gl = canvasEl.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    }) || canvasEl.getContext('experimental-webgl', { alpha: false, antialias: false, depth: false, stencil: false });
    this.mode = '2d';
    this.ctx = null;
    this.data = new Float32Array(64000);
    this.count = 0;
    this.tileMaze = -1;
    if (this.gl) {
      try { this.initGL(); this.mode = 'webgl'; }
      catch (err) {
        console.warn('WebGL shader failed, using canvas.', err);
        this.gl = null;
      }
    }
    if (!this.gl) {
      this.ctx = canvasEl.getContext('2d', { alpha: false });
      this.mode = '2d';
    }
    canvasEl.dataset.renderer = this.mode;
  }
  initGL() {
    const gl = this.gl;
    const deriv = gl.getExtension('OES_standard_derivatives');
    this.mazeProg = program(gl, MAZE_VS, mazeFS(!!deriv));
    this.spriteProg = program(gl, SPRITE_VS, spriteFS(!!deriv));
    const grab = (prog, names) => {
      const out = {};
      for (const name of names) out[name] = gl.getUniformLocation(prog, name);
      return out;
    };
    this.mazeU = grab(this.mazeProg, ['u_grid', 'u_res', 'u_fit', 'u_time', 'u_flash', 'u_light', 'u_flags', 'u_more', 'u_tiles']);
    this.mazeAttr = gl.getAttribLocation(this.mazeProg, 'a_pos');
    this.spriteU = grab(this.spriteProg, ['u_grid', 'u_fit', 'u_time', 'u_light']);
    this.spriteAttr = [
      ['a_pos', 2, 0], ['a_uv', 2, 8], ['a_kind', 1, 16],
      ['a_aux', 1, 20], ['a_aux2', 1, 24], ['a_col', 3, 28],
    ].map(([name, size, off]) => [gl.getAttribLocation(this.spriteProg, name), size, off]);
    this.tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.buf = gl.createBuffer();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DEPTH_TEST);
  }
  resize(cssW, cssH) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const cap = coarse ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    const w = Math.max(2, Math.round(cssW * this.dpr));
    const h = Math.max(2, Math.round(cssH * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }
  computeFit(zoom, shakeX, shakeY) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const z = Math.min(1, zoom);
    this.fit = [z, z, (shakeX / w) * 2, (shakeY / h) * 2];
  }
  upload(base, mazeIndex) {
    if (!this.gl || this.tileMaze === mazeIndex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, boardCols(), boardRows(), 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, base);
    this.tileMaze = mazeIndex;
  }
  push(cx, cy, size, kind, aux, aux2, r, g, b) {
    const h = size * 0.5;
    const x0 = cx - h; const y0 = cy - h; const x1 = cx + h; const y1 = cy + h;
    const c = [x0, y0, 0, 0, x1, y0, 1, 0, x1, y1, 1, 1, x0, y0, 0, 0, x1, y1, 1, 1, x0, y1, 0, 1];
    const data = this.data;
    let n = this.count;
    if (n + 60 > data.length) return;
    for (let i = 0; i < 6; i++) {
      const o = i * 4;
      data[n++] = c[o]; data[n++] = c[o + 1]; data[n++] = c[o + 2]; data[n++] = c[o + 3];
      data[n++] = kind; data[n++] = aux; data[n++] = aux2;
      data[n++] = r; data[n++] = g; data[n++] = b;
    }
    this.count = n;
  }
  draw(alpha) {
    const zoom = zoomFor(state);
    const sx = reduceMotion ? 0 : Math.sin(state.time * 48) * shake;
    const sy = reduceMotion ? 0 : Math.cos(state.time * 37) * shake;
    this.computeFit(zoom, sx, sy);
    this.upload(state.base, state.mazeIndex);
    this.count = 0;
    buildSprites(this, alpha);
    if (this.mode === 'webgl') this.drawGL();
    else this.draw2D();
  }
  drawGL() {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    const day = document.documentElement.getAttribute('data-theme') === 'light' ? 1 : 0;
    const mu = this.mazeU;
    gl.useProgram(this.mazeProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.enableVertexAttribArray(this.mazeAttr);
    gl.vertexAttribPointer(this.mazeAttr, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(mu.u_grid, boardCols(), boardRows());
    gl.uniform2f(mu.u_res, w, h);
    gl.uniform4fv(mu.u_fit, this.fit);
    gl.uniform1f(mu.u_time, state.time);
    gl.uniform1f(mu.u_flash, flash);
    gl.uniform1f(mu.u_light, day);
    gl.uniform4f(mu.u_flags,
      state.hazards.ice ? 1 : 0, state.hazards.rift ? 1 : 0, state.hazards.phase ? 1 : 0, state.hazards.shutter ? 1 : 0);
    gl.uniform4f(mu.u_more,
      state.hazards.tar ? 1 : 0, state.hazards.boost ? 1 : 0, state.hazards.volt ? 1 : 0, state.diffIndex || 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mu.u_tiles, 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const su = this.spriteU;
    gl.useProgram(this.spriteProg);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count), gl.DYNAMIC_DRAW);
    const stride = 10 * 4;
    for (const [attr, size, off] of this.spriteAttr) {
      if (attr < 0) continue;
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, size, gl.FLOAT, false, stride, off);
    }
    gl.uniform2f(su.u_grid, boardCols(), boardRows());
    gl.uniform4fv(su.u_fit, this.fit);
    gl.uniform1f(su.u_time, state.time);
    gl.uniform1f(su.u_light, day);
    gl.drawArrays(gl.TRIANGLES, 0, this.count / 10);
  }
  draw2D() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const day = document.documentElement.getAttribute('data-theme') === 'light';
    ctx.fillStyle = day ? '#f6f1e6' : '#070814';
    ctx.fillRect(0, 0, w, h);
    const base = state.base;
    const cols = boardCols();
    const rows = boardRows();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const id = base[y * cols + x];
        if (id !== TILE.WALL) {
          const hazards = state.hazards;
          let fill = '';
          if (id === TILE.TAR && hazards.tar) fill = 'rgba(120, 40, 170, 0.55)';
          else if (id === TILE.BOOST && hazards.boost) fill = 'rgba(40, 230, 190, 0.7)';
          else if (id === TILE.VOLT && hazards.volt) fill = 'rgba(255, 220, 80, 0.45)';
          else if (id === TILE.ICE && hazards.ice) fill = 'rgba(80, 170, 255, 0.28)';
          if (!fill) continue;
          const p = this.px(x, y);
          const q = this.px(x + 1, y + 1);
          ctx.fillStyle = fill;
          ctx.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
          continue;
        }
        const p = this.px(x, y);
        const q = this.px(x + 1, y + 1);
        const rw = q[0] - p[0];
        const rh = q[1] - p[1];
        ctx.fillStyle = day ? '#1a3f8f' : '#1d4ed8';
        roundRect(ctx, p[0] + rw * 0.08, p[1] + rh * 0.08, rw * 0.84, rh * 0.84, Math.min(rw, rh) * 0.28);
        ctx.fill();
      }
    }
    const n = this.count;
    const data = this.data;
    for (let i = 0; i < n; i += 60) {
      const x0 = data[i];
      const y0 = data[i + 1];
      const x1 = data[i + 10];
      const y1 = data[i + 21];
      const kind = data[i + 4];
      const aux = data[i + 5];
      const aux2 = data[i + 6];
      const r = data[i + 7];
      const g = data[i + 8];
      const b = data[i + 9];
      const c0 = this.px(x0, y0);
      const c1 = this.px(x1, y1);
      const cx = (c0[0] + c1[0]) / 2;
      const cy = (c0[1] + c1[1]) / 2;
      const rad = Math.abs(c1[0] - c0[0]) * 0.36;
      ctx.fillStyle = 'rgb(' + (r * 255 | 0) + ',' + (g * 255 | 0) + ',' + (b * 255 | 0) + ')';
      ctx.beginPath();
      if (kind < 2.5 && kind > 1.5) {
        const mouth = aux2;
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rad, aux + mouth, aux + Math.PI * 2 - mouth);
        ctx.fill();
        const cax = Math.cos(aux);
        const say = Math.sin(aux);
        let sx = -say;
        let sy = cax;
        if (sy > 0) { sx = -sx; sy = -sy; }
        const ex = cx + (-cax * 0.16 + sx * 0.26) * rad;
        const ey = cy + (-say * 0.16 + sy * 0.26) * rad;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex, ey, rad * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1208';
        ctx.beginPath();
        ctx.arc(ex + cax * rad * 0.07, ey + say * rad * 0.07, rad * 0.07, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind > 2.5 && kind < 5.5) {
        ctx.arc(cx, cy - rad * 0.05, rad * 0.85, Math.PI, 0);
        ctx.lineTo(cx + rad * 0.85, cy + rad * 0.7);
        ctx.lineTo(cx - rad * 0.85, cy + rad * 0.7);
        ctx.fill();
        if (kind < 3.5 || kind > 4.5) {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(cx - rad * 0.28, cy - rad * 0.1, rad * 0.22, 0, Math.PI * 2);
          ctx.arc(cx + rad * 0.28, cy - rad * 0.1, rad * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind > 6.5 && kind < 7.5) {
        const reach = (0.12 + aux * 0.78) * rad * 1.35;
        ctx.fillStyle = '#16304a';
        ctx.fillRect(cx - rad * 0.9, cy - rad * 1.25, rad * 1.8, reach);
        ctx.fillRect(cx - rad * 0.9, cy + rad * 1.25 - reach, rad * 1.8, reach);
        ctx.fillStyle = '#7ad4ff';
        ctx.fillRect(cx - rad * 0.9, cy - rad * 1.25, rad * 1.8, 2);
        ctx.fillRect(cx - rad * 0.9, cy + rad * 1.25 - 2, rad * 1.8, 2);
      } else {
        ctx.arc(cx, cy, Math.max(1.5, rad), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  px(tx, ty) {
    const mX = (tx / boardCols()) * 2 - 1;
    const mY = 1 - (ty / boardRows()) * 2;
    const nX = mX * this.fit[0] + this.fit[2];
    const nY = mY * this.fit[1] + this.fit[3];
    return [(nX * 0.5 + 0.5) * this.canvas.width, (1 - (nY * 0.5 + 0.5)) * this.canvas.height];
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function zoomFor(s) {
  if (reduceMotion) return 1;
  if (s.mode === 'ready') {
    const u = 1 - s.timer / s.timerMax;
    const e = u * u * (3 - 2 * u);
    return 0.9 + 0.1 * e;
  }
  if (s.mode === 'clearing') return 1;
  return 1;
}

function lerpActor(ent, alpha) {
  let dx = ent.x - ent.px;
  const cols = boardCols();
  if (dx > cols / 2) dx -= cols;
  else if (dx < -cols / 2) dx += cols;
  return { x: ent.px + dx * alpha, y: ent.py + (ent.y - ent.py) * alpha };
}

const FRUIT_RGB = [
  [0.95, 0.16, 0.28], [0.85, 0.2, 0.55], [1, 0.55, 0.12], [0.9, 0.12, 0.18],
  [0.25, 0.8, 0.38], [1, 0.82, 0.28], [0.35, 0.9, 1], [1, 0.92, 0.45],
];

function buildSprites(view, alpha) {
  const hazards = state.hazards;
  if (hazards.rift) {
    for (const r of state.rifts) view.push(r.x + 0.5, r.y + 0.5, 1.15, 10, 0, 0, 0.7, 0.4, 1);
  }
  if (hazards.phase) {
    for (const s of state.phases) {
      if (s.amount > 0.04) view.push(s.x + 0.5, s.y + 0.5, 1.05, 11, s.amount, 0, 0.6, 0.95, 1);
    }
  }
  const dots = state.dots;
  const cols = boardCols();
  const rows = boardRows();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = dots[y * cols + x];
      if (d === 1 || d === 3) {
        const prize = d === 3;
        view.push(x + 0.5, y + 0.5, prize ? 0.62 : 0.46, 0, prize ? 1 : 0, 0, prize ? 1 : 1, prize ? 0.78 : 0.94, prize ? 0.16 : 0.78);
      } else if (d === 2) view.push(x + 0.5, y + 0.5, 1.15, 1, 0, 0, 1, 0.9, 0.7);
    }
  }
  if (hazards.shutter) {
    for (const s of state.shutters) {
      if (s.amount > 0.03) view.push(s.x + 0.5, s.y + 0.5, 1.05, 7, s.amount, 0, 0.6, 0.9, 1);
    }
  }
  const bonuses = state.bonuses || (state.fruit && state.fruit.active ? [state.fruit] : []);
  for (let i = 0; i < bonuses.length; i++) {
    const f = bonuses[i];
    if (!f.active) continue;
    const bob = Math.sin(state.time * 4 + i) * 0.06;
    const rgb = FRUIT_RGB[f.glyph] || FRUIT_RGB[0];
    view.push(f.x, f.y + bob, 1.2, 6, f.glyph, 0, rgb[0], rgb[1], rgb[2]);
  }
  if (hazards.crusher) {
    for (const c of state.crushers) {
      if (c.amount) view.push(c.x, c.y, 0.92, 8, 0, 0, 1, 0.45, 0.1);
    }
  }
  for (const g of state.ghosts) {
    if (g.ai === 'revive') continue;
    const pos = lerpActor(g, alpha);
    const ang = Math.atan2((g.facing || g.dir || LEFT).y, (g.facing || g.dir || LEFT).x);
    if (g.ai === 'eyes') {
      view.push(pos.x, pos.y, 1.15, 5, ang, 0, 1, 1, 1);
      continue;
    }
    const fright = g.frightened && state.fright > 0;
    let kind = fright ? 4 : 3;
    let flashW = 0;
    if (fright && state.fright < 1.7) flashW = Math.sin(state.time * 18) > 0 ? 0.85 : 0;
    const col = fright ? [0.25, 0.4, 1] : g.color;
    const size = 1.42 * (g.name === 'Flare' && state.elroy ? 1.06 : 1);
    view.push(pos.x, pos.y, size, kind, fright ? flashW : ang, g.name.length, col[0], col[1], col[2]);
  }
  const p = state.player;
  if (!(p.mercy > 0 && Math.sin(state.time * 28) > 0.15)) {
    const pos = lerpActor(p, alpha);
    const face = p.facing || LEFT;
    const ang = Math.atan2(face.y, face.x);
    let mouth = 0.08 + 0.55 * Math.abs(Math.sin(p.chomp));
    let size = 1.5;
    if (state.mode === 'dying') {
      const t = 1 - state.timer / state.timerMax;
      mouth = mouth + (1.15 - mouth) * t;
      size *= Math.max(0.05, 1 - t * t);
    }
    view.push(pos.x, pos.y, size, 2, ang, mouth, 1, 0.86, 0.2);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    view.push(q.x, q.y, q.size, 9, 0.3, q.life / q.max, q.r, q.g, q.b);
  }
}

// --- Particles, HUD, input ------------------------------------------------

function burst(x, y, r, g, b, n, speed) {
  for (let i = 0; i < n && particles.length < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random());
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.35 + Math.random() * 0.3, max: 0.65, size: 0.18 + Math.random() * 0.22,
      r, g, b,
    });
  }
}
function floater(x, y, text) {
  floaters.push({ x, y, text, life: 0.85, max: 0.85 });
  if (floaters.length > 6) floaters.shift();
}
function vibrate(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ }
}

function onEvents() {
  for (const e of state.events) {
    if (e.type === 'dot') {
      audio.dot();
      if (particles.length < 50) burst(e.x, e.y, 1, 0.92, 0.7, 2, 2.2);
    } else if (e.type === 'boost') {
      floater(e.x, e.y, 'Boost');
    } else if (e.type === 'power') {
      audio.power();
      burst(e.x, e.y, 0.5, 0.7, 1, 16, 4);
      floater(e.x, e.y, '+50');
      flash = 0.18;
      vibrate(12);
    } else if (e.type === 'ghost') {
      audio.ghost(e.chain);
      burst(e.x, e.y, 0.7, 0.9, 1, 14, 3.5);
      floater(e.x, e.y, '+' + e.points);
      shake = Math.max(shake, 5);
    } else if (e.type === 'fruit') {
      audio.fruit();
      burst(e.x, e.y, 1, 0.8, 0.3, 12, 3);
      floater(e.x, e.y, e.name + ' +' + e.points);
    } else if (e.type === 'death') {
      audio.die();
      burst(state.player.x, state.player.y, 1, 0.8, 0.2, 24, 4.5);
      shake = 10;
      vibrate(28);
    } else if (e.type === 'clear') {
      audio.clear();
      flash = 0.22;
      if (e.bonus) floater(state.player.x, state.player.y, 'Sweep +' + e.bonus);
    } else if (e.type === 'life') {
      audio.life();
      floater(state.player.x, state.player.y - 1, 'Extra life');
    } else if (e.type === 'level') {
      audio.start();
    } else if (e.type === 'rift') {
      burst(e.x, e.y, 0.7, 0.4, 1, 8, 3);
    } else if (e.type === 'elroy') {
      floater(state.ghosts[0].x, state.ghosts[0].y, e.stage === 2 ? 'Flare surges' : 'Flare hunts harder');
    }
  }
}

function tickFx(dt) {
  shake *= Math.exp(-dt * 6);
  if (shake < 0.2) shake = 0;
  flash *= Math.exp(-dt * 8);
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.life -= dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vx *= 0.98;
    q.vy *= 0.98;
    if (q.life <= 0) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    floaters[i].life -= dt;
    if (floaters[i].life <= 0) floaters.splice(i, 1);
  }
}

function renderFloaters() {
  const root = ui.floaters;
  while (root.children.length < floaters.length) {
    const s = document.createElement('span');
    root.appendChild(s);
  }
  while (root.children.length > floaters.length) root.removeChild(root.lastChild);
  for (let i = 0; i < floaters.length; i++) {
    const f = floaters[i];
    const p = view.px(f.x, f.y - (1 - f.life / f.max) * 0.8);
    const el = root.children[i];
    el.textContent = f.text;
    el.style.transform = 'translate(' + (p[0] / view.dpr) + 'px,' + (p[1] / view.dpr) + 'px) translate(-50%,-50%)';
    el.style.opacity = String(Math.min(1, f.life * 2));
  }
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function syncHUD() {
  setText(ui.score, state.score.toLocaleString('en-US'));
  setText(ui.best, best.toLocaleString('en-US'));
  setText(ui.level, String(state.level));
  setText(ui.mazeName, state.mazeName);
  const heat = state.pelletTotal ? 1 - state.pelletLeft / state.pelletTotal : 0;
  const heatPct = Math.round(heat * 100);
  if (shown.heat !== heatPct) {
    shown.heat = heatPct;
    ui.heat.style.width = heatPct + '%';
    setText(ui.heatLabel, heatPct + '%');
  }
  const sm = Math.round(speedMeter(state.shownSpeed) * 1000);
  if (shown.sm !== sm) {
    shown.sm = sm;
    ui.speedFill.style.width = (sm / 10) + '%';
  }
  const mult = state.speedTo ? (state.shownSpeed / SPEED_PRESETS[settings.speed].base) : 1;
  setText(ui.speedNow, SPEED_PRESETS[settings.speed].label + ' · ×' + mult.toFixed(2));
  const pressure = Math.min(100, Math.round((settings.difficulty / 3) * 46 + Math.min(state.level - 1, 18) / 18 * 42 + (state.elroy ? 12 : 0)));
  if (shown.pr !== pressure) {
    shown.pr = pressure;
    ui.diffFill.style.width = pressure + '%';
  }
  const flags = state.hazards;
  const extras = [
    flags.shutter ? 'shutters' : '',
    flags.ice ? 'ice' : '',
    flags.rift ? 'rifts' : '',
    flags.crusher ? 'crushers' : '',
    flags.tar ? 'tar' : '',
    flags.phase ? 'phase' : '',
    flags.boost ? 'boost' : '',
    flags.volt ? 'volt' : '',
  ].filter(Boolean).join(' · ');
  setText(ui.diffNow, DIFF_PRESETS[settings.difficulty].label + (extras ? ' · ' + extras : ' · open maze'));
  const gridLabel = GRID_LABEL[settings.grid] || 'Classic';
  const gridHint = GRID_HINT[settings.grid] || GRID_HINT[1];
  setText(ui.gridNow, gridLabel + ' · ' + gridHint);
  paintSettingsLock();
  const worth = document.getElementById('lightWorth');
  if (worth) {
    const now = lightValue(state.level);
    const gold = flags.prize ? ' Gold lights pay ' + (now * 5) + '.' : '';
    const climb = now >= 70 ? ' Top rate.' : ' Each level adds 5.';
    setText(worth, now + ' points.' + gold + climb);
  }
  paintPad();
  paintLives();
  paintBanner();
  paintScreens();
}

function paintLives() {
  const n = Math.max(0, state.lives);
  if (shown.lives === n) return;
  shown.lives = n;
  ui.lives.replaceChildren();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    ui.lives.appendChild(s);
  }
}

function paintBanner() {
  let title = '';
  let sub = '';
  let show = false;
  if (state.mode === 'ready') {
    show = true;
    title = 'Level ' + state.level;
    sub = state.mazeName + ' — ' + (state.blurb || '');
  } else if (state.mode === 'dying') {
    show = true;
    title = state.cause || 'Caught';
    sub = state.lives > 0 ? 'Get set…' : '';
  } else if (state.mode === 'clearing') {
    show = true;
    title = 'Maze clear';
    sub = state.clean ? 'Clean sweep. The next one is quicker.' : 'Next maze coming up.';
  }
  ui.banner.classList.toggle('show', show);
  if (show) {
    setText(ui.bannerTitle, title);
    setText(ui.bannerSub, sub);
  }
}

function consoleActive() {
  if (!settings.console) return false;
  const phone = matchMedia('(max-width: 820px), (max-height: 520px)').matches;
  const tablet = matchMedia('(pointer: coarse) and (min-width: 821px) and (min-height: 521px)').matches;
  return phone || tablet;
}
function paintScreens() {
  const over = state.mode === 'over';
  const menu = state.mode === 'menu';
  const pause = paused && state.mode === 'playing';
  const consoleMenu = menu && consoleActive();
  ui.overlay.classList.toggle('show', (menu && !consoleMenu) || over || pause);
  for (const el of ui.overlay.querySelectorAll('[data-screen]')) {
    const name = el.getAttribute('data-screen');
    const on = (menu && name === 'menu') || (pause && name === 'paused') || (over && name === 'over');
    el.classList.toggle('hidden', !on);
  }
  document.body.classList.toggle('is-paused', pause);
  if (over && !reported) {
    reported = true;
    const record = state.score > best;
    if (record) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* ignore */ }
    }
    const entry = {
      score: state.score,
      level: state.level,
      speed: SPEED_PRESETS[settings.speed].label,
      difficulty: DIFF_PRESETS[settings.difficulty].label,
      date: Date.now(),
    };
    history.recent.unshift(entry);
    history.recent = history.recent.slice(0, 8);
    history.top.push(entry);
    history.top.sort((a, b) => b.score - a.score || b.date - a.date);
    history.top = history.top.slice(0, 5);
    history.games = (history.games || 0) + 1;
    lastEntry = entry;
    saveHistory();
    ui.newRecord.classList.toggle('hidden', !record);
    setText(ui.finalScore, state.score.toLocaleString('en-US'));
    setText(ui.finalBest, best.toLocaleString('en-US'));
    setText(ui.finalLevel, String(state.level));
    setText(ui.deathCause, state.cause || 'The maze wins this one.');
    track('game-over', Object.assign({ score: state.score, level: state.level, cause: state.cause }, playSettings()));
    renderHistory();
  }
}

function fmtDate(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' +
      d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}
function entryDetails(row) {
  const parts = ['Lv ' + row.level];
  if (row.speed) parts.push(row.speed);
  if (row.difficulty) parts.push(row.difficulty);
  return parts.join(' · ');
}
function renderHistory() {
  const list = historyTab === 'recent' ? history.recent : history.top;
  ui.history.replaceChildren();
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = historyTab === 'recent' ? 'No games played yet.' : 'No scores yet. Be the first.';
    ui.history.appendChild(li);
  } else {
    list.forEach((row, i) => {
      const li = document.createElement('li');
      if (lastEntry && row.date === lastEntry.date && row.score === lastEntry.score) li.className = 'new';
      const rank = document.createElement('span');
      rank.className = 'rank' + (historyTab === 'top' ? ' medal' : '');
      rank.textContent = String(i + 1);
      const pts = document.createElement('span');
      pts.className = 'pts';
      pts.textContent = row.score.toLocaleString('en-US') + ' pts';
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = entryDetails(row);
      pts.appendChild(sub);
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = fmtDate(row.date);
      li.append(rank, pts, meta);
      ui.history.appendChild(li);
    });
  }
  const games = history.games || 0;
  setText(ui.games, games + ' game' + (games === 1 ? '' : 's') + ' played');
  const top = history.top[0];
  setText(ui.bestBig, top ? top.score.toLocaleString('en-US') : String(best || 0));
  setText(ui.bestMeta, top ? entryDetails(top) + (top.date ? ' · ' + fmtDate(top.date) : '') : (best ? 'Saved on this device' : 'No games played yet'));
}
function paintPad() {
  const pad = document.getElementById('btnPad');
  if (!pad) return;
  const label = state.mode === 'playing' ? (paused ? 'Resume' : 'Pause') : 'Play';
  if (pad.textContent !== label) {
    pad.textContent = label;
    pad.setAttribute('aria-label', label);
  }
}

function paintSeg(group, value) {
  group.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-value') === String(value) ? 'true' : 'false');
  });
}
function sessionLive() {
  return state.mode === 'ready' || state.mode === 'playing' || state.mode === 'dying' || state.mode === 'clearing';
}
function paintSettingsLock() {
  const card = document.querySelector('.settings');
  if (!card) return;
  const locked = sessionLive();
  if (card.classList.contains('is-locked') === locked) return;
  card.classList.toggle('is-locked', locked);
  card.querySelectorAll('.seg button').forEach((btn) => {
    btn.disabled = locked;
    if (locked) {
      if (btn.dataset.tip === undefined) btn.dataset.tip = btn.title || '';
      btn.title = 'Locked until this game ends';
    } else if (btn.dataset.tip !== undefined) {
      btn.title = btn.dataset.tip;
    }
  });
}
function bindSettings() {
  document.querySelectorAll('[data-setting]').forEach((group) => {
    const key = group.getAttribute('data-setting');
    const value = key === 'speed' ? settings.speed
      : key === 'difficulty' ? settings.difficulty
      : key === 'grid' ? settings.grid
      : settings.control;
    paintSeg(group, value);
  });
  canvas.style.cursor = settings.control === 'keys' ? 'default' : 'crosshair';
  const settingsCard = document.querySelector('.settings');
  if (!settingsCard) return;
  settingsCard.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-value]');
    if (!btn) return;
    const group = btn.closest('[data-setting]');
    if (!group) return;
    const key = group.getAttribute('data-setting');
    const raw = btn.getAttribute('data-value');
    if (sessionLive()) return;
    if (key === 'control') settings.control = raw === 'keys' || raw === 'mouse' ? raw : 'both';
    else if (key === 'speed') settings.speed = raw | 0;
    else if (key === 'grid') {
      settings.grid = clampIndex(raw | 0, 3, 1);
      setGrid(state, settings.grid);
      layout();
    }
    else settings.difficulty = raw | 0;
    paintSeg(group, key === 'control' ? settings.control : raw);
    saveSettings();
    applySettings(state, settings.speed, settings.difficulty);
    canvas.style.cursor = settings.control === 'keys' ? 'default' : 'crosshair';
    if (settings.control === 'keys') steer = 'keys';
    btn.blur();
  });
}

function mouseOn() { return settings.control !== 'keys'; }
function keysOn() { return settings.control !== 'mouse'; }

function setWish(dir) {
  if (!dir) return;
  wish = dir;
}

const pointer = { x: 0, y: 0, accum: 0, lastX: null, lastY: null };
let steer = 'keys';
let touchStart = null;

function armRun() {
  audio.unlock();
  if (state.mode === 'menu' || state.mode === 'over') startGame();
  else if (paused && state.mode === 'playing') {
    paused = false;
    if (audio.ctx) audio.ctx.resume();
  }
}

function overBoard(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function dirFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return wish;
  const fit = view && view.fit ? view.fit : [1, 1, 0, 0];
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
  const mX = (nx - fit[2]) / (fit[0] || 1);
  const mY = (ny - fit[3]) / (fit[1] || 1);
  const tx = (mX * 0.5 + 0.5) * boardCols();
  const ty = (0.5 - mY * 0.5) * boardRows();
  const dx = tx - state.player.x;
  const dy = ty - state.player.y;
  if (dx * dx + dy * dy < 0.2) return wish;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? RIGHT : LEFT;
  return dy >= 0 ? DOWN : UP;
}

function aimPointer(clientX, clientY) {
  pointer.x = clientX;
  pointer.y = clientY;
  steer = 'mouse';
  setWish(dirFromClient(clientX, clientY));
}

const PAD_DIRS = { up: UP, down: DOWN, left: LEFT, right: RIGHT };
let padAt = 0;
function pressPad(name) {
  const dir = PAD_DIRS[name];
  if (!dir) return;
  const now = performance.now();
  if (now - padAt < 280) {
    setWish(dir);
    return;
  }
  padAt = now;
  steer = 'touch';
  pointer.accum = 0;
  armRun();
  setWish(dir);
}

function onKey(e) {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const k = e.key;
  let dir = null;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') dir = UP;
  else if (k === 'ArrowDown' || k === 's' || k === 'S') dir = DOWN;
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') dir = LEFT;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') dir = RIGHT;
  if (dir) {
    e.preventDefault();
    if (!keysOn()) return;
    steer = 'keys';
    pointer.accum = 0;
    audio.unlock();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else if (paused) { paused = false; if (audio.ctx) audio.ctx.resume(); }
    setWish(dir);
    return;
  }
  if (k === ' ' || k === 'Escape') {
    e.preventDefault();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else togglePause();
  } else if (k === 'Enter') {
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else if (paused) togglePause();
  } else if (k === 'm' || k === 'M') {
    toggleMute();
  } else if (k === 't' || k === 'T') {
    applyTheme(settings.theme === 'light' ? 'dark' : 'light');
    saveSettings();
  }
}

function swipeDir(dx, dy) {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP);
}

function onBoardDown(e) {
  if (e.button != null && e.button !== 0) return;
  if (e.target.closest('button, a, #dpad')) return;
  const touch = e.pointerType === 'touch';
  if (touch) {
    touchStart = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    if (e.cancelable) e.preventDefault();
    return;
  }
  if (!mouseOn()) {
    if (state.mode === 'menu' || state.mode === 'over') armRun();
    return;
  }
  pointer.accum = 99;
  armRun();
  aimPointer(e.clientX, e.clientY);
}

function onPointerMove(e) {
  if (touchStart && e.pointerId === touchStart.id) {
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    if (dx * dx + dy * dy < 324) return;
    steer = 'touch';
    pointer.accum = 0;
    touchStart.moved = true;
    touchStart.x = e.clientX;
    touchStart.y = e.clientY;
    armRun();
    setWish(swipeDir(dx, dy));
    return;
  }
  if (e.pointerType === 'touch' || !mouseOn()) return;
  if (pointer.lastX != null) {
    pointer.accum += Math.abs(e.clientX - pointer.lastX) + Math.abs(e.clientY - pointer.lastY);
  }
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  if (pointer.accum > 14 && state.mode === 'playing' && !paused && overBoard(e.clientX, e.clientY)) {
    steer = 'mouse';
    setWish(dirFromClient(e.clientX, e.clientY));
  }
}

function onPointerUp(e) {
  if (!touchStart || (e && e.pointerId !== touchStart.id)) return;
  const start = touchStart;
  touchStart = null;
  if (start.moved || !e) return;
  steer = 'touch';
  pointer.accum = 0;
  armRun();
  setWish(dirFromClient(e.clientX, e.clientY));
}

function pollPad() {
  if (!navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (!pad) continue;
    const ax = pad.axes || [];
    if (Math.abs(ax[0] || 0) > 0.55 || Math.abs(ax[1] || 0) > 0.55) {
      if (Math.abs(ax[0]) > Math.abs(ax[1])) setWish(ax[0] > 0 ? RIGHT : LEFT);
      else setWish(ax[1] > 0 ? DOWN : UP);
    }
    const b = pad.buttons || [];
    if (b[12] && b[12].pressed) setWish(UP);
    else if (b[13] && b[13].pressed) setWish(DOWN);
    else if (b[14] && b[14].pressed) setWish(LEFT);
    else if (b[15] && b[15].pressed) setWish(RIGHT);
  }
}

function leaveRun() {
  paused = false;
  if (audio.ctx) audio.ctx.resume();
  wish = null;
  particles.length = 0;
  floaters.length = 0;
  state.score = 0;
  state.deaths = 0;
  state.cause = '';
  state.extra = false;
  state.runSeed = 0;
  loadLevel(state, 1, false);
  state.mode = 'menu';
  state.shownSpeed = state.speedTo;
  state.speedU = 1;
  shown.lives = -1;
}
function startGame() {
  audio.unlock();
  audio.start();
  paused = false;
  reported = false;
  particles.length = 0;
  floaters.length = 0;
  wish = null;
  begin(state);
  applySettings(state, settings.speed, settings.difficulty);
  shown.lives = -1;
  track('game-start', playSettings());
}
function togglePause() {
  if (state.mode !== 'playing' && !paused) return;
  if (state.mode === 'over' || state.mode === 'menu') return;
  paused = !paused;
  if (paused) {
    if (audio.ctx) audio.ctx.suspend();
  } else if (audio.ctx) audio.ctx.resume();
}
function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  audio.setMuted(settings.muted);
  document.getElementById('btnMute').setAttribute('aria-pressed', settings.muted ? 'true' : 'false');
}

function contentWidth(el) {
  if (!el) return window.innerWidth;
  const s = getComputedStyle(el);
  const pad = (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0);
  return Math.max(0, el.clientWidth - pad);
}
function layout() {
  const stage = document.getElementById('stage');
  const dpad = document.getElementById('dpad');
  const topbar = document.getElementById('topbar');
  const modeBar = document.querySelector('.mode-bar');
  const consoleOn = document.body.classList.contains('is-console');
  const dpadShown = getComputedStyle(dpad).display !== 'none';
  const dpadH = dpadShown ? dpad.offsetHeight + 8 : 0;
  const compact = matchMedia('(max-width: 820px), (max-height: 520px)').matches;
  const viewport = window.visualViewport;
  const vh = viewport ? viewport.height : window.innerHeight;
  const vw = viewport ? viewport.width : window.innerWidth;
  const top = topbar ? topbar.offsetHeight : 0;
  const modeH = modeBar && getComputedStyle(modeBar).display !== 'none' ? modeBar.offsetHeight + 8 : 0;
  const tune = document.querySelector('.panel-left');
  const tuneShown = tune && consoleOn && getComputedStyle(tune).display !== 'none';
  const tuneH = tuneShown ? tune.offsetHeight + 12 : 0;
  const stageStyle = stage ? getComputedStyle(stage) : null;
  const padY = stageStyle ? (parseFloat(stageStyle.paddingTop) || 0) + (parseFloat(stageStyle.paddingBottom) || 0) : 0;
  const chip = ui.mazeName;
  const chipH = chip ? chip.offsetHeight + 8 : 0;
  const innerW = contentWidth(stage);
  const availW = Math.max(160, Math.min(innerW || vw, vw - 8));
  if (consoleOn && stage) {
    const w = Math.max(160, Math.floor(contentWidth(stage)));
    const h = Math.round(w * boardRows() / boardCols());
    const gap = 10;
    const need = padY + chipH + h + gap + (dpadShown ? dpad.offsetHeight : 0) + 8;
    stage.style.minHeight = Math.ceil(need) + 'px';
    wrap.style.width = w + 'px';
    wrap.style.height = h + 'px';
    view.resize(w, h);
    return;
  }
  if (stage) stage.style.minHeight = '';
  const availH = compact
    ? Math.max(200, vh - top - modeH - dpadH - padY - tuneH - chipH - 18)
    : Math.max(260, vh - (stage ? stage.getBoundingClientRect().top : top) - dpadH - padY - chipH - 28);
  let w = Math.floor(availW);
  let h = Math.round(w * boardRows() / boardCols());
  if (h > availH) {
    h = Math.floor(availH);
    w = Math.round(h * boardCols() / boardRows());
  }
  wrap.style.width = w + 'px';
  wrap.style.height = h + 'px';
  view.resize(w, h);
}

function frame(now) {
  requestAnimationFrame(frame);
  try {
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pollPad();
    if (steer === 'mouse' && mouseOn() && state.mode === 'playing' && !paused && overBoard(pointer.x, pointer.y)) {
      setWish(dirFromClient(pointer.x, pointer.y));
    }
    if (!paused) {
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard++ < 8) {
        step(state, STEP, wish);
        onEvents();
        acc -= STEP;
      }
      if (guard >= 8) acc = 0;
    }
    tickFx(dt);
    const alpha = paused ? 1 : acc / STEP;
    view.draw(alpha);
    syncHUD();
    renderFloaters();
    const playing = state.mode === 'playing' && !paused;
    const remain = state.pelletTotal ? state.pelletLeft / state.pelletTotal : 1;
    audio.siren(playing, remain, state.fright, state.time);
  } catch (err) {
    if (!frame.logged) { console.error(err); frame.logged = true; }
  }
}

function boot() {
  audio = new Sfx();
  view = new View(canvas);
  bindSettings();
  renderHistory();
  setText(ui.best, best.toLocaleString('en-US'));
  document.getElementById('btnMute').setAttribute('aria-pressed', settings.muted ? 'true' : 'false');
  ui.legend.replaceChildren();
  for (const g of GHOST_DEFS) {
    const li = document.createElement('li');
    const sw = document.createElement('i');
    sw.style.background = 'rgb(' + (g.color[0] * 255 | 0) + ',' + (g.color[1] * 255 | 0) + ',' + (g.color[2] * 255 | 0) + ')';
    const div = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = g.name;
    const span = document.createElement('span');
    span.textContent = g.role;
    div.append(b, span);
    li.append(sw, div);
    ui.legend.appendChild(li);
  }
  const facts = [...document.querySelectorAll('#facts li')];
  if (facts.length) {
    ui.fact.textContent = facts[0].textContent;
    setInterval(() => {
      factI = (factI + 1) % facts.length;
      ui.fact.textContent = facts[factI].textContent;
    }, 8000);
  }
  let actionAt = 0;
  function runAction(a) {
    const now = performance.now();
    if (now - actionAt < 280) return;
    actionAt = now;
    audio.unlock();
    if (a === 'start') startGame();
    else if (a === 'resume') { paused = false; if (audio.ctx) audio.ctx.resume(); }
    else if (a === 'quit') leaveRun();
  }
  wrap.addEventListener('pointerdown', (e) => {
    const action = e.target.closest ? e.target.closest('[data-action]') : null;
    if (action) {
      if (e.button != null && e.button !== 0) return;
      runAction(action.getAttribute('data-action'));
      return;
    }
    onBoardDown(e);
  });
  wrap.addEventListener('click', (e) => {
    const action = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!action) return;
    runAction(action.getAttribute('data-action'));
  });
  document.getElementById('btnPause').addEventListener('click', () => {
    audio.unlock();
    if (state.mode === 'menu' || state.mode === 'over') startGame();
    else togglePause();
  });
  document.getElementById('btnMute').addEventListener('click', () => { audio.unlock(); toggleMute(); });
  const btnTheme = document.getElementById('btnTheme');
  applyTheme(settings.theme);
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      applyTheme(settings.theme === 'light' ? 'dark' : 'light');
      saveSettings();
    });
  }
  const btnConsole = document.getElementById('btnConsole');
  const modeKnob = document.getElementById('modeKnob');
  function paintConsole() {
    document.body.classList.toggle('is-console', consoleActive());
    if (btnConsole) btnConsole.setAttribute('aria-pressed', settings.console ? 'true' : 'false');
    if (modeKnob) modeKnob.textContent = settings.console ? 'Console mode' : 'Normal mode';
    if (state) paintScreens();
  }
  paintConsole();
  if (btnConsole) {
    btnConsole.addEventListener('click', () => {
      settings.console = !settings.console;
      saveSettings();
      paintConsole();
      layout();
    });
  }
  document.getElementById('btnClear').addEventListener('click', () => {
    if (!window.confirm('Clear all saved scores?')) return;
    history = emptyHistory();
    lastEntry = null;
    best = 0;
    saveHistory();
    try { localStorage.removeItem(BEST_KEY); } catch (e) { /* ignore */ }
    renderHistory();
    setText(ui.best, '0');
  });
  const tabs = document.getElementById('historyTabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      historyTab = btn.getAttribute('data-tab') === 'recent' ? 'recent' : 'top';
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      renderHistory();
    });
  }
  const btnPad = document.getElementById('btnPad');
  if (btnPad) {
    btnPad.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      if (state.mode === 'menu' || state.mode === 'over') startGame();
      else togglePause();
    });
  }
  const dpad = document.getElementById('dpad');
  function onPad(e) {
    const btn = e.target.closest ? e.target.closest('[data-dir]') : null;
    if (!btn) return;
    if (e.pointerType && e.pointerType !== 'mouse' && e.cancelable) e.preventDefault();
    pressPad(btn.getAttribute('data-dir'));
  }
  dpad.addEventListener('pointerdown', onPad);
  dpad.addEventListener('click', onPad);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing' && !paused) togglePause();
  });
  function onResize() {
    paintConsole();
    layout();
  }
  window.addEventListener('resize', onResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
  layout();
  window.__muncher = { get state() { return state; }, get wish() { return wish; }, view };
  requestAnimationFrame(frame);
}

boot();
