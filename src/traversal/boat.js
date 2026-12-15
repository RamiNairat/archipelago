// Arcade boat: thrust along the bow, strong water drag, speed-dependent steering, a little inertia and
// no sideways drift. Simple enough to be fun in seconds (after Muhammad Memon's sailing controls).
import {terrainHeight} from '../world/layout.js';
import {boatObstacles} from './zones.js';

export const BOAT={accel:8.5,boostAccel:12,maxSpeed:18,boostSpeed:27,brake:11,reverseAccel:3.2,maxReverse:5,
  drag:.3,coast:.7,turnRate:1.2,steerLag:6.5,hullRadius:2.2,shoreDepth:.15};

export function createBoat(id,x,z,heading){return {id,x,z,heading,speed:0,steer:0,yawRate:0,bump:0,wake:0};}

/** Same swell as the ocean vertex shader, so a boat rides the waves it sits on. */
export function waveHeight(x,z,t){const a=x*.031+t*.62,b=z*.043+t*.47,c=(x-z)*.017-t*.38;return Math.sin(a)*.34+Math.sin(b)*.22+Math.sin(c)*.3;}

function aground(x,z){return terrainHeight(x,z)>BOAT.shoreDepth;}

/**
 * @param {ReturnType<typeof createBoat>} b
 * @param {{throttle:number,turn:number,boost?:boolean}} input throttle: 1 forward (W) … -1 brake/reverse (S); turn: -1 left … 1 right
 * @param {number} dt
 */
export function stepBoat(b,input,dt){
  const n={...b};dt=Math.min(dt,.05);
  const boost=!!input.boost&&input.throttle>0,max=boost?BOAT.boostSpeed:BOAT.maxSpeed;
  if(input.throttle>0)n.speed+=(boost?BOAT.boostAccel:BOAT.accel)*input.throttle*Math.max(0,1-n.speed/max)*dt+(n.speed>max?-(n.speed-max)*1.5*dt:0);
  else if(input.throttle<0){if(n.speed>.3)n.speed-=BOAT.brake*dt;else n.speed=Math.max(-BOAT.maxReverse,n.speed-BOAT.reverseAccel*dt);}
  // Water drag while coasting: proportional plus a small constant so the boat glides to a real stop.
  if(!input.throttle){const sg=Math.sign(n.speed),c=BOAT.coast*dt;n.speed-=n.speed*BOAT.drag*dt;n.speed=Math.abs(n.speed)<=c?0:n.speed-sg*c;}
  // Steering: eased input; barely turns when stopped, most responsive at cruise, a touch wider at boost.
  n.steer+=(input.turn-n.steer)*(1-Math.exp(-dt*BOAT.steerLag));
  const auth=Math.min(1,Math.abs(n.speed)/5)*(.25+.75*Math.min(1,Math.abs(n.speed)/3))*(1-.28*Math.max(0,Math.min(1,(Math.abs(n.speed)-17)/10)));
  n.yawRate=n.steer*BOAT.turnRate*Math.max(.12,auth)*(n.speed<-.2?-1:1);
  n.heading+=n.yawRate*dt;
  const fx=Math.sin(n.heading),fz=-Math.cos(n.heading);
  let x=n.x+fx*n.speed*dt,z=n.z+fz*n.speed*dt;
  // Shore: probe the bow (or stern in reverse); bounce back softly rather than beaching.
  const probe=n.speed>=0?3:-2.5;
  if(aground(x+fx*probe,z+fz*probe)||aground(x,z)){x=n.x-fx*Math.sign(n.speed||1)*.15;z=n.z-fz*Math.sign(n.speed||1)*.15;n.bump=Math.min(1,Math.abs(n.speed)/8);n.speed*=-.25;}
  // Piers and fixed obstacles.
  const {piers,circles}=boatObstacles(),r=BOAT.hullRadius;
  for(const g of piers){const rx=x-g.sx,rz=z-g.sz,along=rx*g.dx+rz*g.dz,across=rx*g.dz-rz*g.dx;
    if(along>-2&&along<g.len+r&&Math.abs(across)<g.width/2+r){const push=(g.width/2+r-Math.abs(across))*Math.sign(across||1);
      // End-on hits push back along the pier; side hits push sideways.
      if(along>g.len-.5){const out=along-(g.len+r);x-=g.dx*out;z-=g.dz*out;}else{x+=g.dz*push;z-=g.dx*push;}
      n.bump=Math.max(n.bump,Math.min(1,Math.abs(n.speed)/8));n.speed*=.35;}}
  for(const c of circles){const dx=x-c.x,dz=z-c.z,d=Math.hypot(dx,dz)||1e-4;if(d<c.r+r){x=c.x+dx/d*(c.r+r);z=c.z+dz/d*(c.r+r);n.bump=Math.max(n.bump,Math.min(1,Math.abs(n.speed)/8));n.speed*=.35;}}
  n.x=x;n.z=z;n.bump=Math.max(0,n.bump-dt*2);n.wake+=(Math.min(1,Math.max(0,n.speed)/BOAT.maxSpeed)-n.wake)*(1-Math.exp(-dt*3));
  return n;
}

/** Gently steer a stationary-ish boat onto its mooring pose (used when docking / undocking). */
export function easeToPose(b,pose,t){return {...b,x:b.x+(pose.x-b.x)*t,z:b.z+(pose.z-b.z)*t,heading:b.heading+Math.atan2(Math.sin(pose.heading-b.heading),Math.cos(pose.heading-b.heading))*t,speed:b.speed*(1-t)};}
