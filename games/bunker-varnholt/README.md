# Bunker Varnholt

A short, story-led 3D shooter: one mission, about seven minutes, in the spirit of early bunker shooters.

- `src/sim/`: the rules (level, movement, enemies, mission script). They run at 60 steps a second with no browser code, and `scripts/check-bunker-varnholt.mjs` plays the whole mission through them in Node.
- `src/sim/extras.js`: people to rescue, supply points, extra guns and furniture. They are lit by light probes, so they can move without a new bake.
- `src/render/`: everything drawn, with four quality levels in `tiers.js`. `materials.js` is the shader for every surface, `reflect.js` takes the live picture of the room and the mirror image in wet floors, and `post.js` adds lit mist, contact shadows, motion blur, bloom and the ACES tone curve.
- `src/audio.js`: every sound, made in the browser. Radio lines are spoken by the device's own English voices; without one they become a murmur, and the subtitles carry the words.
- `src/ambience.js`: the slow chords and tunnel air that play from the menu to the end, also while paused.
- `src/physics.js`: falling machines, crates and debris. The rules never depend on it, so the game still plays if it fails to load.
- `tools/bake.mjs`: traces the light and writes `src/assets/lightmap.webp`. Run `npm run bake` after changing the level or its lamps. It needs `ffmpeg` with WebP; nothing else does. The check fails if the light no longer matches the level.

## What is in it

- **Seven guns, two at a time:** Stoat 9 pistol, Rasp, Barker, Magpie revolver, Longbill scoped rifle, Drummer machine gun and Halo coil, whose current jumps between machines. Keys 1 and 2, the wheel or Q change gun; E swaps the one in hand for one on the floor.
- **Seven machines:** Hushman, Tick, Bulwark (riot shield), Marksman (red beam, then one hard shot), Stoker (flame, and a tank that explodes), Drone and the Warden.
- **Five people to untie.** Each gives you something and runs for the front door. Freeing them raises the final score; hitting them lowers it.
- **First aid points and ammunition lockers** on the walls, next to the smaller boxes on the floor.

## Address options

| Option | Effect |
| --- | --- |
| `?quality=low`, `medium`, `high` or `ultra` | Fixes the quality level |
| `?fps=1` (or F3) | Shows frame rate and quality level |
| `?debug=1` | Exposes `window.__varnholt` for testing |

## Origin of the assets

The name, story, characters, level, models, textures, light, sounds and music are original and made by the code in this folder. No outside art or audio is used. `public/cover.jpg` is a frame from the game.

It is built with [three.js](https://threejs.org) (MIT) and [Rapier](https://rapier.rs) (Apache 2.0). The build writes both licence texts to `licenses.txt` next to the page, and the Controls screen links to it.
