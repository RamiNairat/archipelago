// One mission's life, and what the save remembers about missions. Pure, so the tests drive it directly.
//
//   AVAILABLE (an offer) → ACCEPTED → IN_PROGRESS → OBJECTIVE_COMPLETE → RETURNING → COMPLETED
//                                   ↘ FAILED (gently: a fragile crate in a crash, an urgent job out of time)
//                                   ↘ CANCELLED (any time, from the tracker or the log)
// IN_PROGRESS: heading to the first objective (pick up the cargo, meet the passenger).
// RETURNING: carrying it (or them) to the destination. OBJECTIVE_COMPLETE is the moment in between.
import {templateById,pointOf,routeLength} from './defs.js';

export const STATES=['available','accepted','in_progress','objective_complete','returning','completed','failed','cancelled'];
export const ENDED=['completed','failed','cancelled'];

/** The steps of a job, in order. */
export function objectives(t){
  const from=pointOf(t.from,t.type,'pickup').name,to=pointOf(t.to,t.type,'drop').name;
  if(t.type==='passenger')return [{kind:'board',text:`Pick up ${t.giver} at ${from}`,at:t.from},{kind:'drop',text:`Take ${t.giver} to ${to}`,at:t.to}];
  const what=t.type==='lighthouse'?'the supplies':`the ${t.cargo==='sack'?'mail sack':t.cargo==='case'?'case':t.cargo==='crate'?'crate':'parcel'}`;
  return [{kind:'pickup',text:`Pick up ${what} at ${from}`,at:t.from},{kind:'deliver',text:t.type==='lighthouse'?'Deliver to the lighthouse keeper':`Deliver to ${to}`,at:t.to}];
}

/** Accept an offer. `elapsed` counts simulation seconds (it pauses with the game). */
export function accept(id){const t=templateById(id);if(!t)return null;return {id,state:'accepted',stage:0,elapsed:0,rough:false,crashes:0,flags:{night:false,rain:false,storm:false}};}

/**
 * Move a mission on. Events: 'tick' (dt, conditions), 'start' (first step), 'pickup'|'board' (first objective),
 * 'deliver'|'drop' (second), 'touchdown' (kind: rough|crash), 'cancel'.
 * Returns {m, outcome} where outcome is null or 'objective'|'completed'|'failed:<reason>'|'cancelled'.
 */
export function advance(m,ev){
  if(!m||ENDED.includes(m.state))return {m,outcome:null};
  const t=templateById(m.id),n={...m,flags:{...m.flags}};let outcome=null;
  switch(ev.type){
    case 'tick':
      n.elapsed+=ev.dt;if(ev.night)n.flags.night=true;if(ev.rain)n.flags.rain=true;if(ev.storm)n.flags.storm=true;
      if(n.state==='objective_complete'&&ev.dt>0)n.state='returning';
      if(t.limit&&n.elapsed>t.limit){n.state='failed';outcome='failed:time';}
      break;
    case 'start':if(n.state==='accepted')n.state='in_progress';break;
    case 'pickup':case 'board':if(n.stage===0){n.stage=1;n.state='objective_complete';outcome='objective';}break;
    case 'deliver':case 'drop':if(n.stage===1){n.stage=2;n.state='completed';outcome='completed';}break;
    case 'touchdown':
      if(ev.kind==='rough')n.rough=true;
      if(ev.kind==='crash'){n.rough=true;n.crashes++;if(t.tags?.includes('fragile')&&n.stage===1){n.state='failed';outcome='failed:fragile';}}
      break;
    case 'cancel':n.state='cancelled';outcome='cancelled';break;
    case 'reset':if(n.stage===1&&t.type==='passenger'){n.stage=0;n.state='in_progress';outcome='reset';}break;
  }
  return {m:n,outcome};
}

/* ---------------------------------------------------------------- records */
export const MISSION_ACHIEVEMENTS=[
  {id:'first-job',title:'First delivery',text:'Complete your first mission.',badge:false},
  {id:'courier',title:'Courier',text:'Deliver 5 packages.',badge:true},
  {id:'water-taxi',title:'Water taxi',text:'Take 5 passengers where they’re going.',badge:true},
  {id:'lightkeeper',title:'Lightkeeper',text:'Complete 3 lighthouse supply runs.',badge:true},
  {id:'storm-runner',title:'Storm runner',text:'Complete a mission in a storm.',badge:false},
  {id:'night-shift',title:'Night shift',text:'Complete a mission at night.',badge:false},
  {id:'fragile-cargo',title:'Fragile cargo',text:'Deliver something fragile without a rough landing.',badge:false},
  {id:'fast-delivery',title:'Fast delivery',text:'Beat a job’s target time.',badge:false},
];
const ID=/^[a-z0-9_-]{1,32}$/,DATE=/^\d{4}-\d{2}-\d{2}$/,TYPES=['delivery','passenger','lighthouse'],WX=['clear','overcast','rain','fog','windy','storm'];
const count=v=>Number.isInteger(v)&&v>=0?Math.min(v,1e9):0;
const secs=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<36000?Math.round(v*10)/10:null;

/** @returns {{done:number,byType:Record<string,number>,rain:number,night:number,storm:number,fast:number,best:Record<string,number>,longest:number,hubs:string[],ach:string[],recent:{id:string,t:number,date:string,wx:string}[],active:null|{id:string,stage:number,elapsed:number}}} */
export function emptyMissions(){return {done:0,byType:{delivery:0,passenger:0,lighthouse:0},rain:0,night:0,storm:0,fast:0,best:{},longest:0,hubs:[],ach:[],recent:[],active:null};}
/** Validate mission records from storage, field by field (anything odd falls back to nothing). */
export function sanitizeMissions(o){
  const d=emptyMissions();if(!o||typeof o!=='object')return d;
  d.done=count(o.done);for(const k of ['rain','night','storm','fast'])d[k]=count(o[k]);
  if(o.byType&&typeof o.byType==='object')for(const k of TYPES)d.byType[k]=count(o.byType[k]);
  if(o.best&&typeof o.best==='object'&&!Array.isArray(o.best))for(const [id,v] of Object.entries(o.best).slice(0,64)){const s=secs(v);if(ID.test(id)&&templateById(id)&&s!==null)d.best[id]=s;}
  d.longest=typeof o.longest==='number'&&Number.isFinite(o.longest)&&o.longest>0&&o.longest<1e5?Math.round(o.longest):0;
  if(Array.isArray(o.hubs))d.hubs=[...new Set(o.hubs.filter(h=>typeof h==='string'&&ID.test(h)))].slice(0,16);
  if(Array.isArray(o.ach))d.ach=[...new Set(o.ach.filter(a=>MISSION_ACHIEVEMENTS.some(x=>x.id===a)))];
  if(Array.isArray(o.recent))d.recent=o.recent.filter(r=>r&&typeof r==='object'&&templateById(r.id)&&secs(r.t)!==null).slice(0,8)
    .map(r=>({id:r.id,t:secs(r.t),date:typeof r.date==='string'&&DATE.test(r.date)?r.date:'',wx:WX.includes(r.wx)?r.wx:'clear'}));
  const a=o.active;if(a&&typeof a==='object'&&templateById(a.id)&&(a.stage===0||a.stage===1))d.active={id:a.id,stage:a.stage,elapsed:secs(a.elapsed)??0};
  return d;
}
/** Two copies (another tab saved meanwhile): keep the better of everything; the active job is this tab's. */
export function mergeMissions(a,b){
  const out=sanitizeMissions(JSON.parse(JSON.stringify(a)));
  for(const k of ['done','rain','night','storm','fast','longest'])out[k]=Math.max(out[k],b[k]);
  for(const k of TYPES)out.byType[k]=Math.max(out.byType[k],b.byType[k]);
  for(const [id,v] of Object.entries(b.best))if(!(out.best[id]<=v))out.best[id]=v;
  out.hubs=[...new Set([...out.hubs,...b.hubs])];out.ach=[...new Set([...out.ach,...b.ach])];
  if(out.recent.length<b.recent.length&&out.done<=b.done)out.recent=b.recent;
  return out;
}
/**
 * Fold a completed job into the records. r: {id, time (s), weather, night, storm, rain, rough}.
 * Returns what changed for the toasts: achievements earned, a new best, and whether the target time was beaten.
 */
export function applyCompletion(rec,r,date=''){
  const t=templateById(r.id),next=sanitizeMissions(JSON.parse(JSON.stringify(rec)));
  next.done++;next.byType[t.type]++;if(r.night)next.night++;if(r.rain)next.rain++;if(r.storm)next.storm++;
  const fast=!!t.target&&r.time<=t.target;if(fast)next.fast++;
  const prev=next.best[r.id],best=prev===undefined||r.time<prev;if(best)next.best[r.id]=Math.round(r.time*10)/10;
  next.longest=Math.max(next.longest,Math.round(routeLength(t)));
  next.recent=[{id:r.id,t:Math.round(r.time*10)/10,date,wx:WX.includes(r.weather)?r.weather:'clear'},...next.recent].slice(0,8);
  next.active=null;
  const has=id=>next.ach.includes(id),earn=[];
  const check=(id,ok)=>{if(ok&&!has(id)){next.ach.push(id);earn.push(id);}};
  check('first-job',true);check('courier',next.byType.delivery>=5);check('water-taxi',next.byType.passenger>=5);check('lightkeeper',next.byType.lighthouse>=3);
  check('storm-runner',!!r.storm);check('night-shift',!!r.night);check('fragile-cargo',!!t.tags?.includes('fragile')&&!r.rough);check('fast-delivery',fast);
  return {records:next,achievements:earn,fast,best,prev:prev??null};
}
