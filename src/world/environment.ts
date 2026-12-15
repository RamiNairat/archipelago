import * as THREE from 'three';
// Mutable per-frame environment shared by render systems (never React state: no re-renders).
export const environment={
  night:0,time:0,x:0,z:0,planeY:999,
  horizon:new THREE.Color('#e4e8d2'),zenith:new THREE.Color('#8cc0d0'),
  lightDir:new THREE.Vector3(-.55,.62,.4).normalize(),
};
