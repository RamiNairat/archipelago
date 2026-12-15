import {useEffect,useMemo} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {environment} from './environment';
import {weather} from '../live/weather';
import {POST,DEBUG} from '../config';

// Final image, kept deliberately light (one HDR scene pass, a quarter-res bloom, one grading pass):
//  - the scene renders into a multisampled half-float target, so lamps, glints and the sun can exceed 1.0,
//  - bloom only picks up what is genuinely bright (emissive lamps, sun path on the water, beacons),
//  - grading: soft highlight shoulder, a touch of contrast and saturation, warm light / cool shade split,
//    a gentle vignette, and a whisper of grain to stop gradients banding. Day and night each get their own grade.
/**
 * Guard against NaN / Inf in the HDR image. One bad pixel (a shader dividing by zero on some GPU, or a value past
 * half-float range) would otherwise be smeared across most of the screen by the bloom blur, and on Windows/ANGLE
 * the grade then turns it into a flat grey sheet. The test reads the float's bits, because some compilers drop
 * isnan() or x!=x under fast math.
 */
const SAFE_GLSL=`bool styBad(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;} // NaN or Inf, by the bits: no compiler can fold this away
vec3 safe(vec3 c){if(styBad(c.r)||styBad(c.g)||styBad(c.b))return vec3(0.);return clamp(c,0.,256.);}`;
const GradeShader={
  uniforms:{tDiffuse:{value:null},uNight:{value:0},uTime:{value:0},uRes:{value:new THREE.Vector2(1,1)},uGrey:{value:0},uDark:{value:0},uHaze:{value:0},uFlash:{value:0}},
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D tDiffuse;uniform float uNight;uniform float uTime;uniform vec2 uRes;uniform float uGrey;uniform float uDark;uniform float uHaze;uniform float uFlash;varying vec2 vUv;
    vec3 shoulder(vec3 c){ // identity below .8, then rolls smoothly toward 1.25 (nothing clips harshly)
      vec3 x=max(c-.8,0.);return min(c,.8)+x/(1.+x*2.2)*1.;}
    float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
    ${SAFE_GLSL}
    void main(){
      vec3 c=safe(texture2D(tDiffuse,vUv).rgb);
      c=shoulder(c*mix(1.02,1.08,uNight));
      float l=luma(c);
      // Split tone: warm the lights, cool the shade (stronger moonlit blue at night).
      vec3 warm=mix(vec3(1.05,1.0,.93),vec3(.98,.99,1.03),uNight),cool=mix(vec3(.93,.98,1.08),vec3(.88,.95,1.14),uNight);
      c*=mix(cool,warm,smoothstep(.05,.6,l));
      // Contrast around mid-grey (in a perceptual-ish space) and saturation.
      vec3 g=pow(max(c,0.),vec3(1./2.2));g=(g-.5)*mix(1.1,1.1,uNight)+.5;c=pow(max(g,0.),vec3(2.2));
      c=mix(vec3(luma(c)),c,mix(1.16,1.06,uNight));
      // Weather grade: cloud cover flattens and desaturates, storms darken, fog lifts the blacks into haze,
      // lightning blinks the whole frame. (Night keeps most of its own colour.)
      c=mix(vec3(luma(c)),c,1.-uGrey*mix(.42,.25,uNight));c*=1.-uDark;
      c=c*(1.-uHaze)+uHaze*mix(vec3(.8,.83,.85),vec3(.16,.19,.27),uNight);c+=vec3(.8,.85,1.)*uFlash*.18;
      // Vignette: soft, wider than the frame.
      vec2 p=vUv-.5;p.x*=uRes.x/uRes.y;c*=mix(mix(.84,.78,uNight),1.,smoothstep(1.1,.3,length(p)));
      vec4 o=sRGBTransferOETF(vec4(max(c,0.),1.));
      // Dither: breaks up 8-bit banding in the sky and fog.
      float n=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*37.,vec2(12.9898,78.233)))*43758.5453);
      gl_FragColor=vec4(o.rgb+(n-.5)/255.,1.);}`,
};

export const post={enabled:POST};

export function Post({reduced}:{reduced:boolean}){
  const {gl,scene,camera,size}=useThree();const setDpr=useThree(st=>st.setDpr);
  const perf=useMemo(()=>({t:0,frames:0,slow:0,lowered:false,warm:0}),[]);
  const setup=useMemo(()=>{
    const float=gl.capabilities.isWebGL2&&gl.extensions.has('EXT_color_buffer_float');
    const target=new THREE.WebGLRenderTarget(1,1,{type:float?THREE.HalfFloatType:THREE.UnsignedByteType,samples:4,colorSpace:THREE.LinearSRGBColorSpace});
    gl.info.autoReset=false;
    const composer=new EffectComposer(gl,target);
    const render=new RenderPass(scene,camera);
    const bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.55,.62,1.02);
    // Sanitize what the bloom picks up (see SAFE_GLSL): a stray NaN never reaches the blur chain.
    const hp=bloom.materialHighPassFilter;hp.fragmentShader=hp.fragmentShader.replace('void main() {',SAFE_GLSL+'\nvoid main() {').replace('vec4 texel = texture2D( tDiffuse, vUv );','vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = safe( texel.rgb );');hp.needsUpdate=true;
    const grade=new ShaderPass(GradeShader);
    composer.addPass(render);composer.addPass(bloom);composer.addPass(grade);
    return {composer,render,bloom,grade,target};
  },[gl,scene,camera]);
  useEffect(()=>()=>{setup.composer.dispose();setup.target.dispose();},[setup]);
  useEffect(()=>{if(DEBUG)Object.assign(window as unknown as object,{__post:setup,__gl:gl});},[setup,gl]);
  useEffect(()=>{
    const dpr=gl.getPixelRatio(),w=Math.round(size.width*dpr),h=Math.round(size.height*dpr);
    setup.composer.setPixelRatio(1);setup.composer.setSize(w,h);
    // Bloom at a quarter of the drawing buffer is soft by nature and cheap.
    setup.bloom.setSize(Math.round(w/2),Math.round(h/2));
    setup.grade.uniforms.uRes.value.set(w,h);
  },[gl,size,setup]);
  useFrame((_,dt)=>{
    const n=environment.night;
    setup.bloom.strength=(reduced?.8:1)*(.42+n*.34);setup.bloom.radius=.55+n*.2;setup.bloom.threshold=1.0-n*.12;
    const G=setup.grade.uniforms;G.uNight.value=n;G.uTime.value+=dt;
    G.uGrey.value=weather.grey;G.uDark.value=weather.storm*.3+weather.rain*.07;G.uHaze.value=weather.fog*.14;G.uFlash.value=weather.flash;
    // Adaptive resolution: if the machine can't hold ~45 fps for a few seconds, drop to 1x pixel ratio once.
    perf.warm+=dt;if(!perf.lowered&&!document.hidden&&perf.warm>6){perf.t+=dt;perf.frames++;if(perf.t>=1){const fps=perf.frames/perf.t;perf.slow=fps<45&&gl.getPixelRatio()>1?perf.slow+1:0;perf.t=0;perf.frames=0;
      if(perf.slow>=4){perf.lowered=true;setDpr(1);}}}
    gl.info.reset();
    if(post.enabled)setup.composer.render(dt);else gl.render(scene,camera);
  },1);
  return null;
}
