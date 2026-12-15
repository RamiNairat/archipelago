// Mini missions: pure data and rules (no three.js, no browser), shared by the game and the node tests.
// A mission is a template (who asks, what, from where to where, which vehicle suits it, when it's offered)
// turned into a short list of objectives. Places are real spots in the world (checked by tests/missions.test.mjs:
// open ground you can walk to, a dock nearby, a grass strip that a careful landing can stop on).
import {docks} from '../traversal/zones.js';

/* ----------------------------------------------------------------- places */
// Walkable spots where things are picked up and handed over. `dock` is the nearest pier (boats), `strip` the
// island's grass strip or runway (aircraft). Coordinates were found by scanning the layout for open ground.
/** @type {Record<string,{name:string,short:string,island:string,x:number,z:number,dock:string,strip:string}>} */
export const PLACES={
  dispatch:{name:'Airport cargo desk',short:'Airport',island:'about',x:52,z:4,dock:'marina',strip:'home'},
  marina:{name:'Marina shed',short:'Home marina',island:'about',x:-46,z:79,dock:'marina',strip:'home'},
  university:{name:'University boathouse',short:'University',island:'education',x:-101,z:-252,dock:'university',strip:'education'},
  hangar:{name:'Engineering workshop',short:'Engineering hangar',island:'skills',x:293,z:-110,dock:'workshop',strip:'skills'},
  career:{name:'Harbour pier',short:'Career coast',island:'experience',x:345,z:262,dock:'harbour',strip:'experience'},
  projects:{name:'Project pier',short:'Project airspace',island:'projects',x:-101,z:410,dock:'projects',strip:'projects'},
  lighthouse:{name:'Keeper’s cottage',short:'Lighthouse point',island:'contact',x:-358,z:16,dock:'landing',strip:'contact'},
};
// Passengers wait on these jetties and are dropped at these piers (boats only).
/** @type {Record<string,{name:string,dock:string}>} */
export const JETTIES={
  quiet:{name:'Quiet cove jetty',dock:'quiet'},sandbar:{name:'Sandbar jetty',dock:'sandbar'},cove:{name:'Lighthouse Cove jetty',dock:'cove'},
  marina:{name:'Home marina',dock:'marina'},harbour:{name:'Harbour pier',dock:'harbour'},projects:{name:'Project pier',dock:'projects'},
};
/** Grass strips (and the home runway) a careful pilot can land on: centre, heading (deg, either way works) and length (m). */
/** @type {Record<string,{name:string,x:number,z:number,heading:number,len:number,paved?:boolean}>} */
export const STRIPS={
  home:{name:'Home base runway',x:0,z:0,heading:0,len:150,paved:true},
  education:{name:'University grass strip',x:-110,z:-301,heading:15,len:84},
  skills:{name:'Hangar grass strip',x:349,z:-181,heading:0,len:86},
  experience:{name:'Career coast grass strip',x:262,z:266,heading:95,len:120},
  projects:{name:'Project grass strip',x:-91,z:380,heading:80,len:90},
  contact:{name:'Lighthouse grass strip',x:-319,z:-24,heading:80,len:98}, // approach from the east (the lighthouse and the mast guard the west)
};
const dockById=id=>docks.find(d=>d.id===id);
/** Where a passenger stands on a jetty (near the end, mid-deck) and where they walk to once ashore. */
export function jettySpots(dockId){const d=dockById(dockId);if(!d)throw new Error(`no dock ${dockId}`);const at=(along,y=1.5)=>({x:d.sx+d.dx*along,z:d.sz+d.dz*along,y});
  return {wait:at(d.len-3),edge:at(d.len-4.5),shore:{x:d.sx-d.dx*5,z:d.sz-d.dz*5},end:{x:d.ex,z:d.ez},dock:d};}

/* ------------------------------------------------------------------ hubs */
export {MISSION_HUBS,MISSION_PROPS} from './hubs.js';

/* ----------------------------------------------------------------- cargo */
/** @type {Record<string,{name:string,color:string,size:number[]}>} */
export const CARGO={
  box:{name:'Parcel',color:'#c89a62',size:[.62,.46,.5]},
  crate:{name:'Supply crate',color:'#9a6b40',size:[.8,.55,.6]},
  case:{name:'Equipment case',color:'#d9733f',size:[.8,.32,.5]},
  sack:{name:'Mail sack',color:'#b9ad8a',size:[.55,.6,.45]},
  lamp:{name:'Lamp case',color:'#eeeae0',size:[.6,.62,.6]},
  battery:{name:'Battery',color:'#e6b03a',size:[.6,.42,.42]},
  radio:{name:'Radio parts',color:'#4f6a72',size:[.62,.36,.44]},
};
export const CARGO_KINDS=Object.keys(CARGO);

/* ------------------------------------------------------------- templates */
// type: delivery | passenger | lighthouse. vehicle: what suits it ('plane' | 'boat' | 'any'). when: conditions to be
// offered (weather list, night, an event). tags: fragile (a crash landing ends it), urgent (a real time limit).
// target: an optional time to beat (FAST DELIVERY), never a fail.
/** @typedef {{id:string,type:'delivery'|'passenger'|'lighthouse',title:string,hub:string,giver:string,line:string,from:string,to:string,cargo?:string,npc?:string,vehicle:'plane'|'boat'|'any',difficulty:'easy'|'medium'|'hard',target?:number,limit?:number,tags?:string[],when?:{weather?:string[],night?:boolean,event?:string}}} Template */
/** @type {Template[]} */
export const TEMPLATES=[
  /* package delivery */
  {id:'uni-packs',type:'delivery',title:'Course packs for the University',hub:'dispatch',giver:'Courier',line:'These course packs were due yesterday. Can you get them to the boathouse?',
    from:'dispatch',to:'university',cargo:'box',vehicle:'plane',difficulty:'easy',target:150},
  {id:'hangar-prop',type:'delivery',title:'Spare propeller for the airport',hub:'dispatch',giver:'Mechanic',line:'Spare prop’s ready at the workshop. The airport has been asking all week.',
    from:'hangar',to:'dispatch',cargo:'case',vehicle:'plane',difficulty:'medium',target:190},
  {id:'prototype',type:'delivery',title:'Prototype for Career coast',hub:'dispatch',giver:'Courier',line:'One prototype, very fragile, very late. Gentle on the landing, please.',
    from:'projects',to:'career',cargo:'case',vehicle:'any',difficulty:'medium',target:220,tags:['fragile']},
  {id:'letters',type:'delivery',title:'Letters from campus',hub:'marina',giver:'Dock hand',line:'A sack of letters from the University for the Project pier. No rush.',
    from:'university',to:'projects',cargo:'sack',vehicle:'boat',difficulty:'medium',target:240},
  {id:'cargo-overflow',type:'delivery',title:'Off the cargo flight',hub:'dispatch',giver:'Courier',line:'The cargo flight dropped more than we can shift. This one’s for the hangar.',
    from:'dispatch',to:'hangar',cargo:'crate',vehicle:'plane',difficulty:'easy',target:150,when:{event:'cargo'}},
  /* passengers (boat) */
  {id:'pax-quiet',type:'passenger',title:'A ride back to the marina',hub:'marina',giver:'Nora',npc:'pax0',line:'Engine quit on me again. Mind taking me back to the marina?',
    from:'quiet',to:'marina',vehicle:'boat',difficulty:'easy',target:110},
  {id:'pax-sandbar',type:'passenger',title:'Tourist boat ride',hub:'marina',giver:'Theo',npc:'pax1',line:'Is this the boat to Career coast? I’ve got a meeting at the harbour.',
    from:'sandbar',to:'harbour',vehicle:'boat',difficulty:'easy',target:100,when:{weather:['clear','overcast','windy']}},
  {id:'pax-cove',type:'passenger',title:'Birdwatcher at Lighthouse Cove',hub:'marina',giver:'Ines',npc:'pax2',line:'Seen every puffin on this rock. Could you drop me at the Project pier?',
    from:'cove',to:'projects',vehicle:'boat',difficulty:'medium',target:120},
  /* lighthouse supply runs */
  {id:'lh-groceries',type:'lighthouse',title:'Lighthouse Supply Run',hub:'marina',giver:'Dock hand',line:'The keeper’s pantry is looking thin. This crate goes up to the cottage.',
    from:'marina',to:'lighthouse',cargo:'crate',vehicle:'boat',difficulty:'easy',target:200},
  {id:'lh-lamp',type:'lighthouse',title:'Replacement lamp',hub:'dispatch',giver:'Keeper',line:'Storm knocked out our spare lamp. We need a replacement, in one piece.',
    from:'dispatch',to:'lighthouse',cargo:'lamp',vehicle:'any',difficulty:'medium',target:200,tags:['fragile']},
  {id:'lh-battery',type:'lighthouse',title:'Emergency battery',hub:'dispatch',giver:'Keeper',line:'Beacon’s on backup power. Get a battery out to us before it dies.',
    from:'dispatch',to:'lighthouse',cargo:'battery',vehicle:'any',difficulty:'hard',limit:300,tags:['urgent'],when:{weather:['storm'],event:'beacon'}},
  {id:'lh-radio',type:'lighthouse',title:'Night supply run: radio parts',hub:'dispatch',giver:'Keeper',line:'Radio’s crackling. The parts are at the hangar, if you don’t mind a night flight.',
    from:'hangar',to:'lighthouse',cargo:'radio',vehicle:'plane',difficulty:'medium',target:220,when:{night:true}},
];
export const templateById=id=>TEMPLATES.find(t=>t.id===id)??null;
export const TYPE_LABEL={delivery:'Package delivery',passenger:'Passenger',lighthouse:'Lighthouse supply'};

/** Where an objective happens, as a point: a place, or for passengers a jetty (wait spot / pier end). */
export function pointOf(key,type,role){
  if(type==='passenger'){const j=JETTIES[key],s=jettySpots(j.dock);return role==='pickup'?{...s.wait,name:j.name}:{...s.end,y:1.5,name:j.name};}
  const p=PLACES[key];return {x:p.x,z:p.z,y:0,name:p.name};
}
/** Straight-line length of a job (m), for the panel ("about 1.2 km"). */
export function routeLength(t){const a=pointOf(t.from,t.type,'pickup'),b=pointOf(t.to,t.type,'drop');return Math.hypot(b.x-a.x,b.z-a.z);}

/* ---------------------------------------------------------------- offers */
/** Can this template be offered right now? `c`: {weather, night (0..1), event (type or null)}. */
export function eligible(t,c){
  const w=t.when;if(!w)return true;
  const byWeather=w.weather?w.weather.includes(c.weather):null,byEvent=w.event?c.event===w.event:null,byNight=w.night?c.night>.5:null;
  // Several conditions on one job are alternatives (the emergency battery: a storm OR the beacon event).
  if(w.weather&&w.event)return !!(byWeather||byEvent);
  return [byWeather,byEvent,byNight].every(v=>v!==false);
}
const OFFER_PERIOD=240; // seconds: the board turns over every few minutes
function mulberry(seed){let a=seed|0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
/**
 * The jobs on offer at time `now` (seconds of the shared clock): 3 or 4, chosen from what the weather, the hour and
 * any world event allow. Deterministic, so everyone in a room sees the same jobs (missions themselves are local).
 * Conditional jobs (a storm battery, a night run, the cargo flight's overflow) always make the list when they apply.
 * @param {{weather:string,night:number,event:string|null}} c @param {string|null} [exclude] the job already accepted
 */
export function offersAt(now,c,exclude=null){
  const slot=Math.floor(now/OFFER_PERIOD),rand=mulberry(slot*2654435761);
  const pool=TEMPLATES.filter(t=>t.id!==exclude&&eligible(t,c));
  const special=pool.filter(t=>t.when),rest=pool.filter(t=>!t.when);
  for(let i=rest.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]];}
  const want=3+(rand()<.5?1:0),out=[];
  // Never two jobs waiting at the same spot (one parcel, one passenger per jetty), and keep a mix.
  const spot=t=>`${t.from}:${t.type==='passenger'}`,add=t=>{if(t&&!out.includes(t)&&!out.some(o=>spot(o)===spot(t)))out.push(t);};
  special.forEach(add);
  const pax=rest.find(t=>t.type==='passenger'),cargo=rest.find(t=>t.type!=='passenger'&&!out.some(o=>spot(o)===spot(t)));
  for(const t of [pax,cargo,...rest])if(out.length<want)add(t);
  return {slot,next:(slot+1)*OFFER_PERIOD,offers:out.slice(0,Math.max(want,special.length))};
}
export {OFFER_PERIOD};
