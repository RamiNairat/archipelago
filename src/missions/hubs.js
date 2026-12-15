// Mission hubs and their props, with no imports (the walk colliders in traversal/zones.js read them too).
/** Dispatch boards: where jobs are listed (and discovered). Each also has a person working there (islanders.js). */
export const MISSION_HUBS=[
  {id:'dispatch',name:'Airport Dispatch',island:'about',board:{x:55,z:10,ry:-Math.PI/2},area:{x:40,z:0,r:70}},
  {id:'marina',name:'Marina Dispatch',island:'about',board:{x:-50,z:74,ry:Math.PI*.75},area:{x:-44,z:80,r:45}},
];
/** Solid things the hubs add for people on foot: board posts, the airport's cargo trolley, the marina's crates. */
export const MISSION_PROPS=[{x:49,z:-1,r:1.4},{x:-50.7,z:79.3,r:1.3}];
