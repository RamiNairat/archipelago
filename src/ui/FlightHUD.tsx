import {weather,LABEL} from '../live/weather';
import {ArrowUpRight,Compass,Plane,Navigation,RotateCcw,Pause,Play,X,Anchor,Pencil} from 'lucide-react';
import {type DestinationId} from '../data/portfolio';
import {destinations} from '../world/places';
import {secrets} from '../world/layout';
import type {Telemetry} from '../world/Scene';
import {DEBUG,FLIGHT} from '../config';
import {GEAR_H} from '../aircraft/flight';
import {net} from '../net/net';
import {useSaved} from '../save';
import {ActionPrompt} from './TravelHUD';
import {race} from '../race/race';
import {missions} from '../missions/missions';
import type {Prompt,Approach} from '../traversal/traversal';
// Radar spans roughly ±575 m: every destination sits comfortably inside, the outer secrets near the rim.
const RADAR_RANGE=520;
export function MiniMap({telemetry,target,onSelect,visited,discoveries,foot}:{telemetry:Telemetry;target:DestinationId|null;onSelect:(id:DestinationId)=>void;visited:DestinationId[];discoveries:string[];foot?:string}){
 const gate=race.target()?.gate,job=missions.target();
 const point=(x:number)=>`${50+Math.max(-48,Math.min(48,x/RADAR_RANGE*50))}%`;
 return <div className="minimap"><div className="map-title"><span>ARCHIPELAGO RADAR</span><span>N ↑</span></div><div className="map-grid">{destinations.map(d=><button key={d.id} disabled={!!foot} aria-label={foot?d.name:`Fly to ${d.name}`} title={`${d.name} · ${Math.round(Math.hypot(d.x-telemetry.x,d.z-telemetry.z))} m`} onClick={()=>onSelect(d.id)} className={`map-dot ${target===d.id?'selected':''} ${visited.includes(d.id)?'explored':''}`} style={{left:point(d.x),top:point(d.z)}}>{visited.includes(d.id)?'✓':d.code}</button>)}{secrets.filter(s=>discoveries.includes(s.id)).map(s=><span key={s.id} title={s.title} className="radar-secret" style={{left:point(s.x),top:point(s.z)}}>✦</span>)}{[...net.remotes.values()].map(r=>r.shown&&<span key={r.id} className={`radar-peer ${r.shown.m}`} title={r.callsign} style={{left:point(r.shown.x),top:point(r.shown.z),background:r.color}}/>)}{job&&<span className="radar-mission" title={`Job: ${job.name}`} style={{left:point(job.x),top:point(job.z)}}/>}{gate&&<span className={`radar-gate ${race.run?.missed!==null?'missed':''}`} title="Next gate" style={{left:point(gate.x),top:point(gate.z)}}/>}<span className="map-plane" style={{left:point(telemetry.x),top:point(telemetry.z),transform:`translate(-50%,-50%) rotate(${telemetry.heading-Math.PI/4}rad)`}}><Navigation size={15} fill="currentColor"/></span></div><div className="radar-scale"><span><i className="radar-bar" style={{width:`${200/RADAR_RANGE*50}%`}}/>200 m</span><span>{discoveries.length} secrets found{net.status==='online'&&net.online>1?` · ${net.online} online`:''}</span></div><span className="map-foot"><span>{foot??'SELECT TO ENGAGE AUTOPILOT'}</span><b className="radar-wx">{LABEL[weather.type]?.toUpperCase()}</b></span>{DEBUG&&<span className="performance-reading">{telemetry.fps} FPS · {telemetry.drawCalls} draws · thr {Math.round(telemetry.setting*100)}%</span>}</div>;
}
export function FlightHUD({telemetry,target,paused,holding,onHold,onPause,onReset,onSelect,onExplore,onCancel,onPilot,visited,discoveries,prompt=null,hint='',racing=false}:{racing?:boolean;onPilot:()=>void;prompt?:Prompt|null;hint?:string;telemetry:Telemetry;target:DestinationId|null;paused:boolean;holding:boolean;onHold:()=>void;onPause:()=>void;onReset:()=>void;onSelect:(id:DestinationId)=>void;onExplore:(id:DestinationId)=>void;onCancel:()=>void;visited:DestinationId[];discoveries:string[]}){
 const callsign=useSaved(s=>s.callsign),grounded=telemetry.travel.grounded,approach=telemetry.travel.approach;
 const current=destinations.find(d=>d.id===(target||telemetry.nearest)),heading=((telemetry.heading*180/Math.PI)%360+360)%360;
 return <><div className="flight-top"><div className="flight-call"><Plane size={20}/><div><button className="call-edit" onClick={onPilot} aria-label={`Callsign ${callsign}. Change callsign and plane colour`} title="Change callsign and plane colour">CALLSIGN {callsign}<Pencil size={9} strokeWidth={2.4}/></button><strong>{paused?'Flight paused':racing?'Racing':grounded?(Math.abs(telemetry.speed)<.6?(telemetry.setting<-.005?'Reverse set · Space holds it':'Aircraft stopped'):telemetry.speed<0?'Reversing':telemetry.speed>FLIGHT.rotateSpeed*.8&&telemetry.setting>.4?'Take-off roll':'Rolling'):holding?'Holding position':target?'Autopilot engaged':approach?'On approach':'You have the controls'}</strong></div></div><div className="flight-actions"><button className="hold-button" onClick={onHold} disabled={grounded||racing} title={racing?'No hold during a race':grounded?'Hold works in the air':undefined} aria-label={holding?'Resume from hold':'Hold position'} aria-pressed={holding}><Anchor size={17}/><span>{holding?'Resume':'Hold'}</span><kbd>H</kbd></button><button onClick={onPause} aria-label={paused?'Resume flight':'Pause flight'}>{paused?<Play size={18}/>:<Pause size={18}/>}</button><button onClick={onReset} disabled={racing} aria-label="Return to runway"><RotateCcw size={18}/></button></div></div><div className="flight-readings" data-position={[telemetry.x,telemetry.y,telemetry.z].map(v=>v.toFixed(3)).join(",")} data-bank={telemetry.bank.toFixed(3)} data-pitch={telemetry.pitch.toFixed(3)}><div><small>{telemetry.speed<-.05?'REVERSING':'AIRSPEED'}</small><strong>{Math.round(Math.abs(telemetry.speed)*3.6)}<span> km/h</span></strong></div><div><small>ALTITUDE</small><strong>{Math.round(Math.max(0,telemetry.y-GEAR_H))}<span> m</span></strong></div><div><small>HEADING</small><strong>{Math.round(heading).toString().padStart(3,'0')}<span> °</span></strong></div><div><small>THROTTLE</small><strong>{telemetry.setting<-.005?<>REV {Math.round(-telemetry.setting/FLIGHT.reverseMax*100)}</>:Math.round(Math.max(0,telemetry.throttle)*100)}<span> %</span></strong><i className={`throttle-bar ${telemetry.setting<-.005?'reverse':''}`}><b style={{width:`${Math.round(Math.abs(telemetry.setting<0?telemetry.setting/FLIGHT.reverseMax:(telemetry.setting??.62))*100)}%`}}/></i></div></div><MiniMap telemetry={telemetry} target={target} onSelect={onSelect} visited={visited} discoveries={discoveries}/>{approach&&!target&&!paused&&!racing&&race.phase!=='finished'&&<RunwayGuide a={approach}/>}{(prompt||hint)?<ActionPrompt prompt={prompt} hint={hint}/>:current&&telemetry.travel.mode==='flying'&&!racing&&race.phase!=='results'&&race.phase!=='finished'&&<div className="approach"><div><span>{target?'EN ROUTE':holding?'HOLDING · PRESS E TO EXPLORE':'NEARBY DESTINATION'}</span><strong>{current.title}</strong></div>{target?<button onClick={onCancel}>Manual flight <X size={15}/></button>:<button onClick={()=>onExplore(current.id)}><kbd>E</kbd> Explore <ArrowUpRight size={17}/></button>}<small>{Math.round(Math.hypot(current.x-telemetry.x,current.z-telemetry.z))} m</small></div>}{telemetry.impact&&<div className="impact-note" role="status">{telemetry.impact}<small>{telemetry.impact.startsWith('Hard landing')?'Stopped on the runway. Shift when you’re ready.':telemetry.impact.startsWith('Bumped')?'No harm done.':'Climbing clear. You still have the controls.'}</small></div>}</>;
}
export function RouteMenu({onSelect,onClose}:{onSelect:(id:DestinationId)=>void;onClose:()=>void}){return <div className="route-menu"><div className="route-heading"><Compass size={18}/><strong>Choose a destination</strong><button onClick={onClose} aria-label="Close flight plan"><X size={18}/></button></div>{destinations.map(d=><button className="route-item" key={d.id} onClick={()=>onSelect(d.id)}><span>{d.code}</span><div><strong>{d.title}</strong><small>{d.name}</small></div><ArrowUpRight size={18}/></button>)}</div>;}

/** Landing guide near a runway: information only (the pilot flies the approach). */
export function RunwayGuide({a}:{a:Approach}){
  const [lo,hi]=FLIGHT.approachSpeed,kmh=(v:number)=>Math.round(v*3.6),sinkState=a.sink>FLIGHT.touchRough?'bad':a.sink>2.6?'warn':'good';
  const off=Math.abs(a.offset)<2.5?'Centred':`${a.offset>0?'◀':'▶'} ${Math.round(Math.abs(a.offset))} m`;
  const tip=a.agl<5&&a.sink>1.6?'S to flare: ease the nose up just above the tarmac'
    :a.speedState==='fast'?'Too fast: Q to ease the throttle, Space for airbrake'
    :a.speedState==='slow'?'Slow: Shift for a little power, lower the nose'
    :sinkState!=='good'?'Sinking fast: a touch more power or nose up'
    :Math.abs(a.offset)>6&&!a.onRunway?'Line up with the centreline':a.onRunway?'Over the runway: settle it down gently':'Looking good: hold this speed down to the runway';
  return <div className="runway-guide" role="status" aria-live="polite">
    <div className="rg-head"><span>{a.onRunway?'OVER THE RUNWAY':'RUNWAY AHEAD'}</span><strong>{a.name}</strong>{!a.onRunway&&<small>{a.dist} m</small>}</div>
    <div className="rg-row">
      <div className={`rg-cell ${a.speedState==='good'?'good':'warn'}`}><small>SPEED</small><b>{kmh(a.speed)}<span> km/h</span></b><i>target {kmh(lo)}-{kmh(hi)}</i></div>
      <div className="rg-cell"><small>HEIGHT</small><b>{Math.max(0,Math.round(a.agl))}<span> m</span></b></div>
      <div className={`rg-cell ${sinkState}`}><small>SINK</small><b>{Math.max(0,a.sink).toFixed(1)}<span> m/s</span></b></div>
      <div className={`rg-cell ${Math.abs(a.offset)<6?'good':'warn'}`}><small>LINE-UP</small><b>{off}</b></div>
    </div>
    <p className="rg-tip">{tip}</p>
  </div>;
}
