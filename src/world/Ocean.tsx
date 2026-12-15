import {useEffect,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {shores} from './layout';
import {environment} from './environment';
import {weather} from '../live/weather';
import {ENV} from '../config';
import {FRAGMENT_PARS,styleUniforms} from './shading';

// Shore distance field: baked once on the CPU from the exact waterline polygons the terrain uses,
// so shallows and foam hug every coastline instead of drawing idealised ellipses.
const EXTENT=1700,SIZE=512,RANGE=90;
function bakeShoreField(){
  const data=new Uint8Array(SIZE*SIZE).fill(255),cell=EXTENT*2/SIZE;
  const polys=shores.map(s=>{const xs=s.points.map(p=>p[0]),zs=s.points.map(p=>p[1]);return {pts:s.points,x0:Math.min(...xs)-RANGE,x1:Math.max(...xs)+RANGE,z0:Math.min(...zs)-RANGE,z1:Math.max(...zs)+RANGE};});
  for(const poly of polys){
    const i0=Math.max(0,Math.floor((poly.x0+EXTENT)/cell)),i1=Math.min(SIZE-1,Math.ceil((poly.x1+EXTENT)/cell));
    const j0=Math.max(0,Math.floor((poly.z0+EXTENT)/cell)),j1=Math.min(SIZE-1,Math.ceil((poly.z1+EXTENT)/cell));
    const pts=poly.pts,n=pts.length;
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=-EXTENT+(i+.5)*cell,z=-EXTENT+(j+.5)*cell;let best=Infinity,inside=false;
      for(let a=0,b=n-1;a<n;b=a++){const [ax,az]=pts[a],[bx,bz]=pts[b];
        if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
        const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz))),ex=ax+dx*t-x,ez=az+dz*t-z;best=Math.min(best,ex*ex+ez*ez);}
      const d=inside?0:Math.min(1,Math.sqrt(best)/RANGE),k=j*SIZE+i;data[k]=Math.min(data[k],Math.round(d*255));
    }
  }
  const tex=new THREE.DataTexture(data,SIZE,SIZE,THREE.RedFormat,THREE.UnsignedByteType);
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;tex.needsUpdate=true;return tex;
}

// Water surface (adapted from the ideas in Bruno Simon's WaterSurface): colour comes from depth
// (the baked shore distance), the surface catches the same tinted drop shadows as the land, and the
// shoreline detail is stepped, toon-like ripple bands rolling in rather than a smooth blur.
const vertex=`uniform float uTime;uniform float uWave;varying vec3 vWorld;varying float vCrest;
#include <common>
#include <shadowmap_pars_vertex>
void main(){vec4 worldPosition=modelMatrix*vec4(position,1.);
  float a=worldPosition.x*.031+uTime*.62,b=worldPosition.z*.043+uTime*.47,c=(worldPosition.x-worldPosition.z)*.017-uTime*.38;
  float h=(sin(a)*.34+sin(b)*.22+sin(c)*.3)*uWave;vCrest=h;worldPosition.y+=h;vWorld=worldPosition.xyz;
  vec3 transformedNormal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*worldPosition;}`;
const fragment=`uniform float uTime;uniform float uNight;uniform sampler2D uShore;uniform vec3 uSun;uniform float uRain;
varying vec3 vWorld;varying float vCrest;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${FRAGMENT_PARS.replace('varying vec3 vStyWorld;','')}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.07+3.1)*.3+noise(p*4.3-1.7)*.15;}
// Directional wave slopes: a few travelling wave trains (each bent by noise so they never look like a grid).
vec2 waveGrad(vec2 p,float t,float detail){
  vec2 g=vec2(0.);float warp=noise(p*.02+t*.02)*6.28;
  const int N=5;
  vec2 dirs[5];dirs[0]=vec2(.8,.6);dirs[1]=vec2(-.35,.94);dirs[2]=vec2(.96,-.28);dirs[3]=vec2(-.7,-.71);dirs[4]=vec2(.2,-.98);
  float freq=.11,amp=.9,speed=.9;
  for(int i=0;i<N;i++){vec2 dd=dirs[i];float ph=dot(dd,p)*freq+t*speed+warp*(.3+.15*float(i));g+=dd*cos(ph)*freq*amp*(i>1?detail:1.);freq*=1.85;amp*=.52;speed*=1.3;}
  return g;
}
void main(){
  vec2 uv=(vWorld.xz+${EXTENT.toFixed(1)})/${(EXTENT*2).toFixed(1)};
  float d=${RANGE.toFixed(1)}*texture2D(uShore,uv).r;
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)d=${RANGE.toFixed(1)};
  float camDist=distance(cameraPosition,vWorld),near=1.-smoothstep(40.,260.,camDist),detail=1.-smoothstep(60.,420.,camDist);
  vec2 q=vWorld.xz*.09;float n1=fbm(q+vec2(uTime*.06,uTime*.035)),n2=fbm(q*1.9-vec2(uTime*.045,-uTime*.07));
  // Normal: travelling wave trains + fine noise ripples; high frequencies fade with distance (no shimmer).
  vec2 g=waveGrad(vWorld.xz,uTime,detail)*.55;
  g+=vec2((n1-.5)*.2+(n2-.5)*.14,(n2-.5)*.2-(n1-.5)*.12)*(.35+.65*detail);
  g+=vec2(cos(vWorld.x*.031+uTime*.62)*.031*.34,cos(vWorld.z*.043+uTime*.47)*.043*.22)*1.5; // the big swell
  vec3 normal=normalize(vec3(-g.x,1.,-g.y));
  float depth=smoothstep(0.,62.,d),deepVar=fbm(vWorld.xz*.004+uTime*.004);
  vec3 shallow=mix(vec3(.16,.74,.62),vec3(.03,.13,.22),uNight),mid=mix(vec3(.025,.36,.47),vec3(.012,.06,.16),uNight),deep=mix(vec3(.01,.088,.205),vec3(.004,.018,.075),uNight);
  vec3 color=mix(shallow,mid,smoothstep(0.,.33,depth));color=mix(color,deep,smoothstep(.28,1.,depth));
  // Sandy glow right at the shore, before the colour sinks to teal.
  color=mix(color,mix(vec3(.55,.8,.62),vec3(.08,.18,.26),uNight),(1.-smoothstep(1.,9.,d))*.45);
  color*=.88+deepVar*.24;
  // Light through wave crests (a turquoise lift on the swell facing the viewer).
  vec3 view=normalize(cameraPosition-vWorld);
  float sss=pow(max(dot(view,-uSun)*.5+.5,0.),2.)*smoothstep(-.1,.6,vCrest);
  color+=mix(vec3(.02,.2,.17),vec3(.0,.03,.06),uNight)*sss*(1.-depth*.5);
  float facets=step(.55,fbm(vWorld.xz*vec2(.045,.1)+vec2(uTime*.11,uTime*.04)));
  color*=1.+(facets-.5)*.06*near;
  float dash=step(.8,noise(vWorld.xz*vec2(.12,.35)+vec2(uTime*.3,0.)))*step(.6,n1)*near*smoothstep(10.,30.,d);
  float shadow=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    shadow=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
  #endif
  color=mix(color*uStyShadow*.85,color*mix(vec3(1.),uStyLight,.35),shadow);
  // Reflection of the actual sky (sun or moon glow included), strongest at grazing angles.
  float fresnel=.02+.98*pow(1.-max(dot(view,normal),0.),5.);
  vec3 refl=reflect(-view,normal);refl.y=abs(refl.y);
  vec3 sky=skyColor(refl);
  color=mix(color,sky,clamp(fresnel*.85,0.,mix(.62,.75,uNight)));
  // Sun / moon glitter: a broad sheen plus sharp sparkles that the bloom picks up.
  vec3 h=safeHalf(uSun,view);float nh=max(dot(normal,h),0.);
  vec3 glint=mix(vec3(1.,.88,.66),vec3(.7,.8,1.),uNight);
  float sparkle=step(.45,noise(vWorld.xz*1.3+uTime*1.7))*step(.4,n1);
  color+=glint*(pow(nh,80.)*.16+pow(nh,500.)*mix(3.2,2.2,uNight)*(.35+.65*sparkle)*(.4+.6*detail))*shadow*mix(1.,.8,uNight);
  // Lamp reflections: warm shimmering streaks under every nearby light at night.
  // (Capped: a lamp right above the water used to add enough to bloom into a white-hot blob.)
  if(uLampNight>.01){vec3 lampAdd=vec3(0.);for(int i=0;i<12;i++){vec4 lp=uLamps[i];vec3 dv=lp.xyz-vWorld;float d2=dot(dv.xz,dv.xz);if(d2>900.)continue;
    vec3 lh=safeHalf(normalize(dv),view);lampAdd+=vec3(1.,.72,.4)*lp.w*uLampNight*(pow(max(dot(normal,lh),0.),40.)*1.2+.22/(1.+d2*.1))*(1.-smoothstep(300.,900.,d2));}
    color+=lampAdd/(1.+max(max(lampAdd.r,lampAdd.g),lampAdd.b)*.8);}
  // Rain on the water: little rings opening and fading near the camera (one per cell, cheap).
  if(uRain>.01){float cd=length(vWorld.xz-cameraPosition.xz);if(cd<75.){vec2 g=vWorld.xz*.6,id=floor(g),f=fract(g)-.5;
    float ph=fract(sin(dot(id,vec2(12.9898,78.233)))*43758.5453),tt=fract(uTime*1.25+ph);vec2 o=vec2(ph,fract(ph*7.31))-.5;
    float ring=smoothstep(.07,0.,abs(length(f-o*.5)-tt*.42))*(1.-tt)*step(ph,.25+uRain*.75);
    color+=mix(vec3(.6,.68,.74),vec3(.2,.25,.34),uNight)*ring*uRain*.45*(1.-cd/75.);}}
  float lip=1.-step(1.4+(n2-.5)*1.6,d);
  float band=fract(d*.16-uTime*.32+n1*.35);
  float ripple=step(.86,band)*(1.-smoothstep(4.,18.,d))*step(.3,n1+(1.-d/18.)*.25);
  float crest=step(.73,n1*.7+vCrest*.35)*smoothstep(14.,40.,d)*.45*(.4+.6*near);
  float foam=max(max(lip,ripple*.85),max(crest,dash*.35));
  vec3 foamColor=mix(vec3(.96,.97,.93),vec3(.42,.52,.68),uNight)*mix(uStyShadow*1.15,vec3(1.),shadow);
  color=mix(color,foamColor,clamp(foam,0.,1.)*.9);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  #ifdef USE_FOG
  gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(styFogColor(vWorld),1.)).rgb,styFogAmount(vWorld,fogNear,fogFar));
  #endif
}`;
export function Ocean(){
  const mesh=useRef<THREE.Mesh>(null!);
  const shore=useMemo(bakeShoreField,[]);
  useEffect(()=>()=>shore.dispose(),[shore]);
  const material=useMemo(()=>{const uniforms=THREE.UniformsUtils.merge([THREE.UniformsLib.lights,THREE.UniformsLib.fog,{uTime:{value:0},uNight:{value:0},uWave:{value:ENV.waveStrength},uSun:{value:new THREE.Vector3()},uRain:{value:0}}]);
    // Shared (not cloned) so the day/night blend reaches the water with no extra bookkeeping.
    Object.assign(uniforms,styleUniforms,{uShore:{value:shore}});
    return new THREE.ShaderMaterial({lights:true,fog:true,vertexShader:vertex,fragmentShader:fragment,uniforms});},[shore]);
  useEffect(()=>()=>material.dispose(),[material]);
  useFrame(({camera})=>{
    const u=material.uniforms;u.uTime.value=environment.time;u.uWave.value=ENV.waveStrength*weather.waves;u.uRain.value=weather.rain;u.uNight.value=environment.night;u.uSun.value.copy(environment.lightDir);
    // The sea follows the camera in whole grid steps so the horizon never ends and the waves never swim.
    const step=50;mesh.current.position.set(Math.round(camera.position.x/step)*step,0,Math.round(camera.position.z/step)*step);
  });
  return <mesh ref={mesh} rotation-x={-Math.PI/2} renderOrder={-1} material={material} receiveShadow><planeGeometry args={[9000,9000,180,180]}/></mesh>;
}
