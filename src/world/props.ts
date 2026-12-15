import {Kit,hash} from './kit';
import type {MatKey} from './materials';
import {regions,fillers,shores,terrainHeight,PLATEAU,rng} from './layout';
import {pierGeometry} from '../traversal/zones';
// Per-island ground dressing: runways, paths, plazas, docks, vehicles and small storytelling props.
// Everything is merged per material, so a whole island costs a handful of draw calls.
const Y=PLATEAU+.06;
type Ctx={k:Kit;x:number;z:number};
/** Every paved rectangle in world space [x0,z0,x1,z1]; the grass field stays off these. */
export const paved:number[][]=[];
let paveLayer=0;
// Each paved surface sits a hair higher than the last, so overlapping paths never share a plane (no z-fighting).
const pave=({k,x,z}:Ctx,x0:number,z0:number,x1:number,z1:number,key:MatKey='path',y=Y+(paveLayer++%9)*.012)=>(paved.push([x+Math.min(x0,x1),z+Math.min(z0,z1),x+Math.max(x0,x1),z+Math.max(z0,z1)]),k.box([x+(x0+x1)/2,y,z+(z0+z1)/2],[Math.abs(x1-x0),.12,Math.abs(z1-z0)],key));
const at=({x,z}:Ctx,lx:number,lz:number,dy=0):[number,number,number]=>[x+lx,terrainHeight(x+lx,z+lz)+dy,z+lz];
function pier(c:Ctx,lx:number,lz:number,len:number,ry:number){
  // Geometry comes from the traversal zones, so the deck you see is exactly the deck you can walk and moor at.
  const {k}=c,g=pierGeometry(c.x,c.z,lx,lz,len,ry);
  beach(k,g,Math.round(Math.abs(g.sx*13+g.sz*7)));
  k.frame(g.sx,0,g.sz,ry,()=>{
    k.box([0,1.35,len/2],[3.2,.3,len],'wood');
    for(let i=0;i<len;i+=1.1)k.box([0,1.52,i],[3.2,.04,.08],'woodDark');
    for(const s of [-1.5,1.5])k.box([s,1.08,len/2],[.16,.28,len],'woodDark');
    for(let i=0;i<=len-3;i+=3.2)for(const s of [-1.5,1.5])k.cyl([s,.2,i],.22,3.2,'woodDark');
    // Tall mooring piles at the seaward end, capped and wrapped in rope.
    for(const s of [-1.5,1.5]){k.cyl([s,1.1,len-.2],.27,4.4,'woodDark');k.cyl([s,2.75,len-.2],.3,.3,'sand');k.cone([s,3.45,len-.2],.3,.28,'woodDark');}
    // Cleats along the mooring stretch, tyre fenders hung over both sides.
    for(const s of [-1.3,1.3])for(const z of [len-2.4,len-6.6]){k.cyl([s,1.64,z],.12,.26,'dark');k.box([s,1.8,z],[.14,.08,.56],'dark');}
    for(const s of [-1.68,1.68])for(const z of [len-2,len-4.5,len-7])k.torus([s,1.02,z],.3,'dark',[0,Math.PI/2,0]);
    // Rope rail on the landward half.
    for(const s of [-1.52,1.52]){for(let i=.4;i<len*.45;i+=2.4)k.cyl([s,2.02,i],.05,1.05,'woodDark');k.box([s,2.5,len*.225+.2],[.05,.05,len*.45],'sand');}
    k.lamp([1.4,1.5,len-.5],3);k.lamp([-1.4,1.5,len*.45],3);
    // Crates and a little dock sign by the steps; a ladder down to the water at the end.
    k.box([-1.05,1.87,1.7],[.7,.7,.7],'wood');k.box([-1,2.42,1.62],[.48,.4,.48],'woodDark',[0,.4,0]);
    k.cyl([1.25,2.25,.9],.06,1.5,'woodDark');k.box([1.25,2.85,.9],[.95,.42,.06],'orange');k.box([1.25,2.85,.94],[.75,.08,.02],'white');
    for(const s of [-.32,.32])k.cyl([s,.95,len+.08],.035,1.7,'metal');
    // Where the shore is steep, a flight of timber steps climbs from the deck to the ground.
    let top=1.5;for(let i=1;i<=14;i++){const along=-.7*i+.35,t=terrainHeight(g.sx+g.dx*along,g.sz+g.dz*along);if(t<top+.05)continue;
      const next=Math.min(t+.1,top+.42);k.box([0,next-.6,along],[2.4,1.2,.72],'wood');k.box([0,next+.005,along-.3],[2.4,.02,.08],'woodDark');
      if(i%2===0)for(const s of [-1.3,1.3])k.cyl([s,next+.45,along],.05,.9,'woodDark');top=next;if(top>=t)continue;}for(let y=.35;y<1.5;y+=.34)k.box([0,y,len+.08],[.64,.035,.035],'metal');
  });
}
/** Beach dressing around a pier's landing: driftwood, pebble clusters, dune-grass tufts (only on sand, never on the path). */
function beach(k:Kit,g:{sx:number;sz:number;dx:number;dz:number},seed:number){
  const r=rng(seed);
  for(let i=0;i<16;i++){
    const a=r()*Math.PI*2,d=3+r()*13,x=g.sx-g.dx*4+Math.cos(a)*d,z=g.sz-g.dz*4+Math.sin(a)*d;
    const across=Math.abs((x-g.sx)*g.dz-(z-g.sz)*g.dx);if(across<2.6)continue; // keep the walkway clear
    const y=terrainHeight(x,z);if(y<.9||y>4.2)continue;
    const kind=r();
    if(kind<.22)k.cyl([x,y+.12,z],.14+r()*.08,1.6+r()*1.6,'woodDark',8,[Math.PI/2,r()*3,0]);
    else if(kind<.5){for(let j=0;j<3;j++){const s=.25+r()*.35;k.rock([x+(r()-.5)*1.2,y+s*.25,z+(r()-.5)*1.2],[s*1.3,s*.8,s],r()>.5?'rock':'rockDark',[r()*3,r()*3,r()*3]);}}
    else for(let j=0;j<4;j++){const h=.45+r()*.5;k.cone([x+(r()-.5)*.9,y+h/2,z+(r()-.5)*.9],.1+r()*.08,h,'hedge',4,[(r()-.5)*.5,0,(r()-.5)*.5]);}
  }
}
function lampsAlong(c:Ctx,pts:[number,number][]){for(const [lx,lz] of pts)c.k.lamp(at(c,lx,lz));}
function smallPlane(k:Kit,p:[number,number,number],ry:number){k.frame(p[0],p[1],p[2],ry,()=>{k.cyl([0,1.6,0],.8,6.5,'white',12,[Math.PI/2,0,0]);k.box([0,1.6,-.4],[9,.2,1.4],'white');k.box([0,2.2,2.9],[.15,1.4,1],'red');k.box([0,1.7,3],[3,.14,.8],'white');k.box([0,2,-1],[1.2,.6,1.2],'glass');k.cone([0,1.6,-3.5],.6,.8,'red',8,[-Math.PI/2,0,0]);for(const s of [-1.3,1.3])k.cyl([s,.4,-.6],.35,.25,'dark',12,[0,0,Math.PI/2]);k.cyl([0,.4,2.2],.2,.15,'dark',8,[0,0,Math.PI/2]);});}
function runway(k:Kit,x:number,z:number,len:number,w:number,worn=false){
  paved.push([x-w/2-1.5,z-len/2-3,x+w/2+1.5,z+len/2+3]);
  k.box([x,Y,z],[w,.12,len],worn?'rockDark':'asphalt');
  for(let i=-len/2+14;i<len/2-12;i+=10)k.box([x,Y+.07,z+i],[.45,.04,4.6],worn&&hash(i)>.5?'rockDark':'white');
  for(const end of [-1,1]){for(let i=-4;i<=4;i++)if(i)k.box([x+i*1.25,Y+.07,z+end*(len/2-4)],[.55,.04,6],worn?'rockDark':'white');}
  if(!worn)for(let i=-len/2;i<=len/2;i+=10)for(const s of [-1,1]){k.cyl([x+s*(w/2+.6),Y+.12,z+i],.09,.24,'metalDark',8);k.cyl([x+s*(w/2+.6),Y+.27,z+i],.16,.1,'runway',8);}
  if(!worn)for(const end of [-1,1])for(let i=-3;i<=3;i++)k.box([x+i*1.6,Y+.2,z+end*(len/2+1)],[.4,.35,.4],end<0?'beaconGreen':'runway');
}

const dress:Record<string,(c:Ctx)=>void>={
  about(c){
    const {k,x,z}=c;runway(k,x,z,150,13);
    pave(c,6.5,-22,18,-14,'asphalt');pave(c,6.5,10,18,18,'asphalt');pave(c,17,-38,54,30,'concrete');
    for(let i=-36;i<=28;i+=8)k.box([x+17.4,Y+.08,z+i],[.2,.04,4],'yellow');
    k.vehicle([x+22,Y,z+6],.4,'orange','truck');k.vehicle([x+26,Y,z-30],1.2,'yellow','tug');k.vehicle([x+30,Y,z+24],-.3,'white','van');
    smallPlane(k,[x+44,Y,z+6],-Math.PI/2+.3);
    // Windsock by the threshold.
    const w=at(c,11,-62);k.cyl([w[0],w[1]+3,w[2]],.1,6,'metalDark');k.cone([w[0]+1.4,w[1]+5.8,w[2]],.5,2.8,'orange',8,[0,0,-Math.PI/2+.25]);
    // Landside: road, car park, entrance plaza, lamps.
    pave(c,-70,-4,-18,4,'asphalt');pave(c,-60,-30,-44,-12,'asphalt');for(let i=0;i<4;i++)k.box([x-58+i*4,Y+.08,z-21],[.15,.04,8],'white');
    k.vehicle([x-56,Y,z-24],0,'blue','car');k.vehicle([x-48,Y,z-18],Math.PI,'red','car');k.vehicle([x-52,Y,z-24],0,'white','car');
    lampsAlong(c,[[-66,6],[-54,6],[-42,6],[-30,-26],[-24,6]]);k.bench([x-24,Y,z+10],Math.PI);
    pier(c,-40,70,18,0);
  },
  education(c){
    const {k,x,z}=c;pave(c,-20,-16,20,16,'path');pave(c,-2,-60,2,64,'path');pave(c,-58,-2,58,2,'path');
    for(const [a,b,cc,d] of [[-18,-14,-3,-3],[3,-14,18,-3],[-18,3,-3,14],[3,3,18,14]])k.box([x+(a+cc)/2,Y+.2,z+(b+d)/2],[cc-a,.1,d-b],'lawn');
    // Fountain.
    k.cyl([x,Y+.4,z],3.4,.8,'stone',16);k.cyl([x,Y+.75,z],2.9,.1,'blue',16);k.cyl([x,Y+1.4,z],.5,1.6,'stone',12);k.cyl([x,Y+2.2,z],1.2,.3,'stone',12);
    for(const [bx,bz,r] of [[-8,-8,Math.PI*.25],[8,-8,-Math.PI*.25],[-8,8,Math.PI*.75],[8,8,-Math.PI*.75]])k.bench([x+bx,Y,z+bz],r+Math.PI);
    lampsAlong(c,[[-6,-15],[6,-15],[-6,15],[6,15],[-15,-6],[15,-6],[-15,6],[15,6],[3,30],[3,46],[-30,3],[30,3]]);
    for(let i=-16;i<=16;i+=4)if(Math.abs(i)>2){k.rbox([x+i,Y+.55,z+17.5],[3.4,1.1,1.2],'hedge');}
    pave(c,24,24,50,30,'path');pier(c,6,76,16,0);
    for(let i=0;i<5;i++)k.cyl([x-44+i*2.2,Y+.5,z+12],.06,1,'metalDark');k.box([x-39.6,Y+.5,z+12],[9,.08,.08],'metalDark');
  },
  skills(c){
    const {k,x,z}=c;pave(c,-26,4,20,18,'concrete');pave(c,-2,18,2,70,'path');pave(c,-56,34,50,38,'asphalt');
    for(let r=0;r<3;r++)for(let i=0;i<5;i++){const px=x+34+i*4.4,pz=z-10+r*6;k.box([px,Y+1.3,pz],[3.8,.12,3],'glass',[-.5,0,0]);k.box([px,Y+.6,pz+.6],[.12,1.2,.12],'metal');}
    for(let i=0;i<4;i++){const px=x-18+i*2.6,pz=z+12+(i%2)*2.4;k.box([px,Y+.7,pz],[2.2,1.4,2.2],'wood');if(i%2)k.box([px,Y+2.1,pz],[2.2,1.4,2.2],'wood');}
    k.vehicle([x+8,Y,z+12],.8,'orange','tug');k.vehicle([x-30,Y,z+36],Math.PI/2,'white','truck');
    smallPlane(k,[x-4,Y,z+11],Math.PI+.25);
    const w=at(c,-2,40);k.cyl([w[0],w[1]+3,w[2]],.1,6,'metalDark');k.cone([w[0]+1.4,w[1]+5.8,w[2]],.5,2.8,'orange',8,[0,0,-Math.PI/2+.25]);
    lampsAlong(c,[[-40,33],[-20,33],[0,33],[20,33],[40,33]]);pier(c,0,70,16,0);
  },
  experience(c){
    const {k,x,z}=c;pave(c,-38,-42,38,4,'concrete');pave(c,-44,6,40,10,'asphalt');pave(c,-62,6,-44,10,'asphalt');
    for(const [px,pz] of [[-10,-8],[12,-6],[-32,-4],[30,-30]]){k.box([x+px,Y+.5,z+pz],[3.4,1,3.4],'stone');}
    k.vehicle([x-30,Y,z+8],Math.PI/2,'blue','car');k.vehicle([x+10,Y,z+8],-Math.PI/2,'white','car');k.vehicle([x+26,Y,z+8],Math.PI/2,'red','van');
    lampsAlong(c,[[-40,4],[-24,4],[-8,4],[8,4],[24,4],[-36,-40],[36,-40]]);
    for(const [bx,bz] of [[-6,-6],[16,-2],[-28,-8]])k.bench([x+bx,Y,z+bz],0);
    // Elevated transit line: pillars and guideway (the car itself is animated in Life).
    for(let i=-56;i<=56;i+=8){k.cyl([x+i,Y+4.2,z+30],.5,8.4,'concrete',8);k.box([x+i,Y+8.5,z+30],[1.6,.5,3],'concrete');}
    k.box([x,Y+9,z+30],[116,.7,2.4],'concrete');k.box([x,Y+9.45,z+30],[116,.2,.3],'metal');
    // Cargo quay and container stacks.
    pave(c,30,26,64,56,'concrete');
    const cols:MatKey[]=['orange','blue','red','roof2','yellow','white'];let n=0;
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)for(let h=0;h<1+((i+j)%3);h++)k.container([x+34+i*3,Y+h*2.65,z+30+j*7],0,cols[n++%cols.length]);
    k.vehicle([x+46,Y,z+48],.2,'yellow','tug');pier(c,62,40,14,Math.PI/2);
  },
  projects(c){
    const {k,x,z}=c;pave(c,-38,-30,38,-10,'concrete');pave(c,-2,-10,2,64,'path');pave(c,-24,26,24,40,'path');
    // Analytics sculpture: the tracker project's rising chart, cast as a small plaza landmark.
    k.box([x,Y+.4,z+33],[13,.8,5],'stone');const bars:MatKey[]=['roof2','blue','yellow','orange'];
    bars.forEach((key,i)=>{const h=2.2+i*2.3;k.rbox([x-4.5+i*3,Y+.8+h/2,z+33],[2.2,h,2.2],key);});
    k.box([x,Y+.9,z+36],[12,.3,.3],'dark');
    for(let i=0;i<4;i++)k.dish([x+30+i*3.4,Y,z-40+i*2],1.1,.7,-.5);
    for(let r=0;r<2;r++)for(let i=0;i<4;i++){const px=x-46+i*4.4,pz=z-4+r*6;k.box([px,Y+1.3,pz],[3.8,.12,3],'glass',[-.5,0,0]);k.box([px,Y+.6,pz+.6],[.12,1.2,.12],'metal');}
    for(const [bx,bz] of [[-14,30],[14,30],[-14,38]])k.bench([x+bx,Y,z+bz],Math.PI);
    k.vehicle([x+10,Y,z-14],.2,'white','van');lampsAlong(c,[[-4,-6],[4,12],[-4,24],[20,26],[-20,26]]);pier(c,-6,74,16,0);
  },
  contact(c){
    const {k,x,z}=c;pave(c,-34,-2,14,2,'path');pave(c,-2,2,2,70,'path');pave(c,-4,4,22,24,'concrete');
    // Keeper's fence, mailbox, lookout bench and signal flags.
    for(let i=0;i<7;i++)k.box([x-30+i*2,Y+.5,z+28],[.12,1,.12],'white');k.box([x-24,Y+.8,z+28],[12,.1,.1],'white');
    const m=at(c,-14,18);k.cyl([m[0],m[1]+.6,m[2]],.08,1.2,'woodDark');k.rbox([m[0],m[1]+1.35,m[2]],[.7,.5,1],'blue');k.box([m[0]+.38,m[1]+1.6,m[2]+.2],[.05,.5,.1],'red');
    k.bench(at(c,-40,14),Math.PI*.8);k.bench(at(c,-52,-18),Math.PI*1.4);
    const f=at(c,30,6);k.cyl([f[0],f[1]+5,f[2]],.1,10,'white');k.box([f[0]+.9,f[1]+9.2,f[2]],[1.6,1,.05],'orange');k.box([f[0]+.9,f[1]+7.9,f[2]],[1.6,1,.05],'blue');
    lampsAlong(c,[[-10,4],[-26,4],[0,40],[0,58],[14,26]]);pier(c,0,72,20,0);k.vehicle([x+14,Y,z+20],-.4,'white','van');
  },
};

const fillerDress:Record<string,(c:Ctx)=>void>={
  reef(c){const {k,x,z}=c;const b=at(c,6,4);k.cyl([b[0],b[1]+3,b[2]],.9,6,'white',12);k.cyl([b[0],b[1]+2.2,b[2]],.95,1.2,'red',12);k.cyl([b[0],b[1]+4.6,b[2]],.95,1.2,'red',12);k.cyl([b[0],b[1]+6.3,b[2]],.6,.8,'glass',8);k.sphere([b[0],b[1]+6.9,b[2]],[.35,.35,.35],'beaconGreen');k.box([x,b[1]+.1,z],[1,.1,1],'rock');},
  sandbar(c){const {k}=c;const h=at(c,-6,-2);k.frame(h[0],h[1],h[2],.3,()=>{k.box([0,1.6,0],[5,3.2,4],'wood');k.gable([0,3.2,0],5.8,4.8,2,'roof');k.door(0,2,0,1.2,2,null);});pier(c,10,14,12,.5);const u=at(c,4,-8);k.cyl([u[0],u[1]+1.4,u[2]],.06,2.8,'white');k.cone([u[0],u[1]+2.8,u[2]],1.6,.8,'orange',8);},
  cove(c){const {k}=c;const h=at(c,-30,14);k.frame(h[0],h[1],h[2],-.6,()=>{k.rbox([0,1.4,0],[4.5,2.8,4],'white');k.gable([0,2.8,0],5.2,4.8,1.8,'roof2');k.door(0,2,0,1.1,2,null);});pier(c,-36,26,12,-.5);},
  camp(){},stacks(){},ridge(){},wreck(){},
  lcove(c){
    // A pocket-sized lighthouse islet, only reachable by boat: jetty, a path up, a bell, a bench, a shed.
    const {k}=c;const l=at(c,-8,2);
    k.cyl([l[0],l[1]+.4,l[2]],1.9,.8,'stone',12);k.cyl([l[0],l[1]+4.4,l[2]],1.25,7.2,'white',12);
    for(const y of [2.4,5.4])k.cyl([l[0],l[1]+y,l[2]],1.28,1,'red',12);
    k.cyl([l[0],l[1]+8.2,l[2]],1.5,.25,'dark',12);k.cyl([l[0],l[1]+9,l[2]],.85,1.3,'glass',8);k.sphere([l[0],l[1]+9,l[2]],[.45,.45,.45],'lamp');
    k.cone([l[0],l[1]+10.3,l[2]],1.05,1.2,'red',8);k.antenna([l[0],l[1]+10.8,l[2]],.8,false);
    k.box([l[0]+1.2,l[1]+1.2,l[2]],[.2,1.8,1],'dark');
    const b=at(c,-4.2,-1.2);k.frame(b[0],b[1],b[2],.3,()=>{for(const s of [-.7,.7])k.cyl([s,1.1,0],.08,2.2,'woodDark');k.box([0,2.2,0],[1.7,.14,.14],'woodDark');k.cone([0,1.62,0],.34,.55,'yellow',8);k.sphere([0,1.3,0],[.1,.1,.1],'dark');});
    pave(c,-5,1,12,5,'path');
    k.bench(at(c,-2,-3.2),.2);lampsAlong(c,[[2,5.5],[8,5.5]]);
    const h=at(c,4,-6);k.frame(h[0],h[1],h[2],.5,()=>{k.box([0,1.1,0],[3,2.2,2.6],'wood');k.gable([0,2.2,0],3.5,3,1.1,'roof2');k.door(0,1.3,0,1,1.8,null);});
    pier(c,-6,4,14,Math.PI*.5);
  },
  airstrip(c){const {k,x,z}=c;runway(k,x,z,150,12,true);const h=at(c,24,-10);k.frame(h[0],h[1],h[2],-Math.PI/2,()=>{k.box([0,3,0],[16,6,14],'stone');k.vault([0,6,0],16.5,14.4,5,'rockDark');k.box([0,3,7.1],[10,6,.3],'dark');k.box([-6,4,7.3],[2,2.4,.2],'metalDark',[0,0,.4]);});},
};

/** Clustered shoreline rocks: a few deliberate groupings per island instead of a uniform ring. */
function shoreRocks(k:Kit,island:{x:number;z:number;seed:number;id:string},points:number[][],groups:number){
  const r=rng(island.seed*17+5);
  for(let g=0;g<groups;g++){const p=points[Math.floor(r()*points.length)],n=2+Math.floor(r()*4);
    for(let i=0;i<n;i++){const ox=(r()-.5)*7,oz=(r()-.5)*7,s=1+r()*2.4;k.rock([p[0]+ox,-.2+s*.3,p[1]+oz],[s*1.2,s*.8,s],r()>.5?'rock':'rockDark',[r()*3,r()*3,r()*3]);}}
}

export function buildProps(id:string,k:Kit){
  const region=regions.find(r=>r.id===id);
  if(region){dress[id]?.({k,x:region.x,z:region.z});shoreRocks(k,region,shores.find(s=>s.island.id===id)!.points,id==='contact'?9:4);return;}
  const f=fillers.find(f=>f.id===id);if(!f)return;
  fillerDress[f.kind]?.({k,x:f.x,z:f.z});
  if(f.kind!=='far')shoreRocks(k,f,shores.find(s=>s.island.id===id)!.points,f.kind==='stacks'||f.kind==='reef'?6:3);
}
