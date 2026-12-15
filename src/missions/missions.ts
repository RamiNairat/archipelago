// The mission controller: small jobs around the islands. It keeps the jobs on offer (from the shared clock, the
// weather, the hour and world events), puts the people and parcels in the world, adds the E prompts (dispatch
// boards, parcels, passengers, hand-overs), follows the one job in hand through mission.js's state machine, moves
// the cargo with you between your hands, the aircraft and the boat, and saves stats and the job in hand.
// Missions are local to each explorer: the offers are the same for everyone in a room, the jobs are your own.
import {TEMPLATES,templateById,offersAt,PLACES,JETTIES,jettySpots,MISSION_HUBS,CARGO,CARGO_KINDS,pointOf,routeLength,type Template} from './defs.js';
import {accept,advance,objectives,applyCompletion,MISSION_ACHIEVEMENTS,ENDED} from './mission.js';
import {actors,hideScripted} from './actors';
import {save} from '../save';
import {live} from '../live/world';
import {weather,LABEL} from '../live/weather';
import {environment} from '../world/environment';
import {travel,extraInteractions,activeBoat,FOLLOW_MODES,ON_BOAT,type TravelMode} from '../traversal/traversal';
import {boatGroups} from '../traversal/Actors';
import {race} from '../race/race';
import {DEBUG} from '../config';
import * as THREE from 'three';

type Mission=NonNullable<ReturnType<typeof accept>>;
export type Holder='player'|'plane'|'boat';
/** The passenger's part in a ride: waiting on the jetty, walking out and hopping in, seated, getting off, gone home. */
type Pax={tid:string;phase:'waiting'|'boarding'|'aboard'|'leaving'|'gone';t:number;from:{x:number;y:number;z:number};said:string[]};
/** A hand-over in progress at the destination (the recipient takes the parcel, waves, heads off). */
type Handover={who:string;t:number;x:number;z:number;yaw:number};
export type Panel={kind:'board';hub:string}|{kind:'offer';id:string}|{kind:'log'}|null;

const PAX_LINES:Record<string,string[]>={
  clear:['Nice weather for it.','You can see all the way to the lighthouse today.'],overcast:['Bit grey, but it’ll hold.'],
  rain:['Bit wet, isn’t it?','I should have brought a coat.'],fog:['Can you even see the dock?','The lighthouse is the only thing I can make out.'],
  windy:['Hold on to your hat.'],storm:['That storm came out of nowhere.','Steady as she goes.'],
};
const NIGHT_LINE='Thanks for coming out this late.',WHALE_LINE='Is that a whale? Look!',NEAR_LINE='Almost there.';
const today=()=>new Date().toISOString().slice(0,10);
const v3=new THREE.Vector3();
/** Rear bench of a runabout, in the boat's own frame (the passenger sits here facing forward). */
const PAX_SEAT=new THREE.Vector3(0,.6,2.18);

class MissionController{
  offers:Template[]=[];slot=-1;nextAt=0;
  active:Mission|null=null;
  panel:Panel=null;
  pax:Pax|null=null;handover:Handover|null=null;
  /** Bumped on anything the interface shows (React re-renders on it). */
  private version=0;private listeners=new Set<()=>void>();
  private offerT=0;private saveT=0;private lastMode:TravelMode='flying';private restored=false;private discoverT=0;
  sfx:(name:string)=>void=()=>{};

  constructor(){
    // Dispatch boards (on foot): the list of jobs.
    for(const h of MISSION_HUBS)extraInteractions.push({id:`mission-board-${h.id}`,title:h.name.toUpperCase(),action:'See jobs',modes:['onFoot'],radius:5.2,priority:3,
      at:()=>({x:h.board.x,z:h.board.z}),run:()=>this.open({kind:'board',hub:h.id})});
    // A parcel waiting where a job starts (on foot): inspect it, or pick it up once the job is yours.
    for(const [key,p] of Object.entries(PLACES)){
      extraInteractions.push({id:`mission-offer-${key}`,title:'DELIVERY AVAILABLE',action:'Inspect',modes:['onFoot'],radius:3.6,priority:3,
        at:()=>{const t=this.offerFrom(key,false);return t&&this.active?.id!==t.id?{x:p.x,z:p.z}:null;},run:()=>{const t=this.offerFrom(key,false);if(t)this.open({kind:'offer',id:t.id});}});
      const self=this;
      extraInteractions.push({id:`mission-pickup-${key}`,get title(){return (CARGO[self.job()?.cargo??'box']?.name??'Parcel').toUpperCase();},action:'Pick up',modes:['onFoot'],radius:3.6,priority:5,
        at:()=>{const t=this.job();return t&&t.type!=='passenger'&&this.active!.stage===0&&t.from===key?{x:p.x,z:p.z}:null;},
        run:()=>this.pickup()});
      extraInteractions.push({id:`mission-deliver-${key}`,get title(){return self.job()?.type==='lighthouse'?'LIGHTHOUSE KEEPER':p.name.toUpperCase();},action:'Hand it over',modes:['onFoot'],radius:4.2,priority:5,
        at:()=>{const t=this.job();return t&&t.type!=='passenger'&&this.active!.stage===1&&t.to===key?{x:p.x,z:p.z}:null;},
        run:()=>this.deliver()});
    }
    // Passengers: talk to someone waiting (on foot on the jetty, or alongside in a boat), then pick them up and drop them off.
    const self=this;
    for(const [key,j] of Object.entries(JETTIES)){const s=jettySpots(j.dock);
      for(const [mode,radius] of [['onFoot',4.5],['boating',18]] as const)
        extraInteractions.push({id:`mission-pax-offer-${key}-${mode}`,title:'PASSENGER REQUEST',action:'Talk',modes:[mode],radius,priority:4,
          at:()=>{const t=this.offerFrom(key,true);return t&&this.active?.id!==t.id?(mode==='boating'?s.end:s.wait):null;},run:()=>{const t=this.offerFrom(key,true);if(t)this.open({kind:'offer',id:t.id});}});
      extraInteractions.push({id:`mission-pax-board-${key}`,get title(){return `${self.job()?.giver??''} · ${j.name}`.toUpperCase();},get action(){return `Let ${self.job()?.giver??'them'} aboard`;},modes:['boating'],radius:18,priority:5,
        at:()=>{const t=this.job();return t?.type==='passenger'&&this.active!.stage===0&&t.from===key&&this.pax?.phase==='waiting'?s.end:null;},
        blocked:()=>Math.abs(activeBoat()?.speed??0)>3?'Slow down to pick them up':null,run:()=>this.startBoarding()});
      extraInteractions.push({id:`mission-pax-drop-${key}`,get title(){return j.name.toUpperCase();},get action(){return `Let ${self.job()?.giver??'them'} off`;},modes:['boating'],radius:18,priority:5,
        at:()=>{const t=this.job();return t?.type==='passenger'&&this.active!.stage===1&&t.to===key&&this.pax?.phase==='aboard'?s.end:null;},
        blocked:()=>Math.abs(activeBoat()?.speed??0)>3?'Slow down to let them off':null,run:()=>this.startLeaving()});
    }
    // While someone steps aboard or off, that's what the prompt says (and E can't sail away or go ashore mid-hop).
    extraInteractions.push({id:'mission-pax-busy',get title(){return (self.pax?templateById(self.pax.tid)?.giver??'':'').toUpperCase();},action:'',modes:['boating'],radius:Infinity,priority:9,
      at:()=>{const b=activeBoat();return b&&(this.pax?.phase==='boarding'||(this.pax?.phase==='leaving'&&this.pax.t<.8))?{x:b.x,z:b.z}:null;},
      blocked:()=>this.pax?.phase==='boarding'?'Climbing aboard…':'Stepping off…',run:()=>{}});
    // A race can't start with a passenger aboard (they didn't sign up for that).
    race.blocker=()=>this.pax&&(this.pax.phase==='aboard'||this.pax.phase==='boarding')?`Drop ${this.job()?.giver??'your passenger'} off first`:null;
    if(DEBUG&&typeof window!=='undefined')Object.assign(window,{__missions:this});
  }

  /* ----------------------------------------------------------- plumbing */
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
  snapshot=()=>this.version;
  private emit(){this.version++;this.listeners.forEach(f=>f());}
  job(){return this.active?templateById(this.active.id):null;}
  /** The current job offered from a place or jetty (if any). */
  offerFrom(key:string,passenger:boolean){return this.offers.find(t=>t.from===key&&(t.type==='passenger')===passenger)??null;}
  /** Who has the cargo right now: it simply goes where you go. */
  holder(mode=travel.mode):Holder{return ON_BOAT.includes(mode)?'boat':FOLLOW_MODES.includes(mode)?'player':'plane';}
  get carrying(){const t=this.job();return !!t&&t.type!=='passenger'&&this.active!.stage===1&&!ENDED.includes(this.active!.state);}
  private note(kind:'good'|'info'|'warn',text:string,sub?:string,s=3.2){race.note(kind,text,sub,s);}

  /* ---------------------------------------------------------- the panels */
  open(p:Panel){this.panel=p;this.emit();}
  close(){this.panel=null;this.emit();}
  /** Accept a job from an offer. One at a time; a new one replaces nothing (finish or cancel the current one first). */
  take(id:string){
    if(this.active&&!ENDED.includes(this.active.state)){this.note('warn','You already have a job','Finish or cancel it first');return false;}
    const t=templateById(id),m=accept(id);if(!t||!m)return false;
    this.active=m;this.handover=null;
    if(t.type==='passenger')this.pax={tid:t.id,phase:'waiting',t:0,from:{...jettySpots(JETTIES[t.from].dock).wait},said:[]};
    this.panel=null;this.sfx('missionAccept');this.note('info',t.title,objectives(t)[0].text,3.5);this.persist();this.emit();return true;
  }
  cancel(reason='Mission cancelled'){
    if(!this.active||ENDED.includes(this.active.state))return;
    this.active=advance(this.active,{type:'cancel'}).m;this.endJob();this.note('info',reason,'The job goes back on the board');this.emit();
  }
  private endJob(){
    // Whoever was riding along goes home quietly; the world goes back to normal.
    if(this.pax&&this.pax.phase!=='gone'){const a=actors.get(this.job()?.npc??'');if(a)a.visible=false;}
    this.pax=null;this.active=null;hideScripted.delete('keeper');save.update(s=>({missions:{...s.missions,active:null}}));
  }

  /* -------------------------------------------------------- objectives */
  pickup(){
    const t=this.job();if(!t||!this.active)return;const r=advance(this.active,{type:'pickup'});this.active=r.m;
    this.sfx('missionPickup');this.note('info',`${CARGO[t.cargo!].name} picked up`,objectives(t)[1].text,3.5);this.persist();this.emit();
  }
  deliver(){
    const t=this.job();if(!t||!this.active)return;const p=PLACES[t.to],who=t.type==='lighthouse'?'keeperM':'recipient',a=actors.get(who);
    this.handover={who,t:0,x:a?.x??p.x,z:a?.z??p.z,yaw:a?.yaw??0};
    this.complete();
  }
  private startBoarding(){if(!this.pax)return;this.pax.phase='boarding';this.pax.t=0;const b=activeBoat();if(b)travel.hold={x:b.x,z:b.z,heading:b.heading};this.sfx('missionAccept');this.emit();}
  private startLeaving(){if(!this.pax)return;this.pax.phase='leaving';this.pax.t=0;const b=activeBoat();if(b)travel.hold={x:b.x,z:b.z,heading:b.heading};this.emit();}
  private complete(){
    const t=this.job()!,r=advance(this.active!,{type:t.type==='passenger'?'drop':'deliver'});if(r.outcome!=='completed')return;
    const m=r.m,rec=applyCompletion(save.get().missions,{id:t.id,time:m.elapsed,weather:weather.type,night:m.flags.night||environment.night>.5,storm:m.flags.storm||weather.storm>.5,rain:m.flags.rain||weather.rain>.3,rough:m.rough},today());
    save.update(()=>({missions:rec.records}));this.active=null;hideScripted.delete('keeper');
    this.sfx('missionComplete');
    const mins=Math.floor(m.elapsed/60),secs=Math.round(m.elapsed%60);
    this.note('good',t.type==='passenger'?'Passenger delivered':'Mission complete',`${t.title} · ${mins}:${String(secs).padStart(2,'0')}`,4.5);
    if(rec.fast)this.note('good','Fast delivery',`Under the ${Math.floor(t.target!/60)}:${String(t.target!%60).padStart(2,'0')} target`,4);
    for(const id of rec.achievements){const a=MISSION_ACHIEVEMENTS.find(x=>x.id===id);if(a)this.note('good',a.badge?`New badge · ${a.title}`:`Achievement · ${a.title}`,a.text,4.5);}
    this.emit();
  }
  /** Scene hook: a touchdown with a job in hand (fragile cargo doesn't survive a crash landing). */
  touchdown(kind:string){
    if(!this.active||(kind!=='rough'&&kind!=='crash'))return;const t=this.job()!;
    const r=advance(this.active,{type:'touchdown',kind});this.active=r.m;
    if(r.outcome==='failed:fragile'){this.note('warn','Mission ended',`The ${CARGO[t.cargo!].name.toLowerCase()} didn’t survive that landing`,4.5);this.sfx('missionFail');this.endJob();}
    else if(this.carrying&&t.tags?.includes('fragile')&&kind==='rough')this.note('warn','Careful',`Fragile: a crash landing would break it`);
    this.emit();
  }

  /* --------------------------------------------------------------- frame */
  /** Once per rendered frame (after the vehicles moved). dt: simulation seconds; paused: the clock stands still. */
  frame(dt:number,paused:boolean){
    if(!this.restored){this.restored=true;this.restore();}
    const now=live.now()/1000;
    // The board turns over every few minutes, and with the weather, the hour and world events.
    this.offerT-=dt;if(this.offerT<=0||now>=this.nextAt){this.offerT=1;this.refreshOffers(now);}
    const t=this.job(),m=this.active;
    if(m&&t&&!paused){
      if(m.state==='accepted'&&(t.type==='passenger'||m.stage===0))this.active=advance(m,{type:'start'}).m;
      const r=advance(this.active!,{type:'tick',dt,night:environment.night>.5,rain:weather.rain>.3,storm:weather.storm>.5});this.active=r.m;
      if(r.outcome==='failed:time'){this.note('warn','Mission ended','Out of time · the job goes back on the board',4.5);this.sfx('missionFail');this.endJob();this.emit();}
      if(r.m.state!==m.state)this.emit();
    }
    this.passenger(dt,paused);this.people(dt);this.discover();
    this.lastMode=travel.mode;
    this.saveT-=dt;if(this.saveT<=0&&this.active){this.saveT=5;this.persist();}
  }

  private refreshOffers(now:number){
    // The weather that's coming in (not the half-blended look): an emergency job goes up as soon as a storm is on its way.
    const ev=live.event(),c={weather:live.weather().type,night:environment.night,event:ev?.type??null};
    const o=offersAt(now,c,this.active?.id??null);
    const ids=o.offers.map(t=>t.id).join(),before=this.offers.map(t=>t.id).join();
    this.slot=o.slot;this.nextAt=o.next;this.offers=o.offers;
    if(ids!==before){
      // Something new and urgent: a quiet heads-up (the storm battery, the beacon, the cargo flight's overflow).
      const fresh=o.offers.filter(t=>t.when&&!before.includes(t.id));
      if(before&&fresh.length&&!this.active)for(const f of fresh)this.note('info',f.tags?.includes('urgent')?'Urgent job':'New job',f.title,4);
      this.emit();
    }
  }

  /** The passenger's walk, hop, ride and goodbye. */
  private passenger(dt:number,paused:boolean){
    // (Keyed on the passenger's own job: after the drop-off completes it, they still walk home.)
    const p=this.pax,t=p?templateById(p.tid):null;if(!p||!t)return;
    const a=actors.get(t.npc!)??{visible:true,x:0,z:0,yaw:0,action:'idle',walking:false,dist:0};actors.set(t.npc!,a);
    const b=activeBoat(),g=travel.boat>=0?boatGroups[travel.boat]:null;
    // Leaving the boat behind (Return to aircraft sails it home): the passenger goes back to wait at the jetty.
    if((p.phase==='aboard'||p.phase==='boarding')&&this.active&&!ON_BOAT.includes(travel.mode)){
      const r=advance(this.active!,{type:'reset'});this.active=r.m;p.phase='waiting';p.t=0;travel.hold=null;
      this.note('info',`${t.giver} went back to wait at ${JETTIES[t.from].name}`,'Pick them up again any time');this.emit();return;}
    if(!paused)p.t+=dt;
    const seat=()=>{if(!g||!b)return null;g.updateMatrixWorld();v3.copy(PAX_SEAT);g.localToWorld(v3);return {x:v3.x,y:v3.y,z:v3.z,yaw:Math.PI-b.heading};};
    if(p.phase==='boarding'){
      // Out along the deck to the edge nearest the boat, then a hop down onto the bench.
      const s=jettySpots(JETTIES[t.from].dock),edge=b?{x:s.edge.x+(b.x-s.edge.x)*.25,z:s.edge.z+(b.z-s.edge.z)*.25}:s.edge,walk=Math.hypot(edge.x-p.from.x,edge.z-p.from.z),wt=walk/1.5;
      if(p.t<wt){const u=p.t/wt;Object.assign(a,{visible:true,x:p.from.x+(edge.x-p.from.x)*u,z:p.from.z+(edge.z-p.from.z)*u,y:1.5,yaw:Math.atan2(edge.x-p.from.x,edge.z-p.from.z),action:'walk',walking:true,dist:walk*u});}
      else{const st=seat(),u=Math.min(1,(p.t-wt)/.8);if(st){const e=u*u*(3-2*u);Object.assign(a,{visible:true,x:edge.x+(st.x-edge.x)*e,z:edge.z+(st.z-edge.z)*e,y:1.5+(st.y-1.5)*e+Math.sin(Math.PI*e)*.5,yaw:st.yaw,action:u<1?'idle':'sit',walking:false});}
        if(u>=1){p.phase='aboard';p.t=0;travel.hold=null;const r=advance(this.active!,{type:'board'});this.active=r.m;this.sfx('missionBoard');
          this.note('info',`${t.giver} is aboard`,objectives(t)[1].text,3.5);this.persist();this.emit();}}
    }else if(p.phase==='aboard'){
      const st=seat();if(st)Object.assign(a,{visible:true,x:st.x,z:st.z,y:st.y,yaw:st.yaw,action:'sit',walking:false});
      // A word or two on the way, never more.
      const dest=jettySpots(JETTIES[t.to].dock).end,d=b?Math.hypot(b.x-dest.x,b.z-dest.z):1e9,ev=live.event();
      if(p.t>9&&p.said.length===0){const line=ev?.type==='whale'?WHALE_LINE:environment.night>.5&&Math.random()<.5?NIGHT_LINE:(PAX_LINES[weather.type]??PAX_LINES.clear)[Math.floor(Math.random()*(PAX_LINES[weather.type]??PAX_LINES.clear).length)];p.said.push(line);this.note('info',`“${line}”`,t.giver,3.6);}
      if(d<150&&!p.said.includes(NEAR_LINE)&&p.t>4){p.said.push(NEAR_LINE);this.note('info',`“${NEAR_LINE}”`,t.giver,3);}
    }else if(p.phase==='leaving'){
      // Up onto the pier, along it to the shore, a wave, and off home.
      const s=jettySpots(JETTIES[t.to].dock),st=seat(),from=st??{x:s.edge.x,y:1.5,z:s.edge.z,yaw:0},hop=.8;
      if(p.t<hop){const u=p.t/hop,e=u*u*(3-2*u);Object.assign(a,{visible:true,x:from.x+(s.edge.x-from.x)*e,z:from.z+(s.edge.z-from.z)*e,y:from.y+(1.5-from.y)*e+Math.sin(Math.PI*e)*.5,action:'idle',walking:false});}
      else{if(travel.hold){travel.hold=null;this.complete();}
        const walk=Math.hypot(s.shore.x-s.edge.x,s.shore.z-s.edge.z),wt=walk/1.4,w=p.t-hop;
        if(w<wt){const u=w/wt;Object.assign(a,{visible:true,x:s.edge.x+(s.shore.x-s.edge.x)*u,z:s.edge.z+(s.shore.z-s.edge.z)*u,y:undefined,yaw:Math.atan2(s.shore.x-s.edge.x,s.shore.z-s.edge.z),action:'walk',walking:true,dist:walk*u});}
        else if(w<wt+4)Object.assign(a,{action:'wave',walking:false,yaw:Math.atan2(s.dock.dx,s.dock.dz),y:undefined});
        else{a.visible=false;this.pax=null;}}
    }
  }

  /** Who's standing where for the jobs on offer and the one in hand (passengers on jetties, the recipient, the keeper). */
  private people(dt:number){
    const t=this.job(),me=travel.mode==='onFoot'?travel.walker:activeBoat()??race.flightPos();
    // Passengers waiting for a ride (their job is on offer, or it's yours and they're still on the jetty).
    for(const tp of TEMPLATES.filter(x=>x.type==='passenger')){
      const mine=this.pax?.tid===tp.id&&this.pax.phase!=='waiting';if(mine)continue;
      const waiting=(this.offers.includes(tp)&&this.active?.id!==tp.id)||(t?.id===tp.id&&this.pax?.phase==='waiting');
      const s=jettySpots(JETTIES[tp.from].dock),a=actors.get(tp.npc!)??{visible:false,x:0,z:0,yaw:0,action:'idle',walking:false,dist:0};actors.set(tp.npc!,a);
      if(!waiting){a.visible=false;continue;}
      const close=Math.hypot(me.x-s.wait.x,me.z-s.wait.z)<70;
      Object.assign(a,{visible:true,x:s.wait.x,z:s.wait.z,y:1.5,yaw:Math.atan2(s.dock.dx,s.dock.dz),action:close?'wave':'idle',walking:false,dist:0});
    }
    // The person taking the parcel (or the keeper at the cottage) waits at the destination once you're carrying it.
    for(const who of ['recipient','keeperM']){const a=actors.get(who)??{visible:false,x:0,z:0,yaw:0,action:'idle',walking:false,dist:0};actors.set(who,a);
      const h=this.handover;
      if(h&&h.who===who){h.t+=dt;Object.assign(a,{visible:h.t<9,action:h.t<2.2?'load':h.t<6?'wave':'idle',carry:h.t>=1.1,walking:false});if(h.t>=9){this.handover=null;if(who==='keeperM')hideScripted.delete('keeper');}continue;}
      const wanted=this.carrying&&(who==='keeperM')===(t?.type==='lighthouse');
      if(!wanted){a.visible=false;if(who==='keeperM'&&!this.handover)hideScripted.delete('keeper');continue;}
      const p=PLACES[t!.to],d=Math.hypot(me.x-p.x,me.z-p.z);
      if(d>260){a.visible=false;continue;}
      // Stand just off the hand-over spot, turned towards you as you come.
      const x=p.x+1.6,z=p.z+1.2;Object.assign(a,{visible:true,x,z,y:undefined,yaw:Math.atan2(me.x-x,me.z-z),action:d<35?'wave':'idle',walking:false,carry:false});
      if(who==='keeperM')hideScripted.add('keeper');
    }
  }

  private discover(){
    const now=performance.now();if(now-this.discoverT<700)return;this.discoverT=now;
    const me=travel.mode==='onFoot'?travel.walker:activeBoat()??race.flightPos(),found=save.get().missions.hubs;
    for(const h of MISSION_HUBS)if(!found.includes(h.id)&&Math.hypot(me.x-h.area.x,me.z-h.area.z)<h.area.r){
      save.update(s=>({missions:{...s.missions,hubs:[...s.missions.hubs,h.id]}}));this.sfx('raceFound');this.note('good','Mission hub discovered',h.name,4.5);}
  }

  /* --------------------------------------------------------- persistence */
  private persist(){const m=this.active;save.update(s=>({missions:{...s.missions,active:m&&!ENDED.includes(m.state)?{id:m.id,stage:m.stage,elapsed:Math.round(m.elapsed*10)/10}:null}}));}
  /** A job in hand survives a reload: cargo stays with you; a passenger is back on their jetty (you start in the aircraft). */
  private restore(){
    const a=save.get().missions.active;if(!a)return;const t=templateById(a.id);if(!t)return;
    const m=accept(a.id)!;m.elapsed=a.elapsed;m.state=a.stage===1&&t.type!=='passenger'?'returning':'in_progress';m.stage=t.type==='passenger'?0:a.stage;this.active=m;
    if(t.type==='passenger')this.pax={tid:t.id,phase:'waiting',t:0,from:{...jettySpots(JETTIES[t.from].dock).wait},said:[]};
    this.emit();
  }

  /* --------------------------------------------------------------- views */
  /** Where the job in hand wants you next (for the marker and the radar), with a label. */
  target(){
    const t=this.job(),m=this.active;if(!t||!m||ENDED.includes(m.state)||race.active)return null;
    if(t.type==='passenger'){if(this.pax?.phase==='boarding'||this.pax?.phase==='leaving')return null;
      const s=jettySpots(JETTIES[m.stage===0?t.from:t.to].dock);return {x:s.end.x,y:2,z:s.end.z,label:m.stage===0?'PASSENGER':'DROP OFF',name:JETTIES[m.stage===0?t.from:t.to].name};}
    const p=PLACES[m.stage===0?t.from:t.to];return {x:p.x,y:2.2,z:p.z,label:m.stage===0?'PICK UP':'DELIVER',name:p.name};
  }
  /** Cargo in hand right now (kind and who has it), or null. */
  cargo(){const t=this.job();return this.carrying?{kind:t!.cargo!,holder:this.holder()}:null;}
  /** For other explorers: the cargo kind (1..) and passenger (1..3) this explorer carries, 0 for none. */
  share(){const c=this.cargo(),t=this.job();return {k:c?CARGO_KINDS.indexOf(c.kind)+1:0,q:this.pax?.phase==='aboard'&&t?.npc?Number(t.npc.slice(3))+1:0};}
  conditions(){return LABEL[weather.type]??'Clear';}
  routeKm(t:Template){return routeLength(t);}
  debug={
    state:()=>({active:this.active,pax:this.pax&&{phase:this.pax.phase,t:this.pax.t},offers:this.offers.map(t=>t.id),panel:this.panel,cargo:this.cargo(),target:this.target(),records:save.get().missions}),
    /** Accept any job, on offer or not (QA). */
    force:(id:string)=>{const t=templateById(id);if(!t)return false;if(!this.offers.includes(t))this.offers=[...this.offers,t];return this.take(id);},
  };
}
export const missions=new MissionController();
