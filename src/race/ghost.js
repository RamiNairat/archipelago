// Personal-best ghosts. A run is recorded at a steady 10 samples per second of race time (interpolated between
// rendered frames, so the samples sit exactly on the grid whatever the frame rate), packed as small integer
// deltas (0.1 m, 0.01 rad) into base64, and played back with Catmull-Rom curves so the ghost glides instead of
// stepping. A minute-long run is about 10 KB.

export const GHOST_HZ=10;
const POS=10,ANG=100,FIELDS=6;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

/** @typedef {{x:number,y:number,z:number,h:number,p:number,r:number}} GhostPose */

export function createRecorder(){
  /** @type {GhostPose[]} */const samples=[];let last=null,lastT=0,heading=0;
  return {
    samples,
    /** Feed every frame: the race time (s) and the vehicle pose at that time. */
    add(t,pose){
      if(!last){heading=pose.h;samples.push({...pose,h:heading});last={...pose,h:heading};lastT=t;return;}
      // Unwrap the heading so a full turn interpolates through the short way round.
      const h=last.h+wrap(pose.h-last.h),cur={...pose,h};
      while(samples.length/GHOST_HZ<=t){const at=samples.length/GHOST_HZ,u=t>lastT?Math.min(1,Math.max(0,(at-lastT)/(t-lastT))):1;
        samples.push({x:last.x+(cur.x-last.x)*u,y:last.y+(cur.y-last.y)*u,z:last.z+(cur.z-last.z)*u,h:last.h+(cur.h-last.h)*u,p:last.p+(cur.p-last.p)*u,r:last.r+(cur.r-last.r)*u});}
      last=cur;lastT=t;
    },
  };
}

function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s);}
function fromBase64(s){const b=atob(s),out=new Uint8Array(b.length);for(let i=0;i<b.length;i++)out[i]=b.charCodeAt(i);return out;}
const clamp16=v=>Math.max(-32768,Math.min(32767,v));

/** Pack samples into a compact string (null when there is nothing worth keeping). */
export function encodeGhost(samples,kind='plane'){
  if(samples.length<2)return null;
  const view=new DataView(new ArrayBuffer(samples.length*FIELDS*2));let prev=[0,0,0,0,0,0];
  samples.forEach((s,i)=>{const q=[Math.round(s.x*POS),Math.round(s.y*POS),Math.round(s.z*POS),Math.round(s.h*ANG),Math.round(s.p*ANG),Math.round(s.r*ANG)];
    q.forEach((v,j)=>view.setInt16((i*FIELDS+j)*2,clamp16(v-prev[j]),true));prev=q;});
  return {v:1,hz:GHOST_HZ,n:samples.length,kind,data:toBase64(new Uint8Array(view.buffer))};
}
/** Unpack (null on anything malformed). */
export function decodeGhost(g){
  try{
    if(!g||g.v!==1||g.hz!==GHOST_HZ||!Number.isInteger(g.n)||g.n<2||g.n>36000||typeof g.data!=='string')return null;
    const bytes=fromBase64(g.data);if(bytes.length!==g.n*FIELDS*2)return null;
    const view=new DataView(bytes.buffer),out=[];let acc=[0,0,0,0,0,0];
    for(let i=0;i<g.n;i++){acc=acc.map((a,j)=>a+view.getInt16((i*FIELDS+j)*2,true));out.push({x:acc[0]/POS,y:acc[1]/POS,z:acc[2]/POS,h:acc[3]/ANG,p:acc[4]/ANG,r:acc[5]/ANG});}
    return out;
  }catch{return null;}
}

const cr=(a,b,c,d,t)=>{const t2=t*t,t3=t2*t;return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);};
/** The ghost at race time t (s): smooth position, eased angles. Past the end it holds the final pose. */
export function sampleGhost(samples,t){
  const n=samples.length;if(!n)return null;
  const f=Math.max(0,t*GHOST_HZ),i=Math.min(n-1,Math.floor(f)),u=Math.min(1,f-i);
  if(i>=n-1)return {...samples[n-1],done:true};
  const a=samples[Math.max(0,i-1)],b=samples[i],c=samples[i+1],d=samples[Math.min(n-1,i+2)];
  return {x:cr(a.x,b.x,c.x,d.x,u),y:cr(a.y,b.y,c.y,d.y,u),z:cr(a.z,b.z,c.z,d.z,u),h:b.h+(c.h-b.h)*u,p:b.p+(c.p-b.p)*u,r:b.r+(c.r-b.r)*u,done:false};
}

/**
 * Ghost storage: a separate localStorage key (ghosts are tens of KB, the main save stays a few hundred bytes and
 * cheap to write). One ghost per course and conditions, at most MAX_GHOSTS, oldest dropped first.
 */
export const GHOST_KEY='rn-world-ghosts',MAX_GHOSTS=24;
export function createGhostStore(storage){
  const read=()=>{try{const o=JSON.parse(storage?.getItem(GHOST_KEY)??'null');return o&&o.v===1&&o.g&&typeof o.g==='object'?o:{v:1,g:{}};}catch{return {v:1,g:{}};}};
  return {
    get(id){const e=read().g[id];return e?decodeGhost(e):null;},
    has(id){return !!read().g[id];},
    put(id,ghost){if(!ghost)return;const o=read();
      // seq: a save counter, so "oldest" is exact even for ghosts saved in the same millisecond.
      const seq=Math.max(0,...Object.values(o.g).map(e=>e.seq??0))+1;o.g[id]={...ghost,at:Date.now(),seq};
      const keys=Object.keys(o.g).sort((a,b)=>(o.g[b].seq??0)-(o.g[a].seq??0)||(o.g[b].at??0)-(o.g[a].at??0));for(const k of keys.slice(MAX_GHOSTS))delete o.g[k];
      try{storage?.setItem(GHOST_KEY,JSON.stringify(o));}catch{/* full or disabled: the ghost is simply not kept */}},
    remove(id){const o=read();delete o.g[id];try{storage?.setItem(GHOST_KEY,JSON.stringify(o));}catch{}},
    clear(){try{storage?.setItem(GHOST_KEY,JSON.stringify({v:1,g:{}}));}catch{}},
  };
}
