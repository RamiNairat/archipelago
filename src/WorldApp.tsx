import { Component, lazy, Suspense, useEffect, useState, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowUpRight, ArrowRight, Plane, Volume2, VolumeX, Compass, Map, X, Sun, Moon, Play, Pencil, Sparkles } from 'lucide-react';
import { PROFILE, type DestinationId, type ProjectId } from './data/portfolio';
import { destinations } from './world/places';
import { DestinationPanel } from './ui/Portfolio';
import { exhibitions, registerExhibits } from './world/Exhibits';
import { FlightHUD, RouteMenu } from './ui/FlightHUD';
import { INITIAL } from './aircraft/flight';
import { secrets } from './world/layout';
import type { Telemetry } from './world/Scene';
import { audio } from './audio';
import { save, useSaved } from './save';
import { SettingsPanel } from './ui/SettingsPanel';
import { UpdateLog } from './ui/UpdateLog';
import { CHANGELOG, LATEST, compareVersions } from './data/changelog.js';
import { HOUSE_CALLSIGN } from './save/names.js';
import { environment } from './world/environment';
import { DEBUG } from './config';
import { net, myCallsign } from './net/net';
import { TravelHUD } from './ui/TravelHUD';
import { live, EVENTS, WHALE_SPOTS } from './live/world';
import {travel,interact,returnToAircraft,resetTraversal,FOLLOW_MODES,travelSnapshot,flash} from './traversal/traversal';
import {race} from './race/race';
import {RaceUI} from './race/RaceUI';
import {missions} from './missions/missions';
import {MissionUI,JobsButton} from './missions/MissionUI';
const Scene=lazy(()=>import('./world/Scene'));
class SceneBoundary extends Component<{children:ReactNode;onFail:()=>void},{failed:boolean}> {
  state={failed:false};static getDerivedStateFromError(){return {failed:true};}componentDidCatch(){this.props.onFail();}render(){return this.state.failed?null:this.props.children;}
}
// What survives a trip to the portfolio and back: the plane where you left it, whether you were flying, where you have been.
const session={flightRef:{current:{...INITIAL}},flying:false,visited:[] as DestinationId[]};
/** The 3D world: landing screen, flight, HUDs and panels. Loaded on demand by App (the portfolio never downloads it). */
export default function WorldApp({onPortfolio,onFail}:{onPortfolio:(id?:DestinationId,anchor?:string)=>void;onFail:(why:'failed'|'slow')=>void}) {
  const [reduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const mode='world' as 'world'|'portfolio';
  const [failed,setFailed]=useState(false);
  const [holding,setHolding]=useState(false),[night,setNight]=useState(()=>{const n=save.get().prefs.night;environment.night=n?1:0;return n;}); const flightRef=session.flightRef;
  const [flying,setFlying]=useState(session.flying),[paused,setPaused]=useState(false),[ready,setReady]=useState(false),[muted,setMuted]=useState(()=>!audio.wanted);
  const [target,setTarget]=useState<DestinationId|null>(null),[panel,setPanel]=useState<DestinationId|null>(null),[focus,setFocus]=useState<ProjectId|undefined>();
  useEffect(()=>{session.flying=flying;},[flying]);
  const [reset,setReset]=useState(0),[routes,setRoutes]=useState(false),[help,setHelp]=useState(false),[settings,setSettings]=useState(false);
  const callsign=useSaved(s=>s.callsign),planeColor=useSaved(s=>s.planeColor),pilotButton=useRef<HTMLButtonElement>(null);
  // Anyone who reaches the 3D world gets a default callsign (HERON-17 style) they can change in pilot settings.
  // The update log remembers the last version you opened. A first-time visitor starts up to date; someone who was
  // here before the log existed gets the dot for the latest release.
  useEffect(()=>{if(mode!=='world')return;const returning=save.get().callsign!==HOUSE_CALLSIGN;myCallsign();
    if(!save.get().prefs.seenVersion)save.update(()=>({prefs:{seenVersion:returning?(CHANGELOG[1]?.version??LATEST.version):LATEST.version}}));},[mode]);
  const [log,setLog]=useState(false),logButton=useRef<HTMLButtonElement>(null),seenVersion=useSaved(s=>s.prefs.seenVersion);
  const unseen=!!seenVersion&&compareVersions(LATEST.version,seenVersion)>0;
  const openLog=()=>{setSettings(false);setTip(false);setLog(true);};
  const closeLog=()=>{setLog(false);logButton.current?.focus();};
  // Settings open from the footer pill, the boarding pass or the HUD callsign; focus returns to whichever opened it.
  const opener=useRef<HTMLElement|null>(null);
  const openSettings=()=>{setLog(false);opener.current=document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:pilotButton.current;setSettings(true);setTip(false);};
  const closeSettings=()=>{setSettings(false);const el=opener.current?.isConnected?opener.current:pilotButton.current;el?.focus();};
  // One-time hint, the first time you share the sky with someone: that's when your callsign starts to matter.
  const netVersion=useSyncExternalStore(net.subscribe,net.snapshot,net.snapshot),tipSeen=useSaved(s=>s.prefs.callsignTip),[tip,setTip]=useState(false);
  useEffect(()=>{if(flying&&!tipSeen&&!settings&&net.status==='online'&&net.online>=2){setTip(true);save.update(()=>({prefs:{callsignTip:true}}));}},[netVersion,flying,tipSeen,settings]);
  useEffect(()=>{if(!tip)return;const t=setTimeout(()=>setTip(false),9000);return()=>clearTimeout(t);},[tip]);
  useEffect(()=>{if(!flying)setTip(false);},[flying]);
  // Shared world events get one quiet note, the same moment for everyone in the room.
  const [worldNote,setWorldNote]=useState<{id:number;title:string;hint:string}|null>(null);
  const nightRef=useRef(night);nightRef.current=night;
  useEffect(()=>live.subscribe((kind,d)=>{if(kind!=='event'||!d.event)return;const e=d.event,info=EVENTS[e.type];
    const hint=e.type==='whale'?`Near ${WHALE_SPOTS[Math.floor(e.p.spot??0)%WHALE_SPOTS.length].name}`:e.type==='aurora'?(nightRef.current?'Look north':'Switch to night to see it'):info.hint;
    setWorldNote({id:e.id,title:info.title,hint});}),[]);
  useEffect(()=>{if(!worldNote)return;const t=setTimeout(()=>setWorldNote(null),7000);return()=>clearTimeout(t);},[worldNote]);
  const [visited,setVisited]=useState<DestinationId[]>(session.visited);
  useEffect(()=>{session.visited=visited;},[visited]);
  const [telemetry,setTelemetry]=useState<Telemetry>(()=>({...INITIAL,nearest:'about',distance:46,secret:false,discovery:null,impact:null,fps:60,drawCalls:0,travel:travelSnapshot(INITIAL)}));
  const [discoveries,setDiscoveries]=useState<string[]>(()=>save.get().discoveries.filter(id=>secrets.some(s=>s.id===id))); const [toast,setToast]=useState<string|null>(null);
  // Audio: one manager for the whole page; it starts at the first click or key press (browser rule).
  // Races: one controller (race/race.ts). Re-render on its events; starting a race drops hold, autopilot and panels.
  useSyncExternalStore(race.subscribe,race.snapshot,race.snapshot);const racing=race.active,raceMenu=race.phase==='menu';
  // Missions: their own controller (missions/missions.ts); a mission panel pauses the world like the race menu does.
  useSyncExternalStore(missions.subscribe,missions.snapshot,missions.snapshot);const missionPanel=!!missions.panel;
  useEffect(()=>{missions.sfx=n=>audio.sfx(n);},[]);
  useEffect(()=>{race.sfx=n=>audio.sfx(n);race.onBegin=()=>{autoHold.current=false;setHolding(false);setTarget(null);setRoutes(false);setPanel(null);setPaused(false);setHelp(false);};},[]);
  useEffect(()=>{audio.install();if(DEBUG)Object.assign(window as unknown as object,{__audio:audio,__travelA:travel,__save:save});},[]);
  const toggleSound=()=>{const next=!muted;setMuted(next);audio.setEnabled(!next);};
  useEffect(()=>{audio.setScene(true);return()=>audio.setScene(false);},[]);
  // Multiplayer: connected only while actually in the 3D world; before take-off we just peek at the count.
  useEffect(()=>{net.setActive(flying&&mode==='world'&&!failed);if(!flying&&mode==='world')net.peek();},[flying,mode,failed]);
  useEffect(()=>()=>net.setActive(false),[]);
  useEffect(()=>{if(DEBUG)Object.assign(window as unknown as object,{__net:net});},[]);
  const nightFirst=useRef(true);useEffect(()=>{if(nightFirst.current){nightFirst.current=false;return;}audio.sfx(night?'night':'day');},[night]);
  const panelWas=useRef(false);useEffect(()=>{if(!!panel!==panelWas.current){audio.sfx(panel?'panelOpen':'panelClose');panelWas.current=!!panel;}},[panel]);
  const tv=telemetry.travel,planeHud=!FOLLOW_MODES.includes(tv.mode);
  const backToPlane=()=>{returnToAircraft();setPaused(false);setPanel(null);};
  // Exploring engages hold automatically; closing releases it only if we were the ones who engaged it.
  const autoHold=useRef(false);
  const explore=(id:DestinationId,f?:ProjectId)=>{if(race.active)return;setFocus(f);if(flying&&!holding&&travel.mode==='flying'){autoHold.current=true;setHolding(true);}setPanel(id);setVisited(v=>v.includes(id)?v:[...v,id]);setTarget(null);setRoutes(false);};
  const fail=()=>{setFailed(true);onFail('failed');};
  const quick=(id:DestinationId='about',anchor?:string)=>{setPanel(null);setRoutes(false);onPortfolio(id,anchor);};
  // The project exhibition on Project airspace opens the projects panel on one case study.
  const exploreRef=useRef(explore);exploreRef.current=explore;
  useEffect(()=>{registerExhibits();exhibitions.open=id=>exploreRef.current('projects',id);return()=>{exhibitions.open=()=>{};};},[]);
  // If the world never finishes loading, offer the portfolio instead of an endless loading card.
  const [slow,setSlow]=useState(false);
  useEffect(()=>{if(ready)return;const t=setTimeout(()=>setSlow(true),20000);return()=>clearTimeout(t);},[ready]);
  const select=(id:DestinationId)=>{if(race.active){flash('Autopilot is off during a race');setRoutes(false);return;}if(flying&&travel.mode!=='flying'){flash('Back in the aircraft first, then pick a destination');setRoutes(false);return;}setHolding(false);setTarget(id);setFlying(true);setPaused(false);setPanel(null);setRoutes(false);};
  const toggleHold=()=>{if(race.active)return;autoHold.current=false;setHolding(h=>!h);setTarget(null);setPaused(false);};
  useEffect(()=>{const id=telemetry.discovery;if(id&&!discoveries.includes(id)){setDiscoveries(v=>[...v,id]);setToast(id);audio.sfx('discovery');save.update(s=>s.discoveries.includes(id)?null:{discoveries:[...s.discoveries,id]});}},[telemetry.discovery,discoveries]);
  useEffect(()=>{save.update(()=>({prefs:{night}}));},[night]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),5500);return()=>clearTimeout(timer);},[toast]);
  useEffect(()=>{const resize=()=>{if(innerWidth<760){setPanel(null);onPortfolio();}};window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(mode!=='world'||panel||e.repeat)return;
      if(missions.panel){if(e.key==='Escape')missions.close();return;}const el=e.target as HTMLElement;if(el.closest('input,select,textarea,[contenteditable],dialog,.settings-panel')||document.querySelector('dialog[open]'))return;
      const k=e.key.toLowerCase();
      // E / Enter: the traversal layer (land, park, exit, board, dock…) gets first say; otherwise explore nearby.
      // During a race, E belongs to the race (nothing to explore or board until it is over).
      if((k==='e'||k==='enter')&&race.active)return;
      if((k==='e'||(k==='enter'&&!el.closest('button,a')))&&flying&&!paused){
        if(travel.prompt?.id==='land'){setTarget(null);setHolding(false);autoHold.current=false;}
        if(interact())return;
        if(k==='e'&&telemetry.nearest)explore(telemetry.nearest);
      }
      if(k==='h'&&flying&&travel.mode==='flying'&&!telemetry.travel.grounded)toggleHold();
      if(e.key.toLowerCase()==='p'&&flying)setPaused(p=>!p);
      if(e.key==='Escape'&&race.phase==='menu'){race.closeMenu();return;}
      if(e.key==='Escape'&&(race.phase==='results'||race.phase==='spectating')){race.close();return;}
      if(e.key==='Escape'){setHelp(false);setRoutes(false);if(flying)setPaused(true);}
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[mode,panel,flying,paused,telemetry.nearest,holding]);
  return <div className={`world-app ${flying?'is-flying':''}`}>
    <a className="skip-link" href="#" onClick={e=>{e.preventDefault();quick();}}>Skip flight and view portfolio</a>
    <header className="world-header"><a className="wordmark" href="#" onClick={e=>{e.preventDefault();setFlying(false);setTarget(null);}}>RN<span>RAMI NAIRATT<small>A WORLD TO EXPLORE</small></span></a><OnlineStatus/><button className="quick-view" onClick={()=>quick()}>View portfolio <ArrowUpRight size={17}/></button></header>
    <main className="world-stage" aria-label="Interactive airplane portfolio">
      <div className="canvas-wrap"><SceneBoundary onFail={fail}><Suspense fallback={null}><Scene flightRef={flightRef} holding={holding} night={night} inspect={panel} onCollision={()=>{setTarget(null);}} flying={flying} paused={paused||help||settings||log||raceMenu||missionPanel} target={target} reset={reset} reduced={reduced} onUpdate={setTelemetry} onReady={()=>setReady(true)} onArrive={()=>{setHolding(true);setTarget(null);}} onExplore={explore} onFallback={fail}/></Suspense></SceneBoundary></div>
      <div id="net-tags" className="net-tags" aria-hidden="true"/><div id="race-tags" className="net-tags race-tags" aria-hidden="true"/><div className="scene-vignette"/><div id="scene-fade" className="scene-fade" aria-hidden="true"/>
      {DEBUG&&flying&&<pre id="flight-debug" className="flight-debug" aria-hidden="true"/>}
      {!ready&&<div className="loading-flight" role="status"><span>YYZ — TORONTO</span><Plane size={28}/><strong>FLIGHT {callsign}</strong><small>PREPARING FOR DEPARTURE</small></div>}
      {!ready&&slow&&<div className="loading-slow" role="status"><p>The world is taking longer than usual to load.</p><button className="primary" onClick={()=>{onFail('slow');}}>View the portfolio <ArrowUpRight size={16}/></button></div>}
      <div className="world-markers" aria-label="World destinations">{destinations.map(d=><button key={d.id} id={`marker-${d.id}`} className={`world-marker ${visited.includes(d.id)?'visited':''}`} onClick={()=>explore(d.id)}><span className="marker-number">{visited.includes(d.id)?'✓':d.code}</span><span>{d.title}<small>{d.name} · <span data-distance/></small></span><ArrowUpRight size={13}/></button>)}</div>
      {!flying&&<section className="boarding"><div className="boarding-kicker"><span>YYZ</span><div className="flight-line"/><Plane size={17}/><span>YOUR NEXT CHAPTER</span></div><h1>A little curious.<br/>Always<br/><em>exploring.</em></h1><p>{PROFILE.intro}</p><button className="takeoff" disabled={!ready} onClick={()=>{setFlying(true);setPaused(false);}}><Plane size={19}/>{ready?'Let’s take flight':'Preparing your aircraft…'}<ArrowRight size={19}/></button><button className="skip-boarding portfolio-route" onClick={()=>quick()}>Prefer the direct route? <span>View the professional portfolio <ArrowUpRight size={14}/></span></button><div className="boarding-pass"><div><span>PASSENGER</span><strong>YOU, THE CURIOUS ONE</strong></div><div><span>FLIGHT</span><button className="pass-callsign" onClick={openSettings} aria-label={`Flight ${callsign}. Choose your callsign and plane colour`} title="Choose your callsign and plane colour"><i style={{background:planeColor}}/>{callsign}<Pencil size={9} strokeWidth={2.4}/></button></div><div className="boarding-barcode" aria-hidden="true"/></div></section>}
      {!flying&&<div className="world-caption"><span>EXPLORATION HAS NO WRONG TURNS.</span><p>Six destinations. One connected story.</p></div>}
      {flying&&<RaceUI/>}
      {flying&&<MissionUI/>}
      {flying&&planeHud&&<FlightHUD racing={racing} holding={holding} onHold={toggleHold} visited={visited} discoveries={discoveries} telemetry={telemetry} target={target} paused={paused} prompt={tv.prompt} hint={tv.hint} onPause={()=>setPaused(p=>!p)} onReset={()=>{flightRef.current={...INITIAL};resetTraversal();setHolding(false);setReset(r=>r+1);setTarget(null);setPaused(false);}} onSelect={select} onExplore={explore} onCancel={()=>setTarget(null)} onPilot={openSettings}/>}
      {flying&&!planeHud&&<TravelHUD racing={racing} telemetry={telemetry} paused={paused} onPause={()=>setPaused(p=>!p)} onReturn={backToPlane} visited={visited} discoveries={discoveries}/>}
      {flying&&paused&&!panel&&<div className="pause-card"><span className="eyebrow">{planeHud?'A MOMENT ABOVE IT ALL':'A MOMENT ON THE ISLANDS'}</span><h2>{planeHud?'Enjoy the view.':'Take a breather.'}</h2><div className="pause-actions"><button className="primary" autoFocus onClick={()=>setPaused(false)}>{racing?<>Resume race <Play size={17}/></>:planeHud?<>Resume flight <Plane size={17}/></>:<>Keep exploring <Play size={17}/></>}</button>{!planeHud&&!racing&&<button className="secondary" onClick={backToPlane}>Return to aircraft <Plane size={17}/></button>}</div>
        {racing&&<div className="pause-race">{race.phase==='racing'&&<button onClick={()=>{race.resetToCheckpoint();setPaused(false);}}>Back to last checkpoint</button>}{!race.mp&&<button onClick={()=>{race.retry();setPaused(false);}}>Restart race</button>}<button onClick={()=>{race.cancel(race.mp?'You left the race':'Race cancelled');setPaused(false);}}>{race.mp?'Leave race':'Cancel race'}</button>{race.mp&&<small>Multiplayer races keep running while you are paused.</small>}</div>}</div>}
      {toast&&flying&&<div className="secret-note" role="status"><span>SECRET DISCOVERED</span>✦ {secrets.find(s=>s.id===toast)?.title}<small>{secrets.find(s=>s.id===toast)?.message}</small></div>}
      {worldNote&&flying&&<div key={worldNote.id} className={`world-note ${toast?'lower':''}`} role="status"><span>WORLD EVENT</span>{worldNote.title}{worldNote.hint&&<small>{worldNote.hint}</small>}</div>}
      {tip&&flying&&!settings&&<div className="pilot-tip" role="status"><i style={{background:planeColor}}/><span>You’re <strong>{callsign}</strong> to other explorers.</span><button onClick={openSettings}>Change it</button><button className="pilot-tip-close" onClick={()=>setTip(false)} aria-label="Dismiss"><X size={14}/></button></div>}
      {routes&&<RouteMenu onSelect={select} onClose={()=>setRoutes(false)}/>}
      {help&&<div className="help-card" role="region" aria-label="Flight controls"><button className="close-help" onClick={()=>setHelp(false)} aria-label="Close controls"><X size={20}/></button><p className="eyebrow">A QUICK PREFLIGHT</p><h2>You’ll get the hang of it.</h2><p>Pitch the nose to climb or descend and bank into turns. Throttle sets your speed; slow down too much and the nose drops. H settles into a stable hold. Bumps are gentle, with no lost progress.</p><dl><dt>A / D or ← / →</dt><dd>Turn left / right</dd><dt>W / S or ↑ / ↓</dt><dd>Pitch down / pitch up</dd><dt>Shift / Q</dt><dd>Throttle up / down</dd><dt>Space</dt><dd>Airbrake / wheel brakes</dd><dt>Q at idle</dt><dd>Reverse (on the ground)</dd><dt>H</dt><dd>Hold / resume flight</dd><dt>E</dt><dd>Explore nearby / exit once stopped</dd><dt>P / Escape</dt><dd>Pause / pause and close menus</dd></dl><p className="help-sub">LANDING, ON FOOT AND AT SEA</p><p>Landing is all yours. Line up with a runway, ease the throttle back with Q (Space is an airbrake), let it sink gently and flare with S just above the tarmac. Once down, hold Space to brake. When you've stopped, E climbs out. Walk to a boat at the marina: every island has a dock.</p><dl><dt>W A S D</dt><dd>Walk / steer the boat</dd><dt>Shift</dt><dd>Jog / boat boost</dd><dt>E</dt><dd>Exit, board, go ashore</dd><dt>Drag / wheel</dt><dd>Orbit / zoom the camera</dd><dt>Space</dt><dd>Boat horn</dd><dt>Escape</dt><dd>Menu and Return to aircraft</dd></dl><p>Choose a destination on the radar or flight plan for autopilot. It will climb to a safe altitude and hold near the island. Press E to explore.</p><button className="primary" onClick={()=>setHelp(false)}>Ready to explore <ArrowRight size={17}/></button></div>}
    </main>
    <footer className="world-footer"><button className="flight-plan" onClick={()=>setRoutes(r=>!r)} aria-expanded={routes}><Map size={18}/><span>Flight plan</span><small>{visited.length.toString().padStart(2,'0')} / 06 EXPLORED</small></button><div className="controls-hint"><span className="key-cluster"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span> {tv.mode==='boating'?'TO SAIL':planeHud?'TO FLY':'TO WALK'} <span className="hint-divider"/>{planeHud?<><kbd>Shift</kbd><kbd>Q</kbd> THROTTLE <span className="hint-divider"/><kbd>Space</kbd> BRAKE <span className="hint-divider"/><kbd>E</kbd> {tv.grounded?'EXIT WHEN STOPPED':'TO EXPLORE'}</>:<><kbd>Shift</kbd> {tv.mode==='boating'?'BOOST':'JOG'} <span className="hint-divider"/><kbd>E</kbd> INTERACT</>}</div><div className="footer-actions">{flying&&<JobsButton/>}<button ref={logButton} className="log-button" onClick={()=>log?closeLog():openLog()} aria-haspopup="dialog" aria-expanded={log} aria-label={`What's new in version ${LATEST.version}${unseen?', new since your last visit':''}`} title="What’s new"><Sparkles size={16}/>{unseen&&<i className="log-dot"/>}<span>V{LATEST.version}</span></button><button ref={pilotButton} className="pilot-button" onClick={()=>settings?closeSettings():openSettings()} aria-haspopup="dialog" aria-expanded={settings} aria-label={`Pilot settings, callsign ${callsign}`}><i style={{background:planeColor}}/><span>{callsign}</span></button><button onClick={()=>setNight(n=>!n)} aria-label={night?"Switch to day":"Switch to night"} aria-pressed={night}>{night?<Moon size={18}/>:<Sun size={18}/>}<span>{night?"NIGHT":"DAY"}</span></button><button onClick={()=>setHelp(h=>!h)} aria-label="Show flight controls"><Compass size={19}/><span>Controls</span></button><button onClick={toggleSound} aria-label={muted?'Enable sound':'Mute sound'} aria-pressed={!muted}>{muted?<VolumeX size={18}/>:<Volume2 size={18}/>}<span>SOUND {muted?'OFF':'ON'}</span></button></div></footer>
    {settings&&<SettingsPanel onClose={closeSettings}/>}
    {log&&<UpdateLog onClose={closeLog}/>}
    {panel&&<DestinationPanel section={panel} focus={panel==='projects'?focus:undefined} onClose={()=>{setPanel(null);if(autoHold.current){autoHold.current=false;setHolding(false);}}} onPortfolio={()=>quick(panel,panel==='projects'&&focus?`project-${focus}`:undefined)}/>}
  </div>;
}
/** Header status: the original "personal airspace" line, or how many explorers are in the world right now. */
function OnlineStatus(){
  useSyncExternalStore(net.subscribe,net.snapshot,net.snapshot);
  const n=net.online,live=net.status==='online';
  if(!n)return <div className="header-center"><span className="status-dot"/>PERSONAL AIRSPACE <span className="header-separator">/</span> EST. 2026</div>;
  const label=live&&n===1?'FLYING SOLO RIGHT NOW':`${n} EXPLORER${n===1?'':'S'} ${live?'ONLINE':'IN THE AIR'}`;
  return <div className="header-center" role="status" aria-live="polite"><span className={`status-dot ${n>1||!live?'live':''}`}/>{n>1||!live?'SHARED':'PERSONAL'} AIRSPACE <span className="header-separator">/</span> {label}</div>;
}
