// What the shared world events look like. Every pose comes from the event itself (live/eventPoses.ts), so all
// players see the same cargo plane in the same place and the same whale breathe at the same moment.
// Nothing here is mounted or unmounted mid-flight: meshes just turn visible, so no shader compiles mid-game.
import {useMemo,useRef,memo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {live} from './world';
import {weather} from './weather';
import {cargoPose,whalePose,envelope} from './eventPoses';
import {environment} from '../world/environment';
import {styleUniforms} from '../world/shading';
import {mergeSimple,extrudeTop,glowTexture} from '../world/Life';
import {buildings} from '../world/layout';
import {DEBUG} from '../config';

// Same parameters as the gulls' material, so this reuses an already compiled program.
const flat=()=>new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.7,side:THREE.DoubleSide});
const part=(g:THREE.BufferGeometry,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);return g;};

/* ----------------------------------------------------------- cargo plane */
// A chunky four-engine high-wing freighter (about 40 m), crossing the whole map well above the islands.
function cargoGeometry(){
  const body='#ece8dc',belly='#9aa5a2',stripe='#c65a43',dark='#4f5a58',glass='#2f4a48';
  const parts:[THREE.BufferGeometry,string][]=[
    [part(new THREE.CylinderGeometry(2.6,2.6,26,12),0,0,0,Math.PI/2),body],
    [part(new THREE.CylinderGeometry(2.62,2.62,26,12,1,true,-Math.PI*.38,Math.PI*.76),0,0,0,Math.PI/2),belly],
    [part(new THREE.SphereGeometry(2.6,12,8,0,Math.PI*2,0,Math.PI/2),0,0,-13,-Math.PI/2),body],
    [part(new THREE.BoxGeometry(2.8,.7,1.2),0,1.2,-14.2,-.5),glass],
    [part(new THREE.CylinderGeometry(.7,2.6,12,12),0,.6,19,Math.PI/2-.12),body],
    [part(new THREE.BoxGeometry(5.3,.5,22),0,-.2,0),stripe],
    [part(new THREE.BoxGeometry(46,.55,5.6),0,2.5,-1.5),body],
    [part(new THREE.BoxGeometry(.5,7.5,5),0,6.4,22.5,-.35),body],
    [part(new THREE.BoxGeometry(.52,2.2,3.2),0,8.8,23.6,-.35),stripe],
    [part(new THREE.BoxGeometry(15,.4,3.6),0,9.8,24.8),body],
  ];
  for(const x of [-13,-6.8,6.8,13])parts.push([part(new THREE.CylinderGeometry(.85,.75,5.2,8),x,1.7,-3.6,Math.PI/2),dark]);
  return mergeSimple(parts.map(p=>p[0]),parts.map(p=>p[1]));
}
const ENGINES=[-13,-6.8,6.8,13];
function CargoPlane(){
  const group=useRef<THREE.Group>(null!),props=useRef<THREE.InstancedMesh>(null!);
  const red=useRef<THREE.SpriteMaterial>(null!),green=useRef<THREE.SpriteMaterial>(null!),strobe=useRef<THREE.SpriteMaterial>(null!);
  const {geo,prop,material}=useMemo(()=>{const b=new THREE.BoxGeometry(.35,4.6,.12);return {geo:cargoGeometry(),prop:mergeSimple([b,b.clone().rotateZ(Math.PI*2/3),b.clone().rotateZ(-Math.PI*2/3)],['#3b4442','#3b4442','#3b4442']),material:flat()};},[]);
  const o=useMemo(()=>new THREE.Object3D(),[]);
  useFrame(()=>{
    const e=live.event(),g=group.current;g.visible=e?.type==='cargo';if(!g.visible||!e)return;
    const p=cargoPose(e,e.elapsed);g.visible=p.visible;
    g.position.set(p.x,p.y,p.z);g.rotation.set(Math.sin(e.elapsed*.4)*.015,-p.heading,Math.sin(e.elapsed*.3)*.03,'YXZ');
    const t=environment.time;ENGINES.forEach((x,i)=>{o.position.set(x,1.7,-6.3);o.rotation.set(0,0,t*22+i);o.updateMatrix();props.current.setMatrixAt(i,o.matrix);});props.current.instanceMatrix.needsUpdate=true;
    const n=.35+environment.night*.65+weather.grey*.3,blink=(t*1.1)%1<.07?1:0;
    red.current.opacity=green.current.opacity=Math.min(1,n);strobe.current.opacity=blink*Math.min(1,n+.3);
  });
  const glow=glowTexture();
  return <group ref={group} visible={false}>
    <mesh geometry={geo} material={material}/>
    <instancedMesh ref={props} args={[prop,material,4]} frustumCulled={false}/>
    <sprite position={[-23,2.6,-1.5]} scale={[6,6,6]}><spriteMaterial ref={red} map={glow} color="#ff4a3a" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>
    <sprite position={[23,2.6,-1.5]} scale={[6,6,6]}><spriteMaterial ref={green} map={glow} color="#4aff8a" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>
    <sprite position={[0,10.4,25]} scale={[9,9,9]}><spriteMaterial ref={strobe} map={glow} color="#ffffff" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>
  </group>;
}

/* ------------------------------------------------------------------ whale */
// A humpback, about 15 m: dark back, pale throat and long pale flippers. The flukes hinge at the tail stock.
function whaleGeometry(){
  const back='#34434f',pale='#cfd6d3';
  const body=part(new THREE.IcosahedronGeometry(1,2),0,0,0);body.scale(2.3,1.8,7.4);
  const throat=part(new THREE.IcosahedronGeometry(1,1),0,0,0);throat.scale(2.05,1.1,5.6);throat.translate(0,-.75,-2.2);
  const head=part(new THREE.IcosahedronGeometry(1,1),0,0,0);head.scale(1.7,1.15,3.2);head.translate(0,-.15,-6.6);
  const stock=part(new THREE.CylinderGeometry(.45,1.6,6,8),0,.1,8.6,Math.PI/2);
  const dorsal=part(new THREE.ConeGeometry(.55,1.2,4),0,1.9,3.4,.5);
  const fin=(s:number)=>{const g=new THREE.BoxGeometry(5.2,.22,1.1);g.translate(s*2.6,0,0);g.rotateZ(s*-.35);g.rotateY(s*-.5);g.translate(s*1.9,-.8,-3.1);return g;};
  return mergeSimple([body,throat,head,stock,dorsal,fin(1),fin(-1)],[back,pale,back,back,back,pale,back]);
}
function flukeGeometry(){
  const g=extrudeTop([[0,.4],[1.6,1.1],[3.6,2.6],[3.3,1],[1.6,-.6],[.4,-.8],[0,-.3],[-.4,-.8],[-1.6,-.6],[-3.3,1],[-3.6,2.6],[-1.6,1.1]],.22,0);
  g.translate(0,-.11,0);return mergeSimple([g],['#34434f']);
}
function Whale(){
  const group=useRef<THREE.Group>(null!),fluke=useRef<THREE.Group>(null!),spout=useRef<THREE.Sprite>(null!),spoutMat=useRef<THREE.SpriteMaterial>(null!),foam=useRef<THREE.Mesh>(null!),foamMat=useRef<THREE.MeshBasicMaterial>(null!);
  const {body,tail,material}=useMemo(()=>({body:whaleGeometry(),tail:flukeGeometry(),material:flat()}),[]);
  useFrame(()=>{
    const e=live.event(),g=group.current;const on=e?.type==='whale';g.visible=on;foam.current.visible=on;if(!on||!e)return;
    const p=whalePose(e,e.elapsed);
    g.position.set(p.x,p.y,p.z);g.rotation.set(p.pitch,-p.heading,0,'YXZ');
    // Flukes beat slowly while swimming and lift as it dives.
    fluke.current.rotation.x=Math.sin(e.elapsed*1.3)*.22*(1-p.fluke)-p.fluke*.5;
    const blow=p.blow;spout.current.visible=blow>.01;spoutMat.current.opacity=blow*.8;spout.current.scale.set(2.5+blow*2,3+blow*6,1);spout.current.position.y=2.4+blow*3;
    const near=THREE.MathUtils.smoothstep(p.y,-3.2,.2);foam.current.position.set(p.x,.18,p.z);foamMat.current.opacity=near*.55;
    foam.current.scale.setScalar(14+near*6);
  });
  const glow=glowTexture();
  return <>
    <group ref={group} visible={false}>
      <mesh geometry={body} material={material}/>
      <group ref={fluke} position={[0,.1,11.4]}><mesh geometry={tail} material={material} position={[0,0,.3]} rotation-y={Math.PI}/></group>
      <sprite ref={spout} position={[0,2.4,-5.4]}><spriteMaterial ref={spoutMat} map={glow} color="#f4fbfa" transparent depthWrite={false}/></sprite>
    </group>
    <mesh ref={foam} rotation-x={-Math.PI/2} visible={false}><planeGeometry args={[1,1]}/><meshBasicMaterial ref={foamMat} map={glow} color="#ffffff" transparent depthWrite={false}/></mesh>
  </>;
}

/* ----------------------------------------------------------------- aurora */
// The curtains themselves live in the shared sky model (shading.ts), so the sky and the sea agree. This only
// sets how strong they are: night only, fading in and out, dimmed by cloud.
function Aurora(){
  const s=useMemo(()=>({k:0,hue:-1}),[]);
  useFrame((_,dt)=>{dt=Math.min(dt,.1);
    const e=live.event(),on=e?.type==='aurora'?envelope(e,25,35):0;
    const target=on*THREE.MathUtils.smoothstep(environment.night,.45,.95)*(1-weather.cloud*.75);
    s.k+=(target-s.k)*(1-Math.exp(-dt*.8));styleUniforms.uAurora.value=s.k<.002?0:s.k*.9;
    styleUniforms.uAuroraT.value+=dt;
    const hue=e?.type==='aurora'?e.p.hue??0:s.hue;
    if(hue!==s.hue&&hue>=0){s.hue=hue;styleUniforms.uAuroraA.value.setHSL(.36+hue*.1,1,.55);styleUniforms.uAuroraB.value.setHSL((.74+hue*.18)%1,.85,.6);}
  });
  return null;
}

export const Events=memo(function Events(){return <><CargoPlane/><Whale/><Aurora/></>;});

if(DEBUG&&typeof window!=='undefined')Object.assign(window,{__poses:{cargoPose,whalePose,lighthouse:buildings.find(b=>b.kind==='lighthouse')}});
