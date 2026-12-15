// Where the traversal layer is allowed to happen: landing strips, boat docks, and the obstacles
// a person on foot or a boat must respect. Pure data + geometry so it can be unit-tested.
import {regions,fillers,buildings,trees,terrainHeight,PLATEAU} from '../world/layout.js';
import {RUNWAYS,GROUND_Y as FLIGHT_GROUND_Y} from '../aircraft/flight.js';
import {HUBS} from '../race/courses.js';
import {MISSION_HUBS,MISSION_PROPS} from '../missions/hubs.js';
import {exhibitColliders} from '../world/exhibitSites.js';

const island=id=>regions.find(r=>r.id===id)??fillers.find(f=>f.id===id);
export const GROUND_Y=9;            // aircraft origin height when its wheels are on a plateau runway
export const DECK_Y=1.5;           // top of a dock deck
export const WATER_EDGE=1.0;       // ground lower than this is beach/water: not walkable

/* ----------------------------------------------------------- landing zones */
// The runways (defined with the flight model, which lands on them). `park` is the reset checkpoint after a
// hard landing: stopped near the south end, facing north, with the whole runway ahead for take-off.
export const landingZones=RUNWAYS.map(r=>({...r,park:{x:r.x,z:r.z+50,heading:0}}));
if(FLIGHT_GROUND_Y!==GROUND_Y)throw new Error('GROUND_Y mismatch between flight and zones');

/* -------------------------------------------------------------------- docks */
/** Pier geometry: march from a local origin until the ground reaches the waterline, then run `len` out to sea. */
export function pierGeometry(ix,iz,lx,lz,len,ry){
  const dx=Math.sin(ry),dz=Math.cos(ry);let d=0;
  while(d<220&&terrainHeight(ix+lx+dx*d,iz+lz+dz*d)>1.1)d+=1;
  const sx=ix+lx+dx*(d-4),sz=iz+lz+dz*(d-4);
  return {sx,sz,ex:sx+dx*len,ez:sz+dz*len,dx,dz,ry,len,width:3.2};
}
function dock(id,name,islandId,lx,lz,len,ry){
  const i=island(islandId),g=pierGeometry(i.x,i.z,lx,lz,len,ry);
  return {id,name,island:islandId,lx,lz,...g};
}
// Every pier in the world is a dock: a boat can tie up alongside and a person can walk its deck.
// (props.ts draws each pier from the same geometry, so visuals and gameplay always agree.)
export const docks=[
  dock('marina','Home marina','about',-40,70,18,0),
  dock('university','University boathouse','education',6,76,16,0),
  dock('workshop','Workshop slip','skills',0,70,16,0),
  dock('harbour','Harbour pier','experience',62,40,14,Math.PI/2),
  dock('projects','Project pier','projects',-6,74,16,0),
  dock('landing','Lighthouse landing','contact',0,72,20,0),
  dock('sandbar','Sandbar jetty','sandbar',10,14,12,.5),
  dock('quiet','Quiet cove jetty','cove',-36,26,12,-.5),
  dock('cove','Lighthouse Cove jetty','lcove',-6,4,14,Math.PI*.5),
];
export const dockFor=(islandId,lx,lz)=>docks.find(d=>d.island===islandId&&d.lx===lx&&d.lz===lz);
/** Player boats start moored at these docks and stay wherever they are left (always at a dock). */
export const boatSpawns=[{dock:'marina',color:'#e0573f'},{dock:'projects',color:'#2f7f86'},{dock:'landing',color:'#f0b33a'}];
/** Mooring pose and stepping point on one side of a dock (side: 1 = right of the outward direction). */
export function mooring(d,side=1){const px=d.dz*side,pz=-d.dx*side;
  return {side,x:d.ex-d.dx*4.5+px*3.95,z:d.ez-d.dz*4.5+pz*3.95,heading:Math.atan2(d.dx,-d.dz),step:{x:d.ex-d.dx*4.5+px*.95,z:d.ez-d.dz*4.5+pz*.95}};}

/** Walkable deck rectangles, for every dock in the world (the designated ones plus decorative piers). */
export const decks=docks;
function onDeck(x,z,margin=0){
  for(const g of decks){const rx=x-g.sx,rz=z-g.sz,along=rx*g.dx+rz*g.dz,across=rx*g.dz-rz*g.dx;
    if(along>-1.5&&along<g.len+margin&&Math.abs(across)<g.width/2+margin)return true;}
  return false;
}
/** Can a person stand here? Land above the beach line, or any dock deck. */
export function walkable(x,z){return onDeck(x,z,-.4)||terrainHeight(x,z)>WATER_EDGE;}
export function surfaceHeight(x,z){const t=terrainHeight(x,z);return onDeck(x,z)?Math.max(DECK_Y,t):t;}

/* ---------------------------------------------------------------- colliders */
// Walker: building footprints as boxes, tree trunks and slim structures as circles.
export const walkBoxes=[...buildings.filter(b=>!['mast','turbine'].includes(b.kind)).map(b=>({x:b.x,z:b.z,hx:b.w/2+.6,hz:b.d/2+.6})),
  // The analytics sculpture on Project airspace (its plinth and four bars, drawn in world/props.ts).
  {x:island('projects').x,z:island('projects').z+33,hx:6.5+.3,hz:2.5+.3}];
const deckProp=(g,x,z,r)=>({x:g.sx+x*g.dz+z*g.dx,z:g.sz-x*g.dx+z*g.dz,r});
export const walkCircles=[
  ...docks.flatMap(g=>[deckProp(g,-1.05,1.7,.5),deckProp(g,1.25,.9,.2),deckProp(g,-1.5,g.len-.2,.3),deckProp(g,1.5,g.len-.2,.3)]),
  ...buildings.filter(b=>['mast','turbine'].includes(b.kind)).map(b=>({x:b.x,z:b.z,r:b.w/2+1.4})),
  ...trees.filter(t=>t.type!=='bush').map(t=>({x:t.x,z:t.z,r:.45+.25*t.s})),
  {x:island('lcove').x-8,z:island('lcove').z+2,r:2.1}, // cove lighthouse
  {x:island('lcove').x+4,z:island('lcove').z-6,r:2}, // cove shed
  // Race timing boards: two posts and the panel between them.
  ...HUBS.flatMap(h=>[-1.55,0,1.55].map(o=>({x:h.board.x+Math.cos(h.board.ry)*o,z:h.board.z-Math.sin(h.board.ry)*o,r:o?.35:.55}))),
  // Mission dispatch boards and the hubs' trolley and crates.
  ...MISSION_HUBS.flatMap(h=>[-1.3,0,1.3].map(o=>({x:h.board.x+Math.cos(h.board.ry)*o,z:h.board.z-Math.sin(h.board.ry)*o,r:o?.3:.5}))),...MISSION_PROPS,
  // The project exhibition stands on Project airspace.
  ...exhibitColliders(),
];
// Boat: every pier is solid (deck posts), plus the reef beacon and the wreck.
export function boatObstacles(){
  const reef=island('reef'),wreck=island('wreck');
  return {piers:decks,circles:[{x:reef.x+6,z:reef.z+4,r:3},{x:wreck.x+4,z:wreck.z,r:11}]};
}
export {PLATEAU,island};
