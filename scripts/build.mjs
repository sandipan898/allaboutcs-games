// Assembles the hub, shared assets and every game into dist/, the folder Vercel serves.
//
//   dist/index.html, 404.html, hub.css   <- apps/hub
//   dist/shared/...                      <- packages/shared
//   dist/<slug>/...                      <- games/<slug> (or its build output)
//   dist/games.json, sitemap.xml, robots.txt
//
// SITE_URL sets the public origin used in canonical/OG tags and the sitemap.
// UMAMI_WEBSITE_ID / UMAMI_SRC / UMAMI_DOMAINS configure the analytics tag added to every page.
// Pass --drafts to also build games whose game.json has "status": "draft".

import { execFileSync, execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://games.allaboutcs.dev').replace(/\/+$/, '');
// Umami is added to every published page. Set UMAMI_WEBSITE_ID to an empty string to disable it.
const UMAMI_SRC = process.env.UMAMI_SRC || 'https://analytics.allaboutcs.dev/script.js';
const UMAMI_WEBSITE_ID = process.env.UMAMI_WEBSITE_ID ?? '09b10484-9c41-4f04-8faa-60248e81de97';
// Only the public hostname reports, so localhost and Vercel preview URLs don't pollute the stats.
const UMAMI_DOMAINS = process.env.UMAMI_DOMAINS || new URL(SITE_URL).hostname;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED = new Set(['shared', 'new-year-2027', 'api', 'assets', 'games.json', 'sitemap.xml', 'robots.txt', '404']);
// Files that describe a game's source but should never be published.
const SOURCE_ONLY = new Set(['game.json', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'node_modules', 'src', 'README.md', '.DS_Store', 'sim.mjs', 'game.mjs']);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function fail(msg) {
  console.error('\u2716 ' + msg);
  process.exit(1);
}

function loadGames() {
  const dir = join(ROOT, 'games');
  const games = [];
  for (const name of readdirSync(dir).sort()) {
    const folder = join(dir, name);
    if (!statSync(folder).isDirectory()) continue;
    if (RESERVED.has(name)) continue;
    const manifestPath = join(folder, 'game.json');
    if (!existsSync(manifestPath)) fail(`games/${name} is missing game.json`);
    let g;
    try { g = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch (e) { fail(`games/${name}/game.json is not valid JSON: ${e.message}`); }
    for (const key of ['slug', 'title', 'tagline', 'status']) if (!g[key]) fail(`games/${name}/game.json needs "${key}"`);
    if (g.slug !== name) fail(`games/${name}: slug "${g.slug}" must match the folder name`);
    if (!SLUG_RE.test(g.slug) || RESERVED.has(g.slug)) fail(`games/${name}: "${g.slug}" is not an allowed URL slug`);
    if (!['live', 'draft'].includes(g.status)) fail(`games/${name}: status must be "live" or "draft"`);
    games.push({ ...g, folder });
  }
  return games;
}

function buildGame(g) {
  if (g.build) {
    console.log(`  building ${g.slug}: ${g.build}`);
    execSync(g.build, { cwd: g.folder, stdio: 'inherit' });
  }
  const src = join(g.folder, g.outDir || '.');
  const out = join(DIST, g.slug);
  if (!existsSync(join(src, 'index.html'))) fail(`${relative(ROOT, src)} has no index.html`);
  cpSync(src, out, {
    recursive: true,
    filter: (p) => p === src || !(g.outDir ? p.endsWith('.DS_Store') : SOURCE_ONLY.has(relative(src, p).split('/')[0])),
  });

  if (g.cover && !existsSync(join(out, g.cover))) fail(`games/${g.slug}: cover "${g.cover}" was not found in the published files`);

  // Add canonical + social tags with absolute URLs unless the game already declares them.
  const indexPath = join(out, 'index.html');
  let html = readFileSync(indexPath, 'utf8');
  const url = `${SITE_URL}/${g.slug}/`;
  const tags = [];
  if (!/rel=["']canonical["']/.test(html)) tags.push(`<link rel="canonical" href="${url}" />`);
  if (!/property=["']og:url["']/.test(html)) tags.push(`<meta property="og:url" content="${url}" />`);
  if (g.cover && !/property=["']og:image["']/.test(html)) {
    tags.push(`<meta property="og:image" content="${url}${g.cover}" />`);
    html = html.replace(/(<meta name=["']twitter:card["'] content=["'])summary(["'])/, '$1summary_large_image$2');
  }
  if (tags.length) html = html.replace('</head>', `  ${tags.join('\n  ')}\n</head>`);
  writeFileSync(indexPath, html);
}

function initials(title) {
  return title.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

function card(g) {
  const [a1, a2] = g.accent || [];
  const style = [a1 && `--a1: ${a1}`, a2 && `--a2: ${a2}`].filter(Boolean).join('; ');
  const cover = g.cover
    ? `<img src="/${g.slug}/${escapeHtml(g.cover)}" alt="" loading="lazy" width="640" height="360" />`
    : `<span class="initials">${escapeHtml(initials(g.title))}</span>`;
  const tags = (g.tags || []).map((t) => `<span>${escapeHtml(t)}</span>`).join('');
  return `      <li>
        <a class="card" href="/${g.slug}/" data-umami-event="open-game" data-umami-event-game="${g.slug}"${style ? ` style="${escapeHtml(style)}"` : ''}>
          <div class="cover">${cover}</div>
          <div class="body">
            <h3>${escapeHtml(g.title)}${g.status === 'draft' ? ' <small>(draft)</small>' : ''}</h3>
            <p>${escapeHtml(g.tagline)}</p>
            <div class="tags">${tags}</div>
            <span class="play">Play</span>
          </div>
        </a>
      </li>`;
}

function buildHub(games) {
  const hub = join(ROOT, 'apps', 'hub');
  cpSync(hub, DIST, { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
  const fill = (file) => {
    const p = join(DIST, file);
    const html = readFileSync(p, 'utf8')
      .replace('<!-- GAME_CARDS -->', games.map(card).join('\n'))
      .replaceAll('{{GAME_COUNT}}', String(games.length))
      .replaceAll('{{SITE_URL}}', SITE_URL)
      .replaceAll('{{YEAR}}', String(new Date().getFullYear()));
    writeFileSync(p, html);
  };
  fill('index.html');
  fill('404.html');
}

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith('.html')) yield p;
  }
}

function addAnalytics() {
  if (!UMAMI_WEBSITE_ID) return 0;
  const tag = `<script defer src="${escapeHtml(UMAMI_SRC)}" data-website-id="${escapeHtml(UMAMI_WEBSITE_ID)}" data-domains="${escapeHtml(UMAMI_DOMAINS)}"></script>`;
  let count = 0;
  for (const file of htmlFiles(DIST)) {
    const html = readFileSync(file, 'utf8');
    if (html.includes('data-website-id=') || !html.includes('</head>')) continue;
    writeFileSync(file, html.replace('</head>', `  ${tag}\n</head>`));
    count++;
  }
  return count;
}

function writeIndexes(live) {
  const catalogue = live.map(({ folder, build, outDir, ...g }) => ({ ...g, url: `/${g.slug}/` }));
  writeFileSync(join(DIST, 'games.json'), JSON.stringify(catalogue, null, 2) + '\n');
  const today = new Date().toISOString().slice(0, 10);
  const urls = [`${SITE_URL}/`, ...live.map((g) => `${SITE_URL}/${g.slug}/`)];
  writeFileSync(join(DIST, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n') + '\n</urlset>\n');
  writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
}

const started = Date.now();
execFileSync(process.execPath, [join(ROOT, 'scripts', 'bundle-games.mjs')], { stdio: 'inherit' });
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

// Drafts are only built with --drafts (used by `npm run dev`), never in production.
const includeDrafts = process.argv.includes('--drafts');
const games = loadGames();
const shown = games.filter((g) => g.status === 'live' || includeDrafts);
console.log(`Building ${shown.length} game(s) for ${SITE_URL}` + (includeDrafts ? ' (including drafts)' : ''));
for (const g of shown) buildGame(g);
cpSync(join(ROOT, 'packages', 'shared'), join(DIST, 'shared'), { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
buildHub(shown);
writeIndexes(shown.filter((g) => g.status === 'live'));
const tracked = addAnalytics();
console.log(tracked ? `  Umami on ${tracked} page(s), reporting from ${UMAMI_DOMAINS}` : '  Umami disabled');
// The New Year greeting is unlisted, and copied after addAnalytics() on purpose: its links carry
// a private note after the #, and Umami reports full URLs including the hash.
cpSync(join(ROOT, 'new-year-2027'), join(DIST, 'new-year-2027'), { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });

const skipped = games.length - shown.length;
console.log(`\u2714 dist/ ready in ${Date.now() - started}ms` + (skipped ? ` (${skipped} draft game(s) skipped)` : ''));
