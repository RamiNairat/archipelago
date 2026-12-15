// Can this course actually be raced? Pure geometry over the same world data the game uses (terrain, buildings,
// trees, piers). Used by scripts/race-check.mjs while authoring and asserted for every course by the tests.
import {terrainHeight,obstacles} from '../world/layout.js';
import {boatObstacles} from '../traversal/zones.js';
import {segmentBox} from '../world/collision.js';
import {gridSlot} from './courses.js';
/** Longest run-up a plane makes on the grid: the 4 s before GO at the rail speed (36 m/s), plus margin. */
export const RUNUP=150;

/** How tight a turn each vehicle can fly or steer at race pace (m), and how sharp a turn each difficulty allows. */
const TURN_RADIUS={plane:78,boat:13};
const MAX_TURN={easy:72,medium:100,hard:125};
const PLANE_BODY=4.3;           // the flight model's collision radius
const HULL=2.2;                 // a runabout's hull radius
const SHORE=.15;                // a boat runs aground above this terrain height

/** Pier rectangles and fixed circles a boat must keep clear of: distance from a point (m, negative inside). */
function boatClearance(x,z){
  const {piers,circles}=boatObstacles();let best=Infinity;
  for(const g of piers){const rx=x-g.sx,rz=z-g.sz,along=rx*g.dx+rz*g.dz,across=rx*g.dz-rz*g.dx;
    const da=Math.max(-2-along,along-g.len,0),dc=Math.max(Math.abs(across)-g.width/2,0);best=Math.min(best,Math.hypot(da,dc));}
  for(const c of circles)best=Math.min(best,Math.hypot(x-c.x,z-c.z)-c.r);
  return best;
}
/** Open water around a point: distance to the nearest ground a boat would hit (probed outwards, capped at 30 m). */
function waterRoom(x,z){
  if(terrainHeight(x,z)>SHORE)return 0;
  for(let d=1;d<=30;d+=1)for(let a=0;a<12;a++){const t=a/12*Math.PI*2;if(terrainHeight(x+Math.cos(t)*d,z+Math.sin(t)*d)>SHORE)return d;}
  return 30;
}

export function courseReport(c){
  const plane=c.vehicle==='plane',path=[c.start,...c.gates,...(c.type==='circuit'?[c.start]:[])],legs=[],problems=[];
  const maxTurn=MAX_TURN[c.difficulty];
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),leg={name:`${i===1?'S':i-1}→${i===path.length-1&&c.type==='circuit'?'S':i}`,length,turn:0,clearance:Infinity,problems:[]};
    // Turn at the far end of this leg, and whether there is room to make it.
    const c2=path[i+1];if(c2){
      const h1=Math.atan2(b.x-a.x,-(b.z-a.z)),h2=Math.atan2(c2.x-b.x,-(c2.z-b.z));leg.turn=Math.abs(Math.atan2(Math.sin(h2-h1),Math.cos(h2-h1)))*180/Math.PI;
      const next=Math.hypot(c2.x-b.x,c2.z-b.z),room=Math.min(length,next),need=TURN_RADIUS[c.vehicle]*Math.tan(leg.turn*Math.PI/360);
      if(leg.turn>maxTurn)leg.problems.push(`turn ${leg.turn.toFixed(0)}° is sharper than ${c.difficulty} allows (${maxTurn}°)`);
      if(room<need)leg.problems.push(`only ${room.toFixed(0)} m to make a ${leg.turn.toFixed(0)}° turn (needs ${need.toFixed(0)})`);
    }
    if(plane){
      if(length<55)leg.problems.push('leg shorter than 55 m');
      if(Math.abs(b.y-a.y)/Math.max(1,Math.hypot(b.x-a.x,b.z-a.z))>.22)leg.problems.push('climb or dive steeper than 12°');
      // Height above the ground or the sea along the leg, and distance to every building and tall tree.
      for(let s=0;s<=length;s+=3){const t=s/length,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;leg.clearance=Math.min(leg.clearance,y-Math.max(0,terrainHeight(x,z))-PLANE_BODY);}
      for(const box of obstacles){const hit=segmentBox({x:a.x,y:a.y,z:a.z},{x:b.x,y:b.y,z:b.z},box,PLANE_BODY+6);if(hit){leg.problems.push(`passes within 6 m of ${box.id}`);break;}}
      if(leg.clearance<4)leg.problems.push(`only ${leg.clearance.toFixed(1)} m above the ground`);
    }else{
      for(let s=0;s<=length;s+=2){const t=s/length,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,room=waterRoom(x,z),pier=boatClearance(x,z);
        leg.clearance=Math.min(leg.clearance,room,pier);
        if(room<HULL+2.5){leg.problems.push(`shallow water near ${x.toFixed(0)}, ${z.toFixed(0)}`);break;}
        if(pier<HULL+2.5){leg.problems.push(`passes a pier or rock near ${x.toFixed(0)}, ${z.toFixed(0)}`);break;}}
    }
    legs.push(leg);problems.push(...leg.problems.map(p=>`${leg.name}: ${p}`));
  }
  for(const g of c.gates){
    if(plane){
      const clear=g.y-Math.max(0,terrainHeight(g.x,g.z));
      if(clear<g.r*.55+4)problems.push(`gate ${g.i}: ring too close to the ground (${clear.toFixed(1)} m)`);
      if(g.y>120)problems.push(`gate ${g.i}: above 120 m (cargo flights cross at 150+)`);
    }else{
      // Both buoys and the whole gate line sit in open water, clear of piers.
      for(let u=-1;u<=1;u+=.1){const x=g.x+g.nz*g.r*u*-1,z=g.z+g.nx*g.r*u;
        if(terrainHeight(x,z)>SHORE-.05||boatClearance(x,z)<1.5){problems.push(`gate ${g.i}: buoy line touches land or a pier`);break;}}
    }
  }
  if(c.vehicle==='boat'&&terrainHeight(c.start.x,c.start.z)>SHORE)problems.push('start is on land');
  // The starting grid: aircraft roll in along the start heading during the countdown (up to RUNUP metres, every
  // multiplayer slot); boats wait on the line, each slot in open water clear of piers.
  for(let slot=0;slot<8;slot++){
    const a=gridSlot(c,slot,plane?RUNUP:0),b=gridSlot(c,slot,0);
    if(plane){
      for(let s=0;s<=RUNUP;s+=4){const t=s/RUNUP,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;if(a.y-Math.max(0,terrainHeight(x,z))-PLANE_BODY<4){problems.push(`grid slot ${slot}: run-up too low over the ground`);break;}}
      for(const box of obstacles)if(segmentBox({x:a.x,y:a.y,z:a.z},{x:b.x,y:b.y,z:b.z},box,PLANE_BODY+6)){problems.push(`grid slot ${slot}: run-up passes ${box.id}`);break;}
    }else if(waterRoom(b.x,b.z)<HULL+1||boatClearance(b.x,b.z)<HULL+1)problems.push(`grid slot ${slot}: not in open water`);
  }
  return {legs,problems};
}
