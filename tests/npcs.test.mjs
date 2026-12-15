// Islander routes: every step on solid, open ground (never water, a building, a tree, a runway or a prop),
// one doorway each, and a schedule that is a pure function of time.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NPCS,compile,sample,wantsOut} from '../src/live/islanders.js';
import {walkable,walkBoxes,walkCircles} from '../src/traversal/zones.js';
import {RUNWAYS} from '../src/aircraft/flight.js';

const E={x:-107,z:-328};
const props=[
  // campus: fountain and the hedge row (gap at the path)
  {c:[E.x,E.z],r:3.9},
  ...[-16,-12,-8,-4,4,8,12,16].map(i=>({box:[E.x+i,E.z+17.5,2.0,.9]})),
  // home base vehicles and the parked light aircraft
  {c:[22,6],r:2.6},{c:[26,-30],r:2},{c:[30,24],r:2.5},{c:[44,6],r:4.8},
  // engineering apron: crates, tug, light aircraft (fuselage and wings)
  {box:[278.9,-169.8,5.6,2.9]},{c:[301,-171],r:2.2},{c:[289,-172],r:2.6},{c:[284.6,-172.3],r:1.3},{c:[293.4,-171.7],r:1.3},
];
function blocked(x,z){
  if(!walkable(x,z))return 'water';
  for(const b of walkBoxes)if(Math.abs(x-b.x)<b.hx-.2&&Math.abs(z-b.z)<b.hz-.2)return `building at ${b.x},${b.z}`;
  for(const c of walkCircles)if(Math.hypot(x-c.x,z-c.z)<c.r+.15)return `tree/post at ${c.x.toFixed(1)},${c.z.toFixed(1)}`;
  for(const r of RUNWAYS)if(Math.abs(x-r.x)<r.hw+4&&Math.abs(z-r.z)<r.hl+10)return `runway ${r.id}`;
  for(const p of props){if(p.c&&Math.hypot(x-p.c[0],z-p.c[1])<p.r)return `prop at ${p.c}`;if(p.box&&Math.abs(x-p.box[0])<p.box[2]&&Math.abs(z-p.box[1])<p.box[3])return `prop box at ${p.box}`;}
  return null;
}
test('every islander walks only on open ground',()=>{
  const problems=[];
  for(const n of NPCS){const plan=compile(n);
    for(const s of plan.segs){
      if(s.kind==='walk'){for(let d=0;d<=s.len;d+=.35){const u=d/s.len,x=s.x0+(s.x1-s.x0)*u,z=s.z0+(s.z1-s.z0)*u,b=blocked(x,z);if(b){problems.push(`${n.id} walk (${s.x0.toFixed(1)},${s.z0.toFixed(1)})→(${s.x1.toFixed(1)},${s.z1.toFixed(1)}) at ${x.toFixed(1)},${z.toFixed(1)}: ${b}`);break;}}}
      else{const b=blocked(s.x,s.z);if(b&&!(s.action==='sitEdge'&&b==='water'))problems.push(`${n.id} ${s.action} at ${s.x.toFixed(1)},${s.z.toFixed(1)}: ${b}`);}
    }}
  assert.deepEqual(problems,[]);
});
test('one doorway each, first in the loop, and loops of sensible length',()=>{
  for(const n of NPCS){assert.equal(n.steps[0][0],'door',n.id);assert.equal(n.steps.filter(s=>s[0]==='door').length,1,n.id);
    const {total}=compile(n);assert.ok(total>40&&total<600,`${n.id} loop ${total}s`);
    const last=n.steps.at(-1);assert.ok(Math.hypot(last[1]-n.steps[0][1],last[2]-n.steps[0][2])<.01,`${n.id} returns to its door`);}
  assert.ok(NPCS.length>=10&&NPCS.length<=16);assert.ok(NPCS.every(n=>!n.external),'mission people are not in the scripted cast');
});
test('schedule is a pure function of time and continuous',()=>{
  for(const n of NPCS){const plan=compile(n);
    for(let t=0;t<plan.total*2;t+=.5){const a=sample(plan,t),b=sample(plan,t);assert.deepEqual(a,b);
      const c=sample(plan,t+.05);assert.ok(Math.hypot(c.x-a.x,c.z-a.z)<.5,`${n.id} jumps at t=${t}`);}}
});
test('night, rain and storms thin the crowd but never empty it',()=>{
  const out=w=>NPCS.filter(n=>wantsOut(n,w)).length;
  const day=out({night:0,rain:0,storm:0}),night=out({night:1,rain:0,storm:0}),rain=out({night:0,rain:.62,storm:0}),storm=out({night:0,rain:1,storm:1});
  assert.equal(day,NPCS.length);assert.ok(night>=2&&night<=4,`night ${night}`);assert.ok(rain<day&&rain>storm,`rain ${rain}`);assert.ok(storm>=1&&storm<=3,`storm ${storm}`);
  const names=w=>NPCS.filter(n=>wantsOut(n,w)).map(n=>n.id);
  assert.ok(names({night:1,rain:0,storm:0}).includes('ramp')&&names({night:1,rain:0,storm:0}).includes('keeper')&&names({night:1,rain:0,storm:0}).includes('sitter'));
  assert.ok(!names({night:0,rain:.62,storm:0}).includes('fisher'));
});
