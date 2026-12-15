// Missions with someone else around (local relay): both browsers get the same jobs on the board, a job is still
// your own, and the other explorer sees the parcel you're carrying. Needs vite on 5173 and wrangler on 1999.
import {launch,open,takeoff,frames,until,shot,ok,failures} from './racebot.mjs';
const ROOM='mmp'+Date.now().toString(36),Q=`?debug&fixedstep&nethost=127.0.0.1:1999&room=${ROOM}`;
const b=await launch(),A=await open(b,Q,{w:1280,h:760}),B=await open(b,Q,{w:1280,h:760});
await takeoff(A);await takeoff(B);for(const p of [A,B])await until(p,()=>window.__net.status==='online'&&window.__net.online===2,null,60000);
const offers=p=>p.evaluate(()=>window.__missions.offers.map(t=>t.id).join());
ok((await offers(A))===(await offers(B)),`both see the same jobs (${await offers(A)})`);
await A.evaluate(()=>{window.__missions.debug.force('uni-packs');window.__missions.pickup();});
ok(!(await B.evaluate(()=>window.__missions.active)),'the job is A’s alone');
// Put A's aircraft in front of B's camera and check B draws the parcel strapped behind A's cockpit.
await B.keyboard.press('p');await frames(B,3);
const me=await B.evaluate(()=>{const s=window.__flight.current;return {x:s.x,y:s.y,z:s.z};});
await A.evaluate(m=>{const s=window.__flight.current;Object.assign(s,{x:m.x+6,y:m.y+7,z:m.z-26,heading:.6,grounded:false,speed:30,held:true});},me);await A.keyboard.press('h');
await until(B,()=>[...window.__net.remotes.values()].some(r=>r.shown?.k===1),null,20000);ok(true,'B receives A’s cargo (a parcel) with A’s position');
await frames(B,10);await shot(B,'mission-mp-01-remote-parcel');
await A.evaluate(()=>window.__missions.cancel());await until(B,()=>![...window.__net.remotes.values()].some(r=>r.shown?.k),null,20000);ok(true,'and it disappears when A cancels');
for(const p of [A,B])ok(!p.errors.length,'no page errors');
await b.close();console.log(failures()?`${failures()} FAILED`:'ALL PASSED');process.exit(failures()?1:0);
