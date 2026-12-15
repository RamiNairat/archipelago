// Other explorers: their aircraft, their pilot on foot, their runabout, and a callsign tag over each.
// Everything is driven from net.sample() (poses ~150 ms in the past, interpolated), so nothing here
// re-renders through React except when someone joins, leaves or switches boats.
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {net,type Remote} from './net';
import {Aircraft} from '../aircraft/Aircraft';
import {INITIAL} from '../aircraft/flight';
import {PilotFigure,Runabout,SEAT,VISUAL} from '../traversal/Actors';
import type {PlayerBoat} from '../traversal/traversal';
import {createBoat} from '../traversal/boat';
import {boatSpawns} from '../traversal/zones';
import {stylizeTree} from '../world/shading';
import {CARGO,CARGO_KINDS} from '../missions/defs.js';
import {MISSION_CAST} from '../live/islanders.js';
/** Someone's mission cargo and passenger, as the pose says (k: cargo kind 1..7, q: passenger 1..3). */
const PAX_JACKET=MISSION_CAST.filter(n=>n.role==='passenger').map(n=>n.look.shirt);

/** Remote state is refreshed just before the visual systems (VISUAL) read it. */
const SYNC=VISUAL-.05;
// How far away a callsign tag stays readable, per mode (metres from the camera).
const TAG_RANGE={plane:900,foot:140,boat:420} as const;
const TAG_LIFT={plane:2.8,foot:2.35,boat:3.1} as const;

export function Remotes(){
  // Re-render only when the set of players changes (count/status is encoded in the snapshot).
  useSyncExternalStore(net.subscribe,net.snapshot,net.snapshot);
  useFrame(()=>{net.sample();},SYNC-.01);
  return <>{[...net.remotes.values()].map(r=><RemotePlayer key={r.id} r={r}/>)}</>;
}

function RemotePlayer({r}:{r:Remote}){
  const crate=useRef<THREE.Mesh>(null!),crateMat=useMemo(()=>new THREE.MeshStandardMaterial({color:'#c89a62',roughness:.85}),[]),rider=useRef<THREE.Group>(null!),[riderColor,setRiderColor]=useState(0);
  const plane=useRef<THREE.Group>(null!),parked=useRef<THREE.Group>(null!),foot=useRef<THREE.Group>(null!),boatWrap=useRef<THREE.Group>(null!),helm=useRef<THREE.Group>(null!);
  const flight=useRef({...INITIAL,throttle:.6}),parkedFlight=useRef({...INITIAL,throttle:0,speed:0});
  const [boatIndex,setBoatIndex]=useState(0);
  const boat=useMemo<PlayerBoat>(()=>({...createBoat(`remote-${r.id}`,0,0,0),color:boatSpawns[boatIndex]?.color??'#e0573f',dock:null,side:1,driven:true,home:'',dip:0,from:null,fromSide:1}),[r.id,boatIndex]);
  const gait=useMemo(()=>({phase:0,speed:0,air:0,seated:0}),[]);
  const prev=useMemo(()=>({h:0,r:0,p:0,init:false}),[]);
  const tag=useRef<{el:HTMLDivElement;vis:boolean}|null>(null);
  const tmp=useMemo(()=>new THREE.Vector3(),[]);
  const root=useRef<THREE.Group>(null!);
  // Give a newcomer the world's stylised lighting before its first frame (not up to a second later).
  useLayoutEffect(()=>{stylizeTree(root.current);},[boatIndex]);
  // The callsign tag is a plain DOM element over the canvas (crisp text, no texture per player).
  useEffect(()=>{const host=document.getElementById('net-tags');if(!host)return;
    const el=document.createElement('div');el.className='net-tag';el.style.visibility='hidden';
    const dot=document.createElement('i');dot.style.background=r.color;el.append(dot,document.createTextNode(r.callsign));host.append(el);tag.current={el,vis:false};
    return()=>{el.remove();tag.current=null;};},[r.callsign,r.color]);
  useFrame(({camera,size},dtRaw)=>{
    const dt=Math.min(dtRaw,.05),s=r.shown,m=s?.m;
    plane.current.visible=m==='plane';foot.current.visible=m==='foot';boatWrap.current.visible=m==='boat';
    parked.current.visible=!!s&&m!=='plane'&&s.px!==undefined;
    if(!s){if(tag.current?.vis){tag.current.el.style.visibility='hidden';tag.current.vis=false;}return;}
    if(!prev.init){prev.h=s.h;prev.r=s.r;prev.p=s.p;prev.init=true;}
    const dh=Math.atan2(Math.sin(s.h-prev.h),Math.cos(s.h-prev.h))/Math.max(dt,1e-3);
    if(m==='plane'){
      plane.current.position.set(s.x,s.y,s.z);plane.current.rotation.set(s.p,-s.h,s.r,'YXZ');
      // Control surfaces follow how fast the bank and pitch are changing; the prop follows airspeed.
      const f=flight.current,k=1-Math.exp(-dt*6);f.speed=s.v;
      // Their throttle travels in the pose (16 steps) so the prop idles, taxis and runs up like theirs; older clients: estimate from speed.
      const thr=s.s!==undefined?s.s/15:s.v<1?.05:THREE.MathUtils.clamp((s.v-12)/38,.2,1);f.throttle+=(Math.max(.02,thr)-f.throttle)*k;
      f.rollRate+=(((s.r-prev.r)/Math.max(dt,1e-3))-f.rollRate)*k;f.pitchRate+=(((s.p-prev.p)/Math.max(dt,1e-3))-f.pitchRate)*k;
    }else if(s.px!==undefined){parked.current.position.set(s.px,s.py??0,s.pz??0);parked.current.rotation.set(0,-(s.ph??0),0,'YXZ');}
    if(m==='foot'){
      foot.current.position.set(s.x,s.y,s.z);foot.current.rotation.set(0,-s.h,0);
      gait.speed=s.v;gait.air=THREE.MathUtils.clamp(s.p,0,1);gait.seated=0;gait.phase+=s.v*dt*Math.PI/(1.45+Math.max(0,s.v-4.8)*.14);
    }
    if(m==='boat'){
      const idx=Math.round(s.s??0);if(idx!==boatIndex&&idx>=0&&idx<boatSpawns.length)setBoatIndex(idx);
      boat.x=s.x;boat.z=s.z;boat.heading=s.h;boat.speed=s.v;boat.steer=THREE.MathUtils.clamp(s.r,-1,1);boat.yawRate=dh;
      gait.speed=0;gait.air=0;gait.seated=1;
    }
    prev.h=s.h;prev.r=s.r;prev.p=s.p;
    // Their cargo (in their arms, on the aircraft, on the deck) and a passenger on the rear bench.
    const k=s.k??0,q=s.q??0,c=crate.current;c.visible=k>0;
    if(k>0){const kind=CARGO[CARGO_KINDS[k-1]]??CARGO.box,[w,h,d]=kind.size;crateMat.color.set(kind.color);c.scale.set(w*.75,h*.75,d*.75);
      if(m==='foot'){const fx=Math.sin(s.h),fz=-Math.cos(s.h);c.position.set(s.x+fx*.42,s.y+.86+h*.37,s.z+fz*.42);c.rotation.set(0,-s.h,0);}
      else if(m==='boat'){const fx=Math.sin(s.h),fz=-Math.cos(s.h),rx=Math.cos(s.h),rz=Math.sin(s.h);c.position.set(s.x-fx*1.45-rx*.25,.95,s.z-fz*1.45-rz*.25);c.rotation.set(0,-s.h,0);}
      else{const fx=Math.sin(s.h),fz=-Math.cos(s.h);c.position.set(s.x-fx*1.1,s.y+.75,s.z-fz*1.1);c.rotation.set(s.p,-s.h,s.r,'YXZ');}}
    rider.current.visible=m==='boat'&&q>0;if(q>0&&q-1!==riderColor)setRiderColor(q-1);
    // Tag: above the plane, the pilot's head, or the helm; hidden behind the camera or when far away.
    const t=tag.current;if(!t)return;
    tmp.set(s.x,(m==='boat'?0:s.y)+TAG_LIFT[s.m],s.z);const dist=tmp.distanceTo(camera.position);tmp.project(camera);
    const vis=tmp.z>-1&&tmp.z<1&&Math.abs(tmp.x)<1.05&&Math.abs(tmp.y)<1.05&&dist<TAG_RANGE[s.m];
    if(vis!==t.vis){t.el.style.visibility=vis?'visible':'hidden';t.vis=vis;}
    if(vis){t.el.style.transform=`translate3d(${((tmp.x*.5+.5)*size.width).toFixed(1)}px,${((-tmp.y*.5+.5)*size.height).toFixed(1)}px,0) translate(-50%,-100%)`;
      t.el.style.opacity=String(THREE.MathUtils.clamp(1.25-dist/TAG_RANGE[s.m],.35,1).toFixed(2));}
  },SYNC);
  const pose=()=>gait;
  return <group ref={root}>
    <mesh ref={crate} material={crateMat} visible={false} castShadow><boxGeometry/></mesh>
    <group ref={plane} visible={false}><Aircraft flying remote accent={r.color} flightRef={flight}/></group>
    <group ref={parked} visible={false}><Aircraft flying={false} remote accent={r.color} flightRef={parkedFlight}/></group>
    <group ref={foot} visible={false}><PilotFigure poseRef={pose} jacket={r.color}/>
      <mesh rotation-x={-Math.PI/2} position={[0,.03,0]} renderOrder={1}><circleGeometry args={[.42,16]}/><meshBasicMaterial color="#1c2e28" transparent opacity={.28} depthWrite={false}/></mesh></group>
    <group ref={boatWrap} visible={false}><Runabout key={boatIndex} boat={boat} index={-1} source={()=>boat}>
      <group ref={helm} position={SEAT.toArray()}><PilotFigure poseRef={pose} jacket={r.color}/></group>
      <group ref={rider} position={[0,.45,2.25]} visible={false}><PilotFigure key={riderColor} poseRef={pose} jacket={PAX_JACKET[riderColor]??'#4f6f52'}/></group>
    </Runabout></group>
  </group>;
}
