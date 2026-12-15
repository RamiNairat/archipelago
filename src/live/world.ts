// The client side of the shared world schedule. When connected, the relay's sky is the truth (and the
// server clock, via an offset); between messages, and whenever we are alone or offline, the very same pure
// rules (schedule.js) move it forward locally, so nothing ever waits on the network to happen on time.
import {createSky,advanceSky,currentWeather,currentEvent,forceSky,cleanSky,EVENTS,WHALE_SPOTS} from './schedule.js';
import {DEBUG} from '../config';

export type Sky=ReturnType<typeof createSky>;
export type LiveEvent={id:number;type:keyof typeof EVENTS;start:number;dur:number;p:Record<string,number>;t:number;elapsed:number};
type Listener=(kind:'event'|'weather',detail:{type:string;event?:LiveEvent})=>void;

class LiveWorld{
  sky:Sky;offset=0;source:'local'|'server'='local';
  private listeners=new Set<Listener>();private lastEvent=0;private lastWeather='';
  /** Set by the network layer: sends a force request to a dev room. */
  sendForce:((f:{weather?:string;event?:string})=>boolean)|null=null;
  constructor(){this.sky=createSky(Date.now());this.lastWeather=this.sky.weather.type;}
  /** Server-synchronised milliseconds. */
  now(){return Date.now()+this.offset;}
  /** A sky (and the server's clock) from the relay. */
  fromServer(raw:unknown,serverNow:number){
    const sky=cleanSky(raw);if(!sky||!Number.isFinite(serverNow))return;
    // Network delay is tens of ms; the world's clocks only need to agree to well under a second.
    this.offset=serverNow-Date.now();this.sky=sky as Sky;this.source='server';this.tick();
  }
  /** Called every frame (cheap): move the schedule forward and announce what started. */
  tick(){
    const now=this.now();advanceSky(this.sky,now);
    const e=this.event(),w=this.weather();
    if(e&&e.id!==this.lastEvent){this.lastEvent=e.id;
      // A late joiner still hears about an event in progress, but not one that's nearly over.
      if(e.t<.85)this.listeners.forEach(l=>l('event',{type:e.type,event:e}));}
    if(w.type!==this.lastWeather){this.lastWeather=w.type;this.listeners.forEach(l=>l('weather',{type:w.type}));}
  }
  weather(){return currentWeather(this.sky,this.now());}
  event():LiveEvent|null{return currentEvent(this.sky,this.now()) as LiveEvent|null;}
  subscribe(fn:Listener){this.listeners.add(fn);return()=>{this.listeners.delete(fn);};}
  /** Debug: force weather or start an event (shared through a dev-… room when connected, local otherwise). */
  force(f:{weather?:string;event?:string}){if(this.sendForce?.(f))return;forceSky(this.sky,this.now(),f);this.tick();}
}
export const live=new LiveWorld();
export {EVENTS,WHALE_SPOTS};
if(DEBUG&&typeof window!=='undefined')Object.assign(window,{__live:live});
