# QA log

A dated record of what was tested during development, how, and what was found. Entries from before December 2026 predate this repository's public history.

## Flight and graphics pass validation: September 27, 2026

## Automated checks

- 26 Node regression tests pass (`npm test`). New ones cover level-cruise stability, auto-levelling of roll and pitch, 360° turn time (9 to 14 s), climbs bleeding speed and dives gaining it, takeoff rotation, boost, idle descent, hold and resume without a drop, world pacing, and boat routes staying in open water.
- Home to each destination: about 10.1 s at cruise; neighbouring destinations 11.1 to 12.5 s (about 11.5% shorter than before).
- All six runway autopilot departures and all 30 inter-island routes arrive without a collision.
- `npm run build` passes.

## Browser checks (headless Chromium, software WebGL, `?debug&fixedstep`)

- Takeoff roll, rotation, climb-out, banked turns both ways, pitch-up, boost and release were flown frame-accurately with the physics overlay on. Vapour trails appear in hard turns.
- Obstacle contact near the tower: speed bleeds, the camera roll kicks, and the aircraft climbs out on its own.
- Hold decelerates to rest; resume regains cruise within a few seconds while losing about a metre.
- Every island inspected by day at a distance and close up, plus night views; the water receives drop shadows from the aircraft, birds and islands.
- No console errors other than Google Fonts being unreachable from the offline test environment.

## Limits

Software rendering runs at a few frames per second, so real frame rate was not measured on hardware. Sound was not checked on speakers. Mobile still uses the conventional portfolio.

## Look pass (Bruno-inspired): same day

- Roboto across the site (UI, headings, painted ground labels).
- New: grass field (57,600 camera-facing blades, wind, propwash), leaf-card foliage (80 cards per canopy blob, alpha-cut, instanced), smooth-shaded islands and domes, radial fog/sky, purple-tinted shadows, speed lines.
- Found and fixed while testing: the chase camera's world-space spring lagged ~20 m behind at boost speed; it now springs the offset from the aircraft, staying 16 to 19 m back at any speed.
- Checked by day and night, close up and in a frame-accurate flight (boost, banked turn). 26 tests pass; build passes.

## Traversal layer (land, walk, sail): September 28, 2026

Automated: `npm test` runs 35 tests. The 9 new ones in `tests/traversal.test.mjs` cover:

- Mooring spots at every dock are in open water on both sides, and every step point is on the deck.
- The landing assist settles on the centreline from four very different approaches. It never goes below the runway, keeps the bank under 25°, and takes less than 16 s.
- After an assisted landing, the aircraft lifts off again with runway to spare at both strips, with no collisions. Trees were cleared from the corridor at the forgotten runway.
- Walking and jogging speeds are right. Long walks toward the sea always stop on land.
- The terminal and the parked aircraft block the walker.
- You can walk a dock to its end but not off it.
- The boat reaches cruise, boost, brake and reverse, and doesn't spin while stopped.
- Driving the boat at an island doesn't beach it, and hitting a pier side-on doesn't pass through it.
- Boat-only bottles float clear of land.

Browser checks (headless Chromium, software WebGL, `?debug&fixedstep`, with `window.__dt` to speed up the simulation):

- The full loop works without a reload. The steps were:
  - Flight → LANDING AREA prompt → E → approach, flare, rollout, parked at the runway centre.
  - E → climb out onto the wing and hop down → walk.
  - Explore the terminal (panel opens, closes back to the walker).
  - Board a runabout at the home marina → sail, steer, boost.
  - Go ashore at the project pier → board again → go ashore at the home marina.
  - Walk to the aircraft → board → Shift → normal ground roll and take-off.
- Esc menu → Return to aircraft from a far island: the camera dips and cuts to the parked plane, which is exactly where it was left.
- Prompts are blocked correctly: "Slow down to dock" above 3.5 m/s. "Find a dock to go ashore" away from docks. No landing prompt while climbing out.
- Lighthouse Cove: jetty, steps, lighthouse and bell. The bell discovers the secret. Bottles are discovered only by boat.
- Night: boat nav lights (red and green bow, white stern), dock lamps and the pilot's jacket stay readable.

Not done: the optional click-to-sail assist was left out to keep boating hands-on. Mobile keeps the portfolio view.

## Graphics and smoothness pass: September 29, 2026

I compared before and after screenshots from a fixed tour: flying over home, a wide flight, the parked plane, the terminal at eye level, the marina, boating in two spots, and Lighthouse Cove. Most views were checked by day and at night. Findings:

- **Render pipeline.** Rendering now goes through a multisampled HDR target, then quarter-resolution bloom, then one grading pass. If fps stays low, the pixel ratio drops once to compensate.
- **Sky and fog.** The sky, the fog and the water reflections now share one sky model, so they no longer disagree at the horizon.
- **Light and shadows.** The sun is lower and lights from the side, so there's more contrast. Shadows near the player are crisp and stay steady when you move.
- **Night.** Nearby lamps now cast warm pools of light, and the water reflects them. The stars twinkle and the clouds are lit by the moon.
- **Water.** Waves have more motion, colours shift with depth, the sun glints on the surface, and small foam rings sit around the dock posts.
- **Close-up detail.** Rock and cliff faces get layered colour, and glass reflects the sky. Beaches by every dock have driftwood, pebbles and grass tufts. Moored boats are tied to the dock with bow and stern ropes.
- **Movement.** Walking is 4.8 m/s (jogging 8.4). The boat cruises at 18 m/s (boost 27) with quicker acceleration and more responsive steering.
- **Boat transitions.** One pilot model now sits on the moving, rocking helm seat, so nothing pops.
  - Boarding: step to the edge, hop in, settle, sit down, and the boat dips.
  - Leaving: the boat glides alongside, the pilot stands, steps across, and the camera turns toward land.
- **Smoother camera.** The camera's target point is smoothed and its settings blend between walking and boating. The camera spring is sub-stepped, so it stays stable when frames are slow.
- **Jitter fix.** The pilot, boats, wake and foam were drawn from the previous frame's position, so they trailed the camera by one frame. They now update after the simulation and just before the frame is drawn.
- **Checks.** All 35 unit tests pass and the type check is clean. I also filmed boarding and leaving the boat frame by frame and ran the full land → walk → sail → fly loop.

## Audio pass (September 29, 2026)

This is a new centralized audio system, measured in headless Chromium with the built-in recorder.

- **Loudness by mode** (integrated LUFS, full mix, before the final +1.9 dB master trim):

  | Mode | LUFS |
  | --- | --- |
  | Menu (music) | -28.5 |
  | Walking | -25 to -23.6 |
  | Parked idle | -26 |
  | Takeoff and cruise | -21 |
  | Full throttle with boost | -19 |
  | Boat idle | -24.6 |
  | Boat cruise | -21.5 |
  | Boat with boost | -20 |

  Peaks stay at or below -8 dBFS, with a limiter as a safety net. The music on its own (mid-song) measures about -26 LUFS: it sits under walking ambience and about 5 dB under the engines, then ducks about 4 dB further while they run.
- **Frequency balance:** the engines were moved up into the 50 to 120 Hz range with harmonics, so they carry on laptop speakers. The first draft sat around 30 Hz. The boat mix gives the water about 30% of the energy above 400 Hz.
- **Transitions:** cruise to landing to parked, exiting the plane, boarding the boat, pause, and mute/unmute. Envelopes show no steps beyond normal musical and ambient variation (at most about 6 dB between adjacent 100 ms windows).
- **Music loop:** jumping to 12 s before the end and recording 16 s shows the handover. The level never falls below -41 dBFS (the song's own fade), so there is no gap. Only one music element plays outside the handover.
- **Mute:** the music position continues after unmute rather than restarting, and the audio context suspends while muted.
- **Live 3D site:** audio starts on the first click (takeoff), stays through mute/unmute, night and pause, and the console shows no errors.

## Save system (September 29, 2026)

- **Unit tests:** `tests/save.test.mjs` has 10 tests. They cover:
  - defaults for a fresh visitor
  - debounced writes and reload
  - flush when the page is hidden
  - field-by-field recovery from corrupted or hostile data
  - storage that throws or is missing
  - migrating the old `rn-sound` preference
  - merging discoveries across tabs
  - never overwriting data from a newer site version
  - no-op updates

  Total across all test files: 45 passing.
- **Browser (fresh, then refresh):**
  - A first visit writes nothing.
  - I set night and sound off, discovered the cove, took boat 0 from the home marina to the project pier and went ashore. The save held all of it.
  - After a refresh: night was back, sound was off, boat 0 was moored at the project pier with no double-booked moorings, the radar showed "1 secrets found", and the session started with the same takeoff flow as before.
  - A corrupted save fell back to defaults, and the site booted normally.
  - With storage blocked, the site booted, toggled day/night and flew.
  - No console errors in any of these.

## Multiplayer presence (September 30, 2026)

Tested against the relay running locally (`npm run party:dev`), with separate browser profiles so each page has its own save.

- `node tests/party.live.mjs`: all 17 server checks pass, including the new parked-aircraft fields (kept while on foot, dropped while flying).
- Two real pages in the same room:
  - Before take-off, the second page's header peeks at the count ("1 EXPLORER IN THE AIR").
  - Once both fly, both headers read "2 EXPLORERS ONLINE". Each got its own callsign (for example KITE-78 and WREN-63), saved and shown in its HUD.
  - The first player's plane renders in the second page's view with a callsign tag over it.
- Two scripted explorers added over a raw WebSocket:
  - One on foot, drawn with a blue jacket beside their parked blue aircraft.
  - One at the helm of a runabout.
  - The header read "4 EXPLORERS ONLINE" and the radar showed their dots.
- Closing a page removed that explorer and their tag within a second; the header went back to "FLYING SOLO RIGHT NOW".
- `?net=off` never connects. An unreachable server leaves the status offline, the game flies normally, the header stays "PERSONAL AIRSPACE / EST. 2026", and there are no page errors.
- `npm test` (45 tests) and `tsc` pass. Portfolio mode and the boarding screen never open a WebSocket.

Not verified from here: the live relay at `rami-world.raminairatt.workers.dev`, since that test environment couldn't reach workers.dev. The same code runs locally under wrangler.

## Pilot settings (September 30, 2026)

- `npm test`: 51 tests pass, including 6 new ones for callsign rules. Those cover normalising as you type and good and bad names (leetspeak included). They also check that every generated default passes both the panel and the save, and that the colour presets are valid and start with the default.
- `node tests/party.live.mjs`: 20 checks pass, including three new ones. A second hello renames the same player for everyone. The relay refuses the same names as the panel. Nobody can take RN2028.
- Panel (headless Chromium):
  - It opens from the footer pill with the callsign field focused and selected.
  - `sh1t` shows "Other explorers will see this. Try another."
  - Escape closes it without saving, and Save writes `SKY-PIRATE-7` in sky blue.
  - After a refresh, the footer pill and boarding pass still show SKY-PIRATE-7.
  - No console errors.
- Two browsers plus a third visitor, in the same room against the local relay:
  - A set SKY-PIRATE in plum before take-off. B saw that name, the tag, the tag dot, and 28 plum materials on A's plane.
  - A opened the panel mid-flight: the flight held still, and typing W didn't reach the game.
  - A renamed to NIGHT-OWL in sky blue and saved. The flight resumed, and A's HUD showed NIGHT-OWL.
  - B updated live on the same player object with no rejoin: no plum materials left, 28 sky blue, still 2 online.
  - A refreshed: still NIGHT-OWL in sky blue. After A took off again, B saw the saved identity.
  - A third visitor who never opened settings got a bird callsign (EGRET-72) and aviation orange.
- Layout checked at 1280 and 780 px wide. The panel sits above the footer pill, and the swatches fit on one row.

### More ways into pilot settings (September 30, 2026)

- The boarding pass FLIGHT field is a button (colour dot, callsign, pencil). It opens the panel with the field focused, and Escape returns focus to the pass.
- The HUD callsign opens the panel mid-flight, and Cancel returns focus to it.
- One-time hint:
  - Flying alone: no hint.
  - When a second explorer joined, the hint appeared on both pages.
  - "Change it" opened settings and cleared the hint.
  - `prefs.callsignTip` was saved, and after a refresh with the other explorer still there, the hint didn't come back.
- `npm test`: 51 pass. The save test now also covers the new pref defaulting to false.
- Headless note: CSS entrance animations stall at 0% in software-rendered Chromium, so screenshots use `animations: 'disabled'`. Real browsers are unaffected.

## Manual landing and visual fixes (September 30, 2026)

The E-to-land assist is gone. Landing, roll-out, taxi and take-off are flown with the same flight model; E only climbs out once stopped.

- **`npm test`: 58 pass.** New `tests/landing.test.mjs` (10 tests) puts the aircraft on short final and flies it with plain inputs:
  - Gentle arrival: smooth, and the wheels stay exactly on the tarmac with no bounce.
  - 2.8 m/s sink: firm. 5.5 m/s: rough (a hop, then it settles with no crash). 12 m/s: crash, which resets to the runway.
  - 0.2 rad bank is fine; 0.45 rad is rough.
  - Space stops a 79 km/h touchdown in under 70 m. Without brakes it rolls at least 1.6 times further.
  - Taxi turns with nose-wheel steering and never reverses or leaves the ground.
  - Both runways: take-off with a pull leaves well before the end, and hands-off take-off only flies off at lift-off speed.
  - The first departure from the spawn still flies itself off in 3 to 7 s.
  - Rolling off the plateau edge is a roll-off, not a crash. Flat grass beside a runway is landable; water and slopes are not.
- Flight tests updated:
  - Idle throttle loses speed and sinks.
  - The airbrake slows the aircraft faster.
  - A nose-up pull at 72 km/h zooms briefly, then drops: no hovering.
- Browser loop (headless, real key events dispatched to the page), with no console errors:
  1. Long final: the RUNWAY AHEAD guide showed speed, height, sink and line-up.
  2. Flare, then touchdown ("Touchdown · Space to brake").
  3. Roll-out with Space ("ROLLING · Hold to brake"), then a stop ("AIRCRAFT STOPPED · E Exit aircraft").
  4. E: on foot. The wheels sit on the runway, with no clipping or hovering.
  5. E again: back in with the engine at idle.
  6. Shift and S: take-off roll, then airborne.
- Camera:
  - On approach and on the ground it steadies and looks further down the runway.
  - The runway guide sits top-centre, so it never covers the aircraft.
  - The stopped aircraft stays visible above the prompt card.
- Multiplayer: a node-simulated landing (the real flight model) was streamed to the local relay while a browser watched from the runway.
  - The remote plane approached, touched down firm (1.6 m/s) and stopped.
  - Its shown height on the ground was exactly the local wheels-on-runway height (7.10), so there's no hover.
  - Throttle now travels in the pose, so remote props idle, taxi and run up.
- Visual fixes (from the user's screenshots):
  - **Night grey-out.** Reproduced by injecting one NaN-writing quad: with the old pipeline the whole view turned the same flat grey with a darker bottom, exactly as reported.
    - Cause: a half vector between light and view is zero when a surface sits exactly in front of the moon. `normalize(0)` is NaN on Windows/ANGLE, and bloom smeared that one pixel across the screen.
    - Fix: safe half vectors in three's lighting chunks, our stylised shading and the ocean. The bloom input and the grade now drop NaN/Inf by checking the float bits.
    - Same test afterwards: 552 NaN pixels (the quad itself) instead of 419,400.
  - **Hill overhanging the beach, and grass floating over the water.** Hills now rise from the island surface underneath (plateau, beach or seabed) instead of a fixed plateau-height rim; 16 of 17 hills overhung somewhere. Dome meshes are finer so grass and trees sit on them. Low slopes take sand colour.
  - **Night lamp reflections** on the water were soft-capped: a lamp right over the water used to bloom into a white-hot blob.
  - **Aircraft gear:** it sat about 0.45 m into the runway. The gear drop was corrected and the nose leg lengthened so both wheels touch.

### Reverse on the ground (September 30, 2026)

- `npm test`: 61 pass. Two new tests:
  - Q held from above idle stops at the idle detent. Release and press again, and it goes into reverse.
  - It backs up at taxi pace (under 5 m/s) with mirrored steering. Space holds it and Shift drives it forward.
  - There's never any reverse in the air.
- Browser, with real key events: Q from idle went into reverse ("REVERSING 10 km/h", "THROTTLE REV 100 %", status "Reversing"), the aircraft rolled backwards along the runway, and Space brought it to a stop.

## Living world: weather, world events, islanders (October 1, 2026)

### Automated checks

- 71 Node tests pass (`npm test`), including 6 for the world schedule (`tests/schedule.test.mjs`: the same sky however often or late it's advanced, mostly clear weather with rare storms, events 8 to 20 minutes apart, rain only after overcast, late joins, whale spots in open water) and 4 for the islanders (`tests/npcs.test.mjs`: every step of every route on open ground, clear of water, buildings, trees, runways and props; one door each; schedules continuous and pure; night, rain and storm thin the crowd but never empty it).
- `tsc` passes for the site and for the relay. The build passes.
- Relay live test (`node tests/party.live.mjs` against `wrangler dev`): all earlier checks plus the welcome carries the server clock and the room's sky, everyone in a room gets the same sky, forcing is ignored outside `dev-…` rooms, forced weather and events reach everyone in a dev room with the same event id and parameters, a late joiner gets the running event with its start time, unknown weather and events are ignored, and the counter endpoint shares the sky.

### Multiple browsers (headless Chromium, local relay, `dev-…` room)

- Two browsers joined the same room and held identical schedules.
- Fog forced from A reached B (and came back to A through the relay). A cargo flight forced from B started on A with the same id and parameters, the world-event note showed, and the two browsers placed the cargo plane within 0.03 m of each other at the same timestamp.
- A third browser that took off 61 s into a whale sighting got the same event, 61.4 s in on both. Its "Whale sighting near Lighthouse Point" note was confirmed separately (a server sky with an event 61 s old produces the note); in the three-browser run software rendering was too slow to catch the note before it faded.

### Visual checks

- Every weather type by day and at night from the approach to home base. Rain streaks render, slant with the wind and stay light; fog brings the lighthouse beam on; storms darken, flash and roll the sea.
- Cargo plane by day and night (nav lights and strobe), whale surfacing, aurora (from the ground and from the sea, with the reflection), emergency beacon at night.
- Islanders close up in every pose: marshalling with wands, inspecting, crouching with a wrench, carrying and loading a crate, checking ropes, fishing, chatting, sitting on a bench, sitting on the pier edge with legs over the water. At night only the ramp agent, the keeper and the pier sitter stay out; in rain the fisherman, dock hand, traveller, pier sitter and three of the students head in; in a storm only the ramp agent and keeper remain.

### Found and fixed while testing

- Rain was invisible: the streak's sideways direction collapsed (at least on software WebGL). The streak is now built in view space.
- The sky dome had been getting its own copy of each uniform, so cloud cover, lightning, the moon side of the sky and the cirrus drift never reached it. Every value is now pushed through each frame. Night skies look slightly different as a result (the moonlit cirrus is now tinted as designed).
- The aurora tinted distant land through the fog colour; fog now leaves it out.
- The two chatting students drifted out of step; paired islanders now share a clock offset.

### Limits

Software rendering runs at a few frames per second, so real frame rate wasn't measured. The cast adds about 17 draw calls and the events about 6 more. Sound for rain, thunder, the cargo drone, the siren and the whale's blow was checked for errors, not on speakers.

## Update log (October 1, 2026)

- `npm test`: 75 tests pass, including 4 new ones (releases well formed and newest first, version comparison, CHANGELOG.md matches the source, the saved version is validated).
- Browser (headless Chromium):
  - A first-time visitor gets the current version recorded on arrival and no dot. The footer shows V0.10.0.
  - A returning visitor whose save predates the log gets the dot. The panel lists all 12 releases with only 0.10.0 open and tagged NEW, focus on the close button, and the flight paused.
  - Escape closes it and returns focus to the footer button. The dot clears, `seenVersion` is saved as 0.10.0, and it stays cleared after a refresh.
  - No page errors. The footer fits at 1200 px wide (the version text hides below 1440 px, the dot stays).

## Racing (October 1, 2026)

### Automated checks

- `npm test`: 94 tests pass, 19 of them new in `tests/race.test.mjs`:
  - Every course is raceable. Legs clear terrain and every building and tall tree, boat legs stay in open water clear of piers and rocks, turns suit the difficulty and the plane's real turning circle, and every grid slot's run-up is clear.
  - Gate crossing: through the middle counts, past the edge is a miss, backwards is the wrong way, and a teleport is never a crossing.
  - A perfect run through every course finishes with exact times (path length over speed). Checkpoint times are interpolated inside the frame. Skipping a gate never counts, and going back through it continues the run.
  - Records, achievements, sanitising hostile data, two-tab merging, the save v1 → v2 migration (everything kept), and ghosts (steady 10 Hz sampling through uneven frames, under 12 KB a minute, replayed within 15 cm, capped storage, a broken store tolerated).
  - The relay's rules: lobbies, the shared start, finish order, DNFs, timeouts, out-of-order and impossible times, and the leaderboard.
- `npm run race:check`: all 8 courses clear.
- `tsc` passes for the site and the relay.
- Relay live test (`node tests/party.live.mjs` against `wrangler dev`): all earlier checks pass, plus:
  - A new lobby is seen by the room, a second racer joins it, and both readying up gives one start time about 6 s ahead.
  - A late joiner hears about the race and can't join it mid-race. No checkpoint counts before GO.
  - Two racers finish in time order, the faster run is verified and written to the global board, and `?board=reef` serves it (an unknown course is a 404).
  - An impossible solo time is unverified and unranked, and solo runs are never broadcast.
  - A disconnect mid-race is a DNF while the race goes on, the last racer leaving ends it, and the `_records` instance refuses to be a room.

### In the game (headless Chromium on the real GPU, `?debug&fixedstep`)

An in-page bot raced with real key presses (A/D to bank, W/S for pitch, Shift/Q for throttle; W/A/D/S at the helm), aiming at a lead point in front of each gate and going round again when it missed. `qa/headless/race-course.mjs <id>` runs one course; `qa/headless/race-solo.mjs` and `race-mp.mjs` run the flows below.

- **Every course completed by the bot:**

  | Course | Time | Misses |
  | --- | --- | --- |
  | Coastline Run | 38.5 s | 0 |
  | Lighthouse Circuit | 79.6 s | 1 |
  | Island Hop | 86.3 s | 2 |
  | Low Altitude Dash (hard) | 300 to 346 s | 6 |
  | Marina Loop | 49.0 s | 0 |
  | Channel Run | 29.7 s | 0 |
  | Reef Slalom | 33.6 s | 0 |
  | Lighthouse Buoys | 42.4 s | 0 |

  The bot is a careful, slow pilot; these are proofs of completion, not target times.
- **Solo flow:**
  - Flying near the Coastline start ring shows AIR RACE · COASTLINE RUN, and E opens the menu on that course.
  - The countdown rolls the plane in on the rail and GO happens on the line (0.0 to 1.2 m away).
  - The HUD shows course, gate count and a running clock. The finish is a first time and a clean run, with PB, 7 splits, achievements and the ghost saved.
  - Retry goes through RETRYING into a new countdown, with the ghost alongside and the delta live. The second run is compared with the first.
  - Skipping a gate shows MISSED CHECKPOINT, the marker turns to RETURN TO GATE, and flying back through it continues.
  - Escape shows the race pause card, and Cancel returns to free flight with the HUD and flags cleared.
  - Reef Slalom at night is held on the grid until GO and finishes with Captain and Night owl.
  - The Lighthouse Circuit in live weather has the wind on, through fog and rain into lap 2.
  - PBs and ghosts survive a reload. No page errors.
- **Multiplayer flow (two browsers, then a third, local relay):**
  - B gets an invite when A opens a lobby and joins from it. The lobby lists both with their ready state.
  - Both ready up: one start time from the relay, different grid slots, and the two clocks agree to within 0.01 to 0.06 s.
  - Live standings and the POSITION readout update during the race. Both browsers agree on the finishing order (56.59 s vs 66.80 s), and stats count the race.
  - In a second race, a third browser that arrived mid-race sees RACE IN PROGRESS and watches the standings.
  - B closes their browser mid-race and becomes a DNF. A finishes and wins without waiting, and verified times reach the global board.
  - No page errors.

### Found and fixed while testing

- On Windows the dev build broke: `Npcs.tsx` / `npcs.js` and `Events.tsx` / `events.ts` are the same file names on a case-insensitive disk, so Vite and `tsc` could pick the wrong one. The pure modules are now `islanders.js` and `eventPoses.ts`. Production (built on Linux) was never affected.
- Gate pools were built in two `useMemo`s, and React StrictMode's double run re-parented the gates onto the copy it threw away, so no gate was drawn. Each pool and its root are now one memo.
- Buoy flags set `needsUpdate` every frame (a shader rebuild per buoy per frame). They now only rebuild when the flag switches between chequered and plain.
- Too tight to fly well: the course check assumed a 62 m turning circle while the plane really needs about 80 m at race speed. The rule is now 78 m. Coastline Run's last turns were smoothed, Lighthouse Circuit was rebuilt as a wider eight-gate loop (bot time 189 s down to 80 s), and Low Altitude Dash was widened.
- Grid run-ups clipped the airfield tower, the hangar, trees and the sea stacks for some multiplayer slots; three starts moved and the run-up is checked for every slot.
- Multiplayer boat races were cancelled during the countdown: the race starts 6 s before GO but you are only moved onto the boat at 4 s, and in between the "you left your vehicle" check saw you still in the plane. That check now starts once you are on the grid.
- The landing guide popped up under the FINISHED banner when a course ends over a runway; it now waits for the results. Race standings moved below the discovery and world-event notes.
- Results card: it was squeezed between the HUD and the radar and clipped its stats. It now sits in the open left column.
- A dead heat showed a red "-0.00"; it's a neutral "0.00" now.
- The buoy glow bloomed into a white pool on the water at night; softened.

### Limits

- Headless Chromium on Windows defaults to software WebGL (about 1 fps for this scene), so the QA helper launches it with `--use-angle=d3d11`. On this machine's Intel Iris Xe the game ran at 21 to 32 fps headless, with about the same during a race countdown.
- Sounds were checked for errors, not on speakers.
- Mobile isn't covered: the 3D world (and racing) only runs at 760 px and wider; narrower screens get the portfolio as before.

## Mini missions (October 4, 2026)

### Automated checks

- `npm test`: 105 tests pass, 11 of them new in `tests/missions.test.mjs`:
  - Places and jetties: every pick-up and hand-over spot is open ground with its dock and strip nearby, passengers wait on decks a boat can come alongside, and the courier and dispatcher work their boards.
  - Strips: every island's grass strip has a clear 6% approach one way or the other, and a real flight-model touchdown at 22 m/s stops on it without hitting anything.
  - Jobs: well formed, sensible lengths, one passenger per jetty, no dashes.
  - Offers: 3 or 4, deterministic, a mix, never two at one spot, every job comes up. Storm or beacon brings the battery, night the radio run, the cargo flight its overflow, and there are no tourist rides in a storm.
  - The state machine: delivery, fragile, urgent, cancel, a passenger left behind.
  - Records, achievements and badges; sanitising and cross-tab merging; the v2 → v3 save migration.
- `tsc` passes for the site and the relay; the build passes.
- Relay live test (`node tests/party.live.mjs` against `wrangler dev`): every earlier check passes, plus mission cargo and passenger travel with the pose and are clamped. A race was re-run end to end as a regression (Channel Run, 29.67 s, no misses).

### In the game (headless Chromium on the GPU, `qa/headless/missions.mjs`, 44 checks)

A navigation bot walked (camera-relative W/A/S/D) and sailed (W/A/D/S) with real key presses.

- **Package delivery:**
  - Climbed out on the runway (Airport Dispatch discovered) and walked to the board: AIRPORT DISPATCH · E See jobs.
  - Took the University course packs from the panel. The tracker showed, and at the parcel: PARCEL · E Pick up (in your arms).
  - Walked round the tail to the door and boarded (the parcel rides in the aircraft), then a real take-off with it strapped in.
  - The cross-island flight itself was simulated by setting the aircraft down on the University grass strip (that every strip is landable is proven by the node test above).
  - Climbed out with the parcel, someone was waiting at the boathouse, E Hand it over: Mission complete, recorded, First delivery.
- **Lighthouse supply run:**
  - Marina Dispatch discovered. Took the supply run, picked up the crate and boarded a boat at the marina (the crate rides on the deck).
  - Sailed to the lighthouse landing and went ashore (the crate comes too).
  - The keeper waited outside the cottage. E Hand it over · LIGHTHOUSE KEEPER: complete.
- **Passenger:**
  - Took Nora's ride and sailed to Quiet cove jetty: NORA · E Let Nora aboard.
  - She walked out along the deck, hopped in and sat on the rear bench. A race wouldn't start with her aboard ("Drop Nora off first").
  - Sailed to the marina, E Let Nora off: Passenger delivered. She walked ashore, waved and went home.
- **Edge cases:**
  - Cancel with cargo clears the job, cargo, tracker and marker.
  - A fragile lamp plus a crash landing gives a gentle "Mission ended".
  - A reload keeps the job and the parcel.
  - During a race the tracker steps aside with the cargo still aboard, and comes back after.
  - Storm brings the emergency battery; night brings the radio run.
  - The Jobs log shows recent jobs, numbers and badges. No page errors.
- **Two browsers (`qa/headless/missions-mp.mjs`, local relay):** the same jobs on both boards, the job stays A's, B receives A's parcel with A's position, and it disappears when A cancels.

### Found and fixed while testing

- The waiting-parcel pool had the same StrictMode two-memo trap as the race gates; one memo now.
- A board prompt radius of 4.4 m was easy to stand just outside of; it's 5.2 m now.
- The lighthouse grass strip first chosen had a blocked approach both ways (the lighthouse and the 54 m mast); it moved, with a clear approach from the east.
- Two jobs could be offered from the same spot (the prompt would pick one); never now.
- Storm jobs waited for the storm to be half rolled in; they now go up as soon as it's coming.
- The race toast stack held three, so "Mission complete" was pushed out by the achievements after it; it holds four.
- During a passenger's hop aboard the prompt offered "Go ashore"; it now says they're climbing aboard.
- The parcel in your arms was hidden behind the pilot from the follow camera; it's carried a little higher and wider.
- A latent flake in the ghost store (two ghosts saved in the same millisecond) is fixed with a save counter.

### Limits

- The flight leg of the package job was simulated in the browser run (landing on the strip is covered by the node test with the real flight model).
- The passenger in another explorer's boat was checked in data, not in a screenshot.
- Sounds were checked for errors, not on speakers.

## Professional portfolio overhaul, 0.13.0 (December 15, 2026)

Branch `feat/portfolio-v2`. Windows 11, Intel Iris Xe (headless Chromium on the real GPU via `--use-angle=d3d11` unless noted), Vite dev server.

### Automated checks

- `npm test`: 132 Node tests pass. New: `tests/content.test.mjs` (HBA degree, no science degree or grades anywhere a visitor can read, no dashes, links written only in `content.js`, the resume file is a real PDF, Meridian's 64 paired values give 46 wins, 18 losses and a mean of CAD 18.37, every screenshot and gameplay file exists, page metadata and Person JSON-LD), `tests/device.test.mjs` (the view choice for every device tier, deep links, software renderer detection, the probe never throws, the shell's save peek agrees with the real save store) and `tests/exhibits.test.mjs` (the stands sit on flat open ground, clear of buildings, the grass strip corridor, runways, docks, mission spots, race boards and gates, and no islander walks through them).
- `npx tsc --noEmit -p .` and `-p party`: clean. `npm run build`: passes. `npm run race:check`: all legs clear.
- Bundle: before, a portfolio visitor downloaded the entry (222.5 KB gzip) plus the preloaded three.js chunk (181.4 KB gzip), about 403 KB of JavaScript. Now the entry is 88.9 KB gzip and nothing else is preloaded; the world (WorldApp 111.3 KB, Scene 70.1 KB, three.js 181.4 KB, gzip) only downloads when a visitor heads for it. CSS is 17.1 KB gzip.

### Routes and fallbacks (`qa/headless/routes.mjs`, 63 checks, all pass)

- Capable desktop: opens the world; the boarding pass offers the portfolio; there and back; take off, open the portfolio from the header and come back to the same flight (no second boarding pass).
- Reduced motion (`reducedMotion: 'reduce'`): portfolio first with a note and Explore the interactive world; launching works and is remembered after a reload.
- Touch-only tablet (1024 px, `isMobile`, `hasTouch`): portfolio first, world one tap away.
- SwiftShader (`--use-angle=swiftshader`): portfolio first with the offer; `?world` opens the world anyway.
- No WebGL (`--disable-3d-apis`) and a 390 px window: portfolio, no launch button, no banner; the desktop sidebar says why.
- Deep links `#contact`, `#project-tracker`, `#gameplay`, `#portfolio`: the right section, scrolled to the anchor, and no world chunk downloaded.
- World chunk download aborted: portfolio with "unavailable right now" and Try the world again.
- three.js delayed 26 s: the loader offers the portfolio while it waits.
- `WEBGL_lose_context.loseContext()`: lands on the portfolio; Try the world again brings the world back.
- No unexpected page errors in any of them (React's own console report of the aborted chunk is the expected one).

### Portfolio at eight viewports in three engines (`qa/headless/portfolio-sweep.mjs`, 480 checks, all pass)

1920x1080, 1440x900, 1366x768, 1024x768, 768x1024, 390x844, 375x812, 320x568, in Playwright's Chromium, Firefox and WebKit, every section: no horizontal overflow, WCAG AA text contrast (computed per text element against its real background), images loaded, no page errors; at 1024 px and up the first Tab reaches the skip link (WebKit: the first button, see limits) and every focused element shows a focus style.

### Gameplay capture (`qa/headless/capture-gameplay.mjs`)

Nine scenes recorded with real key presses and no page errors: overview, take-off, a Coastline Run race flown by the QA bot, the approach to University island, a manual landing (touchdown, wheel brakes), a supply crate picked up on foot and taken out by boat, the project exhibition (walk up, prompt, panel), a storm and a night flight under the aurora. Reel: 30.3 s, VP9, 6.7 MB, no audio, with its duration written by `scripts/webm-duration.mjs`; in the page it plays muted, reports 30.33 s and seeks.

### Regressions (existing game QA, real GPU)

- `qa/headless/missions.mjs`: 44 checks, all pass (all three job types end to end and the edge cases), no page errors.
- `qa/headless/race-solo.mjs`: 29 checks, all pass, no page errors.
- The first attempt of both failed during start-up (one could not read the walker yet, the other timed out) while other headless runs had just finished; both passed in full when run again on their own. Worth watching if it recurs.

### Found and fixed while testing

- Deep links scrolled correctly, but after a deep-link load the next section change did not move focus; and React's development double effect moved focus to the heading on load. Focus now moves only on a real section change.
- Pressing play on the reel removed the focused button and dropped focus to the page; focus now moves to the player.
- The exhibit prompt radius (4.6 m) made visitors walk almost onto the plinth: 5.5 m now.
- The stands' panels bloomed to white at night: their night glow is a fifth of what it was.
- The analytics sculpture stood between the arrival path and the stands and had no collider, so walkers passed through it. It is solid now, and the stands moved north into the courtyard behind it, in clear view.
- Twelve small labels (section codes, dates, numbers, the music toggle, the wordmark tagline) were 2.6 to 4.2:1; all are 4.5:1 or better now. The Archipelago accent is darker for the same reason.
- On phones a banner saying the world is unavailable sat on top of every section with nothing to choose; it only appears now when it offers the world or explains a failure.
- The save test for an immediate flush wrote the default value, so nothing was written once music became opt in; it now writes the opposite of the default.

### Limits (not verified here)

- Real Safari, iOS and Android devices: only Playwright's WebKit engine on Windows was run, and only on the portfolio. Its Tab key skips links (Safari's default) and Option+Tab is not mapped there, so link order was verified in Chromium and Firefox only.
- The 3D world was exercised in Chromium only (on this GPU and SwiftShader). Firefox and WebKit were not run against the world.
- No Lighthouse run, and no frame-rate benchmark: the debug counter read about 55 FPS during the 1280x720 capture on this laptop, which is an observation, not a measurement across devices.
- The Vercel redirect from the old resume URL, the deployed metadata and the social preview cards were not checked on a deployment (nothing was deployed). The multiplayer relay did not change and was not re-run.

## Production checks after deploy (December 15, 2026)

- The live `index.html` and asset hashes are byte-identical to a local build of the merged commit.
- Site: the title, canonical link and OG image are served. The 2026 resume returns 200, the old resume URL returns 307 to it, the reel, stills and Meridian screens return 200, and `private/` returns 404. No console errors.
- Relay (`wss://rami-world.raminairatt.workers.dev`), 15 checks in throwaway `qa-` and `dev-qa-` rooms, all pass:
  - welcome with the server clock and sky, name sanitising, the same sky for everyone;
  - pose relay with mission cargo and passengers, force refused outside dev rooms, a forced event shared in a dev room;
  - race lobby to a shared start time (left before GO, so nothing was posted to the global boards);
  - the leaderboard and counter endpoints, the unknown-course 404, `_records` refusing connections, leave broadcast.
- `tests/party.live.mjs` was deliberately not run against production, because it posts finishes to the global leaderboard.
- Two headless Chromium browsers (real GPU) on the live site in one throwaway room:
  - both reach the live relay and show "2 explorers online", see each other's callsign and plane, and have the same weather;
  - a leave is seen by the other browser;
  - `#projects` opens the portfolio without a canvas, and every resume link points at the 2026 PDF;
  - no page errors.

## Publication build (December 15, 2026)

- From a clean export and `npm ci`: 132 of 132 unit tests, both type checks, the race check and the build pass, and the build matches the deployed one file for file.
- `portfolio-sweep.mjs`: 480 of 480.
- `routes.mjs`: 62 of 63, on both runs. After a forced context loss, the fallback, Try the world again and the recovered world all pass. The one failure is a page error: three.js throws `Cannot read properties of null (reading 'precision')` while React Three Fiber configures a renderer on the lost context. It did not happen on the dev server earlier the same day. Not fixed yet; listed under known limitations in the README.
