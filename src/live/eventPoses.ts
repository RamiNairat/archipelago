// Where each world event is at a given moment: pure functions of the shared event (type, start, params) and
// its elapsed time, so every player computes the same cargo plane position and the same whale breath without
// a single position ever crossing the network.
import {WHALE_SPOTS} from './schedule.js';
import type {LiveEvent} from './world';

/* ------------------------------------------------------------- cargo plane */
const CARGO_R=1300;
/** The cargo plane crosses the whole map on a straight line (entry angle a, offset off from the centre). */
export function cargoPose(e:LiveEvent,elapsed:number){
  const a=e.p.a??0,off=e.p.off??0,alt=e.p.alt??170,dur=e.dur/1000;
  const dx=-Math.cos(a),dz=-Math.sin(a),px=-dz,pz=dx;           // flies from angle a toward the opposite side
  const u=elapsed/dur,dist=-CARGO_R+u*CARGO_R*2;
  return {x:px*off+dx*dist,y:alt+Math.sin(u*Math.PI)*12,z:pz*off+dz*dist,heading:Math.atan2(dx,-dz),speed:CARGO_R*2/dur,
    visible:u>0&&u<1};
}

/* ------------------------------------------------------------------- whale */
// Three breaths and a last dive with the tail up: [rise start, time at surface] in seconds.
export const WHALE_SURFACINGS=[[8,9],[27,9],[46,9]] as const;
export const WHALE_DIVE=[60,8] as const;
export function whalePose(e:LiveEvent,elapsed:number){
  const spot=WHALE_SPOTS[Math.floor(e.p.spot??0)%WHALE_SPOTS.length],h=e.p.h??0,fx=Math.sin(h),fz=-Math.cos(h);
  const along=-50+elapsed*1.5;
  let y=-7,pitch=0,blow=0,fluke=0;
  for(const [s,d] of WHALE_SURFACINGS){const u=(elapsed-s)/d;if(u>=0&&u<=1){const arc=Math.sin(u*Math.PI);y=-7+arc*7.4;pitch=Math.cos(u*Math.PI)*.18;blow=u>.12&&u<.42?1-Math.abs(u-.27)/.15:0;}}
  {const u=(elapsed-WHALE_DIVE[0])/WHALE_DIVE[1];if(u>=0&&u<=1){const arc=Math.sin(Math.min(1,u*1.4)*Math.PI*.5);y=-7+arc*7.2-Math.max(0,u-.55)*10;pitch=-Math.max(0,u-.25)*.9;fluke=Math.sin(Math.min(1,Math.max(0,(u-.35)/.5))*Math.PI);}}
  return {x:spot.x+fx*along,y,z:spot.z+fz*along,heading:h,pitch,blow:Math.max(0,blow),fluke,name:spot.name,visible:y>-6.5};
}

/* ---------------------------------------------------------------- envelopes */
/** 0..1 fade for an event: in over `fadeIn` seconds, out over the last `fadeOut`. */
export function envelope(e:LiveEvent,fadeIn=6,fadeOut=8){const d=e.dur/1000;return Math.max(0,Math.min(1,e.elapsed/fadeIn,(d-e.elapsed)/fadeOut));}
