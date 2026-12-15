import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseView, sectionFromHash, probeDevice, MIN_WIDTH, REASON_COPY, SOFTWARE_RENDERER } from '../src/device.js';
import { peekPrefs, PEEK_KEY } from '../src/save/peek.js';
import { createStore, SAVE_KEY } from '../src/save/save.js';

// Who sees the 3D world first, and who gets the portfolio (with a way back to the world where it can run).
const good = { webgl2: true, software: false, reduced: false, width: 1440, touchOnly: false };

test('a capable desktop browser opens the world', () => {
  assert.deepEqual(chooseView(good), { view: 'world', tier: 'full', reason: 'ok', canLaunch: true });
});

test('no WebGL 2 or a narrow window: the portfolio only, no broken launch button', () => {
  assert.deepEqual(chooseView({ ...good, webgl2: false }), { view: 'portfolio', tier: 'none', reason: 'nowebgl', canLaunch: false });
  assert.deepEqual(chooseView({ ...good, width: MIN_WIDTH - 1 }), { view: 'portfolio', tier: 'none', reason: 'narrow', canLaunch: false });
  assert.equal(chooseView({ ...good, webgl2: false, force: true }).view, 'portfolio', '?world cannot force a device without WebGL 2');
});

test('reduced motion, touch-only and software rendering open the portfolio first, with the world one click away', () => {
  for (const [k, reason] of [['reduced', 'reduced'], ['touchOnly', 'touch'], ['software', 'software']]) {
    const c = chooseView({ ...good, [k]: true });
    assert.equal(c.view, 'portfolio', k); assert.equal(c.reason, reason); assert.equal(c.tier, 'offer'); assert.ok(c.canLaunch);
    assert.ok(REASON_COPY[reason].length > 20);
  }
  assert.equal(chooseView({ ...good, reduced: true, touchOnly: true }).reason, 'reduced', 'the accessibility preference is the one explained');
});

test('the visitor’s own choice wins next time: launched once, remembered', () => {
  assert.equal(chooseView({ ...good, reduced: true, remembered: true }).view, 'world');
  assert.equal(chooseView({ ...good, software: true, force: true }).view, 'world', '?world opens it on demand');
});

test('a shared portfolio link opens the portfolio, even on a capable desktop', () => {
  for (const h of ['#projects', '#contact', '#project-meridian', '#gameplay', '#portfolio']) {
    const c = chooseView({ ...good, hash: h }); assert.equal(c.view, 'portfolio', h); assert.ok(c.canLaunch);
  }
  assert.equal(chooseView({ ...good, hash: '#nothing-here' }).view, 'world');
});

test('hashes map to sections and anchors', () => {
  assert.deepEqual(sectionFromHash('#portfolio'), { section: 'about' });
  assert.deepEqual(sectionFromHash('#Skills'), { section: 'skills' });
  assert.deepEqual(sectionFromHash('#project-tracker'), { section: 'projects', anchor: 'project-tracker' });
  assert.deepEqual(sectionFromHash('#gameplay'), { section: 'projects', anchor: 'gameplay' });
  assert.equal(sectionFromHash(''), null); assert.equal(sectionFromHash('#project-nope'), null);
});

test('software renderers are recognised, real GPUs are not', () => {
  for (const r of ['Google SwiftShader', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver']) assert.match(r, SOFTWARE_RENDERER, r);
  for (const r of ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Apple M2', 'NVIDIA GeForce RTX 4070/PCIe/SSE2', 'Mali-G78']) assert.doesNotMatch(r, SOFTWARE_RENDERER, r);
});

test('the browser probe never throws: no window, no canvas, a canvas that throws', () => {
  assert.equal(probeDevice(undefined).webgl2, false);
  const win = { innerWidth: 1200, matchMedia: q => ({ matches: q.includes('reduce') }), document: { createElement: () => ({ getContext: () => { throw new Error('blocked'); } }) } };
  const d = probeDevice(win); assert.equal(d.webgl2, false); assert.equal(d.reduced, true); assert.equal(d.width, 1200);
  const sw = { innerWidth: 1200, matchMedia: () => ({ matches: false }), document: { createElement: () => ({ getContext: (k, o) => o?.failIfMajorPerformanceCaveat ? null : { getExtension: () => null, getParameter: () => 'WebKit WebGL', RENDERER: 1 } }) } };
  const s = probeDevice(sw); assert.equal(s.webgl2, true); assert.equal(s.software, true, 'refusing the performance-caveat context means software rendering');
});

test('the shell’s save peek agrees with the real save store', () => {
  assert.equal(PEEK_KEY, SAVE_KEY);
  const mem = o => ({ m: new Map(Object.entries(o)), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); }, removeItem(k) { this.m.delete(k); } });
  const cases = [{}, { 'rn-sound': 'on' }, { 'rn-sound': 'off' }, { [SAVE_KEY]: JSON.stringify({ v: 3, prefs: { sound: true, world: true } }) }, { [SAVE_KEY]: JSON.stringify({ v: 1, prefs: { sound: false } }), 'rn-sound': 'on' }, { [SAVE_KEY]: '{broken' }];
  for (const c of cases) {
    const real = createStore(mem(c), { schedule() { }, cancel() { } }).get().prefs, peek = peekPrefs(mem(c));
    assert.equal(peek.sound, real.sound, JSON.stringify(c)); assert.equal(peek.world, real.world, JSON.stringify(c));
  }
  assert.deepEqual(peekPrefs(null), { sound: false, world: false });
});
