import test from 'node:test';
import assert from 'node:assert/strict';
import {createSky,advanceSky,currentWeather,currentEvent,forceSky,cleanSky,EVENTS,WHALE_SPOTS,WEATHER_BLEND} from '../src/live/schedule.js';
import {terrainHeight} from '../src/world/layout.js';
const H=3600e3;
function run(sky,from,to,step=1000,each=()=>{}){for(let t=from;t<to;t+=step){advanceSky(sky,t);each(t);}return sky;}

test('two copies of the schedule (relay and browser) stay identical, step size does not matter',()=>{
  const a=createSky(0,99),b=JSON.parse(JSON.stringify(a));run(a,0,6*H,1000);run(b,0,6*H,37_000);advanceSky(b,6*H-1000);advanceSky(a,6*H-1000);
  assert.deepEqual(a,b);
});
test('mostly calm: clear about half the time, storms rare, events every 8-20 min',()=>{
  const sky=createSky(0,7),share={},seen=new Map();run(sky,0,72*H,2000,t=>{const w=currentWeather(sky,t).type;share[w]=(share[w]??0)+1;const e=currentEvent(sky,t);if(e)seen.set(e.id,e);});
  const total=Object.values(share).reduce((x,y)=>x+y);const pct=k=>(share[k]??0)/total;
  assert.ok(pct('clear')>.4,`clear ${pct('clear')}`);assert.ok(pct('storm')<.04,`storm ${pct('storm')}`);
  const ev=[...seen.values()].sort((x,y)=>x.start-y.start);const gaps=ev.slice(1).map((e,i)=>(e.start-(ev[i].start+ev[i].dur))/60e3);
  assert.ok(Math.min(...gaps)>=7.99&&Math.max(...gaps)<=20.01,`gaps ${Math.min(...gaps)}..${Math.max(...gaps)}`);
  for(const type of Object.keys(EVENTS))assert.ok(ev.some(e=>e.type===type),`never saw ${type}`);
});
test('rain only rolls in through overcast; a storm event drives the weather and hands back to overcast',()=>{
  const sky=createSky(0,3);let prev=sky.weather.type;run(sky,0,48*H,5000,t=>{const w=sky.weather.type;if(w!==prev){if(w==='rain')assert.equal(prev,'overcast');prev=w;}
    const e=currentEvent(sky,t);if(e?.type==='storm')assert.equal(currentWeather(sky,t).type,'storm');});
});
test('a late joiner lands mid-event and mid-transition, it does not restart',()=>{
  const sky=createSky(0,5);forceSky(sky,1000,{event:'whale'});const late=JSON.parse(JSON.stringify(sky));
  const e=currentEvent(late,1000+30_000);assert.ok(e&&Math.abs(e.elapsed-30)<1e-9&&e.t>.3&&e.t<.5);
  forceSky(sky,50_000,{weather:'fog'});const w=currentWeather(sky,50_000+WEATHER_BLEND*500);assert.equal(w.type,'fog');assert.ok(Math.abs(w.blend-.5)<1e-9);
});
test('the network copy is validated: junk is refused, real skies survive the trip',()=>{
  assert.equal(cleanSky(null),null);assert.equal(cleanSky({weather:{type:'lava'}}),null);
  const s=createSky(0,1);forceSky(s,10,{event:'cargo'});assert.deepEqual(cleanSky(JSON.parse(JSON.stringify(s))).event,s.event);
});
test('whale spots are open water, clear of islands',()=>{
  for(const w of WHALE_SPOTS)for(let a=0;a<6.3;a+=.4)for(const r of [0,25,50])assert.ok(terrainHeight(w.x+Math.cos(a)*r,w.z+Math.sin(a)*r)<.3,`${w.name}`);
});
