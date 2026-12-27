// The heads-up display: plain HTML over the canvas, touched only when a value changes.
import { WEAPONS } from './sim/mission.js';
import { PEOPLE } from './sim/extras.js';

const $ = (id) => document.getElementById(id);
const WHO = { lantern: 'Lantern', real: 'Lantern', station: 'Station', moth: 'Moth', ...Object.fromEntries(PEOPLE.map((p) => [p.id, p.name])) };
const CREW = new Set(PEOPLE.map((p) => p.id));

export function createHud() {
  const el = Object.fromEntries(['cross', 'hit', 'arcs', 'marker', 'objective', 'boss', 'clock', 'toast', 'use', 'radio', 'health', 'ammo', 'tNade', 'slots', 'scope'].map((k) => [k, $(k)]));
  const last = {};
  // Runs `f` only when the value for `key` is new.
  const set = (key, value, f) => { if (last[key] !== value) { last[key] = value; f(value); } };
  const bar = (node, k) => { node.querySelector('i').style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`; };
  let queue = [];
  let line = null;
  let lineT = 0;
  let toastT = 0;
  let hitT = 0;
  let onLine = () => {};
  let talking = () => false;

  const show = (next) => {
    line = next;
    el.radio.classList.toggle('on', !!next);
    if (!next) { onLine(null); return; }
    const [who, text] = next;
    el.radio.className = `on ${CREW.has(who) ? 'crew' : who}`;
    el.radio.firstElementChild.textContent = WHO[who] + ':';
    el.radio.lastElementChild.textContent = text;
    lineT = Math.max(1.8, 0.9 + text.length * 0.052);
    onLine(who, text, lineT);
  };

  return {
    // `f` hears each new line, or null when the radio goes quiet. `busy` says if a voice is still speaking.
    onLine(f, busy) { onLine = f; talking = busy; },
    say(lines) {
      // Newer lines matter more: drop whatever was still waiting to be read out.
      if (queue.length > 2) queue = [];
      queue.push(...lines);
      if (!line) show(queue.shift());
    },
    // A line stays up until its voice has finished, but never for ever.
    speak(dt) { if (line) { lineT -= dt; if (lineT <= 0 && !(talking() && lineT > -8)) show(queue.shift() || null); } },
    hush() { queue = []; show(null); },
    toast(text, small = '', t = 2.4) {
      el.toast.textContent = text;
      if (small) { const s = document.createElement('small'); s.textContent = small; el.toast.append(s); }
      el.toast.classList.add('on');
      toastT = t;
    },
    objective(text) {
      el.objective.textContent = text;
      el.objective.classList.remove('new');
      void el.objective.offsetWidth;
      el.objective.classList.add('new');
    },
    hitMark(kind) {
      hitT = kind === 'kill' ? 0.28 : 0.14;
      el.hit.className = kind;
      el.hit.style.opacity = 1;
      el.hit.style.transform = kind === 'kill' ? 'scale(1.35)' : 'scale(1)';
    },
    hurtFrom(angle) {
      const i = document.createElement('i');
      i.dataset.a = angle;
      el.arcs.append(i);
      i.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900 }).onfinish = () => i.remove();
      while (el.arcs.childElementCount > 4) el.arcs.firstElementChild.remove();
    },
    reset() {
      queue = [];
      show(null);
      el.arcs.textContent = '';
      el.toast.classList.remove('on');
      for (const k of Object.keys(last)) delete last[k];
    },
    update(s, dt, input, project) {
      const p = s.player;
      const w = WEAPONS[p.weapon];
      this.speak(dt);
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) el.toast.classList.remove('on'); }
      if (hitT > 0) { hitT -= dt; if (hitT <= 0) el.hit.style.opacity = 0; }
      set('hp', Math.ceil(p.hp), (v) => {
        el.health.querySelector('b').textContent = v;
        bar(el.health, v / 100);
        el.health.classList.toggle('low', v <= 30);
      });
      set('mag', `${p.weapon}${p.mag[p.weapon]}|${p.res[p.weapon]}|${p.reload > 0}`, () => {
        el.ammo.querySelector('b').textContent = p.reload > 0 ? '--' : p.mag[p.weapon];
        el.ammo.querySelector('small').textContent = p.res[p.weapon] === Infinity ? '\u221e' : p.res[p.weapon];
        el.ammo.classList.toggle('low', p.mag[p.weapon] <= w.mag * 0.25);
      });
      set('slots', p.slots.map((k) => `${k}${k === p.weapon}${p.mag[k] + p.res[k] > 0}`).join(), () => {
        el.slots.textContent = '';
        for (let i = 0; i < 2; i++) {
          const k = p.slots[i];
          const n = document.createElement('i');
          n.textContent = `${i + 1} ${k ? WEAPONS[k].name : 'empty'}`;
          n.className = !k ? 'none' : k === p.weapon ? 'on' : p.mag[k] + p.res[k] > 0 ? '' : 'none';
          el.slots.append(n);
        }
      });
      set('scope', !!w.scope && p.ads > 0.75 && !(p.reload > 0), (v) => { el.scope.classList.toggle('on', v); el.cross.style.visibility = v ? 'hidden' : ''; });
      set('nades', p.grenades, (v) => {
        el.ammo.querySelector('em').textContent = `Grenades ${v}`;
        el.tNade.querySelector('b').textContent = v;
      });
      set('gap', Math.round(5 + p.speed * 1.6 + p.kick * 190 + (p.weapon === 'shotgun' ? 9 : w.scope ? 6 : 0)), (v) => el.cross.style.setProperty('--gap', `${v}px`));
      set('ads', p.ads > 0.6, (v) => el.cross.classList.toggle('aim', v));
      set('on', !!input.target && input.target.angle < 0.02, (v) => el.cross.classList.toggle('on', v));
      set('boss', s.boss && s.boss.hp > 0 ? Math.ceil((s.boss.hp / s.boss.max) * 200) : -1, (v) => { el.boss.classList.toggle('on', v >= 0); if (v >= 0) bar(el.boss, v / 200); });
      const counting = s.stage === 'escape' ? s.timer : (s.stage === 'relays' || s.stage === 'warden') && s.flags.core ? s.count : 0;
      set('clock', Math.ceil(counting), (v) => {
        el.clock.classList.toggle('on', v > 0);
        el.clock.classList.toggle('low', v <= 20 || s.stage === 'escape');
        el.clock.textContent = `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
      });
      const held = WEAPONS[p.slots.includes(p.weapon) ? p.weapon : p.slots.at(-1)].name;
      const offer = s.offer && `${{ touch: 'Tap', pad: 'X' }[input.mode] || 'E'}: swap ${held} for ${WEAPONS[s.offer.kind].name}`;
      const doing = s.useT > 0 && s.use ? null : s.act;
      set('use', (doing && doing.label) || s.use || offer || s.hint || '', (v) => { el.use.classList.toggle('on', !!v); if (v) el.use.querySelector('span').textContent = v; });
      set('offer', !!offer && !doing && !s.use, (v) => el.use.classList.toggle('offer', v));
      set('useT', Math.round((doing ? doing.k : s.useT) * 60), (v) => bar(el.use, v / 60));
      for (const i of el.arcs.children) i.style.transform = `rotate(${((input.yaw - i.dataset.a) * 180) / Math.PI}deg)`;
      const m = s.marker;
      if (!m) set('mark', '', () => { el.marker.style.opacity = 0; });
      else {
        const q = project(m);
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        set('mark', `${q.x.toFixed(0)},${q.y.toFixed(0)}`, () => { el.marker.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`; });
        set('markO', d < 2.5 ? 0.25 : 0.9, (v) => { el.marker.style.opacity = v; });
        if (last.mark === '') el.marker.style.opacity = 0.9;
        set('markD', Math.round(d), (v) => { el.marker.lastElementChild.textContent = `${v} m`; });
      }
    },
  };
}
