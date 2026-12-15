// The professional portfolio at eight viewports in Chromium, Firefox and WebKit: every section, horizontal
// overflow, text contrast (WCAG AA), images loaded, keyboard order and a visible focus ring, page errors.
// Screenshots go to qa/shots/sweep/. Needs a server: npm run dev (5173) or BASE=... Run: node qa/headless/portfolio-sweep.mjs [chromium,firefox,webkit]
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:5173', OUT = 'qa/shots/sweep'; mkdirSync(OUT, { recursive: true });
const SIZES = [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [768, 1024], [390, 844], [375, 812], [320, 568]];
const SECTIONS = ['about', 'education', 'projects', 'experience', 'skills', 'contact'];
const engines = { chromium, firefox, webkit }, pick = (process.argv[2] || 'chromium,firefox,webkit').split(',');
let pass = 0, fail = 0; const issues = []; const ok = (c, m) => { if (c) pass++; else { fail++; issues.push(m); console.log('FAIL', m); } };

// Runs in the page: what a visitor would trip over.
const audit = () => {
  const vw = document.documentElement.clientWidth, out = { overflow: [], contrast: [], images: [] };
  if (document.documentElement.scrollWidth > vw + 1) out.overflow.push(`page ${document.documentElement.scrollWidth}>${vw}`);
  const scope = document.querySelector('.portfolio') || document.body;
  for (const el of scope.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
    // Children of a scroll container (the mobile section strip, code samples) are clipped by it on purpose.
    const clipped = () => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible' && e.getBoundingClientRect().right <= vw + 1) return true; } return false; };
    if (r.right > vw + 1 && !el.closest('.sr-only') && !clipped()) out.overflow.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right ${Math.round(r.right)}>${vw}`);
  }
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const rgb = s => { const m = s.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && (c[3] ?? 1) > .5) return c; if (getComputedStyle(e).backgroundImage !== 'none') return null; } return [255, 255, 255]; };
  const seen = new Set();
  for (const el of scope.querySelectorAll('*')) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width || cs.visibility === 'hidden' || +cs.opacity < .5 || el.closest('.sr-only, svg')) continue;
    const fg = rgb(cs.color), bg = bgOf(el); if (!fg || !bg) continue;
    const a = lum(fg.slice(0, 3)), b = lum(bg.slice(0, 3)), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) { const k = `${el.tagName}.${el.className} ${ratio.toFixed(2)}`; if (!seen.has(k)) { seen.add(k); out.contrast.push(`${k} "${el.textContent.trim().slice(0, 30)}"`); } }
  }
  for (const img of scope.querySelectorAll('img')) { const r = img.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0 && img.complete && !img.naturalWidth) out.images.push(img.src); }
  return out;
};

for (const name of pick) {
  const b = await engines[name].launch();
  for (const [w, h] of SIZES) {
    const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/i.test(m.text())) errs.push(m.text()); });
    const tag = `${name} ${w}x${h}`;
    try {
      await p.goto(`${BASE}/#about`); await p.waitForSelector('#section-title', { timeout: 30000 });
      for (const s of SECTIONS) {
        await p.evaluate(s => { location.hash = '#' + s; }, s); await p.waitForFunction(s => location.hash.includes(s) || s === 'about', s); await p.waitForTimeout(350);
        await p.evaluate(async () => { const m = document.querySelector('.portfolio-main'); const st = (m && m.scrollHeight > m.clientHeight) ? m : document.scrollingElement; for (let y = 0; y < st.scrollHeight; y += 700) { st.scrollTop = y; await new Promise(r => setTimeout(r, 60)); } st.scrollTop = 0; });
        const a = await p.evaluate(audit);
        ok(!a.overflow.length, `${tag} ${s}: horizontal overflow ${a.overflow.slice(0, 3).join('; ')}`);
        ok(!a.contrast.length, `${tag} ${s}: low contrast ${a.contrast.slice(0, 4).join('; ')}`);
        ok(!a.images.length, `${tag} ${s}: broken images ${a.images.slice(0, 2).join(' ')}`);
        if (name === 'chromium' || ['about', 'projects'].includes(s)) await p.screenshot({ path: `${OUT}/${name}-${w}x${h}-${s}.png`, animations: 'disabled', fullPage: w < 760 && s === 'about' });
      }
      if (w >= 1024) { // Keyboard: the skip link comes first, focus is always visible.
        await p.goto(`${BASE}/?fresh=${Date.now()}#about`); await p.waitForSelector('#section-title'); // A new query string forces a real reload. Safari's Tab skips links by default (links need Option+Tab, which
        // Playwright's WebKit on Windows does not map), so in WebKit the first Tab must land on the first button instead.
        const TAB = 'Tab'; await p.keyboard.press(TAB);
        const first = await p.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), cls: document.activeElement?.className, isFirstButton: document.activeElement === document.querySelector('button') }));
        if (name === 'webkit') ok(first.isFirstButton, `${tag}: first Tab lands on the first button (got "${first.text}")`);
        else ok(/skip/i.test(first.text ?? '') || /skip/.test(first.cls ?? ''), `${tag}: first Tab lands on the skip link (got "${first.text}")`);
        let invisible = 0;
        for (let i = 0; i < 14; i++) { await p.keyboard.press(TAB); const v = await p.evaluate(() => { const e = document.activeElement, cs = e && getComputedStyle(e); return !e || e === document.body || cs.outlineStyle !== 'none' || cs.boxShadow !== 'none'; }); if (!v) invisible++; }
        ok(invisible === 0, `${tag}: ${invisible} focused elements without a visible focus style`);
      }
      ok(errs.length === 0, `${tag}: page errors ${errs.slice(0, 2).join(' | ')}`);
    } catch (e) { ok(false, `${tag}: ${e.message.split('\n')[0]}`); }
    await c.close();
  }
  await b.close(); console.log(`${name} done`);
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
