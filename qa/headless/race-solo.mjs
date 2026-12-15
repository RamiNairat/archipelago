// Solo racing, end to end in a real browser: find a race in the world, menu, countdown on the rail, the bot flies
// every gate with real key presses, finish, results, PB saved, retry against the ghost, a missed gate, cancel,
// a boat race, night and weather, and everything still there after a reload.
// Needs `npx vite --host 127.0.0.1 --port 5173` running (multiplayer off here: ?net=off).
import {launch,open,takeoff,frames,state,until,shot,ok,failures,sleep,trace} from './racebot.mjs';
const Q='?debug&fixedstep&net=off';
const b=await launch(),p=await open(b,Q);
await p.evaluate(()=>{localStorage.removeItem('rn-world-ghosts');});
await takeoff(p);await p.evaluate(()=>{window.__dt=1/30;});trace(p,'solo');
const t0=Date.now(),log=m=>console.log(`[${((Date.now()-t0)/1000).toFixed(0)}s] ${m}`);

/* ---------------------------------------------------------- find a race */
// Put the aircraft in the air near the Coastline Run start marker: the prompt appears.
await p.evaluate(()=>{const s=window.__flight.current;Object.assign(s,{x:-120,y:32,z:170,heading:Math.PI/2,speed:34,grounded:false,mode:'cruise',setting:.62,throttle:.62,pitch:0,bank:0});});
await frames(p,10);
const prompt=await p.evaluate(()=>window.__travel.prompt);
ok(prompt?.id==='race-start-coastline'&&/AIR RACE/.test(prompt.title),'flying near a start marker shows the race prompt: '+JSON.stringify(prompt&&{t:prompt.title,a:prompt.action}));
const found=await p.evaluate(()=>window.__save.get().races.found);ok(found.includes('coastline'),'the course is discovered on the way ('+found.join(', ')+')');
await shot(p,'race-01-prompt');
await p.keyboard.press('e');await until(p,()=>window.__race.phase==='menu',null,20000);
ok(await p.evaluate(()=>window.__race.menu?.course==='coastline'),'E opens the race menu on that course');
await sleep(400);await shot(p,'race-02-menu');
const menuText=await p.textContent('.race-menu');ok(/Coastline Run/.test(menuText)&&/Start solo/.test(menuText)&&/World record/.test(menuText)&&/Distance/.test(menuText),'menu shows name, facts, best, record and actions');

/* ---------------------------------------------------------- solo run 1 */
await p.click('.race-menu .primary');
await until(p,()=>window.__race.phase==='countdown',null,10000);
const rail=await p.evaluate(()=>({s:{...window.__flight.current},locked:window.__race.locked,clock:window.__race.clock}));
ok(rail.locked&&rail.s.speed>30&&!rail.s.grounded,'countdown: the plane rolls in on the starting rail, controls locked');
await frames(p,24);await shot(p,'race-03-countdown');
await p.evaluate(()=>window.__bot.start());
await until(p,()=>window.__race.phase==='racing',null,60000);log('GO');
const go=await p.evaluate(()=>{const c=window.__race.course,s=window.__flight.current;return Math.hypot(s.x-c.start.x,s.z-c.start.z);});
ok(go<8,`GO happens on the start line (${go.toFixed(1)} m away)`);
await until(p,()=>window.__race.run?.k>=3,null,300000);await shot(p,'race-04-rings');
const hud=await p.textContent('.race-hud');ok(/COASTLINE RUN/.test(hud)&&/GATE/.test(hud)&&/\d\d:\d\d\.\d\d/.test(hud),'race HUD: name, gate count and a running clock ('+hud.replace(/\s+/g,' ')+')');
await until(p,()=>window.__race.phase==='finished'||window.__race.phase==='results',null,600000);log('finished');
await shot(p,'race-05-finish');
const r1=await state(p);ok(r1.result&&r1.result.time>10&&r1.result.firstTime,`finished in ${r1.result?.time.toFixed(3)} s, a first time`);
await until(p,()=>window.__race.phase==='results',null,30000);await sleep(300);await shot(p,'race-06-results');
const saved=await p.evaluate(()=>window.__save.get().races);
const total=await p.evaluate(()=>window.__race.course?.total??7);ok(Math.abs(saved.pb.coastline?.t-r1.result.time)<.001&&saved.pb.coastline.splits.length===total,`personal best and ${total} splits saved`);
ok(saved.ach.includes('first-flight'),'achievement: first flight');
ok(await p.evaluate(()=>!!localStorage.getItem('rn-world-ghosts')&&JSON.parse(localStorage.getItem('rn-world-ghosts')).g['coastline:standard']),'ghost of the best run stored');

/* ------------------------------------------------- retry: the ghost */
await p.click('.race-results .primary');await until(p,()=>window.__race.phase==='countdown',null,10000);
ok((await state(p)).history.slice(-3).join(' ').includes('retrying'),'retry goes through RETRYING into a new countdown');
await until(p,()=>window.__race.phase==='racing',null,60000);await until(p,()=>window.__race.run?.k>=2,null,300000);
ok(await p.evaluate(()=>!!window.__race.ghostPose),'the PB ghost races alongside');
await p.evaluate(()=>{window.__dt=1/60;});await frames(p,6);await shot(p,'race-07-ghost');await p.evaluate(()=>{window.__dt=1/30;});
const delta=await p.evaluate(()=>window.__race.delta);ok(typeof delta==='number','live delta against the best ('+delta+')');
await until(p,()=>window.__race.phase==='results',null,600000);
const r2=await state(p);ok(r2.result.retries===1&&Math.abs(r2.result.prev-r1.result.time)<.001,`second run ${r2.result.time.toFixed(3)} compared with ${r1.result.time.toFixed(3)} (retries ${r2.result.retries})`);

/* ----------------------------------------------- missed gate, cancel */
await p.evaluate(()=>{window.__race.close();window.__race.openMenu('airfield','islandhop');});await until(p,()=>window.__race.phase==='menu',null,5000);
await p.evaluate(()=>{window.__bot.skip=2;window.__race.startSolo('islandhop');});
await until(p,()=>window.__race.run?.missed===2,null,600000);
const notes=await p.evaluate(()=>window.__race.notes.map(n=>n.text));ok(notes.some(n=>/Missed checkpoint/i.test(n)),'missing a gate: MISSED CHECKPOINT, not counted ('+notes.join(' | ')+')');
await shot(p,'race-08-missed');
const marker=await p.evaluate(()=>document.querySelector('.race-target')?.className+' '+document.querySelector('.race-target b')?.textContent);ok(/missed/.test(marker)&&/RETURN TO GATE/.test(marker),'the marker points back to the missed gate');
await p.evaluate(()=>{window.__bot.skip=-1;});await until(p,()=>window.__race.run?.k>=3,null,600000);ok(true,'flying back through it, the run continues');
await p.evaluate(()=>window.__bot.stop());
await p.keyboard.press('Escape');await frames(p,3);await shot(p,'race-09-pause');
const pauseText=await p.textContent('.pause-card');ok(/Cancel race/.test(pauseText)&&/Restart race/.test(pauseText)&&/last checkpoint/.test(pauseText),'Escape: pause card offers resume, checkpoint, restart, cancel');
await p.click('.pause-race button:has-text("Cancel race")');await frames(p,3);
const cancelled=await state(p);ok(cancelled.phase==='idle'&&cancelled.history.join(' ').includes('cancelled'),'cancel returns to free flight ('+cancelled.history.slice(-2).join(' ')+')');
ok(await p.evaluate(()=>!window.__travel.racing&&!document.querySelector('.race-hud')),'race HUD and flags cleared');

/* ------------------------------------------------- boat race at night */
await p.evaluate(()=>{window.__race.openMenu('marina','reef');});await until(p,()=>window.__race.phase==='menu',null,5000);
await p.evaluate(()=>window.__race.startSolo('reef'));await until(p,()=>window.__race.phase==='countdown',null,5000);
ok(await p.evaluate(()=>window.__travel.mode==='boating'&&!!window.__travel.hold),'boat race: put at the helm on the grid, held until GO');
await p.click('button[aria-label="Switch to night"]');
await frames(p,40);await shot(p,'race-10-boat-night-grid');
await p.evaluate(()=>window.__bot.start());await until(p,()=>window.__race.phase==='racing',null,60000);
await until(p,()=>window.__race.run?.k>=4,null,600000);await shot(p,'race-11-boat-night');
await until(p,()=>window.__race.phase==='finished'||window.__race.phase==='results',null,900000);
const rb=await state(p);ok(rb.result&&rb.result.night,`reef slalom finished at night in ${rb.result?.time.toFixed(2)} s`);
const ach=await p.evaluate(()=>window.__save.get().races.ach);ok(ach.includes('captain')&&ach.includes('night-owl'),'achievements: captain, night owl ('+ach.join(', ')+')');
await until(p,()=>window.__race.phase==='results',null,30000);await sleep(300);await shot(p,'race-12-boat-results');
await p.evaluate(()=>window.__race.close());
await p.click('button[aria-label="Switch to day"]');

/* --------------------------------------------------- weather: fog, rain */
await p.evaluate(()=>{window.__live.force({weather:'fog'});window.__race.startSolo('lighthouse','open');});
await until(p,()=>window.__race.phase==='racing',null,60000);await frames(p,90);await shot(p,'race-13-fog');
ok(await p.evaluate(()=>!window.__travel.calm),'live weather mode: the wind is on');
await p.evaluate(()=>{window.__live.force({weather:'rain'});});await frames(p,120);await shot(p,'race-14-rain');
await until(p,()=>window.__race.run?.lap>=1,null,900000);ok(true,'lap 2 reached in the rain');
await p.evaluate(()=>window.__bot.stop());await p.evaluate(()=>window.__race.cancel());

/* ---------------------------------------------------------- persistence */
await p.reload();await p.waitForSelector('.takeoff:not([disabled])',{timeout:180000});
const after=await p.evaluate(()=>({pb:JSON.parse(localStorage.getItem('rn-world-save')).races.pb,ghost:Object.keys(JSON.parse(localStorage.getItem('rn-world-ghosts')).g)}));
ok(after.pb.coastline&&after.pb.reef,'PBs survive a reload: '+Object.keys(after.pb).join(', '));ok(after.ghost.includes('coastline:standard'),'ghosts survive a reload: '+after.ghost.join(', '));
ok(!p.errors.length,'no page errors ('+p.errors.join(' | ')+')');
await b.close();console.log(failures()?`${failures()} FAILED`:'ALL PASSED');process.exit(failures()?1:0);
