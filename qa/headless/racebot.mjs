// Shared helpers for the race QA scripts: open the game, take off, and a small in-page "bot" that races a course
// with real key presses (A/D to turn, W/S for pitch, Shift for throttle; W/A/D at the helm), aiming at each gate.
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
export const SHOTS=process.env.SHOTS||'qa/shots';mkdirSync(SHOTS,{recursive:true});
export const BASE=process.env.BASE||'http://127.0.0.1:5173/';
let fails=0;export const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};export const failures=()=>fails;
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function launch(){return chromium.launch({args:['--autoplay-policy=no-user-gesture-required',...(process.env.SOFTWARE_GL?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-gpu'])]});} // real GPU on Windows (headless defaults to software GL)
export async function open(browser,query,{w=1440,h=860}={}){
  const ctx=await browser.newContext({viewport:{width:w,height:h}});const p=await ctx.newPage();p.errors=[];
  p.on('pageerror',e=>{p.errors.push(e.message);console.log('PAGEERROR',e.message);});
  await p.goto(BASE+query,{timeout:180000});await p.waitForSelector('.takeoff:not([disabled])',{timeout:180000});
  await p.addStyleTag({content:'.flight-debug{display:none!important}'});await installBot(p);return p;
}
export async function takeoff(p){await p.click('.takeoff');await p.waitForFunction(()=>window.__race&&window.__flight,null,{timeout:30000});await frames(p,5);}
export async function frames(p,n){const s=await p.evaluate(()=>window.__frames||0);await p.waitForFunction(t=>(window.__frames||0)>=t,s+n,{timeout:600000,polling:50});}
export const state=p=>p.evaluate(()=>window.__race.debug.state());
export async function until(p,fn,arg,timeout=600000){await p.waitForFunction(fn,arg,{timeout,polling:100});}
/** Log where a page's race is every few seconds (phase, course, gate, clock, position). Returns a stop function. */
export function trace(p,label='',every=8000){const t=setInterval(async()=>{try{const s=await p.evaluate(()=>{const r=window.__race,f=window.__flight?.current,b=window.__travel?.boats?.[window.__travel.boat];
  return `${r.phase} ${r.course?.id??''} k=${r.run?.k??'-'} missed=${r.run?.missed??'-'} clock=${r.clock.toFixed(1)} plane=${f?[f.x,f.y,f.z].map(v=>v.toFixed(0)).join(','):''} boat=${b?[b.x,b.z].map(v=>v.toFixed(0)).join(','):''} frames=${window.__frames}`;});console.log('  ['+label+'] '+s);}catch{}},every);return()=>clearInterval(t);}
export const shot=(p,name)=>p.screenshot({path:`${SHOTS}/${name}.png`,animations:'disabled'});

async function installBot(p){await p.evaluate(()=>{
  const bot={on:false,keys:new Set(),skip:-1,
    set(k,on){if(on&&!this.keys.has(k)){this.keys.add(k);document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}));}
      else if(!on&&this.keys.has(k)){this.keys.delete(k);document.body.dispatchEvent(new KeyboardEvent('keyup',{key:k,bubbles:true}));}},
    release(){for(const k of [...this.keys])this.set(k,false);},
    start(){if(this.on)return;this.on=true;const loop=()=>{if(!this.on){this.release();return;}requestAnimationFrame(loop);this.step();};loop();},
    stop(){this.on=false;this.release();},
    // A small autopilot like a careful human: line up on a lead point in front of each gate (closer as it closes
    // in), go through square, back off the throttle in hard turns, and if it misses (or arrives badly lined up)
    // fly out to a set-up point well before the gate and come round again.
    mode:'approach',setup:null,k:-1,
    step(){
      const r=window.__race,t=r.target();if(!t||r.phase!=='racing'){this.release();return;}
      const c=r.course,run=r.run,plane=c.vehicle==='plane';let g=t.gate;
      const me=plane?window.__flight.current:window.__travel.boats[window.__travel.boat];if(!me)return;
      if(run.k!==this.k){this.k=run.k;this.mode='approach';this.setup=null;}
      // Optionally swing wide of one gate (to test missed checkpoints): aim well to its side instead.
      const skipping=run.k===this.skip&&!t.missed;if(skipping)g={...g,x:g.x-g.nz*g.r*3.4,z:g.z+g.nx*g.r*3.4};
      const R=plane?85:16,before=(g.x-me.x)*g.nx+(g.z-me.z)*g.nz,dist=Math.hypot(g.x-me.x,g.z-me.z);
      let ax,az;
      if(this.mode==='setup'){ax=this.setup.x;az=this.setup.z;if(Math.hypot(ax-me.x,az-me.z)<(plane?30:8))this.mode='approach';}
      if(this.mode==='approach'){
        const lead=before<R*.12?-10:Math.min(R,before*.55);ax=g.x-g.nx*lead;az=g.z-g.nz*lead;
        const e0=Math.atan2(Math.sin(Math.atan2(ax-me.x,-(az-me.z))-me.heading),Math.cos(Math.atan2(ax-me.x,-(az-me.z))-me.heading));
        if(!skipping&&(before<-4||(dist<R*1.1&&before>0&&Math.abs(e0)>1.25))){this.mode='setup';this.setup={x:g.x-g.nx*R*2.4,z:g.z-g.nz*R*2.4};ax=this.setup.x;az=this.setup.z;}
      }
      const want=Math.atan2(ax-me.x,-(az-me.z)),err=Math.atan2(Math.sin(want-me.heading),Math.cos(want-me.heading));
      if(plane){const e=err-me.yawRate*.45;this.set('d',e>.03);this.set('a',e<-.03);
        const dy=g.y-me.y-me.vy*.6;this.set('s',dy>1.2);this.set('w',dy<-1.2);
        const hard=Math.abs(err)>.4;this.set('q',hard&&me.setting>.45);this.set('shift',!hard&&me.setting<.92);
      }else{this.set('d',err>.05);this.set('a',err<-.05);this.set('w',Math.abs(err)<1.4||me.speed<4);this.set('s',Math.abs(err)>1.7&&me.speed>9);this.set('shift',c.difficulty!=='hard'&&Math.abs(err)<.25);}
    }};
  window.__bot=bot;});}
