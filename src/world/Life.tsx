import {useRef,useMemo,memo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {buildings,secrets,regions,PLATEAU,relocate,boatRoutes} from './layout';
import {environment} from './environment';
import {weather} from '../live/weather';
import {live} from '../live/world';
import {ENV} from '../config';

const M=(x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),new THREE.Vector3(sx,sy,sz));
const mat=(color:string,extra:THREE.MeshStandardMaterialParameters={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...extra});
export function extrudeTop(points:[number,number][],depth:number,bevel=.08){const s=new THREE.Shape();points.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1});g.rotateX(-Math.PI/2);return g;}
export const glowTexture=(()=>{let t:THREE.Texture|null=null;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d')!;const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return t=new THREE.CanvasTexture(c);};})();

/* ------------------------------------------------------------------ birds */
// Three instanced meshes (body + two hinged wings) animate every gull: a few elegant flocks
// circling coastlines with individual phase, speed and occasional glides.
const FLOCKS=[{x:-20,z:96,r:70,y:26,n:4,s:.16},{x:-446,z:-10,r:46,y:34,n:3,s:-.2},{x:-262,z:196,r:40,y:30,n:2,s:.22},{x:96,z:306,r:60,y:40,n:2,s:-.14}].map(f=>{const [x,z]=relocate(f.x,f.z);return {...f,x,z};});
function Birds(){
  const body=useRef<THREE.InstancedMesh>(null!),wl=useRef<THREE.InstancedMesh>(null!),wr=useRef<THREE.InstancedMesh>(null!);
  const birds=useMemo(()=>FLOCKS.flatMap((f,fi)=>Array.from({length:f.n},(_,i)=>({f,fi,i,phase:i*.45+fi,flap:6+((i*7+fi*3)%5)*.5,off:new THREE.Vector3((i%2?1:-1)*Math.ceil(i/2)*2.6,Math.sin(i*2.1)*1.4,Math.ceil(i/2)*2.4)}))).slice(0,ENV.birdCount),[]);
  const geo=useMemo(()=>{
    const b=new THREE.IcosahedronGeometry(.5,0);b.scale(.55,.5,1.5);const head=new THREE.IcosahedronGeometry(.28,0);head.translate(0,.12,-.72);const tail=new THREE.ConeGeometry(.3,.7,4);tail.rotateX(Math.PI/2);tail.scale(1,.3,1);tail.translate(0,0,.85);
    const beak=new THREE.ConeGeometry(.07,.28,4);beak.rotateX(-Math.PI/2);beak.translate(0,.1,-1.02);
    const body=mergeSimple([b,head,tail],['#f4f2ea','#f4f2ea','#8f9894']);const beakG=mergeSimple([beak],['#e7a93f']);
    // Gull wing: inner panel + swept outer panel, light grey with dark tip.
    const wing=mergeSimple([extrudeTop([[0,-.35],[1.1,-.28],[1.1,.3],[0,.4]],.05,0),extrudeTop([[1.1,-.28],[2.2,.18],[2.05,.42],[1.1,.3]],.04,0)],['#e4e6e1','#5d6663']);
    return {body:mergeSimple2(body,beakG),wing};
  },[]);
  const wingR=useMemo(()=>{const g=geo.wing.clone();g.scale(-1,1,1);return g;},[geo]);
  const tmp=useMemo(()=>({m:new THREE.Matrix4(),w:new THREE.Matrix4()}),[]);
  useFrame(()=>{const t=environment.time;
    birds.forEach((b,i)=>{const f=b.f,a=t*f.s+b.phase*.18,x=f.x+Math.cos(a)*f.r,z=f.z+Math.sin(a)*f.r*.8;
      const heading=Math.atan2(Math.sin(a)*f.s,-Math.cos(a)*f.s*.8);
      const glide=Math.sin(t*.35+b.phase)>.2;const flap=glide?.05+Math.sin(t*1.5+b.phase)*.04:Math.sin(t*b.flap+b.phase)*.55;
      const y=f.y+Math.sin(t*.6+b.phase)*2+b.off.y-(glide?0:flap*.15);
      const bank=f.s>0?-.28:.28;
      tmp.m.compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,heading,bank,'YXZ')),new THREE.Vector3(1.5,1.5,1.5));
      tmp.m.multiply(M(b.off.x,0,b.off.z));body.current.setMatrixAt(i,tmp.m);
      tmp.w.copy(tmp.m).multiply(M(.18,.12,-.1,0,0,flap));wl.current.setMatrixAt(i,tmp.w);
      tmp.w.copy(tmp.m).multiply(M(-.18,.12,-.1,0,0,-flap));wr.current.setMatrixAt(i,tmp.w);});
    for(const m of [body,wl,wr]){m.current.instanceMatrix.needsUpdate=true;}});
  const m=useMemo(()=>new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.7,side:THREE.DoubleSide}),[]);
  return <><instancedMesh ref={body} args={[geo.body,m,birds.length]} frustumCulled={false} castShadow/><instancedMesh ref={wl} args={[geo.wing,m,birds.length]} frustumCulled={false} castShadow/><instancedMesh ref={wr} args={[wingR,m,birds.length]} frustumCulled={false} castShadow/></>;
}
export function mergeSimple(gs:THREE.BufferGeometry[],colors:string[]){
  const parts=gs.map((g,i)=>{let n=g.index?g.toNonIndexed():g;n.deleteAttribute('uv');const c=new THREE.Color(colors[i]),arr=new Float32Array(n.attributes.position.count*3);for(let j=0;j<arr.length;j+=3){arr[j]=c.r;arr[j+1]=c.g;arr[j+2]=c.b;}n.setAttribute('color',new THREE.BufferAttribute(arr,3));n.computeVertexNormals();return n;});
  const pos:number[]=[],nor:number[]=[],col:number[]=[];for(const p of parts){pos.push(...p.attributes.position.array);nor.push(...p.attributes.normal.array);col.push(...p.attributes.color.array);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));return g;
}
const mergeSimple2=(a:THREE.BufferGeometry,b:THREE.BufferGeometry)=>{const g=new THREE.BufferGeometry();for(const k of ['position','normal','color'])g.setAttribute(k,new THREE.Float32BufferAttribute([...a.attributes[k].array,...b.attributes[k].array],3));return g;};

/* ------------------------------------------------------------------ boats */
// Hulls are extruded top-view outlines sitting on the waterline; every boat follows a smooth
// closed route with the bow along the tangent, a gentle bob, and a soft V-shaped wake.
export const wakeTexture=(()=>{let t:THREE.Texture|null=null;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=64;c.height=128;const x=c.getContext('2d')!;
  for(let y=0;y<128;y++){const spread=4+y*.24,a=(1-y/128)*.85;for(const s of [-1,1]){const g=x.createLinearGradient(32+s*spread-4,0,32+s*spread+4,0);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.5,`rgba(255,255,255,${a})`);g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(32+s*spread-4,y,8,1);}
    x.fillStyle=`rgba(255,255,255,${(1-y/128)*.25})`;x.fillRect(32-spread*.5,y,spread,1);}
  return t=new THREE.CanvasTexture(c);};})();
// Bow points to -z (the world's forward convention), so the outline is authored with the bow at +y.
export function hull(len:number,beam:number,depth:number){return extrudeTop(([[0,-len/2],[beam*.42,-len*.3],[beam/2,-len*.05],[beam/2,len*.38],[beam*.38,len/2],[-beam*.38,len/2],[-beam/2,len*.38],[-beam/2,-len*.05],[-beam*.42,-len*.3]] as [number,number][]).map(([x,y])=>[x,-y] as [number,number]),depth,.12);}
function Sailboat(){const sail=useMemo(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,1.4,.2,0,9.4,.1,0,1.4,3.6],3));g.computeVertexNormals();return g;},[]);
  const jib=useMemo(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,1.3,-.1,0,8.6,-.05,0,1.3,-3.3],3));g.computeVertexNormals();return g;},[]);
  return <group><mesh geometry={hull(7.2,2.6,1.2)} position={[0,-.5,0]} castShadow><meshStandardMaterial color="#f6f2e6" roughness={.6}/></mesh><mesh position={[0,-.02,.2]} scale={[1.02,1,1]}><boxGeometry args={[2.62,.18,5.2]}/><meshStandardMaterial color="#3f6b86"/></mesh><mesh position={[0,.78,.4]}><boxGeometry args={[2.1,.1,4.4]}/><meshStandardMaterial color="#b58a5e"/></mesh><mesh position={[0,1.2,.9]}><boxGeometry args={[1.4,.8,1.8]}/><meshStandardMaterial color="#efe9d8"/></mesh><mesh position={[0,5.4,.1]}><cylinderGeometry args={[.07,.09,9.4,6]}/><meshStandardMaterial color="#6f7a74"/></mesh><mesh position={[0,1.6,1.9]} rotation-x={Math.PI/2}><cylinderGeometry args={[.05,.05,3.6,6]}/><meshStandardMaterial color="#6f7a74"/></mesh><mesh geometry={sail} castShadow><meshStandardMaterial color="#fbf8ef" side={THREE.DoubleSide} roughness={.9}/></mesh><mesh geometry={jib}><meshStandardMaterial color="#f0c9a8" side={THREE.DoubleSide} roughness={.9}/></mesh></group>;}
function Motorboat(){return <group><mesh geometry={hull(6.2,2.3,1)} position={[0,-.45,0]} castShadow><meshStandardMaterial color="#f6f2e6" roughness={.5}/></mesh><mesh position={[0,.12,.3]}><boxGeometry args={[2.34,.22,4.4]}/><meshStandardMaterial color="#c65a43"/></mesh><mesh position={[0,.95,.6]}><boxGeometry args={[1.8,.9,2]}/><meshStandardMaterial color="#efe9d8"/></mesh><mesh position={[0,1.2,-.5]} rotation-x={-.6}><boxGeometry args={[1.7,.08,.9]}/><meshStandardMaterial color="#2f4a48" roughness={.2}/></mesh><mesh position={[0,.35,3]}><boxGeometry args={[.6,.9,.5]}/><meshStandardMaterial color="#44504c"/></mesh></group>;}
function Ferry(){const windows=useMemo(()=>mat('#35524f',{emissive:'#ffc978',emissiveIntensity:0}),[]);useFrame(()=>{windows.emissiveIntensity=environment.night*1.8;});
  return <group><mesh geometry={hull(30,8,2.4)} position={[0,-1,0]} castShadow><meshStandardMaterial color="#2d4843" roughness={.7}/></mesh><mesh position={[0,.9,0]}><boxGeometry args={[7.9,.5,26]}/><meshStandardMaterial color="#c65a43"/></mesh><mesh position={[0,2.6,2]} castShadow><boxGeometry args={[6.8,3,15]}/><meshStandardMaterial color="#f4efe2"/></mesh><mesh position={[0,4.9,3]}><boxGeometry args={[5.6,1.8,9]}/><meshStandardMaterial color="#f4efe2"/></mesh>{[-1,1].map(s=><mesh key={s} position={[s*3.42,2.7,2]} material={windows}><boxGeometry args={[.05,.9,13]}/></mesh>)}<mesh position={[0,5,-1.55]} material={windows}><boxGeometry args={[5,.8,.05]}/></mesh><mesh position={[0,7,6]}><cylinderGeometry args={[.9,1.1,3,10]}/><meshStandardMaterial color="#e0804f"/></mesh><mesh position={[0,8.6,6]}><cylinderGeometry args={[.95,.95,.4,10]}/><meshStandardMaterial color="#2d4843"/></mesh></group>;}
const ROUTES=boatRoutes;
function Boats(){
  const curves=useMemo(()=>ROUTES.map(r=>new THREE.CatmullRomCurve3(r.pts.map(([x,z])=>new THREE.Vector3(x,0,z)),true,'centripetal')),[]);
  const lengths=useMemo(()=>curves.map(c=>c.getLength()),[curves]);
  const refs=useRef<(THREE.Group|null)[]>([]);const p=useMemo(()=>new THREE.Vector3(),[]),tan=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(()=>{const t=environment.time;ROUTES.forEach((r,i)=>{const g=refs.current[i];if(!g)return;const u=((t*r.speed*ENV.boatSpeed/lengths[i])+i*.27)%1;curves[i].getPointAt(u,p);curves[i].getTangentAt(u,tan);
    g.position.set(p.x,Math.sin(t*1.3+i)*.12,p.z);g.rotation.set(Math.sin(t*1.1+i)*.02,Math.atan2(-tan.x,-tan.z),(r.kind==='sail'?.08:0)+Math.cos(t*.9+i)*.025,'YXZ');});});
  const wake=wakeTexture();
  return <>{ROUTES.map((r,i)=><group key={i} ref={g=>{refs.current[i]=g;}} scale={r.scale}>
    {r.kind==='sail'?<Sailboat/>:r.kind==='motor'?<Motorboat/>:<Ferry/>}
    <mesh rotation-x={-Math.PI/2} position={[0,.12,r.kind==='ferry'?30:r.kind==='motor'?12:9]} scale={r.kind==='ferry'?[3.2,2.4,1]:r.kind==='motor'?[1.4,1.6,1]:[1,1.1,1]}><planeGeometry args={[12,20]}/><meshBasicMaterial map={wake} transparent opacity={r.kind==='sail'?.45:.75} depthWrite={false}/></mesh>
  </group>)}</>;
}

/* ----------------------------------------------------------------- clouds */
// Five hand-shaped cumulus variants (flat-bottomed puff clusters), instanced and drifting slowly.
const CLOUD_VARIANTS=[[[0,0,0,5],[4.5,.8,.5,4],[-4.2,.5,-.4,3.6],[1.5,2.8,.2,3.4],[-1.8,2.2,.6,2.8]],[[0,0,0,4],[3.6,.4,0,3],[7,-.2,.4,2.4],[-3,.2,.3,2.8]],[[0,0,0,6],[5.5,.6,1,4.6],[-5.2,.2,0,4.2],[.8,3.6,.4,4],[9,-.2,-.5,3],[-8.6,-.3,.4,2.6]],[[0,0,0,3.4],[2.6,.3,.2,2.6],[-2.4,.2,-.2,2.2]],[[0,0,0,4.8],[4,1.4,-.6,3.8],[-3.6,.8,.8,3.4],[1,3.2,0,3],[6.8,.2,.5,2.8],[-6.6,0,-.5,2.4]]];
const CLOUDS=Array.from({length:22},(_,i)=>{const a=i*2.39996,r=180+((i*37)%10)*110;return {x:Math.cos(a)*r,z:Math.sin(a)*r,y:135+((i*53)%7)*16,v:i%5,s:2.6+((i*29)%5)*.4,ry:a};});
function Clouds(){
  const geos=useMemo(()=>CLOUD_VARIANTS.map(v=>{const parts=v.map(([x,y,z,r])=>{const g=new THREE.IcosahedronGeometry(r,1);g.translate(x,y,z);return g;});const g=mergeSimple(parts,parts.map(()=>'#ffffff'));
    const pos=g.attributes.position as THREE.BufferAttribute,col=g.attributes.color as THREE.BufferAttribute;
    // Soft volumetric normals: each vertex points away from the cloud's core, so puffs shade as one body.
    const nor=g.attributes.normal as THREE.BufferAttribute,dir=new THREE.Vector3();
    for(let i=0;i<pos.count;i++){const y=pos.getY(i);if(y<-1.2)pos.setY(i,-1.2+(y+1.2)*.15);const shade=THREE.MathUtils.clamp(.86+(pos.getY(i)+1.2)*.04,.86,1);col.setXYZ(i,shade,shade,shade);
      dir.set(pos.getX(i)*.6,pos.getY(i)+1.5,pos.getZ(i)*.8).normalize();nor.setXYZ(i,dir.x,dir.y,dir.z);}
    return g;}),[]);
  const material=useMemo(()=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,emissive:'#ffffff',emissiveIntensity:.12}),[]);
  const refs=useRef<(THREE.InstancedMesh|null)[]>([]),o=useMemo(()=>new THREE.Object3D(),[]);
  const day=useMemo(()=>new THREE.Color('#ffffff'),[]),night=useMemo(()=>new THREE.Color('#7084a6'),[]),storm=useMemo(()=>new THREE.Color('#717a88'),[]),stormN=useMemo(()=>new THREE.Color('#2e3442'),[]);
  const drift=useMemo(()=>({x:0,z:0,tmp:new THREE.Color()}),[]);
  useFrame((_,dt)=>{dt=Math.min(dt,.1);
    // Clouds ride the shared wind (a gentle drift when calm, racing in a gale) and grey over with the weather.
    drift.x+=dt*(1.6+weather.windX*.55);drift.z+=dt*weather.windZ*.55;
    material.color.copy(day).lerp(night,environment.night).lerp(drift.tmp.copy(storm).lerp(stormN,environment.night),weather.grey*.75);
    material.emissiveIntensity=(.12-environment.night*.09)*(1-weather.grey*.7)+weather.flash*.6;
    const swell=1+weather.cloud*.55;
    CLOUD_VARIANTS.forEach((_,v)=>{const m=refs.current[v];if(!m)return;let n=0;for(const c of CLOUDS){if(c.v!==v)continue;const x=((c.x+drift.x+1300)%2600+2600)%2600-1300,z=((c.z+drift.z+1300)%2600+2600)%2600-1300;
      o.position.set(x,c.y-weather.cloud*25,z);o.rotation.set(0,c.ry,0);o.scale.set(c.s*swell,c.s*.8*swell,c.s*swell);o.updateMatrix();m.setMatrixAt(n++,o.matrix);}m.instanceMatrix.needsUpdate=true;});});
  return <>{geos.map((g,v)=><instancedMesh key={v} ref={m=>{refs.current[v]=m;}} args={[g,material,CLOUDS.filter(c=>c.v===v).length]} frustumCulled={false}/>)}</>;
}

/* ------------------------------------------------------- moving machinery */
function Turbines(){
  const list=buildings.filter(b=>b.kind==='turbine');const refs=useRef<(THREE.Group|null)[]>([]);
  const blade=useMemo(()=>{const s=new THREE.Shape();s.moveTo(-.35,0);s.lineTo(.45,0);s.lineTo(.2,12.5);s.lineTo(-.05,12.8);s.closePath();return new THREE.ExtrudeGeometry(s,{depth:.18,bevelEnabled:false});},[]);
  const m=useMemo(()=>mat('#f6f3ea'),[]);
  useFrame(()=>refs.current.forEach((g,i)=>{if(g)g.rotation.z=-environment.time*(.9+i*.12)-i;}));
  return <>{list.map((b,i)=><group key={b.id} position={[b.x,b.y+b.h,b.z+1.6]}><mesh rotation-x={Math.PI/2} material={m}><coneGeometry args={[.55,1,10]}/></mesh><group ref={g=>{refs.current[i]=g;}}>{[0,1,2].map(j=><mesh key={j} geometry={blade} material={m} rotation-z={j*Math.PI*2/3} castShadow/>)}</group></group>)}</>;
}
function Tram(){const g=useRef<THREE.Group>(null!);const r=regions.find(r=>r.id==='experience')!;
  useFrame(()=>{const t=environment.time*.09,u=(Math.sin(t)*.5+.5);g.current.position.set(r.x-50+u*100,PLATEAU+10.6,r.z+30);});
  const windows=useMemo(()=>mat('#35524f',{emissive:'#ffc978',emissiveIntensity:0}),[]);useFrame(()=>{windows.emissiveIntensity=environment.night*2;});
  return <group ref={g}>{[-4.6,4.6].map(x=><group key={x} position={[x,0,0]}><mesh castShadow><boxGeometry args={[8.6,2.2,2.4]}/><meshStandardMaterial color="#f4efe2"/></mesh><mesh position={[0,-.7,0]}><boxGeometry args={[8.7,.5,2.45]}/><meshStandardMaterial color="#e0804f"/></mesh><mesh position={[0,.35,0]} material={windows}><boxGeometry args={[7.6,.8,2.46]}/></mesh></group>)}</group>;}
function Airliner(){
  // A distant jet on a long, lazy crossing: the archipelago sits on someone else's route too.
  const g=useRef<THREE.Group>(null!);
  useFrame(()=>{const t=(environment.time*.012)%1,x=-1400+t*2800;g.current.position.set(x,330,-500+t*300);g.current.visible=t>.02&&t<.98;});
  const m=useMemo(()=>mat('#f4f5f2'),[]);
  return <group ref={g} rotation-y={-Math.PI/2+.1} scale={2.2}><mesh rotation-x={Math.PI/2} material={m}><cylinderGeometry args={[.7,.7,9,8]}/></mesh><mesh material={m} position={[0,0,.3]}><boxGeometry args={[11,.15,1.6]}/></mesh><mesh material={m} position={[0,1.1,4]}><boxGeometry args={[.15,2,1.2]}/></mesh><mesh material={m} position={[0,.2,4.1]}><boxGeometry args={[4,.12,.9]}/></mesh></group>;
}
const beamVertex=`varying float vAlong;varying vec3 vN;varying vec3 vView;void main(){vAlong=uv.y;vec4 w=modelMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*normal);vView=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}`;
const beamFragment=`uniform float uI;uniform vec3 uColor;varying float vAlong;varying vec3 vN;varying vec3 vView;void main(){float edge=pow(abs(dot(normalize(vN),normalize(vView))),1.6);float a=pow(vAlong,2.2)*edge*uI;gl_FragColor=vec4(uColor*a,a);}`;
function LighthouseBeam(){
  // A soft volumetric sweep: fades along its length and toward its silhouette edges, night only.
  const lh=buildings.find(b=>b.kind==='lighthouse')!;const beam=useRef<THREE.Group>(null!),glow=useRef<THREE.SpriteMaterial>(null!);
  const geo=useMemo(()=>{const g=new THREE.ConeGeometry(10,170,24,1,true);g.translate(0,-85,0);g.rotateX(-Math.PI/2);return g;},[]);
  const beacon=useMemo(()=>({spin:0}),[]);
  const material=useMemo(()=>new THREE.ShaderMaterial({uniforms:{uI:{value:0},uColor:{value:new THREE.Color().setRGB(1,.9,.66)}},vertexShader:beamVertex,fragmentShader:beamFragment,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}),[]);
  const red=useMemo(()=>new THREE.Color('#ff3a2a'),[]),warm=useMemo(()=>new THREE.Color('#ffe2a0'),[]),beamWarm=useMemo(()=>new THREE.Color().setRGB(1,.9,.66),[]);
  useFrame((_,dt)=>{
    // The beam earns its keep in bad weather (fog, storms) and goes red and fast during an emergency beacon.
    const n=environment.night,e=live.event(),alarm=e?.type==='beacon'?Math.min(1,e.elapsed/3,(e.dur/1000-e.elapsed)/4):0;
    beacon.spin+=dt*(.55+alarm*2.2);beam.current.rotation.y=beacon.spin;
    const strength=Math.max(n*.38,weather.fog*.5,weather.storm*.55,alarm*.75);material.uniforms.uI.value=strength;beam.current.visible=strength>.02;
    const pulse=alarm>0?.5+.5*Math.sin(environment.time*9):0;
    material.uniforms.uColor.value.copy(beamWarm).lerp(red,alarm*(.6+.4*pulse));glow.current.color.copy(warm).lerp(red,alarm);
    glow.current.opacity=Math.min(1,.15+n*.85+weather.fog*.4+alarm*pulse);});
  const top=lh.y+1.6+(lh.h-10)+2.3;
  return <group position={[lh.x,top,lh.z]}><group ref={beam}>{[0,Math.PI].map(r=><mesh key={r} geometry={geo} material={material} rotation-y={r}/>)}</group><sprite scale={[14,14,14]}><spriteMaterial ref={glow} map={glowTexture()} color="#ffe2a0" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite></group>;
}
/** Soft additive halos on major beacons, strongest at night. */
function Beacons(){
  const pts=useMemo(()=>{const out:{p:[number,number,number];c:string;s:number}[]=[];
    for(const b of buildings){if(b.kind==='mast')out.push({p:[b.x,b.y+b.h+.5,b.z],c:'#ff5a3c',s:9});if(b.kind==='tower')out.push({p:[b.x,b.y+b.h-2+3.5,b.z],c:'#ff5a3c',s:7});if(b.kind==='datatower')out.push({p:[b.x-1.6,b.y+b.h+1,b.z-1.6],c:'#ff5a3c',s:7});}
    return out;},[]);
  const mats=useRef<(THREE.SpriteMaterial|null)[]>([]);
  useFrame(()=>{const blink=.35+.65*Math.max(0,Math.sin(environment.time*2.4))**8;mats.current.forEach(m=>{if(m)m.opacity=environment.night*blink;});});
  return <>{pts.map((b,i)=><sprite key={i} position={b.p} scale={[b.s,b.s,b.s]}><spriteMaterial ref={m=>{mats.current[i]=m;}} map={glowTexture()} color={b.c} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>)}</>;
}

/* ---------------------------------------------------------------- secrets */
function Secrets(){
  const get=(id:string)=>secrets.find(s=>s.id===id)!;
  const ufo=useRef<THREE.Group>(null!),fire=useRef<THREE.Mesh>(null!),fireGlow=useRef<THREE.SpriteMaterial>(null!),whale=useRef<THREE.Group>(null!),spout=useRef<THREE.Mesh>(null!);
  const ufoLights=useMemo(()=>mat('#d2eabc',{emissive:'#b8f5c8',emissiveIntensity:1.2}),[]);
  useFrame(()=>{const t=environment.time;const u=get('ufo');ufo.current.position.set(u.x+Math.sin(t*.3)*6,u.y+Math.sin(t*.9)*2.5,u.z);ufo.current.rotation.y=t*.7;ufoLights.emissiveIntensity=1+Math.sin(t*4)*.5;
    fire.current.scale.set(1+Math.sin(t*9)*.08,1+Math.sin(t*7)*.18,1+Math.cos(t*8)*.08);fireGlow.current.opacity=.25+environment.night*.75+Math.sin(t*11)*.05;
    // Whale: surfaces for a breath every ~24 s, spouts, then dives.
    const cyc=(t%24)/24,up=Math.sin(Math.min(1,Math.max(0,(cyc-.1)/.5))*Math.PI);const w=get('whale');
    whale.current.position.set(w.x+cyc*14,-4.2+up*4.4,w.z);whale.current.rotation.x=(cyc-.35)*.3;
    spout.current.visible=up>.8;spout.current.scale.set(1,.6+Math.sin(t*6)*.2+up*.6,1);});
  const camp=get('camp'),wreck=get('wreck'),w=get('whale');
  return <>
    <group position={[camp.x,PLATEAU,camp.z]}>
      <mesh position={[0,.2,0]}><cylinderGeometry args={[1.8,2,.3,10]}/><meshStandardMaterial color="#7d8175" flatShading/></mesh>
      {[0,1,2].map(i=><mesh key={i} position={[0,.5,0]} rotation={[0,i*1.05,Math.PI/2]}><cylinderGeometry args={[.18,.18,2.6,5]}/><meshStandardMaterial color="#6f5439"/></mesh>)}
      <mesh ref={fire} position={[0,1.4,0]}><coneGeometry args={[.8,2.2,6]}/><meshStandardMaterial color="#f0a24a" emissive="#ff9a3a" emissiveIntensity={2.4} flatShading/></mesh>
      <sprite position={[0,1.6,0]} scale={[10,10,10]}><spriteMaterial ref={fireGlow} map={glowTexture()} color="#ffae5a" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>
      <mesh position={[6,1.7,3]} rotation-y={Math.PI/4}><coneGeometry args={[3,3.4,4]}/><meshStandardMaterial color="#e0804f" flatShading/></mesh>
      {[[-3.6,1.5],[3,-3.4]].map(([x,z],i)=><mesh key={i} position={[x,.45,z]} rotation-y={i*1.2}><cylinderGeometry args={[.45,.45,2.6,6]}/><meshStandardMaterial color="#8a6a48"/></mesh>)}
    </group>
    <group ref={ufo}><mesh scale={[1,.24,1]}><sphereGeometry args={[9,20,10]}/><meshStandardMaterial color="#aab9b4" metalness={.35} roughness={.35}/></mesh><mesh position={[0,1.8,0]}><sphereGeometry args={[3.4,14,8,0,Math.PI*2,0,Math.PI/2]}/><meshStandardMaterial color="#9fd6c4" emissive="#74b89f" emissiveIntensity={.6} roughness={.2}/></mesh>{Array.from({length:8},(_,i)=><mesh key={i} material={ufoLights} position={[Math.cos(i*Math.PI/4)*7.6,-.2,Math.sin(i*Math.PI/4)*7.6]}><sphereGeometry args={[.5,6,4]}/></mesh>)}</group>
    <group position={[wreck.x+4,-1.4,wreck.z]} rotation={[.12,.7,.32]}>
      <mesh geometry={hull(22,6,3.2)} castShadow><meshStandardMaterial color="#6d5a48" flatShading roughness={1}/></mesh>
      <mesh position={[0,3.4,2]}><boxGeometry args={[4.6,2.4,6]}/><meshStandardMaterial color="#8b7a66" flatShading/></mesh>
      <mesh position={[0,6.5,-3]} rotation-z={.5}><cylinderGeometry args={[.2,.25,9,6]}/><meshStandardMaterial color="#5e4d3d"/></mesh>
      <mesh position={[0,3.3,-8.5]}><boxGeometry args={[.4,.4,4]}/><meshStandardMaterial color="#c65a43"/></mesh>
    </group>
    <group ref={whale} position={[w.x,-4,w.z]}>
      <mesh scale={[2.4,1.7,7]}><icosahedronGeometry args={[1,1]}/><meshStandardMaterial color="#3e5566" flatShading roughness={.6}/></mesh>
      <mesh position={[0,-.6,-.6]} scale={[2.2,1.1,6]}><icosahedronGeometry args={[1,1]}/><meshStandardMaterial color="#c9d2cf" flatShading/></mesh>
      <mesh position={[0,.4,8]} rotation-x={-.2} scale={[4.2,.3,1.6]}><icosahedronGeometry args={[1,0]}/><meshStandardMaterial color="#3e5566" flatShading/></mesh>
      <mesh ref={spout} position={[0,3,-3]}><coneGeometry args={[1,4,6,1,true]}/><meshStandardMaterial color="#eef6f4" transparent opacity={.7} flatShading/></mesh>
    </group>
  </>;
}
export const Life=memo(function Life(){return <><Birds/><Boats/><Clouds/><Turbines/><Tram/><Airliner/><LighthouseBeam/><Beacons/><Secrets/></>;});
