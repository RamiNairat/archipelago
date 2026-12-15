import * as THREE from 'three';
import {safeCamera} from './collision';
import type {INITIAL} from '../aircraft/flight';
// The View system (chase camera), kept separate from the flight model like Bruno Simon's View:
// a critically damped spring follows a point behind a lagged heading, the look point leads the nose,
// distance and FOV breathe with airspeed, the horizon leans a little with the bank, and impacts
// kick a damped roll instead of shaking the position.
type Flight=typeof INITIAL;
const CAM={stiffness:26,headingLag:3.2,lookRate:9,rollShare:.2,rollStiffness:12,baseDistance:13.5,speedDistance:.2,baseRise:3.6,fov:52,fovBoost:10};
export class ChaseView{
  pos=new THREE.Vector3();vel=new THREE.Vector3();look=new THREE.Vector3();desired=new THREE.Vector3();lookTarget=new THREE.Vector3();
  heading=0;roll=0;rollVel=0;fov=CAM.fov;initialised=false;initialisedFrames=0;last=new THREE.Vector3();tmp=new THREE.Vector3();offset=new THREE.Vector3();hasOffset=false;
  kick(strength=1){this.rollVel+=(Math.random()<.5?-1:1)*.9*strength;}
  /** Touchdown: the camera dips with the aircraft and springs back (vertical, no shake). */
  bump(strength=1){this.vel.y-=2.4*strength;}
  /** 0 in cruise, 1 low and slow on approach or rolling on the ground: the camera steadies for landing. */
  land=0;
  reset(s:Flight){this.heading=s.heading;this.initialised=false;this.hasOffset=false;this.initialisedFrames=0;this.last.set(s.x,s.y,s.z);}
  update(camera:THREE.PerspectiveCamera,s:Flight,dt:number,reduced:boolean){
    // Landing: low and slow (or on the wheels) the camera lags less, leans less with the bank, and looks further
    // down the runway so height and alignment are easy to judge.
    const agl=s.y-9,landGoal=s.grounded?1:THREE.MathUtils.smoothstep(-agl,-45,-6)*THREE.MathUtils.smoothstep(-s.speed,-36,-24);
    this.land+=(landGoal-this.land)*(1-Math.exp(-dt*1.5));const L=this.land;
    // Rotational lag: the camera heading trails the aircraft so turns read as turns.
    this.heading+=Math.atan2(Math.sin(s.heading-this.heading),Math.cos(s.heading-this.heading))*(1-Math.exp(-dt*(CAM.headingLag+L*1.8)));
    const speedT=THREE.MathUtils.smoothstep(s.speed,20,50);
    const dist=CAM.baseDistance+speedT*CAM.speedDistance*30,rise=THREE.MathUtils.lerp(2.8,CAM.baseRise,THREE.MathUtils.smoothstep(s.y,9,16))-Math.sin(s.pitch)*dist*.55*THREE.MathUtils.smoothstep(s.y,9,14);
    this.desired.set(s.x-Math.sin(this.heading)*dist,s.y+rise,s.z+Math.cos(this.heading)*dist);
    this.desired.copy(safeCamera({x:s.x,y:s.y+1.5,z:s.z},this.desired) as THREE.Vector3);
    const ahead=10+L*4;this.lookTarget.set(s.x+Math.sin(s.heading)*ahead,s.y+1.2+Math.sin(s.pitch)*6*(1-L*.6)-L*2.7,s.z-Math.cos(s.heading)*ahead);
    if(!this.initialised){this.pos.copy(camera.position);this.look.copy(this.lookTarget);this.vel.set(0,0,0);this.initialised=true;}
    // Teleports (reset to runway, respawn) snap instead of sweeping the camera across the map.
    const jumped=this.last.distanceTo(this.tmp.set(s.x,s.y,s.z))>40;this.last.copy(this.tmp);
    if(jumped&&this.initialisedFrames++>0){this.heading=s.heading;this.pos.copy(this.desired);this.hasOffset=false;this.vel.set(0,0,0);this.look.copy(this.lookTarget);}
    if(!jumped)this.initialisedFrames++;
    // Critically damped positional spring.
    // The spring acts on the camera's OFFSET from the aircraft, not its world position, so it never falls
    // behind at speed (a world-space spring lags by v·c/k: ~18 m at boost). Turns still read via the lagged heading.
    const k=CAM.stiffness+L*10,c=2*Math.sqrt(k);
    this.tmp.set(s.x,s.y,s.z);if(!this.hasOffset){this.offset.copy(this.pos).sub(this.tmp);this.hasOffset=true;}
    const goal=this.desired.clone().sub(this.tmp);
    this.vel.addScaledVector(goal.sub(this.offset),k*dt).addScaledVector(this.vel,-c*dt);
    this.offset.addScaledVector(this.vel,dt);this.pos.copy(this.tmp).add(this.offset);
    this.look.lerp(this.lookTarget,1-Math.exp(-dt*CAM.lookRate));
    // Horizon lean follows the bank on a spring; impact kicks add to it.
    const rollTarget=reduced?0:s.bank*CAM.rollShare*(1-.55*L);
    this.rollVel+=((rollTarget-this.roll)*CAM.rollStiffness-this.rollVel*2*Math.sqrt(CAM.rollStiffness)*.8)*dt;this.roll+=this.rollVel*dt;
    this.fov=THREE.MathUtils.damp(this.fov,CAM.fov+speedT*CAM.fovBoost,3,dt);
    camera.position.copy(this.pos);camera.lookAt(this.look);camera.rotateZ(this.roll);
    if(Math.abs(camera.fov-this.fov)>.01){camera.fov=this.fov;camera.updateProjectionMatrix();}
  }
}

/* ------------------------------------------------------------------ follow */
// Third-person camera for the pilot on foot and at a boat's helm: a spring arm the visitor can orbit
// by dragging and zoom with the wheel. It drifts back behind the character a moment after they stop
// steering it, and stays clear of buildings and above the water.
type Actor={x:number;y:number;z:number;heading:number;speed:number};
export type FollowRig={distance:number;min:number;max:number;height:number;pitch:number;fov:number;recentre:number;speedPull:number};
export const RIGS:Record<'foot'|'boat',FollowRig>={
  foot:{distance:6.6,min:3.2,max:14,height:1.5,pitch:.28,fov:50,recentre:1.6,speedPull:.12},
  boat:{distance:8.6,min:5.5,max:18,height:1.45,pitch:.17,fov:53,recentre:1.2,speedPull:.1},
};
export class FollowCam{
  yaw=0;pitch=.3;zoom=1;lastDrag=-10;clock=0;pos=new THREE.Vector3();vel=new THREE.Vector3();look=new THREE.Vector3();
  desired=new THREE.Vector3();focus=new THREE.Vector3();fov=50;initialised=false;rig:FollowRig=RIGS.foot;aimYaw:number|null=null;
  // Live rig values ease toward the target rig, so walking -> boat (and back) never jumps.
  dist=6.6;height=1.5;basePitch=.28;speedK=0;private tmp=new THREE.Vector3();private target=new THREE.Vector3();private hasTarget=false;
  reset(camera:THREE.PerspectiveCamera,yaw:number,rig:FollowRig){this.yaw=yaw;this.rig=rig;this.pitch=rig.pitch;this.dist=rig.distance;this.height=rig.height;this.basePitch=rig.pitch;
    this.pos.copy(camera.position);this.vel.set(0,0,0);this.fov=camera.fov;this.initialised=false;this.hasTarget=false;}
  setRig(rig:FollowRig){this.rig=rig;}
  /** Swing round to look along a heading (e.g. back towards land after stepping off a boat). */
  aim(yaw:number){this.aimYaw=yaw;this.lastDrag=-10;}
  drag(dx:number,dy:number){this.aimYaw=null;this.yaw+=dx*.0065;this.pitch=THREE.MathUtils.clamp(this.pitch+dy*.0045,.02,1.15);this.lastDrag=this.clock;}
  wheel(dy:number){this.zoom=THREE.MathUtils.clamp(this.zoom*Math.exp(dy*.0012),this.rig.min/this.rig.distance,this.rig.max/this.rig.distance);}
  update(camera:THREE.PerspectiveCamera,a:Actor,dt:number,reduced:boolean,ground:(x:number,z:number)=>number){
    this.clock+=dt;const rig=this.rig,e=1-Math.exp(-dt*2.2);
    this.dist+=(rig.distance-this.dist)*e;this.height+=(rig.height-this.height)*e;this.basePitch+=(rig.pitch-this.basePitch)*e;
    // The target point is smoothed on its own (critically damped feel): hand-offs between actors glide.
    if(!this.hasTarget){this.target.set(a.x,a.y,a.z);this.hasTarget=true;}
    const tk=1-Math.exp(-dt*(reduced?14:10));this.target.x+=(a.x-this.target.x)*tk;this.target.z+=(a.z-this.target.z)*tk;this.target.y+=(a.y-this.target.y)*(1-Math.exp(-dt*6));
    if(this.target.distanceToSquared(this.tmp.set(a.x,a.y,a.z))>400)this.target.set(a.x,a.y,a.z);
    // Auto-recentre behind the direction of travel, only while moving and not being steered by hand.
    const sp=Math.abs(a.speed);
    if(this.aimYaw!==null){const d=Math.atan2(Math.sin(this.aimYaw-this.yaw),Math.cos(this.aimYaw-this.yaw));this.yaw+=d*(1-Math.exp(-dt*2.6));if(Math.abs(d)<.02)this.aimYaw=null;}
    else if(this.clock-this.lastDrag>rig.recentre&&sp>.6){
      const rate=Math.min(1,sp/5)*(reduced?1.2:1.7);const goal=a.speed<-.2?a.heading+Math.PI:a.heading;
      this.yaw+=Math.atan2(Math.sin(goal-this.yaw),Math.cos(goal-this.yaw))*(1-Math.exp(-dt*rate));
      this.pitch+=(this.basePitch-this.pitch)*(1-Math.exp(-dt*rate*.6));
    }
    // Pull back a little with speed (feels faster, shows more of what's ahead).
    this.speedK+=(Math.min(1,sp/20)-this.speedK)*(1-Math.exp(-dt*1.5));
    const dist=this.dist*this.zoom*(1+this.speedK*rig.speedPull*4),cp=Math.cos(this.pitch);
    this.focus.set(this.target.x,this.target.y+this.height,this.target.z);
    this.desired.set(this.target.x-Math.sin(this.yaw)*cp*dist,this.target.y+this.height+Math.sin(this.pitch)*dist,this.target.z+Math.cos(this.yaw)*cp*dist);
    this.desired.copy(safeCamera(this.focus,this.desired,.8) as THREE.Vector3);
    const floor=Math.max(ground(this.desired.x,this.desired.z),.9)+.7;if(this.desired.y<floor)this.desired.y=floor;
    if(!this.initialised){this.look.copy(this.focus);this.initialised=true;}
    // Teleports (return to aircraft, respawns) snap rather than sweeping through the world.
    if(this.pos.distanceTo(this.desired)>60){this.pos.copy(this.desired);this.vel.set(0,0,0);this.look.copy(this.focus);}
    // Critically damped spring on position, sub-stepped so it stays stable on slow frames.
    const k=reduced?60:38,c=2*Math.sqrt(k),steps=Math.ceil(dt/(1/120));const h=dt/steps;
    for(let i=0;i<steps;i++){this.vel.addScaledVector(this.tmp.copy(this.desired).sub(this.pos),k*h).addScaledVector(this.vel,-c*h);this.pos.addScaledVector(this.vel,h);}
    if(this.pos.y<floor)this.pos.y=floor;
    this.look.lerp(this.focus,1-Math.exp(-dt*16));
    this.fov=THREE.MathUtils.damp(this.fov,rig.fov+this.speedK*6,3,dt);
    camera.position.copy(this.pos);camera.lookAt(this.look);
    if(Math.abs(camera.fov-this.fov)>.01){camera.fov=this.fov;camera.updateProjectionMatrix();}
  }
}

/** Short cross-fade between two camera controllers so hand-offs never cut. */
export class CameraBlend{
  t=1;duration=.9;pos=new THREE.Vector3();quat=new THREE.Quaternion();fov=50;private q=new THREE.Quaternion();
  start(camera:THREE.PerspectiveCamera,duration=.9){this.pos.copy(camera.position);this.quat.copy(camera.quaternion);this.fov=camera.fov;this.t=0;this.duration=duration;}
  apply(camera:THREE.PerspectiveCamera,dt:number){
    if(this.t>=1)return;this.t=Math.min(1,this.t+dt/this.duration);const e=this.t*this.t*(3-2*this.t);
    camera.position.lerpVectors(this.pos,camera.position,e);this.q.copy(camera.quaternion);camera.quaternion.slerpQuaternions(this.quat,this.q,e);
    const fov=this.fov+(camera.fov-this.fov)*e;if(Math.abs(camera.fov-fov)>.01){camera.fov=fov;camera.updateProjectionMatrix();}
  }
}
