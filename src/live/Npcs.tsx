// The islanders, drawn: every body part is one instanced mesh for the whole cast (about 17 draw calls in all),
// posed procedurally each frame from what their script says they are doing. Day and night, rain and storms
// decide who is out; world events and you decide where they look.
import {useMemo,useRef,memo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {NPCS,MISSION_CAST,compile,sample,wantsOut,offsetOf} from './islanders.js';
import {actors,hideScripted} from '../missions/actors';
import {live} from './world';
import {weather} from './weather';
import {cargoPose,whalePose} from './eventPoses';
import {environment} from '../world/environment';
import {styleUniforms} from '../world/shading';
import {surfaceHeight} from '../traversal/zones';
import {travel,FOLLOW_MODES} from '../traversal/traversal';
import {buildings} from '../world/layout';
import {net} from '../net/net';
import {DEBUG} from '../config';

const LOW_POWER=typeof navigator!=='undefined'&&(navigator.hardwareConcurrency??8)<=4;
// The scripted cast, then the mission people (placed by the mission controller, never culled for low power).
const CAST=[...NPCS.filter(n=>!(LOW_POWER&&n.optional)),...MISSION_CAST] as ((typeof NPCS)[number]&{external?:boolean})[];
const N=CAST.length;
const LIGHTHOUSE=buildings.find(b=>b.kind==='lighthouse')!;
const CULL=320;

/* -------------------------------------------------------------- geometry */
const g=(geo:THREE.BufferGeometry,y=0,sx=1,sy=1,sz=1,z=0)=>{geo.scale(sx,sy,sz);geo.translate(0,y,z);return geo;};
const merge=(...gs:THREE.BufferGeometry[])=>{const parts=gs.map(x=>x.index?x.toNonIndexed():x);const pos:number[]=[],nor:number[]=[];for(const p of parts){pos.push(...p.attributes.position.array);nor.push(...p.attributes.normal.array);}
  const out=new THREE.BufferGeometry();out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));return out;};
function geometries(){
  const half=(r:number,sy=1)=>g(new THREE.SphereGeometry(r,10,6,0,Math.PI*2,0,Math.PI*.55),.1,1,sy,1);
  return {
    torso:g(new THREE.CapsuleGeometry(.19,.3,3,8),.3,1.12,1,.78),
    head:g(new THREE.SphereGeometry(.14,10,8),.08,1,1.08,1),
    hair:half(.152),
    cap:merge(half(.155),g(new THREE.CylinderGeometry(.13,.13,.02,10),.12,1,1,.9,.13)),
    hard:merge(half(.168,1.05),g(new THREE.CylinderGeometry(.205,.205,.025,12),.1)),
    beanie:merge(half(.157,1.25),g(new THREE.SphereGeometry(.045,6,4),.3)),
    arm:g(new THREE.CapsuleGeometry(.058,.25,2,6),-.155),
    leg:g(new THREE.CapsuleGeometry(.077,.32,2,6),-.215),
    hand:g(new THREE.SphereGeometry(.05,6,4),-.03),
    shoe:g(new THREE.BoxGeometry(.13,.1,.25),-.02,1,1,1,.04),
    stripe:merge(g(new THREE.CylinderGeometry(.226,.226,.045,10,1,true),.24,1.12,1,.8),g(new THREE.CylinderGeometry(.232,.232,.045,10,1,true),.44,1.12,1,.8)),
    pack:g(new THREE.BoxGeometry(.3,.36,.15),0),
    crate:g(new THREE.BoxGeometry(.5,.38,.4),0),
    rod:g(new THREE.CylinderGeometry(.008,.016,2.9,5),1.45),
    line:g(new THREE.CylinderGeometry(.007,.007,1,3),.5),
    tool:g(new THREE.BoxGeometry(.04,.26,.04),-.1),
    shadow:g(new THREE.CircleGeometry(.36,14).rotateX(-Math.PI/2),.03),
  };
}

/* ----------------------------------------------------------------- poses */
type Look={shirt:string;pants:string;skin:string;hair:string;hat?:string;hatColor?:string;vest?:boolean;pack?:boolean;packColor?:string;sleeve?:string};
type Limb={sw:number;out:number;el:number};type Leg={th:number;kn:number};
type Pose={hip:number;lean:number;hp:number;hy:number;arm:[Limb,Limb];leg:[Leg,Leg];tools:number;rod:number;crate:boolean};
const pose=():Pose=>({hip:.93,lean:0,hp:0,hy:0,arm:[{sw:0,out:.08,el:.15},{sw:0,out:.08,el:.15}],leg:[{th:0,kn:.05},{th:0,kn:.05}],tools:0,rod:-1,crate:false});
function posture(p:Pose,action:string,t:number,seed:number,dist:number){
  const s=Math.sin;p.hip=.93;p.lean=.02*s(t*1.3+seed);p.hp=0;p.hy=.4*s(t*.21+seed)*s(t*.07+seed*3);p.tools=0;p.rod=-1;p.crate=false;
  for(const a of p.arm){a.sw=.04;a.out=.1;a.el=.18;}for(const l of p.leg){l.th=0;l.kn=.05;}
  if(action==='walk'||action==='carry'){
    const ph=dist/1.35*Math.PI*2;p.hy*=.3;p.lean=.06;
    for(let i=0;i<2;i++){const q=ph+i*Math.PI;p.leg[i].th=s(q)*.42;p.leg[i].kn=.12+.55*Math.max(0,s(q+1.4));}
    p.hip=.93-.03*Math.abs(Math.cos(ph));
    if(action==='carry'){p.crate=true;p.lean=.0;for(const a of p.arm){a.sw=.95;a.el=.85;a.out=.04;}}
    else{p.arm[0].sw=s(ph+Math.PI)*.45;p.arm[1].sw=s(ph)*.45;p.arm[0].el=p.arm[1].el=.3;}
  }else if(action==='chat'){
    const k=Math.max(0,s(t*1.6+seed)),side=s(t*.17+seed)>0?1:0;p.arm[side].sw=.3+k*.45;p.arm[side].el=1.1+k*.3;p.arm[side].out=.18;p.hp=.06*s(t*2.3);p.hy*=.35;
  }else if(action==='inspect'){
    for(const a of p.arm){a.sw=.42;a.el=1.65;a.out=.06;}p.hp=-.18+.06*s(t*.9+seed);p.hy*=.3;
  }else if(action==='marshal'){
    const w=s(t*2.1+seed);p.arm[0].out=1.05+.55*w;p.arm[1].out=1.05+.55*w;p.arm[0].el=p.arm[1].el=.15;p.tools=2;p.hy=0;
  }else if(action==='work'||action==='ropes'||action==='load'){
    p.hip=action==='load'?.62:.5;p.leg[0].th=p.leg[1].th=1.45;p.leg[0].kn=p.leg[1].kn=2.25;p.leg[1].th=1.2;p.leg[1].kn=1.9;
    p.lean=action==='load'?.65:.42;p.hp=-.3;p.hy=0;
    if(action==='work'){p.arm[1].sw=1.0+.25*s(t*5.5);p.arm[1].el=.55+.2*s(t*5.5+1);p.arm[0].sw=.75;p.arm[0].el=.5;p.tools=1;}
    else{const pull=action==='ropes'?.2*s(t*3+seed):0;for(const a of p.arm){a.sw=1.05+pull;a.el=.35;a.out=.05;}}
  }else if(action==='fish'){
    const c=(t+seed*7)%28,cast=c<2.2?s(c/2.2*Math.PI):0;p.arm[0].sw=p.arm[1].sw=.7+cast*.5;p.arm[0].el=p.arm[1].el=.75;p.arm[0].out=.02;p.arm[1].out=.02;
    p.rod=.55-cast*1.2;p.hp=-.12;p.hy*=.4;
  }else if(action==='wave'){
    p.arm[1].out=2.5+.35*s(t*7+seed);p.arm[1].el=.35+.25*s(t*7+seed);p.arm[1].sw=.15;p.hy*=.3;p.hp=.08;
  }else if(action==='sit'){
    p.hip=.6;p.lean=-.08;for(const l of p.leg){l.th=1.45;l.kn=1.45;}for(const a of p.arm){a.sw=.55;a.el=.85;a.out=.12;}
  }else if(action==='sitEdge'){
    p.hip=.12;p.lean=-.12;for(let i=0;i<2;i++){p.leg[i].th=1.5;p.leg[i].kn=1.2+.22*s(t*1.1+seed+i*2.1);}for(const a of p.arm){a.sw=-.45;a.out=.32;a.el=.15;}p.hp=.08;
  }
}

/* ------------------------------------------------------------- the cast */
type State={plan:ReturnType<typeof compile>;off:number;lag:number;inside:boolean;vis:number;face:number;hy:number;hp:number;x:number;y:number;z:number;action:string;react:string;init:boolean};
const M4=THREE.Matrix4;
export const Npcs=memo(function Npcs({flightRef}:{flightRef:{current:{x:number;z:number;grounded:boolean}}}){
  const geo=useMemo(geometries,[]);
  const mat=useMemo(()=>new THREE.MeshStandardMaterial({roughness:.8}),[]);
  const stripeMat=useMemo(()=>new THREE.MeshStandardMaterial({color:'#e9ebe2',roughness:.4,emissive:'#fff6d8',emissiveIntensity:0}),[]);
  const shadowMat=useMemo(()=>new THREE.MeshBasicMaterial({color:'#1c2e28',transparent:true,opacity:.26,depthWrite:false}),[]);
  const states=useMemo<State[]>(()=>CAST.map(n=>({plan:n.external?{segs:[],total:1}:compile(n),off:offsetOf(n),lag:0,inside:false,vis:0,face:0,hy:0,hp:0,x:0,y:0,z:0,action:'idle',react:'',init:false})),[]);
  // Which instance of which mesh belongs to whom (headwear and extras only for those who have them).
  const slots=useMemo(()=>{const hat=(k:string)=>CAST.map((n,i)=>((n.look.hat??'none')==='none'?'hair':n.look.hat)===k?i:-1).filter(i=>i>=0);
    return {hair:hat('hair'),cap:hat('cap'),hard:hat('hard'),beanie:hat('beanie'),stripe:CAST.map((n,i)=>n.look.vest?i:-1).filter(i=>i>=0),pack:CAST.map((n,i)=>n.look.pack?i:-1).filter(i=>i>=0)};},[]);
  const refs=useRef<Record<string,THREE.InstancedMesh|null>>({});
  const tmp=useMemo(()=>({root:new M4(),hips:new M4(),torso:new M4(),head:new M4(),a:new M4(),b:new M4(),c:new M4(),r:new M4(),zero:new M4().makeScale(0,0,0),
    v:new THREE.Vector3(),v2:new THREE.Vector3(),q:new THREE.Quaternion(),e:new THREE.Euler(),p:pose(),col:new THREE.Color()}),[]);
  const T=(m:THREE.Matrix4,x:number,y:number,z:number)=>m.multiply(tmp.r.makeTranslation(x,y,z));
  const RX=(m:THREE.Matrix4,a:number)=>a?m.multiply(tmp.r.makeRotationX(a)):m,RY=(m:THREE.Matrix4,a:number)=>a?m.multiply(tmp.r.makeRotationY(a)):m,RZ=(m:THREE.Matrix4,a:number)=>a?m.multiply(tmp.r.makeRotationZ(a)):m;
  const colorsSet=useRef(false);
  const debug=useMemo(()=>DEBUG&&typeof location!=='undefined'&&/npcpaths/.test(location.search),[]);
  const paths=useMemo(()=>{if(!debug)return null;const pts:number[]=[];for(const s of states)for(const sg of s.plan.segs)if(sg.kind==='walk')pts.push(sg.x0,surfaceHeight(sg.x0,sg.z0)+.3,sg.z0,sg.x1,surfaceHeight(sg.x1,sg.z1)+.3,sg.z1);
    const b=new THREE.BufferGeometry();b.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));return b;},[debug,states]);
  if(DEBUG&&typeof window!=='undefined')Object.assign(window,{__npcs:{cast:CAST,states}});

  useFrame(({camera},dtRaw)=>{
    const R=refs.current,dt=Math.min(dtRaw,.1);if(!R.torso)return;
    if(!colorsSet.current){colorsSet.current=true;const c=tmp.col;
      CAST.forEach((n,i)=>{const L=n.look as Look;R.torso!.setColorAt(i,c.set(L.shirt));R.head!.setColorAt(i,c.set(L.skin));R.crate!.setColorAt(i,c.set('#b58a5e'));R.rod!.setColorAt(i,c.set('#3a3330'));R.line!.setColorAt(i,c.set('#e8e6dc'));
        for(let k=0;k<2;k++){R.hand!.setColorAt(i*2+k,c.set(L.skin));R.shoe!.setColorAt(i*2+k,c.set('#2b2623'));}
        for(let k=0;k<4;k++){R.arm!.setColorAt(i*4+k,c.set(L.sleeve??(L.vest?'#3a4048':L.shirt)));R.leg!.setColorAt(i*4+k,c.set(L.pants));}
        for(let k=0;k<2;k++)R.tool!.setColorAt(i*2+k,c.set(n.role==='airport'?'#ff6a2a':'#9aa2a6'));});
      for(const k of ['hair','cap','hard','beanie'] as const)slots[k].forEach((i,j)=>R[k]!.setColorAt(j,c.set(k==='hair'?CAST[i].look.hair:CAST[i].look.hatColor??'#555')));
      slots.pack.forEach((i,j)=>R.pack!.setColorAt(j,c.set(CAST[i].look.packColor??'#3f5a4a')));
      for(const m of Object.values(R))if(m?.instanceColor)m.instanceColor.needsUpdate=true;}
    const now=live.now()/1000,wx={night:environment.night,rain:weather.rain,storm:weather.storm},ev=live.event();
    stripeMat.emissiveIntensity=environment.night*.55;
    // Things worth looking at right now (the same for everyone; who notices is local).
    const cargo=ev?.type==='cargo'?cargoPose(ev,ev.elapsed):null,whale=ev?.type==='whale'&&ev.elapsed>5&&ev.elapsed<72?whalePose(ev,ev.elapsed):null;
    const beacon=ev?.type==='beacon',aurora=styleUniforms.uAurora.value>.25;
    // People nearby: you on foot, other explorers on foot, and any aircraft rolling around on the ground.
    const pilot=travel.pilot,onFoot=pilot.visible&&FOLLOW_MODES.includes(travel.mode);
    const people:{x:number;z:number;r:number}[]=[];if(onFoot)people.push({x:pilot.x,z:pilot.z,r:1.9});
    const f=flightRef.current;if(f.grounded)people.push({x:f.x,z:f.z,r:11});
    for(const r of net.remotes.values()){const s=r.shown;if(!s)continue;if(s.m==='foot')people.push({x:s.x,z:s.z,r:1.9});else if(s.m==='plane'&&s.y<12)people.push({x:s.x,z:s.z,r:11});
      const pk=s as {px?:number;pz?:number};if(pk.px!==undefined&&pk.pz!==undefined&&s.m!=='plane')people.push({x:pk.px,z:pk.pz,r:9});}
    const cam=camera.position;let k=0;
    for(let i=0;i<N;i++){
      const n=CAST[i],st=states[i],ext=n.external?actors.get(n.id):null;
      const out=n.external?!!ext?.visible:wantsOut(n,wx)&&!hideScripted.has(n.id);
      let s:ReturnType<typeof sample>=n.external?{seg:0,x:ext?.x??0,z:ext?.z??0,yaw:ext?.yaw??0,walking:!!ext?.walking,action:ext?.action??'idle',dist:ext?.dist??0,u:0,left:1,carry:!!ext?.carry,door:false}:sample(st.plan,now+st.off-st.lag);
      if(!st.init){st.init=true;st.inside=!out;st.face=s.yaw;st.vis=out?1:0;}
      if(n.external||s.door||hideScripted.has(n.id))st.inside=!out;
      // Weather turned or night fell mid-task: finish up now and head for the door.
      else if(!out&&!st.inside&&!s.walking&&!n.external){st.lag-=s.left+.01;s=sample(st.plan,now+st.off-st.lag);}
      const far=Math.hypot(s.x-cam.x,s.z-cam.z)>(DEBUG?(window as unknown as {__npcCull?:number}).__npcCull??CULL:CULL);
      st.vis+=((st.inside?0:1)-st.vis)*Math.min(1,dt*5);
      const shown=st.vis>.02&&!far;
      // Reactions: stop and look (cargo overhead, the whale, the beacon, an aurora), or wait for someone to pass.
      let lookX=NaN,lookZ=NaN,up=0,react='';
      if(shown){
        if(cargo?.visible&&n.curious){const d=Math.hypot(cargo.x-s.x,cargo.z-s.z);if(d<650){lookX=cargo.x;lookZ=cargo.z;up=Math.min(.9,Math.atan2(cargo.y,Math.max(d,1)));react='cargo';}}
        if(whale&&['fisher','dock','sitter','keeper'].includes(n.role)){const d=Math.hypot(whale.x-s.x,whale.z-s.z);if(d<750){lookX=whale.x;lookZ=whale.z;up=-.05;react='whale';}}
        if(beacon&&!react){const d=Math.hypot(LIGHTHOUSE.x-s.x,LIGHTHOUSE.z-s.z);if(d<260){lookX=LIGHTHOUSE.x;lookZ=LIGHTHOUSE.z;up=Math.min(.6,Math.atan2(40,Math.max(d,1)));react='beacon';}}
        if(aurora&&!react&&environment.night>.5){lookX=s.x;lookZ=s.z-100;up=.35;react='aurora';}
        if(s.walking){for(const p of people){const ahead=Math.hypot(p.x-(s.x+Math.sin(s.yaw)*1.2),p.z-(s.z+Math.cos(s.yaw)*1.2));if(ahead<p.r){react=react||'wait';if(p.r<3&&!Number.isFinite(lookX)){lookX=p.x;lookZ=p.z;}break;}}}
        if(n.external)react='';
        else if(react&&s.walking){st.lag+=dt;}
        else if(!out&&s.walking)st.lag-=dt*.6; // heading in out of the weather: a brisker walk
      }
      st.react=react;st.action=s.walking&&react?'idle':s.action;
      // Facing: walk direction, task direction, or whatever caught their eye (seated people only turn their head).
      const seated=s.action==='sit'||s.action==='sitEdge';
      const want=Number.isFinite(lookX)&&!seated?Math.atan2(lookX-s.x,lookZ-s.z):s.yaw;
      let dy=Math.atan2(Math.sin(want-st.face),Math.cos(want-st.face));st.face+=dy*Math.min(1,dt*(s.walking&&!react?7:3.2));
      const headWant=Number.isFinite(lookX)?THREE.MathUtils.clamp(Math.atan2(Math.sin(Math.atan2(lookX-s.x,lookZ-s.z)-st.face),Math.cos(Math.atan2(lookX-s.x,lookZ-s.z)-st.face)),-1.1,1.1):NaN;
      st.x=s.x;st.z=s.z;st.y=ext?.y??surfaceHeight(s.x,s.z);
      // Mission people turn straight to where they're told to face (seated in a boat, they ride with it).
      if(ext&&(ext.action==='sit'||!ext.walking))st.face=ext.action==='sit'?s.yaw:st.face;
      // Pose.
      const P=tmp.p;posture(P,st.action,now,i*1.7,s.dist+i);
      if(s.carry&&!s.walking)P.crate=true;
      if(Number.isFinite(headWant)){st.hy+=(headWant-st.hy)*Math.min(1,dt*4);st.hp+=(up-st.hp)*Math.min(1,dt*3);P.hy=st.hy;P.hp=st.hp+P.hp*.3;}else{st.hy+=(P.hy-st.hy)*Math.min(1,dt*3);st.hp+=(P.hp-st.hp)*Math.min(1,dt*3);P.hy=st.hy;P.hp=st.hp;}
      if(!shown){for(const key of ['torso','head','shadow'])R[key]!.setMatrixAt(i,tmp.zero);for(let j=0;j<4;j++){R.arm!.setMatrixAt(i*4+j,tmp.zero);R.leg!.setMatrixAt(i*4+j,tmp.zero);}
        for(let j=0;j<2;j++){R.hand!.setMatrixAt(i*2+j,tmp.zero);R.shoe!.setMatrixAt(i*2+j,tmp.zero);R.tool!.setMatrixAt(i*2+j,tmp.zero);}R.crate!.setMatrixAt(i,tmp.zero);R.rod!.setMatrixAt(i,tmp.zero);R.line!.setMatrixAt(i,tmp.zero);
        st.action='hidden';continue;}
      k++;
      const sc=.92+.12*((i*37%10)/10),vis=Math.min(1,st.vis)*sc;
      const root=tmp.root.makeTranslation(s.x,st.y,s.z);RY(root,st.face);root.multiply(tmp.r.makeScale(vis,vis,vis));
      R.shadow!.setMatrixAt(i,root);
      const hips=tmp.hips.copy(root);T(hips,0,P.hip,0);
      const torso=tmp.torso.copy(hips);RX(torso,P.lean);R.torso!.setMatrixAt(i,torso);
      const head=tmp.head.copy(torso);T(head,0,.66,0);RY(head,P.hy);RX(head,-P.hp);R.head!.setMatrixAt(i,head);
      for(let j=0;j<2;j++){const side=j?1:-1,A=P.arm[j];
        const a=tmp.a.copy(torso);T(a,side*.25,.5,0);RZ(a,side*A.out);RX(a,-A.sw);R.arm!.setMatrixAt(i*4+j*2,a);
        const b=tmp.b.copy(a);T(b,0,-.29,0);RX(b,-A.el);R.arm!.setMatrixAt(i*4+j*2+1,b);
        const h=tmp.c.copy(b);T(h,0,-.27,0);R.hand!.setMatrixAt(i*2+j,h);
        // Tools: a wrench in the right hand while working, orange wands in both while marshalling.
        if((P.tools===1&&j===1)||P.tools===2){R.tool!.setMatrixAt(i*2+j,h);}else R.tool!.setMatrixAt(i*2+j,tmp.zero);
        if(j===1){if(P.rod>-1){const rod=tmp.a.copy(h);RX(rod,Math.PI-P.rod);R.rod!.setMatrixAt(i,rod);
            // Fishing line from the rod tip straight down to the water.
            tmp.v.set(0,2.9,0).applyMatrix4(rod);const len=Math.max(.1,tmp.v.y-.05);tmp.b.makeTranslation(tmp.v.x,.05,tmp.v.z).multiply(tmp.r.makeScale(1,len,1));R.line!.setMatrixAt(i,tmp.b);}
          else{R.rod!.setMatrixAt(i,tmp.zero);R.line!.setMatrixAt(i,tmp.zero);}}
        const L=P.leg[j];const l=tmp.a.copy(hips);T(l,side*.1,0,0);RX(l,-L.th);R.leg!.setMatrixAt(i*4+j*2,l);
        const sh=tmp.b.copy(l);T(sh,0,-.44,0);RX(sh,L.kn);R.leg!.setMatrixAt(i*4+j*2+1,sh);
        const sho=tmp.c.copy(sh);T(sho,0,-.43,0);R.shoe!.setMatrixAt(i*2+j,sho);}
      if(P.crate){const c=tmp.a.copy(torso);T(c,0,.3,.36);R.crate!.setMatrixAt(i,c);}else R.crate!.setMatrixAt(i,tmp.zero);
      const hi=slots.hair.indexOf(i),ci=slots.cap.indexOf(i),hd=slots.hard.indexOf(i),bi=slots.beanie.indexOf(i);
      if(hi>=0)R.hair!.setMatrixAt(hi,head);if(ci>=0)R.cap!.setMatrixAt(ci,head);if(hd>=0)R.hard!.setMatrixAt(hd,head);if(bi>=0)R.beanie!.setMatrixAt(bi,head);
      const si=slots.stripe.indexOf(i);if(si>=0)R.stripe!.setMatrixAt(si,torso);
      const pi=slots.pack.indexOf(i);if(pi>=0){const p=tmp.a.copy(torso);T(p,0,.36,-.21);R.pack!.setMatrixAt(pi,p);}
    }
    // Hidden people take their headwear and backpacks with them.
    for(const key of ['hair','cap','hard','beanie','stripe','pack'] as const)slots[key].forEach((i,j)=>{if(states[i].action==='hidden')R[key]!.setMatrixAt(j,tmp.zero);});
    for(const m of Object.values(R))if(m)m.instanceMatrix.needsUpdate=true;
    (window as unknown as {__npcCount?:number}).__npcCount=k;
  });
  const mesh=(key:keyof ReturnType<typeof geometries>,count:number,shadow=false,material:THREE.Material=mat)=>count>0?<instancedMesh key={key} ref={m=>{refs.current[key]=m;}} args={[geo[key],material,count]} frustumCulled={false} castShadow={shadow}/>:null;
  return <group>
    {mesh('torso',N,true)}{mesh('head',N,true)}{mesh('arm',N*4)}{mesh('leg',N*4,true)}{mesh('hand',N*2)}{mesh('shoe',N*2)}
    {mesh('hair',slots.hair.length)}{mesh('cap',slots.cap.length)}{mesh('hard',slots.hard.length)}{mesh('beanie',slots.beanie.length)}
    {mesh('stripe',slots.stripe.length,false,stripeMat)}{mesh('pack',slots.pack.length)}
    {mesh('crate',N)}{mesh('rod',N)}{mesh('line',N)}{mesh('tool',N*2)}{mesh('shadow',N,false,shadowMat)}
    {paths&&<lineSegments geometry={paths}><lineBasicMaterial color="#ff3b6b"/></lineSegments>}
  </group>;
});
