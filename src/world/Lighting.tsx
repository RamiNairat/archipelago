import {useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {environment} from './environment';
import {applyNight} from './materials';
import {updateLampHalo} from './Scenery';
import {styleUniforms,SKY_GLSL,lampRegistry} from './shading';
import {travel,FOLLOW_MODES,ON_BOAT} from '../traversal/traversal';
import {ENV} from '../config';
import {weather,updateWeather} from '../live/weather';

// Day cycle presets (after Bruno Simon's DayCycles): every look-defining value lives in one preset and
// the whole world blends between presets together — sky, fog, light, tinted shadow, bounce.
type Preset={zenith:THREE.Color;horizon:THREE.Color;light:THREE.Color;shadow:THREE.Color;bounce:THREE.Color;glow:THREE.Color;fogNear:number;fogFar:number;dir:THREE.Vector3};
const C=(h:string)=>new THREE.Color(h);
const L=(h:string,k:number)=>new THREE.Color(h).multiplyScalar(k);
// zenith/horizon are now the two radial fog colours (screen centre → screen edges), as in Bruno Simon's presets.
const PRESETS:{day:Preset;night:Preset}={
  // Day: warm, slightly low sun (longer, more sculptural shadows), mint haze to a lavender-blue zenith.
  day:{zenith:C('#8c93ec'),horizon:C('#a8ebe0'),light:L('#ffdcb8',1.18),shadow:C('#6f5ce0'),bounce:C('#cfc048'),glow:L('#ffcf94',1),fogNear:ENV.fogNear,fogFar:ENV.fogFar,dir:new THREE.Vector3(-.8,.44,-.14).normalize()},
  // Night: deep indigo overhead, a luminous blue band at the horizon, cool moonlight with a violet shade.
  night:{zenith:C('#0e0c2c'),horizon:C('#28407e'),light:L('#7d8cff',.7),shadow:C('#3522b4'),bounce:C('#2c2f6a'),glow:L('#8a9cff',.55),fogNear:ENV.fogNear*.6,fogFar:ENV.fogFar*.72,dir:new THREE.Vector3(.45,.55,-.66).normalize()},
};

const skyVertex=`varying vec3 vDir;void main(){vDir=normalize(position);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_Position.z=gl_Position.w;}`;
const skyFragment=`uniform vec3 uSkyZenith;uniform vec3 uSkyHorizon;uniform vec3 uSkyGlow;uniform vec3 uSunDir;uniform float uSkyNight;uniform float uTime;uniform float uCover;uniform float uFlash;varying vec3 vDir;
${SKY_GLSL}
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return n2(p)*.5+n2(p*2.1+1.7)*.28+n2(p*4.3-3.1)*.14+n2(p*8.7)*.08;}
void main(){vec3 d=normalize(vDir);
  vec3 c=skyColor(d);
  // Sun disc / moon disc (bright enough to bloom).
  float s=dot(d,uSunDir);
  c+=mix(vec3(1.4,1.2,.95),vec3(.9,.95,1.2),uSkyNight)*smoothstep(mix(.9988,.9993,uSkyNight),mix(.9993,.9996,uSkyNight),s)*mix(1.6,1.3,uSkyNight)*(1.-smoothstep(.45,.85,uCover));
  // High wispy cirrus, projected onto a plane above the world, lit by the sun side.
  if(d.y>0.){vec2 cp=d.xz/(d.y+.12)*.9+vec2(uTime*.004,uTime*.002);
    // Weather thickens the high cloud (uCover): wisps when clear, a soft grey deck when overcast.
    float w=fbm(cp*vec2(1.,2.6))*fbm(cp*.6+4.);w=smoothstep(.2+.12*uSkyNight-uCover*.2,.5+.08*uSkyNight-uCover*.12,w)*smoothstep(0.,.25,d.y)*(1.-smoothstep(.55,.95,d.y)*(1.-uCover));
    vec3 wc=mix(mix(vec3(1.,.97,.95),uSkyGlow,.25*max(s,0.)),c*1.18+uSkyGlow*.06*pow(max(s,0.),4.),uSkyNight);
    c=mix(c,wc*(1.-uCover*.3),w*mix(.35,.32,uSkyNight)*(1.+uCover*.9));
  // Faint milky band (the stars themselves are point sprites).
    float bd=dot(d,normalize(vec3(.35,.45,-.82)))*3.2;float band=exp(-bd*bd)*fbm(d.xz*6.+d.y*3.); // x*x, not pow(x,2.): pow of a negative base is NaN on some GPUs
    c+=vec3(.35,.38,.6)*band*.14*uSkyNight*smoothstep(.05,.4,d.y);}
  c+=vec3(.75,.8,1.)*uFlash*(.35+.65*smoothstep(-.1,.4,d.y)); // lightning lights the whole sky
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

export function Lighting({night,reduced,moving}:{night:boolean;reduced:boolean;moving:boolean}){
  const sun=useRef<THREE.DirectionalLight>(null!),sky=useRef<THREE.Mesh>(null!);
  const {scene,camera,gl}=useThree();const size=useMemo(()=>new THREE.Vector2(),[]);
  const lampPick=useMemo(()=>({t:0}),[]);const starPts=useRef<THREE.Points>(null!);
  const stars=useMemo(()=>{const g=new THREE.BufferGeometry(),p:number[]=[],a:number[]=[];
    for(let i=0;i<1400;i++){const u=Math.sin(i*12.9898)*43758.5453%1,v=Math.sin(i*78.233)*12543.13%1,y=.04+Math.pow(Math.abs(u),.8)*.96,ang=Math.abs(v)*Math.PI*2,r=Math.sqrt(1-y*y);
      p.push(Math.cos(ang)*r*4200,y*4200,Math.sin(ang)*r*4200);const m=Math.abs(Math.sin(i*3.7))**6;a.push(1+m*2.6,Math.abs(Math.sin(i*1.37))*6.28,.4+.6*Math.abs(Math.sin(i*5.1)));}
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('aStar',new THREE.Float32BufferAttribute(a,3));
    const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uTime:{value:0},uNight:{value:0},uDpr:{value:1}},
      vertexShader:`attribute vec3 aStar;uniform float uTime;uniform float uDpr;varying float vA;varying float vY;
        void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_Position.z=gl_Position.w*.9999;
          vA=aStar.z*(.65+.35*sin(uTime*(1.2+aStar.y)+aStar.y*9.));vY=normalize(position).y;gl_PointSize=aStar.x*1.6*uDpr;}`,
      fragmentShader:`uniform float uNight;varying float vA;varying float vY;
        void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,d);a*=a;float o=a*vA*uNight*smoothstep(.02,.25,vY);if(o<.004)discard;gl_FragColor=vec4(vec3(.85,.9,1.)*o*1.8,1.);}`});
    return {g,m};},[]);
  const shadowState=useMemo(()=>({extent:140,right:new THREE.Vector3(),up:new THREE.Vector3(),c:new THREE.Vector3()}),[]);
  const uniforms=useMemo(()=>({uSkyZenith:styleUniforms.uSkyZenith,uSkyHorizon:styleUniforms.uSkyHorizon,uSkyGlow:styleUniforms.uSkyGlow,uSunDir:styleUniforms.uSunDir,uSkyNight:styleUniforms.uSkyNight,uAurora:styleUniforms.uAurora,uAuroraA:styleUniforms.uAuroraA,uAuroraB:styleUniforms.uAuroraB,uAuroraT:styleUniforms.uAuroraT,uTime:{value:0},uCover:{value:0},uFlash:{value:0}}),[]);
  const fog=useMemo(()=>new THREE.Fog(new THREE.Color(),ENV.fogNear,ENV.fogFar),[]);
  const wx=useMemo(()=>({zD:C('#98a2b4'),hD:C('#c3cbcb'),zN:C('#151a28'),hN:C('#2a3346'),lit:new THREE.Color(),flash:C('#dfe6ff')}),[]);
  useFrame((_,dt)=>{
    updateWeather(dt); // the one place the weather moves forward each frame (everything else reads it)
    environment.night=THREE.MathUtils.damp(environment.night,night?1:0,reduced?12:ENV.dayNightRate,dt);
    if(moving&&!reduced)environment.time+=Math.min(dt,.05);
    const n=environment.night,e=n*n*(3-2*n),D=PRESETS.day,N=PRESETS.night;
    scene.background=null;scene.fog=fog;gl.getDrawingBufferSize(size);styleUniforms.uStyRes.value.copy(size);
    environment.zenith.copy(D.zenith).lerp(N.zenith,e);environment.horizon.copy(D.horizon).lerp(N.horizon,e);
    environment.lightDir.copy(D.dir).lerp(N.dir,e).normalize();
    // Weather: overcast greys and softens the sky, storms darken it, fog and rain pull the horizon in.
    const W=weather;
    environment.zenith.lerp(wx.lit.copy(wx.zD).lerp(wx.zN,e),W.grey*.85).multiplyScalar(1-.32*W.storm);
    environment.horizon.lerp(wx.lit.copy(wx.hD).lerp(wx.hN,e),W.grey*.8).multiplyScalar(1-.28*W.storm);
    fog.color.copy(environment.horizon);fog.near=THREE.MathUtils.lerp(D.fogNear,N.fogNear,e)*(1-.82*W.fog);fog.far=THREE.MathUtils.lerp(D.fogFar,N.fogFar,e)*(1-.8*W.fog)*(1-.35*W.rain);
    const u=styleUniforms;u.uStyLight.value.copy(D.light).lerp(N.light,e).multiplyScalar(W.light);u.uStyShadow.value.copy(D.shadow).lerp(N.shadow,e);u.uStyBounce.value.copy(D.bounce).lerp(N.bounce,e);
    // Cloud cover softens shadows (the shade colour drifts toward the light); lightning lifts everything for a blink.
    u.uStyShadow.value.lerp(wx.lit.copy(u.uStyLight.value).multiplyScalar(.8),W.grey*.4);
    if(W.flash>0){u.uStyLight.value.lerp(wx.flash,W.flash*.6);u.uStyShadow.value.lerp(wx.flash,W.flash*.35);}
    u.uStyWind.value=.7+W.wind*1.6;u.uWindDir.value.set(W.windX,W.windZ).normalize().multiplyScalar(.5+W.wind);
    u.uSkyHorizon.value.copy(environment.horizon);u.uSkyZenith.value.copy(environment.zenith);u.uStyTime.value=environment.time;
    u.uSkyGlow.value.copy(D.glow).lerp(N.glow,e).multiplyScalar(1-.85*W.grey);u.uSunDir.value.copy(environment.lightDir);u.uSkyNight.value=e;uniforms.uTime.value=environment.time;
    uniforms.uCover.value=W.cloud;uniforms.uFlash.value=W.flash;
    // The material ends up with its own copy of each uniform wrapper (values shared, numbers not), so push
    // every value through to the uniforms the sky actually renders with.
    {const su=(sky.current.material as THREE.ShaderMaterial).uniforms as Record<string,THREE.IUniform>;for(const k in uniforms){const t=su[k],src=(uniforms as Record<string,THREE.IUniform>)[k];if(t&&t!==src)t.value=src.value;}}
    // The light only drives direction and the shadow map; colour comes from the stylised shading above.
    // Shadow coverage tightens around a walker or boat for crisp close-up shadows, and the light is snapped
    // to whole shadow-map texels so shadow edges never crawl as the player moves.
    const m=travel.mode,goal=m==='onFoot'||m==='exitingPlane'||m==='enteringPlane'?48:ON_BOAT.includes(m)?80:FOLLOW_MODES.includes(m)?60:140;
    const sh=shadowState;sh.extent=THREE.MathUtils.damp(sh.extent,goal,3,dt);
    const cam=sun.current.shadow.camera as THREE.OrthographicCamera;
    if(Math.abs(cam.right-sh.extent)>.01){cam.left=-sh.extent;cam.right=sh.extent;cam.top=sh.extent;cam.bottom=-sh.extent;cam.updateProjectionMatrix();}
    const texel=sh.extent*2/2048,L=environment.lightDir;
    sh.right.set(0,1,0).cross(L).normalize();sh.up.copy(L).cross(sh.right).normalize();
    sh.c.set(environment.x,0,environment.z);const cr=sh.c.dot(sh.right),cu=sh.c.dot(sh.up);
    sh.c.addScaledVector(sh.right,Math.round(cr/texel)*texel-cr).addScaledVector(sh.up,Math.round(cu/texel)*texel-cu);
    sun.current.position.copy(sh.c).addScaledVector(L,260);
    sun.current.target.position.copy(sh.c);sun.current.target.updateMatrixWorld();
    sky.current.position.copy(camera.position);starPts.current.position.copy(camera.position);
    // Lamps come on in a storm or thick fog even by day (runway lights earn their keep in bad weather).
    const lampsOn=Math.max(e,W.fog*.55,W.storm*.65);
    applyNight(e,environment.time);updateLampHalo(lampsOn);
    stars.m.uniforms.uNight.value=Math.max(0,e*1.15-.15)*(1-THREE.MathUtils.smoothstep(W.cloud,.4,.9));stars.m.uniforms.uTime.value+=dt;stars.m.uniforms.uDpr.value=gl.getPixelRatio();
    // Nearest lamps to the camera feed the warm light pools (re-picked a few times a second).
    u.uLampNight.value=Math.max(0,lampsOn*1.2-.2);
    lampPick.t-=dt;if(lampPick.t<=0&&lampsOn>.01){lampPick.t=.3;const R=lampRegistry,cx=camera.position.x,cz=camera.position.z,best:[number,number][]=[];
      for(let i=0;i<R.length;i+=3){const d=(R[i]-cx)**2+(R[i+2]-cz)**2;if(best.length<12||d<best[best.length-1][0]){best.push([d,i]);best.sort((a,b)=>a[0]-b[0]);if(best.length>12)best.pop();}}
      u.uLamps.value.forEach((v,j)=>{const b=best[j];if(b)v.set(R[b[1]],R[b[1]+1],R[b[1]+2],1);else v.set(0,-999,0,0);});}
  });
  return <>
    <mesh ref={sky} renderOrder={-2} frustumCulled={false}><sphereGeometry args={[4500,32,16]}/><shaderMaterial side={THREE.BackSide} depthWrite={false} uniforms={uniforms} vertexShader={skyVertex} fragmentShader={skyFragment}/></mesh>
    <points ref={starPts} geometry={stars.g} material={stars.m} frustumCulled={false} renderOrder={-1}/>
    <directionalLight ref={sun} intensity={1} castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-140} shadow-camera-right={140} shadow-camera-top={140} shadow-camera-bottom={-140} shadow-camera-near={10} shadow-camera-far={620} shadow-normalBias={.08} shadow-bias={-.0005} shadow-radius={3}/>
  </>;
}
