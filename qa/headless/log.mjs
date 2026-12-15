import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const SHOTS=process.env.SHOTS||'qa/shots';mkdirSync(SHOTS,{recursive:true});
const b=await chromium.launch({args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};const errs=[];
const URL='http://127.0.0.1:4173/?debug&fixedstep&net=off';
// Fresh visitor
{const ctx=await b.newContext({viewport:{width:1200,height:700}});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
 await p.goto(URL);await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
 ok(await p.evaluate(()=>window.__save.get().prefs.seenVersion)!=='','fresh visitor: version recorded on arrival');
 ok(!(await p.$('.log-dot')),'fresh visitor: no new-update dot');
 ok((await p.textContent('.log-button')).includes('V0.10.0'),'footer shows the version');await ctx.close();}
// Returning visitor from before the log existed
{const ctx=await b.newContext({viewport:{width:1200,height:700}});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('rn-world-save',JSON.stringify({v:1,callsign:'KITE-11',planeColor:'#e0804f',discoveries:[],boats:{},prefs:{sound:false,night:false,callsignTip:true}}));}});
 await p.goto(URL);await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
 ok(!!(await p.$('.log-dot')),'returning visitor: dot for the new release');
 await p.click('.takeoff');await p.waitForTimeout(1500);await p.click('.log-button');await p.waitForSelector('.update-log');
 const info=await p.evaluate(()=>({open:[...document.querySelectorAll('.update-log details')].map(d=>d.open),fresh:[...document.querySelectorAll('.update-log details.fresh summary strong')].map(s=>s.textContent),focus:document.activeElement?.className,count:document.querySelectorAll('.update-log details').length}));
 ok(info.fresh.length===1&&info.fresh[0]==='A living world'&&info.open[0]&&!info.open[1],`only the unseen release is new and open (${JSON.stringify(info.fresh)})`);
 ok(info.count===12&&info.focus==='update-close','all releases listed, focus on close');
 const f0=await p.evaluate(()=>window.__frames);await p.waitForTimeout(2500);const pos=await p.evaluate(()=>{const s=window.__flight.current;return s.x+s.z;});await p.waitForTimeout(2500);
 ok(Math.abs(await p.evaluate(()=>{const s=window.__flight.current;return s.x+s.z;})-pos)<1e-6,'flight is paused while the log is open');
 await p.screenshot({path:`${SHOTS}/update-log.png`,animations:'disabled'});
 await p.keyboard.press('Escape');await p.waitForTimeout(500);
 ok(!(await p.$('.update-log'))&&await p.evaluate(()=>document.activeElement?.classList.contains('log-button')),'Escape closes it and focus returns to the footer button');
 ok(!(await p.$('.log-dot'))&&await p.evaluate(()=>window.__save.get().prefs.seenVersion)==='0.10.0','dot cleared, seen version saved');
 await p.evaluate(()=>{window.__save.flush();});await p.reload();await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
 ok(!(await p.$('.log-dot')),'after a refresh: still no dot');await ctx.close();}
ok(!errs.length,'no page errors '+errs.join(' | '));
console.log(fails?`${fails} FAILED`:'ALL PASSED');await b.close();
