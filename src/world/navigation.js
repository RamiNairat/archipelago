import {terrainHeight} from './layout.js';
export function approachTarget(state,destination){
  let y=92;const distance=Math.hypot(destination.x-state.x,destination.z-state.z)||1;
  for(const ahead of [90,180,290])y=Math.max(y,terrainHeight(state.x+(destination.x-state.x)/distance*ahead,state.z+(destination.z-state.z)/distance*ahead)+45);
  return {...destination,y};
}
export function hasArrived(state,destination){return Math.hypot(destination.x-state.x,destination.z-state.z)<105&&state.y>45;}
