import * as THREE from 'three';
// One art-directed palette for the whole world: warm toy-model neutrals, terracotta and sage roofs,
// deep teal glass, and a single aviation orange accent shared with the aircraft and UI.
export const palette={
  wall:'#ebe3cb',wall2:'#dcd1b3',stone:'#c9bc9b',brick:'#c47d5e',trim:'#f6f1e2',white:'#f8f5ec',
  roof:'#b9674b',roof2:'#5e8373',roofDark:'#3c5b53',dark:'#2d4843',glass:'#3a605e',window:'#35524f',windowDark:'#2c4644',
  metal:'#b2bab2',metalDark:'#707d77',asphalt:'#44504c',pavement:'#bdb8a0',path:'#dccfab',concrete:'#cfcab5',
  wood:'#a07852',woodDark:'#6f5439',orange:'#e0804f',red:'#c65a43',blue:'#5d7f95',yellow:'#e8c166',
  sand:'#e6d6a6',lawn:'#93b86f',hedge:'#5f8a4f',rock:'#8f978b',rockDark:'#6d766c',
  lamp:'#fff1c2',beaconRed:'#ff5a3c',beaconGreen:'#6fe39a',runway:'#fff0c0',
} as const;
export type MatKey=keyof typeof palette;
const EMISSIVE:Partial<Record<MatKey,[string,number,number]>>={ // [emissive colour, day intensity, night intensity]
  window:['#ffc978',0,2.1],glass:['#f3c98a',0,.32],lamp:['#ffe7a6',.15,2.6],runway:['#ffe2a0',.2,3],beaconRed:['#ff4a2e',.8,3.2],beaconGreen:['#5cff9a',.6,2.6],
};
const cache=new Map<MatKey,THREE.MeshStandardMaterial>();
export function material(key:MatKey){
  let m=cache.get(key);if(m)return m;
  const e=EMISSIVE[key];
  m=new THREE.MeshStandardMaterial({color:palette[key],roughness:key==='glass'?.35:key.startsWith('metal')?.55:.88,metalness:key.startsWith('metal')?.15:0,
    emissive:e?e[0]:'#000000',emissiveIntensity:e?e[1]:0,flatShading:key==='rock'||key==='rockDark'});
  // Surface character: gentle grain on built surfaces; glass and windows reflect the sky and glint.
  if(key==='glass'||key==='window'||key==='windowDark'){m.userData.glass=true;m.roughness=.2;}
  else if(!['lamp','runway','beaconRed','beaconGreen'].includes(key))m.userData.grain=true;
  cache.set(key,m);return m;
}
/** Called once per frame by Lighting: blends every shared emissive material between day and night. */
export function applyNight(night:number,time:number){
  for(const [key,e] of Object.entries(EMISSIVE) as [MatKey,[string,number,number]][]){
    const m=cache.get(key);if(!m)continue;
    let i=e[1]+(e[2]-e[1])*night;
    if(key==='beaconRed')i*=.35+.65*Math.max(0,Math.sin(time*2.4))**8; // slow aviation blink
    m.emissiveIntensity=i;
  }
  const w=cache.get('window');if(w)w.color.set(palette.window).lerp(new THREE.Color('#e9c98f'),night*.55);
}
export const vegetationMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95});
vegetationMaterial.userData.wind=true;
export const terrainMaterial=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1});
export const terrainSmoothMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
terrainMaterial.userData.ground=true;terrainSmoothMaterial.userData.ground=true;
