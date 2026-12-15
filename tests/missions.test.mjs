// Mini missions: every place is somewhere you can actually get to (on foot, by boat, by landing on the island's
// grass strip), the jobs make sense, the offers follow the weather and the clock, and a job's life and records behave.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLACES,JETTIES,STRIPS,MISSION_HUBS,CARGO,TEMPLATES,templateById,jettySpots,pointOf,routeLength,eligible,offersAt,OFFER_PERIOD} from '../src/missions/defs.js';
import {accept,advance,objectives,applyCompletion,emptyMissions,sanitizeMissions,mergeMissions,MISSION_ACHIEVEMENTS} from '../src/missions/mission.js';
import {MISSION_CAST,NPCS} from '../src/live/islanders.js';
import {walkable,walkBoxes,walkCircles,surfaceHeight,docks,mooring} from '../src/traversal/zones.js';
import {terrainHeight,obstacles} from '../src/world/layout.js';
import {INITIAL,stepFlight,groundAt,RUNWAYS} from '../src/aircraft/flight.js';
import {resolveCollision,segmentBox} from '../src/world/collision.js';
import {createStore,SAVE_KEY} from '../src/save/save.js';

function openGround(x,z){
  if(!walkable(x,z)||surfaceHeight(x,z)<1)return 'not on land';
  for(const b of walkBoxes)if(Math.abs(x-b.x)<b.hx+.6&&Math.abs(z-b.z)<b.hz+.6)return 'inside a building';
  for(const c of walkCircles)if(Math.hypot(x-c.x,z-c.z)<c.r+.6)return 'in a tree or post';
  for(const r of RUNWAYS)if(Math.abs(x-r.x)<r.hw+4&&Math.abs(z-r.z)<r.hl+10)return 'on a runway';
  return null;
}

test('every pick-up and hand-over spot is open ground, with its dock and landing strip on the same island',()=>{
  for(const [id,p] of Object.entries(PLACES)){
    assert.equal(openGround(p.x,p.z),null,`${id}: ${openGround(p.x,p.z)}`);
    const d=docks.find(d=>d.id===p.dock);assert.ok(d,`${id}: dock ${p.dock}`);
    assert.ok(Math.hypot(d.sx-p.x,d.sz-p.z)<130,`${id}: dock ${p.dock} is ${Math.hypot(d.sx-p.x,d.sz-p.z).toFixed(0)} m away`);
    const s=STRIPS[p.strip];assert.ok(s,`${id}: strip ${p.strip}`);assert.ok(Math.hypot(s.x-p.x,s.z-p.z)<260,`${id}: strip ${Math.hypot(s.x-p.x,s.z-p.z).toFixed(0)} m away`);
  }
  // (A board is solid itself, so for boards: on land and clear of buildings.)
  for(const h of MISSION_HUBS)assert.ok(walkable(h.board.x,h.board.z)&&surfaceHeight(h.board.x,h.board.z)>1&&!walkBoxes.some(b=>Math.abs(h.board.x-b.x)<b.hx+1&&Math.abs(h.board.z-b.z)<b.hz+1),`${h.id} board`);
  // Someone works at each dispatch board.
  for(const [hub,who] of [['dispatch','courier'],['marina','dispatcher']]){const h=MISSION_HUBS.find(x=>x.id===hub),n=NPCS.find(x=>x.id===who);
    assert.ok(n&&n.steps.some(s=>s[0]==='do'&&Math.hypot(...[s[3]].flat().length===2?[s[3][0]-h.board.x,s[3][1]-h.board.z]:[99,99])<4),`${who} works the ${hub} board`);}
});

test('passengers wait on jetty decks a boat can come alongside, and walk ashore on land',()=>{
  for(const [id,j] of Object.entries(JETTIES)){const s=jettySpots(j.dock);
    assert.ok(Math.abs(surfaceHeight(s.wait.x,s.wait.z)-1.5)<.01&&walkable(s.wait.x,s.wait.z),`${id}: wait spot is on the deck`);
    assert.ok(Math.abs(surfaceHeight(s.edge.x,s.edge.z)-1.5)<.01,`${id}: edge on the deck`);
    assert.ok(walkable(s.shore.x,s.shore.z)&&terrainHeight(s.shore.x,s.shore.z)>1,`${id}: shore spot is on land`);
    for(const side of [1,-1]){const m=mooring(s.dock,side);assert.ok(terrainHeight(m.x,m.z)<=.15,`${id}: open water alongside`);}}
});

/** A careful landing: touch down 12 m into the strip at 22 m/s, wings level, then brake to a stop. */
function landOn(strip,heading){
  const fx=Math.sin(heading),fz=-Math.cos(heading),x0=strip.x-fx*(strip.len/2-12),z0=strip.z-fz*(strip.len/2-12),g=groundAt(x0,z0);if(!g)return {ok:false,why:'touchdown point is not rollable'};
  let s={...INITIAL,x:x0,z:z0,y:g.y,heading,speed:22,setting:0,throttle:0,grounded:true,mode:'ground',surface:g.surface,airT:99};let rolled=0;
  for(let i=0;i<60*20&&Math.abs(s.speed)>.3;i++){const next=stepFlight(s,{turn:0,climb:0,throttle:0,brake:true},1/60),c=resolveCollision(s,next);if(c.impact)return {ok:false,why:c.impact};
    if(!next.grounded)return {ok:false,why:'rolled off the flat'};rolled+=Math.hypot(next.x-s.x,next.z-s.z);s=c.state;}
  return {ok:rolled<strip.len-14,why:`rolled ${rolled.toFixed(0)} m of ${strip.len}`,rolled};
}
/** The last 300 m of a 6% approach to the threshold stays clear of the ground and of every building and tall tree. */
function approachClear(strip,heading){
  const fx=Math.sin(heading),fz=-Math.cos(heading),tx=strip.x-fx*strip.len/2,tz=strip.z-fz*strip.len/2;
  for(let d=0;d<=300;d+=5){const x=tx-fx*d,z=tz-fz*d,y=10+d*.06;if(y-Math.max(0,terrainHeight(x,z))<4.5)return false;}
  const a={x:tx-fx*300,y:28,z:tz-fz*300},b={x:tx,y:10,z:tz};return !obstacles.some(o=>segmentBox(a,b,o,4.3));
}
test('every island’s grass strip can be landed on: a clear approach one way or the other, and room to stop',()=>{
  for(const [id,s] of Object.entries(STRIPS)){
    const ways=[s.heading,s.heading+180].map(deg=>deg*Math.PI/180).map(h=>({h,approach:approachClear(s,h),land:landOn(s,h)}));
    const good=ways.filter(w=>w.approach&&w.land.ok);
    assert.ok(good.length>0,`${id}: ${ways.map(w=>`hdg ${(w.h*180/Math.PI).toFixed(0)}: approach ${w.approach?'clear':'blocked'}, ${w.land.why}`).join(' | ')}`);
  }
});

test('jobs are well formed: places exist, routes are a sensible length, one passenger per jetty, no dashes in the copy',()=>{
  const ids=new Set();
  for(const t of TEMPLATES){
    assert.ok(!ids.has(t.id),t.id);ids.add(t.id);assert.notEqual(t.from,t.to,t.id);
    const table=t.type==='passenger'?JETTIES:PLACES;assert.ok(table[t.from]&&table[t.to],`${t.id}: places`);
    if(t.type!=='passenger')assert.ok(CARGO[t.cargo],`${t.id}: cargo`);else{assert.equal(t.vehicle,'boat');assert.ok(MISSION_CAST.some(n=>n.id===t.npc),`${t.id}: passenger look`);}
    if(t.type==='lighthouse')assert.equal(t.to,'lighthouse');
    const len=routeLength(t);assert.ok(len>150&&len<1300,`${t.id}: ${len.toFixed(0)} m`);
    for(const s of [t.title,t.line,...objectives(t).map(o=>o.text)])assert.ok(!/—|–/.test(s),`${t.id}: "${s}"`);
    assert.ok(!t.limit||t.tags?.includes('urgent'),`${t.id}: only urgent jobs have a time limit`);
  }
  const by=k=>TEMPLATES.filter(t=>t.type===k).length;assert.ok(by('delivery')>=4&&by('passenger')>=3&&by('lighthouse')>=3);
  const pax=TEMPLATES.filter(t=>t.type==='passenger');assert.equal(new Set(pax.map(t=>t.from)).size,pax.length,'one passenger per jetty');assert.equal(new Set(pax.map(t=>t.npc)).size,pax.length);
});

const DAY={weather:'clear',night:0,event:null};
test('offers: three or four at a time, the same for everyone, turning over with the clock',()=>{
  const seen=new Set();
  for(let k=0;k<40;k++){const now=k*OFFER_PERIOD+5,a=offersAt(now,DAY),b=offersAt(now,DAY);
    assert.deepEqual(a.offers.map(t=>t.id),b.offers.map(t=>t.id),'deterministic');
    assert.ok(a.offers.length>=3&&a.offers.length<=4,`${a.offers.length} offers`);
    assert.ok(a.offers.some(t=>t.type==='passenger')&&a.offers.some(t=>t.type!=='passenger'),'a mix');
    assert.equal(new Set(a.offers.map(t=>t.from+':'+(t.type==='passenger'))).size,a.offers.length,'never two jobs from the same spot');
    a.offers.forEach(t=>seen.add(t.id));}
  for(const t of TEMPLATES.filter(t=>!t.when))assert.ok(seen.has(t.id),`${t.id} comes up`);
  assert.ok(!offersAt(5,DAY,'pax-quiet').offers.some(t=>t.id==='pax-quiet'),'the job in hand is not on offer');
});

test('offers follow the weather, the hour and world events',()=>{
  const has=(c,id)=>offersAt(1000,{...DAY,...c}).offers.some(t=>t.id===id);
  assert.ok(!has({},'lh-battery')&&has({weather:'storm'},'lh-battery')&&has({event:'beacon'},'lh-battery'),'emergency battery: storm or the beacon');
  assert.ok(!has({},'lh-radio')&&has({night:1},'lh-radio'),'radio parts: a night run');
  assert.ok(!has({},'cargo-overflow')&&has({event:'cargo'},'cargo-overflow'),'cargo flight overflow');
  assert.ok(eligible(templateById('pax-sandbar'),DAY)&&!eligible(templateById('pax-sandbar'),{...DAY,weather:'storm'}),'no tourist rides in a storm');
});

test('a delivery: accept, head out, pick up, carry, hand over',()=>{
  let m=accept('uni-packs');assert.equal(m.state,'accepted');
  m=advance(m,{type:'start'}).m;assert.equal(m.state,'in_progress');
  m=advance(m,{type:'tick',dt:30}).m;assert.equal(m.elapsed,30);
  let r=advance(m,{type:'pickup'});assert.equal(r.outcome,'objective');assert.equal(r.m.state,'objective_complete');assert.equal(r.m.stage,1);
  m=advance(r.m,{type:'tick',dt:1}).m;assert.equal(m.state,'returning');
  assert.equal(advance(m,{type:'pickup'}).outcome,null,'no double pick-up');
  r=advance(m,{type:'deliver'});assert.equal(r.outcome,'completed');assert.equal(r.m.state,'completed');
  assert.equal(advance(r.m,{type:'cancel'}).outcome,null,'a finished job stays finished');
});

test('forgiving failures: fragile cargo only breaks in a crash while carried, urgent jobs run out, anything can be cancelled',()=>{
  let m=advance(accept('prototype'),{type:'touchdown',kind:'crash'}).m;assert.equal(m.state,'accepted','before the pick-up, a crash is just a crash');
  m=advance(m,{type:'pickup'}).m;let r=advance(m,{type:'touchdown',kind:'rough'});assert.notEqual(r.m.state,'failed','a rough landing is a warning');assert.ok(r.m.rough);
  r=advance(r.m,{type:'touchdown',kind:'crash'});assert.equal(r.outcome,'failed:fragile');
  m=advance(accept('uni-packs'),{type:'pickup'}).m;assert.notEqual(advance(m,{type:'touchdown',kind:'crash'}).m.state,'failed','sturdy cargo survives');
  m=advance(accept('lh-battery'),{type:'tick',dt:299}).m;assert.equal(m.state,'accepted');assert.equal(advance(m,{type:'tick',dt:2}).outcome,'failed:time');
  assert.equal(advance(accept('pax-cove'),{type:'cancel'}).m.state,'cancelled');
  m=advance(accept('pax-cove'),{type:'board'}).m;r=advance(m,{type:'reset'});assert.equal(r.m.stage,0,'a passenger left behind waits again');assert.equal(r.outcome,'reset');
});

test('records: counts, bests, history and achievements (badges for the milestones)',()=>{
  let rec=emptyMissions();const run=(id,extra={})=>{const o=applyCompletion(rec,{id,time:100,weather:'clear',night:false,storm:false,rain:false,rough:false,...extra},'2026-10-04');rec=o.records;return o;};
  let o=run('uni-packs');assert.deepEqual(o.achievements.sort(),['fast-delivery','first-job']);assert.ok(o.fast&&o.best);
  o=run('uni-packs',{time:180});assert.ok(!o.fast&&!o.best);assert.equal(rec.best['uni-packs'],100);
  for(let i=0;i<3;i++)o=run('letters',{time:300});assert.ok(o.achievements.includes('courier'),'5 packages');
  for(let i=0;i<5;i++)o=run('pax-quiet',{time:200});assert.ok(rec.ach.includes('water-taxi'));
  run('lh-groceries',{time:400,night:true});run('lh-radio',{time:400,storm:true});o=run('lh-lamp',{time:400,rough:true});
  assert.ok(rec.ach.includes('lightkeeper')&&rec.ach.includes('night-shift')&&rec.ach.includes('storm-runner'));assert.ok(!rec.ach.includes('fragile-cargo'),'a rough landing spoils it');
  run('prototype',{time:400});assert.ok(rec.ach.includes('fragile-cargo'));
  assert.equal(rec.done,14);assert.equal(rec.byType.delivery,6);assert.equal(rec.byType.passenger,5);assert.equal(rec.byType.lighthouse,3);
  assert.equal(rec.recent.length,8,'history is kept short');assert.equal(rec.recent[0].id,'prototype');assert.ok(rec.longest>500);
  assert.equal(rec.ach.length,new Set(rec.ach).size,'each achievement once');assert.ok(MISSION_ACHIEVEMENTS.filter(a=>a.badge).length>=3);
});

test('mission records from storage are validated, merged across tabs, and old saves migrate',()=>{
  const s=sanitizeMissions({done:'x',byType:{delivery:3,passenger:-1},best:{'uni-packs':90,'nope':5,'letters':-3},hubs:['dispatch',3,'dispatch'],ach:['courier','hacker'],
    recent:[{id:'uni-packs',t:90,date:'2026-10-04',wx:'fog'},{id:'zzz',t:1}],active:{id:'lh-lamp',stage:1,elapsed:42}});
  assert.equal(s.done,0);assert.equal(s.byType.delivery,3);assert.equal(s.byType.passenger,0);assert.deepEqual(s.best,{'uni-packs':90});assert.deepEqual(s.hubs,['dispatch']);
  assert.deepEqual(s.ach,['courier']);assert.equal(s.recent.length,1);assert.deepEqual(s.active,{id:'lh-lamp',stage:1,elapsed:42});
  assert.equal(sanitizeMissions({active:{id:'lh-lamp',stage:5}}).active,null);
  const m=mergeMissions(sanitizeMissions({done:4,best:{'uni-packs':90},ach:['first-job']}),sanitizeMissions({done:6,best:{'uni-packs':80,'letters':200},ach:['courier']}));
  assert.equal(m.done,6);assert.deepEqual(m.best,{'uni-packs':80,'letters':200});assert.deepEqual(m.ach.sort(),['courier','first-job']);
  const raw=JSON.stringify({v:2,callsign:'GULL-12',races:{pb:{coastline:{t:40}}}}),st=new Map([[SAVE_KEY,raw]]),store=createStore({getItem:k=>st.get(k)??null,setItem:(k,v)=>st.set(k,v)},{schedule:()=>0,cancel:()=>{}});
  const d=store.get();assert.equal(d.v,3);assert.equal(d.callsign,'GULL-12');assert.equal(d.races.pb.coastline.t,40);assert.deepEqual(d.missions,emptyMissions());
});

test('objectives read naturally',()=>{
  assert.deepEqual(objectives(templateById('pax-quiet')).map(o=>o.text),['Pick up Nora at Quiet cove jetty','Take Nora to Home marina']);
  assert.deepEqual(objectives(templateById('lh-lamp')).map(o=>o.text),['Pick up the supplies at Airport cargo desk','Deliver to the lighthouse keeper']);
  assert.equal(pointOf('marina','passenger','drop').name,'Home marina');
});
