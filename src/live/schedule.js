// The shared world schedule: weather and rare world events. Pure and deterministic, so the relay
// (party/index.ts, authoritative for a room) and the browser (single-player fallback) run the exact same
// rules. Everything is plain JSON with times in milliseconds of the server clock, so a late joiner simply
// receives the current state and works out how far into a transition or event everyone else is.

/* ------------------------------------------------------------------ random */
/** mulberry32 over a state kept *in* the sky object, so the schedule survives being sent over the wire. */
function rand(sky){let a=(sky.r=(sky.r+0x6D2B79F5)|0);a=Math.imul(a^(a>>>15),1|a);a=(a+Math.imul(a^(a>>>7),61|a))^a;return ((a^(a>>>14))>>>0)/4294967296;}
const between=(sky,lo,hi)=>lo+(hi-lo)*rand(sky);
function pick(sky,weights){const total=Object.values(weights).reduce((a,b)=>a+b,0);let x=rand(sky)*total;for(const [k,w] of Object.entries(weights)){x-=w;if(x<=0)return k;}return Object.keys(weights)[0];}
const MIN=60_000;

/* ----------------------------------------------------------------- weather */
// Mostly clear and mild; rain only arrives through overcast; fog and wind come and go; storms are an event.
export const WEATHER_TYPES=['clear','overcast','rain','fog','windy','storm'];
const NEXT={
  clear:{clear:.3,overcast:.32,windy:.2,fog:.18},
  overcast:{rain:.42,clear:.38,fog:.1,windy:.1},
  rain:{overcast:.6,clear:.4},
  fog:{clear:.7,overcast:.3},
  windy:{clear:.62,overcast:.38},
  storm:{overcast:1},
};
const STAY={clear:[4,9],overcast:[3,6],rain:[2,4],fog:[2,4],windy:[2,5],storm:[3,4]};
/** Seconds a change of weather takes to roll in. */
export const WEATHER_BLEND=24;

/* ------------------------------------------------------------------ events */
// Offshore spots for the whale, each named for the toast ("Whale sighting near …").
export const WHALE_SPOTS=[
  {name:'the sandbar',x:370,z:60},{name:'the shipwreck shoals',x:130,z:-660},{name:'Lighthouse Point',x:-500,z:-40},
  {name:'the reef',x:170,z:-300},{name:'home base',x:40,z:180},
];
export const EVENTS={
  cargo:{dur:80_000,weight:34,title:'Cargo flight overhead',hint:'A big one is crossing the islands'},
  whale:{dur:75_000,weight:30,title:'Whale sighting',hint:''},
  beacon:{dur:90_000,weight:14,title:'Lighthouse emergency beacon',hint:'The lighthouse is flashing red'},
  aurora:{dur:240_000,weight:11,title:'Aurora visible tonight',hint:''},
  storm:{dur:210_000,weight:11,title:'Storm rolling in',hint:'Hold on tight'},
};
function eventParams(sky,type){
  if(type==='cargo')return {a:between(sky,0,Math.PI*2),alt:Math.round(between(sky,150,190)),off:Math.round(between(sky,-160,160))};
  if(type==='whale')return {spot:Math.floor(rand(sky)*WHALE_SPOTS.length),h:between(sky,0,Math.PI*2)};
  if(type==='aurora')return {hue:between(sky,0,1)};
  return {};
}
function makeEvent(sky,type,start){sky.seq=(sky.seq??0)+1;return {id:sky.seq,type,start,dur:EVENTS[type].dur,p:eventParams(sky,type)};}

/* -------------------------------------------------------------------- sky */
/** A fresh schedule: clear skies, the first event a few minutes out. */
export function createSky(now,seed=(now*2654435761)>>>0){
  const sky={v:1,r:seed|0,seq:0,weather:{prev:'clear',type:'clear',since:now-WEATHER_BLEND*1000,until:0},event:null,nextEventAt:0};
  sky.weather.until=now+between(sky,...STAY.clear)*MIN;
  sky.nextEventAt=now+between(sky,3,9)*MIN;
  return sky;
}
/**
 * Move the schedule forward to `now` (mutates; returns true when anything changed, so the relay knows to
 * broadcast). Long idle gaps (a room that slept) just start over.
 */
export function advanceSky(sky,now){
  let changed=false;
  if(now-sky.weather.until>6*60*MIN){Object.assign(sky,createSky(now,sky.r));return true;}
  // Strictly in time order, one transition at a time, so the random draws happen in the same order no matter
  // how often (or how late) anyone calls this: the relay and every browser end up with the same sky.
  for(let guard=0;guard<200;guard++){
    const endAt=sky.event?sky.event.start+sky.event.dur:Infinity,startAt=sky.event?Infinity:sky.nextEventAt,wAt=sky.weather.until;
    const at=Math.min(endAt,startAt,wAt);if(at>now)break;changed=true;
    if(at===endAt){
      // A storm hands back to the regular weather (overcast while it clears).
      if(sky.event.type==='storm')sky.weather={prev:'storm',type:'overcast',since:at,until:at+between(sky,...STAY.overcast)*MIN};
      sky.nextEventAt=at+between(sky,8,20)*MIN;sky.event=null;
    }else if(at===startAt){
      const type=pick(sky,Object.fromEntries(Object.entries(EVENTS).map(([k,v])=>[k,v.weight])));
      sky.event=makeEvent(sky,type,at);
      if(type==='storm')sky.weather={prev:sky.weather.type,type:'storm',since:at,until:at+sky.event.dur+1};
    }else{
      const type=pick(sky,NEXT[sky.weather.type]);sky.weather={prev:sky.weather.type,type,since:at,until:at+between(sky,...STAY[type])*MIN};
    }
  }
  return changed;
}
/** Debug / dev rooms: change the weather now, or start an event now.
 * @param {{weather?:string,event?:string}} f */
export function forceSky(sky,now,f){const {weather,event}=f;
  if(weather&&WEATHER_TYPES.includes(weather)){sky.weather={prev:currentWeather(sky,now).type,type:weather,since:now,until:now+5*MIN};
    if(sky.event?.type==='storm'&&weather!=='storm')sky.event=null;}
  if(event&&EVENTS[event]){sky.event=makeEvent(sky,event,now);
    if(event==='storm')sky.weather={prev:currentWeather(sky,now).type,type:'storm',since:now,until:now+sky.event.dur+1};}
  return sky;
}
/** The weather in effect at `now`: { prev, type, since } (blend prev → type over WEATHER_BLEND seconds). */
export function currentWeather(sky,now){return {prev:sky.weather.prev,type:sky.weather.type,since:sky.weather.since,blend:Math.min(1,Math.max(0,(now-sky.weather.since)/(WEATHER_BLEND*1000)))};}
/** The event running at `now` (with 0..1 progress), or null. */
export function currentEvent(sky,now){const e=sky.event;if(!e||now<e.start||now>=e.start+e.dur)return null;return {...e,t:(now-e.start)/e.dur,elapsed:(now-e.start)/1000};}
/** Validate a sky that came over the network (never trust the wire). */
export function cleanSky(o){
  if(!o||typeof o!=='object'||!o.weather||!WEATHER_TYPES.includes(o.weather.type)||!WEATHER_TYPES.includes(o.weather.prev))return null;
  const num=v=>typeof v==='number'&&Number.isFinite(v);
  if(![o.r,o.weather.since,o.weather.until,o.nextEventAt].every(num))return null;
  let event=null;if(o.event&&EVENTS[o.event.type]&&num(o.event.start)&&num(o.event.dur)&&num(o.event.id))event={id:o.event.id,type:o.event.type,start:o.event.start,dur:Math.min(o.event.dur,600_000),p:o.event.p&&typeof o.event.p==='object'?o.event.p:{}};
  return {v:1,r:o.r|0,seq:num(o.seq)?o.seq:0,weather:{prev:o.weather.prev,type:o.weather.type,since:o.weather.since,until:o.weather.until},event,nextEventAt:o.nextEventAt};
}
