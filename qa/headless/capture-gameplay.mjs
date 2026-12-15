// Records the portfolio's gameplay reel and stills from the real engine: real key presses, the real flight model,
// the real weather and night systems. The canvas is recorded with MediaRecorder (VP9 WebM); recording pauses
// between scenes so set-up moves (teleports, waiting for a storm to roll in) never appear in the reel.
// Also captures UI screenshots for the README (landing, flight HUD, the project exhibition and its panel).
//
// Needs the dev server: npx vite --host 127.0.0.1 --port 5173 (multiplayer off here: ?net=off).
// Run: node qa/headless/capture-gameplay.mjs   → public/gameplay/*, qa/shots/readme-*.png
import { launch, open, frames, sleep } from './racebot.mjs';
import { installNav } from './navbot.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { regions } from '../../src/world/layout.js';

const OUT = 'public/gameplay', SHOTS = process.env.SHOTS || 'qa/shots';
mkdirSync(OUT, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const W = 1280, H = 720, isl = id => regions.find(r => r.id === id);
const t0 = Date.now(), log = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);
const done = [], skipped = [];

const b = await launch(), p = await open(b, '?debug&net=off', { w: W, h: H });
await installNav(p);
// Full-frame canvas: the header and footer would otherwise take 154 px. `capture` hides every overlay for stills.
await p.addStyleTag({ content: '.world-header,.world-footer{display:none!important} html.capture body *{visibility:hidden!important} html.capture .canvas-wrap,html.capture .canvas-wrap *{visibility:visible!important}' });
await p.evaluate(() => { localStorage.removeItem('rn-world-save'); window.__live.force({ weather: 'clear' }); });
await frames(p, 30);

// In-page recorder on the WebGL canvas.
const rec = await p.evaluate(({ W, H }) => {
  const c = document.querySelector('.canvas-wrap canvas'); const st = c.captureStream(30);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  const r = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: 2_000_000 }); const chunks = [];
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); }; r.start(200); r.pause();
  window.__rec = { r, chunks, total: 0, since: 0, play() { this.since = performance.now(); r.resume(); }, hold() { r.pause(); this.total += performance.now() - this.since; },
    async stop() { await new Promise(res => { r.onstop = res; r.stop(); }); const blob = new Blob(chunks, { type: mime }); const url = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); }); return { b64: String(url).split(',')[1], mime, seconds: this.total / 1000 }; } };
  return { mime, size: [c.width, c.height] };
}, { W, H });
log(`recorder ${rec.mime} canvas ${rec.size.join('x')}`);
const play = () => p.evaluate(() => window.__rec.play()), hold = () => p.evaluate(() => window.__rec.hold());
const clip = async (ms) => { await play(); await sleep(ms); await hold(); };

/** A still from the engine with every overlay hidden, encoded to WebP in the page. */
async function still(name, caption, alt) {
  await p.evaluate(() => document.documentElement.classList.add('capture')); await frames(p, 2);
  const png = await p.screenshot({ type: 'png' }); await p.evaluate(() => document.documentElement.classList.remove('capture'));
  const b64 = await p.evaluate(async (data) => { const img = new Image(); img.src = data; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', .84)); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(blob); }); }, 'data:image/png;base64,' + png.toString('base64'));
  writeFileSync(`${OUT}/${name}.webp`, Buffer.from(b64, 'base64')); stills.push({ src: `/gameplay/${name}.webp`, w: W, h: H, alt, caption });
  log(`still ${name} ${Math.round(Buffer.from(b64, 'base64').length / 1024)} KB`);
}
const stills = [];
const ui = name => p.screenshot({ path: `${SHOTS}/readme-${name}.png`, animations: 'disabled' });
const fly = s => p.evaluate(s => { const f = window.__flight.current; window.__flight.current = { ...f, grounded: false, held: false, recovering: false, touch: null, airT: 99, vx: 0, vy: 0, vz: 0, bank: 0, pitch: 0, mode: 'cruise', setting: .62, throttle: .62, speed: 34, ...s }; }, s);
const toward = (from, to) => Math.atan2(to.x - from.x, -(to.z - from.z));
const scene = async (name, fn) => { try { await fn(); done.push(name); } catch (e) { skipped.push(`${name}: ${e.message.split('\n')[0]}`); log(`SKIPPED ${name}: ${e.message.split('\n')[0]}`); try { await hold(); } catch { } } };
const wait = (fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 });

/* 1. The landing screen: the archipelago from above. */
await scene('overview', async () => { await ui('landing'); await clip(2000); });

/* 2. Take-off: full throttle on the home runway, rotate with S. */
await scene('takeoff', async () => {
  await p.evaluate(() => document.querySelector('.takeoff').click()); await wait(() => window.__flight && window.__travel); await frames(p, 30);
  await p.keyboard.down('Shift'); await wait(() => window.__flight.current.speed > 15, null, 60000); await play(); await wait(() => window.__flight.current.speed > 24, null, 60000);
  await p.keyboard.down('s'); await sleep(900); await p.keyboard.up('s'); await sleep(1300); await hold();
  await p.keyboard.up('Shift'); await frames(p, 20); await ui('flight-hud'); await still('takeoff', 'Climbing out of the home airfield', 'The orange aircraft climbing away from the home island runway over turquoise water, with the terminal and control tower below.');
});

/* 3. A race: the Coastline Run gates, flown by the QA bot with real key presses. */
await scene('race', async () => {
  await fly({ x: -120, y: 32, z: 170, heading: Math.PI / 2 }); await frames(p, 12);
  await wait(() => window.__travel.prompt?.id === 'race-start-coastline', null, 10000); await p.keyboard.press('e');
  await wait(() => window.__race.phase === 'menu', null, 10000); await sleep(300); await p.click('.race-menu .primary');
  await wait(() => window.__race.phase === 'countdown', null, 10000); await p.evaluate(() => window.__bot.start());
  await wait(() => window.__race.phase === 'racing', null, 60000); await wait(() => window.__race.run?.k >= 1, null, 60000);
  await play(); await sleep(1500); await still('race', 'Coastline Run: flying the race gates', 'The aircraft flying through a glowing race gate over the coastline, with the next gate visible beyond it.'); await sleep(1300); await hold();
  await p.evaluate(() => { window.__bot.stop(); window.__race.cancel('Race cancelled'); });
  await frames(p, 20);
});

/* 4. Flying to University island. */
await scene('university', async () => {
  const u = isl('education'), from = { x: u.x + 210, z: u.z + 230 };
  await fly({ x: from.x, z: from.z, y: 62, heading: toward(from, u) }); await frames(p, 45);
  await play(); await sleep(1000); await still('university', 'Approaching University island', 'Flying toward University island, its clock tower and lecture halls on a green plateau surrounded by sea.'); await sleep(1200); await hold();
});

/* 5. A manual landing on the home runway: short final, no inputs until the flare, wheel brakes after touchdown. */
await scene('landing', async () => {
  await p.evaluate(() => { const f = window.__flight.current, speed = 24, pitch = .05; window.__flight.current = { ...f, x: 0, z: 118, y: 9 + 9, heading: 0, speed, pitch, bank: 0, sink: Math.sin(pitch) * speed + 1.6, throttle: .18, setting: .18, grounded: false, held: false, airT: 99, assist: 0, mode: 'descent', touch: null, recovering: false, vx: 0, vy: 0, vz: 0 }; });
  await frames(p, 4); await play();
  await wait(() => window.__flight.current.y < 9 + 2.2, null, 20000); await p.keyboard.down('s'); await sleep(500); await p.keyboard.up('s');
  await wait(() => window.__flight.current.grounded, null, 20000); await p.keyboard.down('Space'); await sleep(900); await hold();
  await wait(() => window.__flight.current.speed < .1, null, 30000); await p.keyboard.up('Space');
  const t = await p.evaluate(() => window.__flight.current.lastTouch?.kind ?? window.__flight.current.touch?.kind ?? 'down'); log('touchdown ' + t);
});

/* 6. On foot with a lighthouse supply crate, then out to sea in a boat. */
await scene('boat', async () => {
  await wait(() => window.__travel.prompt?.id === 'exit-plane', null, 20000); await p.keyboard.press('e');
  await wait(() => window.__travel.mode === 'onFoot', null, 20000);
  await p.evaluate(() => window.__missions.debug.force('lh-groceries'));
  const go = async (pts, o = {}) => { await p.evaluate(([pts, o]) => window.__nav.go(pts, o), [pts, o]); await wait(() => window.__nav.done, null, 240000); };
  await go([[-20, 60], [-40, 72]], { tol: .8 }); await play(); await go([[-46.6, 77.6]], { tol: .9 }); await hold();
  await wait(() => window.__travel.prompt?.id?.startsWith('mission-pickup-marina'), null, 20000); await p.keyboard.press('e'); await frames(p, 10);
  const step = await p.evaluate(() => { const b = window.__travel.boats.find(b => b.dock === 'marina'); return [-40 + (b.x + 40) * (.95 / 3.95), b.z]; });
  await go([[-40, 86], [-40, step[1] - 1], step], { tol: .8 });
  await wait(() => window.__travel.prompt?.id?.startsWith('boat-'), null, 20000); await p.keyboard.press('e'); await wait(() => window.__travel.mode === 'boating', null, 20000); await frames(p, 30);
  // The same route the mission QA sails to the lighthouse: out of the marina, then west.
  await p.evaluate(() => window.__nav.go([[-60, 125], [-160, 118], [-300, 108]], { tol: 2.5, slow: 22 }));
  await wait(() => Math.hypot(window.__travel.boats[window.__travel.boat].x + 60, window.__travel.boats[window.__travel.boat].z - 125) < 20, null, 60000);
  await play(); await sleep(1400); await still('boat', 'Taking supplies to the lighthouse by boat', 'A small boat with a supply crate on deck leaving the home island marina for open water.'); await sleep(1200); await hold();
  await p.evaluate(() => { window.__nav.done = true; window.__nav.release(); window.__missions.cancel('Capture done'); });
});

/** Back in the cockpit for the flying scenes, whatever the last scene left behind. */
const toPlane = async () => {
  if (await p.evaluate(() => window.__travel.mode !== 'flying')) { await p.click('.return-button'); await wait(() => window.__travel.mode === 'flying', null, 20000); }
};

/* 7. The project exhibition on Project airspace (README only): walk up to the stands, open one. */
await scene('exhibition', async () => {
  await toPlane();
  await p.evaluate(() => { const f = window.__flight.current; window.__flight.current = { ...f, x: -95, z: 384, y: 9, heading: Math.PI, speed: 0, vx: 0, vy: 0, vz: 0, grounded: true, mode: 'stopped', setting: 0, throttle: 0, touch: null, held: false, recovering: false, airT: 99 }; });
  await frames(p, 20); await wait(() => window.__travel.prompt?.id === 'exit-plane', null, 20000); await p.keyboard.press('e'); await wait(() => window.__travel.mode === 'onFoot', null, 20000);
  const go = async (pts, o = {}) => { await p.evaluate(([pts, o]) => window.__nav.go(pts, o), [pts, o]); await wait(() => window.__nav.done, null, 240000); };
  // Round the analytics sculpture into the courtyard, then face the three stands.
  await go([[-95, 372], [-104, 369], [-104, 360], [-96, 360], [-95, 357.5]], { tol: .8 }); await frames(p, 40); await ui('exhibition');
  await go([[-95, 353.8]], { tol: .5 }); await wait(() => window.__travel.prompt?.id === 'exhibit-archipelago', null, 15000); await frames(p, 10); await ui('exhibit-prompt');
  await p.keyboard.press('e'); await p.waitForSelector('dialog.destination-dialog[open]', { timeout: 10000 }); await sleep(600); await ui('exhibit-panel');
  await p.keyboard.press('Escape'); await sleep(400); await toPlane();
});

/* 8. A storm rolling in. */
await scene('storm', async () => {
  await toPlane();
  const e = isl('experience'), from = { x: e.x - 260, z: e.z - 150 };
  await fly({ x: from.x, z: from.z, y: 70, heading: toward(from, e), held: true, speed: 0 }); await p.evaluate(() => window.__live.force({ weather: 'storm' }));
  await sleep(30000); await fly({ x: from.x, z: from.z, y: 70, heading: toward(from, e) }); await frames(p, 40);
  await play(); await sleep(1200); await still('storm', 'A storm over Career coast', 'Flying through rain under dark storm clouds toward the towers of Career coast island.'); await sleep(1400); await hold();
});

/* 9. Night at Lighthouse point, with the aurora. */
await scene('night', async () => {
  await toPlane();
  await p.evaluate(() => { document.querySelector('button[aria-label="Switch to night"]')?.click(); window.__live.force({ weather: 'clear', event: 'aurora' }); });
  const c = isl('contact'), from = { x: c.x + 250, z: c.z + 170 };
  await fly({ x: from.x, z: from.z, y: 60, heading: toward(from, c), held: true, speed: 0 }); await sleep(26000);
  await fly({ x: from.x, z: from.z, y: 60, heading: toward(from, c) }); await frames(p, 40);
  await play(); await sleep(1200); await still('night', 'Night at Lighthouse point, under the aurora', 'A night flight toward Lighthouse point, the lighthouse beam sweeping the water under green aurora light.'); await sleep(1600); await hold();
});

const out = await p.evaluate(() => window.__rec.stop());
const buf = Buffer.from(out.b64, 'base64'); writeFileSync(`${OUT}/reel.webm`, buf);
writeFileSync(`${OUT}/stills.json`, JSON.stringify({ stills, seconds: +out.seconds.toFixed(1), mime: out.mime, bytes: buf.length, done, skipped }, null, 2));
log(`reel ${out.seconds.toFixed(1)} s, ${(buf.length / 1048576).toFixed(2)} MB, ${out.mime}`);
log(`done: ${done.join(', ')}`); if (skipped.length) log(`skipped: ${skipped.join(' | ')}`);
console.log('page errors', p.errors);
await b.close();
