// Syntax-checks every JavaScript file outside dist/ and node_modules/.
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.git', '.vercel']);

function* jsFiles(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* jsFiles(p);
    else if (/\.(m?js)$/.test(name)) yield p;
  }
}

execFileSync(process.execPath, [join(ROOT, 'scripts', 'bundle-games.mjs')], { stdio: 'inherit' });

let count = 0;
for (const file of jsFiles(ROOT)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    count++;
  } catch (e) {
    console.error(`\u2716 ${relative(ROOT, file)}\n${e.stderr}`);
    process.exit(1);
  }
}
console.log(`\u2714 ${count} JavaScript file(s) passed syntax check`);
for (const name of readdirSync(join(ROOT, 'scripts')).sort()) {
  if (/^check-.+\.mjs$/.test(name)) execFileSync(process.execPath, [join(ROOT, 'scripts', name)], { stdio: 'inherit' });
}
