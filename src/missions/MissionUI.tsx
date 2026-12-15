// The mission interface: the dispatch board (jobs on offer), an offer card when someone asks you directly, a small
// tracker for the job in hand, and the Jobs log (the job in hand, recent jobs, a few numbers, badges). Compact and
// in the same cream-panel style as everything else; React re-renders only on mission events.
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Package,Users,Lightbulb,X,Check,Plane,Sailboat,Navigation,ClipboardList,Timer,AlertTriangle} from 'lucide-react';
import {MISSION_HUBS,PLACES,JETTIES,STRIPS,TYPE_LABEL,templateById,type Template} from './defs.js';
import {objectives,MISSION_ACHIEVEMENTS} from './mission.js';
import {missions} from './missions';
import {race} from '../race/race';
import {useSaved} from '../save';
import {weather,LABEL} from '../live/weather';
import {environment} from '../world/environment';

const useMissions=()=>useSyncExternalStore(missions.subscribe,missions.snapshot,missions.snapshot);
const km=(m:number)=>m>=1000?`${(m/1000).toFixed(1)} km`:`${Math.round(m/10)*10} m`;
const clock=(s:number)=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const TypeIcon=({t,size=15}:{t:Template;size?:number})=>t.type==='passenger'?<Users size={size}/>:t.type==='lighthouse'?<Lightbulb size={size}/>:<Package size={size}/>;
const vehicleText=(t:Template)=>t.vehicle==='plane'?'Aircraft':t.vehicle==='boat'?'Boat':'Aircraft or boat';
const VehicleIcon=({t}:{t:Template})=>t.vehicle==='boat'?<Sailboat size={13}/>:<Plane size={13}/>;
const placeName=(t:Template,which:'from'|'to')=>t.type==='passenger'?JETTIES[t[which]].name:PLACES[t[which]].name;

export function MissionUI(){
  useMissions();
  const p=missions.panel;
  return <>
    {p&&(p.kind==='board'||p.kind==='offer')&&<MissionPanel/>}
    {p?.kind==='log'&&<MissionLog/>}
    <Tracker/>
  </>;
}

/* ------------------------------------------------- board and offer card */
function MissionPanel(){
  const p=missions.panel!,hub=p.kind==='board'?MISSION_HUBS.find(h=>h.id===p.hub):null;
  const [sel,setSel]=useState<string|null>(p.kind==='offer'?p.id:missions.offers[0]?.id??null),close=useRef<HTMLButtonElement>(null);
  useEffect(()=>{close.current?.focus();},[]);
  const t=sel?templateById(sel):null,busy=!!missions.active;
  const key=(e:React.KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();missions.close();}};
  return <section className="race-panel mission-panel" role="dialog" aria-modal="false" aria-labelledby="mission-panel-title" onKeyDown={key}>
    <header><div><span className="eyebrow">{hub?`${hub.name.toUpperCase()} · JOBS`:t?`${TYPE_LABEL[t.type].toUpperCase()}`:'JOB'}</span>
      <h2 id="mission-panel-title">{hub?'Available jobs':t?.title}</h2></div>
      <button ref={close} className="race-close" onClick={()=>missions.close()} aria-label="Close"><X size={17}/></button></header>
    {hub&&<ul className="mission-list" role="listbox" aria-label="Jobs">{missions.offers.map(o=><li key={o.id}><button role="option" aria-selected={o.id===sel} className={o.id===sel?'on':''} onClick={()=>setSel(o.id)}>
      <span className={`mission-type ${o.type}`}><TypeIcon t={o}/></span><span><b>{o.title}</b><small>{placeName(o,'from')} → {placeName(o,'to')}</small></span>
      {o.tags?.includes('urgent')&&<em>URGENT</em>}</button></li>)}
      {!missions.offers.length&&<li className="race-hint">Nothing on the board right now. New jobs come up every few minutes.</li>}</ul>}
    {t&&<Detail t={t} busy={busy}/>}
  </section>;
}
function Detail({t,busy}:{t:Template;busy:boolean}){
  const p=PLACES[t.to],strip=t.type!=='passenger'&&p?STRIPS[p.strip]:null,steps=objectives(t);
  return <div className="mission-detail">
    <blockquote>“{t.line}”<cite>{t.giver}</cite></blockquote>
    <dl className="race-facts mission-facts">
      <div><dt>{t.type==='passenger'?'Pick up':'From'}</dt><dd>{placeName(t,'from')}</dd></div>
      <div><dt>{t.type==='passenger'?'Drop off':'To'}</dt><dd>{placeName(t,'to')}</dd></div>
      <div><dt>Recommended</dt><dd><VehicleIcon t={t}/>{vehicleText(t)}</dd></div>
      <div><dt>Distance</dt><dd>about {km(missions.routeKm(t))}</dd></div>
      <div><dt>{t.limit?'Time limit':'Target'}</dt><dd>{t.limit?clock(t.limit):t.target?clock(t.target):'None'}</dd></div>
      <div><dt>Weather</dt><dd>{LABEL[weather.type]??'Clear'}{environment.night>.5?' · night':''}</dd></div>
    </dl>
    <ol className="mission-steps">{steps.map(s=><li key={s.kind}>{s.text}</li>)}</ol>
    {(t.tags?.length||strip)&&<p className="mission-tags">{t.tags?.includes('fragile')&&<span className="tag warn"><AlertTriangle size={12}/>Fragile: a crash landing breaks it</span>}
      {t.tags?.includes('urgent')&&<span className="tag warn"><Timer size={12}/>Urgent: {clock(t.limit!)} to get it there</span>}
      {strip&&!strip.paved&&<span className="tag">Land on the {strip.name.toLowerCase()}, or come by boat</span>}</p>}
    <div className="race-actions">
      <button className="primary" disabled={busy} onClick={()=>missions.take(t.id)}><Check size={16}/>Accept</button>
      <button className="secondary" onClick={()=>missions.close()}>Decline</button>
      {busy&&<small className="race-hint">You’re on a job already. Finish or cancel it first.</small>}
    </div>
  </div>;
}

/* --------------------------------------------------------------- tracker */
function Tracker(){
  const [,tick]=useState(0),t=missions.job(),m=missions.active;
  useEffect(()=>{if(!m)return;const i=setInterval(()=>tick(x=>x+1),500);return()=>clearInterval(i);},[m?.id]);
  // Out of the way while racing (the job waits; the cargo rides along) and behind the race results.
  if(!t||!m||race.active||race.phase==='finished'||race.phase==='results'||missions.panel?.kind==='log')return null;
  const steps=objectives(t),target=missions.target(),cargo=missions.cargo(),pax=missions.pax;
  const status=t.type==='passenger'?(pax?.phase==='aboard'?`${t.giver} is aboard`:pax?.phase==='boarding'?`${t.giver} is climbing in`:null):cargo?`${cargo.holder==='player'?'In your arms':cargo.holder==='plane'?'Strapped in behind you':'On the deck'}`:null;
  const left=t.limit?Math.max(0,t.limit-m.elapsed):null;
  return <section className="mission-tracker" role="status" aria-label="Current job">
    <header><span className={`mission-type ${t.type}`}><TypeIcon t={t} size={13}/></span><div><span>{TYPE_LABEL[t.type].toUpperCase()}</span><strong>{t.title}</strong></div>
      <button className="race-close" onClick={()=>missions.cancel()} title="Cancel this job" aria-label="Cancel this job"><X size={14}/></button></header>
    <ul>{steps.map((s,i)=><li key={s.kind} className={m.stage>i?'done':m.stage===i?'now':''}><i>{m.stage>i?<Check size={11}/>:null}</i>{s.text}</li>)}</ul>
    <footer>{status&&<span>{status}</span>}{target&&<span><Navigation size={11}/>{target.name}</span>}
      {left!==null?<b className={left<60?'warn':''}><Timer size={11}/>{clock(left)}</b>:t.target?<b className={m.elapsed>t.target?'over':''}>{clock(m.elapsed)} <small>/ {clock(t.target)}</small></b>:null}
      {t.tags?.includes('fragile')&&<em>FRAGILE</em>}</footer>
  </section>;
}

/* ------------------------------------------------------------------- log */
function MissionLog(){
  const rec=JSON.parse(useSaved(s=>JSON.stringify(s.missions))) as ReturnType<typeof import('./mission.js').emptyMissions>,close=useRef<HTMLButtonElement>(null);
  useEffect(()=>{close.current?.focus();},[]);
  const t=missions.job(),fastest=Object.entries(rec.best).sort((a,b)=>a[1]-b[1])[0];
  const key=(e:React.KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();missions.close();}};
  return <section className="update-log mission-log" role="dialog" aria-modal="false" aria-labelledby="mission-log-title" onKeyDown={key}>
    <header><div><span className="eyebrow">MISSION LOG</span><h2 id="mission-log-title">Jobs</h2></div>
      <button ref={close} className="update-close" onClick={()=>missions.close()} aria-label="Close mission log"><X size={17}/></button></header>
    <div className="update-list mission-log-body">
      <h4>Active</h4>
      {t?<div className="mission-log-active"><span className={`mission-type ${t.type}`}><TypeIcon t={t} size={13}/></span><div><b>{t.title}</b><small>{objectives(t)[missions.active!.stage]?.text}</small></div>
        <button className="secondary" onClick={()=>missions.cancel()}>Cancel</button></div>:<p className="race-hint">No job in hand. Dispatch boards are at the airport and the marina; people also ask around the docks.</p>}
      <h4>Recent</h4>
      {rec.recent.length?<ol className="mission-recent">{rec.recent.slice(0,5).map((r,i)=>{const x=templateById(r.id)!;return <li key={i}><span className={`mission-type ${x.type}`}><TypeIcon t={x} size={12}/></span><b>{x.title}</b><small>{clock(r.t)}</small></li>;})}</ol>:<p className="race-hint">Nothing yet.</p>}
      <h4>Numbers</h4>
      <dl className="race-stats">
        <div><dt>Jobs done</dt><dd>{rec.done}</dd></div><div><dt>Packages</dt><dd>{rec.byType.delivery}</dd></div>
        <div><dt>Passengers</dt><dd>{rec.byType.passenger}</dd></div><div><dt>Lighthouse runs</dt><dd>{rec.byType.lighthouse}</dd></div>
        <div><dt>In the rain</dt><dd>{rec.rain}</dd></div><div><dt>At night</dt><dd>{rec.night}</dd></div>
        <div><dt>Longest job</dt><dd>{rec.longest?km(rec.longest):'-'}</dd></div><div><dt>Fastest</dt><dd>{fastest?`${clock(fastest[1])}`:'-'}</dd></div>
      </dl>
      <h4>Badges and achievements</h4>
      <ul className="race-ach">{MISSION_ACHIEVEMENTS.map(a=><li key={a.id} className={rec.ach.includes(a.id)?'got':''}><Check size={13}/><b>{a.title}{a.badge?' · badge':''}</b><small>{a.text}</small></li>)}</ul>
    </div>
  </section>;
}

/** Footer button for the Jobs log (with a dot while a job is in hand). */
export function JobsButton(){
  useMissions();const open=missions.panel?.kind==='log';
  return <button className="jobs-button" onClick={()=>open?missions.close():missions.open({kind:'log'})} aria-haspopup="dialog" aria-expanded={open} aria-label={`Jobs${missions.active?', a job in hand':''}`} title="Jobs">
    <ClipboardList size={16}/>{missions.active&&<i className="log-dot"/>}<span>Jobs</span></button>;
}
