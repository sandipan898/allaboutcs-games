// Saved choices and records. All games share one origin, so every key is prefixed.
const PREFIX = 'bunkerVarnholt.';

const read = (key, fallback) => {
  try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
};
export const save = (key, value) => { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* private mode: play on without saving */ } };

const touch = matchMedia('(pointer: coarse)').matches;
export const settings = {
  quality: 'auto', sens: 1, invert: false, autoFire: true, assist: true, shake: 1, volume: 0.8, music: 0.7, ambience: 0.6, stats: false,
  motionBlur: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  ...read('settings', {}),
};
export const store = {
  difficulty: read('difficulty', 'normal'),
  records: read('records', {}),
  tapes: read('tapes', []),
  checkpoint: read('checkpoint', null),
  tier: read('tier', null),
};
export const persist = () => { save('settings', settings); };
export const isTouch = touch;

// Umami custom events. The tracker is added at build time and may be blocked, so never rely on it.
export function track(name, data) {
  try {
    if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, Object.assign({ game: 'bunker-varnholt' }, data));
  } catch { /* analytics must never break the game */ }
}
