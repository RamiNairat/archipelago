// Traversal: the one place that decides who the player is right now (aircraft, pilot on foot, or boat),
// which control system is live, what E does, and how the hand-offs between them play out.
// A single explicit state machine; every other system reads `travel.mode` and never keeps its own flags.
import type {MutableRefObject} from 'react';
import {INITIAL,wrapAngle,RUNWAYS,parkedOn,nearestRunway} from '../aircraft/flight';
import {FLIGHT} from '../config';
import {docks,mooring,boatSpawns,GROUND_Y,surfaceHeight,island,decks,walkable} from './zones';
import {createWalker,stepWalker} from './walker';
import {createBoat,stepBoat,waveHeight,BOAT} from './boat';
import {regions,fillers,buildings,secrets,terrainHeight} from '../world/layout';
import type {DestinationId} from '../data/portfolio';
import {save} from '../save';
import {weather} from '../live/weather';

export type TravelMode='flying'|'exitingPlane'|'onFoot'|'enteringBoat'|'boating'|'exitingBoat'|'enteringPlane';
type Flight=typeof INITIAL;
type Vec={x:number;z:number};
export type Prompt={id:string;title:string;action:string;key:string|null;hint?:string};
type Interaction={id:string;title:string;action:string;modes:TravelMode[];radius:number;priority:number;at:(s:Flight)=>Vec|null;
  /** The key shown on the prompt (E unless the action lives on another key). */
  key?:string;
  /** When it returns a string the prompt shows but is blocked, and the string explains why. */
  blocked?:(s:Flight)=>string|null;run:(s:Flight)=>void;hint?:string};
export type PlayerBoat=ReturnType<typeof createBoat>&{color:string;dock:string|null;side:number;driven:boolean;home:string;dip:number;from:string|null;fromSide:number};
type Pose={x:number;y:number;z:number;heading:number};

/** Modes in which the camera follows a person or boat rather than the aircraft. */
export const FOLLOW_MODES:TravelMode[]=['exitingPlane','onFoot','enteringPlane','enteringBoat','boating','exitingBoat'];
export const ON_BOAT:TravelMode[]=['enteringBoat','boating','exitingBoat'];
const DURATION:Partial<Record<TravelMode,number>>={exitingPlane:1.15,enteringPlane:1,enteringBoat:1.25,exitingBoat:1.45};

/* --------------------------------------------------------------- aircraft */
// The flight model keeps the aircraft's origin at GROUND_Y on the runway; the model's wheels sit this far
// below that origin, so near the ground the visual is lowered to put the tyres on the tarmac.
export const GEAR_DROP=1.9;
export function planeVisualY(y:number){const t=Math.min(1,Math.max(0,(y-GROUND_Y)/15));return y-GEAR_DROP*(1-t*t*(3-2*t));}
const frame=(h:number)=>({f:{x:Math.sin(h),z:-Math.cos(h)},r:{x:Math.cos(h),z:Math.sin(h)}});
/** Local (right, forward) offset from the aircraft origin to world xz. */
function planePoint(s:Flight,right:number,fwd:number):Vec{const {f,r}=frame(s.heading);return {x:s.x+r.x*right+f.x*fwd,z:s.z+r.z*right+f.z*fwd};}
const door=(s:Flight)=>planePoint(s,-2.6,-1.75);
const wingRoot=(s:Flight)=>({...planePoint(s,-1.3,-.6),y:planeVisualY(s.y)-.18});
const cockpit=(s:Flight)=>({...planePoint(s,0,.3),y:planeVisualY(s.y)-.25});
export function planeColliders(s:Flight){
  return [{...planePoint(s,0,0),hx:.85,hz:3,heading:s.heading},{...planePoint(s,0,.3),hx:4.1,hz:.72,heading:s.heading},{...planePoint(s,0,-2.75),hx:1.55,hz:.42,heading:s.heading}];
}

/* ------------------------------------------------------------------ boats */
function freeSide(d:typeof docks[number],prefer:number,except:PlayerBoat|null){
  const taken=(side:number)=>travel.boats.some(b=>b!==except&&b.dock===d.id&&b.side===side);
  return !taken(prefer)?prefer:!taken(-prefer)?-prefer:null;
}
/** Boats at their home docks; with `restore`, each goes back to the dock it was last left at (if that spot is free). */
function spawnBoats(restore=false):PlayerBoat[]{
  const saved=restore?save.get().boats:{},out:PlayerBoat[]=[];
  boatSpawns.forEach((sp,i)=>{const id=`boat-${i}`,home=docks.find(d=>d.id===sp.dock)!;let d=home,side=1;
    const s=saved[id],want=s?docks.find(x=>x.id===s.dock):undefined;
    if(want){const taken=(sd:number)=>out.some(b=>b.dock===want.id&&b.side===sd);const free=!taken(s.side)?s.side:!taken(-s.side)?-s.side:null;if(free!==null){d=want;side=free;}}
    if(d===home&&out.some(b=>b.dock===home.id&&b.side===side))side=-side;
    const m=mooring(d,side);out.push({...createBoat(id,m.x,m.z,m.heading),color:sp.color,dock:d.id,side,driven:false,home:home.id,dip:0,from:null,fromSide:1});});
  return out;
}
/** Remember where every boat is moored (a boat out at sea counts as still at the dock it left from). */
function saveBoats(){save.update(()=>({boats:Object.fromEntries(travel.boats.map(b=>[b.id,b.dock?{dock:b.dock,side:b.side}:{dock:b.from??b.home,side:b.from?b.fromSide:1}]))}));}
/** Helm seat of a boat in world space (the pilot sits just right of centre). */
export function boatSeat(b:PlayerBoat,time:number){const {f,r}=frame(b.heading);return {x:b.x+r.x*.42-f.x*.35,y:waveHeight(b.x,b.z,time)*.85+.45,z:b.z+r.z*.42-f.z*.35};}

/* --------------------------------------------------------------- approach */
// A read-only landing guide. It looks at where the aircraft is and where it is pointing and reports what a
// pilot would want to know on final: which runway, how far to the threshold, height, speed against the
// approach band, sink rate and how far off the centreline. It never touches the controls.
export type Approach={name:string;dist:number;agl:number;speed:number;sink:number;offset:number;headingErr:number;speedState:'slow'|'good'|'fast';onRunway:boolean};
function approachFor(s:Flight):Approach|null{
  if(s.grounded)return null;
  let best:Approach|null=null,bestD=Infinity;
  for(const r of RUNWAYS){
    // Land in whichever direction the nose already points (north = towards -z).
    const north=Math.cos(s.heading)>0,dir=north?-1:1,threshold=r.z-dir*r.hl;
    const dist=(s.z-threshold)*-dir,offset=s.x-r.x,headingErr=wrapAngle(s.heading-(north?0:Math.PI));
    const over=Math.abs(offset)<r.hw+4&&Math.abs(s.z-r.z)<r.hl;
    if(!over&&(dist<0||dist>900||Math.abs(offset)>140+dist*.25||Math.abs(headingErr)>1.1))continue;
    const agl=s.y-GROUND_Y;if(agl>60+dist*.12)continue;
    const d=Math.max(0,dist);if(d>=bestD)continue;bestD=d;
    const [lo,hi]=FLIGHT.approachSpeed;
    best={name:r.name,dist:Math.round(d),agl,speed:s.speed,sink:-s.vy,offset,headingErr,speedState:s.speed<lo?'slow':s.speed>hi?'fast':'good',onRunway:over};
  }
  return best;
}

/* ------------------------------------------------------------------ state */
export const travel={
  mode:'flying' as TravelMode,
  /** Seconds spent in the current mode. */
  time:0,clock:0,
  /** Runway approach guide while flying near a runway (null otherwise): drives the HUD, never the aircraft. */
  approach:null as Approach|null,
  walker:createWalker(0,0),
  /** Where the standalone pilot figure is drawn (hidden while flying, parked, or at the helm). */
  /** attach: 0..1 blend onto the helm seat of boat `seatBoat` (drawn with the boat's own pitch and roll); seated: 0..1 sitting pose. */
  pilot:{x:0,y:0,z:0,heading:0,phase:0,speed:0,visible:false,airborne:0,attach:0,seated:0,seatBoat:-1},
  boats:[] as PlayerBoat[],boat:-1,
  from:null as Pose|null,to:null as Pose|null,dock:null as string|null,side:1,moorFrom:null as Pose|null,
  prompt:null as Prompt|null,interaction:null as Interaction|null,pending:false,
  hint:'',hintUntil:0,location:'',
  /** Requests for the app, consumed by the scene. */
  explore:null as DestinationId|null,discovered:null as string|null,
  /** Audio hook installed by the sound system. */
  sfx:null as null|((name:string,strength?:number)=>void),
  hornHeld:false,
  /** Bumped on any change the HUD must show immediately. */
  revision:0,
  /** Where the follow camera should start looking from when it takes over. */
  cameraYaw:0,
  /** One-shot request for the follow camera to swing to a heading. */
  aim:null as number|null,
  /** Set by the race controller: a race is on (no other prompts; E belongs to the race). */
  racing:false,
  /** Ranked (standard conditions) race: the weather still shows, but wind and storms don't push the vehicles. */
  calm:false,
  /** Countdown on a boat: held on the starting grid (bobbing), throttle ignored until GO. */
  hold:null as null|{x:number;z:number;heading:number},
};
/** Extra interactions other systems add (race boards and start markers); same rules as the built-in ones. */
export const extraInteractions:Interaction[]=[];
export type {Interaction};
travel.boats=spawnBoats(true);

function setMode(mode:TravelMode){travel.mode=mode;travel.time=0;travel.revision++;saveBoats();}
export function flash(text:string){travel.hint=text;travel.hintUntil=travel.clock+2.4;travel.revision++;}
export const activeBoat=()=>travel.boat>=0?travel.boats[travel.boat]:null;

/* ---------------------------------------------------------- interactions */
const coveIsland=island('lcove')!;
const coveLighthouse={x:coveIsland.x-8,z:coveIsland.z+2};
const interactions:Interaction[]=[
  // Exiting is only possible once the aircraft has actually stopped on the ground, with room to climb out.
  {id:'exit-plane',title:'AIRCRAFT STOPPED',action:'Exit aircraft',hint:'Shift to taxi · Q at idle to reverse',modes:['flying'],radius:Infinity,priority:5,
    at:s=>s.grounded&&Math.abs(s.speed)<.6?{x:s.x,z:s.z}:null,
    blocked:s=>{const d=door(s);return walkable(d.x,d.z)?null:'No room to climb out here';},
    run:s=>{travel.from={...cockpit(s),heading:s.heading-Math.PI/2};const d=door(s);travel.to={...d,y:surfaceHeight(d.x,d.z),heading:s.heading-Math.PI/2};travel.cameraYaw=s.heading;setMode('exitingPlane');travel.sfx?.('door');}},
  // Rolling: E has nothing to do yet, and says so (it never lands or stops the aircraft for you).
  {id:'rolling',title:'ROLLING',action:'Hold to brake',key:'Space',hint:'E exits once stopped',modes:['flying'],radius:Infinity,priority:4,
    at:s=>s.grounded&&Math.abs(s.speed)>=.6&&Math.abs(s.speed)<14&&s.setting<.35?{x:s.x,z:s.z}:null,run:()=>flash('Brake to a stop first, then E to climb out')},
  {id:'board-plane',title:'YOUR AIRCRAFT',action:'Board plane',modes:['onFoot'],radius:3.6,priority:4,at:s=>door(s),
    run:s=>{const w=travel.walker;travel.from={x:w.x,y:w.y,z:w.z,heading:w.heading};travel.to={...cockpit(s),heading:s.heading};setMode('enteringPlane');}},
  ...docks.map(d=>({id:`dock-${d.id}`,title:d.name.toUpperCase(),action:'Go ashore',modes:['boating'] as TravelMode[],radius:12,priority:4,
    at:()=>({x:d.ex-d.dx*4.5,z:d.ez-d.dz*4.5}),
    blocked:()=>{const b=activeBoat();if(!b)return 'No boat';if(Math.abs(b.speed)>3.5)return 'Slow down to dock';const across=(b.x-d.sx)*d.dz-(b.z-d.sz)*d.dx;return freeSide(d,Math.sign(across)||1,b)===null?'This dock is full':null;},
    run:()=>{const b=activeBoat()!;const across=(b.x-d.sx)*d.dz-(b.z-d.sz)*d.dx,side=freeSide(d,Math.sign(across)||1,b)!;const m=mooring(d,side);
      travel.dock=d.id;travel.side=side;travel.moorFrom={x:b.x,y:0,z:b.z,heading:b.heading};
      travel.to={x:m.step.x,y:surfaceHeight(m.step.x,m.step.z),z:m.step.z,heading:m.heading+Math.PI};setMode('exitingBoat');}})),
  // Walk up to any building on a destination island to open its story.
  ...buildings.filter(b=>regions.some(r=>r.id===b.region)&&!['mast','turbine','crane'].includes(b.kind)).map(b=>{const r=regions.find(r=>r.id===b.region)!;
    return {id:`explore-${b.id}`,title:(r.name as string).toUpperCase(),action:'Explore',modes:['onFoot'] as TravelMode[],radius:Math.max(b.w,b.d)/2+4.5,priority:2,
      at:()=>({x:b.x,z:b.z}),run:()=>{travel.explore=r.id as DestinationId;}};}),
  {id:'cove-bell',title:'LIGHTHOUSE COVE',action:'Ring the bell',modes:['onFoot'],radius:7.5,priority:3,at:()=>coveLighthouse,
    run:()=>{travel.discovered='cove';travel.sfx?.('bell');}},
];
function boatInteractions():Interaction[]{
  return travel.boats.map((b,i)=>{const d=docks.find(d=>d.id===b.dock);return {id:`boat-${i}`,title:'BOAT',action:'Board boat',modes:['onFoot'] as TravelMode[],radius:2.8,priority:4,
    at:()=>d?mooring(d,b.side).step:null,
    run:()=>{const w=travel.walker,m=mooring(d!,b.side);travel.boat=i;travel.dock=d!.id;travel.side=b.side;b.from=b.dock;b.fromSide=b.side;travel.from={x:w.x,y:w.y,z:w.z,heading:w.heading};
      // Step to the edge first, facing the boat, then hop in.
      travel.to={x:m.step.x,y:surfaceHeight(m.step.x,m.step.z),z:m.step.z,heading:Math.atan2(b.x-m.step.x,-(b.z-m.step.z))};Object.assign(travel.pilot,{seatBoat:i,attach:0,seated:0});setMode('enteringBoat');}};});
}
function actorXZ(s:Flight):Vec{const b=activeBoat();return travel.mode==='onFoot'?travel.walker:b&&ON_BOAT.includes(travel.mode)?b:s;}
function choosePrompt(s:Flight){
  const at=actorXZ(s);let best:Interaction|null=null,bestD=0;
  for(const it of travel.racing?[]:[...interactions,...boatInteractions(),...extraInteractions]){if(!it.modes.includes(travel.mode))continue;const p=it.at(s);if(!p)continue;const d=Math.hypot(p.x-at.x,p.z-at.z);if(d>it.radius)continue;
    if(!best||it.priority>best.priority||(it.priority===best.priority&&d<bestD)){best=it;bestD=d;}}
  const blocked=best?.blocked?.(s)??null;
  const prompt:Prompt|null=best?{id:best.id,title:best.title,action:blocked??best.action,key:blocked?null:best.key??'E',hint:best.hint}:null;
  if(prompt?.id!==travel.prompt?.id||prompt?.action!==travel.prompt?.action)travel.revision++;
  travel.prompt=prompt;travel.interaction=blocked?null:best;
}

/** E / Enter. Returns true when the traversal layer consumed the key. */
export function interact(){
  if(travel.prompt){travel.pending=true;return true;}
  if(travel.mode==='boating'){flash('Find a dock to go ashore');return true;}
  return travel.mode!=='flying';
}

/* -------------------------------------------------------------- location */
const PLACE:Record<string,string>={reef:'The reef',sandbar:'Sandbar',cove:'Quiet cove',stacks:'Sea stacks',ridge:'The ridge',camp:'Campfire island',airstrip:'The forgotten runway',wreck:'Shipwreck shoals',lcove:'Lighthouse Cove'};
function placeName(x:number,z:number){
  for(const g of decks){const rx=x-g.sx,rz=z-g.sz,along=rx*g.dx+rz*g.dz,across=rx*g.dz-rz*g.dx;if(along>-1.5&&along<g.len+2&&Math.abs(across)<g.width/2+5)return g.name;}
  for(const r of regions)if(((x-r.x)/r.rx)**2+((z-r.z)/r.rz)**2<1.4)return r.name as string;
  for(const f of fillers)if(PLACE[f.kind]&&((x-f.x)/f.rx)**2+((z-f.z)/f.rz)**2<2)return PLACE[f.kind];
  return 'Open water';
}

/* ------------------------------------------------------------- the loop */
export type TraversalInput={flight:MutableRefObject<Flight>;keys:Set<string>;dt:number;camYaw:number};
const smooth=(t:number)=>t*t*(3-2*t);
function hop(a:Pose,b:Pose,t:number,height:number){const e=smooth(Math.min(1,Math.max(0,t)));return {x:a.x+(b.x-a.x)*e,y:a.y+(b.y-a.y)*e+Math.sin(Math.PI*e)*height,z:a.z+(b.z-a.z)*e};}
function turnTo(from:number,to:number,t:number){return from+wrapAngle(to-from)*smooth(Math.min(1,Math.max(0,t)));}
let lastPlace=0;

export function updateTraversal({flight,keys,dt,camYaw}:TraversalInput){
  travel.clock+=dt;travel.time+=dt;
  const s=flight.current,has=(...n:string[])=>n.some(k=>keys.has(k)),p=travel.pilot,T=travel.time/(DURATION[travel.mode]??1);
  switch(travel.mode){
    case 'flying':{ // the scene steps the flight model; here we only watch it
      const a=approachFor(s);if(!!a!==!!travel.approach)travel.revision++;travel.approach=a;
      break;}
    case 'exitingPlane':{
      // Up out of the cockpit onto the wing root, then a hop down beside the fuselage.
      const root={...wingRoot(s),heading:0};
      const q=T<.42?hop(travel.from!,root,T/.42,.45):hop(root,travel.to!,(T-.42)/.58,.55);
      Object.assign(p,q,{visible:true,heading:travel.from!.heading,speed:0,airborne:T<.42?1:1-Math.max(0,(T-.9)/.1)});p.phase+=dt*3;
      if(T>=1){travel.walker=createWalker(travel.to!.x,travel.to!.z,travel.to!.heading);setMode('onFoot');travel.sfx?.('land');}
      break;}
    case 'onFoot':{
      const fwd=(has('w','arrowup')?1:0)-(has('s','arrowdown')?1:0),side=(has('d','arrowright')?1:0)-(has('a','arrowleft')?1:0);
      let mx=Math.sin(camYaw)*fwd+Math.cos(camYaw)*side,mz=-Math.cos(camYaw)*fwd+Math.sin(camYaw)*side;const l=Math.hypot(mx,mz);if(l>1){mx/=l;mz/=l;}
      const before=travel.walker.steps;
      travel.walker=stepWalker(travel.walker,{x:mx,z:mz,run:has('shift')},dt,{boxes:planeColliders(s)});
      const w=travel.walker;if(w.steps!==before)travel.sfx?.('step',Math.min(1,w.speed/8));
      Object.assign(p,{x:w.x,y:w.y,z:w.z,heading:w.heading,phase:w.phase,speed:w.speed,visible:true,airborne:0,attach:0,seated:0});
      break;}
    case 'enteringPlane':{
      const root={...wingRoot(s),heading:0};
      const q=T<.55?hop(travel.from!,root,T/.55,.6):hop(root,travel.to!,(T-.55)/.45,.25);
      Object.assign(p,q,{visible:T<.97,heading:turnTo(travel.from!.heading,s.heading-Math.PI/2,T*2),speed:0,airborne:1});
      if(T>=.9&&p.visible){p.visible=false;travel.sfx?.('door');}
      // Back in the seat: engine at idle, brakes off. Shift to taxi or take off.
      if(T>=1){p.visible=false;flight.current={...s,speed:0,vx:0,vz:0,vy:0,setting:0,throttle:Math.min(s.throttle,.05),grounded:true,mode:'stopped',touch:null};setMode('flying');}
      break;}
    case 'enteringBoat':{
      // 0-.24 step to the dock edge facing the boat · .24-.72 hop in · .58-.8 settle onto the seat · .68-1 sit down.
      const b=activeBoat()!,edge=travel.to!,seat={...boatSeat(b,travel.clock),heading:b.heading};
      if(T<.24){const u=smooth(T/.24);Object.assign(p,{x:travel.from!.x+(edge.x-travel.from!.x)*u,y:travel.from!.y+(edge.y-travel.from!.y)*u,z:travel.from!.z+(edge.z-travel.from!.z)*u,
        heading:turnTo(travel.from!.heading,edge.heading,T/.2),speed:Math.hypot(edge.x-travel.from!.x,edge.z-travel.from!.z)/.3,airborne:0});p.phase+=dt*p.speed*1.9;}
      else Object.assign(p,hop(edge,seat,(T-.24)/.48,.55),{heading:turnTo(edge.heading,b.heading,(T-.24)/.5),speed:0,airborne:Math.min(1,(T-.24)*8)*(1-smooth(Math.max(0,(T-.62)/.12)))});
      p.visible=true;p.attach=smooth(Math.min(1,Math.max(0,(T-.58)/.22)));p.seated=smooth(Math.min(1,Math.max(0,(T-.68)/.3)));
      if(T>=.66&&!b.driven){b.driven=true;b.dip=1;travel.sfx?.('boardBoat');}
      if(T>=1){b.dock=null;b.driven=true;Object.assign(p,{attach:1,seated:1,airborne:0});setMode('boating');}
      break;}
    case 'boating':{
      const b=activeBoat()!;
      const throttle=(has('w','arrowup')?1:0)-(has('s','arrowdown')?1:0),turn=(has('d','arrowright')?1:0)-(has('a','arrowleft')?1:0);
      // On the starting grid: held in place (still bobbing on the swell) until the race says go.
      if(travel.hold){Object.assign(b,{x:travel.hold.x,z:travel.hold.z,heading:travel.hold.heading,speed:0,steer:b.steer*Math.exp(-dt*6),yawRate:0});
        Object.assign(p,{...boatSeat(b,travel.clock),heading:b.heading,visible:true,attach:1,seated:1,airborne:0,speed:0,seatBoat:travel.boat});break;}
      // Weather at sea: storms make the helm heavier, and the wind sets the boat drifting a little (not in a ranked race).
      const storm=travel.calm?0:weather.storm,drift=travel.calm?0:.05;
      const next=stepBoat(b,{throttle,turn:turn*(1-.25*storm),boost:has('shift')},dt);{const nx=next.x+weather.windX*drift*dt,nz=next.z+weather.windZ*drift*dt;if(terrainHeight(nx,nz)<BOAT.shoreDepth){next.x=nx;next.z=nz;}}
      if(next.bump>b.bump+.15)travel.sfx?.('thud',next.bump);
      Object.assign(b,next);
      const horn=has(' ');if(horn&&!travel.hornHeld)travel.sfx?.('horn');travel.hornHeld=horn;
      Object.assign(p,{...boatSeat(b,travel.clock),heading:b.heading,visible:true,attach:1,seated:1,airborne:0,speed:0,seatBoat:travel.boat});
      break;}
    case 'exitingBoat':{
      // 0-.45 the boat glides alongside and stops · .42-.56 stand up · .54-.9 step across · .9-1 settle on the dock.
      const b=activeBoat()!,d=docks.find(d=>d.id===travel.dock)!,m=mooring(d,travel.side),f=travel.moorFrom!;
      const e=smooth(Math.min(1,T/.45));b.x=f.x+(m.x-f.x)*e;b.z=f.z+(m.z-f.z)*e;b.heading=f.heading+wrapAngle(m.heading-f.heading)*e;b.speed=0;b.steer*=Math.exp(-dt*6);
      const seat={...boatSeat(b,travel.clock),heading:b.heading};
      p.visible=true;p.seated=1-smooth(Math.min(1,Math.max(0,(T-.42)/.14)));
      if(T<.54)Object.assign(p,seat,{attach:1,airborne:0,speed:0});
      else{const u=(T-.54)/.36;Object.assign(p,hop(seat,travel.to!,u,.6),{heading:turnTo(b.heading,travel.to!.heading,u*1.4),speed:0,
        attach:1-smooth(Math.min(1,u/.3)),airborne:Math.min(1,u*6)*(1-smooth(Math.max(0,(u-.8)/.2)))});
        if(b.driven){b.driven=false;b.dip=.7;travel.sfx?.('leaveBoat');}}
      if(T>=1){Object.assign(b,{x:m.x,z:m.z,heading:m.heading,speed:0,steer:0,dock:d.id,side:travel.side,driven:false});Object.assign(p,{attach:0,seated:0,airborne:0,seatBoat:-1});
        travel.walker=createWalker(travel.to!.x,travel.to!.z,travel.to!.heading);travel.boat=-1;travel.aim=travel.to!.heading;setMode('onFoot');travel.sfx?.('land');}
      break;}
  }
  choosePrompt(flight.current);
  if(travel.pending){travel.pending=false;const it=travel.interaction;if(it)it.run(flight.current);else if(travel.prompt)flash(travel.prompt.action);}
  if(travel.hint&&travel.clock>travel.hintUntil){travel.hint='';travel.revision++;}
  if(travel.clock-lastPlace>.3){lastPlace=travel.clock;const a=actorXZ(flight.current);const name=travel.mode==='flying'&&!flight.current.grounded?'':placeName(a.x,a.z);if(name!==travel.location){travel.location=name;travel.revision++;}}
}

/** The thing the player currently is, for discovery checks, audio and the HUD. */
export function actor(s:Flight){
  const b=activeBoat();
  if(travel.mode==='onFoot'||travel.mode==='exitingPlane'||travel.mode==='enteringPlane')return {kind:'foot' as const,x:travel.pilot.x,y:travel.pilot.y,z:travel.pilot.z,heading:travel.pilot.heading,speed:travel.walker.speed};
  if(b&&ON_BOAT.includes(travel.mode))return {kind:'boat' as const,x:b.x,y:0,z:b.z,heading:b.heading,speed:b.speed};
  return {kind:'plane' as const,x:s.x,y:s.y,z:s.z,heading:s.heading,speed:s.speed};
}
/** Which secret (if any) the player is discovering right now, honouring how each one must be reached. */
export function discovering(s:Flight){
  if(travel.discovered){const id=travel.discovered;travel.discovered=null;return secrets.find(v=>v.id===id)??null;}
  const a=actor(s);
  return secrets.find(v=>{const d=Math.hypot(v.x-a.x,v.z-a.z);const via=(v as {via?:string}).via,r=(v as {r?:number}).r??30;
    if(via==='boat')return a.kind==='boat'&&d<r;if(via==='foot')return a.kind==='foot'&&d<r;
    return a.kind==='plane'?d<90&&Math.abs(v.y-a.y)<150:d<r;})??null;
}

/** Esc menu: put the pilot back in the aircraft, wherever it was parked, without reloading anything. */
export function returnToAircraft(){
  if(!FOLLOW_MODES.includes(travel.mode))return;
  const b=activeBoat();
  if(b&&!b.dock){
    // A boat left out at sea sails itself home, so it is always somewhere you can walk to.
    const d=docks.find(d=>d.id===b.home)!;const side=freeSide(d,1,b)??-1;const m=mooring(d,side);Object.assign(b,{x:m.x,z:m.z,heading:m.heading,speed:0,steer:0,dock:d.id,side,driven:false});
  }
  // The aircraft never moved while the pilot was away: it is still exactly where it was parked.
  travel.boat=-1;Object.assign(travel.pilot,{visible:false,attach:0,seated:0,seatBoat:-1});setMode('flying');
}
/**
 * Races: put the player in the aircraft at a pose (the starting grid, or the last checkpoint), from wherever they
 * are. A boat they were driving sails itself home first, exactly like Return to aircraft.
 */
export function placeInPlane(flight:MutableRefObject<Flight>,state:Flight){
  if(FOLLOW_MODES.includes(travel.mode))returnToAircraft();
  flight.current=state;travel.approach=null;travel.hold=null;if(travel.mode!=='flying')setMode('flying');else travel.revision++;
}
/**
 * Races: put the player at the helm of a boat at a pose. Keeps the boat they are driving; otherwise takes the
 * nearest moored boat to the start. An aircraft left in the air is parked back on the nearest runway.
 */
export function placeInBoat(flight:MutableRefObject<Flight>,pose:{x:number;z:number;heading:number}){
  let i=ON_BOAT.includes(travel.mode)?travel.boat:-1;
  if(i<0){let best=Infinity;travel.boats.forEach((b,j)=>{const d=Math.hypot(b.x-pose.x,b.z-pose.z);if(b.dock&&d<best){best=d;i=j;}});if(i<0)i=0;}
  const s=flight.current;if(travel.mode==='flying'&&!s.grounded)flight.current={...parkedOn(nearestRunway(s.x,s.z),50,0),airT:99};
  const b=travel.boats[i];if(b.dock){b.from=b.dock;b.fromSide=b.side;}
  Object.assign(b,{x:pose.x,z:pose.z,heading:pose.heading,speed:0,steer:0,yawRate:0,dock:null,driven:true,dip:0});
  travel.boat=i;Object.assign(travel.pilot,{...boatSeat(b,travel.clock),heading:b.heading,visible:true,attach:1,seated:1,airborne:0,speed:0,seatBoat:i});
  travel.cameraYaw=pose.heading;travel.aim=pose.heading;travel.approach=null;
  if(travel.mode!=='boating')setMode('boating');else travel.revision++;
}
/** "Return to runway": back to the very start. */
export function resetTraversal(){travel.approach=null;travel.boat=-1;Object.assign(travel.pilot,{visible:false,attach:0,seated:0,seatBoat:-1});travel.boats=spawnBoats(true);setMode('flying');}
/** After a truly bad landing: the aircraft is put back, stopped, on the nearest runway (a checkpoint, not a game over). */
export function resetToRunway(flight:MutableRefObject<Flight>){
  const s=flight.current,r=nearestRunway(s.x,s.z);
  flight.current={...parkedOn(r,50,0),airT:99};travel.approach=null;travel.revision++;
}
export function travelSnapshot(s:Flight){
  const a=actor(s),b=activeBoat();
  return {mode:travel.mode,prompt:travel.prompt,hint:travel.hint,location:travel.location,x:a.x,z:a.z,heading:a.heading,speed:a.speed,approach:travel.approach,grounded:s.grounded&&travel.mode==='flying',
    boost:!!b&&b.speed>BOAT.maxSpeed+.5,revision:travel.revision};
}
export type TravelSnapshot=ReturnType<typeof travelSnapshot>;
