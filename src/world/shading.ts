import * as THREE from 'three';

// Night grey-out fix, part 1: a half vector between the light and the view is exactly zero when the camera
// looks straight at the sun or moon through a surface (the aircraft passing over the moon, a hill in front of
// it). normalize(0) is NaN on Windows (ANGLE/D3D), and bloom used to smear that one pixel across the screen.
// Every lit material (three's own and ours) now builds half vectors safely. Part 2 is the guard in Post.tsx.
THREE.ShaderChunk.common+=`
vec3 safeHalf(vec3 a,vec3 b){vec3 h=a+b;return h*inversesqrt(max(dot(h,h),1e-12));}`;
for(const k of ['bsdfs','lights_physical_pars_fragment'] as const)
  (THREE.ShaderChunk as Record<string,string>)[k]=THREE.ShaderChunk[k].split('normalize( lightDir + viewDir )').join('safeHalf( lightDir, viewDir )');
// Stylised lighting, adapted from the principles in Bruno Simon's folio-2025 MeshDefaultMaterial:
//  - a soft "core shadow" from N·L (smoothstep, not physically based falloff),
//  - drop shadows and core shadows merge into ONE tinted shadow colour (albedo × cool shadow tint),
//    so shade reads as colour, never as grey/black,
//  - a warm light bounce on down-facing surfaces near the ground,
//  - fog that blends into the actual sky gradient instead of a flat colour.
// Implemented as an onBeforeCompile patch on MeshStandardMaterial so it works with three's shadow maps,
// instancing and vertex colours. Every patched material shares one set of uniforms.
export const styleUniforms={
  uStyLight:{value:new THREE.Color('#fff4e2')},
  uStyShadow:{value:new THREE.Color('#7e67e6')},
  uStyBounce:{value:new THREE.Color('#b5b46e')},
  uStyCore:{value:new THREE.Vector2(-.2,.9)},
  // Bruno-style fog: a screen-space radial gradient between two colours (also used as the sky).
  uSkyHorizon:{value:new THREE.Color('#9fe9e4')},
  uSkyZenith:{value:new THREE.Color('#a99cf2')},
  uFogCenter:{value:new THREE.Vector2(.5,.42)},
  uFogEdges:{value:new THREE.Vector2(.05,.95)},
  uStyRes:{value:new THREE.Vector2(1,1)},
  uStyTime:{value:0},
  uStyWind:{value:1},
  /** Shared wind: direction (normalised) times strength, for grass and anything else that leans. */
  uWindDir:{value:new THREE.Vector2(.8,.45)},
  // Sky model shared by the sky dome, the fog and the water reflections (so they always agree).
  uSkyGlow:{value:new THREE.Color('#ffd9a8')},
  uSunDir:{value:new THREE.Vector3(-.55,.5,.4).normalize()},
  uSkyNight:{value:0},
  // The 12 lamps nearest the camera (xyz + strength), for warm light pools at night.
  uLamps:{value:Array.from({length:12},()=>new THREE.Vector4(0,-999,0,0))},
  uLampNight:{value:0},
  // Aurora (a world event): strength 0..1, its two colours (low edge, high edge) and its own slow clock.
  uAurora:{value:0},
  uAuroraA:{value:new THREE.Color('#3dffb0')},
  uAuroraB:{value:new THREE.Color('#7a5cff')},
  uAuroraT:{value:0},
};
/** Every lamp in the world (x, y, z triples), registered by the islands as they are built. */
export const lampRegistry:number[]=[];
const VERTEX_PARS=`varying vec3 vStyWorld;\nuniform float uStyTime;\nuniform float uStyWind;\n`;
const VERTEX_WORLD=`
  vec4 styW=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    styW=instanceMatrix*styW;
  #endif
  vStyWorld=(modelMatrix*styW).xyz;`;
// Foliage sway: taller vertices move more; phase varies per instance so trees never move in unison.
const VERTEX_WIND=`
  #ifdef STY_WIND
  {
    float styH=max(transformed.y-1.5,0.);vec3 styIP=vec3(0.);
    #ifdef USE_INSTANCING
      styIP=instanceMatrix[3].xyz;
    #endif
    float styPh=uStyTime*1.3+styIP.x*.05+styIP.z*.043;
    float styGust=.6+.4*sin(uStyTime*.37+styIP.x*.01);
    transformed.x+=(sin(styPh)*.7+sin(styPh*2.3)*.3)*styH*styH*.0065*styGust*uStyWind;
    transformed.z+=cos(styPh*.8)*styH*styH*.004*styGust*uStyWind;
  }
  #endif
  #ifdef STY_WIND_CARD
  {
    vec3 styIP=vec3(0.);
    #ifdef USE_INSTANCING
      styIP=instanceMatrix[3].xyz;
    #endif
    float styPh=uStyTime*1.2+styIP.x*.05+styIP.z*.043;
    // Whole canopy sways a little; individual cards flutter.
    transformed+=vec3(sin(styPh),0.,cos(styPh*.8))*.05*uStyWind*(.6+.4*sin(uStyTime*.37+styIP.x*.01));
    transformed+=normal*sin(uStyTime*5.+dot(transformed,vec3(9.1,7.3,5.7)))*.035*uStyWind;
  }
  #endif`;
/** Sky colour in a world direction: horizon haze, zenith, and a warm glow around the sun (or a cool one round the moon). */
export const SKY_GLSL=`
uniform float uAurora;uniform vec3 uAuroraA;uniform vec3 uAuroraB;uniform float uAuroraT;
// Aurora curtains low in the northern sky: a wavy lower edge, vertical rays, fading upward. Analytic and cheap,
// and part of the sky model, so the sea reflects it for free.
vec3 aurora(vec3 d){
  if(uAurora<.001||d.y<.005)return vec3(0.);
  float az=atan(d.x,-d.z),north=smoothstep(1.7,.3,abs(az));
  float base=.045+.03*sin(az*2.6+uAuroraT*.11)+.015*sin(az*6.9-uAuroraT*.17);
  float e=d.y-base,curtain=smoothstep(-.012,.025,e)*exp(-max(e,0.)*5.);
  float rays=.72+.28*sin(az*34.+4.*sin(az*5.+uAuroraT*.2))*(.6+.4*sin(az*11.-uAuroraT*.3));
  float pulse=.7+.3*sin(az*2.3-uAuroraT*.35);
  return mix(uAuroraA,uAuroraB,clamp(e*2.4,0.,1.))*curtain*rays*pulse*north*uAurora;
}
vec3 skyColor(vec3 d){
  float up=clamp(d.y,0.,1.);
  vec3 c=mix(uSkyHorizon,uSkyZenith,1.-exp(-max(d.y+.015,0.)*5.5));
  c=mix(c,uSkyHorizon*mix(.93,.8,uSkyNight),smoothstep(0.,-.3,d.y));
  float s=max(dot(d,uSunDir),0.);
  c+=uSkyGlow*(pow(s,3.)*.2+pow(s,16.)*.3+pow(s,160.)*.22)*(1.-up*.45);
  c+=aurora(d);
  return c;
}`;
/** Warm light from nearby lamps: soft falloff, a little wrap so pools read on the ground and walls. */
export const LAMP_GLSL=`
vec3 lampLight(vec3 p,vec3 n){
  vec3 acc=vec3(0.);
  if(uLampNight<.01)return acc;
  for(int i=0;i<12;i++){vec4 lp=uLamps[i];vec3 dv=lp.xyz-p;float d2=dot(dv,dv);if(d2>150.)continue;
    float fall=lp.w/(1.+d2*.16)*(1.-smoothstep(60.,150.,d2));acc+=fall*(max(dot(n,dv*inversesqrt(d2+1e-4)),0.)*.75+.25);}
  return acc*vec3(1.,.7,.4)*uLampNight;
}`;
export const FRAGMENT_PARS=`varying vec3 vStyWorld;
uniform vec3 uStyLight;uniform vec3 uStyShadow;uniform vec3 uStyBounce;uniform vec2 uStyCore;uniform vec3 uSkyHorizon;uniform vec3 uSkyZenith;uniform vec2 uFogCenter;uniform vec2 uFogEdges;uniform vec2 uStyRes;
uniform vec3 uSkyGlow;uniform vec3 uSunDir;uniform float uSkyNight;uniform vec4 uLamps[12];uniform float uLampNight;
${SKY_GLSL}
${LAMP_GLSL}
// Fog takes exactly the sky colour behind each pixel, so land always dissolves into the sky it sits against.
vec3 styFogColor(vec3 worldPos){vec3 d=normalize(worldPos-cameraPosition);d.y=max(d.y,-.06);return skyColor(d)-aurora(d)*.85;}
float styFogAmount(vec3 worldPos,float near,float far){float dist=length(worldPos-cameraPosition);
  float f=smoothstep(near,far,dist);
  // Atmospheric perspective: sea-level haze thickens with distance faster than the upper air.
  return max(f,smoothstep(near*.55,far*1.05,dist)*(1.-smoothstep(0.,110.,worldPos.y))*.55);}
`;
// Terrain close-up detail: world-space colour breakup and earthy cliff faces on steep slopes.
const FRAGMENT_GROUND=`
  #ifdef STY_GROUND
  {
    vec2 gp=vStyWorld.xz;
    float gn=styGNoise(gp*.06)*.55+styGNoise(gp*.31)*.3+styGNoise(gp*1.9)*.15;
    diffuseColor.rgb*=.86+gn*.26;
    vec3 fn=normalize(cross(dFdx(vStyWorld),dFdy(vStyWorld)));
    float steep=(1.-smoothstep(.5,.82,abs(fn.y)))*smoothstep(.8,1.6,vStyWorld.y);
    float strata=.8+.2*sin(vStyWorld.y*2.6+gn*5.)*sin(vStyWorld.y*.9+1.3);
    float mottle=.78+.44*styGNoise(vec2(vStyWorld.x+vStyWorld.z,vStyWorld.y*1.7)*.8);
    vec3 cliff=mix(diffuseColor.rgb*vec3(1.08,.96,.86),vec3(.46,.33,.24),.45)*strata*mottle;
    diffuseColor.rgb=mix(diffuseColor.rgb,cliff,steep);
    // Wet sand darkens at the waterline.
    diffuseColor.rgb*=mix(.78,1.,smoothstep(.15,1.,vStyWorld.y));
  }
  #endif`;
const FRAGMENT_GRAIN=`
  #ifdef STY_GRAIN
    diffuseColor.rgb*=.95+.1*styGNoise(vStyWorld.xz*.9+vStyWorld.y*.7)*styGNoise(vStyWorld.zy*.35+3.1)+.03*(styGNoise(vStyWorld.xy*.5)-.5);
    diffuseColor.rgb*=.93+.07*smoothstep(PLATEAU_Y,PLATEAU_Y+14.,vStyWorld.y); // a touch lighter up high
  #endif`;
const FRAGMENT_LIGHT=`
  float styShadowV=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    styShadowV=receiveShadow?getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]):1.;
  #endif
  vec3 styL=vec3(0.,1.,0.);
  #if NUM_DIR_LIGHTS > 0
    styL=directionalLights[0].direction;
  #endif
  float styNdl=dot(normal,styL);
  float styLit=min(smoothstep(uStyCore.x,uStyCore.y,styNdl),styShadowV);
  vec3 styNW=inverseTransformDirection(normal,viewMatrix);`;
const FRAGMENT_OUT=`
  vec3 styBase=diffuseColor.rgb;
  vec3 styShade=styBase*mix(vec3(.64),uStyShadow,.58)*(.8+.28*(styNW.y*.5+.5))+uStyShadow*.025;
  styShade+=styBase*uSkyZenith*.16*max(styNW.y,0.);               // sky fill on up-facing shade
  vec3 styCol=mix(styShade,styBase*uStyLight,styLit);
  #ifndef STY_NO_AO
    // Contact darkening where structures meet the ground (plateau and dock level).
    float styAo=min(smoothstep(PLATEAU_Y-.1,PLATEAU_Y+2.6,vStyWorld.y)+step(PLATEAU_Y+6.,vStyWorld.y),1.);
    styAo=vStyWorld.y<PLATEAU_Y-.4?smoothstep(.1,1.4,vStyWorld.y):styAo;
    styCol*=mix(.78,1.,styAo);
  #endif
  vec3 styV=normalize(-vViewPosition);
  styCol+=mix(uSkyHorizon,uStyLight,.4)*pow(1.-max(dot(normal,styV),0.),4.)*.12*(.4+.6*styLit); // soft rim
  float styBounce=smoothstep(.15,-.9,styNW.y)*pow(max(0.,1.-(vStyWorld.y-5.)/10.),2.);
  styCol+=uStyBounce*styBase*styBounce*.45;
  vec3 styH=safeHalf(styL,styV);
  float stySpec=pow(max(dot(normal,styH),0.),48.)*pow(1.-roughnessFactor,2.)*styLit*.9;
  #ifdef STY_GLASS
  {
    vec3 styR=reflect(-inverseTransformDirection(styV,viewMatrix),styNW);
    float styF=.12+.88*pow(1.-max(dot(normal,styV),0.),4.);
    styCol=mix(styCol,skyColor(normalize(vec3(styR.x,abs(styR.y)*.8+.05,styR.z)))*mix(.55,1.,styLit),styF*.7);
    stySpec=pow(max(dot(normal,styH),0.),220.)*3.*styLit;
  }
  #endif
  #if defined(STY_WIND)||defined(STY_WIND_CARD)
    // Sunlight glowing through leaves when you look toward the sun.
    styCol+=styBase*uStyLight*pow(max(dot(-styV,styL),0.),3.)*.35*(.5+.5*styShadowV);
  #endif
  styCol+=styBase*lampLight(vStyWorld,styNW)*1.6;
  vec3 outgoingLight=styCol+uStyLight*stySpec+totalEmissiveRadiance;`;
const FRAGMENT_FOG=`
  #ifdef USE_FOG
    gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(styFogColor(vStyWorld),1.)).rgb,styFogAmount(vStyWorld,fogNear,fogFar));
  #endif`;

const done=new WeakSet<THREE.Material>();
const GROUND_PARS=`
float styGHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float styGNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(styGHash(i),styGHash(i+vec2(1,0)),f.x),mix(styGHash(i+vec2(0,1)),styGHash(i+vec2(1,1)),f.x),f.y);}
`;
export function stylize(material:THREE.Material,opts:{wind?:boolean;windCard?:boolean}={}){
  if(done.has(material)||!(material instanceof THREE.MeshStandardMaterial))return;
  done.add(material);
  const wind=!!opts.wind,windCard=!!opts.windCard,ground=!!material.userData.ground,noAo=!!material.userData.noAo||ground,grain=!!material.userData.grain,glass=!!material.userData.glass;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,styleUniforms);
    if(wind)shader.defines={...(shader.defines??{}),STY_WIND:''};
    if(windCard)shader.defines={...(shader.defines??{}),STY_WIND_CARD:''};
    if(ground)shader.defines={...(shader.defines??{}),STY_GROUND:''};
    if(noAo)shader.defines={...(shader.defines??{}),STY_NO_AO:''};
    if(grain)shader.defines={...(shader.defines??{}),STY_GRAIN:''};
    if(glass)shader.defines={...(shader.defines??{}),STY_GLASS:''};
    shader.defines={...(shader.defines??{}),PLATEAU_Y:'5.5'};
    shader.vertexShader=VERTEX_PARS+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>'+VERTEX_WIND)
      .replace('#include <project_vertex>','#include <project_vertex>'+VERTEX_WORLD);
    shader.fragmentShader=FRAGMENT_PARS+GROUND_PARS+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>'+FRAGMENT_GROUND+FRAGMENT_GRAIN)
      .replace('#include <lights_fragment_begin>',FRAGMENT_LIGHT)
      .replace('#include <lights_fragment_maps>','').replace('#include <lights_fragment_end>','')
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',FRAGMENT_OUT)
      .replace('#include <fog_fragment>',FRAGMENT_FOG);
  };
  material.customProgramCacheKey=()=>(wind?'sty-wind':windCard?'sty-card':'sty')+(ground?'-g':'')+(noAo?'-na':'')+(grain?'-gr':'')+(glass?'-gl':'');
  material.needsUpdate=true;
}
/** Patch every standard material under a root (idempotent). */
export function stylizeTree(root:THREE.Object3D){
  root.traverse(o=>{const m=(o as THREE.Mesh).material;if(!m)return;for(const mat of Array.isArray(m)?m:[m])stylize(mat,{wind:!!mat.userData.wind,windCard:!!mat.userData.windCard});});
}
