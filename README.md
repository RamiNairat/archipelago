# Archipelago

[![CI](https://github.com/RamiNairat/archipelago/actions/workflows/ci.yml/badge.svg)](https://github.com/RamiNairat/archipelago/actions/workflows/ci.yml)

**Live demo: [rami-portfolio-puce.vercel.app](https://rami-portfolio-puce.vercel.app/)** · [Portfolio only](https://rami-portfolio-puce.vercel.app/#portfolio) · [Gameplay reel](https://rami-portfolio-puce.vercel.app/#gameplay)

Archipelago is my portfolio (Rami Nairatt, Digital Enterprise Management and Statistics, University of Toronto Mississauga) built as a multiplayer 3D world. You fly a small plane between six islands, land it by hand, walk, take boats, race, run deliveries and see other visitors in real time. Each island holds one part of the portfolio.

The same content is also a plain, fast portfolio page that never loads the 3D engine, so a recruiter can read everything in one click on any device. Both views read one content module (`src/data/content.js`), so they can't disagree.

[![Gameplay reel: the plane over University island. Click to watch the 30 second reel on the live site.](public/gameplay/university.webp)](https://rami-portfolio-puce.vercel.app/#gameplay)

The 30 second reel ([`public/gameplay/reel.webm`](public/gameplay/reel.webm)) and every still below were recorded from the real game by `qa/headless/capture-gameplay.mjs`. Nothing is mocked up.

| Racing | Boats | Storm | Night |
| --- | --- | --- | --- |
| ![Air race through a gate](public/gameplay/race.webp) | ![Runabout on the water](public/gameplay/boat.webp) | ![Storm weather over the islands](public/gameplay/storm.webp) | ![The islands at night](public/gameplay/night.webp) |

| Portfolio page | On a phone | Project exhibition in the world |
| --- | --- | --- |
| ![About section of the portfolio](docs/screens/portfolio-about.webp) | ![The portfolio at 390 px wide](docs/screens/portfolio-mobile.webp) | ![Project stands on Project airspace with the Explore prompt](docs/screens/world-exhibit.webp) |

## What's in it

- **Flight:** a pure, frame-independent arcade flight model covering air and ground. Touchdowns are judged on sink rate, bank, pitch and speed, followed by ground roll, braking, reverse and take-off rotation. Landing is fully manual.
- **Traversal:** one explicit state machine for flying, on foot and boating, with walk colliders, docks and camera hand-offs.
- **Living world:** weather (clear, overcast, rain, fog, windy, storm), world events (cargo flight, whale, aurora, lighthouse beacon) and 14 islanders with daily routines. All of it comes from one deterministic schedule shared by the server and every browser.
- **Racing:** 8 air and boat courses, ghosts of your best run, multiplayer lobbies, and global leaderboards checked by the relay.
- **Missions:** package deliveries, boat passengers and lighthouse supply runs (12 job templates). The offers depend on time, weather and events, and are the same for everyone in a room.
- **Portfolio:** case studies for Meridian, Archipelago and a Social Media Analytics Tracker, plus experience, skills and a one-page resume. Each section has a deep link, and the three projects also stand as walk-up exhibits in the world.
- **Procedural:** no 3D models, textures or HDRIs are downloaded. All geometry is built in code.

The full guide to the world, its controls and every system is in [docs/GAMEPLAY.md](docs/GAMEPLAY.md).

## Technology

| Area | Used |
| --- | --- |
| UI | React 19, TypeScript 5.9, Vite 7, lucide-react icons |
| 3D | three.js 0.180, React Three Fiber 9, custom GLSL (sky, ocean, shared stylised lighting, bloom and grade) |
| Audio | Web Audio API (all effects and ambience synthesised; one streamed music track) |
| Multiplayer | Cloudflare Workers + Durable Objects via PartyServer; `partysocket` WebSocket client |
| Hosting | Vercel (static site), Cloudflare (relay) |
| Testing | `node:test` (no framework), TypeScript checks, Playwright scripts for browser QA (not a project dependency) |

There's no backend database, no accounts, no analytics and no cookies. Progress lives in `localStorage`.

## Architecture

```text
index.html ─► src/App.tsx (light shell, ~89 KB gzip JS)
                ├─ src/device.js   decides: world, portfolio first with a launch button, or portfolio only
                ├─ src/ui/Portfolio.tsx + src/data/content.js   the full portfolio, no 3D code
                └─ lazy import ─► src/WorldApp.tsx ─► src/world/Scene.tsx (Canvas + game loop)
                                     ├─ aircraft/flight.js     pure flight model
                                     ├─ traversal/             flying / on foot / boating state machine
                                     ├─ live/                  shared weather, events, islanders
                                     ├─ race/  missions/       activities (pure rules + controllers + 3D + UI)
                                     ├─ net/net.ts             multiplayer client
                                     └─ save/                  versioned localStorage save
```

- **Pure core, thin rendering.** The rules (flight, traversal zones, the world schedule, race validation, mission state, the save format) are plain JavaScript modules with no React or three.js imports. That keeps them unit-testable in Node and lets the relay import the same code the browser runs.
- **Two bundles.** The portfolio and the world are separate chunks. Portfolio visitors download about 89 KB of gzipped JavaScript; the world's own chunks add about 363 KB (three.js 181 KB, the world UI 111 KB, the scene 70 KB), downloaded only when someone heads into it. Audio and a few helpers sit in two small shared chunks (about 38 KB) that load on first use.
- **Fallbacks are explicit.** `src/device.js` (pinned by `tests/device.test.mjs`) routes:

  | Device | Opens |
  | --- | --- |
  | Desktop with hardware WebGL 2 | The world |
  | Reduced motion, touch-only or a software renderer | The portfolio, with a button into the world (the choice is remembered) |
  | No WebGL 2, or narrower than 760 px | The portfolio only |

  A render error, a failed chunk download, a lost WebGL context or a load over 20 s all land on the portfolio with "Try the world again". `/?world` forces the world.

- **Rendering.** Buildings are merged into one draw call per material per island, vegetation and islanders are instanced, and one directional light casts shadows. All materials share one stylised lighting patch. A post pass adds bloom and grading, with NaN guards. The pixel ratio is capped at 1.5 and drops to 1 if the frame rate can't hold.

The module-by-module map is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Multiplayer

```text
browser ──WebSocket──► Cloudflare Worker ──► Durable Object per room ("world", "world-2", ...)
                                              ├─ players: callsign, colour, latest pose
                                              ├─ shared sky: src/live/schedule.js (same code as the browser)
                                              └─ race lobbies: src/race/lobby.js
                                         └──► Durable Object "_records": global leaderboards (storage)
```

- **Joining:** a browser connects when the player takes off and disconnects at the boarding screen or the portfolio. If the relay is unreachable, the game simply plays single-player.
- **Poses:** about 10 per second (fewer while still). Each one carries the mode (plane, foot or boat), the position, the parked aircraft and any mission cargo or passenger. Other players are drawn about 150 ms in the past and interpolated.
- **Rooms:** hold 25 players; the 26th is redirected to an overflow room.
- **Input checks:** every message is size-capped (512 bytes) and rate-limited (24 per second). Positions are clamped to the world. Callsigns go through the same filter as the in-game settings (`src/save/names.js` is shared).
- **Shared sky:** the schedule is a pure function of time and a seed. The relay is the authority for a room, and browsers advance it locally between messages, so a late joiner works out from the server clock how far into an event everyone else is.
- **Races:** the relay sets one start time and stamps each checkpoint. It rejects runs that skip gates, go out of order, cover a leg faster than any vehicle can, or claim a time ahead of its own clock. Verified times go to a top 20 per course.

## Run locally

Node.js 22.12 or newer.

```sh
npm ci
npm run dev          # http://127.0.0.1:5173
npm run party:dev    # optional: local relay on port 1999 (open the site with ?nethost=127.0.0.1:1999)
```

```sh
npm test                    # unit tests
npx tsc --noEmit -p .       # types, site
npx tsc --noEmit -p party   # types, relay
npm run build               # production bundle in dist/
npm run race:check          # raceability report for every course
```

No environment variables or secrets are needed to run, test or build. `?debug` adds a physics overlay and `window.__*` hooks; `?net=off` disables multiplayer; `?room=name` joins a private room. More flags are listed in [docs/GAMEPLAY.md](docs/GAMEPLAY.md#tuning-and-debugging).

## Testing

**Methodology.**
- Everything with rules is tested in Node without a browser. That covers the flight and landing model, traversal and colliders, the save format and migrations, the world schedule, islander routes, race courses, gate timing, lobbies and validation, the mission state machine, device routing, and the portfolio content.
- The content tests check every professional fact against its source and keep links in one file.
- Behaviour in the browser is checked by Playwright scripts in `qa/headless/`. They drive the real build with real key presses, and the game runs on the GPU (ANGLE D3D11) because software WebGL is too slow to fly.
- The relay is exercised by `tests/party.live.mjs` against `wrangler dev`.

**Results** (December 15, 2026; details and history in [QA.md](QA.md)):

| Check | Result |
| --- | --- |
| `npm test` | 132 of 132 pass |
| TypeScript, site and relay | Clean |
| Routes and fallbacks (`routes.mjs`): every device tier, deep link and failure path | 63 of 63 on the dev server; 62 of 63 on the production build (see limitations) |
| Portfolio at 8 viewports in Chromium, Firefox and WebKit (`portfolio-sweep.mjs`): overflow, contrast, broken images, keyboard, page errors | 480 of 480 |
| Missions end to end (`missions.mjs`) | 44 of 44 |
| Solo racing (`race-solo.mjs`) | 29 of 29 |
| Live relay, production (throwaway rooms) | 15 of 15 |
| Live site, two browsers in one room | Both see each other, the same weather, no page errors |

[GitHub Actions](.github/workflows/ci.yml) runs the unit tests, both type checks, the race check and the production build on every push to `main` and on pull requests. The browser QA and relay checks need a GPU and a running relay, so they run locally.

To run the browser QA: `npm i -D playwright`, `npx playwright install chromium firefox webkit`, then `npx vite preview --port 4173` and `node qa/headless/<script>.mjs`.

## Performance and accessibility

- **Load:**
  - The portfolio's first load is about 89 KB of gzipped JavaScript and 17 KB of CSS, with no 3D code.
  - The gameplay reel (6.7 MB) only downloads when played.
  - Music streams instead of downloading up front.
- **Rendering:**
  - Low-power devices (4 or fewer cores) get fewer islanders and half the rain.
  - The FPS and draw counter under `?debug` is a diagnostic, not a benchmark. No cross-device frame-rate numbers or Lighthouse scores are claimed here.
- **Accessibility:**
  - The portfolio is semantic HTML with a skip link, landmarks, one h1, deep links per section, and focus moved to each new section.
  - Small text meets WCAG AA contrast, checked in the sweep.
  - Charts never rely on red and green alone: they use position, hatching and labels.
  - Reduced-motion users get the portfolio first.
  - Music is off for new visitors and never starts without a click or key press.
  - The reel has no audio track.
  - Ctrl is never bound, so Ctrl+W keeps working.

## Known limitations

- **Untested platforms:** the 3D world is verified in Chromium only. The portfolio is verified in Chromium, Firefox and WebKit engines, but not on real Safari, iOS or Android devices.
- **Mobile:** phones and narrow windows get the portfolio, not the world. There are no touch flight controls.
- **Leaderboard trust:** the relay rejects impossible runs, but without accounts a client could still submit a plausible fake time.
- **Context loss logs an error:** when the WebGL context is lost, the world falls back to the portfolio, offers Try the world again and recovers as intended. In the production build, three.js also logs one uncaught error while the canvas is handed over (React Three Fiber builds a renderer on the lost context). Visitors aren't affected, but `routes.mjs` counts it as a failure.
- **Flaky start-up in QA:** `missions.mjs` and `race-solo.mjs` have each failed once at start-up and passed on the rerun; the cause isn't known.
- **QA setup:** the scripts need Playwright installed separately, and some were written on Linux, so expect small path fixes.
- **Source links:** Meridian ([live demo](https://meridian-rami.vercel.app/) · [source](https://github.com/RamiNairat/meridian)) and Archipelago are public; the tracker repository is not, so its case study offers a walkthrough instead of a link. Repository and demo URLs live in `LINKS` in `content.js`. Meridian runs its Python forecasting and optimization engine on Vercel. Its purchasing scenarios use synthetic data.

## Deploy

- Site: `npx vercel --prod` (Vite preset, output `dist`, no environment variables). `vercel.json` redirects the old resume URL.
- Relay: `npx wrangler login`, then `npm run party:deploy`. Redeploy it when `party/`, `src/live/schedule.js`, `src/save/names.js`, `src/race/courses.js` or `src/race/lobby.js` change. `GET /parties/world/world` on the relay returns the room count and sky as JSON.
- Every player-visible change adds a release to `src/data/changelog.js`; `npm run changelog` regenerates [CHANGELOG.md](CHANGELOG.md), which a test keeps in sync. The in-game "What's new" panel reads the same file.

## Content integrity

- `src/data/content.js` is the only place professional facts and links are written. `tests/content.test.mjs` fails if:
  - a link is hard-coded elsewhere;
  - the degree is wrong, or grades appear;
  - Meridian's figures drift from its saved V2.1 results (46 of 64 paired scenarios won, mean CAD 18.37, reported as the small gain it is).
- The resume PDF is generated from `resume/resume.html` by `node scripts/resume.mjs`. It's one page, with no phone number.
- The 90K to 300K figure on the experience page refers to site impressions, not revenue or visitors.

## Assets and attribution

All world geometry, aircraft, UI, diagrams and the favicon were made for this project; no third-party 3D models, textures or photos are used. All sound effects and ambience are synthesised with the Web Audio API. The background music (`public/audio/island-theme.mp3`) is a track supplied by the site owner: "Spring (It's a Big World Outside)" from the *Stardew Valley* soundtrack by ConcernedApe. It is a commercial, copyrighted recording, so a public deployment needs permission or a licensed replacement. To swap it, drop another MP3 at the same path.

- **Bruno Simon, folio-2025 (MIT):** the leaf SDF texture (`public/foliage/foliage-sdf.png`, alpha channel repacked) is copied from https://github.com/brunosimon/folio-2025, and the grass field, leaf-card foliage, radial fog, speed lines, shading model and game-loop phases are adapted from it. The licence is at `public/foliage/LICENSE-folio-2025.md`.
- **Lucide icons:** ISC licence. **Roboto:** SIL Open Font License, via Google Fonts.
- **React, Vite, React Three Fiber, three.js, TypeScript, PartyServer:** each under its own package licence.
- The Meridian screenshots come from the Meridian project. The gameplay media, README screenshots and social image were captured from this site's own engine.
