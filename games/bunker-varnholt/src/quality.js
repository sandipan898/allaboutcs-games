// Picks the quality level and keeps the frame rate up. It starts low unless the
// graphics chip is known to be fast, climbs while the menu is showing if frames
// arrive on time, and during play gives up resolution first, then a whole level.
import { settings, store, save } from './settings.js';
import { ORDER, TIERS, guessTier } from './render/tiers.js';

const asked = new URLSearchParams(location.search).get('quality');
const forced = Object.hasOwn(TIERS, asked) ? asked : null;

// The level the game will open with. Models are built for it before the view exists.
export function firstTier(guess) {
  if (forced || settings.quality !== 'auto') return forced || settings.quality;
  return (store.tier?.gpu === guess.name && store.tier.good) || guess.tier;
}

export function createQuality(gl, view) {
  const guess = guessTier(gl);
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let queries = [];
  let gpu = 0;
  let open = null;
  let skip = 0;
  let n = 0;
  let sum = 0;
  let calm = 0;
  let climbing = false;
  let ceiling = 1.1; // the resolution that last proved too much
  let failed = store.tier?.gpu === guess.name ? store.tier.failed : null;
  const recent = new Float32Array(240);
  let at = 0;

  const auto = () => !forced && settings.quality === 'auto';
  const index = () => ORDER.indexOf(view.tier.id);
  const change = (tier, scale) => {
    if (tier !== view.tier?.id) view.setTier(tier);
    if (scale !== view.scale) view.setScale(scale);
    skip = 25;
    n = sum = 0;
    calm = 0;
  };
  const drop = () => {
    failed = view.tier.id;
    save('tier', { gpu: guess.name, failed, good: ORDER[index() - 1] });
    change(ORDER[index() - 1], 1);
    ceiling = 1.1;
  };

  const q = {
    guess,
    loaded: '',
    choose() { change(firstTier(guess), 1); },
    watch(menu) { climbing = menu; skip = 25; n = sum = 0; },
    begin() {
      if (!timer || queries.length > 3) return;
      open = gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, open);
    },
    end() {
      if (open) { gl.endQuery(timer.TIME_ELAPSED_EXT); queries.push(open); open = null; }
      if (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const r = queries.shift();
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6; gpu = gpu ? gpu + (ms - gpu) * 0.1 : ms; }
        gl.deleteQuery(r);
      }
    },
    // `ms` is the time since the last drawn frame.
    frame(ms) {
      if (ms > 400) { skip = 20; return; } // tab was hidden, or a one-off stall
      recent[at++ % recent.length] = ms;
      if (skip > 0) { skip--; return; }
      sum += ms;
      if (++n < 40) return;
      const avg = sum / n;
      n = sum = 0;
      if (!auto()) return;
      const { scale } = view;
      const trial = climbing && index() > ORDER.indexOf(guess.tier);
      if (avg > (trial ? 17.8 : 20.5)) {
        calm = 0;
        // A lower level at full sharpness looks better than a higher one that is blurred, and stutters less.
        if (index() > 0 && (trial || scale * 0.87 < 0.8)) drop();
        else if (scale > 0.62) { ceiling = scale; change(view.tier.id, Math.max(0.6, scale * (avg > 32 ? 0.75 : 0.87))); }
        return;
      }
      if (avg > 17.8 || (gpu && gpu > 11)) { calm = 0; return; }
      calm++;
      if (scale < 1 && calm >= (climbing ? 1 : 6) && Math.min(1, scale * 1.1) < ceiling - 0.02) change(view.tier.id, Math.min(1, scale * 1.1));
      else if (climbing && calm >= 2 && scale >= 0.85) {
        const next = ORDER[index() + 1];
        // The next level costs about two and a half times as much, and a fight more again.
        // Ultra is only tried where the graphics chip's own clock says there is room.
        if (next && next !== failed && index() < ORDER.indexOf(guess.top) && (gpu ? gpu < 3.5 : next !== 'ultra')) change(next, 1);
      }
    },
    report() {
      const list = [...recent].filter(Boolean).sort((a, b) => a - b);
      if (!list.length) return '';
      const avg = list.reduce((a, b) => a + b, 0) / list.length;
      const bad = list[Math.floor(list.length * 0.99)];
      const { render } = view.renderer.info;
      return `${(1000 / avg).toFixed(0)} fps   worst 1%: ${(1000 / bad).toFixed(0)} fps   frame ${avg.toFixed(1)} ms${gpu ? `   GPU ${gpu.toFixed(1)} ms` : ''}\n`
        + `quality ${view.tier.name}${auto() ? ' (automatic)' : ' (fixed)'}   ${view.size.w}x${view.size.h}   scale ${view.scale.toFixed(2)}\n`
        + `${render.calls} draws   ${(render.triangles / 1000).toFixed(0)}k triangles\n${guess.name}\n${q.loaded}`;
    },
  };
  return q;
}
