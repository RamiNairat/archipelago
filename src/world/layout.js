// Authored geography shared by rendering, collision, navigation, water and radar.
// Pure data + math (no three.js) so the node tests exercise exactly what the renderer draws.
import {WORLD} from '../config.js';

export const PLATEAU = WORLD.plateau;

export function rng(seed){let a=seed*9301+49297;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/* ------------------------------------------------------------------ islands */
// Five destinations sit on a ~390 m ring around home: ~11 s from home, ~13 s between neighbours.
export const regions=[
  {id:'about',x:0,z:0,rx:118,rz:104,seed:1,name:'Home base'},
  {id:'education',x:-121,z:-371,rx:104,rz:92,seed:2,name:'University island'},
  {id:'skills',x:331,z:-207,rx:106,rz:90,seed:3,name:'Engineering hangar'},
  {id:'experience',x:299,z:251,rx:110,rz:96,seed:4,name:'Career coast'},
  {id:'projects',x:-107,z:375,rx:100,rz:90,seed:5,name:'Project airspace'},
  {id:'contact',x:-390,z:-14,rx:96,rz:86,seed:6,name:'Lighthouse point'},
];
export const secrets=[
  {id:'airstrip',x:560,z:520,y:10,title:'The forgotten runway',message:'No departures. Just possibilities.',kind:'airstrip'},
  {id:'camp',x:-430,z:560,y:10,title:'A slower kind of adventure',message:'Someone saved you a seat by the fire.',kind:'camp'},
  {id:'ufo',x:660,z:-600,y:120,title:'Unscheduled arrival',message:'Air traffic control has no comment.',kind:'ufo'},
  {id:'wreck',x:60,z:-720,y:6,title:'Last port of call',message:'The SS Deadline finally ran aground.',kind:'wreck'},
  {id:'whale',x:-680,z:-330,y:4,title:'Big blue neighbour',message:'Not on any chart. Waves anyway.',kind:'whale'},
  // Found on foot or by boat only (via + radius); they stay off the radar until discovered.
  {id:'cove',x:-460,z:236,y:6,r:4.5,via:'foot',title:'Lighthouse Cove',message:'Too small for a runway. Just right for a boat.',kind:'cove'},
  {id:'bottle',x:-232,z:250,y:0,r:11,via:'boat',title:'Message in a bottle',message:'“Ship it before it’s perfect. Then make it better.”',kind:'bottle'},
  {id:'bottle2',x:95,z:-700,y:0,r:11,via:'boat',title:'Another bottle',message:'“Every good trip starts with leaving the runway.”',kind:'bottle'},
];
// Intermediate landmarks break up every crossing; distant peaks sit beyond the boundary as silhouettes.
export const fillers=[
  {id:'reef',x:108,z:-280,rx:30,rz:24,seed:12,kind:'reef'},
  {id:'sandbar',x:318,z:24,rx:36,rz:24,seed:13,kind:'sandbar'},
  {id:'cove',x:96,z:306,rx:50,rz:42,seed:14,kind:'cove'},
  {id:'stacks',x:-262,z:196,rx:28,rz:24,seed:15,kind:'stacks'},
  {id:'ridge',x:-250,z:-205,rx:74,rz:58,seed:16,kind:'ridge'},
  {id:'camp',x:-430,z:560,rx:32,rz:28,seed:17,kind:'camp'},
  {id:'airstrip',x:560,z:520,rx:52,rz:92,seed:18,kind:'airstrip'},
  {id:'wreck',x:60,z:-720,rx:22,rz:16,seed:19,kind:'reef'},
  // Too small for an aircraft: reachable only by boat.
  {id:'lcove',x:-452,z:232,rx:24,rz:19,seed:21,kind:'lcove'},
  {id:'far-n',x:-420,z:-1180,rx:260,rz:170,seed:31,kind:'far'},
  {id:'far-ne',x:980,z:-900,rx:220,rz:180,seed:32,kind:'far'},
  {id:'far-e',x:1320,z:120,rx:200,rz:260,seed:33,kind:'far'},
  {id:'far-se',x:760,z:1160,rx:260,rz:170,seed:34,kind:'far'},
  {id:'far-sw',x:-820,z:1040,rx:240,rz:200,seed:35,kind:'far'},
  {id:'far-w',x:-1300,z:-160,rx:200,rz:280,seed:36,kind:'far'},
];
// Spacing pass: pull the whole archipelago ~11.5% toward home (distant horizon peaks stay put).
// Everything authored on an island (hills below) moves with its island, so local compositions are untouched.
export const SPACING=.885;
const authored=new Map([...regions,...fillers].map(i=>[i.id,{x:i.x,z:i.z}]));
for(const i of [...regions,...fillers])if(i.kind!=='far'){i.x=Math.round(i.x*SPACING);i.z=Math.round(i.z*SPACING);}
for(const s of secrets){s.x=Math.round(s.x*SPACING);s.z=Math.round(s.z*SPACING);}
/** Move a point authored in the original layout along with the island it sits on. */
export function relocate(x,z){
  for(const i of [...regions,...fillers]){const o=authored.get(i.id);if(Math.hypot((x-o.x)/i.rx,(z-o.z)/i.rz)<1.3)return [x+i.x-o.x,z+i.z-o.z];}
  return [x*SPACING,z*SPACING];
}
export const islands=[...regions,...fillers];

/* -------------------------------------------------------------- terrain mesh */
// Rings: [radius fraction, height]. Plateau, grass shoulder, beach, waterline, seabed skirt.
const RINGS=[[.16,PLATEAU],[.34,PLATEAU],[.5,PLATEAU],[.62,PLATEAU],[.76,PLATEAU-.25],[.86,2.4],[.93,1.0],[.99,-.7],[1.12,-4.5]];
const SEGMENTS=44;
function shapeFn(seed){const r=rng(seed*7+3),h=[2,3,4,5,7].map(k=>({k,a:(r()*.075)/(k*.45),p:r()*6.283}));return a=>1+h.reduce((s,t)=>s+Math.sin(a*t.k+t.p)*t.a,0);}
export function islandMesh(island){
  const shape=shapeFn(island.seed),jr=rng(island.seed),vertices=[[island.x,PLATEAU,island.z]],faces=[];
  const flat=island.kind==='far'||island.kind==='reef'||island.kind==='stacks';
  for(const [r,y] of RINGS)for(let i=0;i<SEGMENTS;i++){
    const a=i/SEGMENTS*Math.PI*2,j=shape(a)*(r>.8?1+(jr()-.5)*.03:1);
    const yy=flat&&y>2?Math.min(y,island.kind==='reef'?1.2:y):y;
    vertices.push([island.x+Math.cos(a)*island.rx*r*j,yy,island.z+Math.sin(a)*island.rz*r*j]);
  }
  for(let i=0;i<SEGMENTS;i++)faces.push([0,1+(i+1)%SEGMENTS,1+i]);
  for(let r=0;r<RINGS.length-1;r++)for(let i=0;i<SEGMENTS;i++){const a=1+r*SEGMENTS+i,b=1+r*SEGMENTS+(i+1)%SEGMENTS,c=a+SEGMENTS,d=b+SEGMENTS;faces.push([a,b,c],[b,d,c]);}
  // Waterline polygon for the ocean shader (height crosses 0 between the .93 and .99 rings).
  const shore=Array.from({length:SEGMENTS},(_,i)=>{const a=i/SEGMENTS*Math.PI*2,s=shape(a)*.973;return [island.x+Math.cos(a)*island.rx*s,island.z+Math.sin(a)*island.rz*s];});
  return {vertices,faces,shore};
}
export const terrainMeshes=islands.map(island=>({island,...islandMesh(island)}));

/* -------------------------------------------------------------------- hills */
// kind 'peak' is a pointed mountain, 'dome' a soft rise, 'rock' a craggy outcrop.
export const hills=[
  {x:-78,z:-52,rx:30,rz:26,h:22,kind:'dome',seed:1},
  {x:-121+38,z:-371+36,rx:22,rz:20,h:9,kind:'dome',seed:2},
  {x:-121-52,z:-371-30,rx:26,rz:22,h:18,kind:'dome',seed:3},
  {x:331+10,z:-207-50,rx:46,rz:22,h:12,kind:'dome',seed:4},
  {x:299+54,z:251-40,rx:22,rz:24,h:16,kind:'dome',seed:5},
  {x:-107-50,z:375+28,rx:26,rz:22,h:20,kind:'dome',seed:6},
  {x:-390-46,z:-14-4,rx:24,rz:26,h:10,kind:'rock',seed:7},
  {x:-390+44,z:-14+30,rx:22,rz:20,h:14,kind:'dome',seed:8},
  {x:-250,z:-205,rx:56,rz:44,h:78,kind:'peak',seed:9},
  {x:-222,z:-186,rx:30,rz:26,h:44,kind:'peak',seed:10},
  {x:96+8,z:306-4,rx:36,rz:30,h:34,kind:'peak',seed:11},
  {x:-262,z:196,rx:9,rz:8,h:30,kind:'rock',seed:12},
  {x:-248,z:204,rx:7,rz:6,h:20,kind:'rock',seed:13},
  {x:-270,z:182,rx:6,rz:6,h:14,kind:'rock',seed:14},
  {x:108,z:-280,rx:12,rz:10,h:8,kind:'rock',seed:15},
  {x:-430+6,z:560-6,rx:16,rz:14,h:9,kind:'dome',seed:16},
  {x:-452+9,z:232-5,rx:8,rz:7,h:6,kind:'rock',seed:17},
  // Horizon silhouettes (beyond the flight boundary).
  {x:-420,z:-1180,rx:200,rz:130,h:210,kind:'peak',seed:31},
  {x:980,z:-900,rx:170,rz:140,h:160,kind:'peak',seed:32},
  {x:1320,z:120,rx:150,rz:200,h:190,kind:'peak',seed:33},
  {x:760,z:1160,rx:200,rz:130,h:140,kind:'peak',seed:34},
  {x:-820,z:1040,rx:180,rz:150,h:180,kind:'peak',seed:35},
  {x:-1300,z:-160,rx:150,rz:220,h:230,kind:'peak',seed:36},
].map(h=>{const [x,z]=h.seed>30?[h.x,h.z]:relocate(h.x,h.z);return {...h,x,z,shape:shapeFn(h.seed+50),noise:rng(h.seed+90)};});
function hillProfile(kind,r){return kind==='peak'?Math.pow(1-r,1.35):kind==='rock'?Math.pow(1-Math.pow(r,2.2),.8):(1-r*r)*(1-r*.35);}
/**
 * Hill surface. It rises from whatever the island is doing underneath (`base`: plateau, beach or seabed) to
 * its summit, so a hill that runs down to the coast slopes into the beach instead of overhanging it.
 */
export function hillHeight(h,x,z,base=islandBase(x,z)){
  const dx=(x-h.x)/h.rx,dz=(z-h.z)/h.rz,a=Math.atan2(dz,dx),r=Math.hypot(dx,dz)/h.shape(a);
  if(r>=1)return -Infinity;
  const ridge=h.kind==='dome'?0:Math.sin(a*5+h.seed)*.06*(1-r);
  const summit=PLATEAU-.4+h.h*(1+ridge);
  return base+(summit-base)*hillProfile(h.kind,r);
}

/* ------------------------------------------------------------------ height */
function meshHeight(mesh,x,z){
  const r=mesh.island;if(Math.abs(x-r.x)>r.rx*1.25||Math.abs(z-r.z)>r.rz*1.25)return -Infinity;
  for(const ids of mesh.faces){const a=mesh.vertices[ids[0]],b=mesh.vertices[ids[1]],c=mesh.vertices[ids[2]];const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det;
    if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)return u*a[1]+v*b[1]+(1-u-v)*c[1];}
  return -Infinity;
}
/** Height of the island meshes alone (no hills): plateau, grass shoulder, beach, seabed (never below 0). */
export function islandBase(x,z){let height=0;for(const mesh of terrainMeshes)height=Math.max(height,meshHeight(mesh,x,z));return height;}
export function terrainHeight(x,z){
  const base=islandBase(x,z);let height=base;
  for(const h of hills){if(Math.abs(x-h.x)>h.rx*1.2||Math.abs(z-h.z)>h.rz*1.2)continue;height=Math.max(height,hillHeight(h,x,z,base));}
  return height;
}

/* --------------------------------------------------------------- buildings */
// Local specs [x, z, w, d, h, kind, extra]. Kinds are drawn by the matching builder in Scenery.
// Local specs [x, z, worldWidthX, worldDepthZ, height, kind, facing]. facing = quarter turns (0:+z 1:+x 2:-z 3:-x).
const SPECS={
  about:[[-32,-8,14,28,9,'terminal',1],[-30,26,8,8,30,'tower',1],[36,-18,20,26,11,'hangar',3],[36,16,10,12,6,'shed',3]],
  education:[[0,-28,36,13,13,'hall',0],[0,-28,8,8,40,'clocktower',0],[-27,-3,12,24,11,'wing',1],[27,-3,12,24,11,'wing',3],[-30,36,20,14,10,'library',0],[38,36,11,11,9,'observatory',0]],
  skills:[[-6,-8,34,24,14,'hangar',0],[-36,22,18,13,8,'workshop',2],[6,27,14,11,7,'workshop',2],[32,24,14,9,8,'tanks',0],[40,-24,4,4,44,'mast',0],[-44,-40,3,3,30,'turbine',0],[-14,-52,3,3,30,'turbine',0],[18,-52,3,3,30,'turbine',0]],
  experience:[[-24,-20,16,16,34,'office',0],[2,-30,18,14,46,'office',0],[24,-12,14,14,24,'office',0],[-6,20,40,14,9,'concourse',0],[50,36,5,5,30,'crane',1]],
  projects:[[-22,-20,22,14,10,'lab',0],[22,-22,16,14,13,'lab',0],[0,4,8,8,44,'datatower',0],[-34,22,14,14,18,'dish',0],[26,22,16,12,8,'workshop',2],[44,-2,4,4,30,'mast',0]],
  contact:[[-46,-4,9,9,40,'lighthouse',0],[20,-24,6,6,54,'mast',0],[8,12,20,13,8,'station',0],[-24,22,10,9,6,'cottage',0]],
};
export const buildings=regions.flatMap(r=>SPECS[r.id].map((b,i)=>{
  const x=r.x+b[0],z=r.z+b[1];
  return {id:`${r.id}-${b[5]}-${i}`,region:r.id,index:i,lx:b[0],lz:b[1],x,z,w:b[2],d:b[3],h:b[4],kind:b[5],face:b[6],y:terrainHeight(x,z)};
}));
export const shores=terrainMeshes.map(m=>({island:m.island,points:m.shore}));

/* --------------------------------------------------------- clear zones */
// Rectangles (local coords) where trees must not grow: runways, aprons, courtyards, paths.
// Painted ground markings (read from the air, like runway numbers): [local x, local z, width, rotation].
export const LABELS={about:[{text:'36',x:0,z:52,w:9,rot:0},{text:'18',x:0,z:-52,w:9,rot:Math.PI}],education:[{text:'UNIVERSITY',x:0,z:48,w:26,rot:0}],
  skills:[{text:'ENGINEERING',x:24,z:48,w:26,rot:0}],experience:[{text:'CAREER',x:-26,z:46,w:20,rot:0}],projects:[{text:'PROJECTS',x:22,z:46,w:22,rot:0}],contact:[{text:'CONTACT',x:16,z:42,w:20,rot:0}]};
const CLEAR={
  about:[[-17,-130,17,130],[14,-38,54,32],[-58,-26,-18,40],[-70,-4,-18,4],[-60,-30,-44,-12]],
  education:[[-22,-18,22,18],[-4,-60,4,60],[-60,-3,60,3],[-44,26,-14,46],[28,26,48,46]],
  skills:[[-30,-24,24,10],[-50,12,46,36],[-54,-58,30,-30],[-4,-60,4,60]],
  experience:[[-36,-42,36,4],[-30,10,24,30],[30,20,64,52],[-60,-1,60,5]],
  projects:[[-38,-30,38,34],[-4,-60,4,60]],
  contact:[[-58,-16,-34,8],[12,-32,28,-16],[-4,2,22,24],[-32,14,-16,30],[-4,20,4,60],[-60,-3,20,3]],
};
function blocked(region,x,z,margin=0){
  const lx=x-region.x,lz=z-region.z;
  if((LABELS[region.id]??[]).some(l=>Math.abs(lx-l.x)<l.w*.6+4&&Math.abs(lz-l.z)<l.w*.25+5))return true;
  if((CLEAR[region.id]??[]).some(([a,b,c,d])=>lx>a-margin&&lx<c+margin&&lz>b-margin&&lz<d+margin))return true;
  return buildings.some(v=>Math.abs(x-v.x)<v.w/2+5+margin&&Math.abs(z-v.z)<v.d/2+5+margin);
}

/* -------------------------------------------------------------- vegetation */
// Clustered scatter: noise decides groves vs open meadow so nothing looks evenly sprinkled.
const TREE_MIX={about:['pine','pine','round','bush'],education:['round','round','cypress','bush'],skills:['pine','pine','bush'],experience:['round','palm','bush','cypress'],projects:['pine','round','bush'],contact:['pine','pine','bush'],cove:['pine','pine','round'],ridge:['pine','pine','pine','bush'],sandbar:['palm','palm','bush'],lcove:['pine','bush','bush'],camp:['pine','pine','bush'],airstrip:['bush','round','pine']};
export const trees=[];
for(const island of islands){
  const mix=TREE_MIX[island.id]??TREE_MIX[island.kind];if(!mix)continue;
  const r=rng(island.seed*31+7),count=Math.round(island.rx*island.rz/(island.kind?120:150));
  const gx=r()*10,gz=r()*10;
  for(let i=0;i<count*3&&trees.filter(t=>t.island===island.id).length<count;i++){
    const a=r()*Math.PI*2,d=Math.sqrt(r())*.8,x=island.x+Math.cos(a)*island.rx*d,z=island.z+Math.sin(a)*island.rz*d;
    const grove=Math.sin(x*.045+gx)+Math.sin(z*.05+gz)+Math.sin((x+z)*.03);
    if(grove<-.2&&r()>.25)continue;
    if(regions.includes(island)&&blocked(island,x,z))continue;
    if(island.kind==='airstrip'&&Math.abs(x-island.x)<18)continue; // keep the forgotten runway's corridor clear for landings
    if(island.id==='lcove'&&(Math.hypot(x-(island.x-8),z-(island.z+2))<7||(Math.abs(z-(island.z+4))<3.5&&x>island.x-10)||Math.hypot(x-(island.x+4),z-(island.z-6))<4))continue;
    const y=terrainHeight(x,z);if(y<2.2)continue;
    const onBeach=y<4.6,type=onBeach?(mix.includes('palm')?'palm':'bush'):mix[Math.floor(r()*mix.length)];
    trees.push({x,z,y,type,s:(type==='bush'?.65:.62)+r()*.5,rot:r()*Math.PI*2,tint:r(),island:island.id});
  }
}

/* -------------------------------------------------------------- colliders */
function buildingCollider(v){
  const pad=1,slim=['mast','turbine','crane'].includes(v.kind);
  const hx=slim?v.w/2+.5:v.w/2+pad,hz=slim?v.d/2+.5:v.d/2+pad,top=v.h+(v.kind==='hangar'?v.d*.2:v.kind==='lighthouse'?6:2);
  return {id:v.id,x:v.x,y:v.y+top/2,z:v.z,hx,hy:top/2,hz};
}
export const obstacles=[
  ...buildings.map(buildingCollider),
  // Turbine rotors: a thin slab around the hub.
  ...buildings.filter(v=>v.kind==='turbine').map(v=>({id:`${v.id}-rotor`,x:v.x,y:v.y+v.h,z:v.z+1.5,hx:12,hy:12,hz:1.5})),
  ...trees.filter(t=>t.type!=='bush'&&t.s>.95).map((t,i)=>({id:`tree-${i}`,x:t.x,y:t.y+5.5*t.s,z:t.z,hx:2.2*t.s,hy:5.5*t.s,hz:2.2*t.s})),
];


/** Boat routes: closed loops through open water (checked by the tests). */
export const boatRoutes=[
  {kind:'sail',pts:Array.from({length:10},(_,i)=>{const a=i/10*Math.PI*2;return [Math.cos(a)*(188+Math.sin(i*1.7)*9),Math.sin(a)*(184+Math.cos(i*1.3)*8)];}),speed:5.5,scale:1},
  {kind:'motor',pts:Array.from({length:8},(_,i)=>{const a=-i/8*Math.PI*2;return [Math.cos(a)*152,Math.sin(a)*146];}),speed:11,scale:1},
  {kind:'sail',pts:Array.from({length:7},(_,i)=>{const a=i/7*Math.PI*2;return [-372+Math.cos(a)*(52+Math.sin(i*2.1)*6),-222+Math.sin(a)*(44+Math.cos(i*1.7)*5)];}),speed:5,scale:.9},
  {kind:'ferry',pts:Array.from({length:12},(_,i)=>{const a=i/12*Math.PI*2+.3;return [Math.cos(a)*525,Math.sin(a)*510];}),speed:7,scale:1},
];

