// The bot races one course start to finish with real key presses: `node qa/headless/race-course.mjs <course id>`.
// Proves a course can be completed in the real game (and gives a feel for how hard it is: time and misses).
import {launch,open,takeoff,until,trace} from './racebot.mjs';
const id=process.argv[2]||'coastline',b=await launch(),p=await open(b,'?debug&fixedstep&net=off');await takeoff(p);
await p.evaluate(()=>{window.__dt=1/30;});const stop=trace(p,id,10000);
await p.evaluate(i=>{window.__race.startSolo(i);window.__bot.start();},id);
const t=Date.now();await until(p,()=>window.__race.phase==='finished'||window.__race.phase==='results',null,900000);
const s=await p.evaluate(()=>window.__race.debug.state());console.log(id,'finished',s.result.time.toFixed(2),'misses',s.result.misses,'real',((Date.now()-t)/1000).toFixed(0)+'s');stop();await b.close();
