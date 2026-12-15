// One attempt at a course: which checkpoint is next, the time at every checkpoint and lap, and what happened
// this frame (passed, lap, finish, missed, wrong way). Pure: the game feeds it the vehicle's movement each frame
// (from where it was to where it is, and the race clock at both ends), so checkpoint times are interpolated to
// the exact moment the gate plane was crossed, not rounded to a frame.
import {gateAt} from './courses.js';

/**
 * Where (if anywhere) the movement a→b crosses a gate's plane, travelling which way, and how far from the centre.
 * Planes: a ring, so the distance is radial. Boats: two buoys, so only the sideways offset matters.
 * @returns {null|{t:number,dir:1|-1,off:number,inside:boolean}}
 */
export function crossing(gate,a,b,plane){
  const da=(a.x-gate.x)*gate.nx+(a.z-gate.z)*gate.nz,db=(b.x-gate.x)*gate.nx+(b.z-gate.z)*gate.nz;
  if(da===db||(da<0&&db<0)||(da>0&&db>0))return null;
  if(Math.hypot(b.x-a.x,b.z-a.z)>250)return null; // a teleport, not a crossing
  const t=da/(da-db),x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;
  const side=(x-gate.x)*-gate.nz+(z-gate.z)*gate.nx,up=y-gate.y;
  const off=plane?Math.hypot(side,up):Math.abs(side);
  // A little forgiveness: the aircraft is a few metres wide, a hull brushing a buoy still counts.
  const inside=off<=gate.r+(plane?1.6:1);
  return {t,dir:db>=da?1:-1,off,inside};
}

/** How far outside a ring still reads as "went past it" (a miss) rather than "somewhere else entirely". */
const missRange=(gate)=>Math.max(gate.r*3.2,gate.r+38);

/** @param {ReturnType<import('./courses.js').buildCourse>} course */
export function createRun(course){
  return {course:course.id,k:0,lap:0,lapStart:0,splits:/** @type {number[]} */([]),laps:/** @type {number[]} */([]),
    missed:/** @type {null|number} */(null),misses:0,wrongWay:0,finished:false,time:0};
}

/**
 * Advance a run by one frame of movement.
 * @param {ReturnType<typeof createRun>} run mutated
 * @param {{x:number,y:number,z:number}} a where the vehicle was at race time t0 (seconds)
 * @param {{x:number,y:number,z:number}} b where it is at race time t1
 * @returns {{type:'checkpoint'|'lap'|'finish'|'missed'|'wrongway',k:number,time?:number,lapTime?:number}[]}
 */
export function stepRun(run,course,a,b,t0,t1){
  const out=[];if(run.finished)return out;
  const plane=course.vehicle==='plane';
  for(let guard=0;guard<2&&!run.finished;guard++){
    const {gate,lap}=gateAt(course,run.k),c=crossing(gate,a,b,plane);
    if(c&&c.dir>0&&c.inside){
      const time=t0+(t1-t0)*c.t,k=run.k;run.splits.push(time);run.k++;run.missed=null;
      const lapDone=gate===course.lap[course.lap.length-1];
      if(lapDone){const lapTime=time-run.lapStart;run.laps.push(lapTime);run.lapStart=time;run.lap=lap+1;}
      if(run.k>=course.total){run.finished=true;run.time=time;out.push({type:'finish',k,time,lapTime:run.laps[run.laps.length-1]});}
      else out.push({type:lapDone?'lap':'checkpoint',k,time,...(lapDone?{lapTime:run.laps[run.laps.length-1]}:{})});
      // Carry on from the crossing point, in case the same movement also reaches the next gate.
      a={x:a.x+(b.x-a.x)*c.t,y:a.y+(b.y-a.y)*c.t,z:a.z+(b.z-a.z)*c.t};t0=time;continue;
    }
    if(c&&c.dir>0&&!c.inside&&c.off<missRange(gate)){if(run.missed!==run.k){run.missed=run.k;run.misses++;out.push({type:'missed',k:run.k});}break;}
    if(c&&c.dir<0&&c.inside){run.wrongWay++;out.push({type:'wrongway',k:run.k});break;}
    // Flew through a later gate without the one before it: say so, never count it.
    for(let j=1;j<=3&&run.k+j<course.total;j++){const g2=gateAt(course,run.k+j).gate;if(g2===gate)continue;const c2=crossing(g2,a,b,plane);
      if(c2&&c2.dir>0&&c2.inside&&run.missed!==run.k){run.missed=run.k;run.misses++;out.push({type:'missed',k:run.k});break;}}
    break;
  }
  return out;
}

/** Live comparison with a previous best at checkpoint k (negative = ahead). null when there is nothing to compare. */
export function deltaAt(best,k,time){const s=best?.splits?.[k];return typeof s==='number'?time-s:null;}

/** 83.456 → "01:23.456" (or "1:23.45" with cs=true for the running clock). */
export function formatTime(seconds,cs=false){
  if(!Number.isFinite(seconds)||seconds<0)return '--:--.---';
  const ms=Math.floor(seconds*1000+1e-6),m=Math.floor(ms/60000),s=Math.floor(ms/1000)%60,f=ms%1000;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${cs?String(Math.floor(f/10)).padStart(2,'0'):String(f).padStart(3,'0')}`;
}
/** -0.823 → "-0.82", 1.144 → "+1.14", a dead heat → "0.00" (no sign at all). */
export function formatDelta(d){if(d===null||!Number.isFinite(d))return '';const v=Math.round(d*100)/100;return v===0?'0.00':`${v<0?'-':'+'}${Math.abs(v).toFixed(2)}`;}
/** "ahead" / "behind" / "" for colouring a delta (a dead heat is neither). */
export const deltaClass=d=>d===null||!Number.isFinite(d)||Math.round(d*100)===0?'':d<0?'ahead':'behind';
