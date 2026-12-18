import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Download, X, Mail, ArrowLeft, ArrowRight, Volume2, VolumeX, Plane, Github, Linkedin, Play, Info } from 'lucide-react';
import { destinations, EXPERIENCE, SKILLS, LINKS, PROFILE, EDUCATION, ABOUT, PROJECTS, MERIDIAN_PAIRED, repoUrl, demoUrl, type DestinationId, type Project, type ProjectId } from '../data/portfolio';
import { GAMEPLAY } from '../data/gameplay';
import '../portfolio.css';

/** What the portfolio knows about the 3D world on this device: can it be launched, and if not, why not. */
export type WorldAccess = { available: boolean; note?: string; onLaunch?: () => void };
type Ctx = { mode: 'page' | 'dialog'; world?: WorldAccess; go?: (id: DestinationId, anchor?: string) => void; focus?: ProjectId };

const ext = { target: '_blank', rel: 'noreferrer' } as const;
function Tags({ items, label }: { items: string[]; label?: string }) { return <ul className="tags" aria-label={label}>{items.map(t => <li key={t}>{t}</li>)}</ul>; }

/** Resume, GitHub, LinkedIn and email: one row, the same everywhere. */
function ProfileLinks({ compact }: { compact?: boolean }) {
  return <div className={`profile-links ${compact ? 'compact' : ''}`}>
    <a href={LINKS.resume} {...ext} className="primary"><Download size={16} aria-hidden="true" />Download resume<span className="sr-only"> (PDF, opens in a new tab)</span></a>
    <a href={LINKS.github} {...ext}><Github size={16} aria-hidden="true" />GitHub<span className="sr-only"> (opens in a new tab)</span></a>
    <a href={LINKS.linkedin} {...ext}><Linkedin size={16} aria-hidden="true" />LinkedIn<span className="sr-only"> (opens in a new tab)</span></a>
    <a href={`mailto:${LINKS.email}`}><Mail size={16} aria-hidden="true" />Email</a>
  </div>;
}

/* ------------------------------------------------------------------- about */
function About({ go, mode }: Ctx) {
  return <>
    <p className="eyebrow">{PROFILE.shortLocation.toUpperCase()} · UNIVERSITY OF TORONTO MISSISSAUGA</p>
    <h2>Curious by nature.<br /><em>Builder by choice.</em></h2>
    <p className="lead">{ABOUT.intro}</p>
    <p>{ABOUT.more}</p>
    <dl className="fact-grid stats">{ABOUT.stats.map(s => <div key={s.value}><dt>{s.label}</dt><dd><strong>{s.value}</strong><span className="stat-note">{s.note}</span></dd></div>)}</dl>
    <div className="about-actions">
      {go && <button className="primary" onClick={() => go('projects')}>View projects <ArrowRight size={16} aria-hidden="true" /></button>}
      <a href={LINKS.resume} {...ext}><Download size={16} aria-hidden="true" />Download resume<span className="sr-only"> (PDF, opens in a new tab)</span></a>
      <a href={LINKS.github} {...ext}><Github size={16} aria-hidden="true" />GitHub<span className="sr-only"> (opens in a new tab)</span></a>
      <a href={LINKS.linkedin} {...ext}><Linkedin size={16} aria-hidden="true" />LinkedIn<span className="sr-only"> (opens in a new tab)</span></a>
      {go ? <button className="link-button" onClick={() => go('contact')}><Mail size={16} aria-hidden="true" />Contact</button> : <a href={`mailto:${LINKS.email}`}><Mail size={16} aria-hidden="true" />Contact</a>}
    </div>
    {mode === 'page' && <section className="glance" aria-labelledby="glance-title">
      <h3 id="glance-title" className="eyebrow">AT A GLANCE</h3>
      <dl>
        <div><dt>Education</dt><dd><strong>{EDUCATION.school}</strong><span>{EDUCATION.degreeShort} · {EDUCATION.line}</span><span>Expected {EDUCATION.expected}</span></dd></div>
        <div><dt>Featured work</dt><dd>{PROJECTS.map(p => go ? <button key={p.id} className="glance-link" onClick={() => go('projects', `project-${p.id}`)}>{p.title}<small>{p.subtitle}</small></button> : <span key={p.id}>{p.title}</span>)}</dd></div>
        <div><dt>Experience</dt><dd>{EXPERIENCE.slice(0, 3).map(e => <span key={e.company}><strong>{e.company}</strong> · {e.role}</span>)}</dd></div>
        <div><dt>Interested in</dt><dd><span>{PROFILE.interests.join(' · ')}</span></dd></div>
      </dl>
    </section>}
  </>;
}

/* --------------------------------------------------------------- education */
function Education() {
  return <>
    <p className="eyebrow">UNIVERSITY ISLAND · 02</p>
    <h2>A foundation for<br /><em>what comes next.</em></h2>
    <article className="education-card">
      <span className="pill">EXPECTED {EDUCATION.expected.toUpperCase()}</span>
      <h3>{EDUCATION.school}</h3>
      <p className="lead">{EDUCATION.degree}</p>
      <dl>
        <div className="degree"><dt>Specialist</dt><dd>{EDUCATION.specialist}</dd></div>
        <div className="degree"><dt>Major</dt><dd>{EDUCATION.major}</dd></div>
        <div className="degree"><dt>Expected</dt><dd>{EDUCATION.expected}</dd></div>
      </dl>
      <p className="muted">{EDUCATION.campus}</p>
    </article>
    <p>Digital Enterprise Management looks at how organizations run on technology and information. Statistics supplies the methods for reasoning about data and uncertainty. My projects sit where the two meet: Meridian treats a purchasing decision as a statistical and business problem at the same time.</p>
  </>;
}

/* ---------------------------------------------------------------- projects */
/** Meridian's 64 paired trials, sorted: a bar per scenario, above the line where the optimizer earned more than greedy.
 *  Wins and losses differ in fill pattern and position as well as colour, so the chart reads without colour. */
function PairedChart() {
  const d = [...MERIDIAN_PAIRED].sort((a, b) => b - a), W = 640, H = 220, pad = { l: 46, r: 12, t: 16, b: 30 };
  const max = 160, y = (v: number) => pad.t + (max - v) / (2 * max) * (H - pad.t - pad.b), bw = (W - pad.l - pad.r) / d.length;
  const mean = d.reduce((a, b) => a + b, 0) / d.length, wins = d.filter(v => v > 0).length;
  return <figure className="paired-chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="paired-title paired-desc">
      <title id="paired-title">Optimizer minus greedy contribution in each of 64 paired simulation scenarios</title>
      <desc id="paired-desc">{`${wins} scenarios above zero where the optimizer earned more, ${d.length - wins} below zero where greedy earned more. Largest gain CAD ${d[0].toFixed(2)}, largest loss CAD ${d[d.length - 1].toFixed(2)}, mean CAD ${mean.toFixed(2)}.`}</desc>
      <defs><pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#f3ecd9" /><line x1="0" y1="0" x2="0" y2="4" stroke="#9a6a2f" strokeWidth="1.6" /></pattern></defs>
      {[-150, -100, -50, 0, 50, 100, 150].map(v => <g key={v}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v ? 'grid' : 'zero'} /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{v > 0 ? `+${v}` : v}</text></g>)}
      {d.map((v, i) => <rect key={i} x={pad.l + i * bw + .6} width={Math.max(1, bw - 1.2)} y={v > 0 ? y(v) : y(0)} height={Math.abs(y(v) - y(0))} className={v > 0 ? 'win' : 'loss'} fill={v > 0 ? undefined : 'url(#hatch)'} />)}
      <line x1={pad.l} x2={W - pad.r} y1={y(mean)} y2={y(mean)} className="mean" />
      <text x={W - pad.r} y={y(mean) - 6} textAnchor="end" className="mean-label">mean +{mean.toFixed(2)}</text>
      <text x={pad.l + 34} y={pad.t + 12} className="annot">▲ {wins} optimizer wins</text>
      <text x={W - pad.r - 4} y={H - pad.b - 8} textAnchor="end" className="annot">▼ {d.length - wins} greedy wins</text>
      <text x={pad.l} y={H - 8} className="axis">64 scenarios, sorted by difference · CAD per four-week trial</text>
    </svg>
    <figcaption>Chart drawn from Meridian’s saved strict research run (synthetic retailer). Solid bars above the line: the optimizer earned more. Hatched bars below: greedy earned more.</figcaption>
  </figure>;
}

function Gallery({ shots, label }: { shots: Project['screens']; label: string }) {
  const [i, setI] = useState(0), s = shots[i];
  if (!s) return null;
  return <figure className="gallery" aria-label={label}>
    <a className="gallery-main" href={s.src} {...ext} aria-label={`${s.caption}: open full size in a new tab`}><img src={s.src} width={s.w} height={s.h} alt={s.alt} loading="lazy" decoding="async" /></a>
    <figcaption><span className="shot-kind">Application screenshot</span> {s.caption}</figcaption>
    {shots.length > 1 && <div className="thumbs" role="group" aria-label={`${label}: choose a screenshot`}>{shots.map((t, k) => <button key={t.src} aria-pressed={k === i} onClick={() => setI(k)} aria-label={`Show ${t.caption}`}><img src={t.src.replace(/\.webp$/, "-thumb.webp")} alt="" width={360} height={Math.round(360 * t.h / t.w)} loading="lazy" decoding="async" /><span>{t.caption}</span></button>)}</div>}
  </figure>;
}

/** The gameplay reel and real in-engine stills. Nothing large loads until the visitor presses play. */
export function GameplayShowcase({ world, compact }: { world?: WorldAccess; compact?: boolean }) {
  const [play, setPlay] = useState(false), video = useRef<HTMLVideoElement>(null);
  // The poster button goes away on play: hand focus to the player so keyboard users keep their place.
  useEffect(() => { if (play) { video.current?.focus(); video.current?.play().catch(() => { }); } }, [play]);
  return <section className={`showcase ${compact ? 'compact' : ''}`} id="gameplay" aria-labelledby="gameplay-title">
    <div className="showcase-head"><h4 id="gameplay-title">Gameplay</h4><span>Recorded in the engine on this site. No audio.</span></div>
    {GAMEPLAY.reel && <div className="reel">
      {play ? <video ref={video} controls muted playsInline preload="metadata" poster={GAMEPLAY.reel.poster} width={GAMEPLAY.reel.w} height={GAMEPLAY.reel.h} aria-label={GAMEPLAY.reel.alt}>
        {GAMEPLAY.reel.sources.map(s => <source key={s.src} src={s.src} type={s.type} />)}
        <a href={GAMEPLAY.reel.sources[0].src}>Download the gameplay video</a>
      </video> : <button className="reel-poster" onClick={() => setPlay(true)} aria-label={`Play gameplay video, ${GAMEPLAY.reel.duration} seconds, no sound`}>
        <img src={GAMEPLAY.reel.poster} alt="" width={GAMEPLAY.reel.w} height={GAMEPLAY.reel.h} loading="lazy" decoding="async" />
        <span className="play"><Play size={20} aria-hidden="true" />Play reel · {GAMEPLAY.reel.duration}s</span>
      </button>}
    </div>}
    <ul className="stills">{GAMEPLAY.stills.map(s => <li key={s.src}><img src={s.src} width={s.w} height={s.h} alt={s.alt} loading="lazy" decoding="async" /><span>{s.caption}</span></li>)}</ul>
    {world && !world.available && world.note && <p className="world-note-inline"><Info size={15} aria-hidden="true" />{world.note}</p>}
  </section>;
}

function Flow({ steps, label }: { steps: string[]; label: string }) {
  return <ol className="flow" aria-label={label}>{steps.map((s, i) => <li key={s}><span>{String(i + 1).padStart(2, '0')}</span>{s}</li>)}</ol>;
}

function CaseStudy({ p, ctx }: { p: Project; ctx: Ctx }) {
  const repo = repoUrl(p), demo = demoUrl(p), dialog = ctx.mode === 'dialog';
  const source = repo && <a href={repo} {...ext}><Github size={16} aria-hidden="true" />{demo ? 'GitHub' : 'View source'}<span className="sr-only"> (opens in a new tab)</span></a>;
  const H = dialog ? 'h3' : 'h3';
  return <article className={`case case-${p.id}`} id={`project-${p.id}`} aria-labelledby={`title-${p.id}`}>
    <header className="case-head">
      <div className="case-meta"><span className="case-number">{p.number}</span><span className="pill">{p.dates.toUpperCase()}</span><span className="case-kind">{p.kind}</span></div>
      <H id={`title-${p.id}`}>{p.title}</H>
      <p className="case-subtitle">{p.subtitle}</p>
    </header>
    <p className="case-summary">{p.summary}</p>
    {demo && <div className="case-actions">
      <a href={demo} {...ext} className="primary">Launch {p.title}<ArrowUpRight size={16} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
      {source}
    </div>}
    <dl className="case-metrics">{p.metrics.map(m => <div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>

    {p.id === 'meridian' && <Gallery shots={p.screens} label="Meridian screenshots" />}
    {p.id === 'archipelago' && <GameplayShowcase world={ctx.world} compact={dialog} />}
    {p.id === 'tracker' && <div className="tracker-visual" aria-label="How the tracker works">
      <span className="visual-kind">SYSTEM OVERVIEW</span>
      <Flow steps={p.architecture} label="Tracker data flow" />
      {p.sample && <figure className="sql"><figcaption>{p.sample.label}</figcaption><pre tabIndex={0}><code>{p.sample.code}</code></pre></figure>}
    </div>}

    <div className="case-why">
      <div><h4>The question</h4><p>{p.question}</p></div>
      <div><h4>Why I built it</h4><p>{p.why}</p></div>
    </div>

    <h4 className="case-label">Approach</h4>
    <ol className="case-steps">{p.approach.map((a, i) => <li key={a.title}><span>{String(i + 1).padStart(2, '0')}</span><h5>{a.title}</h5><p>{a.text}</p></li>)}</ol>

    {p.id !== 'tracker' && <><h4 className="case-label">Architecture</h4><Flow steps={p.architecture} label={`${p.title} architecture`} /></>}

    {p.finding && <section className="finding" aria-labelledby={`finding-${p.id}`}>
      <span className="visual-kind">KEY FINDING · SYNTHETIC SIMULATION</span>
      <h4 id={`finding-${p.id}`}>{p.finding.title}</h4>
      <p>{p.finding.text}</p>
      <PairedChart />
      <p>{p.finding.why}</p>
      <p className="caveat"><Info size={15} aria-hidden="true" />{p.finding.caveat}</p>
    </section>}

    <details className="case-details">
      <summary>Technical case study<span>Engineering decisions{p.details.length ? ', verified figures' : ''} and limitations</span></summary>
      <div className="details-body">
        <h5>Engineering decisions</h5>
        <ul>{p.decisions.map(d => <li key={d}>{d}</li>)}</ul>
        {p.details.length > 0 && <><h5>Verified figures</h5><dl className="detail-list">{p.details.map(d => <div key={d.label}><dt>{d.label}</dt><dd>{d.value}</dd></div>)}</dl></>}
        <h5>Limitations</h5>
        <ul>{p.limitations.map(d => <li key={d}>{d}</li>)}</ul>
      </div>
    </details>

    <div className="case-foot">
      <Tags items={p.stack} label={`${p.title} technology`} />
      {!demo && <div className="case-actions">
        {p.id === 'archipelago' && ctx.world?.available && ctx.world.onLaunch && <button className="primary" onClick={ctx.world.onLaunch}><Plane size={16} aria-hidden="true" />Launch interactive world</button>}
        {p.id === 'archipelago' && dialog && <span className="here-note">You are flying in it right now.</span>}
        {p.id === 'archipelago' && !dialog && <a href="#gameplay" onClick={e => { e.preventDefault(); document.getElementById('gameplay')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><Play size={16} aria-hidden="true" />View gameplay</a>}
        {source || <a href={`mailto:${LINKS.email}?subject=${encodeURIComponent(p.title)}`}><Mail size={16} aria-hidden="true" />Ask me about {p.id === 'tracker' ? 'the tracker' : p.title}</a>}
      </div>}
      {!repo && <p className="small muted">{p.id === 'archipelago' ? 'The source is not public yet.' : 'The source repository is not public yet. I am happy to walk through the code.'}</p>}
    </div>
  </article>;
}

function Projects(ctx: Ctx) {
  const [focus, setFocus] = useState<ProjectId>(ctx.focus ?? 'meridian');
  useEffect(() => { if (ctx.focus) setFocus(ctx.focus); }, [ctx.focus]);
  if (ctx.mode === 'dialog') {
    // In the world the projects hang in an exhibition: one at a time, three tabs.
    const p = PROJECTS.find(x => x.id === focus)!;
    return <>
      <p className="eyebrow">PROJECT AIRSPACE · 03 · EXHIBITION</p>
      <h2>From a question<br /><em>to a working tool.</em></h2>
      <div className="exhibit-tabs" role="tablist" aria-label="Projects">{PROJECTS.map(x => <button key={x.id} role="tab" id={`tab-${x.id}`} aria-selected={x.id === focus} aria-controls="exhibit-panel" onClick={() => setFocus(x.id)}><span>{x.number}</span>{x.title}</button>)}</div>
      <div role="tabpanel" id="exhibit-panel" aria-labelledby={`tab-${focus}`}><CaseStudy key={p.id} p={p} ctx={ctx} /></div>
    </>;
  }
  return <>
    <p className="eyebrow">PROJECT AIRSPACE · 03</p>
    <h2>From a question<br /><em>to a working tool.</em></h2>
    <p className="lead">Three projects, each built to answer a real question and measured honestly. Synthetic data is labelled as synthetic.</p>
    <nav className="project-index" aria-label="Projects on this page">{PROJECTS.map(p => <a key={p.id} href={`#project-${p.id}`} onClick={e => { e.preventDefault(); ctx.go?.('projects', `project-${p.id}`); }}><span className="index-number">{p.number}</span><strong>{p.title}</strong><small>{p.subtitle}</small><ArrowRight size={15} aria-hidden="true" /></a>)}</nav>
    {PROJECTS.map(p => <CaseStudy key={p.id} p={p} ctx={ctx} />)}
  </>;
}

/* -------------------------------------------------------------- experience */
function Experience() {
  return <>
    <p className="eyebrow">CAREER COAST · 04</p>
    <h2>Real people.<br /><em>Practical impact.</em></h2>
    <p className="lead">Customer-facing technology roles alongside my own business: understanding what people need, solving technical problems and making online stores work better.</p>
    <ol className="timeline">{EXPERIENCE.map((e, i) => <li key={e.company}><article aria-labelledby={`job-${i}`}><span className="timeline-number" aria-hidden="true">0{i + 1}</span><div className="role-meta"><span>{e.dates}</span><span>{e.location}</span></div><h3 id={`job-${i}`}>{e.company}</h3><p className="role">{e.role}</p><p>{e.summary}</p><ul>{e.points.map(p => <li key={p}>{p}</li>)}</ul><Tags items={e.tags} label={`${e.company} focus areas`} /></article></li>)}</ol>
  </>;
}

/* ------------------------------------------------------------------ skills */
function Skills() {
  return <>
    <p className="eyebrow">ENGINEERING HANGAR · 05</p>
    <h2>The right tools.<br /><em>A useful outcome.</em></h2>
    <p className="lead">Grouped by what they are for, with where I have used each group. Tools from projects are project experience, not a claim of expert proficiency.</p>
    <div className="skill-groups">{SKILLS.map((g, i) => <article key={g.id} aria-labelledby={`skill-${g.id}`}><span className="eyebrow">0{i + 1}</span><h3 id={`skill-${g.id}`}>{g.title}</h3><Tags items={g.items} label={g.title} /><p className="skill-where"><span>Used in</span>{g.where}</p></article>)}</div>
  </>;
}

/* ----------------------------------------------------------------- contact */
function Contact() {
  return <>
    <p className="eyebrow">LIGHTHOUSE POINT · 06</p>
    <h2>Let’s find our<br /><em>next destination.</em></h2>
    <p className="lead">Looking for internships in data analytics, data engineering, business intelligence and software. Have a role, a project or a question? I’d be happy to connect.</p>
    <a className="contact-email" href={`mailto:${LINKS.email}`}>{LINKS.email}<ArrowUpRight aria-hidden="true" /></a>
    <ul className="contact-rows">
      <li><a href={LINKS.linkedin} {...ext}><span>01 / LinkedIn</span><strong>Let’s connect</strong><Linkedin size={20} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a></li>
      <li><a href={LINKS.github} {...ext}><span>02 / GitHub</span><strong>{LINKS.github.replace('https://', '')}</strong><Github size={20} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a></li>
      <li><a href={LINKS.resume} {...ext}><span>03 / Resume</span><strong>The full flight log (PDF)</strong><Download size={20} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a></li>
    </ul>
    <p className="muted">Based in {PROFILE.location}.</p>
  </>;
}

export function Content({ section, ...ctx }: { section: DestinationId } & Partial<Ctx>) {
  const c: Ctx = { mode: 'page', ...ctx };
  if (section === 'about') return <About {...c} />;
  if (section === 'education') return <Education />;
  if (section === 'projects') return <Projects {...c} />;
  if (section === 'experience') return <Experience />;
  if (section === 'skills') return <Skills />;
  return <Contact />;
}

/** The conventional portfolio. Sections page through the flight plan; `#projects` style links open a section directly. */
export function Portfolio({ onBack, initial = 'about', anchor, world, sound, onSound, notice }: { onBack?: () => void; initial?: DestinationId; anchor?: string; world?: WorldAccess; sound?: boolean; onSound?: () => void; notice?: ReactNode }) {
  const [active, setActive] = useState<DestinationId>(initial), [jump, setJump] = useState<string | undefined>(anchor);
  const main = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), last = useRef<string | null>(null);
  const go = (id: DestinationId, to?: string) => { setActive(id); setJump(to); };
  useEffect(() => { if (initial) go(initial, anchor); }, [initial, anchor]);
  useEffect(() => {
    // Only a real change of section moves focus: not the first render, and not React re-running this effect.
    const key = `${active}|${jump ?? ''}`, changed = last.current !== null && last.current !== key; last.current = key;
    if (typeof history !== 'undefined') history.replaceState(null, '', active === 'about' && !jump ? location.pathname + location.search : `#${jump ?? active}`);
    const el = jump ? document.getElementById(jump) : null;
    if (el) { requestAnimationFrame(() => el.scrollIntoView({ block: 'start' })); return; }
    if (innerWidth < 760) window.scrollTo({ top: 0 }); else main.current?.scrollTo({ top: 0 });
    // Moving focus to the new section helps keyboard and screen-reader users.
    if (changed) heading.current?.focus({ preventScroll: true });
  }, [active, jump]);
  const current = destinations.find(d => d.id === active)!;
  return <div className="portfolio">
    <a className="skip-link" href="#portfolio-content">Skip to content</a>
    <aside className="portfolio-nav">
      <a className="wordmark" href="#about" onClick={e => { e.preventDefault(); go('about'); }} aria-label="Rami Nairatt, About me">RN<span>RAMI NAIRATT<small>DATA · SOFTWARE · BUSINESS</small></span></a>
      <div className="nav-heading" id="flight-plan-heading">YOUR FLIGHT PLAN</div>
      <nav aria-labelledby="flight-plan-heading">{destinations.map(d => <a key={d.id} href={`#${d.id}`} aria-current={active === d.id ? 'page' : undefined} onClick={e => { e.preventDefault(); go(d.id); }}><span>{d.code}</span>{d.name}<ArrowUpRight size={16} aria-hidden="true" /></a>)}</nav>
      <div className="nav-links"><a className="resume-link" href={LINKS.resume} {...ext}><Download size={16} aria-hidden="true" /> Download resume<span className="sr-only"> (PDF, opens in a new tab)</span></a>
        <div className="nav-social"><a href={LINKS.github} {...ext} aria-label="GitHub (opens in a new tab)"><Github size={17} aria-hidden="true" /></a><a href={LINKS.linkedin} {...ext} aria-label="LinkedIn (opens in a new tab)"><Linkedin size={17} aria-hidden="true" /></a><a href={`mailto:${LINKS.email}`} aria-label={`Email ${LINKS.email}`}><Mail size={17} aria-hidden="true" /></a></div></div>
      {world?.available && (world.onLaunch ?? onBack) && <button className="back-flight" onClick={world.onLaunch ?? onBack}>{onBack ? <ArrowLeft size={17} aria-hidden="true" /> : <Plane size={17} aria-hidden="true" />} {onBack ? 'Back to the world' : 'Explore the world'}</button>}
      {world && !world.available && world.note && <p className="nav-note"><Info size={14} aria-hidden="true" /><span>{world.note.split('. ')[0]}.</span></p>}
      {onSound && <button className="back-flight portfolio-sound" onClick={onSound} aria-pressed={!!sound} aria-label={sound ? 'Mute music' : 'Play music'}>{sound ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />} Music {sound ? 'on' : 'off'}</button>}
      <p className="nav-footer">RN2028<br />A LITTLE CURIOUS. ALWAYS EXPLORING.</p>
    </aside>
    <main ref={main} className="portfolio-main" id="portfolio-content" tabIndex={-1}>
      <h1 className="sr-only">Rami Nairatt, portfolio</h1>
      {notice}
      <div className="page-meta"><span>THE PORTFOLIO / {current.code}</span><span className="page-meta-links"><a href={`mailto:${LINKS.email}`} aria-label={`Email ${LINKS.email}`}><Mail size={18} aria-hidden="true" /></a></span></div>
      <section aria-labelledby="section-title" className={`section-${active}`}>
        <h2 className="sr-only" id="section-title" ref={heading} tabIndex={-1}>{current.name}</h2>
        <Content section={active} mode="page" world={world} go={go} />
      </section>
      <footer className="portfolio-footer"><span>Rami Nairatt · 2026</span><button onClick={() => go(destinations[(destinations.findIndex(d => d.id === active) + 1) % destinations.length].id)}>Next destination: {destinations[(destinations.findIndex(d => d.id === active) + 1) % destinations.length].name} <ArrowRight size={16} aria-hidden="true" /></button></footer>
    </main>
  </div>;
}

export function DestinationPanel({ section, focus, onClose, onPortfolio }: { section: DestinationId; focus?: ProjectId; onClose: () => void; onPortfolio: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current!; const previous = document.activeElement as HTMLElement; el.showModal(); return () => { el.close(); previous?.focus(); }; }, []);
  const d = destinations.find(x => x.id === section)!;
  return <dialog ref={ref} aria-labelledby="destination-title" className="destination-dialog" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="dialog-top"><span id="destination-title">YOU’VE ARRIVED / {d.title.toUpperCase()}</span><button onClick={onClose} aria-label="Close destination"><X size={22} aria-hidden="true" /></button></div>
    <div className="dialog-body"><Content section={section} mode="dialog" focus={focus} /></div>
    <div className="dialog-footer"><button onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Continue exploring</button><button onClick={onPortfolio}>Full portfolio <ArrowUpRight size={16} aria-hidden="true" /></button></div>
  </dialog>;
}
export { ProfileLinks };
