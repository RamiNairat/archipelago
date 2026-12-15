import { terrainHeight,obstacles } from './layout.js';
const CELL=160,buckets=new Map();
for(const box of obstacles)for(let x=Math.floor((box.x-box.hx-6)/CELL);x<=Math.floor((box.x+box.hx+6)/CELL);x++)for(let z=Math.floor((box.z-box.hz-6)/CELL);z<=Math.floor((box.z+box.hz+6)/CELL);z++){
  const key=`${x},${z}`;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(box);
}
export function segmentBox(a,b,box,radius=0){
  let enter=0,exit=1,normal={x:0,y:0,z:0};
  for(const axis of ['x','y','z']){const half=box[`h${axis}`]+radius,lo=box[axis]-half,hi=box[axis]+half,d=b[axis]-a[axis];
    if(Math.abs(d)<1e-9){if(a[axis]<lo||a[axis]>hi)return null;continue;}
    let t1=(lo-a[axis])/d,t2=(hi-a[axis])/d,sign=-1;
    if(t1>t2){[t1,t2]=[t2,t1];sign=1;}if(t1>enter){enter=t1;normal={x:0,y:0,z:0};normal[axis]=sign;}exit=Math.min(exit,t2);if(enter>exit)return null;
  }
  if(enter<0||enter>1)return null;
  if(normal.x===0&&normal.y===0&&normal.z===0){const len=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)||1;normal={x:(a.x-b.x)/len,y:(a.y-b.y)/len,z:(a.z-b.z)/len};if(len===1&&a.x===b.x&&a.z===b.z)normal.y=1;}
  return {t:enter,normal};
}
function candidates(a,b){const found=new Set();for(let x=Math.floor((Math.min(a.x,b.x)-6)/CELL);x<=Math.floor((Math.max(a.x,b.x)+6)/CELL);x++)for(let z=Math.floor((Math.min(a.z,b.z)-6)/CELL);z<=Math.floor((Math.max(a.z,b.z)+6)/CELL);z++){for(const box of buckets.get(`${x},${z}`)??[])found.add(box);}return found;}
function separateOverlaps(state){
  const s={...state};
  for(let pass=0;pass<12;pass++){
    let overlap=false;
    for(const box of candidates(s,s)){
      if(Math.abs(s.x-box.x)>=box.hx+4.3||Math.abs(s.y-box.y)>=box.hy+4.3||Math.abs(s.z-box.z)>=box.hz+4.3)continue;
      overlap=true;
      const exits=[{axis:'x',sign:-1,d:s.x-(box.x-box.hx-4.3)},{axis:'x',sign:1,d:box.x+box.hx+4.3-s.x},
        {axis:'z',sign:-1,d:s.z-(box.z-box.hz-4.3)},{axis:'z',sign:1,d:box.z+box.hz+4.3-s.z},{axis:'y',sign:1,d:box.y+box.hy+4.3-s.y}];
      const exit=pass>7?exits[4]:exits.reduce((a,b)=>a.d<b.d?a:b);
      s[exit.axis]+=exit.sign*(exit.d+.2);
    }
    if(!overlap)break;
  }
  s.y=Math.max(s.y,terrainHeight(s.x,s.z)+3.3);return s;
}
function clearRecoveryHeading(s,preferred){
  let best=preferred,bestScore=-Infinity;
  for(let i=0;i<32;i++){
    const heading=preferred+i*Math.PI/16,end={x:s.x+Math.sin(heading)*170,y:s.y,z:s.z-Math.cos(heading)*170};
    let clearance=1;
    for(const box of candidates(s,end)){const hit=segmentBox(s,end,box,4.3);if(hit)clearance=Math.min(clearance,hit.t);}
    const score=clearance*100-Math.abs(Math.atan2(Math.sin(heading-preferred),Math.cos(heading-preferred)))*2;
    if(score>bestScore){bestScore=score;best=heading;}
  }
  return best;
}
export function resolveCollision(previous,next){
  let first=null,obstacle=null;
  for(const box of candidates(previous,next)){const hit=segmentBox(previous,next,box,4.3);if(hit&&(!first||hit.t<first.t)){first=hit;obstacle=box;}}
  // On the wheels, bumping into something just stops the aircraft where it is (no leap into the air).
  if(first&&next.grounded)return {state:{...next,x:previous.x,z:previous.z,y:previous.y,vx:0,vz:0,speed:0,setting:Math.min(next.setting,.1),throttle:Math.min(next.throttle,.1)},impact:`Bumped the ${obstacle.id.startsWith('tree')?'trees':obstacle.id.split('-')[0]} · taxi around it`};
  if(first){const n=first.normal,t=Math.max(0,first.t-0.015);const s=separateOverlaps({...next,x:previous.x+(next.x-previous.x)*t+n.x*1.5,y:previous.y+(next.y-previous.y)*t+n.y*1.5,z:previous.z+(next.z-previous.z)*t+n.z*1.5,vx:0,vy:0,vz:0,speed:0,grounded:false,recovering:true,recoveryHeading:Math.abs(n.x)+Math.abs(n.z)>.1?Math.atan2(n.x,-n.z):previous.heading});s.recoveryHeading=clearRecoveryHeading(s,s.recoveryHeading);return {state:s,impact:`Obstacle contact · ${obstacle.id.startsWith('tree')?'treeline':obstacle.id.split('-')[0]}`};}
  // Wheels on a runway or flat ground are handled by the flight model (touchdown, ground roll).
  if(next.grounded||next.touch?.kind==='crash')return {state:next,impact:null};
  const floor=terrainHeight(next.x,next.z)+3.1;
  if(next.y<floor){const s={...next,y:floor+0.8,vy:Math.max(4,Math.abs(next.vy)*0.25),vx:next.vx*0.3,vz:next.vz*0.3,speed:next.speed*.3,pitch:0.18,grounded:false,recovering:true,recoveryHeading:next.heading};s.recoveryHeading=clearRecoveryHeading(s,next.heading);return {state:s,impact:floor<4?'Splashdown · recovering':'Ground contact · recovering'};}
  return {state:next,impact:null};
}
export function safeCamera(from,desired,clear=2){
  let fraction=1;
  for(const box of candidates(from,desired)){const hit=segmentBox(from,desired,box,1.5);if(hit)fraction=Math.min(fraction,Math.max(0.08,hit.t-0.04));}
  for(let i=1;i<=16;i++){const t=i/16;if(t>fraction)break;const x=from.x+(desired.x-from.x)*t,z=from.z+(desired.z-from.z)*t,y=from.y+(desired.y-from.y)*t;if(y<terrainHeight(x,z)+clear){fraction=Math.max(.08,t-0.08);break;}}
  const x=from.x+(desired.x-from.x)*fraction,z=from.z+(desired.z-from.z)*fraction;
  return {x,y:Math.max(terrainHeight(x,z)+clear,from.y+(desired.y-from.y)*fraction),z};
}
