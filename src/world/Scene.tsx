import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {memo,useEffect,useMemo,useRef,type MutableRefObject} from 'react';
import * as THREE from 'three';
import {World} from './World';
import {Lighting} from './Lighting';
import {environment} from './environment';
import {PlayerAircraft} from '../aircraft/Aircraft';
import {INITIAL,stepFlight} from '../aircraft/flight';
import {resolveCollision} from './collision';
import {ChaseView,FollowCam,CameraBlend,RIGS} from './view';
import {travel,updateTraversal,FOLLOW_MODES,ON_BOAT,planeVisualY,actor,discovering,travelSnapshot,boatSeat,flash,resetToRunway,type TravelSnapshot} from '../traversal/traversal';
import {Actors} from '../traversal/Actors';
import {stylizeTree} from './shading';
import {Trails} from '../aircraft/Trails';
import {SpeedLines} from './SpeedLines';
import {obstacles,buildings,terrainHeight} from './layout';
import {approachTarget,hasArrived} from './navigation';
import {type DestinationId} from '../data/portfolio';
import {destinations} from './places';
import {DEBUG,SHOW_COLLIDERS,FIXED_STEP,POST} from '../config';
import {Post} from './Post';
import {audio} from '../audio';
import {paved} from './props';
import {weather} from '../live/weather';
import {Rain} from '../live/Rain';
import {Events} from '../live/Events';
import {Npcs} from '../live/Npcs';
import {net,type Pose} from '../net/net';
import {Remotes} from '../net/Remotes';
import {race} from '../race/race';
import {RaceWorld} from '../race/Course';
import {missions} from '../missions/missions';
import {MissionWorld} from '../missions/MissionWorld';
import {Exhibits} from './Exhibits';
audio.paved=paved;
export type Telemetry=typeof INITIAL & {nearest:DestinationId|null;distance:number;secret:boolean;discovery:string|null;impact:string|null;fps:number;drawCalls:number;travel:TravelSnapshot};
type Props={flying:boolean;paused:boolean;holding:boolean;night:boolean;inspect:DestinationId|null;target:DestinationId|null;reset:number;reduced:boolean;flightRef:MutableRefObject<typeof INITIAL>;onUpdate:(t:Telemetry)=>void;onReady:()=>void;onArrive:(id:DestinationId)=>void;onExplore:(id:DestinationId)=>void;onCollision:()=>void;onFallback:()=>void};
const OVERVIEW={pos:new THREE.Vector3(128,96,176),look:new THREE.Vector3(-8,6,-6)};
// The landmark each destination's cinematic camera frames (tallest structure on the island).
const FOCUS=Object.fromEntries(destinations.map(d=>{const tall=buildings.filter(b=>b.region===d.id).sort((a,b)=>b.h-a.h)[0];return [d.id,{x:d.x,z:d.z,y:tall?tall.y+tall.h*.45:20}];}));
const MARKER_Y=Object.fromEntries(destinations.map(d=>[d.id,Math.max(...buildings.filter(b=>b.region===d.id).map(b=>b.y+b.h))+14]));
function FlightScene({flying,paused,holding,night,inspect,target,reduced,flightRef,onUpdate,onReady,onArrive,onExplore,onCollision,onFallback}:Props){
 const gl=useThree(s=>s.gl),scene=useThree(s=>s.scene),camera=useThree(s=>s.camera);const plane=useRef<THREE.Group>(null!),state=flightRef;
 const keys=useRef(new Set<string>()),lastReport=useRef(0),ready=useRef(false),arrivalLatch=useRef<string|null>(null);
 const v=useMemo(()=>({camTarget:new THREE.Vector3().copy(OVERVIEW.look),camPos:new THREE.Vector3().copy(OVERVIEW.pos),look:new THREE.Vector3().copy(OVERVIEW.look),projected:new THREE.Vector3(),inspectT:0,chase:new ChaseView(),follow:new FollowCam(),camDir:new THREE.Vector3(),blend:new CameraBlend(),mode:'overview',revision:-1,cut:0}),[]);
 const debugEl=useRef<HTMLElement|null>(null);
 const compiled=useRef(false);
 const markers=useRef(new Map<string,{el:HTMLElement;label:Element|null;text:string;vis:string}>());
 const impact=useRef({message:'',time:-10}),metrics=useRef({time:0,frames:0,fps:60,drawCalls:0});
 useEffect(()=>{const c=gl.domElement;c.addEventListener('webglcontextlost',onFallback);return()=>c.removeEventListener('webglcontextlost',onFallback);},[gl,onFallback]);
 useEffect(()=>{arrivalLatch.current=null;},[target]);
 useEffect(()=>{race.attach(flightRef);},[flightRef]);
 useEffect(()=>{
  // Drag to orbit and wheel to zoom, only while the follow camera (on foot / at the helm) is live.
  const c=gl.domElement;let drag:{x:number;y:number;id:number}|null=null;
  const down=(e:PointerEvent)=>{if(v.mode!=='follow')return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};c.setPointerCapture?.(e.pointerId);c.style.cursor='grabbing';};
  const move=(e:PointerEvent)=>{if(!drag||e.pointerId!==drag.id)return;v.follow.drag(e.clientX-drag.x,e.clientY-drag.y);drag.x=e.clientX;drag.y=e.clientY;};
  const up=(e:PointerEvent)=>{if(drag&&e.pointerId===drag.id){drag=null;c.style.cursor='';}};
  const wheel=(e:WheelEvent)=>{if(v.mode!=='follow')return;e.preventDefault();v.follow.wheel(e.deltaY);};
  c.addEventListener('pointerdown',down);c.addEventListener('pointermove',move);c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up);c.addEventListener('wheel',wheel,{passive:false});
  return()=>{c.removeEventListener('pointerdown',down);c.removeEventListener('pointermove',move);c.removeEventListener('pointerup',up);c.removeEventListener('pointercancel',up);c.removeEventListener('wheel',wheel);};
 },[gl,v]);
 useEffect(()=>{if(DEBUG)Object.assign(window as unknown as object,{__flight:flightRef,__camera:camera,__travel:travel,__scene:scene});},[flightRef,camera,scene]);
 useEffect(()=>{
  const down=(e:KeyboardEvent)=>{const el=e.target as HTMLElement;if(el?.closest?.('input,select,textarea,[contenteditable]'))return;
    // Space is the brake. A HUD or footer button that still has focus from a click must not swallow it
    // (Enter still activates a focused button for keyboard users).
    if(e.key===' '&&el?.closest?.('.world-footer button,.flight-top button,.boarding-pass button,.race-hud button,.race-invite button')){e.preventDefault();el.blur();}
    else if(el?.closest?.('button,a')&&e.key===' ')return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();keys.current.add(e.key.toLowerCase());};
  const up=(e:KeyboardEvent)=>keys.current.delete(e.key.toLowerCase());const clear=()=>keys.current.clear();
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
  return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear);};},[]);
 useFrame(({camera,clock,size},frameDelta)=>{
  const rawDelta=FIXED_STEP?(DEBUG&&(window as unknown as {__dt?:number}).__dt)||1/60:frameDelta,delta=Math.min(rawDelta,.05);
  if(DEBUG){const w=window as unknown as {__frames?:number};w.__frames=(w.__frames??0)+1;}
  if(!ready.current){camera.position.copy(OVERVIEW.pos);camera.lookAt(OVERVIEW.look);ready.current=true;onReady();}
  // Every standard material in the scene gets the shared stylised lighting (cheap, idempotent re-check).
  if(metrics.current.frames%60===0)stylizeTree(scene);
  let s=state.current;const destination=destinations.find(d=>d.id===target),now=clock.elapsedTime;
  // Compile every shader program up front (after stylising) so nothing compiles mid-flight and hitches.
  if(!compiled.current&&now>.3){compiled.current=true;stylizeTree(scene);gl.compile(scene,camera);}
  if(flying&&!paused&&!document.hidden&&travel.mode==='flying'){
   /* input -> intent */
   const k=keys.current,has=(...n:string[])=>n.some(x=>k.has(x));
   // Shift / Q: throttle up / down (held = gradual, never snaps). Space: airbrake aloft, wheel brakes on the ground.
   const input={turn:Number(has('d','arrowright'))-Number(has('a','arrowleft')),climb:Number(has('s','arrowdown'))-Number(has('w','arrowup')),
     throttle:Number(has('shift','r'))-Number(has('q','f')),brake:has(' '),hold:holding};
   /* pre-physics + physics (fixed substeps), then collision resolution */
   // Race countdown: the aircraft rolls in on the starting rail (controls locked), so it crosses the line at GO.
   const railed=race.locked;
   const next=railed?race.railFlight():stepFlight(s,input,rawDelta,destination?approachTarget(s,destination):null);
   const collision=railed?{state:next,impact:null}:resolveCollision(s,next);s=collision.state;
   // Weather aloft: the air mass drifts with the shared wind (a light crosswind to correct for) and storms add
   // a little turbulence. Both fade out close to the ground so landings stay fair.
   // (A ranked race runs in standard conditions: the weather shows, but doesn't push.)
   if(!s.grounded&&!s.held&&!travel.calm&&!railed){const agl=s.y-9,near=THREE.MathUtils.smoothstep(agl,3,40),k=.3*(.35+.65*near),T=weather.turbulence*(.35+.65*near);
     s={...s,x:s.x+weather.windX*k*rawDelta,z:s.z+weather.windZ*k*rawDelta};
     if(T>.02){const q=now;s.rollRate+=(Math.sin(q*2.3)+.6*Math.sin(q*5.7+1.3))*T*2.4*rawDelta;s.pitchRate+=(Math.sin(q*1.9+.7)+.5*Math.sin(q*4.3))*T*1.3*rawDelta;s.sink+=Math.sin(q*1.3+2.1)*T*3*rawDelta;}}
   if(collision.impact&&now-impact.current.time>1.5){impact.current={message:collision.impact,time:now};audio.sfx(s.grounded?'thud':'impact',.7);v.chase.kick(collision.impact.startsWith('Obstacle')?1:.6);onCollision();}
   state.current=s;
   // Wheels meeting the ground: the pilot did that, so the world answers (sound, camera, a word on the HUD).
   const touch=s.touch;
   if(touch&&touch.kind!=='liftoff'&&touch.kind!=='rolloff'){
     missions.touchdown(touch.kind); // fragile cargo minds how you land
     const vs=touch.vs??0;
     if(touch.kind==='crash'&&race.onCrash()){audio.sfx('impact');s=state.current;}
     else if(touch.kind==='crash'){
       audio.sfx('impact');v.chase.kick(1.2);impact.current={message:'Hard landing · back on the runway',time:now};onCollision();
       resetToRunway(state);s=state.current;v.chase.reset(s);
       const fade=document.getElementById('scene-fade');if(fade){fade.classList.remove('on');void fade.offsetWidth;fade.classList.add('on');}
     }else if(touch.kind==='rough'){audio.sfx('rough');v.chase.kick(.9);v.chase.bump(1.3);flash('Rough landing · hold it steady');}
     else{audio.sfx('touchdown',touch.kind==='smooth'?.45:.85);v.chase.bump(Math.min(1,.25+vs*.25));
       flash(touch.kind==='smooth'?(touch.surface==='grass'?'Smooth landing on the grass':'Smooth landing'):touch.surface==='grass'?'Down on the grass · Space to brake':'Touchdown · Space to brake');}
   }
  }
  /* traversal: landing, parking, walking, boating (one state machine; only the live system updates) */
  if(flying&&!paused&&!document.hidden&&(!inspect||travel.mode==='flying')){
   updateTraversal({flight:state,keys:keys.current,dt:delta,camYaw:v.follow.yaw});s=state.current;
   if(travel.aim!==null){v.follow.aim(travel.aim);travel.aim=null;}
   if(travel.explore){const id=travel.explore;travel.explore=null;onExplore(id);}
  }
  /* races: timing, checkpoints, countdown (the clock pauses with the game in a solo run) */
  if(flying&&!document.hidden){race.frame(travel.mode==='flying'?Math.min(rawDelta,.1):delta,paused||(!!inspect&&travel.mode!=='flying'),travel.mode);s=state.current;
   /* missions: offers, people, cargo, the job in hand (its clock pauses with the game) */
   missions.frame(delta,paused||(!!inspect&&travel.mode!=='flying'));}
  if(race.cut!==v.cut&&camera instanceof THREE.PerspectiveCamera){
   // The race moved the vehicle (onto the grid, back to a checkpoint): dip to the page colour and cut the camera.
   v.cut=race.cut;const fade=document.getElementById('scene-fade');if(fade){fade.classList.remove('on');void fade.offsetWidth;fade.classList.add('on');}
   if(travel.mode==='flying'){v.chase.reset(s);camera.position.set(s.x-Math.sin(s.heading)*13.5,s.y+3.4,s.z+Math.cos(s.heading)*13.5);camera.lookAt(s.x,s.y+1.2,s.z);}
   else v.follow.reset(camera,travel.cameraYaw,RIGS.boat);
  }
  const tm=travel.mode,a=actor(s),planeY=planeVisualY(s.y);
  environment.x=flying?a.x:0;environment.z=flying?a.z:0;environment.planeY=flying&&tm==='flying'?planeY:999;
  // Suspension: the struts compress on touchdown (visual only), the nose settling a touch after the mains.
  plane.current.position.set(s.x,planeY+(s.gear??0),s.z);plane.current.rotation.set(s.pitch+(s.gear??0)*.3,-s.heading,s.bank,'YXZ');
  /* post-physics: world queries */
  const nearest=destinations.reduce((p,q)=>Math.hypot(p.x-a.x,p.z-a.z)<Math.hypot(q.x-a.x,q.z-a.z)?p:q),distance=Math.hypot(nearest.x-a.x,nearest.z-a.z);
  if(destination&&flying&&!paused&&tm==='flying'&&hasArrived(s,destination)&&arrivalLatch.current!==target){arrivalLatch.current=target;onArrive(destination.id);}
  /* view */
  const following=FOLLOW_MODES.includes(tm);
  const mode=inspect&&flying?'inspect':flying?(following?'follow':'chase'):'overview';
  if(mode!==v.mode&&camera instanceof THREE.PerspectiveCamera){
   // Aircraft <-> person/boat hand-offs cross-fade the camera instead of cutting.
   const far=camera.position.distanceTo(v.projected.set(a.x,a.y,a.z))>70;
   if(far&&(((mode==='chase'||mode==='follow')&&(v.mode==='chase'||v.mode==='follow'))||(v.mode==='inspect'&&mode==='follow'))){
    // A long jump (Return to aircraft, leaving a destination panel on foot): dip to the page colour and cut,
    // rather than fly the camera through islands. (The follow camera snaps itself once it is far away.)
    if(mode==='chase'){camera.position.set(s.x-Math.sin(s.heading)*13.5,s.y+3.4,s.z+Math.cos(s.heading)*13.5);camera.lookAt(s.x,s.y+1.2,s.z);}
    const fade=document.getElementById('scene-fade');if(fade){fade.classList.remove('on');void fade.offsetWidth;fade.classList.add('on');}
   }else if((v.mode==='chase'&&mode==='follow')||(v.mode==='follow'&&mode==='chase'))v.blend.start(camera,reduced?.5:.95);
   if(mode==='chase')v.chase.reset(s);
   if(mode==='follow')v.follow.reset(camera,v.mode==='inspect'?v.follow.yaw:travel.cameraYaw,ON_BOAT.includes(tm)?RIGS.boat:RIGS.foot);
   v.look.copy(v.chase.look.lengthSq()?v.chase.look:v.look);v.mode=mode;
  }
  if(mode==='chase'&&camera instanceof THREE.PerspectiveCamera){v.chase.update(camera,s,delta,reduced);v.look.copy(v.chase.look);v.blend.apply(camera,delta);}
  else if(mode==='follow'&&camera instanceof THREE.PerspectiveCamera){
   const boat=travel.boat>=0?travel.boats[travel.boat]:null,atHelm=!!boat&&(tm==='boating'||(tm==='exitingBoat'&&travel.time<.6)||(tm==='enteringBoat'&&travel.time>.7));
   v.follow.setRig(boat&&tm!=='exitingBoat'?RIGS.boat:tm==='exitingBoat'&&travel.time<.6?RIGS.boat:RIGS.foot);
   const seat=atHelm?boatSeat(boat!,travel.clock):null;
   const p=travel.pilot,target=seat?{x:boat!.x,y:seat.y-.4,z:boat!.z,heading:boat!.heading,speed:boat!.speed}:{x:p.x,y:p.y,z:p.z,heading:p.heading,speed:tm==='onFoot'?travel.walker.speed:0};
   v.follow.update(camera,target,delta,reduced,terrainHeight);v.look.copy(v.follow.look);v.blend.apply(camera,delta);
  }
  else{
   let ease=1-Math.exp(-delta*1.8);
   if(mode==='inspect'){
    // Cinematic: a slow orbit that frames the destination's landmark beside the open panel.
    v.inspectT+=delta;const f=FOCUS[inspect!],a=Math.atan2(s.x-f.x,s.z-f.z)+v.inspectT*.05;
    v.camPos.set(f.x+Math.sin(a)*78,f.y+46,f.z+Math.cos(a)*78);
    // The panel covers the right side on wide screens, so aim right of the landmark to frame it on the left.
    const shift=innerWidth>900?Math.min(34,(680/innerWidth)*60):0;v.camTarget.set(f.x+Math.cos(a)*shift,f.y,f.z-Math.sin(a)*shift);ease=1-Math.exp(-delta*1.4);
   }else{v.inspectT=0;v.camPos.copy(OVERVIEW.pos);v.camTarget.copy(OVERVIEW.look);v.camPos.x+=Math.sin(now*.08)*8;v.camPos.z+=Math.cos(now*.08)*5;}
   camera.position.lerp(v.camPos,ease);v.look.lerp(v.camTarget,1-Math.exp(-delta*4));camera.lookAt(v.look);
   if(camera instanceof THREE.PerspectiveCamera){const fov=mode==='inspect'?40:36;if(Math.abs(camera.fov-fov)>.01){camera.fov=THREE.MathUtils.damp(camera.fov,fov,2,delta);camera.updateProjectionMatrix();}}
  }
  /* multiplayer: share what we are right now (the client throttles to ~10/s and skips idle frames) */
  if(flying&&!document.hidden)net.send(localPose(s,tm,planeY));
  /* audio: the manager mixes from this snapshot (it throttles itself) */
  {const k=keys.current,b=travel.boat>=0?travel.boats[travel.boat]:null;camera.getWorldDirection(v.camDir);
   audio.frame({dt:rawDelta,paused,panel:!!inspect,active:flying,mode:tm,night:environment.night,
     flight:{throttle:s.throttle,speed:s.speed,y:s.y,grounded:s.grounded,brake:s.brake??0,surface:s.surface??'runway'},
     boat:b?{speed:b.speed,throttle:tm==='boating'?(k.has('w')||k.has('arrowup')?1:0)-(k.has('s')||k.has('arrowdown')?1:0):0,boost:tm==='boating'&&k.has('shift')}:null,
     listener:{x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:Math.atan2(v.camDir.x,-v.camDir.z)},actor:{x:a.x,z:a.z}});}
  if(DEBUG){debugEl.current??=document.getElementById('flight-debug');const d=debugEl.current;if(d&&now-lastReport.current>.1)d.textContent=[
    `mode      ${s.mode}${holding?' (hold)':''}  travel ${tm}`,`speed     ${s.speed.toFixed(1)} m/s  ${(s.speed*3.6).toFixed(0)} km/h`,`velocity  ${s.vx.toFixed(1)}, ${s.vy.toFixed(1)}, ${s.vz.toFixed(1)}`,
    `pitch     ${(s.pitch*57.3).toFixed(1)}°  rate ${(s.pitchRate*57.3).toFixed(0)}°/s`,`roll      ${(-s.bank*57.3).toFixed(1)}°  rate ${(-s.rollRate*57.3).toFixed(0)}°/s`,`yaw rate  ${(s.yawRate*57.3).toFixed(1)}°/s  hdg ${(((s.heading*57.3)%360+360)%360).toFixed(0)}°`,
    `throttle  ${(s.throttle*100).toFixed(0)}% → ${(s.setting*100).toFixed(0)}%`,`lift      ${s.lift.toFixed(2)} W   sink ${s.sink.toFixed(2)} m/s`,`drag      ${s.drag.toFixed(2)} m/s²`,`alt       ${s.y.toFixed(1)} m   fps ${metrics.current.fps}`].join('\n');}
  // Markers: cached elements, compositor-only transforms (no layout work per frame), text only when it changes.
  for(const d of destinations){let mk=markers.current.get(d.id);if(!mk||!mk.el.isConnected){const el=document.getElementById(`marker-${d.id}`);if(!el)continue;mk={el,label:el.querySelector('[data-distance]'),text:'',vis:''};markers.current.set(d.id,mk);}
    v.projected.set(d.x,MARKER_Y[d.id],d.z).project(camera);const p=v.projected,dist=Math.hypot(d.x-a.x,d.z-a.z);
    const vis=!inspect&&!race.active&&(!following||tm==='boating')&&p.z<1&&p.z>-1&&Math.abs(p.x)<.9&&Math.abs(p.y)<.8&&(!flying||dist>60)?'visible':'hidden';
    if(vis!==mk.vis){mk.el.style.visibility=vis;mk.vis=vis;}
    if(vis==='visible'){mk.el.style.transform=`translate3d(${((p.x*.5+.5)*size.width).toFixed(1)}px,${((-p.y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-100%)`;const text=`${Math.round(dist)} m`;if(mk.label&&text!==mk.text){mk.label.textContent=text;mk.text=text;}}}
  const m=metrics.current;m.frames++;m.time+=rawDelta;if(m.time>=1){m.fps=Math.round(m.frames/m.time);m.drawCalls=gl.info.render.calls;m.time=0;m.frames=0;const host=gl.domElement.parentElement;if(host){host.dataset.fps=String(m.fps);host.dataset.drawCalls=String(m.drawCalls);}}
  if(now-lastReport.current>.15||travel.revision!==v.revision){lastReport.current=now;v.revision=travel.revision;const secret=flying?discovering(s):null;onUpdate({...s,nearest:distance<150?nearest.id:null,distance,secret:!!secret,discovery:secret?.id??null,impact:now-impact.current.time<3?impact.current.message:null,fps:m.fps,drawCalls:m.drawCalls,travel:travelSnapshot(s)});}
 });
 return <><Lighting night={night} reduced={reduced} moving={!paused}/><World/><group ref={plane}><PlayerAircraft flying={flying&&!paused} flightRef={flightRef}/></group><Actors/><Remotes/><Rain/><Events/><Npcs flightRef={flightRef}/><RaceWorld/><MissionWorld flightRef={flightRef}/><Exhibits/><Trails plane={plane} flightRef={flightRef} active={flying&&!paused&&!holding}/>{!reduced&&<SpeedLines plane={plane} flightRef={flightRef} active={flying&&!paused&&!holding&&!inspect}/>}{SHOW_COLLIDERS&&<DebugColliders/>}<Post reduced={reduced}/></>;
}
/** This player as others see them: the aircraft, the pilot on foot, or the boat they are driving. */
function localPose(s:typeof INITIAL,tm:typeof travel.mode,planeY:number):Pose{
  const p=travel.pilot,b=travel.boat>=0?travel.boats[travel.boat]:null,r2=(v:number)=>Math.round(v*1000)/1000;
  const parkedAt={px:s.x,py:planeY,pz:s.z,ph:r2(s.heading)};
  // k: cargo kind carried (1.., 0 none), q: passenger aboard (1..3): so others see the parcel and who's riding along.
  const {k,q}=missions.share(),extra=k||q?{...(k?{k}:{}),...(q?{q}:{})}:{};
  if(b&&ON_BOAT.includes(tm)&&(tm==='boating'||p.attach>.5))return {...extra,m:'boat',x:b.x,y:0,z:b.z,h:r2(b.heading),p:0,r:r2(b.steer),v:b.speed,s:travel.boat,...parkedAt};
  if(p.visible&&FOLLOW_MODES.includes(tm))return {...extra,m:'foot',x:p.x,y:p.y,z:p.z,h:r2(p.heading),p:r2(p.airborne),r:0,v:p.speed,...parkedAt};
  return {...extra,m:'plane',x:s.x,y:planeY,z:s.z,h:r2(s.heading),p:r2(s.pitch),r:r2(s.bank),v:s.speed,s:Math.round(Math.min(1,Math.abs(s.throttle))*15)}; // s: throttle in 16 steps (the prop others see)
}
/** ?debug: collider boxes in wireframe. Never rendered in production URLs. */
function DebugColliders(){
  const ref=useRef<THREE.InstancedMesh>(null!);
  useEffect(()=>{const o=new THREE.Object3D();obstacles.forEach((b,i)=>{o.position.set(b.x,b.y,b.z);o.scale.set(b.hx*2,b.hy*2,b.hz*2);o.updateMatrix();ref.current.setMatrixAt(i,o.matrix);});ref.current.instanceMatrix.needsUpdate=true;},[]);
  return <instancedMesh ref={ref} args={[undefined,undefined,obstacles.length]} frustumCulled={false}><boxGeometry/><meshBasicMaterial color="#ff3b6b" wireframe/></instancedMesh>;
}
const FlightSceneMemo=memo(FlightScene,(a,b)=>(Object.keys(a) as (keyof Props)[]).every(k=>typeof a[k]==='function'||a[k]===b[k]));
export default function Scene(props:Props){
  // Callbacks are read through a ref, so fresh function identities from the parent never re-render the scene.
  const cb=useRef(props);cb.current=props;
  const stable=useMemo(()=>({onUpdate:(t:Telemetry)=>cb.current.onUpdate(t),onReady:()=>cb.current.onReady(),onArrive:(id:DestinationId)=>cb.current.onArrive(id),onExplore:(id:DestinationId)=>cb.current.onExplore(id),onCollision:()=>cb.current.onCollision(),onFallback:()=>cb.current.onFallback()}),[]);
  return <Canvas flat shadows={{type:THREE.PCFSoftShadowMap}} dpr={[1,1.5]} camera={{position:OVERVIEW.pos.toArray(),fov:36,near:.5,far:9000}} gl={{antialias:!POST,powerPreference:'high-performance'}} fallback={<div className="canvas-fallback">Your portfolio is ready in Quick View.</div>}><FlightSceneMemo {...props} {...stable}/></Canvas>;}
