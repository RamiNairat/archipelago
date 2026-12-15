// Missions end to end in a real browser (headless Chromium on the GPU, `?debug&fixedstep&net=off`): all three job
// types from the first E to MISSION COMPLETE, walking, boarding, sailing and handing over with real key presses,
// then the edge cases (cancel, a fragile crash, a reload with cargo in hand, a race with a passenger aboard, a race
// with a parcel, storm and night offers). The cross-island flight of the package job is the one step simulated: the
// aircraft takes off for real with the parcel, then is set down on the University grass strip (that every strip
// can be landed on is proven by tests/missions.test.mjs with the real flight model).
// Needs `npx vite --host 127.0.0.1 --port 5173`.
import {launch,open,takeoff,frames,until,shot,ok,failures,sleep} from './racebot.mjs';
import {installNav} from './navbot.mjs';
const b=await launch(),p=await open(b,'?debug&fixedstep&net=off');
await installNav(p);await p.evaluate(()=>{localStorage.removeItem('rn-world-save');});await p.reload();await p.waitForSelector('.takeoff:not([disabled])',{timeout:180000});await installNav(p);
await takeoff(p);await p.evaluate(()=>{window.__dt=1/30;});
const t0=Date.now(),log=m=>console.log(`[${((Date.now()-t0)/1000).toFixed(0)}s] ${m}`);
const st=()=>p.evaluate(()=>window.__missions.debug.state());
const diag=async(what)=>{console.log('STUCK '+what+' '+JSON.stringify(await p.evaluate(()=>{const t=window.__travel,w=t.walker,b=t.boats[t.boat],f=window.__flight.current;return {mode:t.mode,walker:[w.x,w.z].map(v=>+v.toFixed(1)),boat:b?[b.x,b.z,b.speed].map(v=>+v.toFixed(1)):null,plane:[f.x,f.z,f.heading,f.speed].map(v=>+v.toFixed(2)),prompt:t.prompt?.id,panel:window.__missions.panel,mission:window.__missions.debug.state().active,race:window.__race.phase,nav:window.__nav&&{i:window.__nav.i,done:window.__nav.done}};})));await shot(p,'mission-stuck');};
const wait=async(fn,arg,ms)=>{try{await until(p,fn,arg,ms);}catch(e){await diag(String(fn).slice(0,80));throw e;}};
const mode=()=>p.evaluate(()=>window.__travel.mode);
const prompt=()=>p.evaluate(()=>window.__travel.prompt);
const go=async(pts,o={})=>{await p.evaluate(([pts,o])=>window.__nav.go(pts,o),[pts,o]);await wait(()=>window.__nav.done,null,400000);};
const press=async k=>{await p.keyboard.press(k);await frames(p,4);};
const waitPrompt=async(prefix,ms=20000)=>{try{await wait(pre=>window.__travel.prompt?.id?.startsWith(pre),prefix,ms);}catch(e){console.log('NO PROMPT '+prefix+' '+JSON.stringify(await p.evaluate(()=>{const t=window.__travel,w=t.walker,b=t.boats[t.boat],f=window.__flight.current;return {mode:t.mode,walker:[w.x,w.z].map(v=>+v.toFixed(1)),boat:b?[b.x,b.z,b.speed].map(v=>+v.toFixed(1)):null,plane:[f.x,f.z,f.heading].map(v=>+v.toFixed(2)),prompt:t.prompt?.id};})));await shot(p,'mission-fail-'+prefix);throw e;}return prompt();};
const notes=()=>p.evaluate(()=>window.__race.notes.map(n=>n.text+(n.sub?' · '+n.sub:'')));
const accept=async(id)=>{
  // Through the panel when the job is on the board; otherwise the debug hook (jobs rotate with the clock).
  const s=await st();if(s.offers.includes(id)&&await p.$('.mission-panel')){await p.click(`.mission-list button:has-text("${(await p.evaluate(i=>window.__missions.offers.find(t=>t.id===i)?.title,id))}")`).catch(()=>{});await sleep(150);await p.click('.mission-detail .primary');return 'board';}
  await p.evaluate(i=>window.__missions.close(),id);await p.evaluate(i=>window.__missions.debug.force(i),id);return 'forced';};
const parkPlane=async(x,z,heading)=>p.evaluate(([x,z,h])=>{const f=window.__flight.current;window.__flight.current={...f,x,z,y:9,heading:h,speed:0,vx:0,vy:0,vz:0,grounded:true,mode:'stopped',setting:0,throttle:0,touch:null,held:false,recovering:false,airT:99};},[x,z,heading]);
const doorOf=()=>p.evaluate(()=>{const s=window.__flight.current,h=s.heading;return [s.x+Math.cos(h)*-2.6+Math.sin(h)*-1.75,s.z+Math.sin(h)*-2.6-Math.cos(h)*-1.75];});

/* ======================================================= 1. PACKAGE DELIVERY */
log('package: climb out on the runway');
await press('e');await wait(()=>window.__travel.mode==='onFoot',null,20000);
ok((await st()).records.hubs.includes('dispatch'),'Airport Dispatch is discovered on arrival');
await go([[18,40],[46,26],[52.5,12]],{tol:.7});
const bp=await waitPrompt('mission-board-dispatch');ok(/AIRPORT DISPATCH/.test(bp.title)&&bp.action==='See jobs','at the board: AIRPORT DISPATCH · E See jobs');
await press('e');await wait(()=>window.__missions.panel?.kind==='board',null,5000);await sleep(300);await shot(p,'mission-01-board');
const boardText=await p.textContent('.mission-panel');ok(/Available jobs/.test(boardText)&&/Accept/.test(boardText)&&/Recommended/.test(boardText),'the board lists jobs with details, recommended vehicle and Accept');
ok(await p.evaluate(()=>window.__flight&&true)&&(await p.evaluate(()=>document.querySelector('.mission-panel')!==null)),'panel open (the world pauses)');
const how=await accept('uni-packs');ok((await st()).active?.id==='uni-packs',`accepted the University course packs (${how})`);
await wait(()=>!!document.querySelector('.mission-tracker'),null,5000);ok(/Pick up the parcel/.test(await p.textContent('.mission-tracker')),'tracker: pick up the parcel');
await go([[51.4,6.2]],{tol:1});const pk=await waitPrompt('mission-pickup-dispatch');ok(/PARCEL/.test(pk.title),'at the parcel: PARCEL · E Pick up');
await press('e');let s=await st();ok(s.active.stage===1&&s.cargo?.holder==='player','picked up: the parcel is in your arms');await frames(p,10);await shot(p,'mission-02-carry');
log('package: back to the aircraft');
const door=await doorOf();await go([[30,32],[8,54],[-4.2,53],door],{tol:.6});/* round the tail to the door (the wing is solid) */await waitPrompt('board-plane');console.log('  focus before E: '+await p.evaluate(()=>document.activeElement?.tagName+'.'+document.activeElement?.className));await press('e');console.log('  after E: '+JSON.stringify(await p.evaluate(()=>({mode:window.__travel.mode,pending:window.__travel.pending,hint:window.__travel.hint}))));
await wait(()=>window.__travel.mode==='flying',null,20000);s=await st();ok(s.cargo?.holder==='plane','boarded: the parcel rides in the aircraft');
// A real take-off with the parcel aboard.
await p.keyboard.down('Shift');await wait(()=>!window.__flight.current.grounded,null,120000);await p.keyboard.up('Shift');await p.keyboard.down('s');await frames(p,40);await p.keyboard.up('s');
ok((await st()).cargo?.holder==='plane'&&await p.evaluate(()=>window.__flight.current.y>12),'airborne with the parcel strapped in');await frames(p,30);await shot(p,'mission-03-flying');
log('package: (simulated) cross to the University grass strip');
await parkPlane(-112,-298,Math.PI*15/180+Math.PI);await frames(p,20);
await wait(()=>window.__travel.prompt?.id==='exit-plane',null,20000);await press('e');await wait(()=>window.__travel.mode==='onFoot',null,20000);
ok((await st()).cargo?.holder==='player','climbed out: the parcel comes too');
await go([[-104,-276],[-101.5,-254.5]],{tol:1.2});
ok(await p.evaluate(()=>window.__npcs&&true)&&(await p.evaluate(()=>{const a=[...window.__npcs.cast].findIndex(n=>n.id==='recipient');return window.__npcs.states[a].vis>.5;})),'someone is waiting at the boathouse to take it');
const dp=await waitPrompt('mission-deliver-university');ok(dp.action==='Hand it over','E Hand it over');await shot(p,'mission-04-handover-before');
await press('e');await frames(p,20);s=await st();
ok(!s.active&&s.records.done===1&&s.records.byType.delivery===1,'PACKAGE DELIVERED: mission complete, recorded');ok((await notes()).some(n=>/Mission complete/.test(n)),'toast: Mission complete');
ok(s.records.ach.includes('first-job'),'achievement: First delivery');await frames(p,30);await shot(p,'mission-05-handover');

/* ===================================================== 2. LIGHTHOUSE SUPPLY RUN */
log('lighthouse: back home by aircraft (return to aircraft, set down at home)');
await p.click('.return-button');await wait(()=>window.__travel.mode==='flying',null,20000);await parkPlane(0,46,0);await frames(p,10);
await press('e');await wait(()=>window.__travel.mode==='onFoot',null,20000);
await go([[-20,60],[-47,72.5]],{tol:.7});await waitPrompt('mission-board-marina');await press('e');await wait(()=>window.__missions.panel?.kind==='board',null,5000);await sleep(200);
ok((await st()).records.hubs.includes('marina'),'Marina Dispatch discovered');await shot(p,'mission-06-marina-board');
ok((await accept('lh-groceries'))&&(await st()).active?.id==='lh-groceries','accepted the Lighthouse Supply Run');
await go([[-46.6,77.6]],{tol:.9});await waitPrompt('mission-pickup-marina');await press('e');ok((await st()).cargo?.holder==='player','supply crate picked up');
const step=await p.evaluate(()=>{const b=window.__travel.boats.find(b=>b.dock==='marina');return [-40+(b.x+40)*(.95/3.95),b.z];});
await go([[-40,86],[-40,step[1]-1],step],{tol:.8});await waitPrompt('boat-');await press('e');await wait(()=>window.__travel.mode==='boating',null,20000);
ok((await st()).cargo?.holder==='boat','in the boat: the crate rides on the deck');await frames(p,20);await shot(p,'mission-07-boat-cargo');
log('lighthouse: sailing to the lighthouse landing');
await go([[-60,125],[-160,118],[-300,108],[-336,102],[-341.2,86]],{tol:2.5,slow:22});
await waitPrompt('dock-landing',30000);await press('e');await wait(()=>window.__travel.mode==='onFoot',null,30000);
ok((await st()).cargo?.holder==='player','ashore: the crate comes too');
await go([[-348,62],[-355,32],[-357.5,18.5]],{tol:1.2});
ok(await p.evaluate(()=>{const i=window.__npcs.cast.findIndex(n=>n.id==='keeperM');return window.__npcs.states[i].vis>.5;}),'the keeper is waiting outside the cottage');
await shot(p,'mission-08-keeper');
const kp=await waitPrompt('mission-deliver-lighthouse');ok(kp.title==='LIGHTHOUSE KEEPER','E Hand it over · LIGHTHOUSE KEEPER');
await press('e');await frames(p,10);s=await st();ok(!s.active&&s.records.byType.lighthouse===1,'LIGHTHOUSE SUPPLY RUN complete');await frames(p,40);await shot(p,'mission-09-keeper-handover');

/* ========================================================= 3. PASSENGER BY BOAT */
log('passenger: back to the boat, accept a ride');
const lstep=await p.evaluate(()=>{const b=window.__travel.boats.find(b=>b.dock==='landing');return [-345+(b.x+345)*(.95/3.95),b.z];});
await go([[-355,32],[-347,62],[-345,70],[lstep[0],lstep[1]-1],lstep],{tol:.8});await waitPrompt('boat-');await press('e');await wait(()=>window.__travel.mode==='boating',null,20000);
ok((await accept('pax-quiet'))&&(await st()).active?.id==='pax-quiet','accepted: a ride back to the marina for Nora');
ok(await p.evaluate(()=>window.__missions.pax?.phase==='waiting'),'Nora waits on Quiet cove jetty');
await go([[-345,108],[-250,118],[-150,195],[20,262],[38,300]],{tol:7,slow:28});
const pb=await waitPrompt('mission-pax-board-quiet',40000);ok(/NORA/.test(pb.title)&&pb.action==='Let Nora aboard','alongside: E Let Nora aboard');
await shot(p,'mission-10-pax-waiting');await press('e');
await wait(()=>window.__missions.pax?.phase==='boarding',null,5000);await frames(p,40);await shot(p,'mission-11-pax-boarding');
await wait(()=>window.__missions.pax?.phase==='aboard',null,60000);ok((await st()).active.stage===1,'Nora walked out and hopped in: aboard');
// No racing with a passenger.
await p.evaluate(()=>window.__race.startSolo('marina'));await frames(p,4);ok((await p.evaluate(()=>window.__race.phase))!=='countdown'&&(await notes()).some(n=>/Drop Nora off first/.test(n)),'a race won\'t start with a passenger aboard');
log('passenger: sailing to the marina');
await go([[20,250],[-30,140],[-40,108]],{tol:6,slow:24});await frames(p,10);await shot(p,'mission-12-pax-aboard');
const pd=await waitPrompt('mission-pax-drop-marina',40000);ok(pd.action==='Let Nora off','at the marina: E Let Nora off');await press('e');
await wait(()=>!window.__missions.active,null,60000);s=await st();ok(s.records.byType.passenger===1&&s.records.done===3,'PASSENGER DELIVERED: all three job types done');
await frames(p,40);await shot(p,'mission-13-pax-ashore');ok((await notes()).some(n=>/Passenger delivered/.test(n)),'toast: Passenger delivered');
await wait(()=>!window.__missions.pax,null,60000);ok(true,'Nora walked ashore, waved and went home');

/* ============================================================= edge cases */
log('edge cases');
// Cancel with cargo in hand: everything goes back to normal.
await p.evaluate(()=>{window.__missions.debug.force('letters');window.__missions.pickup();});ok((await st()).cargo,'(letters picked up)');
await p.click('.mission-tracker .race-close');await frames(p,4);s=await st();ok(!s.active&&!s.cargo&&!(await p.$('.mission-tracker')),'cancel: no job, no cargo, no tracker, no marker');
ok(await p.evaluate(()=>document.querySelector('.mission-target')?.style.visibility!=='visible'),'the mission marker is gone');
// A fragile lamp and a crash landing: the job ends gently.
await p.click('.return-button').catch(()=>{});await wait(()=>window.__travel.mode==='flying',null,20000);
await p.evaluate(()=>{window.__missions.debug.force('lh-lamp');window.__missions.pickup();const f=window.__flight.current;window.__flight.current={...f,x:0,z:20,y:10.2,heading:0,speed:25,grounded:false,sink:13,vy:-13,pitch:0,bank:0,mode:'descent',held:false};});
await wait(()=>!window.__missions.active,null,20000);ok((await notes()).some(n=>/didn’t survive that landing/.test(n)),'fragile lamp + crash landing: "Mission ended" (no other penalty)');
// A sturdy parcel survives a crash, and a reload.
await p.evaluate(()=>{window.__missions.debug.force('hangar-prop');window.__missions.pickup();window.__save.flush();});await frames(p,5);
await p.reload();await p.waitForSelector('.takeoff:not([disabled])',{timeout:180000});await installNav(p);await takeoff(p);await frames(p,10);
s=await st();ok(s.active?.id==='hangar-prop'&&s.active.stage===1&&s.cargo?.holder==='plane','reload: the job and the parcel are still yours');
// Racing with a parcel: the tracker steps aside, the cargo rides along, and comes back afterwards.
await p.evaluate(()=>window.__race.startSolo('coastline'));await wait(()=>window.__race.phase==='countdown',null,10000);await frames(p,4);
ok(!(await p.$('.mission-tracker'))&&(await st()).cargo,'during a race: no mission tracker, cargo still aboard');
await p.evaluate(()=>window.__race.cancel());await frames(p,4);ok(!!(await p.$('.mission-tracker')),'after the race: the tracker is back');
await p.evaluate(()=>window.__missions.cancel());
// Weather and night bring their own jobs.
await p.evaluate(()=>window.__live.force({weather:'storm'}));await wait(()=>window.__missions.offers.some(t=>t.id==='lh-battery'),null,15000).catch(()=>{});
ok((await st()).offers.includes('lh-battery'),'storm: the emergency lighthouse battery is on offer');
await p.click('button[aria-label="Switch to night"]');await frames(p,60);ok((await st()).offers.includes('lh-radio'),'night: the radio parts night run is on offer');
await p.click('.jobs-button');await frames(p,4);await shot(p,'mission-14-log');
const lg=await p.textContent('.mission-log');ok(/Recent/.test(lg)&&/Lighthouse Supply Run/.test(lg)&&/Badges/.test(lg),'Jobs log: recent jobs, numbers, badges');
ok(!p.errors.length,'no page errors ('+p.errors.join(' | ')+')');
await b.close();console.log(failures()?`${failures()} FAILED`:'ALL PASSED');process.exit(failures()?1:0);
