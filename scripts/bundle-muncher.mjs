// Writes games/neon-muncher/game.js, a classic script the browser can load
// from a file:// page. ES modules are blocked in that case.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'games', 'neon-muncher');
const sim = readFileSync(join(dir, 'sim.mjs'), 'utf8').replace(/^export /gm, '');
const game = readFileSync(join(dir, 'game.mjs'), 'utf8').replace(
  /^import\s*\{[\s\S]*?\}\s*from\s*['"]\.\/sim\.mjs['"];\s*/,
  '',
);
if (/\bimport\s/.test(game) || /\bexport\s/.test(sim) || /\bexport\s/.test(game)) {
  throw new Error('neon muncher bundle still has import or export');
}
const names = [
  'COLS', 'ROWS', 'TILE', 'UP', 'DOWN', 'LEFT', 'RIGHT',
  'SPEED_PRESETS', 'DIFF_PRESETS', 'GHOST_DEFS',
  'createMatch', 'begin', 'step', 'applySettings', 'speedMeter',
].join(', ');
const out = `/* Generated from sim.mjs and game.mjs. Edit those files, then run npm run check. */
(function () {
  const sim = (function () {
${sim}
    return { ${names} };
  })();
  const { ${names} } = sim;
${game}
})();
`;
writeFileSync(join(dir, 'game.js'), out);
console.log('✔ neon muncher game.js');
