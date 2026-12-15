import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const SHOTS=process.env.SHOTS||'qa/shots';mkdirSync(SHOTS,{recursive:true});
import fs from 'fs';
const b=await chromium.launch({args:process.env.SOFTWARE_GL?['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:[]});
const p=await (await b.newContext({viewport:{width:960,height:560}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/TUNNEL|ERR_/.test(m.text()))errs.push(m.text().slice(0,300))});
await p.goto('http://127.0.0.1:4173/?debug&fixedstep&net=off'+(process.env.Q||''));await p.waitForSelector('.takeoff:not([disabled])',{timeout:400000});
if(process.env.NIGHT)await p.click('button[aria-label="Switch to night"]');
await p.evaluate(()=>{window.__npcCull=5000;});
if(process.env.FORCE)await p.evaluate(f=>window.__live.force(JSON.parse(f)),process.env.FORCE);
await p.waitForTimeout(+(process.env.WAIT||6000));
const ids=(process.env.IDS||'ramp,handler,traveller,fisher,docker,student-a,student-b,student-d,mech-a,mech-b,keeper,sitter').split(',');
console.log(await p.evaluate(()=>window.__npcs.states.map((s,i)=>window.__npcs.cast[i].id+':'+s.action+(s.react?'/'+s.react:'')+' '+s.x.toFixed(0)+','+s.z.toFixed(0)).join(' | ')));
for(const id of ids){
  const url=await p.evaluate(([id,d,h])=>{const i=window.__npcs.cast.findIndex(n=>n.id===id),s=window.__npcs.states[i];if(i<0)return null;
    const gl=window.__gl,cam=window.__camera.clone();const a=s.face+2.4;cam.position.set(s.x+Math.sin(a)*d,s.y+h,s.z+Math.cos(a)*d);cam.lookAt(s.x,s.y+.9,s.z);cam.fov=40;cam.updateProjectionMatrix();cam.updateMatrixWorld();
    gl.setRenderTarget(null);gl.render(window.__scene,cam);return gl.domElement.toDataURL('image/png');},[id,+(process.env.D||7),+(process.env.H||2.6)]);
  if(url)fs.writeFileSync(`${SHOTS}/${process.env.TAG||'npc'}-${id}.png`,Buffer.from(url.split(',')[1],'base64'));}
console.log(errs.slice(0,5));await b.close();
