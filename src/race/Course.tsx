// Everything racing draws in the world. Always there: a timing board at each race hub and a quiet start marker
// for every course (a ring in the air, a pair of chequered buoys on the water). Only during a race (or while a
// course is previewed in the menu, or watched): the gates themselves, the PB ghost and the next-gate marker.
// Gates come from a small fixed pool that is re-pointed every frame, so a race adds a handful of draw calls and
// nothing re-renders through React.
import {useEffect,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {COURSES,HUBS,DIFFICULTY,courseById,gateAt} from './courses.js';
import {race,type Course} from './race';
import {formatTime} from './run.js';
import {save} from '../save';
import {environment} from '../world/environment';
import {waveHeight} from '../traversal/boat';
import {travel,planeVisualY,activeBoat,type PlayerBoat} from '../traversal/traversal';
import {Aircraft} from '../aircraft/Aircraft';
import {Runabout,VISUAL} from '../traversal/Actors';
import {createBoat} from '../traversal/boat';
import {glowTexture} from '../world/Life';
import {INITIAL} from '../aircraft/flight';
import {DEBUG} from '../config';
import {terrainHeight} from '../world/layout';

const COLORS={next:new THREE.Color('#f4b23e'),upcoming:new THREE.Color('#bfe3d6'),passed:new THREE.Color('#7fd6a4'),missed:new THREE.Color('#ec6a45'),idle:new THREE.Color('#8fc7bb'),finish:new THREE.Color('#fff4d6')};
type GateState='next'|'upcoming'|'passed'|'missed'|'idle';
const DIFF_COLOR:Record<string,string>={easy:'#5c9a55',medium:'#e6a03a',hard:'#d24a3c'};

/* ------------------------------------------------------------- materials */
/** Soft, slightly glowing state colour that still reads through fog and at night. */
const glowMat=()=>new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:1,depthWrite:false,fog:false,toneMapped:false,side:THREE.DoubleSide});

/* ------------------------------------------------------------------ rings */
// A unit ring (radius 1), scaled per gate. The finish/lap line carries a chequered band.
function ringGeometry(checker:boolean){
  const g=new THREE.TorusGeometry(1,.052,6,56),n=g.attributes.position.count,col=new Float32Array(n*3),uv=g.attributes.uv;
  for(let i=0;i<n;i++){const band=checker?Math.floor(uv.getX(i)*28+(uv.getY(i)>.5?1:0))%2:0,c=band?.16:1;col.set([c,c,c],i*3);}
  g.setAttribute('color',new THREE.BufferAttribute(col,3));return g;
}
const RING={plain:ringGeometry(false),checker:ringGeometry(true),band:new THREE.TorusGeometry(.93,.011,4,72),
  chevron:(()=>{const s=new THREE.Shape();s.moveTo(-.11,.05);s.lineTo(0,-.07);s.lineTo(.11,.05);s.lineTo(.11,.0);s.lineTo(0,-.12);s.lineTo(-.11,0);s.closePath();const g=new THREE.ShapeGeometry(s);g.rotateX(-Math.PI/2);return g;})()};
class Ring{
  group=new THREE.Group();body:THREE.Mesh;band:THREE.Mesh;chev:THREE.Mesh[]=[];
  mat=new THREE.MeshStandardMaterial({color:'#f2ecd8',vertexColors:true,roughness:.5,emissive:'#000000'});bandMat=glowMat();chevMat=glowMat();
  fade=0;
  constructor(){
    this.body=new THREE.Mesh(RING.plain,this.mat);this.body.castShadow=false;this.band=new THREE.Mesh(RING.band,this.bandMat);
    this.group.add(this.body,this.band);
    // Chevrons inside the bottom of the ring, pointing the way through.
    for(let i=0;i<2;i++){const m=new THREE.Mesh(RING.chevron,this.chevMat);m.position.set(0,-.78,.1-i*.2);this.chev.push(m);this.group.add(m);}
    this.group.visible=false;
  }
  show(x:number,y:number,z:number,heading:number,r:number,state:GateState,finish:boolean,t:number,alpha=1){
    const g=this.group;g.visible=alpha>.01;if(!g.visible)return;
    g.position.set(x,y,z);g.rotation.set(0,-heading,0);
    const pulse=state==='next'||state==='missed'?1+Math.sin(t*5)*.025:1;g.scale.setScalar(r*pulse*(state==='passed'?1+(1-alpha)*.25:1));
    this.body.geometry=finish?RING.checker:RING.plain;
    const col=finish&&state==='next'?COLORS.finish:COLORS[state],n=environment.night;
    this.mat.emissive.copy(col);this.mat.emissiveIntensity=(state==='next'?.42:state==='missed'?.55:state==='passed'?.6:.12)*(1+n*1.4);
    this.mat.transparent=alpha<1||state==='upcoming'||state==='idle';this.mat.opacity=(state==='upcoming'?.72:state==='idle'?.85:1)*alpha;this.mat.depthWrite=!this.mat.transparent;
    this.bandMat.color.copy(col);this.bandMat.opacity=(state==='upcoming'?.35:state==='idle'?.4:.95)*alpha*(.7+n*.3);
    this.chevMat.color.copy(col);this.chevMat.opacity=(state==='next'||state==='missed'?.9:state==='idle'?0:.3)*alpha;
    this.chev.forEach((c,i)=>{c.visible=state!=='idle';c.position.z=.1-i*.2-((t*.9+i*.5)%1)*.12*(state==='next'?1:0);});
  }
  hide(){this.group.visible=false;}
}

/* ------------------------------------------------------------------ buoys */
const flagTexture=(()=>{let t:THREE.Texture|null=null;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=64;c.height=40;const x=c.getContext('2d')!;
  for(let i=0;i<8;i++)for(let j=0;j<5;j++){x.fillStyle=(i+j)%2?'#1c2523':'#f5f1e4';x.fillRect(i*8,j*8,8,8);}return t=new THREE.CanvasTexture(c);};})();
const BUOY=(()=>{
  const body=new THREE.CylinderGeometry(.42,.52,1.5,10);body.translate(0,.4,0);
  const band=new THREE.CylinderGeometry(.435,.47,.32,10);band.translate(0,.6,0);
  const cap=new THREE.ConeGeometry(.42,.5,10);cap.translate(0,1.4,0);
  const pole=new THREE.CylinderGeometry(.03,.03,1.5,5);pole.translate(0,2.1,0);
  const flag=new THREE.PlaneGeometry(.62,.4,4,1);flag.translate(.31,2.6,0);
  const lamp=new THREE.SphereGeometry(.13,8,6);lamp.translate(0,1.72,0);
  const float=new THREE.SphereGeometry(.17,8,6);
  return {body,band,cap,pole,flag,lamp,float};
})();
const buoyWhite=new THREE.MeshStandardMaterial({color:'#f3efe4',roughness:.6});const poleMat=new THREE.MeshStandardMaterial({color:'#9aa49e',roughness:.4,metalness:.4});
const portMat=new THREE.MeshStandardMaterial({color:'#d24a3c',roughness:.6}),stbdMat=new THREE.MeshStandardMaterial({color:'#3f9a66',roughness:.6});
class Buoy{
  group=new THREE.Group();lampMat=glowMat();flagMat=new THREE.MeshStandardMaterial({color:'#f4b23e',side:THREE.DoubleSide,roughness:.9,emissive:'#000000'});
  glow:THREE.Sprite;flag:THREE.Mesh;
  constructor(side:number){
    const g=this.group;const add=(geo:THREE.BufferGeometry,m:THREE.Material)=>{const x=new THREE.Mesh(geo,m);g.add(x);return x;};
    add(BUOY.body,buoyWhite);add(BUOY.band,side<0?portMat:stbdMat);add(BUOY.cap,side<0?portMat:stbdMat);add(BUOY.pole,poleMat);add(BUOY.lamp,this.lampMat);
    this.flag=add(BUOY.flag,this.flagMat);this.flag.scale.x=side<0?-1:1;
    this.glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:'#f4b23e',transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));this.glow.position.y=1.72;this.glow.scale.setScalar(1.7);g.add(this.glow);
  }
}
class BuoyGate{
  group=new THREE.Group();left=new Buoy(-1);right=new Buoy(1);floats:THREE.Mesh[]=[];floatMat=glowMat();
  constructor(){this.group.add(this.left.group,this.right.group);for(let i=0;i<9;i++){const f=new THREE.Mesh(BUOY.float,this.floatMat);this.floats.push(f);this.group.add(f);}this.group.visible=false;}
  show(x:number,z:number,heading:number,r:number,state:GateState,finish:boolean,t:number,alpha=1){
    const g=this.group;g.visible=alpha>.01;if(!g.visible)return;
    const rx=Math.cos(heading),rz=Math.sin(heading),col=finish&&state==='next'?COLORS.finish:COLORS[state],n=environment.night;
    g.position.set(0,0,0);
    for(const [b,s] of [[this.left,-1],[this.right,1]] as const){const bx=x+rx*r*s,bz=z+rz*r*s,y=waveHeight(bx,bz,t)*.8;
      b.group.position.set(bx,y-.2,bz);b.group.rotation.set(Math.sin(t*1.3+bx)*.06,-heading,Math.cos(t*1.1+bz)*.06);
      b.lampMat.color.copy(col);b.lampMat.opacity=alpha*(state==='idle'?.5:.95);
      (b.glow.material as THREE.SpriteMaterial).color.copy(col);// Soft: up close a bright additive glow blooms into a white pool on the water.
      (b.glow.material as THREE.SpriteMaterial).opacity=alpha*(state==='next'||state==='missed'?.22+n*.33:state==='idle'?.06+n*.2:.05+n*.12);
      // Chequered (start, finish) or plain (a gate): only swapping the map needs a new shader, so only then.
      const checker=finish||state==='idle',map=checker?flagTexture():null;if(b.flagMat.map!==map){b.flagMat.map=map;b.flagMat.needsUpdate=true;}
      if(checker)b.flagMat.color.setRGB(1,1,1);else b.flagMat.color.copy(col);b.flagMat.emissive.copy(col);b.flagMat.emissiveIntensity=checker?0:.25+n*.6;
      b.flag.rotation.y=Math.sin(t*3+bx)*.25;b.group.scale.setScalar(state==='passed'?1+(1-alpha)*.2:1);}
    // A line of floats marks where to pass (only on the gate to aim for).
    const line=state==='next'||state==='missed';this.floatMat.color.copy(col);this.floatMat.opacity=alpha*.9;
    this.floats.forEach((f,i)=>{f.visible=line;if(!line)return;const u=(i+1)/(this.floats.length+1)*2-1,fx=x+rx*r*u,fz=z+rz*r*u;f.position.set(fx,waveHeight(fx,fz,t)*.8+.05,fz);});
  }
  hide(){this.group.visible=false;}
}

/* -------------------------------------------------------- timing boards */
function boardTexture(hub:typeof HUBS[number]){
  const c=document.createElement('canvas');c.width=512;c.height=320;const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const draw=()=>{const x=c.getContext('2d')!,races=save.get().races,list=COURSES.filter(k=>k.hub===hub.id);
    x.fillStyle='#21403a';x.fillRect(0,0,512,320);x.fillStyle='#2c524a';x.fillRect(0,0,512,74);
    x.fillStyle='#f4b23e';x.font='600 15px Roboto, system-ui, sans-serif';x.fillText(hub.kind.toUpperCase(),26,30);
    x.fillStyle='#f5f1e2';x.font='500 30px Roboto, system-ui, sans-serif';x.fillText(hub.name,26,62);
    x.font='400 13px Roboto, system-ui, sans-serif';x.fillStyle='#9fbcb1';x.fillText('BEST',420,104);
    list.forEach((k,i)=>{const y=136+i*54,best=races.pb[k.id]?.t??races.open[k.id]?.t;
      x.fillStyle=DIFF_COLOR[k.difficulty];x.beginPath();x.arc(36,y-8,6,0,Math.PI*2);x.fill();
      x.fillStyle='#f5f1e2';x.font='500 22px Roboto, system-ui, sans-serif';x.fillText(k.name,54,y);
      x.fillStyle='#9fbcb1';x.font='400 13px Roboto, system-ui, sans-serif';x.fillText(`${k.vehicle==='plane'?'AIR':'BOAT'} · ${k.type==='circuit'?`${k.laps} LAPS`:'SPRINT'} · ${DIFFICULTY[k.difficulty as keyof typeof DIFFICULTY].toUpperCase()}`,54,y+20);
      x.fillStyle=best?'#f4b23e':'#6f8c84';x.font='500 22px Roboto Mono, ui-monospace, monospace';x.fillText(best?formatTime(best):'--:--.---',360,y);});
    x.fillStyle='#9fbcb1';x.font='400 13px Roboto, system-ui, sans-serif';x.fillText('Press E to race',26,306);tex.needsUpdate=true;};
  draw();return {tex,draw};
}
function TimingBoard({hub}:{hub:typeof HUBS[number]}){
  const {tex,draw}=useMemo(()=>boardTexture(hub),[hub]);
  useEffect(()=>{let last=JSON.stringify([save.get().races.pb,save.get().races.open]);return save.subscribe(s=>{const now=JSON.stringify([s.races.pb,s.races.open]);if(now!==last){last=now;draw();}});},[draw]);
  const face=useMemo(()=>new THREE.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:'#ffffff',emissiveIntensity:.15,roughness:.8}),[tex]);
  useFrame(()=>{face.emissiveIntensity=.12+environment.night*.75;});
  const {x,z,ry}=hub.board,y=terrainHeight(x,z);
  return <group position={[x,y,z]} rotation-y={ry}>
    {[-1.55,1.55].map(s=><mesh key={s} position={[s,1.35,0]} castShadow><cylinderGeometry args={[.08,.09,2.7,8]}/><meshStandardMaterial color="#2d4843" roughness={.5}/></mesh>)}
    <mesh position={[0,2.05,-.04]} castShadow><boxGeometry args={[3.3,1.95,.1]}/><meshStandardMaterial color="#2d4843" roughness={.6}/></mesh>
    <mesh position={[0,2.05,.015]} material={face}><planeGeometry args={[3.1,1.94*.94]}/></mesh>
    <mesh position={[0,3.12,0]}><boxGeometry args={[3.5,.12,.4]}/><meshStandardMaterial color="#e0804f" roughness={.6}/></mesh>
    <mesh position={[1.55,3.55,0]}><cylinderGeometry args={[.025,.025,.9,5]}/><meshStandardMaterial color="#9aa49e"/></mesh>
    <mesh position={[1.8,3.82,0]}><planeGeometry args={[.5,.32]}/><meshStandardMaterial map={flagTexture()} side={THREE.DoubleSide}/></mesh>
  </group>;
}

/* ------------------------------------------------------------------ ghost */
const ghostMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{color:{value:new THREE.Color('#dff6ff')},opacity:{value:.42}},
  vertexShader:'varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}',
  // Rim-lit and see-through; both vectors are guarded so a degenerate one can never produce NaN (it would smear through bloom).
  fragmentShader:'uniform vec3 color;uniform float opacity;varying vec3 vN;varying vec3 vV;void main(){vec3 n=vN/max(length(vN),1e-4);vec3 v=vV/max(length(vV),1e-4);float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.);gl_FragColor=vec4(color*(.75+rim*.6),opacity*(.32+rim*.68));}'});
/** Swap every material under a group for the ghost look; hide lights, sprites and the wake. */
function ghostify(root:THREE.Object3D){root.traverse(o=>{if((o as THREE.Sprite).isSprite){o.visible=false;return;}const m=o as THREE.Mesh;if(!m.isMesh)return;
  const mat=m.material as THREE.MeshBasicMaterial;if(mat&&('map' in mat)&&mat.map&&!(mat as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial){m.visible=false;return;}m.material=ghostMaterial;m.castShadow=false;m.receiveShadow=false;m.renderOrder=3;});}
function Ghost(){
  const plane=useRef<THREE.Group>(null!),boatWrap=useRef<THREE.Group>(null!),flight=useRef({...INITIAL,throttle:.8,speed:34});
  const boat=useMemo<PlayerBoat>(()=>({...createBoat('ghost',0,0,0),color:'#dff6ff',dock:null,side:1,driven:true,home:'',dip:0,from:null,fromSide:1}),[]);
  const prev=useMemo(()=>({x:0,z:0,ok:false}),[]);
  const tag=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{ghostify(plane.current);ghostify(boatWrap.current);
    const host=document.getElementById('race-tags');if(!host)return;const el=document.createElement('div');el.className='race-ghost-tag';el.textContent='PB GHOST';el.style.visibility='hidden';host.append(el);tag.current=el;
    // Re-apply once the models have mounted their children.
    const t=setTimeout(()=>{ghostify(plane.current);ghostify(boatWrap.current);},50);return()=>{clearTimeout(t);el.remove();};},[]);
  useFrame(({camera,size},dt)=>{
    const g=race.ghostPose,c=race.course,show=!!g&&!!c&&(race.phase==='countdown'||race.phase==='racing'||race.phase==='finished');
    plane.current.visible=show&&c!.vehicle==='plane';boatWrap.current.visible=show&&c!.vehicle==='boat';
    const el=tag.current;if(!show||!g){if(el&&el.style.visibility!=='hidden')el.style.visibility='hidden';prev.ok=false;return;}
    if(c!.vehicle==='plane'){plane.current.position.set(g.x,planeVisualY(g.y),g.z);plane.current.rotation.set(g.p,-g.h,g.r,'YXZ');}
    else{const sp=prev.ok?Math.hypot(g.x-prev.x,g.z-prev.z)/Math.max(dt,1e-3):0;Object.assign(boat,{x:g.x,z:g.z,heading:g.h,speed:g.done?0:Math.min(30,sp),steer:g.r});}
    prev.x=g.x;prev.z=g.z;prev.ok=true;
    // Fade the ghost when the camera is right on top of it, so it never hides the course.
    const cam=camera.position,dist=Math.hypot(g.x-cam.x,g.y-cam.y,g.z-cam.z);ghostMaterial.uniforms.opacity.value=THREE.MathUtils.clamp((dist-6)/14,.15,1)*.42*(g.done?.5:1);
    if(el){const v=new THREE.Vector3(g.x,(c!.vehicle==='plane'?planeVisualY(g.y):0)+3,g.z).project(camera);const vis=v.z>-1&&v.z<1&&Math.abs(v.x)<1.05&&Math.abs(v.y)<1.05&&dist<500;
      el.style.visibility=vis?'visible':'hidden';if(vis)el.style.transform=`translate3d(${((v.x*.5+.5)*size.width).toFixed(1)}px,${((-v.y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-100%)`;}
  },VISUAL+.02);
  return <>
    <group ref={plane} visible={false}><Aircraft flying remote accent="#dff6ff" flightRef={flight}/></group>
    <group ref={boatWrap} visible={false}><Runabout boat={boat} index={-1} source={()=>boat}/></group>
  </>;
}

/* ---------------------------------------------------------- start markers */
/** Each course's start, always in the world: a quiet ring in the air, a pair of chequered buoys on the water. */
function StartMarkers(){
  // One memo for the pool and its root (StrictMode runs memos twice; two memos would re-parent the pool onto the copy it throws away).
  const {items,root}=useMemo(()=>{const items=COURSES.map(c=>({c,ring:c.vehicle==='plane'?new Ring():null,buoys:c.vehicle==='boat'?new BuoyGate():null}));
    const root=new THREE.Group();for(const i of items)root.add((i.ring??i.buoys)!.group);return {items,root};},[]);
  useFrame(({clock})=>{const t=clock.elapsedTime,racing=race.course&&(race.phase==='countdown'||race.phase==='racing'||race.phase==='finished')?race.course.id:null;
    for(const {c,ring,buoys} of items){const s=c.start,hide=racing===c.id;
      if(ring){if(hide)ring.hide();else ring.show(s.x,s.y,s.z,s.heading,s.r,'idle',true,t);}
      if(buoys){if(hide)buoys.hide();else buoys.show(s.x,s.z,s.heading,s.r,'idle',true,t);}}},VISUAL);
  return <primitive object={root}/>;
}

/* ----------------------------------------------------------------- gates */
const POOL=4;
function Gates(){
  const {rings,buoys,root}=useMemo(()=>{const rings=Array.from({length:POOL+1},()=>new Ring()),buoys=Array.from({length:POOL+1},()=>new BuoyGate()),root=new THREE.Group();
    rings.forEach(r=>root.add(r.group));buoys.forEach(b=>root.add(b.group));return {rings,buoys,root};},[]);
  const passed=useRef<{k:number;at:number;course:string}|null>(null);
  const marker=useRef<{el:HTMLDivElement;dist:HTMLElement;label:HTMLElement;vis:boolean}|null>(null);
  const labels=useRef<HTMLDivElement|null>(null);
  const v=useMemo(()=>new THREE.Vector3(),[]);
  useEffect(()=>{const host=document.getElementById('race-tags');if(!host)return;
    const el=document.createElement('div');el.className='race-target';el.style.visibility='hidden';el.innerHTML='<i></i><span><b></b><small></small></span>';host.append(el);
    marker.current={el,dist:el.querySelector('small')!,label:el.querySelector('b')!,vis:false};
    const lab=document.createElement('div');lab.className='race-label';lab.style.visibility='hidden';host.append(lab);labels.current=lab;
    return()=>{el.remove();lab.remove();};},[]);
  useFrame(({clock,camera,size})=>{
    const t=clock.elapsedTime,p=race.phase;
    // Which course to draw: the one being raced, the one selected in the menu, or the one being watched.
    const watched=p==='spectating'&&race.watching!==null?race.lobbies.get(race.watching):null;
    const live=race.course&&(p==='countdown'||p==='racing'||p==='finished');
    const c:Course|null=live?race.course:p==='menu'&&race.menu?courseById(race.menu.course):watched?courseById(watched.course):p==='queueing'?race.course:null;
    rings.forEach(r=>r.hide());buoys.forEach(b=>b.hide());
    const m=marker.current;
    if(!c){if(m?.vis){m.el.style.visibility='hidden';m.vis=false;}startLabel(camera,size);return;}
    if(labels.current&&labels.current.style.visibility!=='hidden')labels.current.style.visibility='hidden';
    const plane=c.vehicle==='plane',draw=(slot:number,g:{x:number;y:number;z:number;heading:number;r:number;finish?:boolean},state:GateState,finish:boolean,alpha=1)=>{
      if(plane)rings[slot].show(g.x,g.y,g.z,g.heading,g.r,state,finish,t,alpha);else buoys[slot].show(g.x,g.z,g.heading,g.r,state,finish,t,alpha);};
    const run=live?race.run:null,k=run?run.k:0,total=c.total,finalLap=(kk:number)=>Math.floor(kk/c.lap.length)===c.laps-1;
    if(!run||p!=='racing'&&p!=='countdown'){
      // Preview (menu, lobby, watching, or the moment after the finish): the whole lap, quietly.
      if(p!=='finished')c.lap.slice(0,POOL+1).forEach((g:Course['lap'][number],i:number)=>draw(i,g,i===0?'next':'upcoming',!!g.finish&&c.laps===1));
      else if(passed.current&&passed.current.course===c.id){const a=1-(performance.now()-passed.current.at)/700;if(a>0){const {gate}=gateAt(c,passed.current.k);draw(0,gate,'passed',true,a);}}
      if(m?.vis){m.el.style.visibility='hidden';m.vis=false;}
      return;
    }
    // Racing: the next gate bright, the two after it faint, the one just passed flashing away.
    if(run.k>0&&(passed.current?.k!==run.k-1||passed.current.course!==c.id))passed.current={k:run.k-1,at:performance.now(),course:c.id};
    for(let j=0;j<3&&k+j<total;j++){const {gate}=gateAt(c,k+j);draw(j,gate,j===0?(run.missed!==null?'missed':'next'):'upcoming',!!gate.finish&&finalLap(k+j),j===2?.55:1);}
    if(passed.current&&passed.current.course===c.id){const a=1-(performance.now()-passed.current.at)/700;if(a>0){const {gate}=gateAt(c,passed.current.k);draw(POOL,gate,'passed',!!gate.finish&&finalLap(passed.current.k),a);}}
    // The next-gate marker over the 3D view, clamped to the screen edge (with an arrow) when it's off screen.
    if(m){const {gate}=gateAt(c,k);v.set(gate.x,plane?gate.y:2.2,gate.z).project(camera);
      const behind=v.z>1;let x=v.x,y=v.y;if(behind){x=-x;y=-y;}
      const off=behind||Math.abs(x)>.92||Math.abs(y)>.86;if(off){const s=Math.max(Math.abs(x)/.9,Math.abs(y)/.82,1e-6);x/=s;y/=s;}
      const a=race.actorDistance(gate),missed=run.missed!==null;
      m.el.className=`race-target${off?' off':''}${missed?' missed':''}${gate.finish&&finalLap(k)?' finish':''}`;
      m.label.textContent=missed?'RETURN TO GATE':gate.finish&&finalLap(k)?'FINISH':`GATE ${k%c.lap.length+1}`;m.dist.textContent=`${Math.round(a)} m`;
      const px=(x*.5+.5)*size.width,py=(-y*.5+.5)*size.height;m.el.style.transform=`translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%)`;
      (m.el.firstChild as HTMLElement).style.transform=off?`rotate(${Math.atan2(-y,x)}rad)`:'';
      if(!m.vis){m.el.style.visibility='visible';m.vis=true;}}
  },VISUAL);
  /** Not racing: name the nearest course start (or timing board) when it's close enough to matter. */
  const startLabel=(camera:THREE.Camera,size:{width:number;height:number})=>{
    const el=labels.current;if(!el)return;const a=travel.mode==='onFoot'?travel.walker:travel.mode==='boating'?activeBoat():null,s=race.flightPos();const pos=a??s;
    let best:{x:number;y:number;z:number;text:string;sub:string}|null=null,bestD=Infinity;
    for(const c of COURSES){const d=Math.hypot(c.start.x-pos.x,c.start.z-pos.z),range=c.vehicle==='plane'?(travel.mode==='flying'?320:0):(travel.mode==='boating'?140:0);
      if(d<range&&d<bestD){bestD=d;best={x:c.start.x,y:c.start.y+(c.vehicle==='plane'?c.start.r+2:3.4),z:c.start.z,text:c.name,sub:`${c.vehicle==='plane'?'Air race':'Boat race'} · ${DIFFICULTY[c.difficulty as keyof typeof DIFFICULTY]}`};}}
    for(const h of HUBS){const d=Math.hypot(h.board.x-pos.x,h.board.z-pos.z);if(travel.mode==='onFoot'&&d<45&&d<bestD){bestD=d;best={x:h.board.x,y:terrainHeight(h.board.x,h.board.z)+4,z:h.board.z,text:h.kind,sub:h.name};}}
    if(!best||race.phase==='menu'){if(el.style.visibility!=='hidden')el.style.visibility='hidden';return;}
    v.set(best.x,best.y,best.z).project(camera);const vis=v.z>-1&&v.z<1&&Math.abs(v.x)<.95&&Math.abs(v.y)<.9;
    el.style.visibility=vis?'visible':'hidden';if(!vis)return;
    const html=`<b>${best.text}</b><small>${best.sub}</small>`;if(el.innerHTML!==html)el.innerHTML=html;
    el.style.transform=`translate3d(${((v.x*.5+.5)*size.width).toFixed(1)}px,${((-v.y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-100%)`;
  };
  return <primitive object={root}/>;
}

/** ?debug&gates: every gate of every course with its id and size, for authoring. */
function DebugGates(){
  const g=useMemo(()=>{const root=new THREE.Group();const mat=new THREE.MeshBasicMaterial({color:'#ff3b6b',wireframe:true,fog:false});
    for(const c of COURSES)for(const gate of c.lap){const m=new THREE.Mesh(c.vehicle==='plane'?new THREE.TorusGeometry(gate.r,.15,4,24):new THREE.BoxGeometry(gate.r*2,3,.3),mat);
      m.position.set(gate.x,c.vehicle==='plane'?gate.y:1.5,gate.z);m.rotation.y=-gate.heading;root.add(m);}return root;},[]);
  useEffect(()=>{const host=document.getElementById('race-tags');if(!host)return;const els:HTMLDivElement[]=[];
    for(const c of COURSES)c.lap.forEach((gate:Course['lap'][number])=>{const el=document.createElement('div');el.className='race-debug-id';el.textContent=`${c.id}:${gate.i}`;el.dataset.x=String(gate.x);el.dataset.y=String(c.vehicle==='plane'?gate.y:3);el.dataset.z=String(gate.z);host.append(el);els.push(el);});
    return()=>els.forEach(e=>e.remove());},[]);
  const v=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera,size})=>{for(const el of document.querySelectorAll<HTMLElement>('.race-debug-id')){v.set(+el.dataset.x!,+el.dataset.y!,+el.dataset.z!).project(camera);
    const vis=v.z>-1&&v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1;el.style.visibility=vis?'visible':'hidden';if(vis)el.style.transform=`translate3d(${((v.x*.5+.5)*size.width).toFixed(0)}px,${((-v.y*.5+.5)*size.height).toFixed(0)}px,0)`;}});
  return <primitive object={g}/>;
}
const SHOW_GATES=DEBUG&&typeof location!=='undefined'&&new URLSearchParams(location.search).has('gates');

export function RaceWorld(){
  return <>{HUBS.map(h=><TimingBoard key={h.id} hub={h}/>)}<StartMarkers/><Gates/><Ghost/>{SHOW_GATES&&<DebugGates/>}</>;
}
