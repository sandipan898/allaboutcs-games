# Bunker Varnholt

A short, story-led 3D shooter: one mission, about seven minutes, in the spirit of early bunker shooters.

- `src/sim/`: the rules (level, movement, enemies, mission script). They run at 60 steps a second with no browser code, and `scripts/check-bunker-varnholt.mjs` plays the whole mission through them in Node.
- `src/render/`: everything drawn, with three quality levels in `tiers.js`.
- `src/audio.js`: every sound, made in the browser.
- `src/physics.js`: falling machines, crates and debris. The rules never depend on it, so the game still plays if it fails to load.
- `tools/bake.mjs`: traces the light and writes `src/assets/lightmap.webp`. Run `npm run bake` after changing the level or its lamps. It needs `ffmpeg` with WebP; nothing else does. The check fails if the light no longer matches the level.

## Address options

| Option | Effect |
| --- | --- |
| `?quality=low`, `medium` or `high` | Fixes the quality level |
| `?fps=1` (or F3) | Shows frame rate and quality level |
| `?debug=1` | Exposes `window.__varnholt` for testing |

## Origin of the assets

The name, story, characters, level, models, textures, light, sounds and music are original and made by the code in this folder. No outside art or audio is used. `public/cover.jpg` is a frame from the game.

It is built with [three.js](https://threejs.org) (MIT) and [Rapier](https://rapier.rs) (Apache 2.0). The build writes both licence texts to `licenses.txt` next to the page, and the Controls screen links to it.
