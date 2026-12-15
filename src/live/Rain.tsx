// Rain: one draw call of thin streaks that live in a box around the camera (never across the whole map).
// Drops fall in world space with the shared wind, wrap around the camera, and stretch along the relative
// velocity, so from a fast aircraft they rush past and on foot they fall softly. Intensity thins them out.
import {useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {weather} from './weather';
import {environment} from '../world/environment';

const LOW_POWER=typeof navigator!=='undefined'&&(navigator.hardwareConcurrency??8)<=4;
const COUNT=LOW_POWER?900:1800;
const vertex=`attribute vec4 aSeed;attribute vec2 aCorner;uniform vec3 uBox;uniform float uTime;uniform vec3 uVel;uniform vec3 uCamVel;uniform float uRain;varying float vAlpha;
void main(){
  vec3 p=aSeed.xyz*uBox+uVel*uTime*(.85+.3*aSeed.w);
  p=mod(p-cameraPosition+uBox*.5,uBox)-uBox*.5+cameraPosition;
  vec3 rel=uVel-uCamVel*.6;float speed=length(rel);vec3 dir=rel/max(speed,.001);
  float d=distance(p,cameraPosition),len=clamp(speed*.035,.3,2.4);
  // Build the streak in view space: along the projected fall direction, a fixed pixel-ish width across it.
  vec4 a=viewMatrix*vec4(p,1.);vec3 dv=mat3(viewMatrix)*dir;vec2 sd=dv.xy;float sl=length(sd);
  vec2 side=sl>.0001?vec2(-sd.y,sd.x)/sl:vec2(1.,0.);
  a.xyz-=dv*len*aCorner.y;a.xy+=side*aCorner.x*(.006+.0028*d); // about 1-2 px wide at any distance
  vAlpha=step(aSeed.w,uRain)*(1.-smoothstep(16.,28.,d))*smoothstep(.8,2.5,d)*mix(1.,.15,aCorner.y);
  gl_Position=projectionMatrix*a;
}`;
const fragment=`uniform vec3 uColor;varying float vAlpha;void main(){if(vAlpha<.01)discard;gl_FragColor=vec4(uColor,vAlpha*.5);}`;

export function Rain(){
  const {geometry,material}=useMemo(()=>{
    const seed=new Float32Array(COUNT*4*4),corner=new Float32Array(COUNT*4*2),idx:number[]=[];
    for(let i=0;i<COUNT;i++){const s=[Math.random(),Math.random(),Math.random(),Math.random()];
      [[-1,0],[1,0],[-1,1],[1,1]].forEach(([cx,cy],k)=>{seed.set(s,(i*4+k)*4);corner.set([cx,cy],(i*4+k)*2);});const b=i*4;idx.push(b,b+1,b+2,b+1,b+3,b+2);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(COUNT*4*3),3));
    g.setAttribute('aSeed',new THREE.BufferAttribute(seed,4));g.setAttribute('aCorner',new THREE.BufferAttribute(corner,2));g.setIndex(idx);
    const m=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,
      uniforms:{uBox:{value:new THREE.Vector3(56,40,56)},uTime:{value:0},uVel:{value:new THREE.Vector3(0,-14,0)},uCamVel:{value:new THREE.Vector3()},uRain:{value:0},uColor:{value:new THREE.Color()}}});
    return {geometry:g,material:m};
  },[]);
  const mesh=useRef<THREE.Mesh>(null!),last=useMemo(()=>({p:new THREE.Vector3(),v:new THREE.Vector3(),init:false,t:0}),[]);
  const day=useMemo(()=>new THREE.Color('#c9d2dc'),[]),night=useMemo(()=>new THREE.Color('#5b6886'),[]);
  useFrame(({camera},dtRaw)=>{
    const dt=Math.min(Math.max(dtRaw,1e-3),.1),u=material.uniforms,rain=weather.rain;
    mesh.current.visible=rain>.02;if(!mesh.current.visible){last.init=false;return;}
    // Camera velocity (smoothed), so streaks stretch toward a moving camera.
    if(!last.init){last.p.copy(camera.position);last.v.set(0,0,0);last.init=true;}
    const v=new THREE.Vector3().subVectors(camera.position,last.p).divideScalar(dt);if(v.length()>120)v.set(0,0,0);
    last.v.lerp(v,1-Math.exp(-dt*6));last.p.copy(camera.position);
    last.t+=dt;u.uTime.value=last.t;u.uRain.value=Math.min(1,rain*1.15);u.uCamVel.value.copy(last.v);
    u.uVel.value.set(weather.windX*.8,-13-weather.storm*4,weather.windZ*.8);
    u.uColor.value.copy(day).lerp(night,environment.night).multiplyScalar(1+weather.flash*1.5);
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={6} visible={false}/>;
}
