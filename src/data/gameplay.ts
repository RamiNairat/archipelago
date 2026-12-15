// Gameplay media for the portfolio's Archipelago case study. Everything here was captured from this site's own
// engine (qa/headless/capture-gameplay.mjs): real key presses, the real flight model, weather and night systems,
// single player (no other explorers are shown). Nothing is mocked up or generated. Files live in public/gameplay/.
export type Still = { src: string; w: number; h: number; alt: string; caption: string };
export type Reel = { poster: string; w: number; h: number; duration: number; alt: string; sources: { src: string; type: string }[] };

export const GAMEPLAY: { reel: Reel | null; stills: Still[] } = {
  reel: {
    poster: '/gameplay/university.webp', w: 1280, h: 720, duration: 30,
    alt: 'Gameplay reel, 30 seconds, no sound: take-off from the home airfield, a race through the Coastline Run gates, the approach to University island, a manual landing, a supply crate carried on foot and taken out by boat, a storm over Career coast, and a night flight under the aurora.',
    sources: [{ src: '/gameplay/reel.webm', type: 'video/webm' }],
  },
  stills: [
    { src: '/gameplay/race.webp', w: 1280, h: 720, caption: 'Coastline Run: flying the race gates', alt: 'The orange aircraft lining up with a glowing race gate along the coastline, with the next gates beyond it.' },
    { src: '/gameplay/boat.webp', w: 1280, h: 720, caption: 'A lighthouse supply run by boat', alt: 'A small motorboat crossing open water past a buoy, with a sailboat and sea stacks on the horizon.' },
    { src: '/gameplay/storm.webp', w: 1280, h: 720, caption: 'A storm over Career coast', alt: 'Flying through rain under dark storm clouds toward the office towers of Career coast island.' },
    { src: '/gameplay/night.webp', w: 1280, h: 720, caption: 'Night at Lighthouse point, under the aurora', alt: 'A night flight toward Lighthouse point under green aurora light, the lighthouse and radio mast lit up.' },
  ],
};
