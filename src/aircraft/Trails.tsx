import {useMemo,useRef,type MutableRefObject,type RefObject} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import type {INITIAL} from './flight';
// Wingtip vapour ribbons (motion feedback in the spirit of Bruno Simon's boost trails):
// they appear in hard turns, steep pulls and boost, and fade by age. Two ribbons, two draw calls.
const POINTS=44,SPACING=.028,TIPS:[number,number,number][]=[[-4.15,-.47,-.35],[4.15,-.47,-.35]];
const vertex=`attribute float aAlpha;varying float vAlpha;void main(){vAlpha=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const fragment=`uniform vec3 uColor;varying float vAlpha;void main(){gl_FragColor=vec4(uColor,vAlpha);}`;
class Ribbon{
  pts=Array.from({length:POINTS},()=>new THREE.Vector3());ups=Array.from({length:POINTS},()=>new THREE.Vector3(0,1,0));str=new Float32Array(POINTS);
  geo=new THREE.BufferGeometry();pos=new Float32Array(POINTS*2*3);alpha=new Float32Array(POINTS*2);
  constructor(){const idx:number[]=[];for(let i=0;i<POINTS-1;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}this.geo.setIndex(idx);
    this.geo.setAttribute('position',new THREE.BufferAttribute(this.pos,3));this.geo.setAttribute('aAlpha',new THREE.BufferAttribute(this.alpha,1));}
  push(p:THREE.Vector3,up:THREE.Vector3,s:number){for(let i=POINTS-1;i>0;i--){this.pts[i].copy(this.pts[i-1]);this.ups[i].copy(this.ups[i-1]);this.str[i]=this.str[i-1];}this.pts[0].copy(p);this.ups[0].copy(up);this.str[0]=s;}
  head(p:THREE.Vector3){this.pts[0].copy(p);}
  write(){for(let i=0;i<POINTS;i++){const age=i/(POINTS-1),w=.12+age*.42,a=this.str[i]*(1-age)*(1-age)*.42;
      for(let s=0;s<2;s++){const j=(i*2+s)*3,o=(s?1:-1)*w;this.pos[j]=this.pts[i].x+this.ups[i].x*o;this.pos[j+1]=this.pts[i].y+this.ups[i].y*o;this.pos[j+2]=this.pts[i].z+this.ups[i].z*o;this.alpha[i*2+s]=a;}}
    this.geo.attributes.position.needsUpdate=true;this.geo.attributes.aAlpha.needsUpdate=true;this.geo.computeBoundingSphere();}
}
export function Trails({plane,flightRef,active}:{plane:RefObject<THREE.Group|null>;flightRef:MutableRefObject<typeof INITIAL>;active:boolean}){
  const ribbons=useMemo(()=>TIPS.map(()=>new Ribbon()),[]),acc=useRef(0),strength=useRef(0),started=useRef(false);
  const material=useMemo(()=>new THREE.ShaderMaterial({uniforms:{uColor:{value:new THREE.Color('#ffffff')}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,side:THREE.DoubleSide}),[]);
  const tmp=useMemo(()=>({p:new THREE.Vector3(),up:new THREE.Vector3()}),[]);
  useFrame((_,dt)=>{
    const g=plane.current;if(!g)return;const s=flightRef.current;g.updateMatrixWorld();
    const goal=active&&!s.grounded?Math.max(THREE.MathUtils.smoothstep(Math.abs(s.bank),.45,.7)*THREE.MathUtils.smoothstep(s.speed,24,34),THREE.MathUtils.smoothstep(Math.abs(s.pitchRate),.35,.8),s.speed>44?1:0):0;
    strength.current+=(goal-strength.current)*(1-Math.exp(-dt*4));
    tmp.up.set(1,0,0).transformDirection(g.matrixWorld);
    acc.current+=dt;const emit=acc.current>=SPACING;if(emit)acc.current=0;
    ribbons.forEach((r,i)=>{tmp.p.set(...TIPS[i]).multiplyScalar(.9).applyMatrix4(g.matrixWorld);
      if(!started.current)for(let k=0;k<POINTS;k++)r.push(tmp.p,tmp.up,0);
      if(emit)r.push(tmp.p,tmp.up,strength.current);else r.head(tmp.p);r.write();});
    started.current=true;
  });
  return <>{ribbons.map((r,i)=><mesh key={i} geometry={r.geo} material={material} frustumCulled={false} renderOrder={5}/>)}</>;
}
