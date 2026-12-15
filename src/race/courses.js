// Race courses: pure data + geometry, shared by the game, the relay (validation) and the node tests.
// Authoring: add an entry to COURSES with a start pose and a list of gates, then run `npm run race:check`
// (scripts/race-check.mjs) to see lengths, clearances and turn angles, and `npm test` to prove it's flyable.
//
// Conventions (same as the flight model): x east, z south, y up. Heading 0 points north (towards -z) and
// increases clockwise: forward = (sin h, -cos h).
//   plane gate: [x, y, z, r?]   a vertical ring of radius r (default course.r) facing along the course
//   boat gate:  [x, z, w?]      two buoys w metres either side of the line (default course.w)
// A sprint finishes at its last gate. A circuit finishes each lap by crossing the start line again.

/** Race hubs: where races are found in the world. `board` is the timing board (on foot); `area` is where it is discovered. */
export const HUBS=[
  {id:'airfield',name:'Home base airfield',kind:'Air races',board:{x:-17,z:-31,ry:Math.PI/2},area:{x:0,z:0,r:150}},
  {id:'marina',name:'Home marina',kind:'Boat races',board:{x:-33,z:78,ry:-.53},area:{x:-40,z:120,r:120}},
  {id:'lighthouse',name:'Lighthouse point',kind:'Air and boat races',board:{x:-345,z:48,ry:0},area:{x:-340,z:60,r:170}},
];

export const DIFFICULTY={easy:'Easy',medium:'Medium',hard:'Hard'};

/** @typedef {{id:string,name:string,vehicle:'plane'|'boat',type:'sprint'|'circuit',difficulty:'easy'|'medium'|'hard',laps:number,hub:string,blurb:string,r?:number,w?:number,start:{x:number,y?:number,z:number,heading?:number},gates:number[][],multiplayer?:boolean,ghost?:boolean}} CourseDef */
/** @type {CourseDef[]} */
const DEFS=[
  /* ------------------------------------------------------------------- air */
  {id:'coastline',name:'Coastline Run',vehicle:'plane',type:'sprint',difficulty:'easy',laps:1,hub:'airfield',r:17,
    blurb:'Wide gates along the south shore, around Career coast and in over the forgotten runway.',
    start:{x:-20,y:30,z:154},
    gates:[[110,24,150],[225,22,108],[340,26,106],[428,28,188],[438,28,300],[486,30,350],[496,26,440]]},
  {id:'lighthouse',name:'Lighthouse Circuit',vehicle:'plane',type:'circuit',difficulty:'medium',laps:2,hub:'lighthouse',r:14,
    blurb:'Two laps round Lighthouse point: out past the keeper’s tower, under the ridge and back over the landing.',
    start:{x:-268,y:30,z:120},
    gates:[[-393,30,135],[-493,34,65],[-509,36,-49],[-433,36,-140],[-307,34,-155],[-207,32,-85],[-191,30,29]]},
  {id:'islandhop',name:'Island Hop',vehicle:'plane',type:'sprint',difficulty:'medium',laps:1,hub:'airfield',r:15,
    blurb:'Campus, cliffs and the lighthouse: a long tour of the western islands.',
    start:{x:-26,y:50,z:-112},
    gates:[[-40,36,-232],[-30,40,-332],[-150,32,-448],[-300,34,-330],[-440,32,-150],[-480,30,-10],[-436,26,118],[-330,26,240],[-210,30,266],[-96,32,236]]},
  {id:'lowdash',name:'Low Altitude Dash',vehicle:'plane',type:'sprint',difficulty:'hard',laps:1,hub:'airfield',r:9,
    blurb:'Skim the water round the sandbar and back through the reef channel. Tight gates, no margin.',
    start:{x:170,y:13,z:48},
    gates:[[200,12,-40],[280,11,-48],[360,12,-20],[392,13,48],[350,12,104],[270,11,112],[200,12,80],[170,13,0],[150,12,-96],[110,13,-180],[150,14,-238]]},
  /* ------------------------------------------------------------------ boat */
  {id:'marina',name:'Marina Loop',vehicle:'boat',type:'circuit',difficulty:'easy',laps:3,hub:'marina',w:9,
    blurb:'Three easy laps in the bay south of the marina. Wide gates, gentle turns.',
    start:{x:-20,z:136,heading:Math.PI/2},
    gates:[[42,162],[42,214],[-20,240],[-82,214],[-82,162]]},
  {id:'channel',name:'Channel Run',vehicle:'boat',type:'sprint',difficulty:'medium',laps:1,hub:'marina',w:7,
    blurb:'Out of the marina, past the sea stacks and through the channel to Lighthouse Cove.',
    start:{x:-60,z:134,heading:Math.PI*.62},
    gates:[[-130,184],[-188,224],[-262,236],[-324,196],[-352,140],[-430,148],[-470,212],[-430,262],[-352,250]]},
  {id:'reef',name:'Reef Slalom',vehicle:'boat',type:'sprint',difficulty:'hard',laps:1,hub:'marina',w:4.5,
    blurb:'A slalom up to the reef, round the beacon and back. Narrow gates, quick hands.',
    start:{x:150,z:-112,heading:-Math.PI*.12},
    gates:[[148,-142],[166,-164],[146,-186],[164,-208],[150,-232],[150,-278],[108,-298],[66,-288],[52,-246],[70,-204],[50,-176],[68,-150]]},
  {id:'buoys',name:'Lighthouse Buoys',vehicle:'boat',type:'circuit',difficulty:'medium',laps:2,hub:'lighthouse',w:6,
    blurb:'Two laps round Lighthouse Cove, close to the rocks.',
    start:{x:-330,z:112,heading:Math.PI*1.25},
    gates:[[-400,128],[-458,160],[-462,234],[-404,262],[-338,250],[-318,196]]},
];

const fwd=h=>({x:Math.sin(h),z:-Math.cos(h)});
const headingOf=(dx,dz)=>Math.atan2(dx,-dz);
/** Unit vector halfway between two directions (falls back to the first when they cancel out). */
function bisect(a,b){const x=a.x+b.x,z=a.z+b.z,l=Math.hypot(x,z);return l<1e-6?a:{x:x/l,z:z/l};}

/**
 * Expand a definition into what every system uses: positioned gates with a facing normal, the order they are
 * flown in (circuits end each lap on the start line), length, a par time and the minimum believable time.
 */
export function buildCourse(d){
  const plane=d.vehicle==='plane',r=d.r??14,w=d.w??7;
  const pts=d.gates.map(g=>plane?{x:g[0],y:g[1],z:g[2],r:g[3]??r}:{x:g[0],y:0,z:g[1],r:g[2]??w});
  const first=pts[0],startHeading=d.start.heading??headingOf(first.x-d.start.x,first.z-d.start.z);
  const start={x:d.start.x,y:plane?d.start.y??30:0,z:d.start.z,heading:startHeading,r:plane?r+2:w+2};
  // The line the course is flown along: start, every gate, and for a circuit the start line again.
  const path=[start,...pts,...(d.type==='circuit'?[start]:[])];
  const gates=pts.map((p,i)=>{
    const prev=path[i],next=path[i+2];
    const din=(()=>{const x=p.x-prev.x,z=p.z-prev.z,l=Math.hypot(x,z)||1;return {x:x/l,z:z/l};})();
    const dout=next?(()=>{const x=next.x-p.x,z=next.z-p.z,l=Math.hypot(x,z)||1;return {x:x/l,z:z/l};})():din;
    const n=bisect(din,dout);
    return {i,x:p.x,y:p.y,z:p.z,r:p.r,nx:n.x,nz:n.z,heading:headingOf(n.x,n.z),finish:false};
  });
  // Circuits: the start line doubles as the lap line, facing the way the course comes back into it.
  const lapLine=d.type==='circuit'?(()=>{const last=pts[pts.length-1],x=start.x-last.x,z=start.z-last.z,l=Math.hypot(x,z)||1,f=fwd(startHeading);const n=bisect({x:x/l,z:z/l},f);
    return {i:pts.length,x:start.x,y:start.y,z:start.z,r:start.r,nx:n.x,nz:n.z,heading:headingOf(n.x,n.z),finish:true,line:true};})():null;
  if(!lapLine)gates[gates.length-1].finish=true;
  const lap=lapLine?[...gates,lapLine]:gates;
  let lapLength=0;for(let i=1;i<path.length;i++)lapLength+=Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y,path[i].z-path[i-1].z);
  const laps=d.type==='circuit'?Math.max(1,d.laps):1,length=lapLength*laps;
  // Typical average speed: planes ~38 m/s, boats ~19 m/s. Nobody can average more than VMAX (validation).
  const typical=plane?38:19;
  return {...d,laps,r,w,start,gates,lap,lapLength,length,total:lap.length*laps,
    par:length/typical,minTime:length/VMAX[d.vehicle],multiplayer:d.multiplayer!==false,ghost:d.ghost!==false};
}
/** Fastest believable average ground speed (m/s), generous: diving at full throttle with a tailwind; a boat on boost. */
export const VMAX={plane:62,boat:34};

export const COURSES=DEFS.map(buildCourse);
export const courseById=id=>COURSES.find(c=>c.id===id)??null;
export const coursesAt=hub=>COURSES.filter(c=>c.hub===hub);

/** The gate expected after `k` checkpoints (k counts across laps), and which lap that is. */
export function gateAt(course,k){const n=course.lap.length;return {gate:course.lap[k%n],lap:Math.floor(k/n),index:k%n};}

/**
 * Starting grid. Planes: a rolling start along the start heading so the aircraft crosses the line exactly at GO.
 * Boats: a standing start behind the line. Slot 0 is the centre (solo), others fan out either side and back.
 * @param {ReturnType<typeof buildCourse>} course @param {number} slot @param {number} runup metres before the line at the start of the countdown
 */
export function gridSlot(course,slot=0,runup=0){
  const s=course.start,f=fwd(s.heading),right={x:-f.z,z:f.x};
  const side=slot===0?0:(slot%2?1:-1)*Math.ceil(slot/2),row=course.vehicle==='plane'?(slot%2?8:0):(Math.ceil(slot/2)>1?7:0);
  const spacing=course.vehicle==='plane'?13:6.5,back=course.vehicle==='plane'?row:8+row;
  const x=s.x+right.x*side*spacing-f.x*(back+runup),z=s.z+right.z*side*spacing-f.z*(back+runup);
  return {x,y:s.y,z,heading:s.heading};
}

/** Rough position along the course for live placement: completed checkpoints plus progress towards the next. */
export function progressOf(course,k,pos){
  const {gate}=gateAt(course,k),prev=k===0?course.start:gateAt(course,k-1).gate;
  const seg=Math.hypot(gate.x-prev.x,gate.z-prev.z)||1,left=Math.hypot(gate.x-pos.x,gate.z-pos.z);
  return k+Math.max(0,Math.min(.999,1-left/seg));
}
