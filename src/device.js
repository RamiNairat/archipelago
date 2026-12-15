// Which experience a visitor gets first: the 3D world or the conventional portfolio. Pure decision logic plus a
// small browser probe, so the rules can be unit-tested (tests/device.test.mjs).
//
// Three tiers:
//   1. full    the world opens on the landing screen (WebGL 2 on a real GPU, keyboard-sized window).
//   2. offer   the portfolio opens first, with a clear button to launch the world anyway: the visitor asked their
//              device to reduce motion, the device is touch-only, or the browser only has a software renderer.
//   3. none    the portfolio only (no WebGL 2, or a window narrower than 760 px), with the gameplay reel instead.
// A visitor who launches the world from tier 2 is remembered (prefs.world) and goes straight to it next time.

export const MIN_WIDTH = 760;
/** Renderer names that mean "no GPU": the world would run at a few frames per second. */
export const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
/** Portfolio sections and in-page anchors that a link can open directly (rami…vercel.app/#projects). */
export const SECTIONS = ['about', 'education', 'projects', 'experience', 'skills', 'contact'];

/** Map a URL hash to a portfolio section (and an anchor inside it), or null when the hash is not a portfolio link. */
export function sectionFromHash(hash) {
  const h = String(hash || '').replace(/^#/, '').toLowerCase();
  if (!h) return null;
  if (h === 'portfolio') return { section: 'about' };
  if (SECTIONS.includes(h)) return { section: h };
  if (/^project-(meridian|archipelago|tracker)$/.test(h) || h === 'gameplay') return { section: 'projects', anchor: h };
  return null;
}

/**
 * @param {{webgl2:boolean, software:boolean, reduced:boolean, width:number, touchOnly:boolean, hash?:string, force?:boolean, remembered?:boolean}} c
 * @returns {{view:'world'|'portfolio', tier:'full'|'offer'|'none', reason:'ok'|'link'|'reduced'|'touch'|'software'|'nowebgl'|'narrow', canLaunch:boolean}}
 */
export function chooseView(c) {
  if (!c.webgl2) return { view: 'portfolio', tier: 'none', reason: 'nowebgl', canLaunch: false };
  if (c.width < MIN_WIDTH) return { view: 'portfolio', tier: 'none', reason: 'narrow', canLaunch: false };
  const soft = c.reduced ? 'reduced' : c.touchOnly ? 'touch' : c.software ? 'software' : null;
  const tier = soft ? 'offer' : 'full';
  // A shared portfolio link (#projects…) opens the portfolio; the world stays one click away.
  if (sectionFromHash(c.hash)) return { view: 'portfolio', tier, reason: 'link', canLaunch: true };
  if (c.force || !soft || c.remembered) return { view: 'world', tier, reason: 'ok', canLaunch: true };
  return { view: 'portfolio', tier, reason: soft, canLaunch: true };
}

/** What the portfolio says about the world for each reason. Plain words, no blame. */
export const REASON_COPY = {
  nowebgl: 'The interactive world needs WebGL 2, which this browser does not provide. Everything professional is here, and the reel below shows the world in motion.',
  narrow: 'The interactive world needs a keyboard and a window at least 760 px wide. Everything is here, and the reel shows the world in motion.',
  reduced: 'Your device asks for reduced motion, so the portfolio opened first. The world is still here if you want it, with a calmer camera.',
  touch: 'This looks like a touch device. The world is flown with a keyboard, so the portfolio opened first.',
  software: 'This browser is drawing graphics without a GPU (hardware acceleration may be off), so the world would run slowly. The portfolio opened first.',
  failed: 'The 3D view stopped (the graphics context was lost or failed to start). Everything is here in the portfolio.',
  slow: 'The world was taking a long time to load, so here is the portfolio.',
};

/** Probe the browser once. Safe on any browser: every failure means "no". */
export function probeDevice(win = globalThis.window) {
  const out = { webgl2: false, software: false, renderer: '', reduced: false, touchOnly: false, width: 0 };
  if (!win || !win.document) return out;
  out.width = win.innerWidth;
  try { out.reduced = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { /* old browser */ }
  try { out.touchOnly = !!win.matchMedia?.('(pointer: coarse)').matches && !win.matchMedia?.('(any-pointer: fine)').matches; } catch { /* old browser */ }
  try {
    const c = win.document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (gl) {
      out.webgl2 = true;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      out.renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      // Chrome and Firefox refuse this flag when they would fall back to a software rasteriser.
      const strict = win.document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
      out.software = !strict || SOFTWARE_RENDERER.test(out.renderer);
      strict?.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { out.webgl2 = false; }
  return out;
}
