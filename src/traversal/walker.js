// On-foot controller: a small capsule that accelerates toward the stick direction, turns to face where it
// walks, slides along walls, follows the ground (and dock decks), and refuses to step into the sea.
import {walkable,surfaceHeight,walkBoxes,walkCircles} from './zones.js';

export const WALK={walkSpeed:4.8,jogSpeed:8.4,accel:15,decel:17,turnRate:15,radius:.45};

export function createWalker(x,z,heading=0){return {x,y:surfaceHeight(x,z),z,heading,vx:0,vz:0,speed:0,phase:0,blocked:0,steps:0};}

/** Push a circle out of an oriented box (the parked aircraft's fuselage) in the xz plane. */
function pushOutOBB(p,box,r){
  const c=Math.cos(box.heading),s=Math.sin(box.heading);
  const dx=p.x-box.x,dz=p.z-box.z,lx=dx*c+dz*s,lz=-dx*s+dz*c; // local: x across, z along
  const qx=Math.max(-box.hx,Math.min(box.hx,lx)),qz=Math.max(-box.hz,Math.min(box.hz,lz));
  let ox=lx-qx,oz=lz-qz,d=Math.hypot(ox,oz);if(d>=r)return;
  if(d<1e-5){ // centre inside: exit along the shallowest axis
    if(box.hx-Math.abs(lx)<box.hz-Math.abs(lz)){ox=Math.sign(lx)||1;oz=0;}else{ox=0;oz=Math.sign(lz)||1;}d=0;
    const tx=ox?Math.sign(lx||1)*(box.hx+r):lx,tz=oz?Math.sign(lz||1)*(box.hz+r):lz;
    p.x=box.x+tx*c-tz*s;p.z=box.z+tx*s+tz*c;return;}
  const k=(r-d)/d;const nx=lx+ox*k,nz=lz+oz*k;p.x=box.x+nx*c-nz*s;p.z=box.z+nx*s+nz*c;
}
function resolve(p,extra){
  const r=WALK.radius;
  for(const b of walkBoxes){if(Math.abs(p.x-b.x)>b.hx+r||Math.abs(p.z-b.z)>b.hz+r)continue;
    const qx=Math.max(b.x-b.hx,Math.min(b.x+b.hx,p.x)),qz=Math.max(b.z-b.hz,Math.min(b.z+b.hz,p.z));let dx=p.x-qx,dz=p.z-qz,d=Math.hypot(dx,dz);
    if(d>=r)continue;
    if(d<1e-5){const ex=[b.x-b.hx-r-p.x,b.x+b.hx+r-p.x],ez=[b.z-b.hz-r-p.z,b.z+b.hz+r-p.z];const mx=Math.abs(ex[0])<Math.abs(ex[1])?ex[0]:ex[1],mz=Math.abs(ez[0])<Math.abs(ez[1])?ez[0]:ez[1];if(Math.abs(mx)<Math.abs(mz))p.x+=mx;else p.z+=mz;continue;}
    p.x+=dx/d*(r-d);p.z+=dz/d*(r-d);}
  for(const c of [...walkCircles,...(extra.circles??[])]){const dx=p.x-c.x,dz=p.z-c.z;if(Math.abs(dx)>c.r+r||Math.abs(dz)>c.r+r)continue;const d=Math.hypot(dx,dz)||1e-5;if(d<c.r+r){p.x=c.x+dx/d*(c.r+r);p.z=c.z+dz/d*(c.r+r);}}
  for(const o of extra.boxes??[])pushOutOBB(p,o,r);
}

/**
 * @param {ReturnType<typeof createWalker>} w
 * @param {{x:number,z:number,run?:boolean}} move world-space stick direction (length ≤ 1)
 * @param {number} dt
 * @param {{boxes?:{x:number,z:number,hx:number,hz:number,heading:number}[],circles?:{x:number,z:number,r:number}[]}} extra dynamic colliders
 */
export function stepWalker(w,move,dt,extra={}){
  const n={...w};dt=Math.min(dt,.05);
  const len=Math.min(1,Math.hypot(move.x,move.z)),target=len*(move.run?WALK.jogSpeed:WALK.walkSpeed);
  const dirX=len?move.x/Math.hypot(move.x,move.z):0,dirZ=len?move.z/Math.hypot(move.x,move.z):0;
  const k=1-Math.exp(-dt*(len?WALK.accel:WALK.decel));
  n.vx+=(dirX*target-n.vx)*k;n.vz+=(dirZ*target-n.vz)*k;
  // Face the direction of travel (shortest way round).
  if(len>.05){const goal=Math.atan2(dirX,-dirZ);let d=goal-n.heading;d=Math.atan2(Math.sin(d),Math.cos(d));n.heading+=d*(1-Math.exp(-dt*WALK.turnRate));}
  // Move, then slide: try the full step, else each axis on its own, else stay (water or a wall).
  const p={x:n.x+n.vx*dt,z:n.z+n.vz*dt};resolve(p,extra);
  if(!walkable(p.x,p.z)){
    const px={x:n.x+n.vx*dt,z:n.z};resolve(px,extra);const pz={x:n.x,z:n.z+n.vz*dt};resolve(pz,extra);
    if(walkable(px.x,px.z)){p.x=px.x;p.z=px.z;n.vz*=.3;}else if(walkable(pz.x,pz.z)){p.x=pz.x;p.z=pz.z;n.vx*=.3;}else{p.x=n.x;p.z=n.z;n.vx*=.2;n.vz*=.2;n.blocked=.4;}
  }
  // Steep steps (onto a roof, off a sea wall) are not allowed.
  const y=surfaceHeight(p.x,p.z);
  if(y-n.y>1.1){p.x=n.x;p.z=n.z;n.vx=n.vz=0;}
  n.x=p.x;n.z=p.z;n.y+=(surfaceHeight(n.x,n.z)-n.y)*(1-Math.exp(-dt*18));
  n.speed=Math.hypot(n.vx,n.vz);
  // Stride lengthens with speed so cadence stays natural: ~2.9 steps/s walking, ~4.3 jogging.
  const before=Math.floor(n.phase/Math.PI);n.phase+=n.speed*dt*Math.PI/(1.45+Math.max(0,n.speed-4.8)*.14);if(Math.floor(n.phase/Math.PI)!==before)n.steps++;
  n.blocked=Math.max(0,n.blocked-dt);
  return n;
}
