import {useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import type {INITIAL} from '../aircraft/flight';
// Screen-space speed lines, after Bruno Simon's View.speedLines (MIT): thin streaks around the edges of the
// screen that stretch toward the aircraft at high speed or on boost. Drawn in clip space, no depth test.
const COUNT=56;
const vertex=`attribute vec2 aStart;attribute vec2 aVert;attribute float aRand;uniform vec2 uTarget;uniform float uTime;uniform float uStrength;uniform float uAspect;varying float vAlpha;
void main(){
  float osc=fract(uTime*(1.1+aRand*.8)+aRand*7.);
  vec2 toT=uTarget-aStart;
  vec2 tail=aStart+toT*osc*.35;vec2 head=tail+toT*(.08+.14*aRand)*uStrength;
  vec2 p=mix(tail,head,aVert.x);
  vec2 dir=normalize(toT*vec2(uAspect,1.));vec2 side=vec2(-dir.y,dir.x)/vec2(uAspect,1.);
  p+=side*aVert.y*.0022*(1.-aVert.x*.8);
  vAlpha=uStrength*sin(osc*3.14159)*(.35+.65*aRand)*mix(.2,1.,aVert.x);
  gl_Position=vec4(p,0.,1.);
}`;
const fragment=`varying float vAlpha;void main(){gl_FragColor=vec4(1.,1.,1.,vAlpha*.5);}`;
export function SpeedLines({flightRef,plane,active}:{flightRef:MutableRefObject<typeof INITIAL>;plane:React.RefObject<THREE.Group|null>;active:boolean}){
  const geometry=useMemo(()=>{
    const start:number[]=[],vert:number[]=[],rand:number[]=[],idx:number[]=[];
    for(let i=0;i<COUNT;i++){const a=Math.random()*Math.PI*2,r=.75+Math.random()*.6,sx=Math.cos(a)*r*1.4,sy=Math.sin(a)*r,rn=Math.random();
      for(const [x,y] of [[0,-1],[0,1],[1,-1],[1,1]]){start.push(sx,sy);vert.push(x,y);rand.push(rn);}const b=i*4;idx.push(b,b+1,b+2,b+1,b+3,b+2);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(COUNT*12),3));
    g.setAttribute('aStart',new THREE.Float32BufferAttribute(start,2));g.setAttribute('aVert',new THREE.Float32BufferAttribute(vert,2));g.setAttribute('aRand',new THREE.Float32BufferAttribute(rand,1));g.setIndex(idx);return g;},[]);
  const material=useMemo(()=>new THREE.ShaderMaterial({uniforms:{uTarget:{value:new THREE.Vector2()},uTime:{value:0},uStrength:{value:0},uAspect:{value:1}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending}),[]);
  const mesh=useRef<THREE.Mesh>(null!),v=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera,size,clock},dt)=>{
    const s=flightRef.current,goal=active&&!s.grounded?THREE.MathUtils.smoothstep(s.speed,40,50):0;const u=material.uniforms;
    u.uStrength.value+=(goal-u.uStrength.value)*(1-Math.exp(-dt*2));mesh.current.visible=u.uStrength.value>.01;
    if(plane.current){v.setFromMatrixPosition(plane.current.matrixWorld).project(camera);u.uTarget.value.set(v.x,v.y);}
    u.uTime.value=clock.elapsedTime;u.uAspect.value=size.width/size.height;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={20}/>;
}
