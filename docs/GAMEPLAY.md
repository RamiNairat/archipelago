# Archipelago: the world in detail

The full player and developer guide to the 3D world: islands, controls, flight model, rendering, saving, multiplayer, living world, racing, missions and sound. The [README](../README.md) has the overview.

## The world

A compact archipelago. Five destinations sit on a ring about 345 m from home base, so a hop from home takes roughly 10 seconds at cruise and a hop between neighbours 11 to 12.5 seconds. Small islets, a reef beacon, a sandbar, sea stacks and a mountain ridge sit between them, and six distant peaks beyond the flight boundary give the horizon depth.

| Destination | Story | Landmark |
| --- | --- | --- |
| Home base | About Rami, resume | Runway, terminal, control tower, hangar, apron vehicles |
| University island | University of Toronto Mississauga, HBA expected August 2028 | Clock tower hall, colonnaded wings, library, observatory |
| Project airspace | Meridian, Archipelago, Social Media Analytics Tracker | Stepped data tower, labs, radio telescope, analytics sculpture, and a walk-up exhibition: one stand per project (press E to open it) |
| Career coast | Bell, Averis Compliance, Best Buy, Candēla | Office towers, concourse, elevated tram, cargo quay and crane |
| Engineering hangar | Development, analytics, business skills | Hangar, sawtooth workshops, wind turbines, radio mast, solar |
| Lighthouse point | Email, LinkedIn, resume | Lighthouse with a night beam, radio mast, signal station |

Ambient life: gull flocks along coastlines, a sailboat, a motorboat, a ferry, a tram, turning turbines, blinking obstruction lights and a distant airliner. Five hidden discoveries reward detours (a forgotten runway, a campfire, a shipwreck, a whale and something unscheduled). They only appear on the radar once found.

Click a world label to read immediately. Choose a destination from **Flight plan** or the radar for autopilot; on arrival the aircraft settles into hold. Press **E** near a destination: hold engages, the camera orbits the island's landmark and the panel opens. Closing it releases the hold and flight resumes.

## Controls

| Input | Action |
| --- | --- |
| A / D or Left / Right | Bank and turn (on the ground: steer the nose wheel) |
| W / S or Up / Down | Nose down / nose up (S also flares and rotates for take-off) |
| Shift (or R) / Q (or F) | Throttle up / down. Hold to change it gradually; it stays where you leave it, from idle (0%) to full |
| Space | Brake: airbrake in the air, wheel brakes on the ground |
| Q at idle (on the ground) | Reverse. Holding Q stops at idle; release it and press Q again to pull past idle into reverse. It's taxi-paced (about 10 km/h), steering is mirrored like reversing a car, Space holds it, and Shift drives forward again. There's no reverse in the air. |
| E | Explore a nearby destination; once stopped on the ground, climb out |
| H | Hold in the air (bleed speed, level off, keep altitude) / resume |
| P | Pause |
| Escape | Close a destination panel; otherwise pause and dismiss menus |
| Radar or flight-plan destination | Autopilot |

Ctrl is deliberately not bound: Ctrl + W closes the browser tab and cannot be intercepted.

### Landing (manual), walking and boating

Landing is flown by the player; nothing lands the aircraft for you. Fly toward a runway (home base or the forgotten runway) and a small **RUNWAY AHEAD** guide appears at the top of the screen: distance to the threshold, height, airspeed against the approach band (68 to 90 km/h), sink rate and how far you are off the centreline, with one tip at a time. It never touches the controls.

1. **Slow down:** Q eases the throttle back (Space adds airbrake). Around 25 to 35% throttle holds a gentle descent at approach speed.
2. **Line up and descend:** steer onto the centreline and let it sink.
3. **Flare:** a touch of S just above the tarmac slows the descent.
4. **Touch down:** the wheels meeting the runway (or flat grass beside it) are judged on sink rate, bank, pitch and speed:
   - **Smooth / touchdown:** the struts compress, a tyre chirp, the camera dips, and it keeps rolling.
   - **Rough:** a small bounce and light controls for a moment.
   - **Truly hard:** the aircraft is put back, stopped, on the nearest runway.
5. **Roll out:** lift fades, the nose wheel steers, hold Space to brake.
6. **Stop:** **AIRCRAFT STOPPED · E Exit aircraft**. E only climbs out once you have actually stopped with room to step down.

Taking off is flown too: throttle up with Shift and pull back with S above rotation speed (about 83 km/h). With no pull, it only flies itself off once the wings carry the weight, so the very first departure from the boarding screen still just works. Water, cliffs, hillsides and buildings keep their own recovery behaviour; rolling off the edge of a plateau counts as leaving the ground, not as a landing.

| Mode | Input | Action |
| --- | --- | --- |
| Stopped in the aircraft | E | Climb out |
| Stopped in the aircraft | Shift | Throttle up to taxi or take off |
| Stopped in the aircraft | Q (at idle) | Reverse out of a tight spot |
| On foot | W A S D / arrows | Walk, relative to the camera |
| On foot | Shift | Jog |
| On foot | E | Board the plane (engine at idle, brakes off), board a boat, explore a building, ring the cove bell |
| On foot / boat | Drag, mouse wheel | Orbit and zoom the camera (it drifts back behind you) |
| Boat | W / S | Throttle / brake, then reverse |
| Boat | A / D | Steer (needs way on, like a real boat) |
| Boat | Shift | Boost |
| Boat | Space | Horn |
| Boat | E | Go ashore (only alongside a dock, and only when slow) |
| Any | Escape | Menu with **Return to aircraft** (no reload; a boat left at sea returns to its home dock) |

Every pier is a dock. Three runabouts wait at the home marina, the project pier and the lighthouse landing. Some secrets can only be found by boat (floating bottles) or on foot (Lighthouse Cove, a tiny islet with a jetty and a bell). Undiscovered secrets never show on the radar.

The whole layer is one explicit state machine in `src/traversal/traversal.ts`: `flying → exitingPlane → onFoot → enteringBoat → boating → exitingBoat → onFoot → enteringPlane → flying`. While `flying` the flight model runs all the time, in the air and on the wheels (approach, touchdown, roll-out, taxi and take-off are all the same mode). The aircraft's state is never touched while you are away from it. Hand-offs are short animated transitions with a camera cross-fade, and a long jump (Return to aircraft) dips to the page colour instead of flying the camera through islands.

The flight model is arcade, not simulation, and runs in game-loop phases (after Bruno Simon's folio-2025): input becomes normalised intent; pre-physics springs the bank and pitch toward their targets and derives a coordinated turn rate from the bank (or nose-wheel steering on the ground); physics integrates airspeed (thrust, drag, airbrake, climb/dive gravity, turn drag, rolling resistance and wheel brakes) and a sink rate from speed-squared lift; contact judges touchdowns and keeps the wheels on the ground; post-physics derives telemetry. Control authority fades at low airspeed, so the nose can't be hauled up to hover. Runways and the landing thresholds live in `src/aircraft/flight.js` and `src/config.js` (`FLIGHT.touch*`, `approachSpeed`, `airbrake`, `wheelBrake`, `rolling`). The aircraft always flies along its nose; below lift speed it sinks gently, and near stall the nose drops. Releasing A/D rolls the wings level and releasing W/S eases the nose back to neutral. A full 360° at max bank takes about 12 seconds. Collisions use simplified box colliders with swept tests: contact bleeds speed, kicks the camera's roll and starts an assisted climb-out on a clear heading. Hold bleeds speed, levels the wings and keeps altitude; resuming gives a little way on and a short lift assist so the aircraft never drops.

The chase camera is its own system: a critically damped spring follows a point behind a lagged heading, the look point leads the nose, distance and FOV grow with airspeed, the horizon leans a little into turns, and it shortens itself when geometry is in the way. Low and slow on approach, and on the wheels, it steadies: less lag, less lean, and a look point further down the runway. Touchdown dips it with the aircraft. Wingtip vapour trails appear in hard turns, steep pulls and at high speed.

## Look and lighting

This pass takes heavy inspiration from Bruno Simon's folio-2025: a saturated yellow-green palette, lavender-purple tinted shadows, a screen-space radial fog gradient (cyan centre, lavender edges) that doubles as the sky, a wind-blown grass field on every island, leaf-card tree canopies (including pink cherry trees on the campus and a few autumn trees), smooth-shaded ground, and speed lines at high speed. All standard materials share one stylised lighting model (`src/world/shading.ts`): a soft core shadow from N·L, drop shadows merged into the same cool tinted shadow colour (no black shade), a warm bounce on down-facing surfaces near the ground, and fog that fades into the actual sky gradient with extra sea-level haze. Tone mapping is off, so palette colours are what you see. Day and night are two presets blended together (`Lighting.tsx`). The ocean receives the same tinted drop shadows, takes its colour from depth (a baked shoreline distance field) and draws stepped shoreline ripples. Tree canopies use soft outward normals, a light gradient and wind sway.

### Atmosphere pass (shader-pack feel, same art style)

- **Render pipeline** (`src/world/Post.tsx`): the scene renders into a 4x multisampled half-float target, then a quarter-resolution bloom picks up only genuinely bright things (lamps, beacons, sun glints, the sun disc), then one grading pass handles:
  - a soft highlight shoulder
  - warm-light / cool-shade split toning
  - contrast and saturation
  - a gentle vignette
  - dithering against banding

  If a machine can't hold about 45 fps, the pixel ratio drops to 1 once. `?nopost` renders without it.
- **Sky** (`Lighting.tsx`, `SKY_GLSL` in `shading.ts`): one sky function is shared by the sky dome, the fog and the water reflections, so land always dissolves into exactly the sky behind it. It has:
  - mint horizon haze to a lavender-blue zenith
  - a warm sun glow and disc
  - high cirrus
  - hashed twinkling stars and a faint milky band at night
- **Light:**
  - A lower, side-on sun gives longer, more sculptural shadows.
  - Shade gets a sky-fill tint, structures get contact darkening where they meet the ground, and there's a soft rim light.
  - Windows and glass reflect the sky and glint. Built surfaces have a subtle world-space grain.
  - Leaves and grass tips glow when backlit.
  - Terrain gets close-up colour breakup, earthy cliff faces on steep slopes, and wet sand at the waterline.
- **Shadows:** coverage tightens around a walker or boat for crisp close-up shadows. The light is snapped to whole shadow-map texels so edges never crawl.
- **Night:** the 12 lamps nearest the camera cast warm light pools on the ground, the grass and the buildings, and shimmering reflections on the water.
- **Water:**
  - travelling wave trains with distance-faded detail (no shimmer)
  - depth colours from turquoise shallows with a sandy glow to deep blue
  - light through wave crests
  - sky and sun reflections with sparkles
  - foam collars and rings around dock piles

## Saving

Progress is saved locally in the browser (`src/save/`), with no accounts. The save itself never goes over the network; only your callsign and plane colour are shared with other explorers while you fly. The saved data is a small versioned JSON record under the `localStorage` key `rn-world-save`:

- **Callsign:** a friendly default (for example `HERON-17`) the first time you reach the 3D world, or whatever you pick in pilot settings. It's shown on the boarding pass, the footer, the HUD and over your head for others. `RN2028` in the save means "not chosen yet"; it's the house flight number, so nobody can pick it.
- **Plane accent colour:** default aviation orange, or any colour picked in pilot settings.
- **Discovered secrets**
- **Where each boat is moored.** A boat left out at sea counts as still at the dock it left from.
- **Sound and day/night preferences**, whether the one-time callsign hint has been shown, and whether you chose to launch the world on a device that opens the portfolio first (`prefs.world`). Music is off until you turn it on.

How it behaves:

- It's read once at startup, synchronously, and the record is tiny, so it never delays the first frame.
- Writes are debounced and flushed when the tab is hidden or closed.
- Every field is validated on load, so a bad field falls back to its default without affecting the others.
- If storage is blocked or full (private browsing), the game still works; it just doesn't remember anything.
- Discoveries are merged across tabs.
- A save written by a newer version of the site is never overwritten.


## Multiplayer server

`party/index.ts` is a small relay that runs as a Cloudflare Worker with one Durable Object per room, built with PartyServer. It does these jobs:

- It keeps a list of who is in a room: their callsign, colour and latest pose.
- It relays each player's pose to everyone else, and announces joins and leaves.
- It caps a room at 25 players. The 26th player is sent to `world-2`, then `world-3` and so on.
- It drops malformed, oversized, out-of-range or flooding messages.
- `GET /parties/world/<room>` returns the online count (and the room's weather and event schedule).
- It owns each room's weather and world-event schedule (see below). It advances the schedule whenever a message arrives, with no timers, and broadcasts it only when something changes.
- A player on foot or at sea can also share where their aircraft is parked, so others still see it on the apron.

Commands:

- `npm run party:dev` runs it locally on port 1999.
- `node tests/party.live.mjs` exercises it with simulated players (it needs the local server running).
- `npm run party:deploy` publishes it to your Cloudflare account. It runs `wrangler deploy`; log in first with `npx wrangler login`.
- The address looks like `https://rami-world.<your-subdomain>.workers.dev`.
- If only the server changes, redeploy with `npm run party:deploy`. The website still deploys with Vercel.
- The live relay is `https://rami-world.raminairatt.workers.dev`. Opening `/parties/world/world` there shows the online count as JSON.

It runs on Cloudflare directly because PartyKit's shared hosting domain hit its limit and stopped accepting new projects.

## Pilot settings

A small panel for your callsign and plane colour. Nothing changes until you press Save. There are four ways in:

- **Boarding pass:** the FLIGHT field shows your colour dot and callsign with a pencil. It's the most natural moment to pick a name, right under the take-off button.
- **HUD:** click "CALLSIGN HERON-17" in the top-left card while flying.
- **Footer:** the pill with your colour dot and callsign.
- **One-time hint:** the first time you share the sky with another explorer, a note appears at the top: "You're HERON-17 to other explorers. Change it". It shows once (remembered in the save as `prefs.callsignTip`) and never if you've already saved your own settings.

There's deliberately no popup on first visit: identity is optional, and recruiters and first-time flyers shouldn't be stopped.

Inside the panel:

- **Callsign:** 2 to 12 letters, numbers or dashes. Spaces turn into dashes as you type. The shuffle button suggests a bird name. A short filter refuses names other explorers shouldn't have to see, including leetspeak spellings. The relay runs the same check (`src/save/names.js` is shared), so it can't be bypassed.
- **Plane colour:** nine presets picked to read well on the cream airframe, day and night, plus a custom colour picker.
- **Preview:** a top-down plane in your colour and your callsign tag exactly as others see it.
- **Saving:** Save writes through the save store. Your aircraft repaints at once, and while you're connected everyone else sees the new name and colour within a moment, with no rejoin.
- **Keyboard:** the flight pauses while the panel is open, so typing never steers the plane. Escape or Cancel closes without changes, Enter saves, arrow keys move between colours, and focus goes back to the footer pill afterwards.

## Other explorers

The game connects to that server as soon as you take off and disconnects when you go back to the boarding screen or the portfolio page. `src/net/net.ts` is the client and `src/net/Remotes.tsx` draws everyone else.

- **Who you see:** each explorer appears as whatever they are right now: their aircraft in their own colour, their pilot on foot, or their runabout with them at the helm. While they are away from their plane, it stays parked where they left it.
- **Callsigns:** your callsign (a default like `HERON-17`, or your own from pilot settings) floats over you for everyone else. A rename or recolour mid-flight reaches others right away.
- **Smooth movement:** each player sends their pose about ten times a second, and less when they are standing still. Everyone else is drawn about 150 ms in the past and interpolated between updates, so movement stays smooth over a normal connection.
- **Counter and radar:** the header reads "SHARED AIRSPACE / 3 EXPLORERS ONLINE" (before take-off it peeks at how many are in the air), and other explorers are dots on the radar.
- **Fallback:** if the server can't be reached, the game plays exactly as single-player and keeps retrying quietly in the background. A full room moves you to the overflow room automatically.
- **URL options:** `?net=off` turns multiplayer off. `?nethost=127.0.0.1:1999` points at a local `npm run party:dev`. `?room=name` joins a private room, which is handy for testing with a friend.
- The server address lives at the top of `src/net/net.ts`.

## Weather, world events and islanders

The world now changes on its own, the same way for everyone in a room.

**The shared schedule.** `src/live/schedule.js` is a small pure function of time: it decides the weather and the next world event from a seeded random state that lives inside the schedule itself. The relay runs it (authoritative for a room) and every browser runs the same code, so between messages, offline or alone, the browser moves the same schedule forward on its own and never waits for the network. Only the schedule (a few hundred bytes) crosses the wire: in the welcome message, then once whenever something changes. A late joiner gets the current schedule and the server clock and works out how far into a change or an event everyone else is.

**Weather.** Clear, overcast, light rain, fog, windy and the rare storm. It stays a few minutes at a time, mostly clear, and rain only ever follows overcast. Each change rolls in over about 24 seconds. `src/live/weather.ts` turns the current weather into a handful of numbers that everything else reads:

- Sky, fog distance, sunlight and shadows, cloud cover and drift, and a grey colour grade.
- Rain: one draw call of streaks in a box around the camera, slanted by the wind and stretched by your speed, plus rain rings on the water near you.
- One shared wind vector: clouds, grass and trees, rain angle, waves, a gentle drift on the aircraft and the boat. Turbulence is light and fades out near the runway, so landings stay fair.
- Storms: heavier sea, slower boat steering, lightning everyone sees at the same moment, thunder after a delay that matches the distance.
- Sound: rain beds, stronger wind, a hush in fog, fewer birds in bad weather, thunder.
- The lighthouse beam turns on in fog and storms, not just at night.

**World events.** Every 8 to 20 minutes something happens, announced with one small note at the top right:

- *Cargo flight overhead:* a four-engine freighter crosses the whole map, with its own drone.
- *Whale sighting near …:* a humpback surfaces three times with a spout and dives tail up, at one of five offshore spots.
- *Aurora visible tonight:* curtains low in the northern sky, reflected in the sea, night only (the note says so if it's daytime).
- *Lighthouse emergency beacon:* red light, a faster beam and a siren.
- *Storm rolling in:* the rare storm, for three and a half minutes.

Every event's motion is a pure function of its start time and parameters (`src/live/eventPoses.ts`), so two players see the cargo plane in the same place to well under a metre.

**Islanders.** Fourteen small people with jobs (`src/live/islanders.js`, drawn by `src/live/Npcs.tsx`): a ramp agent marshalling at home base and a baggage handler, a traveller on the terminal bench, a fisherman and a dock hand at the marina, four students on campus (benches, a chat by the fountain, a walk to the boathouse), two mechanics at the engineering hangar, the lighthouse keeper, someone sitting at the end of the lighthouse pier, and a race marshal at the airfield timing board. Each follows a hand-authored loop of walks and tasks timed by the shared clock, so everyone sees roughly the same scene without sending positions.

- Night leaves the ramp agent, the keeper and the pier sitter. Rain sends the fisherman, the dock hand and most students in; a storm leaves only the ramp agent and the keeper. People finish up and walk back to their own door rather than vanishing.
- They stop for you on foot, for other explorers and for an aircraft on the ground, and look up at the cargo plane, turn toward the whale, the beacon or the aurora.
- About 17 draw calls for the whole cast. Low-power devices drop four of them. Routes are checked by `tests/npcs.test.mjs` against water, buildings, trees, runways and props.

## Racing

Races are something you find in the world, not a menu. Three race hubs each have a timing board you can walk up to (it lists every course there with your best time, and lights up at night), and every course has a quiet start marker out in the world: a ring in the air for air races, a pair of chequered buoys on the water for boat races. Fly near a start ring or steer up to the start buoys and the prompt offers the race; on foot, E at a timing board opens the hub's races. Courses near you are discovered the first time you pass (nothing is locked).

- **Courses** (`src/race/courses.js`, pure data):
  - Air: Coastline Run (easy sprint), Lighthouse Circuit (medium, 2 laps), Island Hop (medium sprint), Low Altitude Dash (hard sprint, tight gates over the water).
  - Boat: Marina Loop (easy, 3 laps), Channel Run (medium sprint), Reef Slalom (hard sprint), Lighthouse Buoys (medium, 2 laps).
  - Hubs: Home base airfield (air), Home marina (boat), Lighthouse point (both).
- **The menu** shows distance, gates or laps, difficulty, current weather, your best, the world record and whether a multiplayer lobby is open, with Start solo, Open multiplayer and Records (leaderboard, stats, achievements).
- **Conditions.** Standard: the weather still shows but wind and storms don't push the vehicle, and only these runs are ranked. Live weather: the real wind and storm handling apply, the result is tagged with the weather and kept as a separate best. Multiplayer races are always standard.
- **Start.** You are moved to the starting grid with a short fade, from wherever you are (out of a boat into the aircraft, or onto a boat, as the course needs). Aircraft roll in on a rail during READY, 3, 2, 1 and cross the line exactly at GO, controls locked until then. Boats wait on the line, bobbing, throttle locked.
- **Gates.** Rings for aircraft, buoy pairs for boats (red to port, green to starboard). The next gate glows amber with chevrons (boats get a line of floats), the two after it are faint, a passed gate flashes and fades, and nothing is drawn when you aren't racing. Gates are counted only when you fly through the gate plane the right way, inside the ring (or between the buoys), in order. Skipping one shows MISSED CHECKPOINT and the marker points back to it; going through backwards says WRONG WAY. Checkpoint times are interpolated to the exact moment the plane of the gate was crossed.
- **HUD.** Course and lap or gate count, the clock, and your delta against your best at each gate (solo) or your position (multiplayer). A marker on screen shows the next gate and its distance, clamped to the edge with an arrow when it's behind you; the radar shows it too. Reset to the last checkpoint is one click (or from the pause menu); a crash mid-race does the same instead of sending you back to the runway.
- **Finish and results.** FINISHED with the time, NEW PERSONAL BEST and the margin, then a results card: personal best, previous best, best lap, retries, every split against your best, the leaderboard, and Retry (straight back to the grid) or Return to world. You keep flying or sailing the whole time.
- **Ghosts.** Your best run on each course (per conditions) is recorded at 10 samples a second, packed into small integer deltas (about 10 KB a minute) and replayed as a translucent, rim-lit aircraft or boat tagged PB GHOST, smoothed with Catmull-Rom curves. Ghosts live in their own localStorage key (`rn-world-ghosts`, at most 24) so the main save stays tiny.
- **Records** in the save (v2, migrated from v1 with everything kept): best time, best lap, splits, date, runs and weather per course; live weather bests; discovered courses; stats (races, wins, bests beaten, gates, air, boat, multiplayer); achievements (First flight, Captain, Clean run, Night owl, Storm chaser, Photo finish, Full card).
- **Multiplayer.** Open multiplayer creates a hostless lobby; everyone else in the room gets a small invite with Join. Racers ready up; the race starts when all are ready (two or more), or 30 seconds after the lobby opened with whoever is there. The relay sets one start time and every browser counts down from it on the shared clock. Checkpoints are stamped by the relay; positions come from laps, gates and progress to the next gate. Leaving or disconnecting is a DNF and never holds anyone up; once the winner finishes, the others have 45 seconds. Late arrivals see the race in progress and can watch the standings.
- **Leaderboards.** Verified standard-conditions times (solo or multiplayer) go to one global board per course: callsign, colour, time and date, best per callsign, top 20. The relay rejects runs that skip gates, go out of order, cover a leg faster than any vehicle can, finish faster than the course allows, or claim a time ahead of the relay's own clock.
- **Sound.** Soft countdown ticks, a brighter GO, a two-note gate chime (varied so it never drones), a lap phrase, a finish phrase with a sparkle for a new best, a low nudge for a missed gate and a bell when a multiplayer race starts. The music stays as it is.
- **Debug.** Under `?debug`: `window.__race` with `debug.state()`, `debug.skipCountdown()`, `debug.teleportToGate(i)`, `debug.pos()`, `debug.drop()` (drops a gate where you are and prints the list to paste into `courses.js`), `debug.exportCourse(id)` and `debug.resetPB(id?)`. Add `&gates` to draw every gate of every course with its id. `npm run race:check` prints every course's legs, turn angles and clearances (`-- <id> --map` draws it on a chart); the same checks run in the tests, so an unraceable course fails `npm test`.

## Mini missions

Small jobs around the islands, found in the world and done with the vehicles you already have. No currency, no XP: a job is a little reason to go somewhere.

- **Where jobs come from:**
  - Dispatch boards at the airport (Airport Dispatch, with a courier minding parcels on the apron) and the marina (Marina Dispatch). The board shows the jobs on offer, lit at night.
  - People asking directly: passengers wave from the jetties, and parcels wait where a job starts.
  - Walk up (or come alongside in a boat) and press E. Hubs are discovered the first time you pass.
- **Three kinds, twelve jobs** (`src/missions/defs.js`, pure data):
  - Package delivery (University course packs, a spare propeller for the airport, a fragile prototype for Career coast, letters from campus, and overflow from the cargo flight).
  - Passengers by boat (Nora back to the marina, Theo's tourist ride to the harbour, Ines the birdwatcher from Lighthouse Cove).
  - Lighthouse supply runs: groceries, a fragile replacement lamp, an urgent emergency battery in a storm or during the beacon event, and radio parts at night.
- **Offers:**
  - Three or four at a time, turning over every four minutes, the same for everyone in a room (from the shared clock).
  - Never two jobs at the same spot.
  - Weather, night and world events add their own: a storm (or the lighthouse beacon) brings the emergency battery, night brings the radio run, the cargo flight leaves parcels behind, and tourists don't ask for rides in a storm.
- **Doing a job:**
  - The panel says who's asking, from where to where, the recommended vehicle, the distance, a target time and the conditions.
  - Accept, then a small tracker shows the steps.
  - The next stop gets a teal marker (clamped to the screen edge when it's behind you) and a teal diamond on the radar, distinct from amber race gates and the portfolio markers.
- **Cargo goes where you go:** in your arms on foot, strapped behind the cockpit in the air, on the deck in a boat. No inventory juggling. Someone waits at the destination to take it (the lighthouse keeper waits outside the cottage for supply runs).
- **Landing:** every island has a grass strip a careful landing can stop on, with a clear approach (proven for each by the tests). Every destination also has a dock, so a boat always works.
- **Passengers:** come alongside their jetty and slow down. They walk out along the deck, hop in and sit on the rear bench, with a word or two on the way (the weather, a whale, "Almost there"). At the destination pier they step off, walk ashore, wave and head home.
- **Forgiving:**
  - Most jobs have only a target time ("Fast delivery" if you beat it); only the emergency battery has a real limit.
  - A fragile lamp or prototype breaks in a crash landing ("Mission ended", nothing else lost), and a rough landing only warns.
  - Cargo survives crashes, resets and a reload.
  - A passenger left behind (Return to aircraft) goes back to wait on their jetty.
  - Cancel any time from the tracker or the log.
- **Races:** a race won't start with a passenger aboard. With a parcel it's fine: the tracker steps aside during the race and comes back after.
- **Other explorers** see the parcel you're carrying and a passenger in your boat (two small numbers in the pose). The job itself stays yours.
- **Jobs log** (footer): the job in hand, recent jobs, a few numbers, and badges and achievements:
  - Badges: Courier (5 packages), Water taxi (5 passengers), Lightkeeper (3 lighthouse runs).
  - Achievements: First delivery, Storm runner, Night shift, Fragile cargo, Fast delivery.
- **Save:** v3, migrated with everything kept. It holds the counts by type, rain, night and storm jobs, bests, the longest job, the last 8 jobs, discovered hubs and the job in hand.
- **Debug:** under `?debug`, `window.__missions` with `debug.state()` and `debug.force(id)` (accept any job).

## Update log

Every release is listed in a small "What's new" panel, opened from the sparkle button in the footer (it shows the version on wide screens). A dot appears on it when there's a release you haven't opened yet. First-time visitors start up to date; the save remembers the last version you opened (`prefs.seenVersion`).

- Release notes live in one place: `src/data/changelog.js`, newest first.
- `CHANGELOG.md` is generated from it with `npm run changelog`. A test fails if the two drift apart, if versions or dates are out of order, or if the copy uses em dashes.
- Shipping an update: add an entry at the top (bump major.minor.patch), run `npm run changelog`, commit, deploy.

## Sound

One manager (`src/audio/`) owns every sound. There are four mix groups under a master bus with a gentle limiter:

- **Music:** the island theme, quiet underneath everything else. It streams rather than downloading all at once, and it loops by starting a second copy under the song's own fade-out, so there is no gap. It never restarts when you change mode, open a panel, switch day and night, or mute and unmute. It is ducked a few dB under a running engine and comes back up smoothly when you walk.
- **Vehicles:**
  - The aircraft is a warm 50 to 100 Hz piston note with irregular firing grit and a little combustion noise, plus a propeller thrum at the blade-pass rate. Airflow rises with speed, and a thin rush of air appears only at high speed. The engine spins up quickly and winds down slowly. It idles while parked with the pilot aboard and goes quiet once the pilot climbs out.
  - The boat leads with water: hull wash and spray that grow with speed, over a soft outboard putter.
- **Environment:**
  - Sea swell and breaking waves by the coast, plus wind with slow gusts.
  - Gulls near the shore by day. Songbirds inland. Crickets on land at night.
  - Water lapping at dock piles and against a slow hull, a faint airfield hum, and more wind by the lighthouses.
  - All of it is placed from the listener's position and randomised so nothing loops audibly.
- **Interface:** footsteps on grass, wood, stone and sand, boarding and leaving the boat, touchdown, horn, cove bell, panel open and close, discovery, and day and night cues.

Mixing levels were set by measuring integrated loudness per mode with a headless recorder (`window.__audio.record(seconds)` and `window.__audio.solo(group)` under `?debug`).

## Tuning and debugging

All tuning lives in `src/config.js`: `FLIGHT` (speeds, thrust, drag, lift, roll/pitch response), `WORLD` (boundary, arrival radius) and `ENV` (fog, day/night transition rate, birds, boats, waves). Destination positions live in `src/world/layout.js`.

Append `?debug` to the URL for a live physics overlay (speed, velocity, pitch, roll, yaw rate, throttle, lift, drag, sink, flight mode), FPS on the radar and `window.__flight` / `window.__travel` hooks (with `&fixedstep`, set `window.__dt` to run the simulation faster). For the living world: `window.__live.force({weather:'rain'})` (clear, overcast, rain, fog, windy, storm) or `window.__live.force({event:'whale'})` (cargo, whale, aurora, beacon, storm). In a room named `dev-…` (`?room=dev-test&nethost=127.0.0.1:1999`) the relay applies it for everyone in the room; anywhere else it stays local. Add `&npcpaths` to draw every islander's route, and read `window.__npcs` for their current state. Add `&colliders` to draw every collision box, or `&fixedstep` to advance exactly 1/60 s per frame for deterministic captures. None of this appears on a normal URL.
