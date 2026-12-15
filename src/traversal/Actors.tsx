// Everything the traversal layer draws: the pilot (on foot and at the helm), the player's runabouts with
// nav lights and wakes, and the floating bottles only a boat can reach. All animation reads the traversal
// state directly each frame; nothing here re-renders through React.
import {memo,useMemo,useRef,type ReactNode} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {travel,type PlayerBoat} from './traversal';
import {docks} from './zones';
import {terrainHeight} from '../world/layout';
import {waveHeight,BOAT} from './boat';
import {environment} from '../world/environment';
import {weather} from '../live/weather';
import {secrets} from '../world/layout';
import {hull,extrudeTop,glowTexture,wakeTexture,mergeSimple} from '../world/Life';
import {ENV} from '../config';
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;

const std=(color:string,extra:THREE.MeshStandardMaterialParameters={})=>new THREE.MeshStandardMaterial({color,roughness:.75,...extra});

/* ------------------------------------------------------------------ pilot */
// A chunky low-poly aviator: leather cap and goggles, cream scarf, orange flight jacket (the aircraft's
// accent colour, readable at dusk), teal trousers, dark boots. Limbs are pivots for a procedural gait.
type Rig={root:THREE.Group;hips:THREE.Group;torso:THREE.Group;head:THREE.Group;scarf:THREE.Mesh;arms:THREE.Group[];elbows:THREE.Group[];legs:THREE.Group[];knees:THREE.Group[]};
function usePilotMaterials(){return useMemo(()=>({jacket:std('#dd7446',{roughness:.7}),collar:std('#6a4a36'),pants:std('#2f4a47'),boot:std('#2b2623'),skin:std('#e5b38f',{roughness:.6}),cap:std('#6e4b35',{roughness:.65}),
  goggle:std('#8fd0d6',{roughness:.12,metalness:.3}),metal:std('#b9b2a2',{metalness:.5,roughness:.35}),scarf:std('#f3ecd9',{roughness:.9}),belt:std('#3a2f28')}),[]);}
function limb(radius:number,length:number,mat:THREE.Material){const m=new THREE.Mesh(new THREE.CapsuleGeometry(radius,length,3,8),mat);m.position.y=-length/2-radius*.2;m.castShadow=true;return m;}
function buildPilot(M:ReturnType<typeof usePilotMaterials>):Rig{
  const root=new THREE.Group(),hips=new THREE.Group(),torso=new THREE.Group(),head=new THREE.Group();root.add(hips);hips.position.y=.94;hips.add(torso);
  const mesh=(g:THREE.BufferGeometry,m:THREE.Material,p:[number,number,number],parent:THREE.Object3D,s?:[number,number,number],r?:[number,number,number])=>{const x=new THREE.Mesh(g,m);x.position.set(...p);if(s)x.scale.set(...s);if(r)x.rotation.set(...r);x.castShadow=true;parent.add(x);return x;};
  mesh(new THREE.CapsuleGeometry(.2,.3,3,10),M.jacket,[0,.3,0],torso,[1.18,1,.82]);
  mesh(new THREE.CylinderGeometry(.215,.2,.08,10),M.belt,[0,.04,0],torso,[1.15,1,.82]);
  mesh(new THREE.BoxGeometry(.05,.34,.02),M.metal,[0,.3,-.17],torso); // jacket zip
  mesh(new THREE.CylinderGeometry(.16,.2,.1,10),M.collar,[0,.6,0],torso,[1.1,1,.9]);
  torso.add(head);head.position.y=.72;
  mesh(new THREE.SphereGeometry(.15,12,10),M.skin,[0,.08,0],head,[1,1.08,1]);
  mesh(new THREE.SphereGeometry(.162,12,8,0,Math.PI*2,0,Math.PI*.55),M.cap,[0,.1,.01],head);
  for(const s of [-1,1])mesh(new THREE.BoxGeometry(.05,.14,.1),M.cap,[s*.15,.02,.02],head);
  mesh(new THREE.TorusGeometry(.155,.022,4,18,Math.PI),M.metal,[0,.17,0],head,[1,1,1],[0,0,0]).rotation.set(-.2,0,0);
  for(const s of [-1,1])mesh(new THREE.CylinderGeometry(.05,.05,.04,10),M.goggle,[s*.065,.19,-.13],head,undefined,[Math.PI/2-.35,0,0]);
  mesh(new THREE.TorusGeometry(.14,.045,5,12),M.scarf,[0,.62,0],torso,[1.1,1,.9],[Math.PI/2,0,0]);
  const scarf=mesh(new THREE.BoxGeometry(.1,.34,.03),M.scarf,[.08,.48,.2],torso,undefined,[.2,0,.1]);
  scarf.geometry.translate(0,-.14,0);scarf.position.y=.62;
  const arms:THREE.Group[]=[],elbows:THREE.Group[]=[],legs:THREE.Group[]=[],knees:THREE.Group[]=[];
  for(const s of [-1,1]){
    const arm=new THREE.Group();arm.position.set(s*.27,.52,0);torso.add(arm);arm.add(limb(.068,.2,M.jacket));
    const elbow=new THREE.Group();elbow.position.y=-.3;arm.add(elbow);elbow.add(limb(.058,.18,M.jacket));mesh(new THREE.SphereGeometry(.058,8,6),M.skin,[0,-.3,0],elbow);
    arms.push(arm);elbows.push(elbow);
    const leg=new THREE.Group();leg.position.set(s*.11,0,0);hips.add(leg);leg.add(limb(.085,.26,M.pants));
    const knee=new THREE.Group();knee.position.y=-.43;leg.add(knee);knee.add(limb(.075,.24,M.pants));
    mesh(new THREE.BoxGeometry(.14,.12,.26),M.boot,[0,-.44,-.04],knee);
    legs.push(leg);knees.push(knee);
  }
  return {root,hips,torso,head,scarf,arms,elbows,legs,knees};
}
/** Pose the rig. phase: gait angle; speed m/s; air: 0..1 hop tuck; seated: 0..1. */
function poseRig(r:Rig,phase:number,speed:number,air:number,seated:number,t:number,reduced:boolean){
  // Angles: thigh/arm positive = swung forward; knee/elbow positive = bent.
  const gait=Math.min(1,speed/4.2),jog=THREE.MathUtils.smoothstep(speed,5.2,8.2),amp=(.42+.3*jog)*gait,s=Math.sin(phase),c=Math.cos(phase);
  const L=THREE.MathUtils.lerp;
  for(let i=0;i<2;i++){const side=i?1:-1;
    let thigh=s*side*amp,knee=(.08+Math.max(0,c*side)*(.7+.5*jog))*gait,arm=-s*side*amp*.8,elbow=(.25+.55*jog)*gait+.12;
    thigh=L(thigh,.55,air);knee=L(knee,.95,air);arm=L(arm,.45,air);elbow=L(elbow,.6,air);
    thigh=L(thigh,1.45,seated);knee=L(knee,1.4,seated);arm=L(arm,.9,seated);elbow=L(elbow,.55,seated);
    r.legs[i].rotation.x=thigh;r.knees[i].rotation.x=-knee;r.arms[i].rotation.x=arm;r.arms[i].rotation.z=side*(.07+.12*air);r.elbows[i].rotation.x=elbow;}
  const bob=reduced?0:Math.abs(c)*.045*gait*(1+jog);
  r.hips.position.y=L(.94-.03*gait+bob-.12*air*0,.5,seated);
  r.torso.rotation.x=L(-.06*gait-.12*jog,-.04,seated);r.torso.rotation.y=reduced?0:s*.07*gait;
  const breathe=reduced?0:Math.sin(t*2.1)*.012*(1-gait);r.torso.position.y=breathe;r.head.rotation.x=.05*gait;
  r.scarf.rotation.x=.2+(reduced?0:(.4*gait+.6*jog)+Math.sin(t*9+phase)*.12*gait);
}
export function PilotFigure({poseRef,jacket}:{poseRef:()=>{phase:number;speed:number;air:number;seated:number};jacket?:string}){
  const M=usePilotMaterials();useMemo(()=>{if(jacket)M.jacket.color.set(jacket);},[M,jacket]);const rig=useMemo(()=>buildPilot(M),[M]);
  const reduced=useMemo(()=>matchMedia('(prefers-reduced-motion: reduce)').matches,[]);
  useFrame(({clock})=>{const p=poseRef();poseRig(rig,p.phase,p.speed,p.air,p.seated,clock.elapsedTime,reduced);
    const glow=environment.night*.35;M.jacket.emissive.set('#ff8a4a');M.jacket.emissiveIntensity=glow;M.scarf.emissive.set('#fff3dc');M.scarf.emissiveIntensity=glow*.8;},VISUAL);
  return <primitive object={rig.root}/>;
}
/** Visual systems update after the simulation (priority 0) and before the frame is rendered (priority 1). */
export const VISUAL=.5;
/** Each runabout's scene group, so the pilot can sit exactly on a moving, pitching helm seat. */
export const boatGroups:(THREE.Group|null)[]=[];
export const SEAT=new THREE.Vector3(.42,.44,.5);
function Pilot(){
  const g=useRef<THREE.Group>(null!),shadow=useRef<THREE.Mesh>(null!);const p=travel.pilot;
  const tmp=useMemo(()=>({v:new THREE.Vector3(),q:new THREE.Quaternion(),free:new THREE.Quaternion(),up:new THREE.Vector3(0,1,0)}),[]);
  useFrame(()=>{
    g.current.visible=p.visible;if(!p.visible)return;
    tmp.free.setFromAxisAngle(tmp.up,-p.heading);g.current.position.set(p.x,p.y,p.z);g.current.quaternion.copy(tmp.free);
    const boat=p.seatBoat>=0?boatGroups[p.seatBoat]:null;
    if(boat&&p.attach>0){boat.updateMatrixWorld();tmp.v.copy(SEAT);boat.localToWorld(tmp.v);boat.getWorldQuaternion(tmp.q);
      g.current.position.lerp(tmp.v,p.attach);g.current.quaternion.slerp(tmp.q,p.attach);}
    shadow.current.visible=p.attach<.3&&p.airborne<.5;
  },VISUAL);
  return <group ref={g} visible={false}><PilotFigure poseRef={()=>({phase:p.phase,speed:p.speed,air:p.airborne,seated:p.seated})}/>
    {/* Soft contact shadow so the pilot reads against any ground, day or night. */}
    <mesh ref={shadow} rotation-x={-Math.PI/2} position={[0,.03,0]} renderOrder={1}><circleGeometry args={[.42,16]}/><meshBasicMaterial color="#1c2e28" transparent opacity={.28} depthWrite={false}/></mesh></group>;
}

/* ------------------------------------------------------------------ boats */
// A classic runabout: white hull with a colour stripe, teak cockpit sole, raked windshield, helm console,
// bucket seats and a rear bench, outboard, bow rail, nav lights and a little stern flag.
function useRunaboutGeometry(color:string){
  return useMemo(()=>{
    const box=(w:number,h:number,d:number,x:number,y:number,z:number,rx=0,ry=0,rz=0)=>{const g=new THREE.BoxGeometry(w,h,d);g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);return g;};
    const cyl=(r0:number,r1:number,h:number,x:number,y:number,z:number,rx=0,rz=0,seg=8)=>{const g=new THREE.CylinderGeometry(r0,r1,h,seg);g.rotateX(rx);g.rotateZ(rz);g.translate(x,y,z);return g;};
    const shell=hull(6.4,2.4,1.02);shell.translate(0,-.5,0);
    const sheer=extrudeTop([[0,3.18],[.98,2.05],[1.2,.3],[1.2,-2.45],[.92,-3.2],[-.92,-3.2],[-1.2,-2.45],[-1.2,.3],[-.98,2.05]] as [number,number][],.16,0);sheer.translate(0,.46,0);
    const parts:[THREE.BufferGeometry,string][]=[
      [shell,'#f6f2e6'],[sheer,color],
      [box(2.1,.06,3.3,0,.64,.55),'#b0875c'],                 // teak sole
      [box(1.86,.1,1.9,0,.72,-2.05),'#f4efe3'],                // bow deck
      [box(.72,.62,.55,.42,.98,-.55),'#f1ece0'],[box(.72,.08,.6,.42,1.3,-.6,-.35),'#2b3a38'], // helm console + dash
      [box(.62,.62,.5,-.42,.95,-.55),'#f1ece0'],               // passenger console
      [box(.56,.16,.52,.42,.86,.5),'#2f6f73'],[box(.56,.5,.12,.42,1.12,.78,.12),'#2f6f73'],
      [box(.56,.16,.52,-.42,.86,.5),'#2f6f73'],[box(.56,.5,.12,-.42,1.12,.78,.12),'#2f6f73'],
      [box(.2,.3,.2,.42,.72,.5),'#d9d3c3'],[box(.2,.3,.2,-.42,.72,.5),'#d9d3c3'],
      [box(2,.36,.56,0,.84,2.2),'#f1ece0'],[box(2,.14,.6,0,1.05,2.2),'#2f6f73'],[box(2,.4,.12,0,1.26,2.5,.1),'#2f6f73'],
      [box(.46,.5,.6,0,1.02,3.42),'#eeeae0'],[box(.48,.12,.62,0,1.3,3.42),color],[box(.3,.14,.3,0,.74,3.44),'#3a4442'],[box(.12,.62,.16,0,.4,3.52),'#3a4442'],[box(.5,.06,.12,0,.66,3.2),'#3a4442'],  // outboard
      [cyl(.025,.025,1.9,-.9,1.02,-1.9,Math.PI/2),'#c9c6bd'],[cyl(.025,.025,1.9,.9,1.02,-1.9,Math.PI/2),'#c9c6bd'],   // bow rails
      [cyl(.02,.02,.35,-.9,.88,-2.8),'#c9c6bd'],[cyl(.02,.02,.35,.9,.88,-2.8),'#c9c6bd'],[cyl(.02,.02,.35,-.9,.88,-1),'#c9c6bd'],[cyl(.02,.02,.35,.9,.88,-1),'#c9c6bd'],
      [cyl(.025,.025,1.05,-.88,1.35,3.1),'#c9c6bd'],[cyl(.03,.03,.9,0,1.55,2.95),'#c9c6bd'],   // flag + stern light poles
      [box(1.96,.05,.06,0,1.5,-1.06,-.5),'#c9c6bd'],            // windshield frame top
      [cyl(.13,.13,.36,1.24,.62,-.5,0,Math.PI/2,8),'#f4f1e8'],[cyl(.13,.13,.36,1.24,.62,1.2,0,Math.PI/2,8),'#f4f1e8'], // fenders
      [cyl(.13,.13,.36,-1.24,.62,-.5,0,Math.PI/2,8),'#f4f1e8'],[cyl(.13,.13,.36,-1.24,.62,1.2,0,Math.PI/2,8),'#f4f1e8'],
    ];
    const body=mergeSimple(parts.map(p=>p[0]),parts.map(p=>p[1]));
    const glass=new THREE.BoxGeometry(1.92,.52,.04);glass.rotateX(-.5);glass.translate(0,1.24,-.95);
    const wheel=new THREE.TorusGeometry(.17,.03,5,14);
    const flag=new THREE.PlaneGeometry(.5,.32,4,1);flag.translate(.25,0,0);
    return {body,glass,wheel,flag};
  },[color]);
}
const bodyMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,flatShading:false});bodyMaterial.userData.noAo=true;
const ropeGeometry=new THREE.CylinderGeometry(.035,.035,1,5);const ropeMaterial=new THREE.MeshStandardMaterial({color:'#d9c9a0',roughness:.9});
const glassMaterial=new THREE.MeshStandardMaterial({color:'#2d4c4f',roughness:.08,metalness:.4,transparent:true,opacity:.62});
/** A runabout. Local boats read travel.boats[index]; other players' boats pass `source` (and index -1). */
export function Runabout({boat,index,source,children}:{boat:PlayerBoat;index:number;source?:()=>PlayerBoat|null;children?:ReactNode}){
  const geo=useRunaboutGeometry(boat.color);
  const g=useRef<THREE.Group>(null!),flag=useRef<THREE.Mesh>(null!),wheel=useRef<THREE.Mesh>(null!),wake=useRef<THREE.MeshBasicMaterial>(null!),wakeMesh=useRef<THREE.Mesh>(null!);
  const lights=useRef<(THREE.SpriteMaterial|null)[]>([]),lamps=useRef<(THREE.MeshBasicMaterial|null)[]>([]),ropes=useRef<(THREE.Mesh|null)[]>([]);
  const state=useMemo(()=>({pitch:0,roll:0,y:0,phase:0,dipY:0,dipV:0}),[]);
  const rv=useMemo(()=>({a:new THREE.Vector3(),b:new THREE.Vector3(),m:new THREE.Vector3(),up:new THREE.Vector3(0,1,0),d:new THREE.Vector3()}),[]);
  const reduced=useMemo(()=>matchMedia('(prefers-reduced-motion: reduce)').matches,[]);
  useFrame((_,dt)=>{
    const b=source?source():travel.boats[index];if(!b)return;const t=environment.time,w=ENV.waveStrength*weather.waves,{x,z,heading}=b;dt=Math.min(dt,.05);
    // Ride the same swell as the ocean: heave at the centre, pitch from bow vs stern, roll from beam.
    const fx=Math.sin(heading),fz=-Math.cos(heading),rx=Math.cos(heading),rz=Math.sin(heading);
    const h=waveHeight(x,z,t)*w,bow=waveHeight(x+fx*2.6,z+fz*2.6,t)*w,stern=waveHeight(x-fx*2.6,z-fz*2.6,t)*w,port=waveHeight(x-rx*1.1,z-rz*1.1,t)*w,stbd=waveHeight(x+rx*1.1,z+rz*1.1,t)*w;
    const plane=THREE.MathUtils.smoothstep(b.speed,3,11);
    const pitchGoal=Math.atan2(bow-stern,5.2)*.8+plane*.07-THREE.MathUtils.smoothstep(b.speed,16,28)*.035,rollGoal=Math.atan2(port-stbd,2.2)*.7+b.steer*Math.min(1,Math.abs(b.speed)/8)*.13;
    const k=1-Math.exp(-dt*4);const soft=reduced?.4:1;
    state.pitch+=(pitchGoal*soft-state.pitch)*k;state.roll+=(rollGoal*soft-state.roll)*k;state.y+=(h*.85+plane*.12-state.y)*k*2;
    // Someone stepping aboard (or off) pushes the hull down; it springs back with a little overshoot.
    state.dipV+=((-(b.dip??0)*.2-state.dipY)*70-state.dipV*9)*dt;state.dipY+=state.dipV*dt;if(b.dip)b.dip*=Math.exp(-dt*7);
    g.current.position.set(x,state.y+state.dipY+b.bump*.06*Math.sin(t*30),z);g.current.rotation.set(state.pitch-state.dipY*.25,-heading,state.roll+state.dipY*.35*(b.side||1),'YXZ');
    state.phase+=dt*(3+b.speed*.6);flag.current.rotation.y=Math.sin(state.phase)*.35-.3-Math.min(.9,b.speed*.05);
    wheel.current.rotation.z=-b.steer*1.4;
    // Bow and stern lines to the dock cleats while moored (each a two-segment sagging rope).
    const d=b.dock?docks.find(d=>d.id===b.dock):null;
    ropes.current.forEach(r=>{if(r)r.visible=!!d;});
    if(d){g.current.updateMatrixWorld();const side=b.side||1;
      [[.6,-2.3,d.len-2.4],[.95,2.55,d.len-6.6]].forEach(([bx,bz,along],i)=>{
        rv.a.set(side*bx,.95,bz);g.current.localToWorld(rv.a);
        rv.b.set(d.sx+side*1.3*d.dz+along*d.dx,1.86,d.sz-side*1.3*d.dx+along*d.dz);
        rv.m.copy(rv.a).add(rv.b).multiplyScalar(.5);rv.m.y-=.25+rv.a.distanceTo(rv.b)*.06;
        for(const [j,p0,p1] of [[0,rv.a,rv.m],[1,rv.m,rv.b]] as const){const r=ropes.current[i*2+j];if(!r)continue;rv.d.copy(p1).sub(p0);const len=rv.d.length();
          r.position.copy(p0).add(p1).multiplyScalar(.5);r.quaternion.setFromUnitVectors(rv.up,rv.d.normalize());r.scale.set(1,len,1);}
      });}
    const wk=THREE.MathUtils.smoothstep(b.speed,.8,16);wake.current.opacity=wk*mix(.32,.2,environment.night);wakeMesh.current.visible=wk>.01;wakeMesh.current.scale.set(1+wk*.8,1.2+wk*1.8,1);wakeMesh.current.position.z=5.2+wk*3.5;
    const n=environment.night;lights.current.forEach(m=>{if(m)m.opacity=.1+n*.85;});lamps.current.forEach(m=>{if(m)m.opacity=.6+n*.4;});
  },VISUAL);
  const nav=(i:number,p:[number,number,number],color:string,size=1.3)=><group position={p}><mesh><sphereGeometry args={[.07,8,6]}/><meshBasicMaterial ref={m=>{lamps.current[i]=m;}} color={color} transparent/></mesh><sprite scale={[size,size,size]}><spriteMaterial ref={m=>{lights.current[i]=m;}} map={glowTexture()} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite></group>;
  return <>{[0,1,2,3].map(i=><mesh key={i} ref={m=>{ropes.current[i]=m;}} geometry={ropeGeometry} material={ropeMaterial} visible={false}/>)}<group ref={g2=>{g.current=g2!;if(index>=0)boatGroups[index]=g2;}}>
    <mesh geometry={geo.body} material={bodyMaterial} castShadow receiveShadow/>
    <mesh geometry={geo.glass} material={glassMaterial}/>
    <mesh ref={wheel} geometry={geo.wheel} position={[.42,1.36,-.42]} rotation-x={-.9}><meshStandardMaterial color="#2a2f2d" roughness={.5}/></mesh>
    <mesh ref={flag} geometry={geo.flag} position={[-.88,1.72,3.1]}><meshStandardMaterial color={boat.color} side={THREE.DoubleSide} roughness={.9}/></mesh>
    {nav(0,[-.72,.86,-2.72],'#ff4d3a')}{nav(1,[.72,.86,-2.72],'#4dff8f')}{nav(2,[0,2.02,2.95],'#fff6e0',1.6)}
    <mesh ref={wakeMesh} rotation-x={-Math.PI/2} position={[0,-.36,5.2]} renderOrder={2}><planeGeometry args={[4,8]}/><meshBasicMaterial ref={wake} map={wakeTexture()} transparent opacity={0} depthWrite={false}/></mesh>
    {children}
  </group></>;
}

/* ------------------------------------------------------------------- foam */
// Foam puffs dropped at the stern of a moving boat. One instanced mesh, each puff riding the same swell
// as the ocean shader, spreading and fading as it ages.
const FOAM=140;
function Foam(){
  const mesh=useRef<THREE.InstancedMesh>(null!);
  const {geometry,material,data,drift}=useMemo(()=>{
    const geometry=new THREE.PlaneGeometry(1,1);geometry.rotateX(-Math.PI/2);
    const data=new Float32Array(FOAM*4);for(let i=0;i<FOAM;i++)data[i*4+2]=-99;
    geometry.setAttribute('aFoam',new THREE.InstancedBufferAttribute(data,4));
    const drift=new Float32Array(FOAM*2);geometry.setAttribute('aDrift',new THREE.InstancedBufferAttribute(drift,2));
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:{value:0},uWave:{value:ENV.waveStrength},uNight:{value:0}},
      vertexShader:`attribute vec4 aFoam;attribute vec2 aDrift;uniform float uTime;uniform float uWave;varying vec2 vUv;varying float vLife;
        float wave(vec2 p,float t){float a=p.x*.031+t*.62,b=p.y*.043+t*.47,c=(p.x-p.y)*.017-t*.38;return (sin(a)*.34+sin(b)*.22+sin(c)*.3)*uWave;}
        void main(){float age=uTime-aFoam.z;vLife=clamp(1.-age/2.6,0.,1.)*aFoam.w;float s=(1.+age*2.8)*(.6+aFoam.w*.7);vUv=uv;
          vec2 c=aFoam.xy+aDrift*(1.-exp(-age*1.4))*1.8;vec3 p=vec3(position.x*s+c.x,wave(c,uTime)+.1,position.z*s+c.y);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader:`varying vec2 vUv;varying float vLife;uniform float uNight;
        void main(){vec2 q=vUv-.5;float d=length(q)*2.;float n=sin(q.x*23.+vLife*7.)*sin(q.y*19.-vLife*5.)*.18;float blob=smoothstep(1.,.2,d+n*1.6)*(.55+.45*sin(q.x*31.+q.y*17.+vLife*3.));float a=blob*vLife*vLife*.32;if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.97,.99,.98),vec3(.55,.65,.72),uNight),a);}`});
    return {geometry,material,data,drift};
  },[]);
  const state=useMemo(()=>({next:0,cursor:0}),[]);
  useFrame(()=>{
    const t=environment.time;material.uniforms.uTime.value=t;material.uniforms.uNight.value=environment.night;material.uniforms.uWave.value=ENV.waveStrength*weather.waves;
    const b=travel.boat>=0?travel.boats[travel.boat]:null;
    if(b&&Math.abs(b.speed)>1.2&&t>state.next){state.next=t+Math.max(.035,.12-Math.abs(b.speed)*.005);const fx=Math.sin(b.heading),fz=-Math.cos(b.heading),rx=Math.cos(b.heading),rz=Math.sin(b.heading);
      for(const side of [-1,1]){const i=state.cursor;state.cursor=(state.cursor+1)%FOAM;const back=b.speed>0?3.4:-3;
        const j=(Math.random()-.5)*.8;data[i*4]=b.x-fx*(back+j)+rx*side*(.35+Math.random()*.5);data[i*4+1]=b.z-fz*(back+j)+rz*side*(.35+Math.random()*.5);data[i*4+2]=t;data[i*4+3]=Math.min(1,Math.abs(b.speed)/BOAT.maxSpeed);drift[i*2]=rx*side*(.6+Math.random()*.6)*Math.min(1,Math.abs(b.speed)/10);drift[i*2+1]=rz*side*(.6+Math.random()*.6)*Math.min(1,Math.abs(b.speed)/10);}
      (geometry.attributes.aFoam as THREE.InstancedBufferAttribute).needsUpdate=true;(geometry.attributes.aDrift as THREE.InstancedBufferAttribute).needsUpdate=true;}
    mesh.current.visible=t-state.next<3;
  },VISUAL);
  return <instancedMesh ref={mesh} args={[geometry,material,FOAM]} frustumCulled={false} renderOrder={2}/>;
}

/* ------------------------------------------------------------- pile foam */
// Soft foam collars and slow rings around every dock pile standing in the water, riding the swell.
function PileFoam(){
  const {geometry,material,count}=useMemo(()=>{
    const pts:number[]=[];
    for(const d of docks)for(let along=0;along<=d.len;along+=3.2)for(const side of [-1.5,1.5]){const a=Math.min(along,d.len-.2),x=d.sx+side*d.dz+a*d.dx,z=d.sz-side*d.dx+a*d.dz;if(terrainHeight(x,z)<.25)pts.push(x,z,((x*7.13+z*3.7)%1+1)%1);}
    const geometry=new THREE.PlaneGeometry(2.2,2.2);geometry.rotateX(-Math.PI/2);
    geometry.setAttribute('aPile',new THREE.InstancedBufferAttribute(new Float32Array(pts),3));
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:{value:0},uWave:{value:ENV.waveStrength},uNight:{value:0}},
      vertexShader:`attribute vec3 aPile;uniform float uTime;uniform float uWave;varying vec2 vUv;varying float vSeed;
        float wave(vec2 p,float t){float a=p.x*.031+t*.62,b=p.y*.043+t*.47,c=(p.x-p.y)*.017-t*.38;return (sin(a)*.34+sin(b)*.22+sin(c)*.3)*uWave;}
        void main(){vUv=uv;vSeed=aPile.z;vec3 p=vec3(position.x+aPile.x,wave(aPile.xy,uTime)+.06,position.z+aPile.y);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader:`uniform float uTime;uniform float uNight;varying vec2 vUv;varying float vSeed;
        void main(){float d=length(vUv-.5)*2.;float w=fract(uTime*.28+vSeed);
          float collar=smoothstep(.34,.24,d)*smoothstep(.14,.22,d);float ring=smoothstep(.07,0.,abs(d-(.25+w*.7)))*(1.-w);
          float a=max(collar*.7,ring*.55);if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.96,.98,.97),vec3(.5,.6,.72),uNight),a);}`});
    return {geometry,material,count:pts.length/3};
  },[]);
  useFrame(()=>{material.uniforms.uTime.value=environment.time;material.uniforms.uNight.value=environment.night;material.uniforms.uWave.value=ENV.waveStrength*weather.waves;},VISUAL);
  return <instancedMesh args={[geometry,material,count]} frustumCulled={false} renderOrder={2}/>;
}

/* ---------------------------------------------------------------- bottles */
function Bottles(){
  const list=useMemo(()=>secrets.filter(s=>s.kind==='bottle'),[]);
  const refs=useRef<(THREE.Group|null)[]>([]),glints=useRef<(THREE.SpriteMaterial|null)[]>([]);
  useFrame(()=>{const t=environment.time;list.forEach((s,i)=>{const g=refs.current[i];if(!g)return;g.position.set(s.x,waveHeight(s.x,s.z,t)*ENV.waveStrength*weather.waves+.05,s.z);g.rotation.set(Math.sin(t*1.3+i)*.25,t*.2+i,1.25+Math.cos(t*1.1+i)*.15);
    const m=glints.current[i];if(m)m.opacity=Math.max(0,Math.sin(t*2.2+i*2))**6*.9+environment.night*.3;});});
  return <>{list.map((s,i)=><group key={s.id} ref={g=>{refs.current[i]=g;}}>
    <mesh castShadow><cylinderGeometry args={[.16,.16,.62,10]}/><meshStandardMaterial color="#5f9f7f" roughness={.1} metalness={.2} transparent opacity={.85}/></mesh>
    <mesh position={[0,.42,0]}><cylinderGeometry args={[.06,.1,.24,8]}/><meshStandardMaterial color="#5f9f7f" roughness={.1} transparent opacity={.85}/></mesh>
    <mesh position={[0,.58,0]}><cylinderGeometry args={[.065,.065,.1,8]}/><meshStandardMaterial color="#a57a4f"/></mesh>
    <mesh position={[0,-.02,0]} rotation-z={.1}><boxGeometry args={[.2,.34,.02]}/><meshStandardMaterial color="#efe3c4"/></mesh>
    <sprite position={[0,.4,0]} scale={[2.2,2.2,2.2]}><spriteMaterial ref={m=>{glints.current[i]=m;}} map={glowTexture()} color="#fff4d6" transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite>
  </group>)}</>;
}

export const Actors=memo(function Actors(){
  return <>{travel.boats.map((b,i)=><Runabout key={b.id} boat={b} index={i}/>)}<Pilot/><Foam/><PileFoam/><Bottles/></>;
});
