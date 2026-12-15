// Racing records kept in the local save: personal bests per course, open-weather bests, discovered courses,
// lightweight stats and a handful of achievements. Pure: the save sanitises through here and the game applies a
// finished run through `applyResult`, which says what changed (new best, achievements) for the results screen.
import {COURSES} from './courses.js';

/** A few tasteful achievements. `test` sees the finished result and the records after it was applied. */
export const ACHIEVEMENTS=[
  {id:'first-flight',title:'First flight',text:'Finish your first air race.',test:r=>r.vehicle==='plane'},
  {id:'captain',title:'Captain',text:'Finish your first boat race.',test:r=>r.vehicle==='boat'},
  {id:'clean-run',title:'Clean run',text:'Finish a race without missing a single gate.',test:r=>r.misses===0},
  {id:'night-owl',title:'Night owl',text:'Finish a race at night.',test:r=>r.night},
  {id:'storm-chaser',title:'Storm chaser',text:'Finish a race in a storm, with the weather on.',test:r=>r.weather==='storm'&&r.mode==='open'},
  {id:'photo-finish',title:'Photo finish',text:'Win a multiplayer race by less than half a second.',test:r=>!!r.mp&&r.mp.place===1&&r.mp.of>1&&r.mp.margin!==null&&r.mp.margin<.5},
  {id:'full-card',title:'Full card',text:'Set a time on every course.',test:(r,races)=>COURSES.every(c=>races.pb[c.id]||races.open[c.id])},
];

export const STAT_KEYS=['completed','wins','pbs','checkpoints','plane','boat','multiplayer'];
const ID=/^[a-z0-9_-]{1,32}$/,WX=['clear','overcast','rain','fog','windy','storm'];
const time=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<3600?Math.round(v*1000)/1000:null;
const DATE=/^\d{4}-\d{2}-\d{2}$/;

/** @returns {{pb:Record<string,{t:number,lap:number|null,splits:number[],date:string,runs:number,wx:string}>,open:Record<string,{t:number,lap:number|null,splits:number[],date:string,runs:number,wx:string}>,found:string[],stats:Record<string,number>,ach:string[]}} */
export function emptyRaces(){return {pb:{},open:{},found:[],stats:Object.fromEntries(STAT_KEYS.map(k=>[k,0])),ach:[]};}

function cleanBest(b){
  if(!b||typeof b!=='object')return null;const t=time(b.t);if(t===null)return null;
  const splits=Array.isArray(b.splits)?b.splits.slice(0,80).map(time):[];
  return {t,lap:time(b.lap),splits:splits.every(s=>s!==null)?splits:[],date:typeof b.date==='string'&&DATE.test(b.date)?b.date:'',
    runs:Number.isInteger(b.runs)&&b.runs>0?Math.min(b.runs,1e6):1,wx:WX.includes(b.wx)?b.wx:'clear'};
}
/** Validate racing records from storage (anything malformed falls back to nothing, field by field). */
export function sanitizeRaces(o){
  const d=emptyRaces();if(!o||typeof o!=='object')return d;
  for(const key of ['pb','open'])if(o[key]&&typeof o[key]==='object'&&!Array.isArray(o[key]))
    for(const [id,b] of Object.entries(o[key]).slice(0,64)){const c=ID.test(id)?cleanBest(b):null;if(c)d[key][id]=c;}
  if(Array.isArray(o.found))d.found=[...new Set(o.found.filter(x=>typeof x==='string'&&ID.test(x)))].slice(0,64);
  if(o.stats&&typeof o.stats==='object')for(const k of STAT_KEYS){const v=o.stats[k];if(Number.isInteger(v)&&v>=0)d.stats[k]=Math.min(v,1e9);}
  if(Array.isArray(o.ach))d.ach=[...new Set(o.ach.filter(a=>ACHIEVEMENTS.some(x=>x.id===a)))];
  return d;
}

/**
 * Fold a finished run into the records.
 * @param {ReturnType<typeof emptyRaces>} races
 * @param {{course:string,vehicle:'plane'|'boat',mode:'standard'|'open',time:number,laps:number[],splits:number[],misses:number,weather:string,night:boolean,date:string,mp:null|{place:number,of:number,margin:number|null}}} r
 */
export function applyResult(races,r){
  const next=sanitizeRaces(JSON.parse(JSON.stringify(races))),key=r.mode==='open'?'open':'pb',prev=next[key][r.course]??null;
  const bestLap=r.laps.length?Math.min(...r.laps):r.time;
  const isPB=!prev||r.time<prev.t;
  if(isPB)next[key][r.course]={t:r.time,lap:Math.min(bestLap,prev?.lap??Infinity),splits:r.splits.slice(),date:r.date,runs:(prev?.runs??0)+1,wx:WX.includes(r.weather)?r.weather:'clear'};
  else next[key][r.course]={...prev,runs:prev.runs+1,lap:Math.min(prev.lap??Infinity,bestLap)};
  const s=next.stats;s.completed++;s.checkpoints+=r.splits.length;s[r.vehicle]++;if(isPB&&prev)s.pbs++;
  if(r.mp){s.multiplayer++;if(r.mp.place===1&&r.mp.of>1)s.wins++;}
  if(!next.found.includes(r.course))next.found.push(r.course);
  const fresh=ACHIEVEMENTS.filter(a=>!next.ach.includes(a.id)&&a.test(r,next)).map(a=>a.id);next.ach.push(...fresh);
  return {races:next,isPB,firstTime:!prev,prev,achievements:fresh};
}

/** Two copies of the records (another tab saved meanwhile): keep the better of everything. */
export function mergeRaces(a,b){
  const out=sanitizeRaces(JSON.parse(JSON.stringify(a)));
  for(const key of ['pb','open'])for(const [id,v] of Object.entries(b[key])){const mine=out[key][id];if(!mine||v.t<mine.t)out[key][id]={...v,runs:Math.max(v.runs,mine?.runs??0)};else out[key][id]={...mine,runs:Math.max(mine.runs,v.runs)};}
  out.found=[...new Set([...out.found,...b.found])].slice(0,64);
  for(const k of STAT_KEYS)out.stats[k]=Math.max(out.stats[k],b.stats[k]);
  out.ach=[...new Set([...out.ach,...b.ach])];
  return out;
}
