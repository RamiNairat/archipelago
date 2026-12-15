import {Footprints,Sailboat,Plane,Pause,Play,Navigation} from 'lucide-react';
import type {Telemetry} from '../world/Scene';
import type {Prompt} from '../traversal/traversal';
import {MiniMap} from './FlightHUD';
import type {DestinationId} from '../data/portfolio';

/** The one contextual action, bottom centre: "LANDING AREA · E Stop aircraft". Blocked actions show why. */
export function ActionPrompt({prompt,hint}:{prompt:Prompt|null;hint:string}){
  if(!prompt&&!hint)return null;
  return <div className={`action-prompt ${prompt&&!prompt.key?'blocked':''}`} role="status" aria-live="polite">
    {prompt&&<><span>{prompt.title}</span><strong>{prompt.key&&<kbd>{prompt.key}</kbd>}{prompt.action}</strong>{prompt.hint&&<small>{prompt.hint.split(' ').map((w,i)=>i===0?<kbd key={i}>{w}</kbd>:' '+w)}</small>}</>}
    {!prompt&&hint&&<strong>{hint}</strong>}{prompt&&hint&&<em className="prompt-hint">{hint}</em>}
  </div>;
}

const compass=(h:number)=>['N','NE','E','SE','S','SW','W','NW'][Math.round(((h*180/Math.PI)%360+360)%360/45)%8];

/** Minimal HUD for exploring on foot or by boat: where you are, what you can do, and (at sea) speed and bearing. */
export function TravelHUD({telemetry,paused,onPause,onReturn,visited,discoveries,racing=false}:{telemetry:Telemetry;paused:boolean;onPause:()=>void;onReturn:()=>void;visited:DestinationId[];discoveries:string[];racing?:boolean}){
  const t=telemetry.travel,boat=['enteringBoat','boating','exitingBoat'].includes(t.mode),deg=Math.round(((t.heading*180/Math.PI)%360+360)%360);
  const actor={...telemetry,x:t.x,z:t.z,heading:t.heading};
  return <>
    <div className="flight-top"><div className="flight-call travel-call">{boat?<Sailboat size={20}/>:<Footprints size={20}/>}<div><span>{boat?'AT THE HELM':'ON FOOT'}</span><strong>{racing?'Racing':t.location||'Exploring'}</strong></div></div>
      <div className="flight-actions"><button className="return-button" onClick={onReturn} disabled={racing}><Plane size={17}/><span>Return to aircraft</span></button><button onClick={onPause} aria-label={paused?'Resume':'Pause'}>{paused?<Play size={18}/>:<Pause size={18}/>}</button></div></div>
    {boat&&<div className="flight-readings boat-readings"><div><small>SPEED</small><strong>{Math.round(Math.abs(t.speed)*1.944)}<span> kn</span></strong>{t.boost&&<i className="boost-tag">BOOST</i>}</div>
      <div><small>HEADING</small><strong>{deg.toString().padStart(3,'0')}<span> ° {compass(t.heading)}</span></strong></div>
      <div className="compass-rose" aria-hidden="true"><Navigation size={20} fill="currentColor" style={{transform:`rotate(${t.heading-Math.PI/4}rad)`}}/></div></div>}
    {boat&&<MiniMap telemetry={actor} target={null} onSelect={()=>{}} visited={visited} discoveries={discoveries} foot="DOCKS ARE ON EVERY ISLAND"/>}
    <ActionPrompt prompt={t.prompt} hint={t.hint}/>
  </>;
}
