import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {Kit,hash} from './kit';
import {terrainHeight} from './layout';
import type {MatKey} from './materials';
// Every building is authored in a local frame: origin at ground centre, front facing +z,
// W along local x, D along local z. Silhouette first, then two or three layers of detail.
type B={w:number;d:number;h:number;kind:string;face:number;index:number;region:string};
const taper=(top:number,bottom:number,seg=12)=>new THREE.CylinderGeometry(top,bottom,1,seg);
const TAPER_LH=taper(.62,1),TAPER_TURB=taper(.5,1,10);
const STRUT=new THREE.CylinderGeometry(.09,.09,1,5);
/** Parabolic bowl rendered from both sides (inner faces get their own winding and normals). */
const DISH_BOWL=(()=>{const pts=Array.from({length:7},(_,i)=>{const x=i/6;return new THREE.Vector2(x,x*x*.55);});const g=new THREE.LatheGeometry(pts,20).toNonIndexed();
  const inner=g.clone(),p=inner.attributes.position,n=inner.attributes.normal;
  for(let i=0;i<p.count;i+=3){for(const a of [p,n]){const t=[a.getX(i+1),a.getY(i+1),a.getZ(i+1)];a.setXYZ(i+1,a.getX(i+2),a.getY(i+2),a.getZ(i+2));a.setXYZ(i+2,t[0],t[1],t[2]);}}
  for(let i=0;i<n.count;i++)n.setXYZ(i,-n.getX(i),-n.getY(i),-n.getZ(i));
  return mergeGeometries([g,inner])!;})();

/** Framed windows on all four sides. */
function facade(k:Kit,W:number,D:number,rows:number[],opts:{spacing?:number;ww?:number;wh?:number;lit?:number;skipFront?:boolean;seed?:number}={}){
  const {spacing=3.4,ww=1.6,wh=2,lit=.55,skipFront=false,seed=0}=opts;
  [0,Math.PI/2,Math.PI,-Math.PI/2].forEach((r,side)=>{if(skipFront&&side===0)return;const fw=side%2?D:W,fd=side%2?W:D,n=Math.max(1,Math.floor((fw-2.5)/spacing));
    k.frame(0,0,0,r,()=>rows.forEach((y,j)=>k.windows(-fw/2+fw/(n+1),fw/2-fw/(n+1),y,fd/2,n,ww,wh,lit,seed+side*5+j)));});
}
function plinth(k:Kit,W:number,D:number,key:MatKey='stone'){k.box([0,.3,0],[W+1.2,.6,D+1.2],key);}
function cornice(k:Kit,W:number,D:number,y:number,key:MatKey='trim'){k.box([0,y,0],[W+1,.55,D+1],key);}
function roofUnits(k:Kit,W:number,D:number,y:number,seed:number){const n=1+Math.floor(hash(seed)*3);for(let i=0;i<n;i++)k.hvac([(hash(seed+i)-.5)*W*.6,y,(hash(seed+i*3)-.5)*D*.5]);}

const builders:Record<string,(k:Kit,W:number,D:number,H:number,b:B)=>void>={
  terminal(k,W,D,H){
    plinth(k,W,D,'concrete');k.rbox([0,H/2,-.5],[W,H,D-1],'wall');
    // Airside glass curtain wall with mullions and a floating canopy.
    k.box([0,H*.47,D/2-.8],[W-3,H*.72,.3],'glass');
    for(let x=-W/2+2;x<=W/2-2;x+=2.6)k.box([x,H*.47,D/2-.55],[.22,H*.72,.25],'trim');
    k.box([0,H*.47,D/2-.55],[W-3,.2,.25],'trim');
    cornice(k,W,D-1,H,'trim');k.box([0,H+.45,-.5],[W-1.2,.4,D-2.2],'roofDark');
    k.box([0,H-2.2,D/2+2.2],[W-2,.35,5],'roof2');for(const x of [-W/2+2,0,W/2-2])k.cyl([x,(H-2.2)/2,D/2+4.2],.2,H-2.2,'metal');
    k.box([0,H+1.6,D/2-1.2],[9,1.6,.4],'orange');k.box([0,H+1.6,D/2-.95],[8.2,.9,.12],'white');
    facade(k,W,D-1,[H*.35,H*.72],{skipFront:true,seed:3,lit:.7});
    k.door(0,-D/2+.5,0,3,3.2,'roof2');
    roofUnits(k,W,D,H+.6,5);
  },
  tower(k,W,_D,H){
    k.rbox([0,2.6,0],[W,5.2,W],'wall');k.box([0,5.4,0],[W+.6,.4,W+.6],'trim');k.door(0,W/2,0,2,3,'roof2');
    const cab=H-8;k.cyl([0,(cab+5)/2,0],2.1,cab-5,'wall',12);
    for(let y=9;y<cab;y+=6)k.cyl([0,y,0],2.25,.35,'trim',12);
    for(let y=8;y<cab-2;y+=6)k.box([0,y+1.5,2.05],[.7,1.3,.2],'window');
    k.cyl([0,cab+.2,0],4.6,.5,'trim',8);k.torus([0,cab+1.3,0],4.5,'metal');
    k.cyl([0,cab+2.3,0],3.9,4,'glass',8);
    for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4;k.box([Math.sin(a)*3.75,cab+2.3,Math.cos(a)*3.75],[.22,4,.22],'trim');}
    k.cyl([0,cab+4.5,0],4.6,.5,'roofDark',8);k.cone([0,cab+5.4,0],4.2,1.4,'roofDark',8,[0,Math.PI/8,0]);
    k.antenna([0,cab+6,0],3.5);k.antenna([1.5,cab+4.8,1],1.8,false);
  },
  hangar(k,W,D,H,b){
    const wall=H*.5,rise=H*.5;plinth(k,W,D,'concrete');
    k.box([0,wall/2,0],[W,wall,D],'wall2');k.vault([0,wall,0],W+.8,D+.6,rise,'roof2');
    for(let z=-D/2+1;z<=D/2-1;z+=D/5)k.vault([0,wall,z],W+1.1,.35,rise+.2,'trim');
    // Front gable, sliding doors with panel seams, and a painted band.
    k.add(new THREE.ExtrudeGeometry((()=>{const s=new THREE.Shape();s.absarc(0,0,1,0,Math.PI,false);return s;})(),{depth:.3,bevelEnabled:false,curveSegments:12}),'wall',[0,wall,D/2+.12],[W/2,rise,1]); // sits proud of the roof's end cap (was coplanar, z-fought)
    const dw=W*.78,dh=wall+rise*.55;k.box([0,dh/2,D/2+.35],[dw,dh,.3],'metalDark');
    for(let x=-dw/2+dw/6;x<dw/2;x+=dw/6)k.box([x,dh/2,D/2+.55],[.12,dh,.12],'metal');
    k.box([0,dh+.5,D/2+.55],[dw*.55,.9,.15],b.region==='about'?'orange':'blue');
    for(const s of [-1,1]){k.frame(0,0,0,s*Math.PI/2,()=>k.windows(-D/2+3,D/2-3,wall-1.4,W/2,Math.max(2,Math.floor(D/4)),1.8,1.2,.4,b.index));}
    k.door(-W/2+2.5,-D/2,0,1.6,2.4,null);
  },
  shed(k,W,D,H){plinth(k,W,D,'concrete');k.rbox([0,H/2,0],[W,H,D],'wall2');k.gable([0,H,0],W+1,D+1,2.6,'roof');k.box([0,H*.42,D/2+.1],[W*.62,H*.8,.2],'metal');for(let y=.6;y<H*.8;y+=.5)k.box([0,y,D/2+.22],[W*.62,.06,.06],'metalDark');k.lamp([W/2-.6,0,D/2+.6],3.8);},
  hall(k,W,D,H,b){
    plinth(k,W,D);k.rbox([0,H/2,0],[W,H,D],'brick');
    for(const y of [.8,H*.52])k.box([0,y,0],[W+.3,.35,D+.3],'trim');
    cornice(k,W,D,H);k.hip([0,H+.25,0],W+1.4,D+1.4,4.2,'roofDark');
    facade(k,W,D,[H*.3,H*.72],{spacing:3.2,ww:1.4,wh:2.6,lit:.6,seed:b.index,skipFront:true});
    k.frame(0,0,0,0,()=>{k.windows(-W/2+3,-7,H*.3,D/2,3,1.4,2.6,.6,1);k.windows(7,W/2-3,H*.3,D/2,3,1.4,2.6,.6,2);k.windows(-W/2+3,-7,H*.72,D/2,3,1.4,2.6,.6,3);k.windows(7,W/2-3,H*.72,D/2,3,1.4,2.6,.6,4);});
    // Portico.
    for(let i=0;i<4;i++)k.cyl([-4.5+i*3,H*.4,D/2+2],.55,H*.8,'white',12);
    k.box([0,H*.82,D/2+2],[11.5,.8,4.4],'trim');k.gable([0,H*.86,D/2+2],11.5,4.6,2.2,'white');
    for(let i=0;i<3;i++)k.box([0,.2+i*.35,D/2+4.8+i*-.6],[10,.35,1.6],'stone');
    k.door(0,D/2,0,2.4,3.6,null);
  },
  clocktower(k,W,_D,H){
    const top=H-10;k.rbox([0,top/2,0],[W,top,W],'brick');
    for(const y of [13.4,top-6,top])k.box([0,y,0],[W+.6,.5,W+.6],'trim');
    for(let i=0;i<4;i++)k.frame(0,0,0,i*Math.PI/2,()=>{k.cyl([0,top-3,W/2+.1],1.9,.2,'trim',16,[Math.PI/2,0,0]);k.cyl([0,top-3,W/2+.2],1.6,.15,'white',16,[Math.PI/2,0,0]);k.box([0,top-2.4,W/2+.32],[.16,1.3,.08],'dark');k.box([.45,top-3,W/2+.32],[1,.14,.08],'dark');k.box([0,top-8.5,W/2+.05],[1.2,2.2,.15],'window');});
    // Open belfry and spire.
    for(const x of [-1,1])for(const z of [-1,1])k.box([x*(W/2-.6),top+2,z*(W/2-.6)],[1.1,4,1.1],'white');
    k.box([0,top+4.2,0],[W+.4,.6,W+.4],'trim');k.hip([0,top+4.5,0],W+.2,W+.2,6,'roofDark');k.antenna([0,top+10.3,0],1.6,false);k.sphere([0,top+10.5,0],[.35,.35,.35],'yellow');
  },
  wing(k,W,D,H,b){
    plinth(k,W,D);k.rbox([0,H/2,-.6],[W,H,D-1.2],'brick');cornice(k,W,D-1.2,H);k.box([0,H*.5,-.6],[W+.3,.3,D-.9],'trim');
    k.hip([0,H+.25,-.6],W+1.2,D,3.4,'roofDark');
    for(let x=-W/2+3;x<W/2-2;x+=6)k.box([x,H+2.1,D/2-2.6],[1.6,1.6,1.4],'brick');
    facade(k,W,D-1.2,[H*.28,H*.7],{spacing:3,ww:1.3,wh:2.2,lit:.6,seed:b.index*7});
    // Courtyard colonnade.
    for(let x=-W/2+1.5;x<=W/2-1.5;x+=3)k.cyl([x,1.9,D/2+.7],.28,3.8,'white',8);k.box([0,4,D/2+.7],[W,.5,2.4],'trim');
  },
  library(k,W,D,H){
    plinth(k,W,D);k.rbox([0,H/2,0],[W,H,D],'stone');cornice(k,W,D,H,'white');
    for(let i=0;i<6;i++)k.cyl([-W/2+2+i*(W-4)/5,H*.45,D/2+1.6],.55,H*.9,'white',12);
    k.box([0,H*.93,D/2+1.6],[W+.5,.9,3.8],'white');k.gable([0,H*.97,D/2+1.6],W+.5,4,2.6,'white');
    k.box([0,H+.5,0],[W-2,.8,D-2],'trim');k.dome([0,H+.9,0],4,'roof2');k.sphere([0,H+5,0],[.4,.4,.4],'yellow');
    for(let i=0;i<3;i++)k.box([0,.2+i*.35,D/2+3.8+i*-.5],[W-4,.35,1.4],'stone');
    k.door(0,D/2,0,2.4,3.8,null);facade(k,W,D,[H*.55],{spacing:3.6,ww:1.2,wh:3.4,skipFront:true});
  },
  observatory(k,W,_D,H){k.cyl([0,H*.3,0],W/2,H*.6,'white',16);k.box([0,H*.6,0],[W+.6,.3,W+.6],'trim');k.dome([0,H*.6,0],W/2*.94,'metal');k.box([0,H*.6+W*.23,0],[1.4,.2,W*.96],'dark',[0,0,0]);k.torus([0,H*.62,0],W/2+.2,'metalDark');k.door(0,W/2,0,1.6,2.6,null);k.windows(-2,2,H*.3,W/2+.02,2,1,1.2,.8);},
  workshop(k,W,D,H,b){
    plinth(k,W,D,'concrete');k.rbox([0,H/2,0],[W,H,D],'wall2');cornice(k,W,D,H,'metal');
    // Sawtooth north-light roof.
    const n=Math.max(2,Math.round(D/4.5)),step=D/n;
    for(let i=0;i<n;i++){const z=-D/2+step*(i+.5);k.box([0,H+1.1,z-step*.12],[W,.25,step*1.1],'roof2',[-.45,0,0]);k.box([0,H+1.1,z+step*.42],[W-.4,2.2,.15],'glass');}
    k.box([-W*.18,H*.42,D/2+.1],[W*.4,H*.78,.2],'metal');for(let y=.6;y<H*.8;y+=.55)k.box([-W*.18,y,D/2+.22],[W*.4,.06,.06],'metalDark');
    k.door(W*.25,D/2,0,1.6,2.6,'orange');k.cyl([W/2-1.5,H+2.5,-D/2+2],.35,4,'metal');k.cyl([W/2-3,H+1.8,-D/2+2],.3,2.4,'metal');
    facade(k,W,D,[H*.55],{spacing:3,ww:1.8,wh:1.4,skipFront:true,seed:b.index});
  },
  tanks(k,W,D){
    k.box([0,.3,0],[W,.6,D],'concrete');
    for(const x of [-W/4,W/4]){k.cyl([x,4.2,0],3,7,'white',16);k.dome([x,7.7,0],3,'white');k.cyl([x,2.2,0],3.05,.5,'orange',16);k.box([x+3,3.8,0],[.2,7.2,.6],'metalDark');}
    k.box([0,1.6,-D/2+.8],[W*.7,.4,.4],'metalDark');k.cyl([0,1.6,-D/2+.8],.35,W*.7,'metal',8,[0,0,Math.PI/2]);
  },
  mast(k,W,_D,H){
    // Tapered lattice in aviation red/white bands, with platforms and obstruction lights.
    k.box([0,.4,0],[W+3,.8,W+3],'concrete');
    const band=H/7;
    for(let s=0;s<7;s++){const y0=s*band,w0=W*(1-s*.1),w1=W*(1-(s+1)*.1),key:MatKey=s%2?'white':'red';
      for(const x of [-1,1])for(const z of [-1,1])k.box([x*(w0+w1)/4,y0+band/2,z*(w0+w1)/4],[.3,band,.3],key,[z*(w0-w1)/band*.5,0,-x*(w0-w1)/band*.5]);
      for(let r=0;r<4;r++)k.frame(0,0,0,r*Math.PI/2,()=>{k.box([0,y0+band/2,(w0+w1)/4],[.14,band*1.12,.14],'metal',[0,0,Math.atan2(w0,band)]);k.box([0,y0+.1,w0/2],[w0,.16,.16],'metal');});
      if(s===3||s===6)k.sphere([W*(1-s*.1)/2,y0,0],[.3,.3,.3],'beaconRed');}
    k.antenna([0,H,0],6);k.box([0,H*.62,0],[W*.9,.25,W*.9],'metalDark');k.cyl([W*.4,H*.72,0],.8,.4,'white',12,[0,0,Math.PI/2]);
  },
  turbine(k,_W,_D,H){k.add(TAPER_TURB,'white',[0,H/2,0],[.95,H,.95]);k.cyl([0,.4,0],1.8,.8,'concrete',12);k.rbox([0,H,-.4],[1.6,1.6,3.6],'white');k.box([0,H-.2,-2.2],[.3,.3,.8],'orange');},
  office(k,W,D,H,b){
    const variant=b.index%3,podium=5;plinth(k,W,D,'concrete');
    k.box([0,podium/2,0],[W+1.5,podium,D+1.5],'glass');for(let x=-W/2;x<=W/2;x+=3)k.box([x,podium/2,D/2+.8],[.25,podium,.2],'trim');
    k.box([0,podium+.2,0],[W+2,.4,D+2],'trim');
    const top=variant===1?H-8:H;const bodyKey:MatKey=variant===1?'glass':variant===2?'wall':'wall2';
    k.rbox([0,podium+(top-podium)/2,0],[W,top-podium,D],bodyKey);
    for(let y=podium+3.4;y<top-1;y+=3.4){k.box([0,y,0],[W+.4,.35,D+.4],variant===1?'trim':'white');
      if(variant!==1)[0,Math.PI/2,Math.PI,-Math.PI/2].forEach((r,i)=>k.frame(0,0,0,r,()=>k.box([0,y-1.6,(i%2?W:D)/2+.02],[(i%2?D:W)-1.6,1.9,.12],hash(y*3+i+b.index)>.4?'window':'windowDark')));}
    if(variant===1){for(let x=-W/2+1.5;x<=W/2;x+=3)k.box([x,(podium+top)/2,D/2+.15],[.25,top-podium,.3],'trim');k.rbox([0,top+4,0],[W*.62,8,D*.62],'glass');k.box([0,top+.2,0],[W+.4,.4,D+.4],'trim');k.box([0,top+8.1,0],[W*.62+.4,.4,D*.62+.4],'trim');k.antenna([0,top+8.3,0],6);}
    if(variant===2)for(const s of [-1,1])k.box([s*(W/2+.2),(podium+top)/2,D/2-1.2],[.5,top-podium,2],'orange');
    cornice(k,W,D,top,'trim');roofUnits(k,W*.8,D*.8,top+.3,b.index*9);k.door(0,D/2+.75,0,3,3.4,'roof2');
  },
  concourse(k,W,D,H){
    plinth(k,W,D,'concrete');k.box([0,H*.35,0],[W,H*.7,D],'wall');k.box([0,H*.36,D/2+.05],[W-2,H*.6,.3],'glass');
    for(let x=-W/2+2;x<=W/2-2;x+=2.8)k.box([x,H*.36,D/2+.25],[.2,H*.6,.25],'trim');
    k.vault([0,H*.7,0],W+1.5,D+2,H*.38,'roof2');for(let x=-W/2+3;x<W/2;x+=5)k.box([x,H*.7+.3,0],[.3,.4,D+2.2],'trim');
    k.box([0,H*.62,D/2+3],[W*.5,.35,5],'white');for(const x of [-W*.22,W*.22])k.cyl([x,H*.31,D/2+5.2],.2,H*.62,'metal');
    k.box([0,H*.7+H*.38+.6,0],[10,1.4,.4],'orange');k.door(0,D/2+.2,0,3.4,3.2,null);
  },
  crane(k,W,_D,H){
    const legs=W/2+2;for(const x of [-1,1])for(const z of [-1,1])k.box([x*legs,H*.4,z*legs],[.6,H*.8,.6],'orange');
    for(const y of [H*.35,H*.8])for(const r of [0,Math.PI/2])k.frame(0,0,0,r,()=>{for(const s of [-1,1])k.box([0,y,s*legs],[legs*2+.6,.5,.5],'orange');});
    k.box([4,H*.84,0],[legs*2+26,1,1.6],'orange');k.box([-legs-4,H*.84-1,0],[4,2.4,2.4],'concrete');k.rbox([legs-1,H*.84-1.8,0],[2.2,2,2],'white');
    k.box([12,H*.84-5,0],[.08,8,.08],'metalDark');k.box([12,H*.84-9.2,0],[1.4,.4,1.4],'yellow');
    for(let i=0;i<3;i++)k.box([-legs-8+i*4,H*.84+2,0],[.2,4,.2],'metal',[0,0,.5]);
  },
  lab(k,W,D,H,b){
    plinth(k,W,D,'concrete');k.rbox([0,H/2,0],[W,H,D],'white');k.box([0,H*.55,D/2+.02],[W-2,H*.3,.2],'glass');for(let x=-W/2+1.5;x<W/2;x+=2)k.box([x,H*.55,D/2+.15],[.18,H*.3,.2],'trim');
    cornice(k,W,D,H,'metal');const n=Math.max(2,Math.round(W/5));for(let i=0;i<n;i++){const x=-W/2+W/n*(i+.5);k.box([x-W/n*.12,H+1.2,0],[W/n*1.05,.25,D],'roof2',[0,0,.45]);k.box([x+W/n*.4,H+1.2,0],[.15,2.4,D-.4],'glass');}
    k.box([0,H*.2,D/2+2],[6,.3,4],'orange');k.door(0,D/2,0,2.4,3,null);k.cyl([W/2-2,H+2.8,-D/2+2],.5,5.6,'metal',12);k.cyl([W/2-3.4,H+2.2,-D/2+2],.4,4.4,'metal',12);
    facade(k,W,D,[H*.25],{spacing:2.8,ww:1.6,wh:1.4,skipFront:true,seed:b.index+20});
  },
  datatower(k,W,_D,H){
    k.box([0,.3,0],[W+6,.6,W+6],'concrete');k.rbox([0,2.5,0],[W+3,5,W+3],'white');k.box([0,5.2,0],[W+3.6,.4,W+3.6],'trim');
    const levels=Math.floor((H-12)/4);for(let i=0;i<levels;i++){const y=5.4+i*4,w=W*(1-i*.025);k.box([0,y+2,0],[w,4,w],'glass');k.box([0,y+.1,0],[w+.8,.3,w+.8],'white');
      for(let r=0;r<4;r++)k.frame(0,0,0,r*Math.PI/2,()=>k.box([0,y+2.2,w/2+.03],[w-1.4,1.2,.1],hash(i*4+r)>.45?'window':'windowDark'));}
    const top=5.4+levels*4;k.box([0,top+.3,0],[W*.9,.6,W*.9],'white');k.box([0,top+1.4,0],[W*.7,1.6,W*.7],'orange');k.dish([W*.2,top+2.2,W*.2],1.6,.9,.6);k.antenna([-W*.2,top+2.2,-W*.2],7);
  },
  dish(k,W,_D,H){
    // Radio telescope: pedestal, fork mount, a double-sided parabolic bowl tilted to the sky, and a feed on tripod struts.
    k.cyl([0,1.6,0],W*.3,3.2,'concrete',16);k.cyl([0,4,0],W*.18,2,'white',12);
    for(const s of [-1,1])k.box([s*W*.2,H*.42,0],[.6,H*.4,1.4],'white');
    const r=W*.38,c=[0,H*.6,0] as [number,number,number],tilt:[number,number,number]=[-.75,0,0];
    k.add(DISH_BOWL,'white',c,[r,r,r],tilt);
    const feed=new THREE.Vector3(0,r*.95,0).applyEuler(new THREE.Euler(...tilt)).add(new THREE.Vector3(...c));
    for(let i=0;i<3;i++){const a=i*Math.PI*2/3,rim=new THREE.Vector3(Math.cos(a)*r*.9,r*.4,Math.sin(a)*r*.9).applyEuler(new THREE.Euler(...tilt)).add(new THREE.Vector3(...c));
      const mid=rim.clone().add(feed).multiplyScalar(.5),dir=feed.clone().sub(rim),len=dir.length();
      const strut=STRUT.clone();strut.scale(1,len,1);strut.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()));k.add(strut,'metal',[mid.x,mid.y,mid.z]);}
    k.sphere([feed.x,feed.y,feed.z],[.7,.7,.7],'metalDark');
  },
  lighthouse(k,W,_D,H){
    const shaft=H-10;k.cyl([0,.8,0],W*.7,1.6,'stone',16);
    k.add(TAPER_LH,'white',[0,1.6+shaft/2,0],[W*.45,shaft,W*.45]);
    for(const f of [.25,.55])k.add(TAPER_LH,'red',[0,1.6+shaft*f,0],[W*.45*(1-f*.38)+.04,shaft*.12,W*.45*(1-f*.38)+.04]);
    const top=1.6+shaft;k.cyl([0,top+.2,0],W*.42,.5,'dark',12);k.torus([0,top+1.3,0],W*.4,'dark');
    k.cyl([0,top+2.3,0],W*.26,3.6,'glass',8);k.cyl([0,top+2.3,0],W*.15,2.2,'lamp',8);
    for(let i=0;i<8;i++){const a=i*Math.PI/4;k.box([Math.sin(a)*W*.26,top+2.3,Math.cos(a)*W*.26],[.14,3.6,.14],'dark');}
    k.cone([0,top+5.1,0],W*.32,2.2,'red',12);k.sphere([0,top+6.3,0],[.4,.4,.4],'dark');k.antenna([0,top+6.4,0],1.8,false);
    k.door(0,W*.4,1.6,1.4,2.4,null);for(let y=10;y<shaft-2;y+=9)k.box([0,y,W*.36-y*.012],[.8,1.2,.2],'window');
  },
  station(k,W,D,H){
    plinth(k,W,D,'concrete');k.rbox([0,H/2,0],[W,H,D],'wall');cornice(k,W,D,H,'trim');
    k.box([0,H*.55,D/2+.02],[W-3,H*.35,.2],'glass');k.door(-W*.3,D/2,0,2,3,'roof2');
    k.dish([-W*.25,H+.4,0],2.6,.8,.4);k.dish([W*.15,H+.4,-1],1.8,.6,-.8);k.antenna([W*.38,H+.3,D*.3],8);k.antenna([W*.38,H+.3,-D*.3],6,false);
    facade(k,W,D,[H*.55],{spacing:3.2,ww:1.6,wh:1.6,skipFront:true,seed:40});
  },
  cottage(k,W,D,H){
    k.box([0,.3,0],[W+.6,.6,D+.6],'stone');k.rbox([0,H/2,0],[W,H,D],'white');k.gable([0,H,0],W+1.2,D+1.4,3.4,'red');
    k.box([W*.28,H+2.2,-D*.2],[1,2.6,1],'stone');k.door(-W*.2,D/2,0,1.3,2.3,null);k.windows(W*.1,W*.32,H*.55,D/2,2,1,1.1,.8,7);
    k.frame(0,0,0,Math.PI/2,()=>k.windows(-D*.25,D*.25,H*.55,W/2,2,1,1.1,.8,8));
  },
};

export function buildStructure(k:Kit,b:B&{x:number;y:number;z:number}){
  const odd=b.face%2===1,W=odd?b.d:b.w,D=odd?b.w:b.d;
  // Foundation: on slopes the plinth would float, so a stone base drops to the lowest ground under the footprint.
  const low=Math.min(...[[-1,-1],[1,-1],[-1,1],[1,1],[0,0]].map(([sx,sz])=>terrainHeight(b.x+sx*b.w*.55,b.z+sz*b.d*.55)));
  if(b.y-low>.4){const depth=b.y-low+1;k.box([b.x,b.y-depth/2+.05,b.z],[b.w+(['mast','turbine','crane'].includes(b.kind)?3:1.6),depth,b.d+(['mast','turbine','crane'].includes(b.kind)?3:1.6)],'stone');}
  k.frame(b.x,b.y,b.z,b.face*Math.PI/2,()=>builders[b.kind]?.(k,W,D,b.h,b));
}
