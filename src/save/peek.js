// A read-only glance at the two preferences the portfolio shell needs before anything else loads: music and
// "open the world directly". The full save store (save.js) pulls in the race and mission rules, which pull in
// the island layout, so the shell peeks here and loads the real store only when it has to write.
// Same rules as save.js sanitize(): tests/save.test.mjs checks the two agree.
export const PEEK_KEY = 'rn-world-save';
const LEGACY_SOUND_KEY = 'rn-sound';

/** @param {{getItem(k:string):string|null}|null} [storage] */
export function peekPrefs(storage) {
  const out = { sound: false, world: false };
  try {
    const s = storage === undefined ? globalThis.localStorage : storage;
    if (!s) return out;
    let p = {};
    try { const o = JSON.parse(s.getItem(PEEK_KEY) ?? 'null'); if (o && typeof o === 'object' && o.prefs && typeof o.prefs === 'object') p = o.prefs; } catch { /* damaged save: defaults */ }
    const legacy = s.getItem(LEGACY_SOUND_KEY);
    out.sound = typeof p.sound === 'boolean' ? p.sound : legacy === 'on' ? true : false;
    out.world = p.world === true;
  } catch { /* storage blocked */ }
  return out;
}
