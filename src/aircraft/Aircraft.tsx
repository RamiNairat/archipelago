import {useEffect,useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {INITIAL} from './flight';
import {environment} from '../world/environment';
import {travel,FOLLOW_MODES} from '../traversal/traversal';
// A stylised low-wing trainer: lathed fuselage, tapered bevelled wings, fixed spatted gear,
// animated control surfaces, a real propeller that hands over to a blur disc at speed, nav lights.
import {save,useSaved} from '../save';
// Accent colour is the player's saved plane colour (default: the site's aviation orange).
const cream='#f2ecd8',orange=save.get().planeColor,teal='#2d4843',metal='#9aa49e';
function planform(points:[number,number][],depth:number,bevel=.06){
  const s=new THREE.Shape();points.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,curveSegments:4});g.translate(0,0,-depth/2);return g;
}
function useGeometries(){
  return useMemo(()=>{
    // Fuselage profile (radius vs. length), lathed around y then laid along z (nose at -z).
    const prof:[number,number][]=[[0,-2.75],[.52,-2.72],[.74,-2.45],[.86,-1.7],[.9,-.6],[.82,.6],[.6,1.8],[.36,3],[.2,3.55],[0,3.62]];
    const fuselage=new THREE.LatheGeometry(prof.map(([r,y])=>new THREE.Vector2(r,y)),14);fuselage.rotateX(Math.PI/2);fuselage.scale(1,1.08,1);
    // Wing: top-view planform (x = span, y = chord), extruded as thickness.
    const wing=planform([[0,-.95],[4.25,-.62],[4.6,-.4],[4.62,.2],[4.35,.42],[0,.8]],.16,.07);wing.rotateX(Math.PI/2);
    const tip=planform([[3.7,-.66],[4.25,-.62],[4.6,-.4],[4.62,.2],[4.35,.42],[3.7,.48]],.2,.07);tip.rotateX(Math.PI/2);
    const aileron=planform([[0,0],[1.5,0],[1.5,.34],[0,.38]],.08,.02);aileron.rotateX(Math.PI/2);
    const stab=planform([[0,-.55],[1.55,-.3],[1.7,-.05],[1.55,.2],[0,.28]],.1,.04);stab.rotateX(Math.PI/2);
    const elevator=planform([[0,0],[1.5,0],[1.4,.32],[0,.36]],.07,.02);elevator.rotateX(Math.PI/2);
    const fin=planform([[0,0],[1.35,0],[1.35,1.5],[1.02,1.62],[.3,.5]],.11,.04);fin.rotateY(-Math.PI/2);
    const rudder=planform([[0,0],[.42,0],[.42,1.5],[0,1.55]],.07,.02);rudder.rotateY(-Math.PI/2);
    const canopy=new THREE.SphereGeometry(1,16,10,0,Math.PI*2,0,Math.PI/2);canopy.scale(.62,.62,1.35);
    const spat=new THREE.SphereGeometry(1,12,8);spat.scale(.26,.3,.62);
    const blade=planform([[-.09,0],[.11,0],[.08,1.55],[0,1.62],[-.07,1.55]],.05,.02);
    const disc=new THREE.CircleGeometry(1.7,28);
    const cowl=new THREE.CylinderGeometry(.72,.84,.7,14,1,true);cowl.rotateX(Math.PI/2);
    return {fuselage,wing,tip,aileron,stab,elevator,fin,rudder,canopy,spat,blade,disc,cowl};
  },[]);
}
/** The player's aircraft. Other explorers' planes pass `remote` (driven by their relayed pose) and their own `accent`. */
export function Aircraft({flying,flightRef,accent=orange,remote=false}:{flying:boolean;flightRef:MutableRefObject<typeof INITIAL>;accent?:string;remote?:boolean}){
  const g=useGeometries();
  const prop=useRef<THREE.Group>(null!),blades=useRef<THREE.Group>(null!),disc=useRef<THREE.MeshBasicMaterial>(null!),body=useRef<THREE.Group>(null!);
  const ail=useRef<(THREE.Group|null)[]>([]),elev=useRef<THREE.Group>(null!),rud=useRef<THREE.Group>(null!);
  const spin=useRef(0),nav=useRef<(THREE.MeshBasicMaterial|null)[]>([]),glow=useRef<(THREE.SpriteMaterial|null)[]>([]),strobe=useRef<THREE.MeshBasicMaterial>(null!);
  const glowTex=useMemo(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d')!;const gr=x.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.5)');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);},[]);
  const mats=useMemo(()=>({cream:new THREE.MeshStandardMaterial({color:cream,roughness:.55}),orange:new THREE.MeshStandardMaterial({color:accent,roughness:.6}),teal:new THREE.MeshStandardMaterial({color:teal,roughness:.5}),
    glass:new THREE.MeshStandardMaterial({color:'#20383a',roughness:.12,metalness:.3,envMapIntensity:1}),metal:new THREE.MeshStandardMaterial({color:metal,roughness:.45,metalness:.4}),dark:new THREE.MeshStandardMaterial({color:'#2a3431',roughness:.7})}),[]);
  // A new colour from the settings panel (or another explorer's recolour) repaints without a rebuild.
  useEffect(()=>{mats.orange.color.set(accent);},[mats,accent]);
  useFrame(({clock},dt)=>{
    const s=flightRef.current,t=clock.elapsedTime,m=travel.mode;
    // Flying: prop speed follows the throttle exactly. Parked: a lazy idle, then it winds down once the pilot climbs out.
    // The prop follows the engine: idle ~10 rad/s, up with throttle; it winds down once the pilot climbs out and
    // spins back up (engine start) when they get back in.
    const goal=remote?(s.throttle>0?10+s.throttle*95:0):!flying?(s.speed>1?8:2.5):FOLLOW_MODES.includes(m)?0:10+Math.abs(s.throttle)*95; // reverse pitch: the prop still spins the same way
    spin.current+=(goal-spin.current)*(1-Math.exp(-dt*(goal>spin.current?2.4:.8)));const rpm=spin.current;
    prop.current.rotation.z+=dt*rpm;
    const blur=THREE.MathUtils.smoothstep(rpm,25,60);disc.current.opacity=blur*.14;blades.current.visible=blur<.92;
    // Engine vibration grows with throttle; control surfaces follow the pilot's rates.
    const v=remote?0:flying&&!s.grounded?.002+s.throttle*.004:s.grounded&&s.speed>.5?.003+Math.min(1,s.speed/25)*.007:0; // engine buzz aloft, runway rumble on the wheelsbody.current.position.set(Math.sin(t*23)*v,Math.cos(t*19)*v,0);
    const roll=THREE.MathUtils.clamp(s.rollRate*.35,-.45,.45),spoil=remote?0:(s.grounded?0:(s.brake??0))*.42;ail.current.forEach((a,i)=>{if(a)a.rotation.x=(i?roll:-roll)-spoil;}); // both ailerons up = airbrake
    elev.current.rotation.x=THREE.MathUtils.clamp(-s.pitchRate*.5,-.4,.4);rud.current.rotation.y=THREE.MathUtils.clamp(s.rollRate*.2,-.3,.3);
    const n=environment.night;nav.current.forEach(m=>{if(m)m.opacity=.55+n*.45;});glow.current.forEach(m=>{if(m)m.opacity=.08+n*.8;});
    strobe.current.opacity=(Math.sin(t*6.5)>.93?1:.15)*(.4+n*.6);
  });
  const navLight=(i:number,pos:[number,number,number],color:string)=><group position={pos}><mesh><sphereGeometry args={[.11,8,6]}/><meshBasicMaterial ref={m=>{nav.current[i]=m;}} color={color} transparent/></mesh><sprite scale={[1.6,1.6,1.6]}><spriteMaterial ref={m=>{glow.current[i]=m;}} map={glowTex} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending}/></sprite></group>;
  return <group scale={.9}><group ref={body}>
    <mesh geometry={g.fuselage} material={mats.cream} castShadow/>
    {/* Accent stripe and belly band */}
    <mesh position={[0,-.05,.4]} scale={[1.005,1.02,1]} rotation-x={Math.PI/2}><cylinderGeometry args={[.86,.72,.36,14,1,true]}/><meshStandardMaterial color={accent} roughness={.6} side={THREE.DoubleSide}/></mesh>
    <mesh geometry={g.cowl} material={mats.orange} position={[0,0,-2.45]} castShadow/>
    <mesh position={[0,0,-2.1]} rotation-x={Math.PI/2}><cylinderGeometry args={[.9,.9,.08,14]}/><meshStandardMaterial color={teal}/></mesh>
    {[-1,1].map(s=><mesh key={s} position={[s*.62,-.45,-2]} rotation-x={Math.PI/2}><cylinderGeometry args={[.06,.07,.5,6]}/><meshStandardMaterial color="#555"/></mesh>)}
    <mesh geometry={g.canopy} material={mats.glass} position={[0,.62,-.45]} castShadow/>
    <mesh position={[0,.66,-.45]} scale={[.64,.64,1]}><torusGeometry args={[1,.035,4,20,Math.PI]}/><meshStandardMaterial color={cream}/></mesh>
    {/* Wings with dihedral, orange tips and animated ailerons */}
    {[-1,1].map((side,i)=><group key={side} position={[0,-.42,-.35]} rotation-z={side*.07} scale={[side,1,1]}>
      <mesh geometry={g.wing} material={mats.cream} castShadow receiveShadow/>
      <mesh geometry={g.tip} material={mats.orange} position={[0,.002,0]}/>
      <group ref={a=>{ail.current[i]=a;}} position={[2.4,0,.46]}><mesh geometry={g.aileron} material={mats.cream}/></group>
      <mesh position={[.95,-.02,-.2]} rotation-z={side>0?0:0}><boxGeometry args={[.06,.02,1.1]}/><meshStandardMaterial color={teal}/></mesh>
    </group>)}
    {navLight(0,[-4.52,-.12,-.35],'#ff4d3a')}{navLight(1,[4.52,-.12,-.35],'#4dff8f')}{navLight(2,[0,1.72,3.5],'#ffffff')}
    <mesh position={[0,.98,.2]}><sphereGeometry args={[.08,8,6]}/><meshBasicMaterial ref={strobe} color="#ff3b2a" transparent/></mesh>
    {/* Tail */}
    {[-1,1].map(side=><group key={side} position={[0,.12,2.9]} scale={[side,1,1]}><mesh geometry={g.stab} material={mats.cream} castShadow/></group>)}
    <group ref={elev} position={[0,.12,3.28]}>{[-1,1].map(side=><group key={side} scale={[side,1,1]}><mesh geometry={g.elevator} material={mats.orange}/></group>)}</group>
    <group position={[0,.3,2.08]}><mesh geometry={g.fin} material={mats.orange} castShadow/></group>
    <group ref={rud} position={[0,.3,3.43]}><mesh geometry={g.rudder} material={mats.cream}/></group>
    
    {/* Fixed tricycle gear with wheel spats */}
    {[-1,1].map(side=><group key={side} position={[side*1.35,-.5,-.55]}><mesh position={[side*-.12,-.35,0]} rotation-z={side*.35}><boxGeometry args={[.1,.8,.2]}/><meshStandardMaterial color={metal}/></mesh><mesh geometry={g.spat} material={mats.orange} position={[side*.05,-.82,0]} castShadow/><mesh position={[side*.05,-.9,0]} rotation-z={Math.PI/2}><cylinderGeometry args={[.25,.25,.16,12]}/><meshStandardMaterial color="#26302d"/></mesh></group>)}
    <group position={[0,-.7,-1.9]}><mesh position={[0,-.32,0]}><boxGeometry args={[.08,.74,.08]}/><meshStandardMaterial color={metal}/></mesh><mesh position={[0,-.75,0]} rotation-z={Math.PI/2}><cylinderGeometry args={[.2,.2,.12,12]}/><meshStandardMaterial color="#26302d"/></mesh></group>
    {/* Propeller */}
    <group ref={prop} position={[0,0,-2.88]}>
      <mesh rotation-x={-Math.PI/2}><coneGeometry args={[.3,.7,12]}/><meshStandardMaterial color={cream} roughness={.4}/></mesh>
      <group ref={blades}>{[0,1].map(i=><mesh key={i} geometry={g.blade} material={mats.dark} rotation={[0,.35,i*Math.PI]}/>)}</group>
      <mesh geometry={g.disc} position={[0,0,.02]}><meshBasicMaterial ref={disc} color="#e9eee8" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide}/></mesh>
    </group>
  </group></group>;
}
/** The player's own aircraft, in the colour chosen in the settings panel. */
export function PlayerAircraft(props:{flying:boolean;flightRef:MutableRefObject<typeof INITIAL>}){
  const accent=useSaved(s=>s.planeColor);return <Aircraft {...props} accent={accent}/>;
}
