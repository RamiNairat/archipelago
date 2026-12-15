import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,SAVE_KEY,SAVE_VERSION,DEFAULTS,sanitize} from '../src/save/save.js';

function memory(init={}){const m=new Map(Object.entries(init));return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v));}};}
// Timers run only when we say so, so tests control exactly when a debounced write lands.
function manual(){const q=[];return {schedule:(fn)=>{q.push(fn);return q.length;},cancel:()=>{q.length=0;},run:()=>{while(q.length)q.shift()();}};}

test('fresh visitor gets the defaults (no storage write until something changes)',()=>{
  const st=memory(),s=createStore(st,manual());const d=s.get();
  assert.equal(d.callsign,DEFAULTS.callsign);assert.equal(d.planeColor,DEFAULTS.planeColor);assert.deepEqual(d.discoveries,[]);assert.deepEqual(d.boats,{});
  assert.equal(d.prefs.sound,false,'music is opt-in for new visitors');assert.equal(d.prefs.world,false);assert.equal(d.prefs.night,false);assert.equal(d.prefs.callsignTip,false);assert.equal(st.m.has(SAVE_KEY),false);
});

test('changes are debounced, written once, and survive a reload',()=>{
  const st=memory(),t=manual(),s=createStore(st,t);
  s.update(()=>({prefs:{night:true}}));s.update(x=>({discoveries:[...x.discoveries,'cove']}));s.update(()=>({boats:{'boat-0':{dock:'projects',side:-1}}}));
  assert.equal(st.m.has(SAVE_KEY),false,'nothing written before the debounce fires');t.run();
  const again=createStore(st,manual()).get();
  assert.equal(again.prefs.night,true);assert.deepEqual(again.discoveries,['cove']);assert.deepEqual(again.boats['boat-0'],{dock:'projects',side:-1});assert.equal(again.v,SAVE_VERSION);
});

test('flush writes immediately (page hide)',()=>{const st=memory(),s=createStore(st,manual());s.update(()=>({prefs:{sound:!DEFAULTS.sound}}));s.flush();assert.equal(JSON.parse(st.m.get(SAVE_KEY)).prefs.sound,!DEFAULTS.sound);});

test('corrupted or hostile data falls back field by field',()=>{
  for(const raw of ['{not json','null','42','"str"','[]']){const s=createStore(memory({[SAVE_KEY]:raw}),manual()).get();assert.equal(s.callsign,DEFAULTS.callsign);assert.deepEqual(s.discoveries,[]);}
  const s=createStore(memory({[SAVE_KEY]:JSON.stringify({v:1,callsign:'<script>',planeColor:'red',discoveries:['cove',7,'cove','BAD ID!','bottle'],boats:{'boat-0':{dock:'marina',side:5},'x y':{dock:'a'},'boat-1':{dock:3}},prefs:{sound:'yes',night:true}})}),manual()).get();
  assert.equal(s.callsign,'SCRIPT');assert.equal(s.planeColor,DEFAULTS.planeColor);assert.deepEqual(s.discoveries,['cove','bottle']);
  assert.deepEqual(s.boats,{'boat-0':{dock:'marina',side:1}});assert.equal(s.prefs.sound,DEFAULTS.sound);assert.equal(s.prefs.night,true);
});

test('storage that throws (private mode, disabled, quota) never breaks the site',()=>{
  const bad={getItem(){throw new Error('SecurityError');},setItem(){throw new Error('QuotaExceeded');}};
  const t=manual(),s=createStore(bad,t);assert.equal(s.get().callsign,DEFAULTS.callsign);
  s.update(()=>({prefs:{night:true}}));assert.doesNotThrow(()=>t.run());assert.equal(s.get().prefs.night,true,'still works in memory');
  const none=createStore(null,manual());none.update(()=>({prefs:{night:true}}));assert.doesNotThrow(()=>none.flush());
});

test('the old sound preference is picked up for returning visitors',()=>{
  assert.equal(createStore(memory({'rn-sound':'off'}),manual()).get().prefs.sound,false);
  assert.equal(createStore(memory({'rn-sound':'off',[SAVE_KEY]:JSON.stringify({v:1,prefs:{sound:true}})}),manual()).get().prefs.sound,true,'the save wins once it exists');
});

test('discoveries from another tab are merged, never lost',()=>{
  const st=memory(),a=createStore(st,manual()),b=createStore(st,manual());
  a.update(()=>({discoveries:['cove']}));a.flush();b.update(()=>({discoveries:['bottle']}));b.flush();
  assert.deepEqual(createStore(st,manual()).get().discoveries.sort(),['bottle','cove']);
});

test('data from a newer version of the site is read but never overwritten',()=>{
  const raw=JSON.stringify({v:SAVE_VERSION+1,callsign:'FUTURE1',extra:{keep:true}}),st=memory({[SAVE_KEY]:raw}),s=createStore(st,manual());
  assert.equal(s.get().callsign,'FUTURE1');assert.equal(s.readOnly(),true);s.update(()=>({prefs:{night:true}}));s.flush();assert.equal(st.m.get(SAVE_KEY),raw);
});

test('no-op updates do not schedule writes',()=>{const st=memory(),t=manual(),s=createStore(st,t);s.update(()=>({prefs:{night:false}}));s.update(()=>null);t.run();assert.equal(st.m.has(SAVE_KEY),false);});

test('sanitize always returns a complete record',()=>{const s=sanitize(undefined);assert.deepEqual(Object.keys(s).sort(),['boats','callsign','discoveries','missions','planeColor','prefs','races','v']);});
