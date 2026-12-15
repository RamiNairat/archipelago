import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const SHOTS=process.env.SHOTS||'qa/shots';mkdirSync(SHOTS,{recursive:true});
const night=!!process.env.NIGHT,list=(process.env.WX||'clear,overcast,rain,fog,windy,storm').split(','),TAG=process.env.TAG||'wx';
const b=await chromium.launch({args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
const p=await (await b.newContext({viewport:{width:960,height:560}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/TUNNEL|ERR_/.test(m.text()))errs.push(m.text().slice(0,300))});
await p.goto('http://127.0.0.1:4173/?debug&fixedstep&net=off');await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
await p.addStyleTag({content:'.flight-debug{display:none!important}'});
if(night)await p.click('button[aria-label="Switch to night"]');
await p.click('.takeoff');
const frames=async n=>{const s=await p.evaluate(()=>window.__frames||0);await p.waitForFunction(t=>(window.__frames||0)>=t,s+n,{timeout:900000,polling:50});};
await frames(3);await p.evaluate(()=>{window.__dt=.05;});await p.keyboard.press('h');
const spot=JSON.parse(process.env.SPOT||'{"x":20,"y":45,"z":190,"heading":0}');
for(const w of list){
  await p.evaluate(([w,spot])=>{window.__live.force({weather:w});const s=window.__flight.current;Object.assign(s,spot,{speed:0,grounded:false,held:true,bank:0,pitch:0});},[w,spot]);
  await p.waitForTimeout(30000);await frames(4);
  await p.screenshot({path:`${SHOTS}/${TAG}-${w}.png`,animations:'disabled'});console.log('shot',w,await p.evaluate(()=>JSON.stringify({type:window.__live.weather().type})));}
console.log('errors',errs);await b.close();
