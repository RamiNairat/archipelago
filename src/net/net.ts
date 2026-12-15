// Multiplayer client. Connects only while the visitor is actually in the 3D world, sends this player's
// pose about ten times a second (less when nothing changes), keeps a short history of everyone else's
// poses and plays them back ~150 ms behind real time so remote movement is smooth.
// If the server can't be reached, nothing breaks: the world simply stays single-player.
import PartySocket from 'partysocket';
import {save} from '../save';
import {HOUSE_CALLSIGN,randomCallsign} from '../save/names.js';
import {live} from '../live/world';

export type Mode='plane'|'foot'|'boat';
/** One player's public state. Plane: p/r = pitch/bank. Foot: p = airborne. Boat: r = steer, s = which runabout.
 *  px/py/pz/ph: where their aircraft is parked while they are away from it. */
export type Pose={m:Mode;x:number;y:number;z:number;h:number;p:number;r:number;v:number;s?:number;px?:number;py?:number;pz?:number;ph?:number;
  /** Mission cargo carried (1..7, a kind from missions/defs.js) and passenger aboard (1..3). */
  k?:number;q?:number};
type Snap={t:number;pose:Pose};
export type Remote={id:string;callsign:string;color:string;snaps:Snap[];last:number;shown:Pose|null};

const params=typeof location!=='undefined'?new URLSearchParams(location.search):new URLSearchParams();
/** Server address (override with ?nethost=127.0.0.1:1999 for a local relay; ?net=off disables multiplayer). */
const HOST=params.get('nethost')??'rami-world.raminairatt.workers.dev';
const ENABLED=params.get('net')!=='off';
const START_ROOM=(params.get('room')??'world').replace(/[^a-z0-9-]/gi,'').slice(0,24)||'world';
const DELAY=150,SEND_EVERY=100,HEARTBEAT=2000,STALE=20000;

/** This explorer's callsign. Anyone who never picks one gets a friendly default (e.g. HERON-17) the first
 *  time it's needed, kept in their save. RN2028 in the save means "not chosen yet" (it's the house number). */
export function myCallsign(){const c=save.get().callsign;if(c!==HOUSE_CALLSIGN)return c;
  const mine=randomCallsign();save.update(()=>({callsign:mine}));return mine;}
const MODES=['plane','foot','boat'];
/** The server already cleans everything; this is a second line of defence against a bad deploy or a proxy. */
function validPose(p:unknown):p is Pose{if(!p||typeof p!=='object')return false;const o=p as Record<string,unknown>;
  return MODES.includes(o.m as string)&&['x','y','z','h','p','r','v'].every(k=>typeof o[k]==='number'&&Number.isFinite(o[k] as number));}
const lerpAngle=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

class Net{
  remotes=new Map<string,Remote>();
  private sock:PartySocket|null=null;private room=START_ROOM;private active=false;
  /** This connection's id on the server (empty until welcomed). */
  id='';
  private lastSent=0;private lastPose:Pose|null=null;private listeners=new Set<()=>void>();private count=0;
  status:'off'|'connecting'|'online'|'offline'='off';
  /** Race messages from the relay (lobbies, standings, verification), handed to the race controller. */
  onRace:((m:Record<string,unknown>)=>void)|null=null;
  private sentAs='';private helloing=false;
  constructor(){
    // Debug forcing goes through the relay in dev-… rooms, so everyone in the room sees it.
    live.sendForce=f=>{if(this.status!=='online'||!this.room.startsWith('dev')||!this.sock)return false;this.sock.send(JSON.stringify({t:'force',...f}));return true;};
    // Changing callsign or colour in the settings panel re-introduces us, so everyone sees it right away.
    save.subscribe(s=>{if(this.status==='online'&&this.sentAs!==`${s.callsign}|${s.planeColor}`)this.hello();});
  }
  private hello(){if(this.helloing)return;this.helloing=true;const callsign=myCallsign();this.helloing=false;const color=save.get().planeColor;this.sentAs=`${callsign}|${color}`;this.sock?.send(JSON.stringify({t:'hello',callsign,color}));}

  /** Call with true while the visitor is in the 3D world (and false on the portfolio page / boarding screen). */
  setActive(on:boolean){
    if(!ENABLED||on===this.active)return;this.active=on;
    if(on)this.connect();else this.disconnect();
  }
  private connect(){
    this.status='connecting';this.emit();
    const sock=new PartySocket({host:HOST,party:'world',room:this.room,maxEnqueuedMessages:0,maxRetries:Infinity,minReconnectionDelay:1500,maxReconnectionDelay:20000} as ConstructorParameters<typeof PartySocket>[0]);
    this.sock=sock;
    sock.addEventListener('open',()=>{this.status='online';this.hello();this.lastPose=null;this.emit();});
    sock.addEventListener('close',()=>{if(this.sock!==sock)return;this.onRace?.({a:'offline'});this.status=this.active?'offline':'off';this.remotes.clear();this.emit();});
    sock.addEventListener('message',e=>this.receive(typeof e.data==='string'?e.data:''));
  }
  private disconnect(){const s=this.sock;this.sock=null;s?.close();this.remotes.clear();this.status='off';this.emit();}
  private receive(raw:string){
    let m:{t:string;[k:string]:unknown};try{m=JSON.parse(raw);}catch{return;}
    const now=performance.now();
    switch(m.t){
      case 'world':if(typeof m.now==='number')live.fromServer(m.sky,m.now);break;
      case 'race':this.onRace?.(m);break;
      case 'welcome':{this.id=String(m.id);this.onRace?.({a:'all',races:Array.isArray(m.races)?m.races:[]});if(typeof m.room==='string')this.room=m.room;if(typeof m.now==='number')live.fromServer(m.sky,m.now);
        // Reconcile rather than rebuild: a re-welcome (after we rename) must not re-create everyone's models.
        const list=Array.isArray(m.players)?m.players as {id:string;callsign:string;color:string;pose:Pose|null}[]:[],ids=new Set(list.map(p=>String(p.id)));
        for(const id of [...this.remotes.keys()])if(!ids.has(id))this.remotes.delete(id);
        for(const p of list){const r=this.add(String(p.id),String(p.callsign),String(p.color));if(!r.snaps.length&&validPose(p.pose))r.snaps.push({t:now,pose:p.pose});}
        this.emit();break;}
      case 'join':this.add(String(m.id),String(m.callsign),String(m.color));this.emit();break; // also a rename/recolour
      case 'leave':this.remotes.delete(String(m.id));this.emit();break;
      case 'pose':{const r=this.remotes.get(String(m.id));if(!r||!validPose(m.pose))return;r.snaps.push({t:now,pose:m.pose as Pose});r.last=now;if(r.snaps.length>12)r.snaps.shift();break;}
      case 'full':{this.room=String(m.next).replace(/[^a-z0-9-]/gi,'').slice(0,24)||'world-2';this.sock?.updateProperties({room:this.room});this.sock?.reconnect();break;}
    }
  }
  private add(id:string,callsign:string,color:string){
    const c=/^#[0-9a-f]{6}$/i.test(color)?color.toLowerCase():'#e0804f',cs=callsign.slice(0,12)||'GUEST';let r=this.remotes.get(id);
    if(!r){r={id,callsign:cs,color:c,snaps:[],last:performance.now(),shown:null};this.remotes.set(id,r);}else{r.callsign=cs;r.color=c;}
    return r;}

  /** Called every frame with this player's pose; sends at most 10/s, and only a heartbeat when idle. */
  send(pose:Pose|null){
    if(!this.sock||this.status!=='online'||!pose)return;const now=performance.now();
    if(now-this.lastSent<SEND_EVERY)return;
    const l=this.lastPose,moved=!l||l.m!==pose.m||Math.abs(l.x-pose.x)>.05||Math.abs(l.y-pose.y)>.05||Math.abs(l.z-pose.z)>.05||Math.abs(l.h-pose.h)>.01||Math.abs(l.r-pose.r)>.01||Math.abs(l.p-pose.p)>.01;
    if(!moved&&now-this.lastSent<HEARTBEAT)return;
    this.lastSent=now;this.lastPose=pose;this.sock.send(JSON.stringify({t:'pose',pose}));
  }
  /** Each remote's pose, interpolated ~150 ms in the past. Players silent for 20 s are hidden. */
  sample(){
    const now=performance.now(),at=now-DELAY;
    for(const r of this.remotes.values()){
      const sn=r.snaps;if(!sn.length||now-r.last>STALE){r.shown=null;continue;}
      let i=sn.length-1;while(i>0&&sn[i-1].t>at)i--;
      const b=sn[i],a=sn[i-1];
      if(!a||b.t<=at||b.pose.m!==a.pose.m||b.t-a.t>1000){r.shown=b.pose;continue;}
      const t=Math.min(1,Math.max(0,(at-a.t)/(b.t-a.t))),A=a.pose,B=b.pose;
      r.shown={...B,x:A.x+(B.x-A.x)*t,y:A.y+(B.y-A.y)*t,z:A.z+(B.z-A.z)*t,h:lerpAngle(A.h,B.h,t),p:A.p+(B.p-A.p)*t,r:A.r+(B.r-A.r)*t,v:A.v+(B.v-A.v)*t};
    }
    return this.remotes;
  }
  /** Explorers in the world right now, including you (when connected), or the count peeked before take-off. */
  get online(){return this.status==='online'?this.remotes.size+1:this.status==='off'?this.peeked:0;}
  private peeked=0;private peekedAt=-1e9;
  /** Before take-off: ask the server how many are flying (one small GET; silent on any failure). */
  peek(){
    if(!ENABLED||this.status!=='off'||performance.now()-this.peekedAt<30000)return;this.peekedAt=performance.now();
    const proto=/^(localhost|127\.|\[::1\])/.test(HOST)?'http':'https',ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),4000);
    fetch(`${proto}://${HOST}/parties/world/${this.room}`,{signal:ctl.signal}).then(r=>r.ok?r.json():null).then((j:{players?:unknown;sky?:unknown;now?:unknown}|null)=>{
      // Others are flying: show their weather on the boarding screen too.
      if(j?.sky&&typeof j.now==='number')live.fromServer(j.sky,j.now);
      const n=typeof j?.players==='number'?Math.max(0,Math.min(999,Math.floor(j.players))):0;if(n!==this.peeked){this.peeked=n;this.emit();}}).catch(()=>{}).finally(()=>clearTimeout(timer));
  }
  /** Send a race message (join, ready, leave, solo, cp). False when offline. */
  sendRace(m:Record<string,unknown>){if(!this.sock||this.status!=='online')return false;this.sock.send(JSON.stringify({t:'race',...m}));return true;}
  /** The global leaderboard for a course (null when it can't be reached). */
  async board(course:string):Promise<{callsign:string;color:string;t:number;date:string}[]|null>{
    if(!ENABLED)return null;const proto=/^(localhost|127\.|\[::1\])/.test(HOST)?'http':'https',ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5000);
    try{const r=await fetch(`${proto}://${HOST}/parties/world/${this.room}?board=${encodeURIComponent(course)}`,{signal:ctl.signal});if(!r.ok)return null;const j=await r.json();
      return Array.isArray(j?.board)?j.board.filter((e:Record<string,unknown>)=>typeof e?.callsign==='string'&&typeof e.t==='number').slice(0,20):null;}catch{return null;}finally{clearTimeout(timer);}
  }
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
  snapshot=()=>this.count;
  /** Bumped on every join, leave or status change, so React re-renders even if a leave and a join cancel out. */
  private emit(){this.count++;this.listeners.forEach(f=>f());}
}
export const net=new Net();
