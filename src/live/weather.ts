// Weather, in one place. The shared schedule (live/world.ts) says which weather it is and how far a change has
// rolled in; this turns that into a handful of numbers every system reads (sky, fog, light, clouds, rain, sea,
// foliage, aircraft, boat, sound). Nothing else decides anything about the weather.
import {live} from './world';

type Params={cloud:number;grey:number;rain:number;fog:number;wind:number;waves:number;light:number;birds:number;storm:number};
/** What each kind of weather looks and feels like. Everything blends between these. */
export const WEATHER:Record<string,Params>={
  clear:   {cloud:.15,grey:0,  rain:0,  fog:0,  wind:.25,waves:1,   light:1,   birds:1,  storm:0},
  overcast:{cloud:.75,grey:.55,rain:0,  fog:.15,wind:.4, waves:1.15,light:.8,  birds:.7, storm:0},
  rain:    {cloud:.9, grey:.72,rain:.62,fog:.32,wind:.55,waves:1.35,light:.68, birds:.15,storm:0},
  fog:     {cloud:.5, grey:.42,rain:0,  fog:1,  wind:.12,waves:.85, light:.82, birds:.35,storm:0},
  windy:   {cloud:.45,grey:.14,rain:0,  fog:.05,wind:1,  waves:1.6, light:.97, birds:.6, storm:0},
  storm:   {cloud:1,  grey:1,  rain:1,  fog:.45,wind:1.25,waves:2.1,light:.45, birds:0,  storm:1},
};
export const LABEL:Record<string,string>={clear:'Clear',overcast:'Overcast',rain:'Light rain',fog:'Fog',windy:'Windy',storm:'Storm'};

const KEYS=Object.keys(WEATHER.clear) as (keyof Params)[];
const smooth=(x:number)=>x*x*(3-2*x);
const hash=(n:number)=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s);};

/** The live weather every system reads (mutated in place each frame, never React state). */
export const weather={
  ...WEATHER.clear,type:'clear',
  /** Wind as a horizontal vector in m/s (direction drifts slowly), and a 0..1 gust level. */
  windX:2,windZ:1,windSpeed:3,gust:.5,
  /** Lightning: 0..1 flash brightness right now, and the time (s) of the latest strike for thunder. */
  flash:0,strikeId:0,strikeDist:1,
  /** Turbulence strength felt by the aircraft (0 calm .. ~1 storm). */
  turbulence:0,
};
let ready=false;

/** Advance the weather to the shared clock. dt in seconds (real time). */
export function updateWeather(dt:number){
  live.tick();
  const w=live.weather(),a=WEATHER[w.prev]??WEATHER.clear,b=WEATHER[w.type]??WEATHER.clear,k=smooth(w.blend);
  // Ease toward the target as well, so a server correction (or joining a room) drifts rather than snaps.
  const ease=ready?1-Math.exp(-dt*.6):1;ready=true;
  for(const key of KEYS)weather[key]+=((a[key]+(b[key]-a[key])*k)-weather[key])*ease;
  weather.type=w.blend>.5?w.type:w.prev;
  // Wind: one shared vector, slowly veering, for clouds, foliage, rain, sea, aircraft and boat.
  const t=live.now()/1000,dir=.6+.7*Math.sin(t/97)+.3*Math.sin(t/41);
  weather.gust=.5+.3*Math.sin(t*.9)+.2*Math.sin(t*2.3+1.7);
  weather.windSpeed=weather.wind*12*(.8+.4*weather.gust);
  weather.windX=Math.cos(dir)*weather.windSpeed;weather.windZ=Math.sin(dir)*weather.windSpeed;
  weather.turbulence=Math.max(0,weather.wind-.55)*.9+weather.storm*.6;
  // Lightning: storms only. Strikes are a pure function of the shared clock, so everyone sees the same ones.
  const slot=Math.floor(t/3.5),h=hash(slot),at=slot*3.5+hash(slot+.5)*3,since=t-at;
  const strike=weather.storm>.3&&h<.32*weather.storm;
  weather.flash=strike&&since>=0&&since<.45?(since<.08?1:since<.16?.25:since<.24?.8:Math.max(0,1-(since-.24)/.2)*.5)*weather.storm:0;
  if(strike&&since>=0&&slot!==weather.strikeId){weather.strikeId=slot;weather.strikeDist=.3+.7*hash(slot+.25);}
}
