# All About CS Games

Free browser games, each served at its own path on one domain:

| URL | Source |
| --- | --- |
| `games.allaboutcs.dev/` | `apps/hub/` (game catalogue) |
| `games.allaboutcs.dev/neon-serpent/` | `games/neon-serpent/` |
| `games.allaboutcs.dev/neon-muncher/` | `games/neon-muncher/` |
| `games.allaboutcs.dev/aurora-sled/` | `games/aurora-sled/` |
| `games.allaboutcs.dev/bunker-varnholt/` | `games/bunker-varnholt/` |
| `games.allaboutcs.dev/sling-puck/` | `games/sling-puck/` |

## Structure

```
apps/hub/            Landing page; game cards are generated at build time
games/<slug>/        One folder per game, published at /<slug>/
  game.json          Manifest: title, tagline, tags, accent colours, cover, status
new-year-2027/       Unlisted New Year greeting at /new-year-2027/, kept out of the hub, sitemap and analytics
packages/shared/     Brand tokens and favicon, published at /shared/
scripts/build.mjs    Assembles everything into dist/ (what Vercel serves)
scripts/new-game.mjs Scaffolds a new draft game
scripts/check.mjs    Syntax-checks all JavaScript, then runs every scripts/check-*.mjs
scripts/bundle-games.mjs  Bundles sim.mjs + game.mjs into game.js for games that use them
docs/next-sprint.md  Researched game ideas queued for the next sprint
vercel.json          Vercel build, routing and header config
```

There are no dependencies to install at the root; Node 20+ is all you need. The build installs the packages of games that have a `build` command, such as Bunker Varnholt.

## Commands

```bash
npm run dev                             # build (including drafts) and serve at http://localhost:3000
npm run preview                         # production build, served locally
npm run build                           # production build into dist/
npm run check                           # syntax check + build (also runs in CI)
npm run new-game -- sugar-rush "Sugar Rush"
```

## Adding a game

1. `npm run new-game -- <slug> "<Title>"` creates `games/<slug>/` with `"status": "draft"`.
2. Build the game. Drafts only appear in `npm run dev`, never in production.
3. Add a 16:9 `cover.jpg` (about 960×540) and reference it as `"cover"` in `game.json`.
4. Set `"status": "live"` and push. The hub card, sitemap and `games.json` update automatically.

Rules for every game:

- **Use relative asset paths** (`style.css`, `../shared/tokens.css`). Pages are served at `/<slug>/` with a trailing slash, so relative paths resolve inside the game's folder.
- **Prefix localStorage keys** with the game name (for example `neonSerpent.`). All games share one origin and its storage.
- **Testable game logic** (optional): put pure rules in `sim.mjs` and the browser code in `game.mjs`, importing only from `./sim.mjs`. `npm run check` and the build generate `game.js` from them, and a `scripts/check-<slug>.mjs` can test `sim.mjs` in Node. Commit the generated `game.js`.
- **Games with a bundler** (Vite, Phaser and so on): set `"build": "npm ci && npm run build"` and `"outDir": "dist"` in `game.json`, and configure the bundler's base path as `/<slug>/`.
- **Online play** (Sling Puck): two browsers connect directly over WebRTC, introduced by [Trystero](https://github.com/dmotz/trystero) through public relays, so there is no server or account to run. It needs https or localhost.

## Deploying to Vercel

1. Push this repo to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new). Leave the defaults: `vercel.json` already sets the build command and the `dist` output folder.
3. In **Project → Settings → Domains**, add `games.allaboutcs.dev`, then create the CNAME record Vercel shows at your DNS provider.
4. Optionally set the `SITE_URL` environment variable if the domain differs (it is used for canonical URLs and the sitemap).

Every push to `main` deploys to production, and every pull request gets a preview URL.

## Analytics (Umami)

The build adds the [Umami](https://analytics.allaboutcs.dev) tracker to every published page, including new games, so each game shows up on the dashboard by its path (`/neon-serpent/`, ...).

- Only `games.allaboutcs.dev` reports (`data-domains`), so local runs and Vercel preview URLs are not counted.
- Custom events:
  - `open-game`: a hub card was clicked (`game`).
  - `game-start`: a run began (`game` plus settings).
  - `game-over`: a run ended (`game`, `score`, `level`, `length`, `cause` plus settings; Aurora Sled sends `distance`, `fish`, `difficulty`, `character`; Bunker Varnholt sends `cause`, `score`, `length` in seconds, `kills`, `checkpoint`, `difficulty`, `tier`, and `rank` on a win; Sling Puck sends `mode`, `difficulty`, `cause`, `score`, `length` in seconds).
  - `upgrade`: an Aurora Sled upgrade was bought (`id`, `level`).
  - `character`: an Aurora Sled character was unlocked (`id`).

  To add events in a game, use the `track()` helper from the scaffold.

| Variable | Default | Purpose |
| --- | --- | --- |
| `UMAMI_WEBSITE_ID` | the allaboutcs.dev website | Website to report to; set to empty to disable |
| `UMAMI_SRC` | `https://analytics.allaboutcs.dev/script.js` | Tracker URL |
| `UMAMI_DOMAINS` | hostname of `SITE_URL` | Comma-separated hostnames allowed to report |

To keep games separate from the main site, add a website for `games.allaboutcs.dev` in Umami and set its ID as `UMAMI_WEBSITE_ID` in Vercel.

> Vercel's Hobby (free) plan is for non-commercial use. Ads or paid features require the Pro plan.
