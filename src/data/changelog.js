// The update log: one entry per release, newest first. This is the only place to write release notes.
// The in-game "What's new" panel reads it, and `npm run changelog` writes CHANGELOG.md from it.
// Shipping an update: add an entry at the top, bump the version (major.minor.patch), run `npm run changelog`.

/** @typedef {{version:string,date:string,title:string,summary?:string,items:string[]}} Release */

/** @type {Release[]} */
export const CHANGELOG=[
  {version:'0.13.1',date:'2026-12-15',title:'Source code links',
    items:[
      'The Meridian and Archipelago case studies now link to their public source code on GitHub.',
    ]},
  {version:'0.13.0',date:'2026-12-15',title:'Professional portfolio',
    summary:'A proper portfolio next to the world: the facts in one click, the islands still one click away.',
    items:[
      'A new portfolio page, opened from the boarding pass or straight from a link (#projects, #project-meridian, #contact and more). It loads without the 3D engine, so it is quick on any device.',
      'Three case studies: Meridian (retail intelligence and inventory optimization), Archipelago (this world) and the Social Media Analytics Tracker, each with the question, the approach, the architecture, the results and the honest limitations.',
      'A gameplay reel and stills recorded in this game, on the Archipelago case study.',
      'A project exhibition on Project airspace: three stands between the data tower and the analytics sculpture. Walk up and press E to open that project.',
      'Experience as a timeline, skills grouped by what they are for, and the degree corrected to an Honours Bachelor of Arts.',
      'A refreshed one page resume, the same file behind every download button.',
      'Devices that may struggle with the world (reduced motion, touch only, software rendering) now open the portfolio first, with a button to launch the world that remembers your choice. If the world fails to start or takes too long, you get the portfolio and a way to try again instead of a blank screen.',
      'Music is now opt in for new visitors. A choice you already made is kept.',
      'Better page titles, descriptions and link previews.',
      'Fixed: you could walk straight through the analytics sculpture on Project airspace.',
    ]},
  {version:'0.12.0',date:'2026-10-04',title:'Mini missions',
    summary:'Small jobs around the islands: little reasons to fly or sail somewhere, no grind attached.',
    items:[
      'Package deliveries: course packs for the University, a spare propeller for the airport, a fragile prototype for Career coast, letters from campus, and parcels left over from the cargo flight.',
      'Passengers by boat: Nora, Theo and Ines wait on the jetties for a ride. They walk out, hop in, chat a little on the way and wave goodbye at the other end.',
      'Lighthouse supply runs: groceries, a fragile replacement lamp, an emergency battery when a storm rolls in or the beacon goes off, and radio parts on a night run.',
      'Dispatch boards at the airport and the marina list the jobs on offer, and people around the docks ask you directly. Press E to see what they need.',
      'The weather and the hour decide what comes up. Everyone in the world sees the same jobs; the one you take is yours.',
      'Your cargo goes where you go: in your arms, strapped behind the cockpit or on the boat deck. No inventory juggling.',
      'Every island has a grass strip you can land on, and every destination has a dock.',
      'A small tracker for the job in hand and a teal marker for the next stop, kept clear of race gates and portfolio markers.',
      'Forgiving by design: target times, not timers (one urgent job aside). Fragile cargo only breaks in a crash landing, cargo survives a reload, and you can cancel any time.',
      'A Jobs log with recent jobs, a few numbers, badges (Courier, Water taxi, Lightkeeper) and achievements.',
      'Other explorers can see the parcel you are carrying and the passenger in your boat.',
      'Fixed: the newest race toast could push the one before it out of sight.',
    ]},
  {version:'0.11.0',date:'2026-10-01',title:'Racing',
    summary:'Air and boat races you find out in the world: race the clock, your own ghost, or whoever else is flying.',
    items:[
      'Eight courses. In the air: Coastline Run, Lighthouse Circuit, Island Hop and Low Altitude Dash. On the water: Marina Loop, Channel Run, Reef Slalom and Lighthouse Buoys. Easy, medium and hard, sprints and lapped circuits.',
      'Find them in the world: timing boards at the airfield, the marina and Lighthouse point, and a start ring or a pair of chequered buoys at every course. Press E to see the races.',
      'A proper start: you are put on the grid in the right vehicle, then READY, 3, 2, 1, GO. Aircraft roll in and cross the line exactly at GO.',
      'Gates that only count when you go through them, in order and the right way. Miss one and the marker points you back to it. The next gate glows, the rest stay quiet, and nothing is drawn when you are not racing.',
      'A race HUD with the clock, laps or gates, and your gap to your best at every gate. Reset to the last checkpoint any time.',
      'Results with your time, personal best, best lap and every split, then Retry straight from the grid.',
      'Personal best ghosts: race a see-through copy of your best run.',
      'Multiplayer races: open one and everyone in the world gets an invite. Ready up, one shared countdown, live positions, and the race never waits for someone who leaves.',
      'Global leaderboards for standard conditions, with light checks so impossible times stay off them.',
      'Standard conditions (calm air, ranked) or live weather (wind and storms push you, best kept separately).',
      'Racing stats and a few achievements, saved with everything else.',
      'Soft countdown ticks, gate chimes and a finish phrase that sit with the island theme.',
      'A race marshal now works the airfield timing board.',
      'Fixed: the site failing to start locally on Windows.',
    ]},
  {version:'0.10.0',date:'2026-10-01',title:'A living world',
    summary:'The islands now have weather, people and the odd surprise, and everyone in the room shares them.',
    items:[
      'Weather that changes on its own: clear, overcast, light rain, fog, windy and the occasional storm.',
      'Wind you can feel. It pushes the clouds, the grass, the rain, the waves, your plane and your boat.',
      'Storms with lightning everyone sees at the same moment and thunder that arrives a beat later.',
      'World events every 8 to 20 minutes: a cargo flight overhead, a whale sighting, an aurora at night, the lighthouse emergency beacon and the rare storm.',
      'Thirteen islanders with jobs: a ramp agent, a baggage handler, a fisherman, a dock hand, students, mechanics, the lighthouse keeper and more. They head inside at night and in bad weather, wait for you to pass, and stop to look when something happens.',
      'This update log, with a dot in the footer when there is something new.',
      'Fixed: cloud cover, lightning and the moonlit side of the sky now actually reach the sky.',
    ]},
  {version:'0.9.1',date:'2026-10-01',title:'Reverse',
    items:[
      'Back up on the ground: bring the throttle to idle with Q, let go, then hold Q again to reverse.',
      'Steering flips while reversing, like a real nose wheel, and the HUD shows REVERSING.',
    ]},
  {version:'0.9.0',date:'2026-09-30',title:'Land it yourself',
    summary:'Landing is fully manual now.',
    items:[
      'The press-E auto-land is gone. Line up, ease off with Q, flare with S and touch down.',
      'Shift and Q set the throttle. Space is an airbrake in the air and the wheel brakes on the ground. E climbs out once you have stopped.',
      'Every touchdown is judged: smooth, firm, rough or crash. A crash puts you back on the nearest runway.',
      'A runway guide on approach with speed, height, sink rate and line-up.',
      'Ground roll, taxiing and natural take-offs.',
      'Fixed: the view turning grey at night, hills hanging over the beach, floating grass, lamp glare and the landing gear height.',
    ]},
  {version:'0.8.1',date:'2026-09-30',title:'Easier to find pilot settings',
    items:[
      'Open pilot settings from the boarding pass, your callsign in the HUD or the footer pill.',
      'A one-time hint the first time you share the sky with someone.',
    ]},
  {version:'0.8.0',date:'2026-09-30',title:'Pilot settings',
    items:[
      'Choose your callsign and plane colour. Other explorers see the change right away.',
      'Nine colour presets, a custom colour picker and a name filter the server enforces too.',
    ]},
  {version:'0.7.0',date:'2026-09-30',title:'Shared skies',
    items:[
      'See other explorers live: their plane, their pilot on foot or their boat, with callsign tags.',
      'An online counter in the header and other explorers on the radar.',
      'Rooms hold 25 people. A busy moment spills into a second room automatically.',
      'If the server is unreachable, everything plays exactly as before.',
    ]},
  {version:'0.6.0',date:'2026-09-30',title:'Saves',
    items:[
      'Your callsign, plane colour, discoveries, where you left the boats, sound and day or night are remembered between visits.',
    ]},
  {version:'0.5.0',date:'2026-09-29',title:'Sound',
    items:[
      'An island theme, a warmer piston engine and propeller, and a boat that sounds like water first.',
      'Ambience: sea and wind, gulls, songbirds, crickets at night and footsteps that change with the ground.',
    ]},
  {version:'0.4.0',date:'2026-09-29',title:'Atmosphere',
    items:[
      'Bloom and colour grading, with one sky model for the sky, the fog and the water reflections.',
      'Lamps cast warm light at night, stars twinkle, and the water has livelier waves, sun glints and foam.',
      'Faster walking and boating, a smoother camera and smoother boarding.',
    ]},
  {version:'0.3.0',date:'2026-09-28',title:'Land, walk and sail',
    items:[
      'Land at a runway, climb out and explore on foot.',
      'Every island has a dock. Take a runabout out on the water.',
      'Lighthouse Cove and message bottles you can only reach by boat.',
    ]},
  {version:'0.2.0',date:'2026-09-28',title:'New look and feel',
    items:[
      'A rewritten flight model and a springy chase camera.',
      'Stylised lighting, tinted shadows, fog that melts into the sky, a field of grass and leafy trees.',
      'Tighter, handcrafted islands.',
    ]},
  {version:'0.1.0',date:'2026-09-27',title:'First flight',
    items:[
      'The portfolio as an archipelago: six islands for about, education, skills, experience, projects and contact.',
      'Fly between them, or skip straight to the regular portfolio.',
    ]},
];
export const LATEST=CHANGELOG[0];

/** Compare two versions (major.minor.patch): negative if a is older than b. */
export function compareVersions(a,b){const pa=a.split('.').map(Number),pb=b.split('.').map(Number);for(let i=0;i<3;i++){const d=(pa[i]||0)-(pb[i]||0);if(d)return d;}return 0;}

/** The update log as Markdown (CHANGELOG.md is generated from this, never edited by hand). */
export function changelogMarkdown(){
  const fmt=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  return ['# Update log','','Generated from `src/data/changelog.js` by `npm run changelog`. Edit that file, not this one.','',
    ...CHANGELOG.flatMap(r=>[`## ${r.version}: ${r.title}`,'',`*${fmt(r.date)}*`,'',...(r.summary?[r.summary,'']:[]),...r.items.map(i=>`- ${i}`),''])].join('\n');
}
