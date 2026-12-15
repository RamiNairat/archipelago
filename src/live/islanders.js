// The islanders: a dozen small people with jobs, each on a hand-authored loop. Pure and deterministic: where
// someone is and what they are doing is a function of the shared clock, so every player sees roughly the same
// scene without a single position crossing the network. (Little local things, like stepping aside for you or
// looking up at the cargo plane, are each player's own.)
//
// A script is a loop of steps:
//   ['door', x, z, seconds, yaw]   stand at a doorway (this is where they go in and out: weather, night)
//   ['go', x, z, {t?, carry?}]     walk there (t: fixed duration, to keep two people in step)
//   ['do', action, seconds, face]  an action in place; face is a yaw or an [x, z] to look at
//   ['sit', x, z, seconds, yaw, kind?]  sit (kind 'bench' or 'edge' for a dock edge, legs over the water)
// Yaw: facing direction (sin yaw, cos yaw) in world x/z, the same convention as benches in the kit.

/** Bench seat and facing from a kit bench at (x, z) with rotation ry. */
const bench=(x,z,ry)=>({x:x+Math.sin(ry)*.1,z:z+Math.cos(ry)*.1,yaw:ry,fx:x+Math.sin(ry)*.95,fz:z+Math.cos(ry)*.95});
const E={x:-107,z:-328};const e=(x,z)=>[E.x+x,E.z+z];
const eb=(x,z,ry)=>bench(E.x+x,E.z+z,ry);
const B1=eb(-8,-8,Math.PI*1.25);
const K1=bench(-385,2,Math.PI*.8);
const T1=bench(-24,10,Math.PI);

/** Looks: colours and kit. hat: none | cap | hard | beanie. */
const SKIN=['#e5b38f','#c98f69','#8d5a3c','#f0c8a6','#a8714f'];
export const NPCS=[
  /* ----------------------------------------------------------- home base airfield */
  {id:'ramp',name:'Ramp agent',role:'airport',island:'about',look:{shirt:'#ff7a2f',pants:'#2f3b44',skin:SKIN[1],hair:'#2b2320',hat:'hard',hatColor:'#f4f1e6',vest:true},
    night:'stay',rain:'stay',storm:'stay',curious:true,speed:1.25,steps:[
      ['door',24.8,-14,4,-Math.PI/2],['go',19,-14],['do','marshal',16,-Math.PI/2],['go',19,-34],['do','inspect',9,[26,-30]],
      ['go',19,4.5],['do','inspect',8,[22,6]],['go',19,24],['do','idle',10,-Math.PI/2],['go',19,-14],['go',24.8,-14]]},
  {id:'handler',name:'Baggage handler',role:'airport',island:'about',optional:true,look:{shirt:'#f2c14a',pants:'#33414a',skin:SKIN[2],hair:'#1d1a18',hat:'cap',hatColor:'#2f5b8a',vest:true},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.15,steps:[
      ['door',29.6,15,5,-Math.PI/2],['go',27,15],['go',26.6,23.4,{carry:true}],['do','load',5,[30,24]],['go',27,15],
      ['go',36,1.2],['do','work',14,[44,6]],['go',29,5],['go',29.6,15]]},
  {id:'traveller',name:'Traveller',role:'traveller',island:'about',optional:true,look:{shirt:'#5d7fa8',pants:'#3b3a46',skin:SKIN[3],hair:'#7a4a2a',hat:'none',pack:true},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:1.05,steps:[
      ['door',-23.8,2,4,Math.PI/2],['go',T1.fx,T1.fz],['sit',T1.x,T1.z,70,T1.yaw,'bench'],['go',T1.fx,T1.fz],['go',-23.8,2]]},
  // The race marshal looks after the airfield timing board: waves the racers off and checks the times.
  {id:'marshal',name:'Race marshal',role:'airport',island:'about',look:{shirt:'#2c524a',pants:'#2f3b44',skin:SKIN[2],hair:'#1d1a18',hat:'cap',hatColor:'#e0804f',vest:true},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.1,steps:[
      ['door',-23.8,-14,4,Math.PI/2],['go',-15,-25],['do','marshal',18,Math.PI/2],['go',-14.6,-30.5],['do','inspect',9,[-17,-31]],
      ['do','idle',12,Math.PI*.65],['go',-15,-25],['go',-23.8,-14]]},
  // Airport Dispatch: the courier minds the job board and the parcels waiting on the apron.
  {id:'courier',name:'Courier',role:'airport',island:'about',look:{shirt:'#c65a43',pants:'#2f3b44',skin:SKIN[3],hair:'#2b2320',hat:'cap',hatColor:'#284b3d',pack:true,packColor:'#c89a62'},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.05,steps:[
      ['door',42,16,4,Math.PI/2],['go',50.5,13],['do','inspect',22,[55,10]],['go',50.5,5.5],['do','load',6,[52,4]],['do','idle',12,-Math.PI/2],['go',50.5,13],['go',42,16]]},
  /* ---------------------------------------------------------------- home marina */
  // Marina Dispatch: someone with a clipboard by the board, keeping an eye on the boats.
  {id:'dispatcher',name:'Marina dispatcher',role:'dock',island:'about',look:{shirt:'#e0b84a',pants:'#30353b',skin:SKIN[2],hair:'#5a3a24',hat:'beanie',hatColor:'#2f6f7a'},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1,steps:[
      ['door',-46,66,4,0],['go',-47.5,76.5],['do','inspect',25,[-50,74]],['go',-44.5,77.5],['do','idle',15,Math.PI*.9],['go',-46,66]]},
  {id:'fisher',name:'Fisherman',role:'fisher',island:'about',look:{shirt:'#4f6f52',pants:'#3a3631',skin:SKIN[0],hair:'#c9c3b5',hat:'beanie',hatColor:'#b8462f'},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:.95,steps:[
      ['door',-36,72,4,Math.PI],['go',-40.2,80],['go',-40,86.5],['go',-40.9,99.3],['do','fish',170,0],['go',-40,86.5],['go',-40.2,80],['go',-36,72]]},
  {id:'docker',name:'Dock hand',role:'dock',island:'about',look:{shirt:'#2f6f7a',pants:'#30353b',skin:SKIN[4],hair:'#231c18',hat:'cap',hatColor:'#d8d2c0'},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:1.1,steps:[
      ['door',-44,72,5,Math.PI/2],['go',-39.2,82],['go',-39.2,95.5,{carry:true}],['do','load',4,Math.PI/2],['go',-39.2,99.8],
      ['do','ropes',9,Math.PI/2],['go',-39.2,84.5],['do','ropes',7,Math.PI/2],['go',-39.2,82],['go',-44,72]]},
  /* ------------------------------------------------------------------- campus */
  {id:'student-a',name:'Student',role:'student',island:'education',look:{shirt:'#c65a43',pants:'#3a4a63',skin:SKIN[0],hair:'#5a3a24',hat:'none',pack:true,packColor:'#2f5b4a'},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.2,steps:[
      ['door',...e(-19.8,-4),4,Math.PI/2],['go',...e(-12,-1)],['go',B1.fx,B1.fz],['sit',B1.x,B1.z,45,B1.yaw,'bench'],['go',B1.fx,B1.fz],
      ['go',...e(-4.6,-5.2)],['go',...e(-1.4,-12)],['go',...e(-1.4,-20)],['do','idle',6,Math.PI],['go',...e(-1.4,-12)],['go',...e(-12,-1)],['go',...e(-19.8,-4)]]},
  {id:'student-b',name:'Student',role:'student',island:'education',sync:'chat',look:{shirt:'#e9d9b5',pants:'#4a4f5c',skin:SKIN[2],hair:'#16120f',hat:'none',pack:true,packColor:'#b8462f'},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:1.1,steps:[
      ['door',...e(20,-.8),3,-Math.PI/2],['go',...e(12.6,-.8),{t:7}],['do','chat',70,e(11.2,.8)],['go',...e(20,-.8),{t:7}]]},
  {id:'student-c',name:'Student',role:'student',island:'education',sync:'chat',look:{shirt:'#6f8f5a',pants:'#2e3440',skin:SKIN[3],hair:'#b07a3a',hat:'beanie',hatColor:'#3f5a8a'},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:1.1,steps:[
      ['door',...e(20,.8),3,-Math.PI/2],['go',...e(11.2,.8),{t:7}],['do','chat',70,e(12.6,-.8)],['go',...e(20,.8),{t:7}]]},
  {id:'student-d',name:'Student',role:'student',island:'education',optional:true,look:{shirt:'#3f5a8a',pants:'#3a3631',skin:SKIN[1],hair:'#2b2320',hat:'cap',hatColor:'#e0804f',pack:true,packColor:'#e0b84a'},
    night:'leave',rain:'leave',storm:'leave',curious:true,speed:1.3,steps:[
      ['door',...e(1.4,-20.2),4,0],['go',...e(1.4,-12)],['go',...e(5,-5)],['go',...e(5,5)],['go',...e(1.2,10)],['go',...e(1.2,70)],
      ['go',...e(6,74)],['go',...e(6.4,96)],['do','idle',18,0],['go',...e(6,74)],['go',...e(1.2,70)],['go',...e(1.2,10)],['go',...e(5,5)],['go',...e(5,-5)],['go',...e(1.4,-12)],['go',...e(1.4,-20.2)]]},
  /* -------------------------------------------------------- engineering hangar */
  {id:'mech-a',name:'Mechanic',role:'mechanic',island:'skills',look:{shirt:'#46607a',pants:'#46607a',skin:SKIN[4],hair:'#231c18',hat:'cap',hatColor:'#c65a43'},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.1,steps:[
      ['door',285,-177.6,5,0],['go',296,-176],['go',296,-167],['go',290.3,-167],['do','work',18,[289.4,-171]],
      ['go',296,-167],['go',296,-176],['do','inspect',7,[289,-172]],['go',285,-177.6]]},
  {id:'mech-b',name:'Mechanic',role:'mechanic',island:'skills',optional:true,look:{shirt:'#c9a24a',pants:'#3b4148',skin:SKIN[0],hair:'#7a4a2a',hat:'none'},
    night:'leave',rain:'stay',storm:'leave',curious:true,speed:1.05,steps:[
      ['door',299,-162.8,5,Math.PI],['go',304,-166.2],['do','work',15,[301,-171]],['go',309,-170],['do','inspect',8,[289,-172]],['go',304,-166.2],['go',299,-162.8]]},
  /* --------------------------------------------------------------- lighthouse */
  {id:'keeper',name:'Lighthouse keeper',role:'keeper',island:'contact',look:{shirt:'#2f4a6a',pants:'#3a3631',skin:SKIN[0],hair:'#d8d2c4',hat:'cap',hatColor:'#1f2e40'},
    night:'stay',rain:'stay',storm:'stay',curious:true,speed:.95,steps:[
      ['door',-362.8,10,6,Math.PI/2],['go',-360,3.5],['go',-378,0.5],['go',K1.fx,K1.fz],['sit',K1.x,K1.z,50,K1.yaw,'bench'],['go',K1.fx,K1.fz],
      ['go',-380,-7],['go',-384.4,-12.5],['do','inspect',12,[-391,-16]],['go',-380,-7],['go',-378,0.5],['go',-360,3.5],['go',-362.8,10]]},
  {id:'sitter',name:'Islander',role:'sitter',island:'contact',look:{shirt:'#d9cbb0',pants:'#4a5a6a',skin:SKIN[1],hair:'#3a2a20',hat:'none'},
    night:'stay',rain:'leave',storm:'leave',curious:true,speed:.9,steps:[
      ['door',-345,60,5,0],['go',-344.9,67.6],['go',-345.1,84.1],['sit',-345.1,84.75,220,0,'edge'],['go',-344.9,67.6],['go',-345,60]]},
];

/**
 * Mission people: drawn with the islanders but placed by the mission controller each frame (missions/actors.ts),
 * so they have looks and no script. pax0..2 wait on jetties for a ride, the recipient takes a parcel, keeperM is the
 * keeper waiting at the cottage door while a supply run is on its way.
 */
export const MISSION_CAST=[
  {id:'pax0',name:'Nora',role:'passenger',external:true,look:{shirt:'#4f6f52',pants:'#3a3631',skin:SKIN[1],hair:'#8a5a3a',hat:'beanie',hatColor:'#b8462f',pack:true,packColor:'#6a4a36'}},
  {id:'pax1',name:'Theo',role:'passenger',external:true,look:{shirt:'#f0ece0',pants:'#3f5a8a',skin:SKIN[0],hair:'#d8b070',hat:'cap',hatColor:'#e6b03a',pack:true,packColor:'#2f8c86'}},
  {id:'pax2',name:'Ines',role:'passenger',external:true,look:{shirt:'#5c9a55',pants:'#4a4f5c',skin:SKIN[4],hair:'#16120f',hat:'none',pack:true,packColor:'#95508c'}},
  {id:'recipient',name:'Recipient',role:'recipient',external:true,look:{shirt:'#3f7fc4',pants:'#33414a',skin:SKIN[3],hair:'#2b2320',hat:'none'}},
  {id:'keeperM',name:'Lighthouse keeper',role:'keeper',external:true,look:{shirt:'#2f4a6a',pants:'#3a3631',skin:SKIN[0],hair:'#d8d2c4',hat:'cap',hatColor:'#1f2e40'}},
];

/* ------------------------------------------------------------------ compiling */
/** Turn steps into timed segments: {kind:'walk'|'act', t0, t1, ...}. */
export function compile(npc){
  const segs=[];let t=0,x=npc.steps[0][1],z=npc.steps[0][2];
  for(const s of npc.steps){
    if(s[0]==='door'){segs.push({kind:'act',action:'idle',door:true,t0:t,t1:t+s[3],x:s[1],z:s[2],yaw:s[4]});t+=s[3];x=s[1];z=s[2];}
    else if(s[0]==='go'){const d=Math.hypot(s[1]-x,s[2]-z);const dur=s[3]?.t??d/npc.speed;if(d>.01){segs.push({kind:'walk',t0:t,t1:t+dur,x0:x,z0:z,x1:s[1],z1:s[2],len:d,carry:!!s[3]?.carry,yaw:Math.atan2(s[1]-x,s[2]-z)});t+=dur;}x=s[1];z=s[2];}
    else if(s[0]==='do'){const f=s[3],yaw=Array.isArray(f)?Math.atan2(f[0]-x,f[1]-z):f;segs.push({kind:'act',action:s[1],t0:t,t1:t+s[2],x,z,yaw,carry:s[1]==='load'});t+=s[2];}
    else if(s[0]==='sit'){segs.push({kind:'act',action:s[5]==='edge'?'sitEdge':'sit',t0:t,t1:t+s[3],x:s[1],z:s[2],yaw:s[4],from:{x,z}});t+=s[3];} // stands back up to where they sat down from
  }
  return {segs,total:t};
}
const hashStr=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0)/4294967296;};
/** Each islander's loop starts at its own offset, so nobody is in step with anybody else by accident. */
export const offsetOf=npc=>hashStr(npc.sync??npc.id)*1000;

/** Where someone is at script time t (seconds, any value). */
export function sample(plan,t){
  const tt=((t%plan.total)+plan.total)%plan.total;
  let lo=0,hi=plan.segs.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(plan.segs[m].t0<=tt)lo=m;else hi=m-1;}
  const s=plan.segs[lo],u=(tt-s.t0)/Math.max(1e-6,s.t1-s.t0);
  if(s.kind==='walk')return {seg:lo,x:s.x0+(s.x1-s.x0)*u,z:s.z0+(s.z1-s.z0)*u,yaw:s.yaw,walking:true,action:s.carry?'carry':'walk',dist:s.len*u,u,left:s.t1-tt,carry:s.carry,door:false};
  // Sitting: settle from the approach point onto the seat in the first and last moments.
  let x=s.x,z=s.z;if(s.from){const k=Math.min(1,(tt-s.t0)/1.2,(s.t1-tt)/1.2);x=s.from.x+(s.x-s.from.x)*k;z=s.from.z+(s.z-s.from.z)*k;}
  return {seg:lo,x,z,yaw:s.yaw,walking:false,action:s.action,dist:0,u,left:s.t1-tt,elapsed:tt-s.t0,carry:!!s.carry&&u<.5,door:!!s.door};
}

/** Who should be out right now. Light, rain and storms each have their own say. */
export function wantsOut(npc,{night,rain,storm}){
  if(storm>.5&&npc.storm==='leave')return false;
  if(rain>.32&&npc.rain==='leave')return false;
  if(night>.55&&npc.night==='leave')return false;
  return true;
}
