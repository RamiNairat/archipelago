import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL,stepFlight,GROUND_Y,RUNWAYS,groundAt,parkedOn,nearestRunway} from '../src/aircraft/flight.js';
import {resolveCollision} from '../src/world/collision.js';
import {FLIGHT} from '../src/config.js';

// Manual landing: nothing here presses a "land" button. The aircraft is put on short final with a given
// sink rate / bank / speed and flown by plain inputs; the flight model decides what happens.
const N={turn:0,climb:0},dt=1/60;
const home=RUNWAYS[0];
/** Short final over the home runway, heading north, `h` metres above the wheels-on-tarmac height. */
function final({h=.25,speed=22,vs=1,bank=0,pitch=.05,throttle=.2,z=40}={}){
  const sink=Math.sin(pitch)*speed+vs;
  return {...INITIAL,x:home.x,z:home.z+z,y:GROUND_Y+h,speed,pitch,bank,sink,throttle,setting:throttle,grounded:false,airT:99,assist:0,mode:'descent'};
}
function until(s,input,cond,max=20){const events=[];for(let i=0;i<max*60;i++){const c=resolveCollision(s,stepFlight(s,typeof input==='function'?input(s):input,dt));assert.equal(c.impact,null,`impact: ${c.impact}`);s=c.state;if(s.touch)events.push(s.touch);if(cond(s))return {s,events,t:i*dt};}return {s,events,t:max};}

test('a gentle touchdown rolls on: smooth, wheels on the tarmac, no bounce, speed kept',()=>{
  const r=until(final({vs:.8}),N,s=>s.grounded);const td=r.events.find(e=>e.kind!=='liftoff');
  assert.ok(td&&td.kind==='smooth',JSON.stringify(td));assert.ok(r.s.speed>18,'keeps rolling');
  let s=r.s;for(let i=0;i<120;i++){s=stepFlight(s,N,dt);assert.ok(s.grounded,'stays down');assert.equal(s.y,GROUND_Y);}
});
test('firmer arrivals are judged by sink rate: firm, rough (a small bounce), and a truly hard one resets',()=>{
  const firm=until(final({vs:2.8}),N,s=>s.grounded).events[0];assert.equal(firm.kind,'firm');
  const rough=until(final({vs:5.5}),N,s=>!!s.touch);assert.equal(rough.s.touch.kind,'rough');assert.ok(!rough.s.grounded&&rough.s.vy>0,'hops');
  const settle=until(rough.s,N,s=>s.grounded,6);assert.ok(settle.s.grounded,'settles after the bounce');assert.ok(!settle.events.some(e=>e.kind==='crash'));
  const hard=until(final({vs:12}),N,s=>!!s.touch);assert.equal(hard.s.touch.kind,'crash');
});
test('a slightly banked touchdown is fine; a wing-low arrival is rough',()=>{
  assert.notEqual(until(final({vs:1.5,bank:.2}),N,s=>!!s.touch&&s.touch.kind!=='liftoff').s.touch.kind,'rough');
  assert.equal(until(final({vs:1.5,bank:.45,h:.05}),N,s=>!!s.touch).s.touch.kind,'rough');
});
test('ground roll: lift fades, Space brakes to a stop well within the runway; without brakes it rolls much further',()=>{
  const down=until(final({vs:1,z:62}),N,s=>s.grounded).s;const z0=down.z;
  const braked=until(down,{...N,throttle:-1,brake:true},s=>s.speed<.05,20),free=until(down,{...N,throttle:-1},s=>s.speed<.05,60);
  const db=z0-braked.s.z,df=z0-free.s.z;assert.ok(db<70,`braking distance ${db.toFixed(0)} m`);assert.ok(df>db*1.6,`free roll ${df.toFixed(0)} vs braked ${db.toFixed(0)}`);
  assert.ok(braked.s.grounded&&braked.s.speed>=0&&braked.s.mode==='stopped');
});
test('taxi: throttle rolls it, nose-wheel steering turns it, it never reverses or leaves the ground',()=>{
  let s=parkedOn(home,50,0);const h0=s.heading;
  const a=until(s,{...N,throttle:1},x=>x.setting>=.22,3).s;
  s=until(a,{...N,turn:1},x=>Math.abs(x.heading-h0)>Math.PI/2,15).s;assert.ok(Math.abs(s.heading-h0)>Math.PI/2,'turned');assert.ok(s.grounded&&s.speed<14,`taxi speed ${s.speed}`);
  s=until(s,{...N,throttle:-1,brake:true},x=>x.speed<.02,10).s;assert.ok(s.speed>=0&&s.grounded);
});
test('take-off is flown: full power rolls it, and it leaves the ground before the runway ends',()=>{
  for(const r of RUNWAYS){let s=parkedOn(r,50,0);
    const pull=until(s,x=>({...N,throttle:1,climb:x.speed>FLIGHT.rotateSpeed-1?1:0}),x=>!x.grounded,20);
    assert.ok(!pull.s.grounded&&r.z-pull.s.z<r.hl-10,`${r.id}: pulled lift-off ${(r.z-pull.s.z).toFixed(0)} m past centre`);
    const hands=until(s,{...N,throttle:1},x=>!x.grounded,20);assert.ok(hands.s.speed>=FLIGHT.liftoffSpeed-.5,'without a pull it only flies off once the wings carry it');
    assert.ok(r.z-hands.s.z<r.hl,`${r.id}: natural lift-off before the end`);}
});
test('the very first departure from the spawn still flies itself off (visitors can just press take flight)',()=>{
  const r=until({...INITIAL},N,s=>!s.grounded,12);assert.ok(!r.s.grounded&&r.t>3&&r.t<7,`lift-off ${r.t.toFixed(1)} s`);assert.ok(-r.s.z<home.hl-5);
});
test('rolling off the flat onto a slope leaves the ground (collision takes over), never a crash',()=>{
  let s={...parkedOn(home,50,Math.PI),setting:.35,throttle:.35};let off=false;
  for(let i=0;i<60*30&&!off;i++){const n=stepFlight(s,N,dt);if(n.touch?.kind==='rolloff')off=true;s=resolveCollision(s,n).state;}
  assert.ok(off,'rolled off the plateau');
});
test('grass on a flat plateau is landable (and marked as grass); water and slopes are not',()=>{
  assert.equal(groundAt(0,0).surface,'runway');assert.equal(groundAt(14,-20).surface,'grass');assert.equal(groundAt(0,200),null);assert.equal(groundAt(0,88),null);
  const r=until({...final({vs:1}),x:14,z:-20},N,s=>s.grounded);assert.equal(r.events[0].surface,'grass');
});
test('reset checkpoint: nearest runway, stopped, facing along it',()=>{const r=nearestRunway(470,420);assert.equal(r.id,'airstrip');const p=parkedOn(r,50,0);assert.ok(p.grounded&&p.speed===0&&p.x===r.x&&p.z===r.z+50);});
test('too fast is rough; a quick but fine touchdown stays on the wheels instead of skipping off',()=>{
  assert.equal(until(final({speed:44,vs:1,h:.05}),N,s=>!!s.touch).s.touch.kind,'rough');
  const quick=until(final({speed:31,vs:1.2}),N,s=>s.grounded);let s=quick.s;
  for(let i=0;i<90;i++){s=stepFlight(s,{...N,throttle:-1},dt);assert.ok(s.grounded,`skipped off at ${s.speed.toFixed(1)} m/s`);}
});
test('reverse on the ground: Q stops at idle; release and Q again pulls past it into a gentle reverse',()=>{
  const at=(s,input,sec)=>{for(let i=0;i<sec*60;i++)s=stepFlight(s,input,dt);return s;};
  let s=parkedOn(home,20,0);const z0=s.z;
  s=at(s,{...N,throttle:-1},2);assert.equal(s.setting,0,'held Q stops at the idle detent');assert.equal(s.speed,0);
  s=at(s,N,.1);s=at(s,{...N,throttle:-1},1.5);assert.ok(s.setting<-.2,`reverse set ${s.setting}`);
  s=at(s,N,8);assert.ok(s.grounded&&s.speed<-1.5&&s.speed>-5,`reversing at ${s.speed.toFixed(2)} m/s`);assert.ok(s.z>z0+5,'moved backwards (south) while facing north');
  assert.equal(Math.abs(Math.sin(s.heading))<1e-9,true,'straight back with no steering');
  // Steering is mirrored going backwards (like a car): right input swings the nose left.
  const turned=at(s,{...N,turn:1},2);assert.ok(turned.heading<s.heading-.1,`heading ${turned.heading.toFixed(2)}`);
  // Brakes hold it, Shift drives forward again.
  const held=at(s,{...N,brake:true},2);assert.equal(held.speed,0);
  const fwd=at(s,{...N,throttle:1},4);assert.ok(fwd.setting>0&&fwd.speed>0,'Shift brings it forward');
});
test('reverse never reaches the air: no reverse aloft, and lifting off clears it',()=>{
  let s=final({vs:1});for(let i=0;i<120;i++)s=stepFlight(s,{...N,throttle:-1},dt);assert.ok(s.setting>=0);
  let g=parkedOn(home,20,0);for(let i=0;i<60*6;i++)g=stepFlight(g,{...N,throttle:i<60?-1:i<70?0:-1},dt);assert.ok(g.grounded&&g.speed<0);
});
