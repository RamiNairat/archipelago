// The race controller: one explicit state machine for everything racing. It finds races in the world (prompts at
// timing boards and start markers, discovery), runs the menu, lobbies and countdowns, puts the player on the grid,
// times the run against the course (run.js), records and plays ghosts, saves results, and talks to the relay.
// Rendering (Course.tsx) and the interface (RaceUI.tsx) only read it; the scene calls frame() once per frame.
//
//   idle ⇄ available (a race prompt is showing) → menu → countdown → racing → finished → results → idle
//                                                  ↘ queueing (multiplayer lobby) → countdown …
//   racing/countdown → cancelled → idle      results → retrying → countdown      idle → spectating → idle
import type {MutableRefObject} from 'react';
import {COURSES,HUBS,courseById,gateAt,gridSlot,progressOf} from './courses.js';
import {createRun,stepRun,deltaAt,formatTime,formatDelta} from './run.js';
import {applyResult,ACHIEVEMENTS} from './records.js';
import {createRecorder,encodeGhost,sampleGhost,createGhostStore} from './ghost.js';
import {save} from '../save';
import {net} from '../net/net';
import {live} from '../live/world';
import {weather,LABEL} from '../live/weather';
import {environment} from '../world/environment';
import {travel,extraInteractions,placeInPlane,placeInBoat,activeBoat,type TravelMode} from '../traversal/traversal';
import {INITIAL,parkedOn,nearestRunway} from '../aircraft/flight';
import {DEBUG} from '../config';

export type Course=NonNullable<ReturnType<typeof courseById>>;
export type Phase='idle'|'available'|'menu'|'queueing'|'countdown'|'racing'|'finished'|'results'|'retrying'|'spectating'|'cancelled';
export type Conditions='standard'|'open';
type Flight=typeof INITIAL;
type Vec3={x:number;y:number;z:number};
export type PublicRace={id:number;course:string;phase:'lobby'|'race'|'done';deadline:number;start:number;
  entrants:{id:string;callsign:string;color:string;ready:boolean;k:number;dnf:boolean;fin:null|{t:number;ok:boolean}}[]};
export type BoardEntry={callsign:string;color:string;t:number;date:string};
export type Note={id:number;kind:'split'|'lap'|'warn'|'info'|'good';text:string;sub?:string;until:number};
export type Standing={id:string;callsign:string;color:string;me:boolean;k:number;progress:number;time:number|null;dnf:boolean};
export type Result={course:string;mode:Conditions;time:number;prev:number|null;isPB:boolean;firstTime:boolean;bestLap:number;laps:number[];
  splits:{k:number;time:number;delta:number|null}[];misses:number;retries:number;weather:string;night:boolean;achievements:string[];
  mp:null|{place:number;of:number;margin:number|null;final:boolean};verified:null|{ok:boolean;rank:number;board:BoardEntry[]|null};offline:boolean};

/** Seconds from being put on the grid to GO: a beat to settle, then 3, 2, 1. */
export const PRE_GO=4;
/** Planes roll in on a rail during the countdown at this speed and cross the line at GO. */
const RAIL_SPEED=36,GO_THROTTLE=.82;
const FINISH_HOLD=2.6;   // seconds the FINISHED banner shows before the results card
const ghostKey=(course:string,mode:Conditions)=>`${course}:${mode}`;
const today=()=>new Date().toISOString().slice(0,10);
const storage=(()=>{try{const s=window.localStorage;s.getItem('rn-probe');return s;}catch{return null;}})();
export const ghosts=createGhostStore(storage);

class RaceController{
  phase:Phase='idle';
  /** Recent transitions, newest last (debug overlay and QA). */
  history:string[]=[];
  menu:{hub:string|null;course:string}|null=null;
  course:Course|null=null;mode:Conditions='standard';mp=false;
  /** Multiplayer: the relay's race id, our grid slot and GO in server milliseconds. */
  raceId=0;slot=0;goAt=0;
  run:ReturnType<typeof createRun>|null=null;
  /** Race clock in seconds (negative during the countdown). Solo: simulation time (it pauses with the game). Multiplayer: the relay's clock. */
  clock=0;
  best:{t:number;splits:number[];lap:number|null}|null=null;
  ghostPose:ReturnType<typeof sampleGhost>=null;
  /** The vehicle is on the grid (multiplayer racers are moved there 4 s before GO). */
  placed=false;
  private ghostSamples:{x:number;y:number;z:number;h:number;p:number;r:number}[]|null=null;
  private recorder:ReturnType<typeof createRecorder>|null=null;
  retries=0;result:Result|null=null;
  notes:Note[]=[];private noteSeq=0;
  /** Live delta against the best at the last checkpoint (null when there is nothing to compare). */
  delta:number|null=null;
  lobbies=new Map<number,PublicRace>();
  /** The multiplayer race we're in (as the relay last described it). */
  lobby:PublicRace|null=null;
  watching:number|null=null;
  boards=new Map<string,{list:BoardEntry[]|null;at:number}>();
  /** Bumped when the vehicle is moved (the scene cuts the camera with a fade). */
  cut=0;
  offCourse=0;
  private flight:MutableRefObject<Flight>|null=null;
  private last:Vec3|null=null;private lastClock=0;private beeped=0;private finishedAt=0;private lastGateK=-1;
  private pending:Omit<Result,'mp'|'achievements'|'isPB'|'firstTime'|'prev'>&{mpTime:number}|null=null;
  private listeners=new Set<()=>void>();private version=0;
  /** Hooks installed by the app: sound cues and the moment a race begins (to drop hold and autopilot). */
  sfx:(name:string)=>void=()=>{};
  onBegin:()=>void=()=>{};
  /** Another system can hold a race back (a passenger on board): returns why, or null. */
  blocker:()=>string|null=()=>null;

  constructor(){
    net.onRace=m=>this.fromServer(m);
    // Prompts in the world: timing boards on foot, start markers in the air and on the water.
    for(const h of HUBS)extraInteractions.push({id:`race-board-${h.id}`,title:h.kind.toUpperCase(),action:'View races',modes:['onFoot'],radius:4.4,priority:3,
      at:()=>({x:h.board.x,z:h.board.z}),run:()=>this.openMenu(h.id)});
    for(const c of COURSES)extraInteractions.push({id:`race-start-${c.id}`,title:`${c.vehicle==='plane'?'AIR':'BOAT'} RACE · ${c.name.toUpperCase()}`,action:'View race',
      modes:[c.vehicle==='plane'?'flying':'boating'],radius:c.vehicle==='plane'?110:32,priority:3,
      at:s=>c.vehicle==='plane'&&s.grounded?null:{x:c.start.x,z:c.start.z},run:()=>this.openMenu(c.hub,c.id)});
  }

  /* ----------------------------------------------------------- plumbing */
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
  snapshot=()=>this.version;
  private emit(){this.version++;this.listeners.forEach(f=>f());}
  private go(p:Phase){if(p===this.phase)return;this.history.push(`${this.phase}→${p}`);if(this.history.length>40)this.history.shift();this.phase=p;this.emit();}
  attach(flight:MutableRefObject<Flight>){this.flight=flight;}
  /** A race is under way (countdown or racing): other prompts, hold, autopilot and exploring are off. */
  get active(){return this.phase==='countdown'||this.phase==='racing';}
  /** The plane is on the starting rail (the scene skips the flight model). */
  get locked(){return this.phase==='countdown'&&this.placed&&this.course?.vehicle==='plane';}
  note(kind:Note['kind'],text:string,sub?:string,seconds=2.4){this.notes=[...this.notes.filter(n=>n.until>performance.now()).slice(-3),{id:++this.noteSeq,kind,text,sub,until:performance.now()+seconds*1000}];this.emit();}

  /* --------------------------------------------------------------- menu */
  openMenu(hub:string|null,course?:string){
    if(this.active||this.phase==='queueing')return;
    const list=hub?COURSES.filter(c=>c.hub===hub):COURSES,pick=course??list.find(c=>c.vehicle===(travel.mode==='boating'?'boat':'plane'))?.id??list[0].id;
    this.menu={hub,course:pick};this.result=null;this.watching=null;this.go('menu');void this.loadBoard(pick);
  }
  select(course:string){if(!this.menu)return;this.menu={...this.menu,course};this.emit();void this.loadBoard(course);}
  closeMenu(){if(this.phase!=='menu')return;this.menu=null;this.go('idle');}
  setMode(m:Conditions){this.mode=m;this.emit();}
  async loadBoard(course:string,force=false){
    const b=this.boards.get(course);if(!force&&b&&performance.now()-b.at<20000)return;
    this.boards.set(course,{list:b?.list??null,at:performance.now()});const list=await net.board(course);this.boards.set(course,{list,at:performance.now()});this.emit();
  }

  /* ------------------------------------------------------------- starts */
  /** A solo time trial (works offline). */
  startSolo(id:string,mode:Conditions=this.mode){
    const c=courseById(id);if(!c||!this.flight)return;
    const why=this.blocker();if(why){this.note('warn',why);if(this.phase==='menu'||this.phase==='results'){this.menu=null;this.go('idle');}return;}
    if(this.mp)this.leaveLobby();
    this.mode=mode;this.mp=false;this.raceId=0;this.slot=0;this.goAt=0;this.lobby=null;this.prepare(c);
  }
  retry(){if(!this.course||this.mp)return;this.retries++;this.go('retrying');this.startSolo(this.course.id,this.mode);}
  private prepare(c:Course){
    if(this.phase!=='retrying')this.retries=this.course?.id===c.id&&this.phase==='results'?this.retries:0;
    this.course=c;this.menu=null;this.result=null;this.pending=null;this.notes=[];this.delta=null;this.offCourse=0;this.watching=null;
    this.run=createRun(c);this.clock=-PRE_GO;this.beeped=PRE_GO;this.lastGateK=-1;this.finishedAt=0;
    const key=this.mp?'standard':this.mode;
    const b=save.get().races[key==='open'?'open':'pb'][c.id];this.best=b?{t:b.t,splits:b.splits,lap:b.lap}:null;
    this.ghostSamples=!this.mp&&c.ghost?ghosts.get(ghostKey(c.id,key)):null;this.ghostPose=null;this.recorder=null;
    travel.racing=true;travel.calm=key==='standard';this.placed=false;
    if(this.mp&&this.goAt)this.clock=(live.now()-this.goAt)/1000;
    if(this.clock>=-PRE_GO-.05)this.place();else this.note('info','Race starting','Moving you to the grid in a moment',2);
    this.onBegin();this.go('countdown');
  }
  /** Put the vehicle on its grid slot (a plane at the start of its run-up) with a fade. */
  private place(){
    const c=this.course!,flight=this.flight!;this.cut++;this.placed=true;
    if(c.vehicle==='plane'){const p=this.railPose();placeInPlane(flight,p);}
    else{const g=gridSlot(c,this.slot,0);placeInBoat(flight,g);travel.hold={x:g.x,z:g.z,heading:g.heading};}
    this.last=null;
  }
  /** The aircraft on the starting rail at the current countdown time: level, at race speed, controls locked. */
  private railPose():Flight{
    const c=this.course!,g=gridSlot(c,this.slot,Math.min(PRE_GO,Math.max(0,-this.clock))*RAIL_SPEED);
    return {...INITIAL,x:g.x,y:g.y,z:g.z,heading:g.heading,speed:RAIL_SPEED,vx:Math.sin(g.heading)*RAIL_SPEED,vz:-Math.cos(g.heading)*RAIL_SPEED,
      pitch:0,bank:0,grounded:false,mode:'cruise',setting:GO_THROTTLE,throttle:GO_THROTTLE,airT:99,assist:1,lift:1,held:false,recovering:false,touch:null};
  }
  /** The scene asks for this instead of stepping the flight model while the plane is on the rail. */
  railFlight(){return this.railPose();}

  /** Back to the last checkpoint passed (or the grid), pointing at the next gate. Time keeps running. */
  resetToCheckpoint(){
    const c=this.course,run=this.run;if(!c||!run||!this.flight||this.phase!=='racing')return false;
    const from=run.k===0?{...c.start,nx:Math.sin(c.start.heading),nz:-Math.cos(c.start.heading)}:gateAt(c,run.k-1).gate,to=gateAt(c,run.k).gate;
    const heading=Math.atan2(to.x-from.x,-(to.z-from.z));
    if(c.vehicle==='plane'){const back=12,x=from.x-Math.sin(heading)*back,z=from.z+Math.cos(heading)*back,v=30;
      placeInPlane(this.flight,{...INITIAL,x,y:from.y,z,heading,speed:v,vx:Math.sin(heading)*v,vz:-Math.cos(heading)*v,pitch:0,bank:0,grounded:false,mode:'cruise',setting:GO_THROTTLE,throttle:GO_THROTTLE,airT:99,assist:1,lift:1,touch:null});}
    else placeInBoat(this.flight,{x:from.x,z:from.z,heading});
    this.cut++;this.last=null;this.offCourse=0;this.note('info','Back at the last checkpoint');return true;
  }
  /** A crash mid-race puts you back at the last checkpoint instead of the runway. */
  onCrash(){return this.phase==='racing'&&this.course?.vehicle==='plane'?this.resetToCheckpoint():false;}

  cancel(reason='Race cancelled'){
    if(!this.course&&this.phase!=='queueing')return;
    if(this.mp)net.sendRace({a:'leave'});
    this.cleanup();this.lobby=null;this.mp=false;this.go('cancelled');this.note('info',reason);this.course=null;this.run=null;this.go('idle');
  }
  /** Close the results and carry on exploring from wherever the race ended. */
  close(){if(this.phase==='finished'||this.phase==='results'){if(this.pending)this.settle(true);this.cleanup();if(this.mp&&this.lobby?.phase!=='done')net.sendRace({a:'leave'});this.mp=false;this.lobby=null;this.course=null;this.run=null;this.result=null;this.go('idle');}
    else if(this.phase==='spectating'){this.watching=null;this.go('idle');}}
  private cleanup(){travel.racing=false;travel.calm=false;travel.hold=null;this.ghostPose=null;}

  /* -------------------------------------------------------- multiplayer */
  joinLobby(id:string){
    const c=courseById(id);if(!c)return;
    const why=this.blocker();if(why){this.note('warn',why);return;}
    if(!net.sendRace({a:'join',course:id})){this.note('warn','Multiplayer needs a connection','Try a solo run instead');return;}
    this.course=c;this.mp=true;this.mode='standard';this.menu=null;this.lobby=null;this.go('queueing');
  }
  setReady(on:boolean){net.sendRace({a:'ready',on});}
  leaveLobby(){if(this.phase!=='queueing')return;net.sendRace({a:'leave'});this.lobby=null;this.mp=false;this.course=null;this.go('idle');}
  watch(id:number|null){if(this.active||this.phase==='queueing')return;this.watching=id;this.go(id===null?'idle':'spectating');}
  private fromServer(m:Record<string,unknown>){
    const a=m.a;
    if(a==='all'){this.lobbies.clear();for(const r of (m.races as PublicRace[]))this.lobbies.set(r.id,r);this.emit();return;}
    if(a==='offline'){this.lobbies.clear();
      if(this.phase==='queueing'){this.lobby=null;this.mp=false;this.course=null;this.go('idle');this.note('warn','Lost the connection','The lobby closed');}
      else if(this.mp&&this.active){this.mp=false;this.goAt=0;this.note('warn','Connection lost','Finish the run solo; it counts on this device');}
      else if(this.pending)this.settle(true);
      this.emit();return;}
    if(a==='gone'){this.lobbies.delete(Number(m.id));if(this.watching===Number(m.id))this.watch(null);this.emit();return;}
    if(a==='error'){if(this.phase==='queueing'){this.mp=false;this.course=null;this.go('idle');}
      this.note('warn',m.error==='running'?'That race has already started':'Could not join',m.error==='running'?'Watch it, or race it solo':undefined);return;}
    if(a==='verified'){const r=this.result;if(r&&r.course===m.course){r.verified={ok:!!m.ok,rank:Number(m.rank)||0,board:Array.isArray(m.board)?m.board as BoardEntry[]:null};
      if(r.verified.board)this.boards.set(r.course,{list:r.verified.board,at:performance.now()});this.emit();}return;}
    if(a==='state'){
      const r=m.race as PublicRace;if(!r||typeof r.id!=='number')return;this.lobbies.set(r.id,r);
      const mine=r.entrants.find(e=>e.id===net.id);
      if(mine&&this.mp&&(this.phase==='queueing'||this.raceId===r.id)){
        this.lobby=r;this.raceId=r.id;
        if(r.phase==='race'&&this.phase==='queueing'){this.slot=r.entrants.indexOf(mine);this.goAt=r.start;this.sfx('raceStart');this.prepare(this.course!);}
        if(r.phase==='done'&&this.pending)this.settle(true);
      }
      this.emit();
    }
  }
  /** Live standings: finished racers by time, then everyone else by how far round the course they are. */
  standings():Standing[]{
    const r=this.lobby??(this.watching!==null?this.lobbies.get(this.watching)??null:null);if(!r)return [];
    const c=courseById(r.course)!;
    return r.entrants.map(e=>{
      const me=e.id===net.id&&this.mp,remote=net.remotes.get(e.id)?.shown;
      const k=me&&this.run?this.run.k:e.k,pos=me?this.actorPos():remote?{x:remote.x,y:remote.y,z:remote.z}:null;
      const time=e.fin?e.fin.t:me&&this.run?.finished?this.run.time:null;
      return {id:e.id,callsign:e.callsign,color:e.color,me,k,progress:time!==null?1e6-time:e.dnf?-1:pos&&k<c.total?progressOf(c,k,pos):k,time,dnf:e.dnf};
    }).sort((a,b)=>b.progress-a.progress);
  }

  /* --------------------------------------------------------------- frame */
  private actorPos():Vec3{
    const s=this.flight!.current;if(this.course?.vehicle==='boat'){const b=activeBoat();return b?{x:b.x,y:0,z:b.z}:{x:s.x,y:0,z:s.z};}
    return {x:s.x,y:s.y,z:s.z};
  }
  private actorPose(){const s=this.flight!.current;if(this.course?.vehicle==='boat'){const b=activeBoat();return b?{x:b.x,y:0,z:b.z,h:b.heading,p:0,r:b.steer}:null;}
    return {x:s.x,y:s.y,z:s.z,h:s.heading,p:s.pitch,r:s.bank};}

  /** Once per rendered frame, after the vehicles moved. dt: simulation seconds for the race vehicle. */
  frame(dt:number,paused:boolean,mode:TravelMode){
    if(!this.flight)return;
    const p=this.phase;
    if(p==='idle'||p==='available'){const want=travel.prompt?.id.startsWith('race-')?'available':'idle';if(want!==p)this.go(want);this.discover();return;}
    if(p==='spectating'||p==='menu'||p==='queueing'){this.discover();return;}
    const c=this.course;if(!c||!this.run)return;
    // The race vehicle is the only one that counts: climbing out or leaving the boat ends the attempt.
    // (Not before we've been put on the grid: a multiplayer racer is still in whatever they were in until then.)
    const inVehicle=c.vehicle==='plane'?mode==='flying':mode==='boating';
    if((p==='racing'||(p==='countdown'&&this.placed))&&!inVehicle){this.cancel(c.vehicle==='plane'?'Left the aircraft · race cancelled':'Left the boat · race cancelled');return;}
    const prevClock=this.clock;
    if(this.mp&&this.goAt)this.clock=(live.now()-this.goAt)/1000;else if(!paused)this.clock+=dt;
    if(p==='countdown'){
      if(!this.placed){if(this.clock>=-PRE_GO)this.place();else return;}
      if(this.course.vehicle==='boat'){const g=gridSlot(c,this.slot,0);travel.hold={x:g.x,z:g.z,heading:g.heading};}
      const n=Math.ceil(-this.clock);if(n<this.beeped&&n>=0&&n<=3){this.beeped=n;this.sfx(n===0?'raceGo':'raceBeep');}
      this.ghostPose=this.ghostSamples?sampleGhost(this.ghostSamples,0):null;
      if(this.clock>=0){
        travel.hold=null;this.beeped=-1;if(n>0)this.sfx('raceGo');
        this.recorder=c.ghost?createRecorder():null;this.last=this.actorPos();this.lastClock=0;
        // Online solo runs in standard conditions are timed by the relay too, so they can reach the leaderboard.
        if(!this.mp&&this.mode==='standard')net.sendRace({a:'solo',course:c.id});
        this.go('racing');
      }
      return;
    }
    if(p==='racing'){
      const pos=this.actorPos();
      if(this.clock>prevClock&&this.last){
        const a=this.last,from=Math.max(0,prevClock);
        for(const e of stepRun(this.run,c,a,pos,from,this.clock))this.event(e);
        const pose=this.actorPose();if(pose&&this.recorder)this.recorder.add(this.clock,pose);
      }
      this.last=pos;this.lastClock=this.clock;
      if(this.ghostSamples)this.ghostPose=sampleGhost(this.ghostSamples,this.clock);
      // Far off the course for a while: offer the way back.
      if(this.phase==='racing'){const g=gateAt(c,this.run.k).gate,d=Math.hypot(g.x-pos.x,g.z-pos.z);this.offCourse=d>(c.vehicle==='plane'?650:320)?this.offCourse+dt:0;}
      return;
    }
    if(p==='finished'){if(this.ghostSamples)this.ghostPose=sampleGhost(this.ghostSamples,this.clock);if(performance.now()-this.finishedAt>FINISH_HOLD*1000)this.go('results');return;}
  }

  private event(e:ReturnType<typeof stepRun>[number]){
    const c=this.course!,run=this.run!;
    if(e.type==='missed'){this.sfx('raceMiss');this.note('warn','Missed checkpoint',`Return to gate ${e.k%c.lap.length+1}`,3.2);return;}
    if(e.type==='wrongway'){this.note('warn','Wrong way','Turn around');return;}
    const time=e.time!;this.lastGateK=e.k;
    if(this.mp)net.sendRace({a:'cp',k:e.k,time:+time.toFixed(3)});
    else if(this.mode==='standard')net.sendRace({a:'cp',k:e.k,time:+time.toFixed(3)});
    this.delta=deltaAt(this.best,e.k,time);
    if(e.type==='checkpoint'){this.sfx('raceGate');this.note('split',this.delta!==null?formatDelta(this.delta):formatTime(time,true),`Gate ${e.k%c.lap.length+1} of ${c.lap.length}`,1.8);}
    if(e.type==='lap'){this.sfx('raceLap');const lap=run.lap+1;this.note('lap',lap===c.laps?'Final lap':`Lap ${lap} / ${c.laps}`,`Lap time ${formatTime(e.lapTime!)}`,2.6);}
    if(e.type==='finish')this.finish();
  }
  private finish(){
    const c=this.course!,run=this.run!,key=this.mp?'standard':this.mode;
    this.finishedAt=performance.now();travel.racing=false;travel.calm=false;
    const splits=run.splits.map((t,k)=>({k,time:t,delta:deltaAt(this.best,k,t)}));
    this.pending={course:c.id,mode:key,time:run.time,bestLap:Math.min(...run.laps),laps:run.laps.slice(),splits,misses:run.misses,retries:this.retries,
      weather:weather.type,night:environment.night>.5,verified:null,offline:net.status!=='online',mpTime:run.time};
    // Solo results land at once; multiplayer waits (briefly) for the final order from the relay.
    this.settle(!this.mp);
    this.sfx(this.result?.isPB&&!this.result.firstTime?'racePB':'raceFinish');
    if(this.result?.isPB&&!this.result.firstTime)this.note('good','New personal best',formatDelta(run.time-(this.result.prev??run.time))+' s',3.5);
    this.go('finished');
  }
  /** Fold the finished run into the records (once). For multiplayer, `final` means the relay's order is in. */
  private settle(final:boolean){
    const r=this.pending;if(!r)return;const c=this.course!;
    let mp:Result['mp']=null;
    if(this.lobby){const list=this.standings(),i=list.findIndex(s=>s.me),fin=list.filter(s=>s.time!==null),j=fin.findIndex(s=>s.me);
      const next=j>=0?fin[j+1]:undefined;mp={place:i+1,of:list.length,margin:j===0&&next&&next.time!==null?next.time-r.time:null,final};}
    const {mpTime:_m,...base}=r;void _m;
    if(!final){ // multiplayer: show the run now, record it once the relay has the final order
      const prev=this.best?.t??null;this.result={...base,mp,isPB:prev===null||r.time<prev,firstTime:prev===null,prev,achievements:[],verified:this.result?.verified??null};this.emit();return;}
    const out=applyResult(save.get().races,{course:r.course,vehicle:c.vehicle,mode:r.mode,time:r.time,laps:r.laps,splits:r.splits.map(s=>s.time),misses:r.misses,weather:r.weather,night:r.night,date:today(),mp});
    save.update(()=>({races:out.races}));
    if(out.isPB&&this.recorder&&c.ghost&&!this.mp){const g=encodeGhost(this.recorder.samples,c.vehicle);if(g)ghosts.put(ghostKey(r.course,r.mode),g);}
    this.result={...base,mp,isPB:out.isPB,firstTime:out.firstTime,prev:out.prev?.t??null,achievements:out.achievements,verified:this.result?.verified??null};
    for(const id of out.achievements){const a=ACHIEVEMENTS.find(x=>x.id===id);if(a)this.note('good',`Achievement · ${a.title}`,a.text,4);}
    this.pending=null;this.emit();
  }

  /* ----------------------------------------------------------- discovery */
  private discoverT=0;
  private discover(){
    const now=performance.now();if(now-this.discoverT<600)return;this.discoverT=now;
    const s=this.flight!.current,b=activeBoat(),pos=travel.mode==='onFoot'?travel.walker:b&&travel.mode==='boating'?b:s,found=save.get().races.found,fresh:string[]=[];
    for(const h of HUBS)if(Math.hypot(pos.x-h.area.x,pos.z-h.area.z)<h.area.r)for(const c of COURSES)if(c.hub===h.id&&!found.includes(c.id))fresh.push(c.id);
    for(const c of COURSES)if(!found.includes(c.id)&&!fresh.includes(c.id)&&Math.hypot(pos.x-c.start.x,pos.z-c.start.z)<(c.vehicle==='plane'?160:80))fresh.push(c.id);
    if(!fresh.length)return;
    save.update(x=>({races:{...x.races,found:[...new Set([...x.races.found,...fresh])]}}));
    const names=fresh.map(id=>courseById(id)!.name);this.sfx('raceFound');
    this.note('good',names.length>1?'Races discovered':'Race discovered',names.length>2?`${names[0]}, ${names[1]} and ${names.length-2} more`:names.join(' and '),4.5);
  }

  /* --------------------------------------------------------------- views */
  /** Distance from the race vehicle to a point (3D for planes, on the water for boats). */
  actorDistance(g:{x:number;y:number;z:number}){if(!this.flight)return 0;const p=this.actorPos();return Math.hypot(g.x-p.x,this.course?.vehicle==='plane'?g.y-p.y:0,g.z-p.z);}
  flightPos(){return this.flight?.current??INITIAL;}
  /** Next gate (for the marker and the radar), the missed one if a gate was skipped. */
  target(){const c=this.course,run=this.run;if(!c||!run||this.phase!=='racing'&&this.phase!=='countdown')return null;const {gate,lap,index}=gateAt(c,run.k);return {gate,lap,index,missed:run.missed!==null};}
  weatherLabel(){return this.mode==='standard'&&this.active?'Standard':LABEL[weather.type]??'Clear';}
  /** ?debug helpers: course authoring and quick testing. */
  debug={
    skipCountdown:()=>{if(this.phase==='countdown')this.clock=-.01;},
    pos:()=>{const p=this.actorPos();const s=this.flight?.current;return {x:+p.x.toFixed(1),y:+p.y.toFixed(1),z:+p.z.toFixed(1),heading:+(s?.heading??0).toFixed(3)};},
    /** Drop a gate where you are (authoring): prints the course's gate list to paste into courses.js. */
    gates:[] as number[][],
    drop:()=>{const p=this.actorPos();const g=this.course?.vehicle==='boat'||travel.mode==='boating'?[Math.round(p.x),Math.round(p.z)]:[Math.round(p.x),Math.round(p.y),Math.round(p.z)];this.debug.gates.push(g);console.log(JSON.stringify(this.debug.gates));return g;},
    exportCourse:(id:string)=>{const c=courseById(id);if(!c)return null;const out={start:{x:c.start.x,y:c.start.y,z:c.start.z,heading:+c.start.heading.toFixed(3)},gates:c.gates.map((g:{x:number;y:number;z:number;r:number})=>c.vehicle==='plane'?[g.x,g.y,g.z,g.r]:[g.x,g.z,g.r])};console.log(JSON.stringify(out));return out;},
    teleportToGate:(i:number)=>{const c=this.course;if(!c||!this.flight)return;const g=c.lap[i%c.lap.length];if(c.vehicle==='plane')placeInPlane(this.flight,{...this.flight.current,x:g.x-g.nx*30,y:g.y,z:g.z-g.nz*30,heading:g.heading,grounded:false,speed:30});else placeInBoat(this.flight,{x:g.x-g.nx*15,z:g.z-g.nz*15,heading:g.heading});this.cut++;this.last=null;},
    resetPB:(id?:string)=>{save.update(s=>{const r=JSON.parse(JSON.stringify(s.races));for(const k of ['pb','open'])for(const c of Object.keys(r[k]))if(!id||c===id)delete r[k][c];return {races:r};});for(const c of COURSES)if(!id||c.id===id)for(const m of ['standard','open'] as const)ghosts.remove(ghostKey(c.id,m));this.emit();},
    state:()=>({phase:this.phase,history:this.history.slice(-12),course:this.course?.id,clock:this.clock,k:this.run?.k,missed:this.run?.missed,mp:this.mp,raceId:this.raceId,result:this.result}),
  };
}
export const race=new RaceController();
if(DEBUG&&typeof window!=='undefined')Object.assign(window,{__race:race});
/** Where a plane sits when a race is cancelled far out at sea doesn't matter: it keeps flying. A parked one stays parked. */
export {parkedOn,nearestRunway};
/** The course list, with what the menu shows for each. */
export function courseInfo(c:Course){
  const saved=save.get().races;
  return {pb:saved.pb[c.id]??null,open:saved.open[c.id]??null,found:saved.found.includes(c.id),hasGhost:ghosts.has(ghostKey(c.id,'standard'))||ghosts.has(ghostKey(c.id,'open'))};
}
