import {useEffect,useMemo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {regions,fillers,buildings,terrainHeight,hills,hillHeight,LABELS,PLATEAU} from './layout';
import {paved} from './props';
import {groundColor} from './ground';
import {environment} from './environment';
import {FRAGMENT_PARS,styleUniforms} from './shading';
// Grass field, adapted from Bruno Simon's folio-2025 Grass.js (MIT): a fixed grid of single-triangle
// blades that wraps around a moving centre, each blade turned to face the camera, coloured by the ground
// beneath it, with darker shadowed roots and lit tips, swaying in the wind. Added here: a baked mask so
// grass only grows on islands (never on paths, runways or roofs), and propwash from the aircraft.
const EXTENT=720,SIZE=1024,MAX_H=32,GRID=280,FIELD=200;

function bakeMask(){
  const color=new Uint8Array(SIZE*SIZE*4),height=new Uint8Array(SIZE*SIZE),cell=EXTENT*2/SIZE,c=new THREE.Color();
  const islands=[...regions,...fillers.filter(f=>f.kind!=='far'&&f.kind!=='reef'&&f.kind!=='stacks')];
  const rough=hills.filter(h=>h.kind!=='dome');
  const labels=regions.flatMap(r=>(LABELS[r.id as keyof typeof LABELS]??[]).map(l=>({x:r.x+l.x,z:r.z+l.z,w:l.w})));
  for(const is of islands){
    const i0=Math.max(0,Math.floor((is.x-is.rx*1.1+EXTENT)/cell)),i1=Math.min(SIZE-1,Math.ceil((is.x+is.rx*1.1+EXTENT)/cell));
    const j0=Math.max(0,Math.floor((is.z-is.rz*1.1+EXTENT)/cell)),j1=Math.min(SIZE-1,Math.ceil((is.z+is.rz*1.1+EXTENT)/cell));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=-EXTENT+(i+.5)*cell,z=-EXTENT+(j+.5)*cell;
      if(((x-is.x)/is.rx)**2+((z-is.z)/is.rz)**2>1.1)continue;
      const y=terrainHeight(x,z);let d=THREE.MathUtils.smoothstep(y,4.7,5.35);if(d<=0)continue;
      for(const h of rough){if(Math.abs(x-h.x)<h.rx&&Math.abs(z-h.z)<h.rz&&hillHeight(h,x,z)>PLATEAU+.8){d=0;break;}}
      if(d>0&&paved.some(p=>x>p[0]-.6&&x<p[2]+.6&&z>p[1]-.6&&z<p[3]+.6))d=0;
      if(d>0&&buildings.some(b=>Math.abs(x-b.x)<b.w/2+1.8&&Math.abs(z-b.z)<b.d/2+1.8))d=0;
      if(d>0&&labels.some(l=>Math.abs(x-l.x)<l.w*.55+1&&Math.abs(z-l.z)<l.w*.2+1.5))d=0;
      if(d<=0)continue;
      const k=j*SIZE+i;groundColor(Math.max(y,PLATEAU),x,z,c);
      c.convertLinearToSRGB();color[k*4]=c.r*255;color[k*4+1]=c.g*255;color[k*4+2]=c.b*255;color[k*4+3]=d*255;height[k]=Math.min(255,y/MAX_H*255);
    }
  }
  const tex=(data:Uint8Array,format:THREE.PixelFormat,srgb:boolean)=>{const t=new THREE.DataTexture(data,SIZE,SIZE,format,THREE.UnsignedByteType);t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;};
  return {color:tex(color,THREE.RGBAFormat,true),height:tex(height,THREE.RedFormat,false)};
}

function bladeGeometry(){
  // One triangle per blade. position.y packs the corner index (0 tip, 1 left, 2 right) + a random fraction.
  const pos=new Float32Array(GRID*GRID*9),cell=FIELD/GRID;let k=0;
  for(let i=0;i<GRID;i++)for(let j=0;j<GRID;j++){const x=(i/GRID-.5)*FIELD+cell*(.5+(Math.random()-.5)),z=(j/GRID-.5)*FIELD+cell*(.5+(Math.random()-.5)),r=Math.random()*.9;
    for(let c=0;c<3;c++){pos[k++]=x;pos[k++]=c+r;pos[k++]=z;}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1e6);return g;
}

const vertex=`uniform vec2 uWindDir;uniform vec2 uCenter;uniform float uTime;uniform sampler2D uMask;uniform sampler2D uHeight;uniform vec3 uPlane;
varying vec3 vColor;varying float vTip;varying vec3 vWorld;
#include <common>
#include <shadowmap_pars_vertex>
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  float corner=floor(position.y),rnd=fract(position.y);
  vec2 p=position.xz-uCenter;p=mod(p+${(FIELD/2).toFixed(1)},${FIELD.toFixed(1)})-${(FIELD/2).toFixed(1)};vec2 w=p+uCenter;
  vec2 uv=(w+${EXTENT.toFixed(1)})/${(EXTENT*2).toFixed(1)};
  vec4 m=texture2D(uMask,uv);float base=texture2D(uHeight,uv).r*${MAX_H.toFixed(1)};
  float edge=1.-smoothstep(.55,.98,length(p)/${(FIELD/2).toFixed(1)});
  // Level of detail by camera distance: slim, short blades up close (no "spikes" in front of the lens),
  // broader ones mid-range for coverage, and a fade to the painted ground beyond ~110 m (no shimmer).
  float camD=distance(vec3(w.x,base,w.y),cameraPosition),lod=smoothstep(6.,70.,camD),far=1.-smoothstep(80.,115.,camD);
  float density=m.a*edge*far;
  float h=mix(.7,1.15,lod)*(.5+rnd*.9)*(.65+.7*noise(w*.035))*density;
  vec2 toCam=normalize(w-cameraPosition.xz+1e-4),side=vec2(-toCam.y,toCam.x);
  vec3 pos=vec3(w.x,base,w.y);float tip=corner<.5?1.:0.;
  if(corner<.5)pos.y+=h;else pos.xz+=side*mix(.07,.24,lod)*(corner<1.5?1.:-1.)*density;
  // Wind: a travelling gust field bends the tips.
  float gust=sin(uTime*1.6+w.x*.09+w.y*.05)*.5+.5*sin(uTime*.7+w.y*.03);
  pos.xz+=uWindDir*(gust*.55+.35)*h*.45*tip;
  // Propwash: the aircraft flattens the grass beneath it when it flies low.
  vec2 away=w-uPlane.xz;float dist=length(away),wash=(1.-smoothstep(2.,16.,dist))*(1.-smoothstep(4.,24.,uPlane.y-base));
  pos.xz+=normalize(away+1e-4)*wash*h*1.1*tip;pos.y-=wash*h*.4*tip;
  if(density<.2)pos.y-=500.;
  vColor=m.rgb*(.92+.16*rnd);vTip=tip;vWorld=pos;
  vec4 worldPosition=vec4(pos,1.);vec3 transformedNormal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
}`;
const fragment=`varying vec3 vColor;varying float vTip;varying vec3 vWorld;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${FRAGMENT_PARS.replace('varying vec3 vStyWorld;','')}
void main(){
  float shadow=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    shadow=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
  #endif
  vec3 L=vec3(0.,1.,0.);
  #if NUM_DIR_LIGHTS > 0
    L=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
  #endif
  // Roots sit in shade, tips catch the light (as in Bruno's grass).
  float lit=min(smoothstep(-.2,.9,L.y),shadow)*mix(.55,1.,vTip);
  vec3 base=vColor*mix(.7,1.12,vTip);
  vec3 shade=base*mix(vec3(.62),uStyShadow,.62)*.9+uStyShadow*.025;
  vec3 color=mix(shade,base*uStyLight,lit);
  // Tips glow a little when the sun is behind them; lamps pool warm light at night.
  vec3 V=normalize(cameraPosition-vWorld);color+=base*uStyLight*pow(max(dot(-V,L),0.),4.)*.3*vTip*shadow;
  color+=base*lampLight(vWorld,vec3(0.,1.,0.))*1.6;
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  #ifdef USE_FOG
  gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(styFogColor(vWorld),1.)).rgb,styFogAmount(vWorld,fogNear,fogFar));
  #endif
}`;

export function Grass(){
  const mask=useMemo(bakeMask,[]),geometry=useMemo(bladeGeometry,[]);
  const material=useMemo(()=>{const uniforms=THREE.UniformsUtils.merge([THREE.UniformsLib.lights,THREE.UniformsLib.fog,{uCenter:{value:new THREE.Vector2()},uTime:{value:0},uPlane:{value:new THREE.Vector3(0,999,0)}}]);
    Object.assign(uniforms,{uMask:{value:mask.color},uHeight:{value:mask.height}},styleUniforms);
    return new THREE.ShaderMaterial({lights:true,fog:true,side:THREE.DoubleSide,vertexShader:vertex,fragmentShader:fragment,uniforms});},[mask]);
  useEffect(()=>()=>{mask.color.dispose();mask.height.dispose();geometry.dispose();material.dispose();},[mask,geometry,material]);
  const dir=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera})=>{
    // Centre the field ahead of the camera on the ground it is looking at.
    camera.getWorldDirection(dir);dir.y=0;if(dir.lengthSq()<1e-6)dir.set(0,0,-1);dir.normalize();
    const ahead=THREE.MathUtils.clamp(camera.position.y*.9,30,70);
    const u=material.uniforms;u.uCenter.value.set(camera.position.x+dir.x*ahead,camera.position.z+dir.z*ahead);u.uTime.value=environment.time;
    u.uPlane.value.set(environment.x,environment.planeY,environment.z);
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} receiveShadow/>;
}
