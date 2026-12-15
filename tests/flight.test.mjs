import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL,stepFlight,wrapAngle} from '../src/aircraft/flight.js';
import {regions,buildings,terrainHeight} from '../src/world/layout.js';
import {resolveCollision,safeCamera,segmentBox} from '../src/world/collision.js';
import {approachTarget,hasArrived} from '../src/world/navigation.js';
const neutral={turn:0,climb:0,boost:false,brake:false};
const airborne={...INITIAL,y:95,vz:-34,speed:34,throttle:.62,grounded:false,pitch:0};
function fly(s,input,seconds,hz=60){for(let i=0;i<seconds*hz;i++)s=stepFlight(s,input,1/hz);return s;}
test('takeoff builds forward speed and lifts naturally without impacts',()=>{let s={...INITIAL};for(let i=0;i<600;i++){const c=resolveCollision(s,stepFlight(s,neutral,1/60));assert.equal(c.impact,null);s=c.state;}assert.ok(s.speed>30);assert.ok(s.y>15);assert.equal(s.grounded,false);});
test('30, 60 and 120 Hz produce consistent velocity integration',()=>{const states=[30,60,120].map(h=>fly({...INITIAL},neutral,10,h));assert.ok(Math.max(...states.map(s=>s.z))-Math.min(...states.map(s=>s.z))<.1);assert.ok(Math.max(...states.map(s=>s.y))-Math.min(...states.map(s=>s.y))<.1);});
test('pitch changes orientation before speed-dependent climb / descent',()=>{const up=fly({...airborne},{...neutral,climb:1},3),down=fly({...airborne},{...neutral,climb:-1},3);assert.ok(up.pitch>.3&&up.vy>5&&up.y>100);assert.ok(down.pitch<-.3&&down.vy<-5&&down.y<85);const first=stepFlight({...airborne},{...neutral,climb:1},1/120);assert.ok(Math.abs(first.y-airborne.y)<.01);});
test('bank builds progressively, turns right, and eases back after release',()=>{const first=stepFlight({...airborne},{...neutral,turn:1},1/60),turned=fly({...airborne},{...neutral,turn:1},4),released=fly(turned,neutral,4);assert.ok(Math.abs(first.bank)<.01);assert.ok(turned.bank<-.5&&turned.heading>.5&&turned.x>10);assert.ok(Math.abs(released.bank)<.02);});
test('Q to idle loses speed and sinks (no hovering); the airbrake slows faster',()=>{const idle=fly({...airborne},{...neutral,throttle:-1},10);assert.ok(idle.setting===0&&idle.speed<20&&idle.vy<-1,`idle ${idle.speed} ${idle.vy}`);
  const plain=fly({...airborne,setting:.3,throttle:.3},neutral,4),braked=fly({...airborne,setting:.3,throttle:.3},{...neutral,brake:true},4);assert.ok(braked.speed<plain.speed-3,`airbrake ${braked.speed} vs ${plain.speed}`);
  // Pulling the nose up at low speed zooms briefly, then the nose drops: no parking in mid-air.
  let s={...airborne,speed:20,setting:0,throttle:0},maxY=s.y;for(let i=0;i<60*8;i++){s=stepFlight(s,{...neutral,climb:1},1/60);maxY=Math.max(maxY,s.y);}assert.ok(maxY-airborne.y<25&&s.y<maxY-5,`hover ${maxY-airborne.y} ${s.y}`);
});
test('hold decelerates to rest, preserves altitude, and resumes smoothly',()=>{let s={...airborne};const held=fly(s,{...neutral,hold:true},5);assert.equal(held.y,s.y);assert.ok(held.speed<.01);assert.ok(Math.hypot(held.x-s.x,held.z-s.z)<16);const still=fly(held,{...neutral,hold:true},10);assert.ok(Math.hypot(still.x-held.x,still.z-held.z)<.01);const one=stepFlight(held,neutral,1/60);assert.ok(Math.hypot(one.x-held.x,one.y-held.y,one.z-held.z)<.5);const resumed=fly(held,neutral,8);assert.ok(resumed.speed>30);assert.ok(held.y-resumed.y<8,`sank ${held.y-resumed.y}`);});
test('autopilot departs the runway and reaches every destination without collision',()=>{for(const target of regions){let s={...INITIAL},arrival=0;for(let i=0;i<7200;i++){const c=resolveCollision(s,stepFlight(s,neutral,1/60,approachTarget(s,target)));assert.equal(c.impact,null,`${target.id}: ${c.impact}`);s=c.state;if(hasArrived(s,target)){arrival=i/60;break;}}assert.ok(arrival>0&&arrival<65,`${target.id} failed to arrive`);console.log(`  runway → ${target.id}: ${arrival.toFixed(1)} s`);}});
test('autopilot completes every inter-island route from varied headings',()=>{for(const from of regions)for(const to of regions){if(from===to)continue;let s={...airborne,x:from.x,z:from.z,heading:1.7,vx:33.7,vz:4.4};let arrived=false;for(let i=0;i<7200;i++){const c=resolveCollision(s,stepFlight(s,neutral,1/60,approachTarget(s,to)));assert.equal(c.impact,null,`${from.id} → ${to.id}: ${c.impact}`);s=c.state;if(hasArrived(s,to)){arrived=true;break;}}assert.ok(arrived,`${from.id} → ${to.id} failed`);}});
test('cancelling autopilot restores manual input without teleporting',()=>{const s=fly({...airborne},neutral,1);const n=stepFlight(s,{...neutral,turn:-1},1/60,null);assert.ok(Math.hypot(n.x-s.x,n.y-s.y,n.z-s.z)<1);assert.ok(n.bank>s.bank);});
test('swept collision stops flight before building, hangar and tower surfaces',()=>{for(const b of buildings){const old={...airborne,x:b.x,y:b.y+Math.min(8,b.h/2),z:b.z+b.d/2+15};const next={...old,z:b.z-30,vz:-100,speed:100};const c=resolveCollision(old,next);assert.ok(c.impact,`${b.id} missed`);assert.ok(c.state.z>b.z+b.d/2+4);const recover=resolveCollision(c.state,stepFlight(c.state,{...neutral,hold:true},1/60));assert.equal(recover.impact,null,`${b.id} remains stuck`);}});
test('terrain and water impacts recover above the surface without losing position',()=>{for(const p of [{x:0,z:0},{x:300,z:-300},{x:-474,z:-420}]){const y=terrainHeight(p.x,p.z);const old={...airborne,...p,y:y+12,vy:-30};const c=resolveCollision(old,{...old,y:y-1});assert.ok(c.impact);assert.ok(c.state.y>y+3);assert.ok(Math.hypot(c.state.x-old.x,c.state.z-old.z)<.1);assert.ok(c.state.vy>0);}});
test('camera shortens before an obstacle and stays above terrain',()=>{const from={x:-31,y:13,z:15},desired={x:-31,y:13,z:-40};const cam=safeCamera(from,desired);assert.ok(cam.z>-7);assert.ok(cam.y>terrainHeight(cam.x,cam.z));const ground=safeCamera({x:0,y:20,z:0},{x:0,y:-5,z:15});assert.ok(ground.y>=terrainHeight(ground.x,ground.z)+2);});
test('soft ceiling and boundary contain long flights without position snaps',()=>{let s={...airborne},maxY=0,maxR=0;for(let i=0;i<180*60;i++){const next=stepFlight(s,{...neutral,climb:1,boost:true},1/60);assert.ok(Math.hypot(next.x-s.x,next.y-s.y,next.z-s.z)<1);s=next;maxY=Math.max(maxY,s.y);maxR=Math.max(maxR,Math.hypot(s.x,s.z));}assert.ok(maxY<270,`ceiling ${maxY}`);assert.ok(maxR<2000,`boundary ${maxR}`);});
test('large delta is bounded; angle normalization and sweep remain finite',()=>{const s=stepFlight({...airborne},neutral,10);assert.ok(Math.abs(s.z-airborne.z)<4);assert.ok(Math.abs(wrapAngle(Math.PI*4+.2)-.2)<1e-10);assert.equal(segmentBox({x:20,y:20,z:20},{x:30,y:30,z:30},{x:0,y:0,z:0,hx:1,hy:1,hz:1}),null);});
test('ground and water recovery can resume without an immediate second impact',()=>{for(const p of [{x:0,y:7,z:0},{x:300,y:-1,z:300}]){let s={...INITIAL,...p,grounded:false};s=resolveCollision({...s,y:30},s).state;s=fly(s,{...neutral,hold:true},5);for(let i=0;i<600;i++){const c=resolveCollision(s,stepFlight(s,neutral,1/60));assert.equal(c.impact,null);s=c.state;}assert.ok(s.speed>30);}});
test('obstacle recovery turns clear during hold, then resumes safely',()=>{let s={...airborne,x:-31,y:14,z:15};s=resolveCollision(s,{...s,z:-20}).state;s=fly(s,{...neutral,hold:true},5);for(let i=0;i<300;i++){const c=resolveCollision(s,stepFlight(s,neutral,1/60));assert.equal(c.impact,null);s=c.state;}assert.ok(s.speed>25);});
import {FLIGHT} from '../src/config.js';
import {obstacles,trees,islands} from '../src/world/layout.js';
test('world pacing: home to each destination and neighbouring destinations stay within 8-20 s at cruise',()=>{
  const home=regions[0],ring=regions.slice(1).sort((a,b)=>Math.atan2(a.x,-a.z)-Math.atan2(b.x,-b.z));
  for(const r of ring){const s=Math.hypot(r.x-home.x,r.z-home.z)/FLIGHT.cruiseSpeed;assert.ok(s>7&&s<13,`home → ${r.id}: ${s.toFixed(1)} s`);}
  ring.forEach((r,i)=>{const n=ring[(i+1)%ring.length],s=Math.hypot(r.x-n.x,r.z-n.z)/FLIGHT.cruiseSpeed;assert.ok(s>7&&s<14,`${r.id} → ${n.id}: ${s.toFixed(1)} s`);});
});
test('no destination crossing leaves more than ~9 s of open water without a landmark in view',()=>{
  const land=islands.filter(i=>i.kind!=='far');
  for(const a of regions)for(const b of regions){if(a===b)continue;const len=Math.hypot(b.x-a.x,b.z-a.z);
    for(let d=0;d<len;d+=20){const x=a.x+(b.x-a.x)*d/len,z=a.z+(b.z-a.z)*d/len;const nearest=Math.min(...land.map(i=>Math.hypot(i.x-x,i.z-z)-Math.max(i.rx,i.rz)));
      assert.ok(nearest<FLIGHT.cruiseSpeed*9,`${a.id} → ${b.id} gap at ${d} m (${nearest.toFixed(0)} m to land)`);}}
});
test('throttle input moves the persistent setting and cruise speed follows it',()=>{
  const up=fly({...airborne},{...neutral,throttle:1},3),down=fly({...airborne},{...neutral,throttle:-1},3);
  assert.ok(up.setting>.9&&down.setting<.2);const fast=fly(up,neutral,6),slow=fly(down,neutral,6);assert.ok(fast.speed>slow.speed+8,`${fast.speed} vs ${slow.speed}`);
  const kept=fly(up,neutral,2);assert.ok(Math.abs(kept.setting-up.setting)<1e-9,'setting persists without input');
});
test('trees and buildings keep the runway corridor and every structure clear',()=>{
  for(const t of trees)if(Math.abs(t.x)<17&&Math.abs(t.z)<120)assert.fail(`tree on runway corridor at ${t.x.toFixed(0)},${t.z.toFixed(0)}`);
  for(const b of buildings)for(const t of trees)assert.ok(!(Math.abs(t.x-b.x)<b.w/2+2&&Math.abs(t.z-b.z)<b.d/2+2),`tree inside ${b.id}`);
  assert.ok(obstacles.every(o=>Number.isFinite(o.x+o.y+o.z+o.hx+o.hy+o.hz)));
});

test('flight feel: level cruise holds altitude and released controls return to level',()=>{
  const c=fly({...airborne},neutral,20);assert.ok(Math.abs(c.y-airborne.y)<1,`cruise drift ${c.y-airborne.y}`);assert.ok(Math.abs(c.speed-34)<1.5);
  const banked=fly({...airborne},{...neutral,turn:1},3);assert.ok(banked.bank<-.6&&banked.bank>-.75,`bank ${banked.bank}`);
  const lvl=fly(banked,neutral,3);assert.ok(Math.abs(lvl.bank)<.03&&Math.abs(lvl.rollRate)<.05,'auto-level');
  const up=fly({...airborne},{...neutral,climb:1},3),rel=fly(up,neutral,4);assert.ok(Math.abs(rel.pitch)<.03,'pitch auto-centres');
});
test('flight feel: a full 360 at max bank takes 9-14 s and costs little altitude',()=>{let s={...airborne},t=0;while(s.heading<Math.PI*2&&t<30){s=stepFlight(s,{...neutral,turn:1},1/60);t+=1/60;}assert.ok(t>9&&t<14,`${t}`);assert.ok(airborne.y-s.y<6);});
test('flight feel: climbs bleed speed, dives gain it, no instant altitude change',()=>{const c=fly({...airborne},{...neutral,climb:1},5),d=fly({...airborne},{...neutral,climb:-1},3);assert.ok(c.speed<32&&c.y>airborne.y+30);assert.ok(d.speed>36&&d.y<airborne.y-20);const one=stepFlight({...airborne},{...neutral,climb:1},1/60);assert.ok(Math.abs(one.y-airborne.y)<.05);});
test('takeoff: stays on the runway until rotation speed, then climbs clear of the airfield',()=>{let s={...INITIAL},left=0;for(let i=0;i<900;i++){s=stepFlight(s,neutral,1/60);if(!s.grounded&&!left)left=i/60;if(s.grounded)assert.ok(s.y<INITIAL.y+.81);}assert.ok(left>3&&left<7,`lift-off ${left}`);assert.ok(s.y>25);});
import {boatRoutes} from '../src/world/layout.js';
test('boat routes stay in open water with clearance',()=>{for(const r of boatRoutes){const p=r.pts;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];for(let t=0;t<=1;t+=.05){const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;for(const [dx,dz] of [[0,0],[12,0],[-12,0],[0,12],[0,-12]])assert.ok(terrainHeight(x+dx,z+dz)<.2,`${r.kind} route hits land near ${x.toFixed(0)},${z.toFixed(0)}`);}}}});
