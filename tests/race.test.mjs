// Racing: courses are raceable, gates count only when flown through properly, timing is exact, records and
// ghosts survive storage, and the relay's lobby / validation / leaderboard rules behave.
import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,HUBS,courseById,gateAt,gridSlot,progressOf,buildCourse} from '../src/race/courses.js';
import {courseReport} from '../src/race/check.js';
import {crossing,createRun,stepRun,deltaAt,formatTime,formatDelta} from '../src/race/run.js';
import {applyResult,emptyRaces,sanitizeRaces,mergeRaces,ACHIEVEMENTS} from '../src/race/records.js';
import {createRecorder,encodeGhost,decodeGhost,sampleGhost,createGhostStore,GHOST_HZ} from '../src/race/ghost.js';
import {createRaces,join,ready,leave,solo,checkpoint,tick,standings,publicRace,boardInsert,RACE,raceOf} from '../src/race/lobby.js';
import {walkable,walkBoxes,surfaceHeight} from '../src/traversal/zones.js';
import {terrainHeight} from '../src/world/layout.js';
import {createStore,SAVE_KEY,migrate} from '../src/save/save.js';

/** Fly a course perfectly: straight lines through every gate centre at a constant speed, in small steps. */
function flyPerfect(course,speed,{skip=-1,dt=1/60}={}){
  const pts=[course.start];for(let l=0;l<course.laps;l++)for(const g of course.lap)pts.push(g);
  const run=createRun(course),events=[];let t=0,pos={...course.start};
  for(let i=1;i<pts.length;i++){
    const g=pts[i],target=i-1===skip?{x:g.x-g.nz*g.r*3,y:g.y,z:g.z+g.nx*g.r*3}:g; // a skipped gate: swing wide of it
    const from=pos,d=Math.hypot(target.x-from.x,target.y-from.y,target.z-from.z),steps=Math.max(1,Math.ceil(d/(speed*dt)));
    for(let s=1;s<=steps;s++){const u=s/steps,next={x:from.x+(target.x-from.x)*u,y:from.y+(target.y-from.y)*u,z:from.z+(target.z-from.z)*u},t1=t+d/steps/speed;
      events.push(...stepRun(run,course,pos,next,t,t1));pos=next;t=t1;}
  }
  return {run,events,t};
}

test('every course is raceable: clear of terrain, buildings, shallows and piers, with turns that suit its difficulty',()=>{
  const ids=new Set();
  for(const c of COURSES){
    assert.ok(!ids.has(c.id),`duplicate id ${c.id}`);ids.add(c.id);
    assert.ok(HUBS.some(h=>h.id===c.hub),`${c.id}: unknown hub`);
    const r=courseReport(c);assert.deepEqual(r.problems,[],`${c.name}: ${r.problems.join(' | ')}`);
    for(const g of c.lap)assert.ok(Math.abs(Math.hypot(g.nx,g.nz)-1)<1e-9,`${c.id} gate ${g.i} normal`);
    assert.equal(c.lap.filter(g=>g.finish).length,1,`${c.id}: exactly one finish line`);
    assert.equal(c.total,c.lap.length*c.laps);assert.ok(c.minTime<c.par);
  }
  assert.ok(COURSES.filter(c=>c.vehicle==='plane').length>=3&&COURSES.filter(c=>c.vehicle==='boat').length>=2);
  for(const d of ['easy','medium','hard'])assert.ok(COURSES.some(c=>c.difficulty===d),`a ${d} course`);
  assert.ok(COURSES.some(c=>c.type==='circuit'&&c.laps>1)&&COURSES.some(c=>c.type==='sprint'));
});

test('timing boards stand on open ground you can walk to',()=>{
  for(const h of HUBS){const {x,z}=h.board;
    assert.ok(walkable(x,z)&&surfaceHeight(x,z)>1,`${h.id} board is not on land`);
    assert.ok(!walkBoxes.some(b=>Math.abs(x-b.x)<b.hx+1.5&&Math.abs(z-b.z)<b.hz+1.5),`${h.id} board is inside a building`);}
});

test('gate crossing: through the middle counts, past the edge is a miss, backwards is the wrong way',()=>{
  const g={x:0,y:20,z:0,r:10,nx:0,nz:-1}; // faces north (course heads towards -z)
  const thru=crossing(g,{x:2,y:21,z:5},{x:2,y:21,z:-5},true);assert.ok(thru&&thru.dir===1&&thru.inside&&Math.abs(thru.t-.5)<1e-9);
  const wide=crossing(g,{x:14,y:20,z:5},{x:14,y:20,z:-5},true);assert.ok(wide&&!wide.inside&&wide.dir===1);
  const high=crossing(g,{x:0,y:33,z:5},{x:0,y:33,z:-5},true);assert.ok(!high.inside,'over the top of a ring is not through it');
  const back=crossing(g,{x:0,y:20,z:-5},{x:0,y:20,z:5},true);assert.equal(back.dir,-1);
  assert.equal(crossing(g,{x:0,y:20,z:5},{x:0,y:20,z:2},true),null,'not reached yet');
  assert.equal(crossing(g,{x:0,y:20,z:400},{x:0,y:20,z:-400},true),null,'a teleport is not a crossing');
  // Boats: only the sideways offset matters (any height), with a metre of forgiveness for the hull.
  const b={x:0,y:0,z:0,r:6,nx:1,nz:0};
  assert.ok(crossing(b,{x:-1,y:0,z:6.5},{x:1,y:0,z:6.5},false).inside);assert.ok(!crossing(b,{x:-1,y:0,z:7.5},{x:1,y:0,z:7.5},false).inside);
});

test('a clean run through every course finishes with exact, increasing times and the right laps',()=>{
  for(const c of COURSES){
    const speed=c.vehicle==='plane'?40:20,{run,events}=flyPerfect(c,speed);
    assert.ok(run.finished,`${c.id} did not finish (k ${run.k}/${c.total})`);
    assert.equal(run.splits.length,c.total);assert.equal(run.laps.length,c.laps);assert.equal(run.misses,0);
    for(let i=1;i<run.splits.length;i++)assert.ok(run.splits[i]>run.splits[i-1]);
    // Constant speed along the line through every centre: finish time is the path length over the speed.
    assert.ok(Math.abs(run.time-c.length/speed)<.05,`${c.id}: ${run.time.toFixed(3)} vs ${(c.length/speed).toFixed(3)}`);
    assert.equal(events.filter(e=>e.type==='lap').length,c.laps-1);assert.equal(events.at(-1).type,'finish');
    assert.ok(Math.abs(run.laps.reduce((a,b)=>a+b,0)-run.time)<1e-6,'lap times add up to the total');
  }
});

test('checkpoint times are interpolated inside the frame, not rounded to it',()=>{
  const c=courseById('coastline'),g=c.gates[0],run=createRun(c);
  // One big 0.5 s frame that crosses the first gate 30% of the way along.
  const a={x:g.x-g.nx*3,y:g.y,z:g.z-g.nz*3},b={x:g.x+g.nx*7,y:g.y,z:g.z+g.nz*7};
  const ev=stepRun(run,c,a,b,10,10.5);assert.equal(ev[0].type,'checkpoint');assert.ok(Math.abs(ev[0].time-10.15)<1e-9);
});

test('skipping a gate never counts: MISSED, then the run continues once you go back through it',()=>{
  const c=courseById('islandhop'),{run,events}=flyPerfect(c,40,{skip:2});
  assert.ok(events.some(e=>e.type==='missed'&&e.k===2),'missed reported');assert.ok(!run.finished,'cannot finish without the missed gate');assert.equal(run.k,2);
  // Fly back to the missed gate and through it the right way.
  const g=c.gates[2];const ev=stepRun(run,c,{x:g.x-g.nx*20,y:g.y,z:g.z-g.nz*20},{x:g.x+g.nx*2,y:g.y,z:g.z+g.nz*2},100,101);
  assert.equal(ev[0].type,'checkpoint');assert.equal(run.k,3);assert.equal(run.missed,null);
});

test('flying a gate backwards is the wrong way and does not count',()=>{
  const c=courseById('coastline'),g=c.gates[0],run=createRun(c);
  const ev=stepRun(run,c,{x:g.x+g.nx*5,y:g.y,z:g.z+g.nz*5},{x:g.x-g.nx*5,y:g.y,z:g.z-g.nz*5},0,.2);
  assert.equal(ev[0].type,'wrongway');assert.equal(run.k,0);
});

test('PB deltas and time formatting',()=>{
  assert.equal(deltaAt({splits:[10,20]},1,19.18),-0.8200000000000003);assert.equal(deltaAt(null,0,5),null);
  assert.equal(formatTime(72.482),'01:12.482');assert.equal(formatTime(5.5,true),'00:05.50');assert.equal(formatTime(NaN),'--:--.---');
  assert.equal(formatDelta(-.823),'-0.82');assert.equal(formatDelta(1.144),'+1.14');assert.equal(formatDelta(null),'');assert.equal(formatDelta(.0002),'0.00');assert.equal(formatDelta(-.004),'0.00');
});

test('grid slots: solo on the centre line, others spread out, a plane rolls in from behind the line',()=>{
  for(const c of COURSES){
    const slots=Array.from({length:8},(_,i)=>gridSlot(c,i));
    for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)assert.ok(Math.hypot(slots[i].x-slots[j].x,slots[i].z-slots[j].z)>5,`${c.id} slots ${i} and ${j} overlap`);
    const s0=gridSlot(c,0),run=gridSlot(c,0,120);
    if(c.vehicle==='boat')for(const s of slots)assert.ok(terrainHeight(s.x,s.z)<=.15,`${c.id}: a grid slot is on land`);
    assert.ok(Math.abs(Math.hypot(run.x-s0.x,run.z-s0.z)-120)<1e-6);
  }
});

test('placement progress grows along the course',()=>{
  const c=courseById('marina');const a=progressOf(c,0,c.start),b=progressOf(c,0,{x:c.gates[0].x-1,z:c.gates[0].z}),d=progressOf(c,1,c.gates[0]);
  assert.ok(a<b&&b<d);
});

test('records: a first run is a PB, a slower one is not, a faster one improves it; achievements fire once',()=>{
  const base={course:'coastline',vehicle:'plane',mode:'standard',laps:[30],splits:[5,10,30],misses:0,weather:'clear',night:false,date:'2026-10-01',mp:null};
  let r=applyResult(emptyRaces(),{...base,time:30});assert.ok(r.isPB&&r.firstTime);assert.deepEqual(r.achievements.sort(),['clean-run','first-flight']);
  r=applyResult(r.races,{...base,time:31,misses:1});assert.ok(!r.isPB);assert.equal(r.races.pb.coastline.t,30);assert.equal(r.races.pb.coastline.runs,2);assert.deepEqual(r.achievements,[]);
  r=applyResult(r.races,{...base,time:28.5,night:true});assert.ok(r.isPB&&!r.firstTime);assert.equal(r.prev.t,30);assert.deepEqual(r.achievements,['night-owl']);
  assert.equal(r.races.stats.completed,3);assert.equal(r.races.stats.pbs,1);assert.equal(r.races.stats.plane,3);
  // Open weather runs are kept apart from the standard PB.
  const o=applyResult(r.races,{...base,time:20,mode:'open',weather:'storm'});assert.equal(o.races.pb.coastline.t,28.5);assert.equal(o.races.open.coastline.t,20);assert.ok(o.achievements.includes('storm-chaser'));
  // Multiplayer: a narrow win.
  const m=applyResult(o.races,{...base,time:29,mp:{place:1,of:2,margin:.31}});assert.ok(m.achievements.includes('photo-finish'));assert.equal(m.races.stats.wins,1);
  // Every course timed: full card.
  let all=m.races;for(const c of COURSES)all=applyResult(all,{...base,course:c.id,vehicle:c.vehicle,time:50}).races;assert.ok(all.ach.includes('full-card'));
  assert.ok(ACHIEVEMENTS.length>=6);
});

test('records from storage are validated field by field, and two tabs merge to the better of each',()=>{
  const s=sanitizeRaces({pb:{coastline:{t:30,splits:[1,'x'],runs:-4,wx:'tornado'},'BAD ID':{t:3},reef:{t:-1}},found:['coastline',9,'coastline'],stats:{completed:3,wins:'lots'},ach:['night-owl','hacker']});
  assert.deepEqual(Object.keys(s.pb),['coastline']);assert.deepEqual(s.pb.coastline.splits,[]);assert.equal(s.pb.coastline.runs,1);assert.equal(s.pb.coastline.wx,'clear');
  assert.deepEqual(s.found,['coastline']);assert.equal(s.stats.completed,3);assert.equal(s.stats.wins,0);assert.deepEqual(s.ach,['night-owl']);
  const a=sanitizeRaces({pb:{coastline:{t:30,runs:5}},stats:{completed:5},ach:['captain']}),b=sanitizeRaces({pb:{coastline:{t:29,runs:2},reef:{t:40}},stats:{completed:2,wins:1},ach:['night-owl']});
  const m=mergeRaces(a,b);assert.equal(m.pb.coastline.t,29);assert.equal(m.pb.coastline.runs,5);assert.equal(m.pb.reef.t,40);assert.equal(m.stats.completed,5);assert.equal(m.stats.wins,1);assert.deepEqual(m.ach.sort(),['captain','night-owl']);
});

test('save v1 → v3: existing saves keep everything and gain empty racing and mission records',()=>{
  const v1={v:1,callsign:'HERON-17',planeColor:'#2f8c86',discoveries:['cove'],boats:{'boat-0':{dock:'projects',side:-1}},prefs:{sound:false,night:true,callsignTip:true,seenVersion:'0.10.0'}};
  const m=new Map([[SAVE_KEY,JSON.stringify(v1)]]),st={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  const s=createStore(st,{schedule:()=>0,cancel:()=>{}});const d=s.get();
  assert.equal(d.v,3);assert.equal(d.callsign,'HERON-17');assert.equal(d.missions.done,0);assert.equal(d.missions.active,null);assert.deepEqual(d.discoveries,['cove']);assert.deepEqual(d.boats['boat-0'],{dock:'projects',side:-1});assert.equal(d.prefs.night,true);
  assert.deepEqual(d.races,emptyRaces());assert.equal(s.readOnly(),false);
  assert.equal(migrate({v:2,races:{x:1}}).races.x,1,'v2 data is left alone');
});

test('ghosts: recorded at a steady rate, packed small, and replayed smoothly within a few centimetres',()=>{
  const rec=createRecorder(),truth=t=>({x:100+Math.cos(t*.4)*80,y:30+Math.sin(t)*4,z:-50+Math.sin(t*.4)*80,h:t*.4+Math.PI/2,p:.05*Math.sin(t),r:-.3});
  // Uneven frame times, including a hitch.
  let t=0;for(let i=0;t<40;i++){rec.add(t,{...truth(t),h:Math.atan2(Math.sin(truth(t).h),Math.cos(truth(t).h))});t+=i%50===7?.12:1/60+(i%3)*.004;}
  assert.ok(Math.abs(rec.samples.length-40*GHOST_HZ)<=2);
  const enc=encodeGhost(rec.samples,'plane');assert.ok(enc.data.length<12000,`ghost is ${enc.data.length} chars`);
  const dec=decodeGhost(JSON.parse(JSON.stringify(enc)));assert.equal(dec.length,rec.samples.length);
  for(const q of [3.33,12.71,25.05,38.9]){const p=sampleGhost(dec,q),e=truth(q);
    assert.ok(Math.hypot(p.x-e.x,p.y-e.y,p.z-e.z)<.15,`position at ${q}: ${Math.hypot(p.x-e.x,p.y-e.y,p.z-e.z).toFixed(3)} m off`);
    assert.ok(Math.abs(Math.atan2(Math.sin(p.h-e.h),Math.cos(p.h-e.h)))<.03,'heading follows through full turns');}
  assert.ok(sampleGhost(dec,999).done);
  for(const bad of [null,{v:2},{v:1,hz:10,n:3,data:'@@@'},{v:1,hz:10,n:5,data:enc.data}])assert.equal(decodeGhost(bad),null);
  // Storage: separate key, capped, survives a reload, tolerates a broken store.
  const m=new Map(),st={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)},g=createGhostStore(st);
  g.put('coastline:standard',enc);assert.equal(createGhostStore(st).get('coastline:standard').length,dec.length);
  for(let i=0;i<30;i++)g.put('x'+i,enc);assert.ok(!createGhostStore(st).has('coastline:standard'),'oldest dropped past the cap');
  const broken=createGhostStore({getItem(){throw 1;},setItem(){throw 1;}});assert.doesNotThrow(()=>broken.put('a',enc));assert.equal(broken.get('a'),null);
});

/* ------------------------------------------------------------------- relay */
const P=(id)=>({id,callsign:id.toUpperCase(),color:'#112233'});
/** Report every checkpoint at a steady pace (seconds per checkpoint), stamped by the relay at the same moment. */
function race(state,pid,course,start,pace,from=0,to=course.total){let out=null;for(let k=from;k<to;k++){const t=(k+1)*pace;out=checkpoint(state,pid,k,t,start+t*1000+80);}return out;}

test('lobby: open, join, ready up, shared start time, server-stamped finish order',()=>{
  const s=createRaces(),now=1e6,c=courseById('marina');
  const a=join(s,'marina',P('a'),now).race;assert.equal(a.phase,'lobby');
  assert.equal(join(s,'marina',P('b'),now+1000).race,a,'the second player joins the same lobby');
  ready(s,'a',true);assert.equal(tick(s,now+2000).changed.length,0,'not everyone is ready');
  ready(s,'b',true);tick(s,now+2500);assert.equal(a.phase,'race');assert.equal(a.start,now+2500+RACE.startDelay);
  assert.equal(checkpoint(s,'a',0,1,a.start-2000),null,'no checkpoints before GO');
  race(s,'b',c,a.start,4.1);const fin=race(s,'a',c,a.start,4);
  assert.ok(fin.finished&&fin.finished.fin.ok);assert.equal(a.phase,'done');
  assert.deepEqual(standings(a).map(e=>e.id),['a','b']);
  const pub=publicRace(a);assert.equal(pub.entrants.length,2);assert.ok(!('flag' in pub.entrants[0]),'flags stay on the relay');
});

test('lobby: starts with whoever is there after the wait, needs two, and closes eventually',()=>{
  const s=createRaces(),now=0;const r=join(s,'coastline',P('a'),now).race;
  tick(s,RACE.lobbyMs+1);assert.equal(r.phase,'lobby','one player alone keeps waiting');
  join(s,'coastline',P('b'),RACE.lobbyMs+2000);tick(s,2*RACE.lobbyMs+10);assert.equal(r.phase,'race','two players start when the wait runs out');
  const s2=createRaces(),r2=join(s2,'reef',P('x'),0).race;for(let t=0;t<=RACE.lobbyMaxMs+RACE.lobbyMs*2;t+=5000)tick(s2,t);
  assert.ok(!s2.list.includes(r2),'an empty-handed lobby closes');
  assert.equal(join(s,'coastline',P('c'),2*RACE.lobbyMs+20).error,'running','no joining a race in progress');
});

test('lobby: leaving or disconnecting is a DNF and never blocks the others',()=>{
  const s=createRaces(),c=courseById('reef'),r=join(s,'reef',P('a'),0).race;join(s,'reef',P('b'),0);join(s,'reef',P('c'),0);
  for(const p of 'abc')ready(s,p,true);tick(s,10);
  race(s,'a',c,r.start,2,0,5);leave(s,'a',r.start+12000);
  race(s,'b',c,r.start,2.1);assert.equal(r.phase,'race','c is still racing');
  tick(s,r.start+2.1*c.total*1000+RACE.finishGrace+1000);assert.equal(r.phase,'done');
  assert.deepEqual(standings(r).map(e=>[e.id,e.dnf]),[['b',false],['a',true],['c',true]]);
  assert.equal(raceOf(s,'b'),null);
});

test('validation: out of order ignored, impossible speed or a clock ahead of the relay is unverified',()=>{
  const s=createRaces(),c=courseById('coastline');let r=solo(s,'coastline',P('a'),0).race;
  assert.equal(checkpoint(s,'a',3,5,5000),null,'skipping ahead is ignored');assert.equal(checkpoint(s,'a',0,'9',5000),null);
  const f=race(s,'a',c,0,3);assert.ok(f.finished.fin.ok,'a plausible run verifies');
  r=solo(s,'coastline',P('a'),100000).race;
  const fast=race(s,'a',c,100000,.2);assert.ok(!fast.finished.fin.ok,'0.2 s between gates is not possible');
  r=solo(s,'coastline',P('a'),200000).race;let o=null;for(let k=0;k<c.total;k++)o=checkpoint(s,'a',k,(k+1)*3,200000+(k+1)*1500);
  assert.ok(!o.finished.fin.ok,'a client clock running ahead of the relay is not believed');
  assert.ok(r.solo&&!publicRace(r).solo,'solo runs are not broadcast');
});

test('leaderboard: one best time per callsign, fastest first, capped',()=>{
  let b=[];const e=(callsign,t,date='2026-10-01')=>({callsign,color:'#112233',t,date});
  let res=boardInsert(b,e('A',30));b=res.board;assert.equal(res.rank,1);
  b=boardInsert(b,e('B',28)).board;res=boardInsert(b,e('A',31));b=res.board;assert.equal(b.find(x=>x.callsign==='A').t,30,'a slower time never replaces a best');assert.equal(res.rank,2);
  res=boardInsert(b,e('A',27));b=res.board;assert.equal(res.rank,1);assert.equal(b.filter(x=>x.callsign==='A').length,1);
  for(let i=0;i<40;i++)b=boardInsert(b,e('P'+i,40+i)).board;assert.equal(b.length,RACE.boardSize);assert.equal(boardInsert(b,e('SLOW',999)).rank,0);
});
