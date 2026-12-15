// The site's one audio system. React never owns audio nodes: components tell this manager what is
// happening (sound on/off, which screen, per-frame travel state), and it mixes music, vehicles,
// environment and interface sounds with smooth fades, ducking and mode crossfades.
import {createCore,getCore,glide,MIX,type Core} from './core';
import {Music} from './music';
import {AircraftAudio,BoatAudio} from './vehicles';
import {EnvironmentAudio,type Place} from './environment';
import {Sfx,type Surface} from './sfx';
import {EventAudio} from './events';
import {weather} from '../live/weather';
import {live as liveWorld} from '../live/world';
import {cargoPose,whalePose} from '../live/eventPoses';
import {shores,terrainHeight,buildings,fillers} from '../world/layout';
import {RUNWAYS} from '../aircraft/flight';
import {decks} from '../traversal/zones';
import {travel,type TravelMode} from '../traversal/traversal';

export type AudioFrame={
  dt:number;paused:boolean;panel:boolean;active:boolean;mode:TravelMode;night:number;
  flight:{throttle:number;speed:number;y:number;grounded:boolean;brake:number;surface:string};
  boat:{speed:number;throttle:number;boost:boolean}|null;
  listener:{x:number;y:number;z:number;yaw:number};actor:{x:number;z:number};
};
import {save} from '../save';
const readPref=()=>save.get().prefs.sound;
const writePref=(on:boolean)=>save.update(()=>({prefs:{sound:on}}));
const smooth=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

const LIGHTHOUSES=[...buildings.filter(b=>b.kind==='lighthouse'),...fillers.filter(f=>f.kind==='lcove')].map(b=>({x:b.x,z:b.z}));
class AudioManager{
  /** The visitor's choice (remembered). Sound actually starts at the first click or key press. */
  wanted=readPref();
  private on=false;private core:Core|null=null;private music:Music|null=null;private plane:AircraftAudio|null=null;private boat:BoatAudio|null=null;
  private env:EnvironmentAudio|null=null;private ev:EventAudio|null=null;private heard={strike:0,siren:0,blow:-1,whale:0};fx:Sfx|null=null;private scene=true;private acc=0;private place:Place={coast:0,dock:0,dockAngle:0,inland:0,onLand:false,overWater:true,airport:0,windy:0};
  private placeT=0;private suspendTimer=0;private duck=0;private lastMode:TravelMode='flying';private listener={x:0,z:0,yaw:0};
  paved:number[][]=[];

  /** Listen for the first gesture: browsers only allow audio to start from one. */
  private installed=false;
  install(){
    if(this.installed)return;this.installed=true; // the world can mount more than once (portfolio and back)
    const first=()=>{if(this.wanted&&!this.on)this.setEnabled(true,false);};
    window.addEventListener('pointerdown',first,{capture:true});window.addEventListener('keydown',first,{capture:true});
    document.addEventListener('visibilitychange',()=>{const c=getCore();if(!c||!this.on)return;if(document.hidden){this.music?.pause();void c.ctx.suspend();}else{void c.ctx.resume();this.music?.play();}});
    travel.sfx=(name,strength)=>this.sfx(name,strength);
  }
  private ensure(){
    if(this.core)return this.core;
    const c=createCore();this.core=c;this.music=new Music(c);this.plane=new AircraftAudio(c);this.boat=new BoatAudio(c);this.env=new EnvironmentAudio(c);this.ev=new EventAudio(c);this.fx=new Sfx(c);
    return c;
  }
  get enabled(){return this.on;}
  /** Turn all sound on or off (fades; never cuts). `remember` stores the choice for the next visit. */
  setEnabled(on:boolean,remember=true){
    if(remember){this.wanted=on;writePref(on);}
    if(on===this.on)return;this.on=on;
    if(on){const c=this.ensure();window.clearTimeout(this.suspendTimer);void c.ctx.resume().catch(()=>{});this.music!.play();
      glide(c.master.gain,1.55,c.ctx.currentTime,.5);this.music!.level(this.musicTarget(),this.music!.started?1:2.2);}
    else if(this.core){const c=this.core;glide(c.master.gain,0,c.ctx.currentTime,.25);
      this.suspendTimer=window.setTimeout(()=>{if(!this.on){this.music?.pause();void c.ctx.suspend();}},1400);}
  }
  /** The 3D world is on screen (false on the plain portfolio page: vehicles and ambience fade away, music stays). */
  setScene(on:boolean){this.scene=on;const c=this.core;if(!c)return;const t=c.ctx.currentTime;
    glide(c.groups.vehicles.gain,on?MIX.vehicles:0,t,.6);glide(c.groups.environment.gain,on?MIX.environment:0,t,.8);}
  private musicTarget(){return 1-.4*this.duck;}

  /** Called every rendered frame by the scene. Parameters are refreshed ~30 times a second. */
  frame(f:AudioFrame){
    if(!this.on||!this.core)return;this.acc+=f.dt;if(this.acc<1/30)return;const dt=this.acc;this.acc=0;
    const m=f.mode,live=f.active&&!f.paused;
    // Aircraft: pilot aboard = engine running (idle at zero throttle, on the ground or aloft); pilot away = engine off (winds down).
    const planeRun=!live?0:m==='flying'?1:0,fl=f.flight,air=!fl.grounded;
    this.plane!.update({running:planeRun,throttle:Math.abs(fl.throttle),speed:fl.speed,airbrake:air?fl.brake:0,grounded:m==='flying'&&fl.grounded,wheelBrake:air?0:fl.brake,grass:fl.surface==='grass',dt});
    const boatRun=!live?0:m==='boating'?1:m==='enteringBoat'?.5:m==='exitingBoat'?.25:0;
    this.boat!.update({running:boatRun,speed:f.boat?.speed??0,throttle:f.boat?.throttle??0,boost:!!f.boat?.boost,dt});
    // Where are we? (coast / dock / inland), refreshed a few times a second.
    this.listener={x:f.listener.x,z:f.listener.z,yaw:f.listener.yaw};
    this.placeT-=dt;if(this.placeT<=0){this.placeT=.3;this.place=this.locate(f.actor.x,f.actor.z,f.listener.yaw);}
    const onFoot=m==='onFoot'||m==='exitingPlane'||m==='enteringPlane',boating=m==='boating'||m==='enteringBoat'||m==='exitingBoat';
    this.env!.update({place:this.place,night:f.night,altitude:m==='flying'?Math.max(0,f.flight.y-9):onFoot?0:2,onFoot,boating,flying:m==='flying'&&!f.flight.grounded,
      quiet:f.paused?.5:f.panel?.35:0,boatSpeed:f.boat?.speed??0,dt,wx:{rain:weather.rain,wind:weather.wind,fog:weather.fog,storm:weather.storm,birds:weather.birds,waves:weather.waves}});
    // Thunder follows each shared lightning strike, later and softer the further away it was.
    if(weather.strikeId!==this.heard.strike){this.heard.strike=weather.strikeId;if(weather.storm>.3&&!f.paused)this.env!.thunder(1.1-weather.strikeDist*.65,.4+weather.strikeDist*3.4);}
    // World events.
    const e=liveWorld.event(),L=f.listener;
    this.ev!.cargo(e?.type==='cargo'&&!f.paused?(()=>{const p=cargoPose(e,e.elapsed);return Math.hypot(p.x-L.x,p.y-L.y,p.z-L.z);})():Infinity);
    if(e?.type==='beacon'&&e.id!==this.heard.siren&&e.elapsed<4){this.heard.siren=e.id;const lh=buildings.find(b=>b.kind==='lighthouse');
      if(lh)this.ev!.siren(Math.min(1,500/Math.max(150,Math.hypot(lh.x-L.x,lh.z-L.z))));}
    if(e?.type==='whale'){const w=whalePose(e,e.elapsed),key=Math.floor(e.elapsed/15);if(w.blow>.5&&(e.id!==this.heard.whale||key!==this.heard.blow)){this.heard.whale=e.id;this.heard.blow=key;
      this.ev!.blow(Math.min(1,160/Math.max(40,Math.hypot(w.x-L.x,w.z-L.z))));}}
    // Duck the music under a running engine; let it breathe back when walking or reading a panel.
    const loud=Math.max(this.plane!.loudness*(.55+.45*Math.min(1,f.flight.throttle)),this.boat!.loudness*(.5+.5*Math.min(1,Math.abs(f.boat?.speed??0)/18)));
    this.duck+=(loud-this.duck)*(1-Math.exp(-dt*1.5));
    this.music!.level(this.musicTarget()*(f.panel?1.1:1),1.4);
    this.lastMode=m;
  }
  private locate(x:number,z:number,yaw:number):Place{
    let best=Infinity,inside=false;
    for(const s of shores){const pts=s.points,isl=s.island;if(Math.abs(x-isl.x)>isl.rx*1.6+140||Math.abs(z-isl.z)>isl.rz*1.6+140)continue;
      let inPoly=false;for(let a=0,b=pts.length-1;a<pts.length;b=a++){const [ax,az]=pts[a],[bx,bz]=pts[b];
        if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inPoly=!inPoly;
        const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1))),ex=ax+dx*t-x,ez=az+dz*t-z;best=Math.min(best,ex*ex+ez*ez);}
      if(inPoly)inside=true;}
    const d=Math.sqrt(best);let dockD=Infinity,dockX=0,dockZ=0;
    for(const g of decks){const rx=x-g.sx,rz=z-g.sz,along=Math.max(0,Math.min(g.len,rx*g.dx+rz*g.dz)),px=g.sx+g.dx*along,pz=g.sz+g.dz*along,dd=Math.hypot(x-px,z-pz);if(dd<dockD){dockD=dd;dockX=px;dockZ=pz;}}
    const ang=Math.atan2(dockX-x,-(dockZ-z))-yaw;
    const air=Math.min(...RUNWAYS.map(r=>Math.hypot(x-r.x,z-r.z))),lh=Math.min(...LIGHTHOUSES.map(l=>Math.hypot(x-l.x,z-l.z)));
    return {coast:1-smooth(d,6,130),dock:1-smooth(dockD,2,16),dockAngle:Math.sin(ang),inland:inside?smooth(d,12,55):0,onLand:inside&&terrainHeight(x,z)>1,overWater:!inside,
      airport:inside?1-smooth(air,50,130):0,windy:1-smooth(lh,15,70)};
  }
  /** What the pilot is standing on, for footsteps. */
  private surface():Surface{
    const {x,z,y}=travel.pilot;
    if(y<2.2){for(const g of decks){const rx=x-g.sx,rz=z-g.sz,along=rx*g.dx+rz*g.dz,across=rx*g.dz-rz*g.dx;if(along>-1.5&&along<g.len+.5&&Math.abs(across)<g.width/2+.3)return 'wood';}return 'sand';}
    for(const r of this.paved)if(x>=r[0]&&x<=r[2]&&z>=r[1]&&z<=r[3])return 'stone';
    return terrainHeight(x,z)<4.6?'sand':'grass';
  }
  /** One-shot cues from the traversal layer and the interface. */
  sfx(name:string,strength=1){
    const fx=this.fx;if(!this.on||!fx)return;
    switch(name){
      case 'step':fx.step(this.surface(),strength);break;
      case 'land':fx.land(this.surface());break;
      case 'door':fx.latch();break;
      case 'thud':fx.bump(strength);break;
      case 'horn':fx.horn();break;
      case 'bell':fx.bell();break;
      case 'boardBoat':fx.boardBoat();break;
      case 'leaveBoat':fx.leaveBoat();break;
      case 'touchdown':fx.touchdown(strength);break;
      case 'rough':fx.bump(1);fx.touchdown(1.2);break;
      case 'impact':fx.impact();break;
      case 'discovery':fx.discovery();break;
      case 'panelOpen':fx.panelOpen();break;
      case 'panelClose':fx.panelClose();break;
      case 'night':fx.dayNight(true);break;
      case 'day':fx.dayNight(false);break;
      case 'raceBeep':fx.raceBeep();break;
      case 'raceGo':fx.raceGo();break;
      case 'raceGate':fx.raceGate();break;
      case 'raceLap':fx.raceLap();break;
      case 'raceFinish':fx.raceFinish();break;
      case 'racePB':fx.racePB();break;
      case 'raceMiss':fx.raceMiss();break;
      case 'raceStart':fx.raceStart();break;
      case 'raceFound':fx.discovery();break;
      case 'missionAccept':fx.missionAccept();break;
      case 'missionPickup':fx.missionPickup();break;
      case 'missionBoard':fx.missionBoard();break;
      case 'missionComplete':fx.missionComplete();break;
      case 'missionFail':fx.missionFail();break;
    }
  }
  /** Debug/QA: jump the music near its end to hear the loop handover. */
  seekMusic(sec:number){this.music?.seekToEnd(sec);}
  /** Debug/QA: hear one mix group alone (null restores the mix). */
  solo(g:string|null){const c=this.core;if(!c)return;for(const k of Object.keys(MIX) as (keyof typeof MIX)[])c.groups[k].gain.value=g===null||g===k?MIX[k]:0;}
  /** Debug/QA: how many music elements are playing (must never exceed 2, and 2 only during a handover). */
  debug(){return {on:this.on,wanted:this.wanted,state:this.core?.ctx.state,musicPlaying:this.music?.playingCount??0,musicTime:this.music?.currentTime??0,duck:this.duck,place:this.place};}
  /** Debug/QA: record the master output for a few seconds (returns a WAV as base64). */
  async record(seconds:number){
    const c=this.core;if(!c)return '';const proc=c.ctx.createScriptProcessor(4096,2,2),L:Float32Array[]=[],R:Float32Array[]=[];
    const tap=c.ctx.createGain();c.out.connect(tap);tap.connect(proc);proc.connect(c.ctx.destination);
    proc.onaudioprocess=e=>{L.push(new Float32Array(e.inputBuffer.getChannelData(0)));R.push(new Float32Array(e.inputBuffer.getChannelData(1)));e.outputBuffer.getChannelData(0).fill(0);e.outputBuffer.getChannelData(1).fill(0);};
    await new Promise(r=>setTimeout(r,seconds*1000));proc.disconnect();tap.disconnect();
    const n=L.reduce((a,b)=>a+b.length,0),sr=c.ctx.sampleRate,buf=new DataView(new ArrayBuffer(44+n*4));
    const w=(o:number,s:string)=>{for(let i=0;i<s.length;i++)buf.setUint8(o+i,s.charCodeAt(i));};
    w(0,'RIFF');buf.setUint32(4,36+n*4,true);w(8,'WAVE');w(12,'fmt ');buf.setUint32(16,16,true);buf.setUint16(20,1,true);buf.setUint16(22,2,true);buf.setUint32(24,sr,true);buf.setUint32(28,sr*4,true);buf.setUint16(32,4,true);buf.setUint16(34,16,true);w(36,'data');buf.setUint32(40,n*4,true);
    let o=44;for(let k=0;k<L.length;k++)for(let i=0;i<L[k].length;i++){buf.setInt16(o,Math.max(-1,Math.min(1,L[k][i]))*32767,true);buf.setInt16(o+2,Math.max(-1,Math.min(1,R[k][i]))*32767,true);o+=4;}
    const bytes=new Uint8Array(buf.buffer);let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);
  }
}
export const audio=new AudioManager();
