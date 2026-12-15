// Live test against a running `npm run party:dev` (wrangler) (not part of `npm test`: needs the dev server).
// Usage: node tests/party.live.mjs [host]   (default 127.0.0.1:1999)
const HOST=process.argv[2]||'127.0.0.1:1999',ROOM='test-'+Date.now().toString(36);
const url=room=>`ws://${HOST}/parties/world/${room}`;
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(room=ROOM){const ws=new WebSocket(url(room)),inbox=[];ws.onmessage=e=>inbox.push(JSON.parse(e.data));
  return {ws,inbox,open:new Promise(r=>ws.onopen=r),closed:new Promise(r=>ws.onclose=e=>r(e)),send:m=>ws.send(typeof m==='string'?m:JSON.stringify(m)),
    last:t=>[...inbox].reverse().find(m=>m.t===t),all:t=>inbox.filter(m=>m.t===t)};}

const a=client();await a.open;a.send({t:'hello',callsign:'rn-4821',color:'#3366FF'});await sleep(150);
const wa=a.last('welcome');ok(wa&&wa.players.length===0&&wa.room===ROOM,'first player gets a welcome with an empty room');
const b=client();await b.open;b.send({t:'hello',callsign:'<b>hax</b>!!',color:'red'});await sleep(150);
const wb=b.last('welcome');ok(wb&&wb.players.length===1&&wb.players[0].callsign==='RN-4821'&&wb.players[0].color==='#3366ff','second player sees the first (callsign/colour sanitised)');
const ja=a.last('join');ok(ja&&ja.callsign==='BHAXB'&&ja.color==='#e0804f','first player is told about the join, hostile name/colour cleaned');
a.send({t:'pose',pose:{m:'plane',x:10.123,y:50,z:-20,h:1.2,p:.1,r:-.3,v:34}});await sleep(150);
const pb=b.last('pose');ok(pb&&pb.id===wa.id&&pb.pose.m==='plane'&&pb.pose.x===10.12,'poses are relayed to others');
ok(!a.all('pose').length,'a player never receives their own pose');
a.send({t:'pose',pose:{m:'plane',x:1e9,y:NaN,z:0,h:0,p:0,r:0,v:0}});a.send({t:'pose',pose:{m:'rocket',x:0,y:0,z:0,h:0,p:0,r:0,v:0}});a.send('{not json');a.send('x'.repeat(2000));
await sleep(150);ok(b.all('pose').length===1,'invalid, out-of-range, malformed and oversized messages are dropped');
a.send({t:'pose',pose:{m:'boat',x:1e9,y:0,z:0,h:0,p:0,r:0,v:9,s:2}});await sleep(150);const cl=b.last('pose');ok(cl.pose.x===3000&&cl.pose.s===2,'out-of-world positions are clamped');
a.send({t:'pose',pose:{m:'foot',x:5,y:2,z:5,h:0,p:0,r:0,v:3,px:40.567,py:1.2,pz:-8,ph:1.5}});await sleep(150);const pk=b.last('pose').pose;ok(pk.px===40.57&&pk.ph===1.5,'parked aircraft position travels with a player on foot');
a.send({t:'pose',pose:{m:'plane',x:5,y:40,z:5,h:0,p:0,r:0,v:30,px:1,py:1,pz:1,ph:1}});await sleep(150);ok(b.last('pose').pose.px===undefined,'no parked aircraft while flying it');
a.send({t:'pose',pose:{m:'boat',x:5,y:0,z:5,h:0,p:0,r:0,v:8,s:1,k:3,q:2}});await sleep(150);ok(b.last('pose').pose.k===3&&b.last('pose').pose.q===2,'mission cargo and passenger travel with the pose');
a.send({t:'pose',pose:{m:'boat',x:5,y:0,z:5,h:0,p:0,r:0,v:8,k:99,q:-4}});await sleep(150);ok(b.last('pose').pose.k===7&&b.last('pose').pose.q===undefined,'and are clamped (cargo 7 at most, no negative passengers)');
// Renaming: a second hello updates the name and colour everyone sees; the relay applies the same name rules as the panel.
const joins0=b.all('join').length;a.send({t:'hello',callsign:'sky-pirate',color:'#2F8C86'});await sleep(150);const rn=b.all('join').slice(joins0)[0];
ok(rn&&rn.id===wa.id&&rn.callsign==='SKY-PIRATE'&&rn.color==='#2f8c86','renaming mid-session reaches others as an update for the same player');
a.send({t:'hello',callsign:'SH1T',color:'#2F8C86'});await sleep(150);ok(b.last('join').callsign==='GUEST','the relay refuses names the panel refuses (leetspeak too)');
a.send({t:'hello',callsign:'RN2028',color:'#2F8C86'});await sleep(150);ok(b.last('join').callsign==='GUEST','nobody can take the house flight number');
const c0=b.all('pose').length;for(let i=0;i<60;i++)a.send({t:'pose',pose:{m:'foot',x:i,y:5,z:0,h:0,p:0,r:0,v:3}});await sleep(300);
ok(b.all('pose').length-c0<=25,`flooding is rate limited (${b.all('pose').length-c0} of 60 relayed)`);
const q=client();await q.open;q.send({t:'pose',pose:{m:'foot',x:0,y:0,z:0,h:0,p:0,r:0,v:0}});await sleep(150);ok(b.all('pose').length-c0<=25,'poses before hello are ignored');q.ws.close();
a.ws.close();await sleep(200);ok(b.last('leave')?.id===wa.id,'others are told when a player leaves');
const res=await fetch(`http://${HOST}/parties/world/${ROOM}`);const info=await res.json();ok(info.players===1&&info.max===25,`online counter endpoint (${JSON.stringify(info)})`);
// Room cap: fill a room, the next player is told where to go.
const FULL='cap-'+Date.now().toString(36),crowd=[];for(let i=0;i<25;i++){const c=client(FULL);await c.open;c.send({t:'hello',callsign:'P'+i,color:'#112233'});crowd.push(c);}
await sleep(300);const extra=client(FULL);await extra.open;extra.send({t:'hello',callsign:'LATE',color:'#112233'});const ev=await Promise.race([extra.closed,sleep(2000)]);
ok(extra.last('full')?.next===FULL+'-2'&&ev&&ev.code===4000,'26th player is redirected to the overflow room');
const over=client(FULL+'-2');await over.open;over.send({t:'hello',callsign:'LATE',color:'#112233'});await sleep(150);ok(over.last('welcome')?.room===FULL+'-2','overflow room works');
for(const c of [...crowd,over,b])c.ws.close();await sleep(200);
// Shared world: one sky per room (weather + events), forced only in dev rooms, and late joiners catch up.
const W='w-'+Date.now().toString(36),w1=client(W);await w1.open;w1.send({t:'hello',callsign:'W1',color:'#112233'});await sleep(150);
const ww1=w1.last('welcome');ok(ww1&&Math.abs(ww1.now-Date.now())<5000&&ww1.sky?.weather?.type,'welcome carries the server clock and the room sky');
const w2=client(W);await w2.open;w2.send({t:'hello',callsign:'W2',color:'#112233'});await sleep(150);
ok(JSON.stringify(w2.last('welcome')?.sky)===JSON.stringify(ww1.sky),'everyone in a room gets the same sky');
w1.send({t:'force',weather:'storm'});await sleep(150);ok(!w2.last('world'),'force is ignored outside dev rooms');
const D='dev-'+Date.now().toString(36),d1=client(D),d2=client(D);await d1.open;await d2.open;d1.send({t:'hello',callsign:'D1',color:'#112233'});d2.send({t:'hello',callsign:'D2',color:'#112233'});await sleep(150);
d2.send({t:'force',weather:'rain'});await sleep(150);ok(d1.last('world')?.sky.weather.type==='rain'&&d2.last('world')?.sky.weather.type==='rain','dev room: forced weather reaches everyone (sender included)');
d1.send({t:'force',event:'whale'});await sleep(150);const e1=d1.last('world')?.sky.event,e2=d2.last('world')?.sky.event;
ok(e1?.type==='whale'&&e2?.id===e1.id&&e2.p.spot===e1.p.spot,'dev room: a forced event is the same event (id, params) for everyone');
await sleep(1200);const d3=client(D);await d3.open;d3.send({t:'hello',callsign:'LATE',color:'#112233'});await sleep(150);const w3=d3.last('welcome');
ok(w3?.sky.event?.id===e1.id&&w3.now-w3.sky.event.start>=1000,`late joiner gets the running event and can work out its progress (${w3&&((w3.now-w3.sky.event.start)/1000).toFixed(1)} s in)`);
d1.send({t:'force',weather:'tornado'});d1.send({t:'force',event:'kraken'});await sleep(150);ok(d1.last('world')?.sky.weather.type==='rain'&&d1.last('world')?.sky.event.type==='whale','unknown weather / events are ignored');
const gi=await (await fetch(`http://${HOST}/parties/world/${D}`)).json();ok(gi.sky?.event?.id===e1.id,'the counter endpoint shares the sky too');
for(const c of [w1,w2,d1,d2,d3])c.ws.close();

// Races: a hostless lobby, a shared start time, relay-stamped checkpoints, verification and the global board.
const RR='race-'+Date.now().toString(36),r1=client(RR),r2=client(RR);await r1.open;await r2.open;
r1.send({t:'hello',callsign:'RACER-A',color:'#d24a3c'});r2.send({t:'hello',callsign:'RACER-B',color:'#3f7fc4'});await sleep(200);
r1.send({t:'race',a:'join',course:'reef'});await sleep(150);
const lob=r2.last('race');ok(lob?.a==='state'&&lob.race.phase==='lobby'&&lob.race.entrants.length===1,'others in the room see a new lobby');
r2.send({t:'race',a:'join',course:'reef'});await sleep(150);ok(r1.last('race')?.race?.entrants.length===2,'a second racer joins the same lobby');
r1.send({t:'race',a:'ready',on:true});r2.send({t:'race',a:'ready',on:true});await sleep(250);
const go=r1.last('race').race;ok(go.phase==='race'&&Math.abs(go.start-(Date.now()+6000))<1500&&r2.last('race').race.start===go.start,'everyone ready: one start time for all ('+(go.start-Date.now())+' ms ahead)');
const late=client(RR);await late.open;late.send({t:'hello',callsign:'LATECOMER',color:'#112233'});await sleep(150);
ok(late.last('welcome')?.races?.[0]?.id===go.id,'a late joiner hears about the race in progress');
late.send({t:'race',a:'join',course:'reef'});await sleep(150);ok(late.last('race')?.a==='error'&&late.last('race').error==='running','and cannot join it mid-race');
r1.send({t:'race',a:'cp',k:0,time:1});await sleep(100);ok(r1.last('race').race.entrants.every(e=>e.k===0),'no checkpoints count before GO');
await sleep(go.start-Date.now()+50);
// Both race the 12 reef gates: A a touch quicker than B. Times stay just behind what the relay measures.
const t0=Date.now();for(let k=0;k<12;k++){await sleep(1700);const el=(Date.now()-t0)/1000;r1.send({t:'race',a:'cp',k,time:+(el-.05).toFixed(3)});r2.send({t:'race',a:'cp',k,time:+(el+.02).toFixed(3)});}
await sleep(400);
const vA=r1.last('race'),done=[...r2.all('race')].reverse().find(m=>m.a==='state')?.race;
ok(r1.all('race').some(m=>m.a==='verified'&&m.ok&&m.rank>=1&&m.board?.some(b=>b.callsign==='RACER-A')),'a clean finish is verified and goes on the global board');
ok(done?.phase==='done'&&done.entrants[0].fin&&done.entrants[1].fin,'race done when everyone has finished ('+vA?.a+')');
const fin=done.entrants.map(e=>[e.callsign,e.fin.t]).sort((a,b)=>a[1]-b[1]);ok(fin[0][0]==='RACER-A','finishing order by time: '+JSON.stringify(fin));
const board=await (await fetch(`http://${HOST}/parties/world/${RR}?board=reef`)).json();ok(board.board.some(b=>b.callsign==='RACER-A'&&b.t>10),'leaderboard endpoint serves the board ('+board.board.length+' entries)');
ok((await fetch(`http://${HOST}/parties/world/${RR}?board=nope`)).status===404,'unknown course: 404');
// A run that is too quick is not believed and stays off the board.
r1.send({t:'race',a:'solo',course:'coastline'});await sleep(100);for(let k=0;k<8;k++){r1.send({t:'race',a:'cp',k,time:(k+1)*.15});}await sleep(300);
const bad=[...r1.all('race')].reverse().find(m=>m.a==='verified');ok(bad?.course==='coastline'&&bad.ok===false&&bad.rank===0,'an impossible solo time is unverified and not ranked');
ok(!r2.all('race').some(m=>m.race?.course==='coastline'),'solo runs are not broadcast to the room');
// Disconnecting mid-race is a DNF and the race carries on for the others.
r1.send({t:'race',a:'join',course:'lowdash'});r2.send({t:'race',a:'join',course:'lowdash'});await sleep(150);r1.send({t:'race',a:'ready',on:true});r2.send({t:'race',a:'ready',on:true});await sleep(200);
const ld=r2.last('race').race;await sleep(ld.start-Date.now()+100);r1.ws.close();await sleep(300);
const after=[...r2.all('race')].reverse().find(m=>m.a==='state'&&m.race.course==='lowdash')?.race;ok(after?.phase==='race'&&after.entrants.find(e=>e.callsign==='RACER-A')?.dnf,'a racer who disconnects is a DNF; the race goes on');
r2.send({t:'race',a:'leave'});await sleep(200);ok([...r2.all('race')].reverse().find(m=>m.race?.course==='lowdash')?.race.phase==='done','when the last racer leaves, the race ends');
const rec=client('_records');const ce=await Promise.race([rec.closed,sleep(1500)]);ok(ce&&ce.code===4001,'the records instance is not a room');
for(const c of [r2,late])c.ws.close();

console.log(fails?`${fails} FAILED`:'ALL PASSED');process.exit(fails?1:0);
