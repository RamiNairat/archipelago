// Local save: a small, versioned JSON record in localStorage. No accounts, no network.
// Robust by design: every read is validated field by field (bad or missing fields fall back to defaults
// individually), storage failures (private mode, quota, disabled storage) are swallowed, writes are
// debounced and flushed when the page is hidden, discoveries are merged with whatever another tab saved,
// and data written by a newer version of the site is never overwritten.

export const SAVE_KEY='rn-world-save';
export const SAVE_VERSION=3;
const LEGACY_SOUND_KEY='rn-sound';
import {emptyRaces,sanitizeRaces,mergeRaces} from '../race/records.js';
import {emptyMissions,sanitizeMissions,mergeMissions} from '../missions/mission.js';

/** @typedef {{dock:string,side:number}} BoatSave */
/** @typedef {ReturnType<typeof emptyRaces>} Races */
/** @typedef {ReturnType<typeof emptyMissions>} Missions */
/** @typedef {{v:number,callsign:string,planeColor:string,discoveries:string[],boats:Record<string,BoatSave>,races:Races,missions:Missions,prefs:{sound:boolean,night:boolean,callsignTip:boolean,seenVersion:string,world:boolean}}} Save */

// Music is opt-in for new visitors (0.13.0); a saved choice, either way, is kept.
export const DEFAULTS=Object.freeze({callsign:'RN2028',planeColor:'#e0804f',sound:false,night:false});

/** @returns {Save} */
export function defaultSave(){return {v:SAVE_VERSION,callsign:DEFAULTS.callsign,planeColor:DEFAULTS.planeColor,discoveries:[],boats:{},races:emptyRaces(),missions:emptyMissions(),prefs:{sound:DEFAULTS.sound,night:DEFAULTS.night,callsignTip:false,seenVersion:'',world:false}};}

const CALLSIGN=/^[A-Z0-9][A-Z0-9-]{1,11}$/,HEX=/^#[0-9a-f]{6}$/,ID=/^[a-z0-9_-]{1,32}$/;
export function cleanCallsign(v){const s=typeof v==='string'?v.trim().toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,12):'';return CALLSIGN.test(s)?s:null;}
export function cleanColor(v){const s=typeof v==='string'?v.trim().toLowerCase():'';return HEX.test(s)?s:null;}

/** Validate anything that came out of storage into a complete, well-formed Save. */
export function sanitize(raw,legacySound){
  const d=defaultSave(),o=raw&&typeof raw==='object'?raw:{};
  d.callsign=cleanCallsign(o.callsign)??d.callsign;
  d.planeColor=cleanColor(o.planeColor)??d.planeColor;
  if(Array.isArray(o.discoveries))d.discoveries=[...new Set(o.discoveries.filter(x=>typeof x==='string'&&ID.test(x)))].slice(0,64);
  if(o.boats&&typeof o.boats==='object'&&!Array.isArray(o.boats))for(const [id,b] of Object.entries(o.boats).slice(0,16)){
    if(ID.test(id)&&b&&typeof b==='object'&&typeof b.dock==='string'&&ID.test(b.dock))d.boats[id]={dock:b.dock,side:b.side===-1?-1:1};}
  d.races=sanitizeRaces(o.races); // racing records (v2): personal bests, stats, achievements, discovered courses
  d.missions=sanitizeMissions(o.missions); // mini missions (v3): stats, achievements, recent jobs, the job in hand
  const p=o.prefs&&typeof o.prefs==='object'?o.prefs:{};
  d.prefs.sound=typeof p.sound==='boolean'?p.sound:typeof legacySound==='boolean'?legacySound:d.prefs.sound;
  d.prefs.night=typeof p.night==='boolean'?p.night:d.prefs.night;
  d.prefs.callsignTip=p.callsignTip===true; // the one-time "change your callsign" hint has been shown
  d.prefs.seenVersion=typeof p.seenVersion==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(p.seenVersion)?p.seenVersion:''; // last update log version opened ('' = not recorded yet)
  d.prefs.world=p.world===true; // launched the 3D world on a device that opens the portfolio first (reduced motion, touch, software GL)
  return d;
}
/** Bring older records up to date, one version at a time. v2 added racing records, v3 mission records (both start empty). */
export function migrate(o){if(!o||typeof o!=='object')return o;let m=o;if(!(m.v>=2))m={...m,v:2,races:emptyRaces()};if(!(m.v>=3))m={...m,v:3,missions:emptyMissions()};return m;}

/**
 * Create a store over a Storage-like object (localStorage in the browser, a stub in tests).
 * @param {{getItem(k:string):string|null,setItem(k:string,v:string):void}|null} storage
 * @param {{delay?:number,schedule?:(fn:()=>void,ms:number)=>unknown,cancel?:(h:unknown)=>void}} [opts]
 */
export function createStore(storage,opts={}){
  const delay=opts.delay??400,schedule=opts.schedule??((fn,ms)=>setTimeout(fn,ms)),cancel=opts.cancel??(h=>clearTimeout(h));
  let readOnly=false,timer=null,dirty=false;
  const read=()=>{
    let raw=null,legacy;
    try{raw=storage?.getItem(SAVE_KEY)??null;const l=storage?.getItem(LEGACY_SOUND_KEY);if(l==='on'||l==='off')legacy=l==='on';}catch{return {data:null,legacy};}
    if(!raw)return {data:null,legacy};
    try{return {data:JSON.parse(raw),legacy};}catch{return {data:null,legacy};} // corrupted: start fresh (and overwrite on next save)
  };
  const first=read();
  if(first.data&&typeof first.data.v==='number'&&first.data.v>SAVE_VERSION)readOnly=true; // written by a newer site version: never clobber it
  let state=sanitize(first.data?migrate(first.data):null,first.legacy);
  const listeners=new Set();
  function write(){
    timer=null;if(!dirty||readOnly||!storage)return;dirty=false;
    try{
      // Merge discoveries another tab may have saved meanwhile, so nothing found is ever lost.
      const other=read().data;if(other&&Array.isArray(other.discoveries)){const merged=sanitize({...state,discoveries:[...state.discoveries,...other.discoveries]}).discoveries;state={...state,discoveries:merged};}
      // Same for racing records: the better personal best on each course wins, stats and achievements never go backwards.
      if(other&&other.races&&typeof other.races==='object')state={...state,races:mergeRaces(state.races,sanitizeRaces(other.races))};
      if(other&&other.missions&&typeof other.missions==='object')state={...state,missions:mergeMissions(state.missions,sanitizeMissions(other.missions))};
      storage.setItem(SAVE_KEY,JSON.stringify(state));
    }catch{/* quota exceeded or storage disabled: keep playing, nothing else to do */}
  }
  return {
    get:()=>state,
    readOnly:()=>readOnly,
    /** Apply a change and schedule a save. The updater receives a copy; return the fields to change. */
    update(fn){const patch=fn(state);if(!patch)return;const next=sanitize({...state,...patch,prefs:{...state.prefs,...(patch.prefs??{})}});
      if(JSON.stringify(next)===JSON.stringify(state))return;state=next;dirty=true;listeners.forEach(l=>l(state));if(timer===null)timer=schedule(write,delay);},
    /** Write now (page hide / unload). */
    flush(){if(timer!==null){cancel(timer);timer=null;}write();},
    subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  };
}
