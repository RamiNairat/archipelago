import {FLIGHT as F,WORLD} from '../config.js';
import {terrainHeight,fillers,PLATEAU} from '../world/layout.js';
// Arcade flight model, organised like a game loop (after Bruno Simon's folio-2025 phases):
//   intent      -> normalised pitch / roll / throttle / brake commands (player, autopilot or recovery)
//   pre-physics -> attitude springs, coordinated turn rate (or nose-wheel steering), thrust, drag, lift
//   physics     -> airspeed, sink, position integration (fixed 120 Hz substeps)
//   contact     -> wheels meet the ground: touchdown is judged from sink rate, bank, pitch and speed,
//                  then the aircraft rolls on its gear (lift fades, steering goes to the nose wheel)
//   post-physics-> derived telemetry (velocity vector, lift, drag, mode)
// Collision with buildings, trees, cliffs and water runs afterwards in world/collision.js on the swept segment.
// The aircraft always flies along its nose; lift only decides how much it sinks below that path.
export const INITIAL = { x:0,y:9,z:46,vx:0,vy:0,vz:0,heading:0,speed:0,bank:0,pitch:F.groundPitch,rollRate:0,pitchRate:0,yawRate:0,
  throttle:0,setting:F.defaultThrottle,sink:0,assist:0,held:false,grounded:true,recovering:false,recoveryHeading:0,lift:0,drag:0,mode:'ground',
  /** Seconds since the wheels left the ground (drives the gentle climb-out attitude). */
  airT:99,
  /** Seconds of light controls left after a rough landing. */
  rough:0,
  /** Reverse is armed once Q has been released at idle on the ground: pressing Q again goes past idle into reverse. */
  revArm:false,
  /** Seconds after a touchdown during which the wheels stay down unless the pilot pulls up (no skipping off a fast landing). */
  settle:0,
  /** Gear strut compression (m, negative = compressed) and its rate: purely visual suspension. */
  gear:0,gearV:0,
  /** Smoothed brake application 0..1 (airbrake in the air, wheel brakes on the ground). */
  brake:0,
  /** What the wheels are on while grounded: 'runway' | 'grass'. */
  surface:/** @type {'runway'|'grass'} */('runway'),
  /** The latest contact event, for sound, camera and HUD feedback (cleared every step unless new). */
  touch:/** @type {null|{kind:'smooth'|'firm'|'rough'|'crash'|'liftoff'|'rolloff',vs?:number,surface?:string,speed?:number}} */(null) };
export const CRUISE_SPEED=F.cruiseSpeed, WORLD_RADIUS=WORLD.radius;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
/** Aircraft origin height when its wheels are on a plateau runway (gear height above the ground: GEAR_H). */
export const GROUND_Y=INITIAL.y,GEAR_H=GROUND_Y-PLATEAU;

/* ----------------------------------------------------------------- runways */
// Every runway runs north-south (heading 0 or π). hw/hl: half width / half length of the tarmac.
const air=fillers.find(f=>f.id==='airstrip');
export const RUNWAYS=[
  {id:'home',name:'Home base airfield',x:0,z:0,hw:6.5,hl:75},
  {id:'airstrip',name:'The forgotten runway',x:air.x,z:air.z,hw:6,hl:75},
];
const nearRunway=(s,r)=>RUNWAYS.some(p=>Math.hypot(s.x-p.x,s.z-p.z)<r);
export const runwayAt=(x,z,margin=0)=>RUNWAYS.find(r=>Math.abs(x-r.x)<r.hw+margin&&Math.abs(z-r.z)<r.hl+margin)??null;
const FLAT_LO=PLATEAU-.45,FLAT_HI=PLATEAU+.6;
/**
 * What the wheels would stand on here: a runway (always flat, at GROUND_Y), flat plateau grass (follows the
 * ground), or null (beach slope, water, hillside: not somewhere a wheel can roll, so collision handles it).
 */
export function groundAt(x,z){
  if(runwayAt(x,z,1.5))return {surface:'runway',y:GROUND_Y};
  const t=terrainHeight(x,z);
  return t>FLAT_LO&&t<FLAT_HI?{surface:'grass',y:t+GEAR_H}:null;
}

/**
 * @param {typeof INITIAL} state
 * @param {{turn:number,climb:number,throttle?:number,brake?:boolean,hold?:boolean}} input
 *   turn: -1 left … 1 right. climb: -1 nose down (W) … 1 nose up (S). throttle: -1…1 rate (Q / Shift).
 *   brake: Space (airbrake in the air, wheel brakes on the ground).
 * @param {number} dt
 * @param {{x:number,z:number,y?:number}|null} target autopilot target */
export function stepFlight(state,input,dt,target=null){
  let s={...state,touch:null},remaining=Math.min(Math.max(dt,0),0.1),touch=null;
  while(remaining>1e-7){const h=Math.min(remaining,1/120);remaining-=h;s=integrate(s,input,h,target);
    if(s.touch){touch=s.touch;if(touch.kind==='crash')break;}}
  return {...s,touch};
}

/** Spring toward a target with a given stiffness and near-critical damping. Returns [value, rate]. */
function spring(value,rate,target,k,dt){const c=2*Math.sqrt(k)*F.damping;rate+=((target-value)*k-rate*c)*dt;return [value+rate*dt,rate];}

/* ------------------------------------------------------------------ intent */
function intent(s,input,target){
  let turn=clamp(input.turn||0,-1,1),climb=clamp(input.climb||0,-1,1),throttleRate=input.throttle||0,settingGoal=null,brake=!!input.brake,mode='cruise';
  const steerTo=(heading,gain=1.7)=>clamp(wrapAngle(heading-s.heading)*gain,-1,1);
  if(target){
    // Autopilot flies through the same controls as the player, so its turns bank naturally.
    const distance=Math.hypot(target.x-s.x,target.z-s.z);
    turn=steerTo(Math.atan2(target.x-s.x,-(target.z-s.z)));climb=clamp(((target.y??92)-s.y)*.03,-.6,.85);
    settingGoal=distance<160?.42:.7;brake=false;mode='autopilot';
    if(s.y<60){turn=0;climb=.85;settingGoal=.85;} // climb out straight before turning across the airport
  }
  if(s.recovering){climb=Math.max(climb,.6);settingGoal=Math.max(settingGoal??s.setting,.75);if(!input.turn)turn=steerTo(s.recoveryHeading,2);brake=false;mode='recovery';}
  if(!s.grounded&&Math.hypot(s.x,s.z)>WORLD_RADIUS){turn=steerTo(Math.atan2(-s.x,s.z),2);mode='boundary';}
  if(s.y>F.ceiling)climb=Math.min(climb,-clamp((s.y-F.ceiling)/80,0,.8));
  return {turn,climb,throttleRate,settingGoal,brake,mode};
}

/* ------------------------------------------------------------------- step */
/** Nose-wheel steering: sharp at taxi speed, gentle at take-off speed, none when stopped (rad/s at full input). */
const steering=v=>v<.05?0:Math.min(1,v/2.5)*.62/(1+v*.07);

function integrate(s,input,dt,target){
  let grounded=s.grounded;
  // Throttle. On the ground there is an idle detent: holding Q stops at idle; release and press Q again to
  // pull past it into reverse (a reversing propeller, gentle and taxi-speed only). Aloft, idle is the floor.
  const prevSetting=s.setting??F.defaultThrottle,thr=input.throttle??0;
  let revArm=grounded&&(s.revArm||(prevSetting<=F.idleThrottle+1e-6&&thr>=0))&&prevSetting<=F.idleThrottle+1e-6;
  const floor=grounded&&(revArm||prevSetting<F.idleThrottle)?-F.reverseMax:F.idleThrottle;
  let setting=clamp(prevSetting+thr*F.throttleRate*dt,Math.min(floor,prevSetting),1);
  if(!grounded)setting=Math.max(setting,F.idleThrottle);
  if(setting>F.idleThrottle)revArm=false;
  // Hold (H) is an in-flight abstraction; on the ground the same key simply brakes.
  if(input.hold&&!grounded)return hold(s,setting,dt);
  let speed=s.speed,assist=s.assist??0,rough=Math.max(0,(s.rough??0)-dt),settle=Math.max(0,(s.settle??0)-dt),airT=(s.airT??99)+dt,touch=null,surface=s.surface??'runway';
  if(s.held){speed=Math.max(speed,F.cruiseSpeed*.45);assist=1;}
  const cmd=intent(s,input,target);
  if(input.hold&&grounded)cmd.brake=true;
  if(rough>0){const k=.35+.65*(1-rough/.9);cmd.turn*=k;cmd.climb*=k;} // controls go light for a moment after a rough landing
  if(cmd.settingGoal!==null)setting+=(cmd.settingGoal-setting)*(1-Math.exp(-dt*2));
  const brakeGoal=cmd.brake?1:0,brake=(s.brake??0)+(brakeGoal-(s.brake??0))*(1-Math.exp(-dt*6));

  /* pre-physics: attitude */
  // Control authority fades at low airspeed: less bank, and the nose can't be hauled up to hover.
  const auth=grounded?1:clamp((speed-6)/22,.3,1);
  let bankTarget=-cmd.turn*F.maxBank*(.5+.5*auth),pitchTarget=cmd.climb*F.maxPitch*(cmd.climb>0?.35+.65*auth:1);
  if(grounded){
    bankTarget=0;
    // Rotation: pull back (S) above ~80% of rotation speed and the nose comes up on the main gear.
    pitchTarget=F.groundPitch+(speed>F.rotateSpeed*.8?Math.max(0,cmd.climb)*.24:0)+(target&&speed>F.rotateSpeed?.2:0);
  }
  // Just after lift-off, hold a gentle climb attitude until clear of the airfield (unless the pilot says otherwise).
  if(!grounded&&!cmd.climb&&airT<8&&s.y<GROUND_Y+22&&nearRunway(s,200))pitchTarget=.16;
  if(!grounded&&!s.recovering&&speed<F.stallSpeed)pitchTarget=Math.min(pitchTarget,-.14*(F.stallSpeed-speed)/6); // gentle nose drop
  const slowRecovery=s.recovering&&speed<20;
  if(slowRecovery)bankTarget*=speed/20; // no pirouettes while almost stationary
  const [bank,rollRate]=spring(s.bank,s.rollRate,bankTarget,cmd.turn||grounded?F.bankStiffness:F.bankReturn,dt);
  let [pitch,pitchRate]=spring(s.pitch,s.pitchRate,pitchTarget,cmd.climb||grounded?F.pitchStiffness:F.pitchReturn,dt);
  if(grounded&&pitch>.26){pitch=.26;pitchRate=Math.min(pitchRate,0);} // no tail strikes
  // Coordinated turn in the air (the bank decides the turn rate); nose-wheel steering on the ground.
  // (Rolling backwards, the nose wheel steers the other way round, like reversing a car.)
  const yawGoal=grounded?cmd.turn*steering(Math.abs(speed))*Math.sign(speed):slowRecovery?clamp(wrapAngle(s.recoveryHeading-s.heading)*1.5,-.7,.7):F.gravity*Math.tan(-bank)/Math.max(speed,18)*F.turnGain;
  const yawRate=(s.yawRate??0)+(yawGoal-(s.yawRate??0))*(1-Math.exp(-dt*(grounded?8:F.yawLag)));
  const heading=s.heading+yawRate*dt;

  /* pre-physics: forces */
  const throttle=s.throttle+(setting-s.throttle)*(1-Math.exp(-dt*F.spool));
  const thrust=throttle>=0?throttle*F.thrust:throttle/F.reverseMax*F.reverseThrust;
  let drag=F.drag*speed*Math.abs(speed)+F.bankDrag*(1-Math.cos(bank))*Math.min(Math.abs(speed)/10,1);
  if(!grounded)drag+=F.airbrake*speed*brake;
  else if(speed<0)drag+=F.reverseDrag*speed; // reversing stays at walking/taxi pace
  const liftRaw=(Math.max(0,speed)/F.liftSpeed)**2;
  let lift=Math.min(liftRaw,F.maxLift)*(1-F.bankLiftLoss*(1-Math.cos(bank)));
  assist=Math.max(0,assist-dt*(speed>F.cruiseSpeed*.8?1.2:.12));lift=Math.max(lift,assist);
  if(rough>0)lift*=.85; // a bounce comes back down

  /* physics */
  if(!grounded)speed=Math.max(0,speed+(thrust-drag-F.gravity*F.climbGravity*Math.sin(pitch))*dt);
  else{
    // On the wheels speed is signed (backwards when reversing). Rolling resistance and brakes oppose the motion
    // and hold the aircraft still when the engine can't overcome them (no creeping, no jitter around zero).
    const a=thrust-drag,resist=F.rolling*(surface==='grass'?2.5:1)+F.wheelBrake*brake,dir=Math.sign(speed);
    if(Math.abs(speed)<.05)speed=Math.abs(a)<=resist?0:speed+(a-Math.sign(a)*resist)*dt;
    else{const next=speed+(a-dir*resist)*dt;speed=Math.sign(next)!==dir?0:next;}
  }
  let sink=grounded?0:(s.sink??0)+(F.gravity*(1-lift)-(s.sink??0)*F.sinkDamping)*dt;
  if(s.recovering&&s.y<60)sink=Math.min(sink,-6); // climb-out assist after a bump
  const sh=Math.sin(heading),ch=Math.cos(heading),sp=Math.sin(pitch),cp=Math.cos(pitch);
  const vx=sh*(grounded?1:cp)*speed,vz=-ch*(grounded?1:cp)*speed;
  let vy=grounded?0:sp*speed-sink;
  const x=s.x+vx*dt,z=s.z+vz*dt;let y=s.y+vy*dt;
  let gear=s.gear??0,gearV=s.gearV??0;

  /* contact */
  const ground=(grounded||y<GROUND_Y+1.5)?groundAt(x,z):null;
  if(grounded){
    if(!ground){
      // Rolled off the flat (a beach slope or a cliff edge): the wheels lose the ground and it falls.
      grounded=false;sink=0;airT=0;touch={kind:'rolloff',surface};
    }else{
      surface=ground.surface;y=s.y+(ground.y-s.y)*Math.min(1,dt*18);
      // Lift-off: pulled up past rotation speed, or simply fast enough that the wings carry the weight.
      if((speed>F.rotateSpeed&&pitch>F.groundPitch+.08)||(speed>F.liftoffSpeed&&settle<=0)||(target&&speed>F.rotateSpeed)){
        grounded=false;airT=0;assist=Math.max(assist,.95);sink=-Math.max(1,sp*speed*.5);y+=.02;touch={kind:'liftoff',surface};}
    }
  }else if(ground&&y<=ground.y){
    // Touchdown. Judge it on what the pilot actually did: sink rate, bank, pitch and speed.
    const vs=Math.max(0,-vy),b=Math.abs(bank);
    const crash=vs>F.touchCrash||b>F.bankCrash||(pitch<-.28&&vs>3);
    const rougher=vs>F.touchRough||b>F.bankRough||speed>F.touchFast||pitch<-.12;
    surface=ground.surface;y=ground.y;
    if(crash){touch={kind:'crash',vs,surface};grounded=true;speed=0;sink=0;vy=0;}
    else if(rougher&&(s.rough??0)<=0){
      // Bounce: a little hop, wings pushed level, controls light for a moment.
      const up=Math.min(2.6,.5+vs*.32);sink=sp*speed-up;vy=up;y=ground.y+.02;rough=.9;gearV=-vs*.9;
      touch={kind:'rough',vs,surface};
    }else{
      grounded=true;vy=0;sink=0;gearV=-Math.min(vs,5)*.8;assist=0;settle=2;
      touch={kind:vs<F.touchSmooth?'smooth':'firm',vs,surface,speed};
    }
  }
  // Suspension: a stiff, well-damped strut that absorbs the touchdown (visual only).
  gearV+=(-gear*140-gearV*16)*dt;gear=clamp(gear+gearV*dt,-.32,.08);

  /* post-physics */
  const recovering=s.recovering&&(speed<28||y<60);
  const mode=grounded?(Math.abs(speed)<.5?'stopped':speed<0?'reversing':'ground'):cmd.mode!=='cruise'?cmd.mode:speed<F.stallSpeed?'stall':vy>2?'climb':vy<-2?'descent':'cruise';
  return {...s,x,y,z,vx,vy,vz,heading,speed,bank,pitch,rollRate,pitchRate,yawRate,throttle,setting,sink,assist,held:false,
    grounded,recovering,lift,drag,mode,airT,rough,settle,revArm,gear,gearV,brake,surface,touch};
}

/** Hold: an arcade abstraction. Bleed speed, level the wings, keep altitude, idle the engine. */
function hold(s,setting,dt){
  const k=1-Math.exp(-dt*2.6),speed=s.speed*Math.exp(-dt*2.4);
  const [bank,rollRate]=spring(s.bank,s.rollRate,0,4,dt),[pitch,pitchRate]=spring(s.pitch,s.pitchRate,0,4,dt);
  const heading=s.recovering?s.heading+wrapAngle(s.recoveryHeading-s.heading)*k:s.heading;
  const vx=Math.sin(heading)*speed,vz=-Math.cos(heading)*speed;
  return {...s,x:s.x+vx*dt,z:s.z+vz*dt,vx,vy:0,vz,speed,bank,pitch,rollRate,pitchRate,yawRate:(s.yawRate??0)*(1-k),heading,
    throttle:s.throttle+(F.holdThrottle-s.throttle)*k,setting,sink:0,assist:1,held:true,lift:1,drag:0,mode:'hold',brake:0,touch:null};
}

/** A stopped aircraft sitting on a runway, facing along it: used for "reset to the nearest runway". */
export function parkedOn(runway,along=50,heading=0){
  const fz=-Math.cos(heading);
  return {...INITIAL,x:runway.x,z:runway.z-fz*along,heading,setting:0,throttle:0,speed:0,grounded:true,mode:'stopped'};
}
/** The runway closest to a point (for resets after a hard landing). */
export function nearestRunway(x,z){return RUNWAYS.reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<=Math.hypot(b.x-x,b.z-z)?a:b);}
