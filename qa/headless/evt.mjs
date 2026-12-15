import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const SHOTS=process.env.SHOTS||'qa/shots';mkdirSync(SHOTS,{recursive:true});
const night=!!process.env.NIGHT,list=(process.env.EV||'cargo,whale,aurora,beacon').split(','),TAG=process.env.TAG||'ev';
const b=await chromium.launch({args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
const p=await (await b.newContext({viewport:{width:960,height:560}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/TUNNEL|ERR_/.test(m.text()))errs.push(m.text().slice(0,300))});
await p.goto('http://127.0.0.1:4173/?debug&fixedstep&net=off');await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
await p.addStyleTag({content:'.flight-debug{display:none!important}'});
if(night)await p.click('button[aria-label="Switch to night"]');
await p.click('.takeoff');
const frames=async n=>{const s=await p.evaluate(()=>window.__frames||0);await p.waitForFunction(t=>(window.__frames||0)>=t,s+n,{timeout:900000,polling:50});};
await frames(3);await p.evaluate(()=>{window.__dt=.05;});await p.keyboard.press('h');
const setup={
 cargo:{el:38,place:`const q=P.cargo(e,e.elapsed+4);return {tx:q.x,ty:q.y,tz:q.z,d:120,dy:-25};`},
 whale:{el:+(process.env.WEL||10.8),place:`const q=P.whale(e,13);return {tx:q.x,ty:0,tz:q.z,d:90,dy:14,yaw:.3};`},
 aurora:{el:80,place:`return {tx:0,ty:60,tz:-2000,d:2100,dy:0,x:0,z:100,y:70,pitch:.25};`},
 beacon:{el:20,place:`return {lh:true};`},
};
for(const ev of list){const S=setup[ev];
  const fix=async()=>p.evaluate(([ev,el])=>{const L=window.__live;if(L.sky.event?.type!==ev)L.force({event:ev});L.sky.event.start=L.now()-el*1000;},[ev,S.el]);
  await fix();
  await p.evaluate(([ev,body])=>{const L=window.__live,e=L.event();const P={cargo:window.__poses.cargoPose,whale:window.__poses.whalePose};const r=new Function('e','P',body)(e,P);
    const s=window.__flight.current;let x,y,z,h;
    if(r.lh){const lh=window.__poses.lighthouse;x=lh.x+90;z=lh.z+60;y=45;h=Math.atan2(lh.x-x,-(lh.z-z));}
    else if(r.x!==undefined){x=r.x;y=r.y;z=r.z;h=0;}
    else{const a=1.1;x=r.tx+Math.cos(a)*r.d;z=r.tz+Math.sin(a)*r.d;y=r.ty+r.dy;h=Math.atan2(r.tx-x,-(r.tz-z))+(r.yaw||0);}
    Object.assign(s,{x,y,z,heading:h,speed:0,grounded:false,held:true,bank:0,pitch:r.pitch??(r.dy>0?-.12:r.dy<0?.15:.05)});},[ev,S.place]);
  for(let i=0;i<8;i++){await fix();await frames(1);}
  await p.screenshot({path:`${SHOTS}/${TAG}-${ev}.png`,animations:'disabled'});console.log('shot',ev,await p.evaluate(()=>JSON.stringify({ev:window.__live.event()?.type,el:window.__live.event()?.elapsed|0,note:document.querySelector('.world-note')?.textContent})));}
console.log('errors',errs);await b.close();
