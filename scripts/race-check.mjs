// Course authoring helper: `npm run race:check` prints every course's length, par time, turn angles and how much
// room each leg has (height above terrain and distance to buildings for air races; water under the hull and
// clearance from shore and piers for boat races). `npm run race:check -- <id> --map` draws a course on the chart.
// The same rules are asserted by tests/race.test.mjs, so a course that prints a warning here fails the tests.
import {COURSES} from '../src/race/courses.js';
import {courseReport} from '../src/race/check.js';
import {terrainHeight} from '../src/world/layout.js';

const args=process.argv.slice(2),only=args.find(a=>!a.startsWith('--')),map=args.includes('--map');
const fmt=(n,d=0)=>n.toFixed(d).padStart(6);
for(const c of COURSES.filter(c=>!only||c.id===only)){
  const r=courseReport(c);
  console.log(`\n${c.name} (${c.id}) · ${c.vehicle} ${c.type} · ${c.difficulty} · ${c.laps} lap${c.laps>1?'s':''} · ${Math.round(c.length)} m · par ${c.par.toFixed(1)} s · min ${c.minTime.toFixed(1)} s`);
  console.log('  leg      length   turn  clearance  note');
  for(const leg of r.legs)console.log(`  ${leg.name.padEnd(8)}${fmt(leg.length)} m ${fmt(leg.turn)}° ${fmt(leg.clearance,1)} m   ${leg.problems.join('; ')||'ok'}`);
  if(r.problems.length)console.log('  PROBLEMS: '+r.problems.join(' | '));else console.log('  all legs clear');
  if(map){
    const xs=[c.start.x,...c.gates.map(g=>g.x)],zs=[c.start.z,...c.gates.map(g=>g.z)],pad=60,S=c.vehicle==='plane'?12:6;
    const x0=Math.min(...xs)-pad,x1=Math.max(...xs)+pad,z0=Math.min(...zs)-pad,z1=Math.max(...zs)+pad;
    for(let z=z0;z<=z1;z+=S){let row='';for(let x=x0;x<=x1;x+=S){
      const g=c.gates.findIndex(g=>Math.abs(g.x-x)<S/2&&Math.abs(g.z-z)<S/2),st=Math.abs(c.start.x-x)<S/2&&Math.abs(c.start.z-z)<S/2;
      const h=terrainHeight(x,z);row+=st?'S':g>=0?'0123456789abcdefghij'[g]:h<=.15?'.':h<1?',':h<6?'-':h<20?'+':'#';}
      console.log(String(Math.round(z)).padStart(6)+' '+row);}
  }
}
