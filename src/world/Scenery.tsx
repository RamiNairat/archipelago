import {memo,useMemo,useRef,useEffect,useState} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {buildings,regions,fillers,trees,terrainMeshes,hills,hillHeight,islandBase,PLATEAU,LABELS} from './layout';
import {Kit} from './kit';
import {buildStructure} from './architecture';
import {buildProps} from './props';
import {material,terrainMaterial,terrainSmoothMaterial,vegetationMaterial} from './materials';
import {GROUND,groundColor} from './ground';
import {lampRegistry} from './shading';
import {Grass} from './Grass';

/* ---------------------------------------------------------------- terrain */
// Islands and soft domes are smooth-shaded indexed meshes with per-vertex colour (Bruno-style soft ground);
// rocky peaks stay faceted for contrast.
const G=GROUND;
function islandGeometry(){
  const parts:THREE.BufferGeometry[]=[];const c=new THREE.Color();
  for(const mesh of terrainMeshes){
    const pos:number[]=[],col:number[]=[],idx:number[]=[];
    for(const v of mesh.vertices){pos.push(v[0],v[1],v[2]);groundColor(v[1],v[0],v[2],c);col.push(c.r,c.g,c.b);}
    for(const f of mesh.faces)idx.push(f[0],f[1],f[2]);
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();parts.push(g);
  }
  for(const h of hills)if(h.kind==='dome')parts.push(hillGeometry(h,true));
  return mergeGeometries(parts)!;
}
function hillGrid(h:(typeof hills)[number]){
  // Domes are smooth-shaded, so they get a finer grid (the surface matches the analytic height closely enough
  // that grass and trees sit on it instead of floating or sinking).
  const rings=h.kind==='peak'?9:h.kind==='dome'?12:6,segs=h.kind==='rock'?9:h.kind==='dome'?36:18,grid:number[][][]=[];
  for(let r=0;r<=rings;r++){const row:number[][]=[];for(let s=0;s<segs;s++){
    const a=s/segs*Math.PI*2,t=r/rings,rr=t*(1+(h.noise()-.5)*(r&&r<rings&&h.kind!=='dome'?.12:0));
    const shape=h.shape(Math.atan2(Math.sin(a)*h.rz,Math.cos(a)*h.rx)),x=h.x+Math.cos(a)*h.rx*rr*shape*.999,z=h.z+Math.sin(a)*h.rz*rr*shape*.999;
    // The outer ring tucks just under the island surface it grows from (plateau, beach or seabed), so the
    // hill meets the ground seamlessly instead of standing on a skirt at plateau height.
    const base=islandBase(x,z);row.push([x,r===rings?base-.3:Math.max(base-.3,hillHeight(h,x,z,base)),z]);}grid.push(row);}
  return {grid,rings,segs};
}
function hillColor(h:(typeof hills)[number],y:number,x:number,z:number,k:number,out:THREE.Color){
  const rel=(y-PLATEAU)/h.h;
  // Low slopes take the colour of the ground they rise from (sand where a hill runs down to a beach).
  const low=Math.min(y,PLATEAU);
  if(h.kind==='dome')return groundColor(low,x,z,out).lerp(G.meadow,Math.max(0,rel)*.35);
  if(h.kind==='rock')return out.copy(rel>.3?G.rock:G.rock2);
  if(h.h>150&&rel>.72)return out.copy(G.snow);
  if(rel>.42||(h.kind==='peak'&&rel>.3&&k%3===0))return out.copy(rel>.6?G.rock:G.rock2);
  return groundColor(low,x,z,out).lerp(G.rock2,Math.max(0,rel)*.7);
}
function hillGeometry(h:(typeof hills)[number],smooth:boolean){
  const {grid,rings,segs}=hillGrid(h),c=new THREE.Color();
  if(smooth){const pos:number[]=[],col:number[]=[],idx:number[]=[];
    const top=grid[0][0];pos.push(...top);hillColor(h,top[1],top[0],top[2],0,c);col.push(c.r,c.g,c.b);
    for(let r=1;r<=rings;r++)for(let s=0;s<segs;s++){const v=grid[r][s];pos.push(...v);hillColor(h,v[1],v[0],v[2],r+s,c);col.push(c.r,c.g,c.b);}
    const id=(r:number,s:number)=>r===0?0:1+(r-1)*segs+(s%segs);
    for(let r=0;r<rings;r++)for(let s=0;s<segs;s++){if(r===0)idx.push(0,id(1,s+1),id(1,s));else idx.push(id(r,s),id(r,s+1),id(r+1,s),id(r,s+1),id(r+1,s+1),id(r+1,s));}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();return g;}
  const p:number[]=[],col:number[]=[];const top=grid[0][0];
  for(let r=0;r<rings;r++)for(let s=0;s<segs;s++){
    const a=r===0?top:grid[r][s],b=r===0?top:grid[r][(s+1)%segs],cc=grid[r+1][s],d=grid[r+1][(s+1)%segs];
    const tris=r===0?[[top,d,cc]]:[[a,b,cc],[b,d,cc]];
    for(const t of tris){const y=(t[0][1]+t[1][1]+t[2][1])/3;hillColor(h,y,t[0][0],t[0][2],s+r,c);c.multiplyScalar(.95+((s*7+r*3)%5)*.02);for(const v of t){p.push(v[0],v[1],v[2]);col.push(c.r,c.g,c.b);}}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();return g;
}
function Terrain(){
  const smooth=useMemo(islandGeometry,[]),rocky=useMemo(()=>mergeGeometries(hills.filter(h=>h.kind!=='dome').map(h=>hillGeometry(h,false)))!,[]);
  useEffect(()=>()=>{smooth.dispose();rocky.dispose();},[smooth,rocky]);
  return <><mesh geometry={smooth} material={terrainSmoothMaterial} receiveShadow castShadow/><mesh geometry={rocky} material={terrainMaterial} receiveShadow castShadow/></>;
}

/* ------------------------------------------------------------- vegetation */
// Each species is one merged, vertex-coloured geometry; instances add scale, rotation and tint.
// Foliage parts get "fluffy" normals (pointing out from the part's centre, as in Bruno Simon's Foliage)
// and a bottom-to-top light gradient, so canopies read as soft volumes instead of faceted rocks.
function colored(src:THREE.BufferGeometry,hex:string,m:THREE.Matrix4){const trunk=src instanceof THREE.CylinderGeometry;let g=src.index?src.toNonIndexed():src;g.applyMatrix4(m);g.deleteAttribute('uv');
  const pos=g.attributes.position,n=pos.count,c=new THREE.Color(hex),a=new Float32Array(n*3);g.computeBoundingBox();const bb=g.boundingBox!,ctr=bb.getCenter(new THREE.Vector3()),h=Math.max(bb.max.y-bb.min.y,.001);
  if(!trunk){const nor=g.attributes.normal,v=new THREE.Vector3(),o=new THREE.Vector3();ctr.y-=h*.15;
    for(let i=0;i<n;i++){v.fromBufferAttribute(pos,i).sub(ctr).normalize();o.fromBufferAttribute(nor,i).lerp(v,.82).normalize();nor.setXYZ(i,o.x,o.y,o.z);}nor.needsUpdate=true;}
  for(let i=0;i<n;i++){const t=trunk?.5:(pos.getY(i)-bb.min.y)/h,k=.8+t*.34;a[i*3]=c.r*k;a[i*3+1]=c.g*k;a[i*3+2]=c.b*k;}
  g.setAttribute('color',new THREE.BufferAttribute(a,3));return g;}
const M=(x:number,y:number,z:number,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),new THREE.Vector3(sx,sy,sz));
const TRUNK='#7d5f43';
const SPECIES:Record<string,()=>THREE.BufferGeometry>={
  pine:()=>mergeGeometries([colored(new THREE.CylinderGeometry(.28,.45,3,5),TRUNK,M(0,1.5,0)),colored(new THREE.ConeGeometry(3.3,5,7),'#3c7f5b',M(0,4.6,0)),colored(new THREE.ConeGeometry(2.6,4.4,7),'#4a9163',M(0,7,0,1,1,1,0,.4)),colored(new THREE.ConeGeometry(1.7,3.6,7),'#5ca56a',M(0,9.3,0,1,1,1,0,.9))])!,
  round:()=>mergeGeometries([colored(new THREE.CylinderGeometry(.3,.5,4,5),TRUNK,M(0,2,0)),colored(new THREE.IcosahedronGeometry(2.9,0),'#6c9a55',M(0,5.6,0,1,.9,1)),colored(new THREE.IcosahedronGeometry(2.1,0),'#7faa5e',M(1.3,6.9,.6,1,.9,1,.4,.3)),colored(new THREE.IcosahedronGeometry(1.8,0),'#5f8c4d',M(-1.4,6.2,-.8,1,.9,1,.2,.8))])!,
  cypress:()=>mergeGeometries([colored(new THREE.CylinderGeometry(.22,.3,1.6,5),TRUNK,M(0,.8,0)),colored(new THREE.IcosahedronGeometry(1.5,0),'#4f7a4b',M(0,5,0,1,3.2,1)),colored(new THREE.IcosahedronGeometry(1.1,0),'#5d8a55',M(.2,7.2,.1,1,2,1,.3))])!,
  bush:()=>mergeGeometries([colored(new THREE.IcosahedronGeometry(1.5,0),'#6b9553',M(0,1,0,1.2,.8,1.1)),colored(new THREE.IcosahedronGeometry(1.1,0),'#7ea45f',M(1.1,1.2,.4,1,.8,1,.5))])!,
  palm:()=>{const parts=[0,1,2,3].map(i=>colored(new THREE.CylinderGeometry(.24-i*.03,.3-i*.03,2.3,5),'#9a7a55',M(Math.sin(i*.35)*i*.35,1.1+i*2.1,0,1,1,1,0,0,-i*.1)));
    const top=new THREE.Vector3(1.4,8.6,0);for(let j=0;j<6;j++){const a=j/6*Math.PI*2;parts.push(colored(new THREE.ConeGeometry(.7,4.4,4),j%2?'#5f9150':'#6fa35a',M(top.x+Math.cos(a)*1.7,top.y-.4,top.z+Math.sin(a)*1.7,1,1,.35,0,-a,Math.PI/2+.45).premultiply(new THREE.Matrix4())));}
    parts.push(colored(new THREE.IcosahedronGeometry(.55,0),'#7a5b3d',M(top.x,top.y-.3,top.z)));return mergeGeometries(parts)!;},
};
// Leaf-card foliage (adapted from Bruno Simon's folio-2025 Foliage.js, MIT): each canopy blob is a cloud
// of alpha-cut cards using his leaf SDF texture, with normals bent outward from the blob centre so the
// whole canopy shades as one soft volume. Blobs are instanced; each gets its own colour from a species pair.
const FOLIAGE_CARDS=80;
function foliageGeometry(){
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};
  const cards:THREE.BufferGeometry[]=[];const L=new THREE.Vector3(-.55,.62,.4).normalize();
  for(let i=0;i<FOLIAGE_CARDS;i++){
    const g=new THREE.PlaneGeometry(1.15,1.15);const sph=new THREE.Spherical(1-Math.pow(rnd(),3),Math.acos(1-2*rnd()),Math.PI*2*rnd());const p=new THREE.Vector3().setFromSpherical(sph);
    g.rotateZ(rnd()*6.28);g.rotateX(rnd()*6.28);g.rotateY(rnd()*6.28);g.translate(p.x,p.y*.85,p.z);
    const n=p.clone().normalize(),pos=g.attributes.position,nor=g.attributes.normal,col=new Float32Array(pos.count*3),v=new THREE.Vector3();
    for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).lerp(n,.85).normalize();nor.setXYZ(k,v.x,v.y,v.z);const lum=.78+.36*THREE.MathUtils.smoothstep(v.dot(L),-.2,1)+pos.getY(k)*.06;col[k*3]=col[k*3+1]=col[k*3+2]=lum;}
    g.setAttribute('color',new THREE.BufferAttribute(col,3));cards.push(g);
  }
  return mergeGeometries(cards)!;
}
const foliageTexture=new THREE.TextureLoader().load('/foliage/foliage-sdf.png');
export const foliageMaterial=new THREE.MeshStandardMaterial({map:foliageTexture,alphaTest:.3,side:THREE.DoubleSide,vertexColors:true,roughness:1});
foliageMaterial.userData.windCard=true;
const PAIRS:Record<string,[string,string]>={oak:['#9aae34','#d2cd42'],cherry:['#ff8d97','#ffc0b0'],autumn:['#ff7039','#ffab4c'],cypress:['#5f9a3e','#8db446'],bush:['#9fb73a','#c9ca46']};
type Blob={x:number;y:number;z:number;s:number;sy:number;rot:number;pair:string;t:number};
function canopyBlobs(){
  const out:Blob[]=[];const trunks:{x:number;y:number;z:number;h:number;r:number}[]=[];
  for(const [i,t] of trees.entries()){
    const r=(n:number)=>{const v=Math.sin(i*12.9898+n*78.233)*43758.5453;return v-Math.floor(v);};
    if(t.type==='round'){
      const pair=t.island==='education'&&r(1)<.35?'cherry':r(2)<.08?'autumn':'oak';const s=t.s;
      trunks.push({x:t.x,y:t.y,z:t.z,h:4.2*s,r:.42*s});
      out.push({x:t.x,y:t.y+5.6*s,z:t.z,s:2.9*s,sy:.9,rot:r(3)*6.28,pair,t:r(4)});
      out.push({x:t.x+Math.cos(r(5)*6.28)*1.5*s,y:t.y+6.8*s,z:t.z+Math.sin(r(5)*6.28)*1.5*s,s:2*s,sy:.9,rot:r(6)*6.28,pair,t:r(7)});
      if(r(8)>.4)out.push({x:t.x+Math.cos(r(9)*6.28)*1.8*s,y:t.y+4.8*s,z:t.z+Math.sin(r(9)*6.28)*1.8*s,s:1.7*s,sy:.85,rot:r(10)*6.28,pair,t:r(11)});
    }else if(t.type==='cypress'){
      const s=t.s;trunks.push({x:t.x,y:t.y,z:t.z,h:2*s,r:.3*s});
      for(let k=0;k<3;k++)out.push({x:t.x,y:t.y+(2.8+k*2.1)*s,z:t.z,s:(1.55-k*.3)*s,sy:1.35,rot:r(12+k)*6.28,pair:'cypress',t:r(15+k)});
    }else if(t.type==='bush'){
      const s=t.s;out.push({x:t.x,y:t.y+1.1*s,z:t.z,s:1.6*s,sy:.75,rot:r(20)*6.28,pair:'bush',t:r(21)});
      if(r(22)>.5)out.push({x:t.x+1.2*s,y:t.y+.8*s,z:t.z+.4*s,s:1.1*s,sy:.75,rot:r(23)*6.28,pair:'bush',t:r(24)});
    }
  }
  return {blobs:out,trunks};
}
function Forest(){
  const groups=useMemo(()=>['pine','palm'].map(type=>({type,items:trees.filter(t=>t.type===type),geometry:SPECIES[type]()})).filter(g=>g.items.length),[]);
  const refs=useRef<(THREE.InstancedMesh|null)[]>([]),foliage=useRef<THREE.InstancedMesh>(null!),trunkRef=useRef<THREE.InstancedMesh>(null!);
  const {blobs,trunks}=useMemo(canopyBlobs,[]);
  const leaves=useMemo(foliageGeometry,[]),trunkGeo=useMemo(()=>{const g=new THREE.CylinderGeometry(.62,1,1,6);g.translate(0,.5,0);return g;},[]);
  const trunkMat=useMemo(()=>new THREE.MeshStandardMaterial({color:'#8a6444',roughness:1}),[]);
  useEffect(()=>{const o=new THREE.Object3D(),c=new THREE.Color(),a=new THREE.Color(),b=new THREE.Color();
    groups.forEach((g,gi)=>{const m=refs.current[gi];if(!m)return;
      g.items.forEach((t,i)=>{o.position.set(t.x,t.y-.2,t.z);o.rotation.set(0,t.rot,0);o.scale.set(t.s,t.s*(.9+t.tint*.25),t.s);o.updateMatrix();m.setMatrixAt(i,o.matrix);c.setHSL(0,0,.88+t.tint*.2);m.setColorAt(i,c);});
      m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.computeBoundingSphere();});
    blobs.forEach((bl,i)=>{o.position.set(bl.x,bl.y,bl.z);o.rotation.set(0,bl.rot,0);o.scale.set(bl.s,bl.s*bl.sy,bl.s);o.updateMatrix();foliage.current.setMatrixAt(i,o.matrix);
      const [ca,cb]=PAIRS[bl.pair];c.copy(a.set(ca)).lerp(b.set(cb),bl.t);foliage.current.setColorAt(i,c);});
    foliage.current.instanceMatrix.needsUpdate=true;foliage.current.instanceColor!.needsUpdate=true;foliage.current.computeBoundingSphere();
    trunks.forEach((t,i)=>{o.position.set(t.x,t.y-.3,t.z);o.rotation.set(0,0,0);o.scale.set(t.r,t.h,t.r);o.updateMatrix();trunkRef.current.setMatrixAt(i,o.matrix);});
    trunkRef.current.instanceMatrix.needsUpdate=true;trunkRef.current.computeBoundingSphere();
    return()=>{groups.forEach(g=>g.geometry.dispose());leaves.dispose();trunkGeo.dispose();trunkMat.dispose();};},[groups,blobs,trunks,leaves,trunkGeo,trunkMat]);
  return <>{groups.map((g,i)=><instancedMesh key={g.type} ref={m=>{refs.current[i]=m;}} args={[g.geometry,vegetationMaterial,g.items.length]} castShadow receiveShadow/>)}
    <instancedMesh ref={foliage} args={[leaves,foliageMaterial,blobs.length]} castShadow receiveShadow/>
    <instancedMesh ref={trunkRef} args={[trunkGeo,trunkMat,trunks.length]} castShadow receiveShadow/></>;
}

/* ---------------------------------------------------------------- islands */
// Warm additive halos around every lamp; their opacity follows the night blend.
const lampHalo=new THREE.PointsMaterial({size:7,sizeAttenuation:true,color:'#ffcf85',transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,map:(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d')!;const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.3)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);})()});
export function updateLampHalo(night:number){lampHalo.opacity=night*.8;}
function Island({id,x,z,radius}:{id:string;x:number;z:number;radius:number}){
  const {parts,lights}=useMemo(()=>{const k=new Kit();for(const b of buildings.filter(b=>b.region===id))buildStructure(k,b);buildProps(id,k);
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(k.lights,3));lampRegistry.push(...k.lights);return {parts:k.build(),lights:g};},[id]);
  const group=useRef<THREE.Group>(null!);
  useEffect(()=>()=>{parts.forEach(p=>p.geometry.dispose());lights.dispose();},[parts,lights]);
  // Cheap distance culling on top of frustum culling: small props vanish into the fog anyway.
  useFrame(({camera})=>{group.current.visible=Math.hypot(camera.position.x-x,camera.position.z-z)<1500+radius;});
  return <group ref={group}><points geometry={lights} material={lampHalo}/>{parts.map(p=><mesh key={p.key} geometry={p.geometry} material={material(p.key)} castShadow={!['window','windowDark','lamp','runway','path','asphalt','concrete'].includes(p.key)} receiveShadow/>)}</group>;
}
/* ---------------------------------------------------------- ground paint */
// Worn paint on the ground (runway numbers, island names), readable from the approach altitude.
function paintTexture(text:string){const c=document.createElement('canvas'),h=160,x=c.getContext('2d')!;x.font='900 128px Roboto, system-ui, sans-serif';
  const w=Math.ceil(x.measureText(text).width+60);c.width=w;c.height=h;x.font='900 128px Roboto, system-ui, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#fff';x.letterSpacing='6px';x.fillText(text,w/2,h/2+6);
  // Weathering: knock small holes out of the paint so it reads as painted, not printed.
  x.globalCompositeOperation='destination-out';for(let i=0;i<w*h/220;i++){x.globalAlpha=Math.random()*.5;x.fillRect(Math.random()*w,Math.random()*h,2+Math.random()*4,2+Math.random()*3);}
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;return {t,aspect:w/h};}
function GroundPaint({id}:{id:string}){
  const r=regions.find(v=>v.id===id)!;
  // Repaint once Roboto has loaded (the canvas would otherwise use a fallback face).
  const [fontVersion,setFontVersion]=useState(0);
  useEffect(()=>{let live=true;document.fonts?.load('900 128px Roboto').then(()=>{if(live)setFontVersion(v=>v+1);}).catch(()=>{});return()=>{live=false;};},[]);
  const items=useMemo(()=>(LABELS[id as keyof typeof LABELS]??[]).map(l=>{const {t,aspect}=paintTexture(l.text);
    const m=new THREE.MeshStandardMaterial({map:t,transparent:true,depthWrite:false,roughness:1,color:'#f4efe0',opacity:.82,polygonOffset:true,polygonOffsetFactor:-4});return {l,m,aspect};}),[id,fontVersion]);
  useEffect(()=>()=>items.forEach(i=>{i.m.map?.dispose();i.m.dispose();}),[items]);
  return <>{items.map(({l,m,aspect},i)=><mesh key={i} material={m} position={[r.x+l.x,PLATEAU+.26,r.z+l.z]} rotation={[-Math.PI/2,0,l.rot]} receiveShadow><planeGeometry args={[l.w,l.w/aspect]}/></mesh>)}</>;
}
const dressed=[...regions.map(r=>({id:r.id,x:r.x,z:r.z,radius:r.rx})),...fillers.filter(f=>f.kind!=='far').map(f=>({id:f.id,x:f.x,z:f.z,radius:f.rx}))];
export const Scenery=memo(function Scenery(){return <><Terrain/><Forest/>{dressed.map(r=><Island key={r.id} {...r}/>)}{regions.map(r=><GroundPaint key={r.id} id={r.id}/>)}<Grass/></>;});
