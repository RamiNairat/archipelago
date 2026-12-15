import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Plane, Play, X } from 'lucide-react';
import { Portfolio, type WorldAccess } from './ui/Portfolio';
import { chooseView, probeDevice, sectionFromHash, REASON_COPY, MIN_WIDTH } from './device.js';
import { peekPrefs } from './save/peek.js';
import { destinations, PROFILE, type DestinationId } from './data/portfolio';

// The shell. It decides what a visitor sees first (device.js) and only downloads the 3D world when it is needed:
// a visitor who opens the portfolio never loads three.js, the island layout or the game systems.
const WorldApp = lazy(() => import('./WorldApp'));
const loadAudio = () => import('./audio').then(m => m.audio);
const loadSave = () => import('./save').then(m => m.save);
type Why = keyof typeof REASON_COPY;

/** If the world's code fails to load (offline, a bad deploy), fall back to the portfolio instead of a blank page. */
class WorldBoundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Shown while the world's code downloads: the same departure card the world uses, with the direct route beside it. */
function Departure({ onPortfolio }: { onPortfolio: () => void }) {
  return <div className="shell-loading">
    <div className="loading-flight" role="status"><span>YYZ · TORONTO</span><Plane size={28} aria-hidden="true" /><strong>LOADING THE WORLD</strong><small>PREPARING FOR DEPARTURE</small></div>
    <button className="skip-boarding portfolio-route" onClick={onPortfolio}>Prefer the direct route? <span>View the professional portfolio <ArrowUpRight size={14} aria-hidden="true" /></span></button>
  </div>;
}

export default function App() {
  const [device] = useState(probeDevice);
  const [start] = useState(() => {
    const q = new URLSearchParams(location.search);
    const choice = chooseView({ ...device, hash: location.hash, force: q.has('world') || q.has('debug'), remembered: peekPrefs().world });
    return { choice, link: sectionFromHash(location.hash) };
  });
  const [view, setView] = useState(start.choice.view);
  const [section, setSection] = useState<{ id: DestinationId; anchor?: string }>({ id: (start.link?.section ?? 'about') as DestinationId, anchor: start.link?.anchor });
  // The note only appears when it offers a choice (the world is one click away) or explains a failure. Where the
  // world cannot run at all (no WebGL 2, a narrow window) the gameplay section says so inline instead.
  const [why, setWhy] = useState<Why | null>(start.choice.view === 'portfolio' && start.choice.tier === 'offer' && start.choice.reason !== 'link' ? start.choice.reason as Why : null);
  const [beenInWorld, setBeenInWorld] = useState(view === 'world');
  const [width, setWidth] = useState(() => innerWidth);
  useEffect(() => { const r = () => setWidth(innerWidth); addEventListener('resize', r); return () => removeEventListener('resize', r); }, []);
  const canLaunch = start.choice.canLaunch && width >= MIN_WIDTH;

  const launch = () => {
    // Remember the choice on devices that open the portfolio first, so next time the world opens directly.
    if (start.choice.tier === 'offer') void loadSave().then(s => s.update(() => ({ prefs: { world: true } })));
    history.replaceState(null, '', location.pathname + location.search);
    setWhy(null); setBeenInWorld(true); setView('world');
  };
  const toPortfolio = (id: DestinationId = 'about', anchor?: string) => { setSection({ id, anchor }); setView('portfolio'); };
  const worldFailed = (w: 'failed' | 'slow') => { setWhy(w); toPortfolio(); };

  // A portfolio link typed or pasted while the page is open (#projects, #contact…).
  useEffect(() => {
    const h = () => { const s = sectionFromHash(location.hash); if (s) toPortfolio(s.section as DestinationId, s.anchor); };
    addEventListener('hashchange', h); return () => removeEventListener('hashchange', h);
  }, []);
  useEffect(() => {
    const name = destinations.find(d => d.id === section.id)?.name;
    document.title = view === 'world' || section.id === 'about' || !name ? PROFILE.pageTitle : `${name} | ${PROFILE.pageTitle}`;
  }, [view, section]);

  // Music on the portfolio page: opt-in, remembered. The audio engine loads only when it is wanted.
  const [sound, setSound] = useState(() => peekPrefs().sound);
  // Back from the world, the store is already loaded and knows the latest choice (writes are debounced).
  useEffect(() => { if (view === 'portfolio' && beenInWorld) void loadSave().then(s => setSound(s.get().prefs.sound)); }, [view, beenInWorld]);
  const toggleSound = () => { const next = !sound; setSound(next); void loadAudio().then(a => { a.setScene(false); a.setEnabled(next); }); };
  useEffect(() => {
    if (view !== 'portfolio' || !sound) return;
    // A returning visitor who chose music: start it at their first click or key press (browsers require one).
    const first = () => { void loadAudio().then(a => { a.setScene(false); if (a.wanted) a.setEnabled(true, false); }); };
    addEventListener('pointerdown', first, { once: true, capture: true }); addEventListener('keydown', first, { once: true, capture: true });
    return () => { removeEventListener('pointerdown', first, { capture: true }); removeEventListener('keydown', first, { capture: true }); };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  if (view === 'world') return <WorldBoundary onFail={() => worldFailed('failed')}>
    <Suspense fallback={<Departure onPortfolio={() => toPortfolio()} />}><WorldApp onPortfolio={toPortfolio} onFail={worldFailed} /></Suspense>
  </WorldBoundary>;

  const unavailable: Why = !device.webgl2 ? 'nowebgl' : 'narrow';
  const world: WorldAccess = { available: canLaunch, onLaunch: launch, note: canLaunch ? undefined : REASON_COPY[unavailable] };
  const notice = why && <div className="portfolio-notice" role="status">
    <p><strong>{why === 'failed' || why === 'slow' ? 'The 3D world is unavailable right now.' : canLaunch ? 'There is an interactive version of this portfolio.' : 'The interactive world is not available on this device.'}</strong>{REASON_COPY[why]}</p>
    <div className="actions">
      {canLaunch ? <button onClick={launch}><Plane size={15} aria-hidden="true" />{why === 'failed' || why === 'slow' ? 'Try the world again' : 'Explore the interactive world'}</button>
        : <button onClick={() => toPortfolio('projects', 'gameplay')}><Play size={15} aria-hidden="true" />Watch the gameplay</button>}
      <button className="ghost" onClick={() => setWhy(null)} aria-label="Dismiss this note"><X size={15} aria-hidden="true" /></button>
    </div>
  </div>;
  return <Portfolio initial={section.id} anchor={section.anchor} world={world} onBack={beenInWorld && canLaunch ? launch : undefined} sound={sound} onSound={toggleSound} notice={notice || undefined} />;
}
