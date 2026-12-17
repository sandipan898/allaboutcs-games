# Next sprint: game ideas and follow-ups

Researched in December 2026. This sprint shipped **Aurora Sled** (`games/aurora-sled/`), an endless snow runner (jump, slide, double jump) in the spirit of Subway Surfers, told side-on. This document queues the other researched ideas so the next sprint can pick them up directly.

## What the research says

- **Browser games are growing fast; app-store arcade installs are shrinking.** Poki went from 10M monthly players in 2020 to 100M in 2026, and HTML5 releases nearly tripled year on year. Mobile arcade downloads fell in H1 2026, led by India and other Android-heavy markets ([MCV/Develop](https://mcvuk.com/business-news/why-browser-games-are-the-next-billion-dollar-bet/), [Naavik](https://naavik.co/f2p-mobile/h1-2026-mobile-gamings-stability-illusion/)).
- **Browser players are on phones.** 83% play browser games on a smartphone; India has the highest monthly reach (53% of internet users), mostly through game portals ([Newzoo and Google](https://gamedevreports.substack.com/p/google-and-newzoo-the-h5-gaming-audience)).
- **Retro is back, and mostly with players who never saw it the first time.** Arcades are now the favourite competitive-socialising activity in the UK (42%, up from 20% in 2024), and Gen Z is choosing pinball and classic cabinets ([KAM](https://kaminsight.com/wp-content/uploads/sites/2044/2026/10/nviewbnlvk-ern-b3-1_compressed-1.pdf), [France24](https://www.france24.com/en/live-news/20261210-back-for-more-pinball-analog-games-enjoy-gen-z-resurgence)).
- **The "one more try" pull comes from near-misses and quick, variable rewards** ([Candy Crush near-miss study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5445157/)). Rage-style games work because frustration still fires the "wanting" system.

## Rules every new game should follow

- **One thumb, portrait first.** Tap, hold or swipe only, playable in portrait on a 360 px wide Android phone, and also with keyboard on desktop.
- **Instant.** Under about 3 s to first input on a mid-range Android phone, with no account and no download.
- **Short runs, quick retries.** 30 to 90 s per run, with restart one tap away from the game-over screen.
- **Visible near-misses.** Show the best-run marker, a "so close" moment, and streak counters.
- **Something carries over.** Every run should leave a currency, an unlock or a record behind.
- **No dark patterns.** No energy timers, ads gating play, loot boxes or streak-loss punishments. A 2026 study ties random rewards and ranking pressure to loss of control in teenagers ([AETP 2026](https://doi.org/10.23977/aetp.2026.100306)).
- **Follow the house pattern.** Put the rules in `sim.mjs`, the browser code in `game.mjs`, the Node checks in `scripts/check-<slug>.mjs`, and the Umami events `game-start` and `game-over`.

## Ranked game ideas

Size is the amount of new code: **S** reuses an existing simulation or renderer, **M** needs a new simulation with a renderer of about Aurora Sled's size, and **L** needs new infrastructure (a backend, multiplayer or level tooling).

### 1. Wave runner (Geometry Dash wave mode): size M

- **Why:** Geometry Dash tops FastPlayGames' trending list, and Space Waves has 250M plays on CrazyGames. This is the purest one-tap skill game on the portals.
- **Loop:** hold to rise, let go to fall, through a scrolling neon tunnel synced to a beat. Tunnel gaps narrow and speed rises in steps. Practice checkpoints are optional.
- **Controls:** hold anywhere or Space. Each run is about 20–60 s.
- **Builds on:** Aurora Sled's fixed-step loop, popups and audio synth. Wave paths can be generated from a seeded spline, like the sled terrain.
- **Risks:** audio-visual sync on low-end Android, so drive the beat from the sim clock rather than from `AudioContext` timing. Hit boxes need to be generous, or deaths will feel unfair.
- **Measure:** retries per session from `game-start`, and the share of runs that pass 30 s.

### 2. Troll platformer (Level Devil style): size M

- **Why:** Level Devil is in Poki's top 5 and on its trending list. Rage games turn every death into "one more try".
- **Loop:** about 20 short single-screen levels where the floor drops, spikes slide in and the door runs away. Each trap shows once and is then learned. Restarts are instant, with a death counter as a badge of honour.
- **Controls:** left, right and jump. Mobile needs on-screen buttons (reuse Neon Muncher's d-pad styling); desktop uses arrows and Space.
- **Builds on:** a tile grid and collision similar to Neon Muncher's `sim.mjs`. Levels are hand-authored data (JSON), so a tiny level format and a check that every level is beatable (a replay test per level) are needed.
- **Risks:** touch controls for platformers are fiddly, so playtest at 360 px wide with thumbs. Level design takes most of the effort.
- **Measure:** level-reached funnel, and deaths per level, to find walls that make players quit.

### 3. Block puzzle (Block Blast style): size M

- **Why:** block puzzles, including arrow-style variants, were the breakout casual format in H1 2026, and Blocky Blast is trending on Poki. It isn't strictly arcade, but it is the biggest casual audience on Android.
- **Loop:** drag three pieces onto an 8×8 grid and clear rows and columns. Combos chain, and the run ends when no piece fits.
- **Controls:** drag on touch or mouse, with the piece lifted above the finger so the thumb doesn't hide the grid.
- **Builds on:** pure grid rules that are easy to test in `sim.mjs`. Rendering is simple, and juice (clear bursts, combo text) carries the feel.
- **Risks:** the piece generator decides fairness, so check that a run never deals three pieces that can't fit onto an empty board.
- **Measure:** average run length, and the share of runs with a 3x+ combo.

### 4. Hook swing (Stickman Hook style): size S–M

- **Why:** Stickman Hook is #3 on Poki with about 8M votes, and it's one-tap.
- **Loop:** tap to grab the nearest hook, let go to fling, and reach the finish. Physics is a pendulum plus a ballistic arc.
- **Builds on:** Aurora Sled's fixed-step jump physics and its speed-scaled camera.
- **Risks:** needs level design or careful procedural hook placement.

### 5. Stunt bike (Moto X3M / Drive Mad style): size M

- **Why:** both are in Poki's top 10, and physics stunt driving is evergreen on portals and Android.
- **Loop:** throttle and lean through obstacle tracks, with flips for time bonuses. Uses three-star levels.
- **Builds on:** Aurora Sled's seeded rolling terrain (`groundAt` gives height and slope), upgraded to a two-wheel rigid body.
- **Risks:** rigid-body tuning is the hard part, so keep it to two circles joined by a spring.

### 6. Ragdoll duel (Ragdoll Archers style): size L

- **Why:** #3 on CrazyGames with 179M plays. Local two-player on one phone is a strong hook in India.
- **Loop:** aim and power a bow shot at a floppy opponent, with head shots and an upgrade shop between rounds.
- **Risks:** a ragdoll solver (Verlet constraints) and an AI opponent add real complexity. Online play would need a backend, so leave it out.

## Aurora Sled follow-ups

Ordered by expected impact for the effort involved.

1. **Daily slope.** One shared seed per day (the date as the seed), with a separate best for it. It's a reason to come back each day without punishing missed days.
2. **Ghost of your best run.** Record inputs per step; the sim is deterministic, so replaying the seed and inputs redraws the run. Show it as a translucent penguin.
3. **Share card.** Use the Web Share API on Android to share "I sledded 2,431 m in Crystal Pass" with a canvas snapshot. Fall back to copying a link on desktop.
4. **Cosmetics.** Scarves, sleds and trail colours bought with fish, giving the bank something to fill once the four riders and upgrades are bought.
5. **Missions.** Three rotating goals, such as "slide under 5 skuas in one run" or "reach Ember Ridge". Each pays fish, which gives runs a goal beyond distance.
6. **Tune from data.** Use Umami `game-over` distances. If the median first run is under about 300 m, lower `start` or `density` for Normal in `DIFFICULTIES`, or push the first patterns further out.
7. **Landscape on phones.** It already works; check the HUD and power-up badges on short landscape screens such as a 740×360 viewport.

## Hub-wide improvements

- **Installable PWA.** Add a web manifest and a small service worker that caches each game's files. On Android this gives "Add to Home screen" and offline play, with no app store needed.
- **Distribution beyond our domain.** YouTube Playables, Poki, CrazyGames and Telegram Mini Apps all take HTML5 builds. Each game is already a standalone folder, so a per-portal SDK wrapper is the main work.
- **Distinct names.** At least four other web games are called "Neon Serpent", one in JeuxPixel's top 10. Search the name before shipping a new game, and consider renaming Neon Serpent for search reasons.
- **Haptics everywhere.** Aurora Sled calls `navigator.vibrate` for gold fish, trips and game over. A shared `packages/shared/feel.js` (vibrate, screen shake, popups) would keep this consistent across games.
- **Global best board.** A small serverless endpoint (Vercel Functions plus a KV or Postgres store) for top distances per day. It needs basic anti-cheat: replay-verify submitted input logs against the deterministic sim.

## Suggested next sprint

1. **Wave runner.** It's the highest demand and has the most reuse from Aurora Sled.
2. **Aurora Sled daily slope plus share card.** Small changes that bring players back each day.
3. **Spike:** a PWA manifest and service worker for the whole hub.

The troll platformer and the block puzzle are the following sprint, so their level and generator design can start in parallel.
