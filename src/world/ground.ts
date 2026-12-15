import * as THREE from 'three';
import {PLATEAU} from './layout';
// Ground palette, shared by the terrain mesh and the grass field so blades always match the soil under them.
// Saturated, warm yellow-greens after Bruno Simon's folio-2025 palette.
const C=(h:string)=>new THREE.Color(h);
export const GROUND={grassA:C('#9db23a'),grassB:C('#b7bd45'),meadow:C('#c9c552'),dry:C('#d6c77a'),sand:C('#f2d9a0'),wet:C('#dfbd86'),rock:C('#aba2b2'),rock2:C('#918a9d'),snow:C('#f7f2ef')};
const tmp=new THREE.Color();
/** Continuous (not per-face) colour so smooth-shaded ground blends without seams. */
export function groundColor(y:number,x:number,z:number,out=new THREE.Color()){
  if(y<.4)return out.copy(GROUND.wet);
  if(y<2.3)return out.copy(GROUND.wet).lerp(GROUND.sand,Math.min(1,(y-.4)/1.2));
  const n=Math.sin(x*.045+z*.012)+Math.sin(z*.05-x*.02)*.8+Math.sin((x-z)*.021)*.6;
  out.copy(GROUND.grassA).lerp(GROUND.grassB,THREE.MathUtils.smoothstep(n,-1.2,1.2));
  out.lerp(GROUND.meadow,THREE.MathUtils.smoothstep(n,1.3,1.9)*.7);
  if(y<PLATEAU-.2)out.lerp(tmp.copy(GROUND.sand).lerp(GROUND.dry,.6),1-THREE.MathUtils.smoothstep(y,2.3,PLATEAU-.2));
  return out;
}
