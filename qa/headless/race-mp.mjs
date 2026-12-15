// Multiplayer racing with two (then three) browsers against a local relay: lobby and invite, ready up, one
// synced countdown, live positions, finishing order, a racer disconnecting mid-race (DNF), and a late joiner
// watching. Needs vite on 5173 and `npm run party:dev` (wrangler on 1999).
import {launch,open,takeoff,frames,state,until,shot,ok,failures,sleep,trace} from './racebot.mjs';
const ROOM='rmp'+Date.now().toString(36),Q=`?debug&fixedstep&nethost=127.0.0.1:1999&room=${ROOM}`;
const b=await launch();
const A=await open(b,Q,{w:1280,h:760}),B=await open(b,Q,{w:1280,h:760});
for(const p of [A,B])await p.evaluate(()=>localStorage.removeItem('rn-world-ghosts'));
await takeoff(A);await takeoff(B);
for(const p of [A,B])await until(p,()=>window.__net.status==='online'&&window.__net.online===2,null,60000);
ok(true,'two explorers online in '+ROOM);
for(const p of [A,B])await p.evaluate(()=>{window.__dt=1/30;});trace(A,'A',10000);trace(B,'B',10000);

/* ------------------------------------------------------- lobby, invite */
await A.evaluate(()=>window.__race.joinLobby('coastline'));
await until(A,()=>window.__race.lobby?.entrants.length===1,null,10000);
await until(B,()=>!!document.querySelector('.race-invite'),null,10000);
ok(/RACE OPEN/.test(await B.textContent('.race-invite'))&&/Coastline Run/.test(await B.textContent('.race-invite')),'the other explorer gets an invite');
await shot(B,'race-mp-01-invite');
await B.click('.race-invite .primary');
await until(A,()=>window.__race.lobby?.entrants.length===2,null,10000);await until(B,()=>window.__race.phase==='queueing'&&window.__race.lobby?.entrants.length===2,null,10000);
await sleep(300);await shot(A,'race-mp-02-lobby');ok(/Not ready/.test(await A.textContent('.race-lobby')),'lobby lists both racers and their ready state');
await A.click('.race-lobby .primary');await B.click('.race-lobby .primary');
await until(A,()=>window.__race.phase==='countdown',null,15000);await until(B,()=>window.__race.phase==='countdown',null,15000);
const ga=await A.evaluate(()=>({go:window.__race.goAt,slot:window.__race.slot})),gb=await B.evaluate(()=>({go:window.__race.goAt,slot:window.__race.slot}));
ok(ga.go===gb.go&&ga.go>0,'one start time for both, from the relay');ok(ga.slot!==gb.slot,`different grid slots (${ga.slot}, ${gb.slot})`);
await until(A,()=>window.__race.placed,null,15000);await frames(A,4);await shot(A,'race-mp-03-grid');
for(const p of [A,B])await p.evaluate(()=>window.__bot.start());
await until(A,()=>window.__race.phase==='racing',null,30000);await until(B,()=>window.__race.phase==='racing',null,30000);
const goSkew=Math.abs(await A.evaluate(()=>window.__race.clock)-await B.evaluate(()=>window.__race.clock));ok(true,`both racing (clock difference at the moment of reading ${goSkew.toFixed(2)} s)`);
await until(A,()=>window.__race.run?.k>=3,null,600000);await sleep(800);
const st=await A.evaluate(()=>window.__race.standings().map(s=>s.callsign+':'+s.k));ok(st.length===2,'live standings with both racers: '+st.join(' '));
const pos=await A.textContent('.race-hud-right');ok(/POSITION/.test(pos)&&/\/ 2/.test(pos),'HUD shows position ('+pos.replace(/\s+/g,' ')+')');
await shot(A,'race-mp-04-racing');
await until(A,()=>window.__race.result?.mp?.final,null,900000);await until(B,()=>window.__race.result?.mp?.final,null,900000);
const ra=await state(A),rb=await state(B);
ok(ra.result.mp.of===2&&rb.result.mp.of===2&&ra.result.mp.place!==rb.result.mp.place,`finishing order agrees: A ${ra.result.mp.place}, B ${rb.result.mp.place} (${ra.result.time.toFixed(2)} vs ${rb.result.time.toFixed(2)})`);
await sleep(500);await shot(A,'race-mp-05-results');await shot(B,'race-mp-05b-results');
ok(await A.evaluate(()=>window.__save.get().races.stats.multiplayer===1),'stats count the multiplayer race');
for(const p of [A,B])await p.evaluate(()=>{window.__bot.stop();window.__race.close();});

/* ----------------------------------------- a racer drops out mid-race */
await A.evaluate(()=>window.__race.joinLobby('reef'));await until(B,()=>!!document.querySelector('.race-invite'),null,10000);await B.click('.race-invite .primary');
await until(A,()=>window.__race.lobby?.entrants.length===2,null,10000);await A.click('.race-lobby .primary');await B.click('.race-lobby .primary');
for(const p of [A,B])await p.evaluate(()=>window.__bot.start());
await until(A,()=>window.__race.phase==='racing',null,30000);await until(B,()=>window.__race.run?.k>=2,null,600000);
// A late joiner arrives while the race is on.
const C=await open(b,Q,{w:1280,h:760});await takeoff(C);await until(C,()=>window.__net.status==='online',null,60000);
await until(C,()=>!!document.querySelector('.race-invite'),null,15000);
ok(/RACE IN PROGRESS/.test(await C.textContent('.race-invite')),'a late joiner sees the race in progress');
await C.click('.race-invite .secondary');await until(C,()=>window.__race.phase==='spectating',null,5000);await sleep(800);
ok(/Reef Slalom/.test(await C.textContent('.race-spectate')),'and can watch the standings');await shot(C,'race-mp-06-watching');
await B.context().close();
await until(A,()=>window.__race.lobby?.entrants.some(e=>e.dnf),null,20000);ok(true,'the racer who closed their browser is a DNF');
await until(A,()=>window.__race.result?.mp?.final,null,900000);
const rd=await state(A);ok(rd.result.mp.place===1&&rd.result.mp.of===2,'A still finishes and wins; the race never waits for the leaver');
await sleep(500);await shot(A,'race-mp-07-dnf');
const board=await A.evaluate(async()=>await window.__net.board('reef'));ok(Array.isArray(board)&&board.length>=1,'verified times reach the global leaderboard ('+(board?.length??0)+' entries)');
for(const p of [A,C])ok(!p.errors.length,'no page errors ('+p.errors.join(' | ')+')');
await b.close();console.log(failures()?`${failures()} FAILED`:'ALL PASSED');process.exit(failures()?1:0);
