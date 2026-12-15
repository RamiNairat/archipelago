// Race sessions on the relay, as pure functions over plain data (party/index.ts wires them to the sockets, the
// tests drive them directly). Hostless lobbies, a shared start time, server-stamped checkpoints, light validation
// (order, plausible speed, a finish no earlier than the server saw the race begin) and the global leaderboard.
import {courseById,VMAX} from './courses.js';

export const RACE={
  maxEntrants:8,
  lobbyMs:30_000,     // a lobby waits this long for others, then starts with whoever is there (two or more)
  lobbyMaxMs:180_000, // ...and closes if nobody else ever turns up
  startDelay:6_000,   // from "starting" to GO: a moment to get to the grid, then 3, 2, 1
  finishGrace:45_000, // after the winner crosses the line, everyone else has this long
  keepDone:30_000,    // results stay visible to late lookers for this long
  clockSlack:1.5,     // s: a claimed time may run this far ahead of what the relay measured (network jitter)
  boardSize:20,
};

/** @typedef {{id:string,callsign:string,color:string,ready:boolean,k:number,t:number,at:number,fin:null|{t:number,server:number,ok:boolean},dnf:boolean,flag:string|null}} Entrant */
/** @typedef {{id:number,course:string,phase:'lobby'|'race'|'done',solo:boolean,created:number,deadline:number,start:number,firstFin:number,endAt:number,entrants:Entrant[]}} Race */

export function createRaces(){/** @type {{seq:number,list:Race[]}} */const s={seq:0,list:[]};return s;}
const newEntrant=p=>({id:p.id,callsign:p.callsign,color:p.color,ready:false,k:0,t:0,at:0,fin:null,dnf:false,flag:null});
const active=r=>r.phase!=='done';
export const raceOf=(state,pid)=>state.list.find(r=>active(r)&&r.entrants.some(e=>e.id===pid&&!e.dnf&&!e.fin))??null;

/** Length of the leg that ends at checkpoint k (from the start, or the previous gate). */
function legLength(course,k){const n=course.lap.length,g=course.lap[k%n],p=k===0?course.start:course.lap[(k-1)%n];return Math.hypot(g.x-p.x,g.y-p.y,g.z-p.z);}

/** Leave whatever race this player is in: out of a lobby, or a DNF in a running race. Returns the race touched. */
export function leave(state,pid,now){
  const r=state.list.find(r=>active(r)&&r.entrants.some(e=>e.id===pid));if(!r)return null;
  if(r.phase==='lobby'){r.entrants=r.entrants.filter(e=>e.id!==pid);if(!r.entrants.length)r.phase='done',r.endAt=now-RACE.keepDone;}
  else{const e=r.entrants.find(e=>e.id===pid);if(e&&!e.fin)e.dnf=true;settle(r,now);}
  return r;
}

/** Join (or open) the multiplayer lobby for a course. */
export function join(state,courseId,player,now){
  const course=courseById(courseId);if(!course||!course.multiplayer)return {error:'unknown'};
  leave(state,player.id,now);
  let r=state.list.find(r=>!r.solo&&r.phase==='lobby'&&r.course===courseId&&r.entrants.length<RACE.maxEntrants);
  if(!r){
    if(state.list.some(r=>!r.solo&&r.phase==='race'&&r.course===courseId))return {error:'running'};
    r={id:++state.seq,course:courseId,phase:'lobby',solo:false,created:now,deadline:now+RACE.lobbyMs,start:0,firstFin:0,endAt:0,entrants:[]};state.list.push(r);
  }
  r.entrants.push(newEntrant(player));
  return {race:r};
}
export function ready(state,pid,on){const r=state.list.find(r=>r.phase==='lobby'&&r.entrants.some(e=>e.id===pid));if(!r)return null;r.entrants.find(e=>e.id===pid).ready=!!on;return r;}

/** A solo time trial, timed by the relay from the moment the client says GO (so the run can reach the leaderboard). */
export function solo(state,courseId,player,now){
  const course=courseById(courseId);if(!course)return {error:'unknown'};
  leave(state,player.id,now);
  const r={id:++state.seq,course:courseId,phase:'race',solo:true,created:now,deadline:now,start:now,firstFin:0,endAt:0,entrants:[newEntrant(player)]};
  state.list.push(r);return {race:r};
}

/**
 * A checkpoint report: k is the checkpoint index (counting across laps), t the client's race time in seconds.
 * Out-of-order reports are ignored; implausible ones mark the run unverified (it still finishes, but is not ranked).
 */
export function checkpoint(state,pid,k,t,now){
  const r=raceOf(state,pid);if(!r||r.phase!=='race'||now<r.start-300)return null;
  const e=r.entrants.find(e=>e.id===pid),course=courseById(r.course);
  if(!Number.isInteger(k)||k!==e.k||typeof t!=='number'||!Number.isFinite(t))return null;
  const elapsed=(now-r.start)/1000,minLeg=legLength(course,k)/VMAX[course.vehicle];
  if(t-e.t<minLeg*.9)e.flag??='too fast between gates';
  if(t>elapsed+RACE.clockSlack)e.flag??='clock ahead of the relay';
  e.k=k+1;e.t=t;e.at=now;
  let finished=null;
  if(e.k>=course.total){
    if(t<course.minTime)e.flag??='faster than the course allows';
    e.fin={t:+t.toFixed(3),server:+elapsed.toFixed(3),ok:!e.flag};finished=e;
    if(!r.firstFin)r.firstFin=now;settle(r,now);
  }
  return {race:r,entrant:e,finished};
}

function settle(r,now){if(r.phase==='race'&&r.entrants.every(e=>e.fin||e.dnf)){r.phase='done';r.endAt=now;}}
/** Time used for ordering: the client's precise time when it checks out, the relay's own measurement otherwise. */
export const effectiveTime=e=>e.fin?(e.fin.ok?e.fin.t:e.fin.server):Infinity;
export function standings(r){
  return [...r.entrants].sort((a,b)=>(a.dnf?1:0)-(b.dnf?1:0)||effectiveTime(a)-effectiveTime(b)||b.k-a.k);
}

/** Move every race along to `now`. Returns the races that changed (to broadcast) and those dropped. */
export function tick(state,now){
  const changed=[],dropped=[];
  for(const r of state.list){
    const course=courseById(r.course);
    if(r.phase==='lobby'){
      const n=r.entrants.length,allReady=n>=2&&r.entrants.every(e=>e.ready);
      if(allReady||(now>=r.deadline&&n>=2)){r.phase='race';r.start=now+RACE.startDelay;changed.push(r);}
      else if(now>=r.deadline){if(now-r.created>RACE.lobbyMaxMs){r.phase='done';r.endAt=now-RACE.keepDone;dropped.push(r);}else{r.deadline=now+RACE.lobbyMs;changed.push(r);}}
    }else if(r.phase==='race'){
      const limit=r.start+Math.max(120_000,course.par*4000);
      if((r.firstFin&&now-r.firstFin>RACE.finishGrace)||now>limit){for(const e of r.entrants)if(!e.fin)e.dnf=true;r.phase='done';r.endAt=now;changed.push(r);}
    }
  }
  for(const r of state.list)if(r.phase==='done'&&now-r.endAt>RACE.keepDone&&!dropped.includes(r))dropped.push(r);
  state.list=state.list.filter(r=>!dropped.includes(r));
  return {changed,dropped};
}

/** What everyone in the room is told about a multiplayer race (solo runs are never broadcast). */
export function publicRace(r){
  return {id:r.id,course:r.course,phase:r.phase,deadline:r.deadline,start:r.start,
    entrants:r.entrants.map(e=>({id:e.id,callsign:e.callsign,color:e.color,ready:e.ready,k:e.k,dnf:e.dnf,fin:e.fin?{t:effectiveTime(e),ok:e.fin.ok}:null}))};
}

/* ------------------------------------------------------------- leaderboard */
/** Insert a verified time into a board (best time per callsign, fastest first). Returns the board and the rank (1-based, or 0 if off the board). */
export function boardInsert(board,entry){
  const list=(Array.isArray(board)?board:[]).filter(e=>e.callsign!==entry.callsign||e.t<=entry.t);
  const mine=list.find(e=>e.callsign===entry.callsign);
  if(!mine)list.push(entry);
  list.sort((a,b)=>a.t-b.t||a.date.localeCompare(b.date));
  const top=list.slice(0,RACE.boardSize),best=mine??entry,i=top.indexOf(best);
  return {board:top,rank:i+1,improved:!mine};
}
