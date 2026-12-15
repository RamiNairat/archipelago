import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL,stepFlight} from '../src/aircraft/flight.js';
import {terrainHeight,buildings,secrets} from '../src/world/layout.js';
import {resolveCollision} from '../src/world/collision.js';
import {landingZones,docks,mooring,walkable,surfaceHeight,boatSpawns,GROUND_Y,WATER_EDGE} from '../src/traversal/zones.js';
import {createWalker,stepWalker,WALK} from '../src/traversal/walker.js';
import {createBoat,stepBoat,BOAT} from '../src/traversal/boat.js';

const run=(n,f)=>{for(let i=0;i<n;i++)f(i);};

test('every dock has open water on both mooring sides and a walkable step',()=>{
  for(const d of docks)for(const side of [1,-1]){const m=mooring(d,side);
    assert.ok(terrainHeight(m.x,m.z)<=.15,`${d.id} side ${side} moors on land`);
    assert.ok(walkable(m.step.x,m.step.z),`${d.id} step not walkable`);
    assert.ok(Math.abs(surfaceHeight(m.step.x,m.step.z)-1.5)<.01,`${d.id} step not on the deck`);}
  for(const s of boatSpawns)assert.ok(docks.some(d=>d.id===s.dock));
});

test('on foot: walks, jogs faster, and never steps into the sea',()=>{
  let w=createWalker(0,30);run(180,()=>{w=stepWalker(w,{x:0,z:1},1/60);});
  const walked=w.z-30;assert.ok(walked>11&&walked<15,`walked ${walked.toFixed(1)} m in 3 s`);
  let j=createWalker(0,30);run(180,()=>{j=stepWalker(j,{x:0,z:1,run:true},1/60);});assert.ok(j.z-30>walked*1.5,`jogged ${(j.z-30).toFixed(1)}`);
  // March towards the ocean in several directions for a long time: always ends on walkable ground.
  for(const [x,z,dx,dz] of [[0,30,0,1],[0,0,1,0],[0,0,-1,-.2],[-30,60,-.3,1]]){let v=createWalker(x,z);run(60*40,()=>{v=stepWalker(v,{x:dx,z:dz,run:true},1/60);});
    assert.ok(walkable(v.x,v.z)&&terrainHeight(v.x,v.z)>WATER_EDGE-.01||surfaceHeight(v.x,v.z)>=1.5,`walker ended in the sea at ${v.x.toFixed(1)},${v.z.toFixed(1)}`);}
});

test('on foot: buildings and the parked aircraft are solid',()=>{
  const terminal=buildings.find(b=>b.kind==='terminal');let w=createWalker(terminal.x+terminal.w/2+4,terminal.z);
  run(300,()=>{w=stepWalker(w,{x:-1,z:0},1/60);});assert.ok(w.x>terminal.x+terminal.w/2,'stopped at the wall');
  const plane={x:0,z:-4,hx:.85,hz:3,heading:0};let p=createWalker(-4,-4);run(300,()=>{p=stepWalker(p,{x:1,z:0},1/60,{boxes:[plane]});});assert.ok(p.x<-.85-WALK.radius+.05,'stopped at the fuselage');
});

test('on foot: a dock can be walked to its end but not off it',()=>{
  const d=docks.find(d=>d.id==='marina');let w=createWalker(d.sx+d.dx*1,d.sz+d.dz*1);
  run(60*12,()=>{w=stepWalker(w,{x:d.dx,z:d.dz},1/60);});
  const along=(w.x-d.sx)*d.dx+(w.z-d.sz)*d.dz;assert.ok(along>d.len-1.5&&along<=d.len+.01,`along ${along.toFixed(2)}`);assert.ok(Math.abs(w.y-1.5)<.05);
});

test('boat: accelerates, tops out, boosts, brakes, and steers only when moving',()=>{
  let b=createBoat('t',0,560,Math.PI/2);run(60*12,()=>{b=stepBoat(b,{throttle:1,turn:0},1/60);});
  assert.ok(b.speed>BOAT.maxSpeed*.85&&b.speed<=BOAT.maxSpeed+.01,`cruise ${b.speed.toFixed(1)}`);
  run(60*8,()=>{b=stepBoat(b,{throttle:1,turn:0,boost:true},1/60);});assert.ok(b.speed>BOAT.maxSpeed+3,`boost ${b.speed.toFixed(1)}`);
  run(60*4,()=>{b=stepBoat(b,{throttle:-1,turn:0},1/60);});assert.ok(b.speed<=0);
  let still=createBoat('s',0,200,0);run(60,()=>{still=stepBoat(still,{throttle:0,turn:1},1/60);});assert.ok(Math.abs(still.heading)<.3,'no spinning on the spot');
});

test('boat: runs into islands and piers without beaching or passing through',()=>{
  const d=docks.find(d=>d.id==='marina');
  // Full throttle straight at the home island from the south.
  let b=createBoat('t',0,200,0);let maxGround=-9;run(60*30,()=>{b=stepBoat(b,{throttle:1,turn:0},1/60);maxGround=Math.max(maxGround,terrainHeight(b.x,b.z));});
  assert.ok(maxGround<=BOAT.shoreDepth+.01,`beached at ${maxGround.toFixed(2)}`);
  // Across the pier, side-on.
  let c=createBoat('p',d.ex-d.dx*6-6,d.ez-d.dz*6,Math.PI/2);run(60*10,()=>{c=stepBoat(c,{throttle:1,turn:0},1/60);});
  const across=(c.x-d.sx)*d.dz-(c.z-d.sz)*d.dx;assert.ok(across<-1.6,`crossed the pier (${across.toFixed(1)})`);
});

test('boat-only secrets float in open water',()=>{
  for(const s of secrets.filter(s=>s.via==='boat')){for(let a=0;a<6.3;a+=.5)assert.ok(terrainHeight(s.x+Math.cos(a)*6,s.z+Math.sin(a)*6)<=.15,`${s.id} is too close to land`);}
  const cove=secrets.find(s=>s.id==='cove');assert.ok(walkable(cove.x,cove.z)||walkable(cove.x+3,cove.z),'cove secret is on the islet');
});
