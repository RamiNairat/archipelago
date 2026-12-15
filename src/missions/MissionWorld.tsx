// What missions put in the world: a dispatch board at each hub (the jobs on offer, lit at night), a parcel or crate
// waiting wherever a job starts, the cargo you're carrying (in your arms, strapped behind the cockpit, or on the
// boat's deck), a cargo trolley and a stack of crates at the hubs, and the mission marker over the 3D view
// (a teal tag, distinct from race gates and portfolio markers). People are drawn by the islanders (live/Npcs.tsx).
import {useEffect,useMemo,useRef,useSyncExternalStore} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {MISSION_HUBS,PLACES,CARGO,TYPE_LABEL,JETTIES,TEMPLATES} from './defs.js';
import {missions} from './missions';
import {actors} from './actors';
import {race} from '../race/race';
import {travel,planeVisualY,activeBoat} from '../traversal/traversal';
import {boatGroups,VISUAL} from '../traversal/Actors';
import {environment} from '../world/environment';
import {terrainHeight} from '../world/layout';

/* ----------------------------------------------------------------- cargo */
const unit=new THREE.BoxGeometry(1,1,1);
/** A parcel: a coloured box with two darker straps (and a red band if it's fragile). */
function makeCargo(){
  const g=new THREE.Group(),body=new THREE.Mesh(unit,new THREE.MeshStandardMaterial({color:'#c89a62',roughness:.85}));body.castShadow=true;
  const strapMat=new THREE.MeshStandardMaterial({color:'#4a3a2c',roughness:.9}),bandMat=new THREE.MeshStandardMaterial({color:'#d24a3c',roughness:.7});
  const straps=[-.25,.25].map(x=>{const s=new THREE.Mesh(unit,strapMat);s.position.x=x;return s;}),band=new THREE.Mesh(unit,bandMat);
  g.add(body,...straps,band);g.visible=false;
  return {g,set(kind:string,fragile:boolean){const c=CARGO[kind]??CARGO.box,[w,h,d]=c.size;body.scale.set(w,h,d);body.position.y=h/2;(body.material as THREE.MeshStandardMaterial).color.set(c.color);
    straps.forEach(s=>{s.scale.set(.05,h+.01,d+.01);s.position.y=h/2;});band.visible=fragile;band.scale.set(w+.01,.07,d+.01);band.position.y=h*.62;}};
}
const fragileOf=(id:string|undefined)=>!!TEMPLATES.find(t=>t.id===id)?.tags?.includes('fragile');

/** Parcels waiting at the start of each job on offer (and the one you've accepted, until you pick it up). */
function WaitingCargo(){
  // One memo for the pool and its root (StrictMode runs memos twice; two would re-parent the pool onto the discarded copy).
  const {items,root}=useMemo(()=>{const items=Object.entries(PLACES).map(([key,p])=>{const c=makeCargo();c.g.position.set(p.x+.9,terrainHeight(p.x+.9,p.z-.6),p.z-.6);c.g.rotation.y=.4;return {key,c,kind:''};});
    const root=new THREE.Group();items.forEach(i=>root.add(i.c.g));return {items,root};},[]);
  useFrame(()=>{const t=missions.job(),m=missions.active;
    for(const it of items){const offer=missions.offerFrom(it.key,false),mine=t&&t.type!=='passenger'&&m?.stage===0&&t.from===it.key?t:null,job=mine??(offer&&offer.id!==t?.id?offer:null);
      it.c.g.visible=!!job;if(job&&it.kind!==job.id){it.kind=job.id;it.c.set(job.cargo!,fragileOf(job.id));}}},VISUAL);
  return <primitive object={root}/>;
}

/** The cargo in hand: it goes where you go (arms, aircraft, boat) and never needs juggling. */
function CarriedCargo({flightRef}:{flightRef:{current:{x:number;y:number;z:number;heading:number;pitch:number;bank:number;gear?:number}}}){
  const c=useMemo(makeCargo,[]),kind=useRef(''),v=useMemo(()=>({p:new THREE.Vector3(),q:new THREE.Quaternion(),e:new THREE.Euler(),m:new THREE.Matrix4(),o:new THREE.Object3D()}),[]);
  useFrame(()=>{
    const cargo=missions.cargo();c.g.visible=!!cargo;if(!cargo)return;
    if(kind.current!==cargo.kind+missions.active?.id){kind.current=cargo.kind+missions.active?.id;c.set(cargo.kind,fragileOf(missions.active?.id));}
    if(cargo.holder==='player'){const p=travel.pilot,fx=Math.sin(p.heading),fz=-Math.cos(p.heading);
      c.g.position.set(p.x+fx*.4,p.y+.92,p.z+fz*.4);c.g.rotation.set(0,-p.heading,0);c.g.scale.setScalar(.95);/* wider than the torso, so it shows from behind too */c.g.visible=p.visible;}
    else if(cargo.holder==='boat'){const g=travel.boat>=0?boatGroups[travel.boat]:null;if(!g){c.g.visible=false;return;}
      g.updateMatrixWorld();v.p.set(-.25,.68,1.45);g.localToWorld(v.p);g.getWorldQuaternion(v.q);c.g.position.copy(v.p);c.g.quaternion.copy(v.q);c.g.scale.setScalar(.9);}
    else{const s=flightRef.current;
      // Strapped to the top of the fuselage behind the canopy, in the aircraft's own frame (it banks and pitches with it).
      v.o.position.set(s.x,planeVisualY(s.y)+(s.gear??0),s.z);v.o.rotation.set(s.pitch+(s.gear??0)*.3,-s.heading,s.bank,'YXZ');v.o.updateMatrix();
      v.p.set(0,.62,1.15).applyMatrix4(v.o.matrix);c.g.position.copy(v.p);c.g.quaternion.copy(v.o.quaternion);c.g.scale.setScalar(.9);/* wider than the fin, so it reads from the chase camera */}
  },VISUAL+.01);
  return <primitive object={c.g}/>;
}

/* ------------------------------------------------------- dispatch boards */
function boardTexture(hub:typeof MISSION_HUBS[number]){
  const cv=document.createElement('canvas');cv.width=512;cv.height=384;const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const draw=()=>{const x=cv.getContext('2d')!;
    x.fillStyle='#b98a5c';x.fillRect(0,0,512,384);for(let i=0;i<220;i++){x.fillStyle=`rgba(${90+Math.random()*60|0},${60+Math.random()*40|0},30,.18)`;x.fillRect(Math.random()*512,Math.random()*384,3,3);}
    x.fillStyle='#284b3d';x.fillRect(0,0,512,62);x.fillStyle='#f5f1e2';x.font='600 14px Roboto, system-ui, sans-serif';x.fillText('JOBS',24,25);x.font='500 26px Roboto, system-ui, sans-serif';x.fillText(hub.name,24,52);
    const list=missions.offers;
    list.slice(0,4).forEach((t,i)=>{const y=82+i*72,rot=(i%2?.012:-.01);x.save();x.translate(28,y);x.rotate(rot);
      x.fillStyle='#f6f1e1';x.fillRect(0,0,456,60);x.fillStyle='#d24a3c';x.beginPath();x.arc(228,6,5,0,Math.PI*2);x.fill();
      x.fillStyle='#8a6a3f';x.font='600 11px Roboto, system-ui, sans-serif';x.fillText(TYPE_LABEL[t.type as keyof typeof TYPE_LABEL].toUpperCase(),14,22);
      x.fillStyle='#203e39';x.font='500 19px Roboto, system-ui, sans-serif';x.fillText(t.title.length>38?t.title.slice(0,37)+'…':t.title,14,46);x.restore();});
    if(!list.length){x.fillStyle='#f5f1e2';x.font='400 18px Roboto, system-ui, sans-serif';x.fillText('Nothing today. Check back soon.',28,110);}
    x.fillStyle='#284b3d';x.font='500 13px Roboto, system-ui, sans-serif';x.fillText('Press E for details',28,372);tex.needsUpdate=true;};
  draw();return {tex,draw};
}
function DispatchBoard({hub}:{hub:typeof MISSION_HUBS[number]}){
  const {tex,draw}=useMemo(()=>boardTexture(hub),[hub]);
  const ver=useSyncExternalStore(missions.subscribe,missions.snapshot,missions.snapshot);
  const offers=missions.offers.map(t=>t.id).join();useEffect(()=>{draw();},[offers,draw,ver]);
  const face=useMemo(()=>new THREE.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:'#ffffff',emissiveIntensity:.1,roughness:.9}),[tex]);
  useFrame(()=>{face.emissiveIntensity=.08+environment.night*.55;});
  const {x,z,ry}=hub.board,y=terrainHeight(x,z);
  return <group position={[x,y,z]} rotation-y={ry}>
    {[-1.3,1.3].map(s=><mesh key={s} position={[s,1.2,0]} castShadow><boxGeometry args={[.16,2.4,.16]}/><meshStandardMaterial color="#6e4b35" roughness={.8}/></mesh>)}
    <mesh position={[0,1.75,-.05]} castShadow><boxGeometry args={[2.75,2.1,.12]}/><meshStandardMaterial color="#6e4b35" roughness={.8}/></mesh>
    <mesh position={[0,1.75,.015]} material={face}><planeGeometry args={[2.55,1.9]}/></mesh>
    <mesh position={[0,2.95,.05]} rotation-x={.25}><boxGeometry args={[3,.1,.5]}/><meshStandardMaterial color="#284b3d" roughness={.6}/></mesh>
    {/* A lamp over the board for night work. */}
    <mesh position={[0,2.82,.32]}><sphereGeometry args={[.07,8,6]}/><meshBasicMaterial color="#ffe3a8"/></mesh>
  </group>;
}

/** A cargo trolley at the airport and a stack of crates at the marina: the hubs look like places where things get shipped. */
function HubProps(){
  const g=useMemo(()=>{const root=new THREE.Group(),wood=new THREE.MeshStandardMaterial({color:'#9a6b40',roughness:.85}),card=new THREE.MeshStandardMaterial({color:'#c89a62',roughness:.85}),
    metal=new THREE.MeshStandardMaterial({color:'#5a6a6e',roughness:.5,metalness:.3}),dark=new THREE.MeshStandardMaterial({color:'#2b2623',roughness:.8});
    const box=(m:THREE.Material,w:number,h:number,d:number,x:number,y:number,z:number,ry=0)=>{const b=new THREE.Mesh(unit,m);b.scale.set(w,h,d);b.position.set(x,y,z);b.rotation.y=ry;b.castShadow=true;b.receiveShadow=true;root.add(b);};
    // Airport: a flat trolley with a few parcels, by the courier's board.
    const ax=49,az=-1,ay=terrainHeight(ax,az);box(metal,1.6,.08,2.4,ax,ay+.42,az);box(metal,1.6,.5,.06,ax,ay+.7,az-1.2);
    for(const [dx,dz] of [[-.55,-.9],[.55,-.9],[-.55,.9],[.55,.9]]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.16,.16,.08,10),dark);w.rotation.z=Math.PI/2;w.position.set(ax+dx*1.05,ay+.16,az+dz);root.add(w);}
    box(card,.6,.45,.5,ax-.3,ay+.69,az-.5,.2);box(card,.5,.4,.45,ax+.35,ay+.66,az+.35,-.3);box(wood,.7,.5,.55,ax-.25,ay+.71,az+.55,.1);box(card,.4,.3,.35,ax-.3,ay+1.11,az-.5,.5);
    // Marina: crates stacked by the shed.
    const mx=-51,mz=79,my=terrainHeight(mx,mz);box(wood,.8,.6,.8,mx,my+.3,mz,.1);box(wood,.8,.6,.8,mx+.9,my+.3,mz+.2,-.15);box(wood,.7,.5,.7,mx+.4,my+.85,mz+.1,.4);box(card,.5,.4,.45,mx-.6,my+.2,mz+.8,.3);
    return root;},[]);
  return <primitive object={g}/>;
}

/* ------------------------------------------------- marker and labels (DOM) */
function Markers(){
  const v=useMemo(()=>new THREE.Vector3(),[]);const el=useRef<{target:HTMLDivElement;label:HTMLDivElement;vis:boolean;lvis:boolean}|null>(null);
  useEffect(()=>{const host=document.getElementById('race-tags');if(!host)return;
    const target=document.createElement('div');target.className='mission-target';target.style.visibility='hidden';target.innerHTML='<i></i><span><b></b><small></small></span>';
    const label=document.createElement('div');label.className='mission-label';label.style.visibility='hidden';host.append(target,label);el.current={target,label,vis:false,lvis:false};
    return()=>{target.remove();label.remove();};},[]);
  useFrame(({camera,size})=>{const E=el.current;if(!E)return;
    const me=travel.mode==='onFoot'?travel.walker:travel.mode==='boating'?activeBoat():null,f=race.flightPos(),pos=me??f;
    // Where the job in hand wants you next: on screen, or clamped to the edge with an arrow.
    const t=missions.target(),panel=!!missions.panel;
    if(t&&!panel){v.set(t.x,t.y,t.z).project(camera);const behind=v.z>1;let x=v.x,y=v.y;if(behind){x=-x;y=-y;}
      const off=behind||Math.abs(x)>.92||Math.abs(y)>.86;if(off){const s=Math.max(Math.abs(x)/.9,Math.abs(y)/.82,1e-6);x/=s;y/=s;}
      const d=Math.hypot(t.x-pos.x,t.z-pos.z);
      E.target.className=`mission-target${off?' off':''}`;(E.target.querySelector('b')!).textContent=t.label;(E.target.querySelector('small')!).textContent=d>950?`${(d/1000).toFixed(1)} km`:`${Math.round(d)} m`;
      E.target.style.transform=`translate3d(${((x*.5+.5)*size.width).toFixed(1)}px,${((-y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-50%)`;(E.target.firstChild as HTMLElement).style.transform=off?`rotate(${Math.atan2(-y,x)}rad)`:'';
      if(!E.vis){E.target.style.visibility='visible';E.vis=true;}}
    else if(E.vis){E.target.style.visibility='hidden';E.vis=false;}
    // Close by (and not racing): name the board, the passenger waiting for a ride, or the parcel waiting to go.
    let best:{x:number;y:number;z:number;html:string}|null=null,bestD=Infinity;
    if(!race.active&&!panel){
      const foot=travel.mode==='onFoot',boat=travel.mode==='boating';
      for(const h of MISSION_HUBS){const d=Math.hypot(h.board.x-pos.x,h.board.z-pos.z);if(foot&&d<45&&d<bestD){bestD=d;best={x:h.board.x,y:terrainHeight(h.board.x,h.board.z)+3.5,z:h.board.z,html:`<b>${h.name}</b><small>${missions.offers.length} job${missions.offers.length===1?'':'s'}</small>`};}}
      for(const tp of missions.offers){if(tp.type==='passenger'){const a=actors.get(tp.npc!);if(!a?.visible)continue;const d=Math.hypot(a.x-pos.x,a.z-pos.z);
          if((foot&&d<40||boat&&d<110)&&d<bestD){bestD=d;best={x:a.x,y:3.6,z:a.z,html:`<b>Needs a ride</b><small>${tp.giver} · to ${JETTIES[tp.to].name}</small>`};}}
        else{const p=PLACES[tp.from],d=Math.hypot(p.x-pos.x,p.z-pos.z);if(foot&&d<22&&d<bestD){bestD=d;best={x:p.x+.9,y:terrainHeight(p.x,p.z)+1.6,z:p.z-.6,html:`<b>${CARGO[tp.cargo!].name}</b><small>${tp.title}</small>`};}}}
    }
    if(best){v.set(best.x,best.y,best.z).project(camera);const vis=v.z>-1&&v.z<1&&Math.abs(v.x)<.95&&Math.abs(v.y)<.9;
      if(vis){if(E.label.innerHTML!==best.html)E.label.innerHTML=best.html;E.label.style.transform=`translate3d(${((v.x*.5+.5)*size.width).toFixed(1)}px,${((-v.y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-100%)`;}
      if(vis!==E.lvis){E.label.style.visibility=vis?'visible':'hidden';E.lvis=vis;}}
    else if(E.lvis){E.label.style.visibility='hidden';E.lvis=false;}
  },VISUAL+.02);
  return null;
}

export function MissionWorld({flightRef}:{flightRef:{current:{x:number;y:number;z:number;heading:number;pitch:number;bank:number;gear?:number}}}){
  return <>{MISSION_HUBS.map(h=><DispatchBoard key={h.id} hub={h}/>)}<HubProps/><WaitingCargo/><CarriedCargo flightRef={flightRef}/><Markers/></>;
}
