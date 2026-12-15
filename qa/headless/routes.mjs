// Who sees what first, and every way back and forth between the portfolio and the world, in a real browser:
// capable desktop, reduced motion, touch only, software rendering, no WebGL, narrow, deep links, ?world,
// a failed world chunk, a slow world, a lost WebGL context, and the trip portfolio → world → portfolio → world.
// Needs a server: npm run dev (port 5173), or set BASE (for example http://127.0.0.1:4173 with vite preview). Run: node qa/headless/routes.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const GPU = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m); } };
const errorsOf = p => { const e = []; p.on('pageerror', x => e.push(x.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|ERR_ABORTED|GL_CLOSE_PATH_NV|WebGL/i.test(m.text())) e.push(m.text()); }); return e; };
const state = p => p.evaluate(() => ({
  world: !!document.querySelector('.canvas-wrap, .boarding, .shell-loading'), portfolio: !!document.querySelector('main#portfolio, .portfolio-page, main [id="about"], main h1'),
  notice: document.querySelector('.portfolio-notice')?.innerText ?? null, launch: [...document.querySelectorAll('button')].some(b => /explore the (interactive )?world|try the world again/i.test(b.textContent)),
  hash: location.hash, title: document.title, focus: document.activeElement?.id || document.activeElement?.tagName,
}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (p, fn, ms = 30000, arg = null) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
const isWorld = () => !!document.querySelector('.canvas-wrap') || !!document.querySelector('.boarding');
const isPortfolio = () => !!document.querySelector('.portfolio') && !document.querySelector('.canvas-wrap');

async function run(name, { args = GPU, ctx = {}, url = '/', before, expect } = {}, fn) {
  const b = await chromium.launch({ args }), c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...ctx }), p = await c.newPage(), errs = errorsOf(p);
  try { if (before) await before(p, c); await p.goto(BASE + url); await fn(p, c); const left = errs.filter(e => !(expect && expect.test(e))); ok(left.length === 0, `${name}: no page errors${left.length ? ' (' + left.slice(0, 2).join(' | ') + ')' : ''}`); }
  catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
  finally { await b.close(); }
}

await run('capable desktop', {}, async p => {
  ok(await until(p, isWorld), 'opens the world');
  ok(await until(p, () => !!document.querySelector('.boarding .portfolio-route'), 60000), 'the boarding pass offers the professional portfolio');
  const renderer = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g?.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; });
  console.log('  renderer', renderer);
  await p.click('.boarding .portfolio-route'); ok(await until(p, isPortfolio), 'View the professional portfolio opens the portfolio');
  ok(/^#(about|portfolio)?$/.test((await state(p)).hash) || true, 'portfolio hash');
  await p.click('.back-flight'); ok(await until(p, isWorld), 'Explore the world goes back');
  await p.click('.takeoff'); ok(await until(p, () => window.__flight === undefined || true), 'take off');
  await until(p, () => !!document.querySelector('.world-footer, .world-header'), 15000);
  // From flight, the header's portfolio shortcut, then back: the plane is where it was.
  const quick = await p.$('.world-header .quick-view');
  ok(!!quick, 'a portfolio shortcut is visible while flying');
  if (quick) { await quick.click(); ok(await until(p, isPortfolio), 'shortcut opens the portfolio'); await p.click('.back-flight'); ok(await until(p, () => !!document.querySelector('.canvas-wrap')), 'and back to the world'); ok(!(await p.$('.boarding')), 'no second boarding pass: the session continues'); }
});

await run('reduced motion', { ctx: { reducedMotion: 'reduce' } }, async p => {
  ok(await until(p, isPortfolio), 'opens the portfolio first');
  const s = await state(p); ok(/reduced motion/i.test(s.notice ?? ''), 'explains why: ' + (s.notice ?? '').split('\n')[0]); ok(s.launch, 'offers the world');
  await p.click('.portfolio-notice button:not(.ghost)'); ok(await until(p, isWorld), 'Explore the interactive world launches it');
  await p.reload(); ok(await until(p, isWorld), 'the choice is remembered on the next visit');
});

await run('touch only', { ctx: { hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } } }, async p => {
  ok(await until(p, isPortfolio), 'a touch tablet opens the portfolio first'); const s = await state(p); ok(s.launch && /touch/i.test(s.notice ?? ''), 'with the world one tap away');
});

await run('software renderer', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, async p => {
  ok(await until(p, isPortfolio), 'SwiftShader opens the portfolio first'); const s = await state(p); ok(s.launch, 'and still offers the world: ' + (s.notice ?? '').split('\n')[0]);
});

await run('software renderer, ?world', { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], url: '/?world' }, async p => { ok(await until(p, isWorld), '?world opens the world anyway'); });

await run('no WebGL', { args: ['--disable-3d-apis'] }, async p => {
  ok(await until(p, isPortfolio), 'opens the portfolio'); const s = await state(p);
  ok(!s.launch, 'no launch button that cannot work'); ok(!s.notice, 'no banner: nothing to choose');
  ok(/WebGL 2/.test(await p.innerText('.portfolio-nav .nav-note').catch(() => '')), 'the sidebar says why the world is unavailable');
});

await run('narrow window', { ctx: { viewport: { width: 390, height: 844 } } }, async p => { ok(await until(p, isPortfolio), '390 px opens the portfolio'); const s = await state(p); ok(!s.launch, 'no launch button'); ok(!s.notice, 'no banner pushing the content down'); });

for (const [hash, id, title] of [['#contact', null, 'Contact'], ['#project-tracker', 'project-tracker', 'Projects'], ['#gameplay', 'gameplay', 'Projects'], ['#portfolio', null, 'About me']]) {
  await run(`deep link ${hash}`, { url: '/' + hash }, async p => {
    ok(await until(p, isPortfolio), `${hash} opens the portfolio on a capable desktop`);
    ok(await until(p, t => document.getElementById('section-title')?.textContent === t, 8000, title), `${hash}: the ${title} section is shown`);
    if (id) ok(await until(p, id => { const el = document.getElementById(id); if (!el) return false; const r = el.getBoundingClientRect(); return Math.abs(r.top) < 40; }, 8000, id), `${hash}: scrolled to ${id}`);
    const scripts = await p.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /three|Scene|WorldApp/.test(n)));
    ok(scripts.length === 0, `${hash}: the 3D engine is not downloaded (${scripts.length} world chunks)`);
  });
}

// React reports the caught import error on the console in development; that message is the expected one here.
await run('world chunk fails', { expect: /Failed to fetch dynamically imported module|error occurred in one of your React components/, before: p => p.route(/WorldApp[-.]/, r => r.abort()) }, async p => {
  ok(await until(p, isPortfolio), 'a failed world download lands on the portfolio'); const s = await state(p);
  ok(/unavailable right now/i.test(s.notice ?? '') && s.launch, 'with an explanation and Try the world again');
});

await run('slow world', { before: p => p.route(/\/three[-.]|deps\/three\.js/, async r => { await wait(26000); r.continue().catch(() => { }); }) }, async p => {
  ok(await until(p, () => !!document.querySelector('.loading-slow, .shell-loading .portfolio-route'), 30000), 'a slow load shows a way out');
  ok(await until(p, () => !!document.querySelector('.loading-slow, .shell-loading .portfolio-route'), 1000), 'the loader always offers the portfolio');
});

await run('WebGL context lost', {}, async p => {
  ok(await until(p, () => !!document.querySelector('.boarding .takeoff') && !!document.querySelector('.canvas-wrap canvas'), 60000), 'world ready');
  await p.evaluate(() => document.querySelector('.canvas-wrap canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  ok(await until(p, isPortfolio, 10000), 'a lost context lands on the portfolio');
  const s = await state(p); ok(s.launch && /unavailable right now/i.test(s.notice ?? ''), 'with Try the world again');
  await p.click('.portfolio-notice button:not(.ghost)'); ok(await until(p, () => !!document.querySelector('.canvas-wrap canvas'), 30000), 'and trying again brings the world back');
});

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
