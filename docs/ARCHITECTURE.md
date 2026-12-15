# Code map

Every module, one line each. The [README](../README.md#architecture) explains how the pieces fit together.

```text
src/
  config.js               Flight, world and environment tuning; debug flags
  App.tsx                 The light shell: portfolio or world, deep links, fallbacks, music preference
  WorldApp.tsx            The 3D world (lazy loaded): modes, navigation, hold/explore flow, visit progress
  device.js               Device probe and the view choice (full / offer / none tiers), hash deep links
  aircraft/
    Trails.tsx            Wingtip vapour ribbons
    Aircraft.tsx          Lathed fuselage, bevelled wings, animated surfaces, prop blur, nav lights
    flight.js             Pure, frame-independent flight model: air, touchdown, ground roll, taxi, take-off; runways
  audio/
    index.ts              AudioManager: mute/preference, scene gating, per-frame mixing, ducking, one-shot routing
    core.ts               One AudioContext, mix groups (music/vehicles/environment/ui), limiter, noise, helpers
    music.ts              Streamed island theme, looped by handing over between two <audio> elements
    vehicles.ts           Aircraft (engine, prop thrum, airflow, rush) and boat (outboard, hull wash, spray)
    environment.ts        Sea, wind and gusts, breaking waves, gulls, songbirds, crickets, dock lapping, airfield hum
    sfx.ts                Footsteps by surface, boarding, touchdown, horn, bell, panel, discovery, day/night cues
  save/
    peek.js               Read-only look at the saved prefs for the shell (no world code attached)
    save.js               Local save store: versioned, validated per field, debounced, safe when storage fails
    names.js              Callsign rules, name filter and plane colour presets (shared with the relay)
    index.ts              Browser singleton and the useSaved() React hook
  net/
    net.ts                Multiplayer client: connect while flying, send poses, interpolate everyone else
    Remotes.tsx           Other explorers' planes, pilots and boats, and their callsign tags
  traversal/
    traversal.ts          The traversal state machine, interactions (E), transitions, discoveries
    zones.js              Landing zones, docks and moorings, walkable ground, walker/boat colliders
    walker.js             On-foot capsule controller: accelerate, face travel, slide on walls, no swimming
    boat.js               Arcade boat physics and the shared ocean swell function
    Actors.tsx            Pilot (procedural gait), runabouts with nav lights and wake foam, bottles
  live/
    schedule.js           Shared weather + world-event schedule (pure; run by the relay and the browser)
    world.ts              Client side of the schedule: server clock, local advance, event/weather listeners
    weather.ts            Weather presets, blending, shared wind, lightning, turbulence
    eventPoses.ts         Cargo plane and whale poses as pure functions of the event
    Events.tsx            Cargo plane, whale, aurora strength
    Rain.tsx              Camera-relative rain streaks
    islanders.js          Islanders: looks, routes, schedules, who goes in when
    Npcs.tsx              Islanders drawn as instanced body parts with procedural poses
  race/
    courses.js            Courses and hubs (pure data), gate geometry, starting grid, placement progress
    check.js              Is a course raceable? Clearances, turns, shallows, piers, grid run-ups
    run.js                One attempt: gate crossing, order, laps, interpolated times, misses
    records.js            Personal bests, stats, achievements (sanitised into the save)
    ghost.js              Ghost recording, packing, playback, storage
    lobby.js              Relay side: lobbies, start times, checkpoint validation, leaderboard (pure)
    race.ts               The race controller: one state machine for menu, lobby, countdown, race, results
    Course.tsx            Timing boards, start markers, gates, the ghost, the next-gate marker
    RaceUI.tsx            Race menu, lobby, HUD, countdown, finish, results, invites, watching
  missions/
    defs.js               Places, grass strips, jetties, cargo, the twelve job templates, offer rotation (pure)
    hubs.js               Dispatch boards and hub props (no imports; the walk colliders read it)
    mission.js            A job's state machine and the mission records in the save (pure)
    missions.ts           The mission controller: offers, prompts, cargo, passengers, hand-overs, persistence
    actors.ts             Where the mission people are this frame (drawn by live/Npcs.tsx)
    MissionWorld.tsx      Dispatch boards, waiting parcels, carried cargo, hub props, the mission marker
    MissionUI.tsx         Board and offer panels, the tracker, the Jobs log
  data/
    content.js            Every professional fact and link: profile, education, projects, experience, skills, resume
    portfolio.ts          Typed view of content.js plus the island destinations
    gameplay.ts           The captured gameplay reel and stills
    changelog.js          Release notes (the update log panel and CHANGELOG.md both come from here)
  ui/                     Instruments, radar, route picker, pilot settings, the portfolio page, case studies, destination panels
  portfolio.css           Portfolio styles (layered over style.css)
  world/
    layout.js             Geography: islands, hills, buildings, vegetation, colliders (pure data)
    places.ts             Destination positions taken from the layout
    exhibitSites.js       Where the three project stands go, and their colliders (pure)
    Exhibits.tsx          The project stands: canvas-drawn panels from content.js, the E prompt
    collision.js          Swept collisions, recovery headings, camera clearance
    navigation.js         Autopilot approach and arrival rules
    materials.ts          The shared palette and day/night emissive blending
    kit.ts                Geometry batching kit (one draw call per material per island)
    architecture.ts       Building builders: terminal, tower, hangar, hall, office, lighthouse…
    props.ts              Runways, paths, plazas, piers, vehicles, shoreline rocks
    Scenery.tsx           Terrain, mountains, instanced vegetation, island assembly
    Ocean.tsx             Water shader with a baked shoreline distance field
    Lighting.tsx          Sky dome, sun/moon, fog, stars, day/night blending
    Life.tsx              Birds, boats, clouds, turbines, tram, beacons, secrets
    shading.ts            Shared stylised lighting + sky-gradient fog (onBeforeCompile patch)
    view.ts               Chase camera, follow camera (on foot / at the helm) and camera cross-fades
    Scene.tsx             Canvas, game loop (input, physics, collision, view), markers
tests/flight.test.mjs     Flight, pacing, autopilot, collision and layout regression tests
tests/traversal.test.mjs  Landing, take-off after parking, docks, walking, boat handling and secret placement
tests/schedule.test.mjs   World schedule: determinism, weather mix, event spacing, late joins
tests/npcs.test.mjs       Islander routes on open ground, schedules, who stays out in which weather
tests/missions.test.mjs   Missions: places reachable, every grass strip landable, jobs, offers, state machine, records
tests/race.test.mjs       Racing: courses raceable, gate crossing, timing, misses, records, ghosts, lobbies, validation
tests/changelog.test.mjs  Update log: well-formed releases, order, CHANGELOG.md in sync, saved version
tests/content.test.mjs    Portfolio facts: the degree, no grades, no dashes, links in one place, Meridian figures vs the saved run, metadata
tests/device.test.mjs     Who sees what first, deep links, renderer detection, the save peek agrees with the save store
tests/exhibits.test.mjs   Project stands: open ground, clear of the strip, docks, mission spots, gates and islander routes
resume/resume.html        Resume source (scripts/resume.mjs renders the one-page PDF)
scripts/                  changelog, race-check, resume, og-image, webp and webm-duration helpers
qa/headless/              Playwright QA, including routes.mjs (fallbacks), portfolio-sweep.mjs (8 viewports, 3 engines), capture-gameplay.mjs
```

Everything is procedural: no model, texture or HDRI downloads. Buildings and props are merged per material per island, trees are instanced per species, and one directional light casts shadows. DPR is capped at 1.5.
