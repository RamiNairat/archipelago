import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {MatKey} from './materials';
type V3=[number,number,number];
const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(),_p=new THREE.Vector3(),_s=new THREE.Vector3();
// Shared template geometries, cloned on use so every merged batch stays a single draw call per material.
const T={
  box:new THREE.BoxGeometry(1,1,1),
  rbox:new RoundedBoxGeometry(1,1,1,1,.08),
  cyl8:new THREE.CylinderGeometry(1,1,1,8),cyl12:new THREE.CylinderGeometry(1,1,1,12),cyl16:new THREE.CylinderGeometry(1,1,1,16),
  cone4:new THREE.ConeGeometry(1,1,4),cone8:new THREE.ConeGeometry(1,1,8),cone12:new THREE.ConeGeometry(1,1,12),
  sphere:new THREE.IcosahedronGeometry(1,1),rock:new THREE.IcosahedronGeometry(1,0),
  dome:new THREE.SphereGeometry(1,14,7,0,Math.PI*2,0,Math.PI/2),
  prism:(()=>{const s=new THREE.Shape();s.moveTo(-.5,0);s.lineTo(0,1);s.lineTo(.5,0);s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth:1,bevelEnabled:false});g.translate(0,0,-.5);return g;})(),
  archShape:(()=>{const s=new THREE.Shape();s.absarc(0,0,1,0,Math.PI,false);s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth:1,bevelEnabled:false,curveSegments:12});g.translate(0,0,-.5);return g;})(),
  torus:new THREE.TorusGeometry(1,.08,6,24),
};
export class Kit{
  batches=new Map<MatKey,THREE.BufferGeometry[]>();
  base=new THREE.Matrix4();
  /** World positions of lamps, for night-time halo sprites. */
  lights:number[]=[];
  /** Draw inside a local frame (building origin + facing). */
  frame(x:number,y:number,z:number,ry:number,fn:()=>void){const prev=this.base.clone();this.base.multiply(new THREE.Matrix4().compose(_p.set(x,y,z),_q.setFromEuler(_e.set(0,ry,0)),_s.set(1,1,1)));fn();this.base.copy(prev);}
  add(src:THREE.BufferGeometry,key:MatKey,p:V3,s:V3=[1,1,1],r:V3=[0,0,0]){
    let g=src.clone();if(g.index)g=g.toNonIndexed();
    for(const name of Object.keys(g.attributes))if(name!=='position'&&name!=='normal'&&name!=='uv')g.deleteAttribute(name);
    if(!g.attributes.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
    _m.compose(_p.set(...p),_q.setFromEuler(_e.set(r[0],r[1],r[2])),_s.set(...s));g.applyMatrix4(_m);g.applyMatrix4(this.base);
    let list=this.batches.get(key);if(!list)this.batches.set(key,list=[]);list.push(g);
  }
  box(p:V3,s:V3,key:MatKey='wall',r:V3=[0,0,0]){this.add(T.box,key,p,s,r);}
  /** Softened box for main volumes: reads as crafted rather than primitive. */
  rbox(p:V3,s:V3,key:MatKey='wall',r:V3=[0,0,0]){this.add(T.rbox,key,p,s,r);}
  cyl(p:V3,rad:number,h:number,key:MatKey='metal',seg:8|12|16=8,r:V3=[0,0,0],rz=rad){this.add(seg===8?T.cyl8:seg===12?T.cyl12:T.cyl16,key,p,[rad,h,rz],r);}
  cone(p:V3,rad:number,h:number,key:MatKey='roof',seg:4|8|12=8,r:V3=[0,0,0]){this.add(seg===4?T.cone4:seg===8?T.cone8:T.cone12,key,p,[rad,h,rad],r);}
  sphere(p:V3,s:V3,key:MatKey){this.add(T.sphere,key,p,s);}
  rock(p:V3,s:V3,key:MatKey='rock',r:V3=[0,0,0]){this.add(T.rock,key,p,s,r);}
  dome(p:V3,rad:number,key:MatKey){this.add(T.dome,key,p,[rad,rad,rad]);}
  torus(p:V3,rad:number,key:MatKey,r:V3=[Math.PI/2,0,0]){this.add(T.torus,key,p,[rad,rad,rad],r);}
  /** Gable roof along local x, ridge height h, with overhangs. */
  gable(p:V3,w:number,d:number,h:number,key:MatKey='roof',ry=0){this.add(T.prism,key,p,[d,h,w],[0,ry+Math.PI/2,0]);}
  hip(p:V3,w:number,d:number,h:number,key:MatKey='roof'){this.add(T.cone4,key,[p[0],p[1]+h/2,p[2]],[w*.7071,h,d*.7071],[0,Math.PI/4,0]);}
  /** Barrel vault spanning local x (width w), running along z (depth d). */
  vault(p:V3,w:number,d:number,rise:number,key:MatKey='metal'){this.add(T.archShape,key,p,[w/2,rise,d]);}
  /** A row of framed windows on the local +z face at depth zf. */
  windows(x0:number,x1:number,y:number,zf:number,count:number,ww=1.8,wh=2.2,lit=0.6,seed=0){
    for(let i=0;i<count;i++){const x=count===1?(x0+x1)/2:x0+(x1-x0)*i/(count-1);
      this.box([x,y,zf+.05],[ww+.5,wh+.5,.18],'trim');
      this.box([x,y,zf+.12],[ww,wh,.12],hash(i+seed*13+y*7)<lit?'window':'windowDark');
      this.box([x,y-wh/2-.3,zf+.3],[ww+.8,.22,.55],'trim');}
  }
  door(x:number,zf:number,y:number,w=2.2,h=3,awning:MatKey|null='roof'){this.box([x,y+h/2,zf+.08],[w+.5,h+.3,.2],'trim');this.box([x,y+h/2-.1,zf+.16],[w,h,.12],'dark');if(awning)this.box([x,y+h+.6,zf+.9],[w+1.6,.18,1.8],awning,[.18,0,0]);}
  lamp(p:V3,h=4.2){this.cyl([p[0],p[1]+h/2,p[2]],.09,h,'metalDark');this.box([p[0],p[1]+h,p[2]],[.7,.25,.7],'metalDark');this.box([p[0],p[1]+h-.25,p[2]],[.45,.3,.45],'lamp');const w=new THREE.Vector3(p[0],p[1]+h-.4,p[2]).applyMatrix4(this.base);this.lights.push(w.x,w.y,w.z);}
  bench(p:V3,ry=0){this.frame(p[0],p[1],p[2],ry,()=>{this.box([0,.55,0],[2.2,.14,.7],'wood');this.box([0,1,-.32],[2.2,.6,.1],'wood');for(const dx of [-.9,.9])this.box([dx,.27,0],[.1,.55,.6],'metalDark');});}
  railing(x0:number,z0:number,x1:number,z1:number,y:number,key:MatKey='trim'){const len=Math.hypot(x1-x0,z1-z0),ry=Math.atan2(-(z1-z0),x1-x0),n=Math.max(2,Math.round(len/2));
    this.box([(x0+x1)/2,y+1,(z0+z1)/2],[len,.12,.12],key,[0,ry,0]);for(let i=0;i<=n;i++){const t=i/n;this.box([x0+(x1-x0)*t,y+.5,z0+(z1-z0)*t],[.1,1,.1],key);}}
  hvac(p:V3,s=1){this.box([p[0],p[1]+.6*s,p[2]],[2.2*s,1.2*s,1.6*s],'metal');this.cyl([p[0]+.4*s,p[1]+1.25*s,p[2]],.5*s,.1,'metalDark',12);}
  antenna(p:V3,h:number,beacon=true){this.cyl([p[0],p[1]+h/2,p[2]],.07,h,'metalDark');if(beacon)this.sphere([p[0],p[1]+h,p[2]],[.28,.28,.28],'beaconRed');}
  dish(p:V3,rad:number,tilt=.7,ry=0){this.cyl([p[0],p[1]+rad*.45,p[2]],rad*.08,rad*.9,'metalDark');this.add(T.dome,'white',[p[0],p[1]+rad*.95,p[2]],[rad,rad*.35,rad],[-tilt,ry,0]);}
  vehicle(p:V3,ry:number,body:MatKey,kind:'van'|'truck'|'tug'|'car'='van'){const L=kind==='truck'?5.2:kind==='tug'?2.6:kind==='car'?3.4:4.2,H=kind==='tug'?1.2:kind==='car'?1:1.8;
    this.frame(p[0],p[1],p[2],ry,()=>{this.rbox([0,.45+H/2,0],[2,H,L],body);if(kind==='truck'){this.cyl([0,1.9,-.6],.95,3.2,'white',12,[Math.PI/2,0,0]);this.rbox([0,1.4,L/2-.8],[2,1.8,1.4],body);}
      else this.box([0,.45+H*.85,L*.18],[1.85,H*.45,L*.32],'glass');for(const sx of [-1,1])for(const sz of [-1,1])this.cyl([sx*1,.38,sz*L*.32],.38,.34,'dark',12,[0,0,Math.PI/2]);});}
  container(p:V3,ry:number,key:MatKey){this.frame(p[0],p[1],p[2],ry,()=>{this.box([0,1.3,0],[2.5,2.6,6],key);for(const x of [-1.26,1.26])for(let i=-2;i<=2;i++)this.box([x,1.3,i*1.2],[.06,2.4,.25],key);});}
  build(){return [...this.batches].map(([key,gs])=>{const geometry=mergeGeometries(gs,false)!;gs.forEach(g=>g.dispose());geometry.computeBoundingSphere();return {key,geometry};});}
}
export function hash(n:number){const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s);}
