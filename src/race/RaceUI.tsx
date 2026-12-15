// The racing interface, over the world: the race menu (at a timing board or a start marker), the multiplayer
// lobby, the in-race HUD (timer, laps, delta or position, next gate), the countdown, the finish banner and the
// results card, plus small invites when someone opens a race. React re-renders only on race events; the clock
// and the countdown numerals are written straight to the DOM every frame.
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Plane,Sailboat,X,Trophy,Flag,RotateCcw,ArrowRight,Users,Timer,Eye,Check,ChevronRight,Ghost as GhostIcon} from 'lucide-react';
import {COURSES,HUBS,DIFFICULTY,courseById} from './courses.js';
import {race,courseInfo,type Course,type BoardEntry} from './race';
import {formatTime,formatDelta,deltaClass} from './run.js';
import {ACHIEVEMENTS,STAT_KEYS} from './records.js';
import {net} from '../net/net';
import {useSaved} from '../save';
import {weather,LABEL} from '../live/weather';
import {live} from '../live/world';

const useRace=()=>useSyncExternalStore(race.subscribe,race.snapshot,race.snapshot);
const km=(m:number)=>m>=1000?`${(m/1000).toFixed(1)} km`:`${Math.round(m/10)*10} m`;
const ordinal=(n:number)=>`${n}${n%10===1&&n%100!==11?'ST':n%10===2&&n%100!==12?'ND':n%10===3&&n%100!==13?'RD':'TH'}`;
const VehicleIcon=({c,size=15}:{c:Course;size?:number})=>c.vehicle==='plane'?<Plane size={size}/>:<Sailboat size={size}/>;
const STAT_LABEL:Record<string,string>={completed:'Races finished',wins:'Multiplayer wins',pbs:'Bests beaten',checkpoints:'Gates passed',plane:'Air races',boat:'Boat races',multiplayer:'Multiplayer races'};

export function RaceUI(){
  useRace();useSyncExternalStore(net.subscribe,net.snapshot,net.snapshot);
  const p=race.phase;
  return <>
    {p==='menu'&&race.menu&&<RaceMenu/>}
    {p==='queueing'&&<Lobby/>}
    {(p==='countdown'||p==='racing'||p==='finished')&&<RaceHUD/>}
    {p==='countdown'&&<Countdown/>}
    {p==='finished'&&race.result&&<FinishBanner/>}
    {p==='results'&&race.result&&<Results/>}
    {p==='spectating'&&<Spectate/>}
    {(p==='idle'||p==='available')&&<Invites/>}
    <Notes/>
  </>;
}

/* ------------------------------------------------------------------ menu */
function RaceMenu(){
  const menu=race.menu!,hub=HUBS.find(h=>h.id===menu.hub),list=menu.hub?COURSES.filter(c=>c.hub===menu.hub):COURSES,c=courseById(menu.course)!;
  const [view,setView]=useState<'detail'|'records'>('detail');useSaved(s=>JSON.stringify(s.races.pb)+s.races.found.length);
  const info=courseInfo(c),board=race.boards.get(c.id)?.list,lobby=[...race.lobbies.values()].find(r=>r.course===c.id&&r.phase!=='done');
  const online=net.status==='online',close=useRef<HTMLButtonElement>(null);
  useEffect(()=>{close.current?.focus();},[]);
  const key=(e:React.KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();race.closeMenu();}};
  return <section className="race-panel race-menu" role="dialog" aria-modal="false" aria-labelledby="race-menu-title" onKeyDown={key}>
    <header><div><span className="eyebrow">{hub?`${hub.kind.toUpperCase()} · ${hub.name.toUpperCase()}`:'RACES'}</span><h2 id="race-menu-title">Choose a race</h2></div>
      <button ref={close} className="race-close" onClick={()=>race.closeMenu()} aria-label="Close race menu"><X size={17}/></button></header>
    <div className="race-menu-body">
      <ul className="race-list" role="listbox" aria-label="Courses">{list.map(k=>{const i=courseInfo(k),best=i.pb?.t??i.open?.t;
        return <li key={k.id}><button role="option" aria-selected={k.id===c.id} className={k.id===c.id?'on':''} onClick={()=>{race.select(k.id);setView('detail');}}>
          <span className={`race-diff ${k.difficulty}`} aria-label={DIFFICULTY[k.difficulty as keyof typeof DIFFICULTY]}/><VehicleIcon c={k}/><span className="race-list-name">{k.name}{!i.found&&<em>NEW</em>}</span>
          <small>{best?formatTime(best):'No time yet'}</small></button></li>;})}</ul>
      {view==='detail'?<div className="race-detail">
        <span className="race-kicker"><VehicleIcon c={c} size={13}/>{c.vehicle==='plane'?'Air race':'Boat race'} · {c.type==='circuit'?'Circuit':'Sprint'}</span>
        <h3>{c.name}</h3><p>{c.blurb}</p>
        <dl className="race-facts">
          <div><dt>Distance</dt><dd>{km(c.length)}</dd></div>
          <div><dt>{c.type==='circuit'?'Laps':'Gates'}</dt><dd>{c.type==='circuit'?`${c.laps} × ${c.lap.length} gates`:c.gates.length}</dd></div>
          <div><dt>Difficulty</dt><dd><span className={`race-diff ${c.difficulty}`}/>{DIFFICULTY[c.difficulty as keyof typeof DIFFICULTY]}</dd></div>
          <div><dt>Weather</dt><dd>{LABEL[weather.type]??'Clear'}</dd></div>
          <div><dt>Your best</dt><dd className="mono">{info.pb?formatTime(info.pb.t):'--:--.---'}{info.hasGhost&&<GhostIcon size={12} aria-label="ghost saved"/>}</dd></div>
          <div><dt>World record</dt><dd className="mono">{board?.[0]?<>{formatTime(board[0].t)} <small>{board[0].callsign}</small></>:online?'Be the first':'Offline'}</dd></div>
        </dl>
        {info.open&&<p className="race-open-best">Live weather best {formatTime(info.open.t)} <small>({LABEL[info.open.wx]??info.open.wx})</small></p>}
        <div className="race-conditions" role="radiogroup" aria-label="Conditions">
          <button role="radio" aria-checked={race.mode==='standard'} className={race.mode==='standard'?'on':''} onClick={()=>race.setMode('standard')}><b>Standard</b><small>Calm air, ranked</small></button>
          <button role="radio" aria-checked={race.mode==='open'} className={race.mode==='open'?'on':''} onClick={()=>race.setMode('open')}><b>Live weather</b><small>{LABEL[weather.type]??'Clear'} · wind pushes, not ranked</small></button>
        </div>
        <div className="race-actions">
          <button className="primary" onClick={()=>race.startSolo(c.id)}><Timer size={16}/>Start solo</button>
          <button className="secondary" disabled={!online||!c.multiplayer} title={online?undefined:'Multiplayer needs a connection'} onClick={()=>race.joinLobby(c.id)}><Users size={16}/>{lobby?`Join ${lobby.entrants.length} waiting`:'Open multiplayer'}</button>
          <button className="text" onClick={()=>{setView('records');void race.loadBoard(c.id,true);}}><Trophy size={15}/>Records</button>
        </div>
        {!online&&<small className="race-hint">Solo runs work offline and are saved on this device.</small>}
      </div>:<Records c={c} board={board??null} onBack={()=>setView('detail')}/>}
    </div>
  </section>;
}
function Records({c,board,onBack}:{c:Course;board:BoardEntry[]|null;onBack:()=>void}){
  const races=useSaved(s=>JSON.stringify(s.races)),r=JSON.parse(races) as {stats:Record<string,number>;ach:string[]};const me=useSaved(s=>s.callsign);
  return <div className="race-detail race-records">
    <button className="text back" onClick={onBack}><ChevronRight size={14} style={{transform:'rotate(180deg)'}}/>{c.name}</button>
    <h3>Leaderboard</h3>
    {board===null?<p className="race-hint">{net.status==='online'?'Loading…':'The leaderboard needs a connection.'}</p>:board.length===0?<p className="race-hint">No ranked times yet. Set the first one in standard conditions.</p>:
      <ol className="race-board">{board.slice(0,10).map((e,i)=><li key={e.callsign} className={e.callsign===me?'me':''}><span>{i+1}</span><i style={{background:e.color}}/><b>{e.callsign}</b><span className="mono">{formatTime(e.t)}</span></li>)}</ol>}
    <h4>Your racing</h4>
    <dl className="race-stats">{STAT_KEYS.map(k=><div key={k}><dt>{STAT_LABEL[k]}</dt><dd>{r.stats[k]??0}</dd></div>)}</dl>
    <h4>Achievements</h4>
    <ul className="race-ach">{ACHIEVEMENTS.map(a=><li key={a.id} className={r.ach.includes(a.id)?'got':''}><Check size={13}/><b>{a.title}</b><small>{a.text}</small></li>)}</ul>
  </div>;
}

/* ----------------------------------------------------------------- lobby */
function Lobby(){
  const r=race.lobby,c=race.course!,[,tick]=useState(0);
  useEffect(()=>{const t=setInterval(()=>tick(x=>x+1),500);return()=>clearInterval(t);},[]);
  const me=r?.entrants.find(e=>e.id===net.id),wait=r?Math.max(0,Math.ceil((r.deadline-live.now())/1000)):0;
  return <section className="race-panel race-lobby" role="dialog" aria-label="Race lobby">
    <header><div><span className="eyebrow">MULTIPLAYER · {c.vehicle==='plane'?'AIR RACE':'BOAT RACE'}</span><h2>{c.name}</h2></div></header>
    {!r?<p className="race-hint">Opening the lobby…</p>:<>
      <ul className="race-entrants">{r.entrants.map(e=><li key={e.id}><i style={{background:e.color}}/><b>{e.callsign}{e.id===net.id&&<small> (you)</small>}</b><span className={e.ready?'ready':''}>{e.ready?<><Check size={13}/>Ready</>:'Not ready'}</span></li>)}</ul>
      <p className="race-hint">{r.entrants.length<2?'Waiting for another explorer to join. Anyone in the world can see this race.':`Starts when everyone is ready, or in ${wait} s.`}</p>
      <div className="race-actions">
        <button className="primary" onClick={()=>race.setReady(!me?.ready)}>{me?.ready?'Not ready':<><Check size={16}/>Ready</>}</button>
        <button className="secondary" onClick={()=>{const id=c.id;race.leaveLobby();race.startSolo(id,'standard');}}><Timer size={16}/>Race solo instead</button>
        <button className="text" onClick={()=>race.leaveLobby()}>Leave</button>
      </div></>}
  </section>;
}

/* ------------------------------------------------------------------- HUD */
function RaceHUD(){
  const c=race.course!,run=race.run!,clock=useRef<HTMLElement>(null),pos=useRef<HTMLElement>(null),[,tick]=useState(0);
  useEffect(()=>{let raf=0,last='';const loop=()=>{raf=requestAnimationFrame(loop);const t=race.phase==='finished'&&race.run?race.run.time:Math.max(0,race.clock),text=formatTime(t,race.phase!=='finished');
    if(clock.current&&text!==last){clock.current.textContent=text;last=text;}};loop();return()=>cancelAnimationFrame(raf);},[]);
  // Multiplayer standings move continuously; refresh the order a couple of times a second.
  useEffect(()=>{if(!race.mp)return;const t=setInterval(()=>tick(x=>x+1),400);return()=>clearInterval(t);},[]);
  const lap=Math.min(c.laps,run.lap+1),gate=run.k%c.lap.length+1,standings=race.mp?race.standings():[],place=standings.findIndex(s=>s.me)+1,d=race.delta;
  return <><div className={`race-hud ${race.phase==='finished'?'done':''}`} role="status" aria-label="Race">
    <div className="race-hud-left"><span><VehicleIcon c={c} size={12}/>{c.name.toUpperCase()}</span><strong>{c.type==='circuit'?<>LAP {lap} <small>/ {c.laps}</small></>:<>GATE {Math.min(gate,c.gates.length)} <small>/ {c.gates.length}</small></>}</strong></div>
    <div className="race-hud-clock"><strong ref={clock} className="mono">00:00.00</strong>{race.best&&<small>BEST {formatTime(race.best.t)}</small>}</div>
    <div className="race-hud-right">{race.mp?<><span>POSITION</span><strong ref={pos}>{place||'-'} <small>/ {standings.length}</small></strong></>:<><span>{race.best?'VS BEST':race.mode==='open'?'LIVE WEATHER':'STANDARD'}</span><strong className={`mono ${deltaClass(d)}`}>{d===null?(race.best?'-':'FIRST RUN'):formatDelta(d)}</strong></>}</div>
    <div className="race-hud-tools">
      {race.phase==='racing'&&<button onClick={()=>race.resetToCheckpoint()} title="Back to the last checkpoint" aria-label="Reset to last checkpoint"><RotateCcw size={14}/></button>}
      <button onClick={()=>race.cancel(race.mp?'You left the race':'Race cancelled')} title={race.mp?'Leave race':'Cancel race'} aria-label={race.mp?'Leave race':'Cancel race'}><X size={14}/></button>
    </div>
  </div>
  {race.mp&&standings.length>0&&<ol className="race-standings" aria-label="Standings">{standings.map((s,i)=><li key={s.id} className={s.me?'me':''}><span>{i+1}</span><i style={{background:s.color}}/><b>{s.callsign}</b><small className="mono">{s.dnf?'DNF':s.time!==null?formatTime(s.time):`${Math.min(c.total,s.k)}/${c.total}`}</small></li>)}</ol>}
  {race.offCourse>4&&race.phase==='racing'&&<div className="race-offcourse" role="status">Off course<button onClick={()=>race.resetToCheckpoint()}><RotateCcw size={14}/>Back to the last checkpoint</button></div>}
  </>;
}
function Countdown(){
  const el=useRef<HTMLDivElement>(null);
  useEffect(()=>{let raf=0,last='';const loop=()=>{raf=requestAnimationFrame(loop);const t=-race.clock,n=Math.ceil(t),text=race.phase!=='countdown'?'':!race.placed?'GET READY':t>3?'READY':n>=1?String(n):'GO';
    if(el.current&&text!==last){el.current.textContent=text;el.current.className=`race-count ${text==='GO'?'go':text.length>1?'ready':''}`;void el.current.offsetWidth;el.current.classList.add('tick');last=text;}};loop();return()=>cancelAnimationFrame(raf);},[]);
  return <div ref={el} className="race-count" aria-live="assertive"/>;
}
function FinishBanner(){
  const r=race.result!;
  return <div className="race-finish" role="status"><span>{race.mp&&r.mp?`FINISHED · ${ordinal(r.mp.place)}`:'FINISHED'}</span><strong className="mono">{formatTime(r.time)}</strong>
    {r.isPB&&!r.firstTime&&<em>NEW PERSONAL BEST <b className="mono">{formatDelta(r.time-(r.prev??r.time))} s</b></em>}{r.firstTime&&<em>FIRST TIME SET</em>}</div>;
}

/* --------------------------------------------------------------- results */
function Results(){
  const r=race.result!,c=courseById(r.course)!,[view,setView]=useState<'splits'|'board'>('splits'),retry=useRef<HTMLButtonElement>(null),[,tick]=useState(0);
  useEffect(()=>{retry.current?.focus();},[]);
  useEffect(()=>{if(!race.mp&&!race.lobby)return;const t=setInterval(()=>tick(x=>x+1),500);return()=>clearInterval(t);},[]);
  const standings=race.lobby?race.standings():[],board=r.verified?.board??race.boards.get(r.course)?.list??null,me=useSaved(s=>s.callsign);
  const key=(e:React.KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();race.close();}};
  return <section className="race-panel race-results" role="dialog" aria-labelledby="race-results-title" onKeyDown={key}>
    <header><div><span className="eyebrow"><VehicleIcon c={c} size={12}/> {c.name.toUpperCase()} · {r.mode==='open'?`LIVE WEATHER (${(LABEL[r.weather]??r.weather).toUpperCase()})`:'STANDARD CONDITIONS'}</span>
      <h2 id="race-results-title" className="mono">{formatTime(r.time)}</h2></div>
      <button className="race-close" onClick={()=>race.close()} aria-label="Close results"><X size={17}/></button></header>
    <div className="race-result-tags">
      {r.mp&&<span className="tag place">{ordinal(r.mp.place)} of {r.mp.of}{!r.mp.final&&' · racing'}</span>}
      {r.isPB&&!r.firstTime&&<span className="tag pb">New personal best {formatDelta(r.time-(r.prev??r.time))} s</span>}
      {r.firstTime&&<span className="tag pb">First time on this course</span>}
      {!r.isPB&&r.prev!==null&&<span className="tag">{formatDelta(r.time-r.prev)} s off your best</span>}
      {r.misses===0&&<span className="tag">Clean run</span>}
      {r.verified?.ok&&r.verified.rank>0&&<span className="tag rank"><Trophy size={12}/>#{r.verified.rank} in the world</span>}
      {r.verified&&!r.verified.ok&&<span className="tag">Not ranked</span>}
      {r.offline&&<span className="tag">Saved on this device</span>}
    </div>
    <dl className="race-facts compact">
      <div><dt>Personal best</dt><dd className="mono">{formatTime(r.isPB?r.time:r.prev??r.time)}</dd></div>
      <div><dt>Previous best</dt><dd className="mono">{r.prev!==null?formatTime(r.prev):'-'}</dd></div>
      <div><dt>Best lap</dt><dd className="mono">{formatTime(r.bestLap)}</dd></div>
      <div><dt>Retries</dt><dd>{r.retries}</dd></div>
    </dl>
    {standings.length>0&&<ol className="race-board">{standings.map((s,i)=><li key={s.id} className={s.me?'me':''}><span>{i+1}</span><i style={{background:s.color}}/><b>{s.callsign}</b><span className="mono">{s.dnf?'DNF':s.time!==null?formatTime(s.time):'racing…'}</span></li>)}</ol>}
    <div className="race-tabs" role="tablist"><button role="tab" aria-selected={view==='splits'} className={view==='splits'?'on':''} onClick={()=>setView('splits')}>Splits</button>
      <button role="tab" aria-selected={view==='board'} className={view==='board'?'on':''} onClick={()=>{setView('board');void race.loadBoard(r.course,true);}}>Leaderboard</button></div>
    {view==='splits'?<ol className="race-splits">{r.splits.map(s=><li key={s.k}><span>{c.type==='circuit'?`L${Math.floor(s.k/c.lap.length)+1} · `:''}{s.k%c.lap.length===c.lap.length-1&&c.type==='circuit'?'Lap':`Gate ${s.k%c.lap.length+1}`}</span>
      <b className="mono">{formatTime(s.time)}</b><small className={`mono ${deltaClass(s.delta)}`}>{formatDelta(s.delta)}</small></li>)}</ol>
    :board===null?<p className="race-hint">{net.status==='online'?'Loading…':'The leaderboard needs a connection.'}</p>:board.length===0?<p className="race-hint">No ranked times yet.</p>:
      <ol className="race-board">{board.slice(0,10).map((e,i)=><li key={e.callsign} className={e.callsign===me?'me':''}><span>{i+1}</span><i style={{background:e.color}}/><b>{e.callsign}</b><span className="mono">{formatTime(e.t)}</span></li>)}</ol>}
    <div className="race-actions">
      {!race.mp&&!race.lobby&&<button ref={retry} className="primary" onClick={()=>race.retry()} onKeyDown={e=>{if(e.key===' ')e.preventDefault();}}><RotateCcw size={16}/>Retry</button>}
      <button className="secondary" onClick={()=>race.close()}>Return to world <ArrowRight size={16}/></button>
    </div>
  </section>;
}

/* ------------------------------------------------------ invites, watching */
function Invites(){
  const [dismissed,setDismissed]=useState<number[]>([]);
  const open=[...race.lobbies.values()].filter(r=>r.phase!=='done'&&!r.entrants.some(e=>e.id===net.id)&&!dismissed.includes(r.id));
  const r=open[0];if(!r)return null;const c=courseById(r.course);if(!c)return null;
  const host=r.entrants[0]?.callsign??'Someone';
  return <div className="race-invite" role="status"><Flag size={16}/>
    <div><span>{r.phase==='lobby'?'RACE OPEN':'RACE IN PROGRESS'}</span><strong>{c.name}</strong><small>{r.phase==='lobby'?`${host} is waiting${r.entrants.length>1?` with ${r.entrants.length-1} more`:''}`:`${r.entrants.length} racing`}</small></div>
    {r.phase==='lobby'?<button className="primary" onClick={()=>race.joinLobby(c.id)}>Join</button>:<button className="secondary" onClick={()=>race.watch(r.id)}><Eye size={15}/>Watch</button>}
    <button className="race-close" onClick={()=>setDismissed(d=>[...d,r.id])} aria-label="Dismiss"><X size={14}/></button></div>;
}
function Spectate(){
  const [,tick]=useState(0);useEffect(()=>{const t=setInterval(()=>tick(x=>x+1),400);return()=>clearInterval(t);},[]);
  const r=race.watching!==null?race.lobbies.get(race.watching):null;if(!r)return null;const c=courseById(r.course)!;const list=race.standings();
  return <div className="race-spectate" role="region" aria-label="Watching a race"><header><span>WATCHING · {r.phase==='done'?'FINISHED':'LIVE'}</span><strong>{c.name}</strong><button className="race-close" onClick={()=>race.watch(null)} aria-label="Stop watching"><X size={14}/></button></header>
    <ol className="race-board">{list.map((s,i)=><li key={s.id}><span>{i+1}</span><i style={{background:s.color}}/><b>{s.callsign}</b><span className="mono">{s.dnf?'DNF':s.time!==null?formatTime(s.time):`${Math.min(c.total,s.k)}/${c.total}`}</span></li>)}</ol></div>;
}
function Notes(){
  const [,tick]=useState(0);const notes=race.notes.filter(n=>n.until>performance.now());
  useEffect(()=>{if(!notes.length)return;const t=setTimeout(()=>tick(x=>x+1),Math.max(50,Math.min(...notes.map(n=>n.until))-performance.now()+20));return()=>clearTimeout(t);});
  const racing=race.phase==='countdown'||race.phase==='racing'||race.phase==='finished';
  return <div className={`race-notes ${racing?'in-race':''}`} aria-live="polite">{notes.map(n=><div key={n.id} className={`race-note ${n.kind}${n.kind==='split'&&/^[-+]/.test(n.text)?(n.text.startsWith('-')?' ahead':n.text.startsWith('+')?' behind':''):''}`}><strong className={n.kind==='split'?'mono':''}>{n.text}</strong>{n.sub&&<small>{n.sub}</small>}</div>)}</div>;
}
