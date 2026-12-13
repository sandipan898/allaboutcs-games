// Scaffolds games/<slug>/ as a draft: npm run new-game -- <slug> "<Title>"
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [slug, ...titleParts] = process.argv.slice(2);
const title = titleParts.join(' ') || (slug || '').split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' ');

if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: npm run new-game -- <kebab-case-slug> "<Title>"');
  process.exit(1);
}
const dir = join(ROOT, 'games', slug);
if (existsSync(dir)) {
  console.error(`games/${slug} already exists`);
  process.exit(1);
}
mkdirSync(dir, { recursive: true });

const storageKey = slug.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const files = {
  'game.json': JSON.stringify({
    slug, title,
    tagline: 'One line that makes people want to play.',
    tags: ['Arcade'],
    controls: ['Keyboard', 'Mouse', 'Touch'],
    accent: ['#9b5cff', '#22d3ff'],
    status: 'draft',
    added: new Date().toISOString().slice(0, 10),
  }, null, 2) + '\n',
  'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${title} — All About CS Games</title>
  <meta name="description" content="Play ${title} free in your browser." />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${title}" />
  <meta name="twitter:card" content="summary" />
  <link rel="icon" href="../shared/favicon.svg" type="image/svg+xml" />
  <link rel="stylesheet" href="../shared/tokens.css" />
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header><a class="back" href="../">&larr; All games</a><h1>${title}</h1></header>
  <canvas id="game" width="800" height="500"></canvas>
  <script src="game.js"></script>
</body>
</html>
`,
  'style.css': `body {
  margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 16px;
  font-family: var(--font); color: var(--text); background: var(--bg);
}
header { display: flex; align-items: center; gap: 16px; }
.back { color: var(--muted); text-decoration: none; }
h1 { margin: 0; font-size: 22px; }
canvas { max-width: 100%; border-radius: var(--radius); background: var(--bg-2); box-shadow: var(--shadow); }
`,
  'game.js': `(() => {
  'use strict';
  // Prefix every storage key with the game's name: all games share one origin.
  const STORAGE_PREFIX = '${storageKey}.';

  // Umami custom events, e.g. track('game-start') / track('game-over', { score }).
  // The tracker is injected at build time and may be blocked, so never rely on it.
  function track(name, data) {
    try {
      if (window.umami && typeof window.umami.track === 'function') {
        window.umami.track(name, Object.assign({ game: '${slug}' }, data));
      }
    } catch (e) { /* analytics must never break the game */ }
  }

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  function frame(t) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#9b5cff';
    ctx.beginPath();
    ctx.arc(canvas.width / 2 + Math.sin(t / 600) * 200, canvas.height / 2, 30, 0, Math.PI * 2);
    ctx.fill();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
`,
};
for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
console.log(`Created games/${slug} (draft). Preview with: npm run dev`);
console.log('Set "status": "live" in game.json when it is ready to publish.');
