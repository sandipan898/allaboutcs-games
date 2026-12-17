// For every game with sim.mjs + game.mjs, writes game.js: a classic script the
// browser can also load from a file:// page, where ES modules are blocked.
// game.mjs may only import from './sim.mjs'.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAMES = join(dirname(fileURLToPath(import.meta.url)), '..', 'games');
const IMPORT_RE = /^import\s*\{([\s\S]*?)\}\s*from\s*['"]\.\/sim\.mjs['"];\s*/;

for (const slug of readdirSync(GAMES).sort()) {
  const dir = join(GAMES, slug);
  if (!existsSync(join(dir, 'sim.mjs')) || !existsSync(join(dir, 'game.mjs'))) continue;
  const sim = readFileSync(join(dir, 'sim.mjs'), 'utf8').replace(/^export /gm, '');
  const source = readFileSync(join(dir, 'game.mjs'), 'utf8');
  const match = source.match(IMPORT_RE);
  if (!match) throw new Error(`games/${slug}/game.mjs must start with an import from './sim.mjs'`);
  const game = source.replace(IMPORT_RE, '');
  if (/\bimport\s/.test(game) || /\bexport\s/.test(sim) || /\bexport\s/.test(game)) {
    throw new Error(`games/${slug} bundle still has import or export`);
  }
  const names = match[1].split(',').map((n) => n.trim()).filter(Boolean).join(', ');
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
  console.log(`✔ ${slug} game.js`);
}
