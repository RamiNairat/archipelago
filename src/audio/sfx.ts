import {type Core,burst,tone} from './core';

export type Surface='grass'|'wood'|'stone'|'sand';
const rand=(a:number,b:number)=>a+Math.random()*(b-a);

// Short, soft one-shots. Vehicle-ish transitions go to the vehicles group, footsteps and little world
// touches to the environment group, interface cues to the ui group. Every call is randomised slightly.
export class Sfx{
  constructor(private c:Core){}
  private get ui(){return this.c.groups.ui;}
  private get world(){return this.c.groups.environment;}
  private get veh(){return this.c.groups.vehicles;}
  step(surface:Surface,strength:number,pan=0){
    const s=.5+.5*strength,w=this.world,c=this.c;
    if(surface==='wood'){tone(c,w,{freq:rand(150,190),to:120,gain:.035*s,attack:.002,decay:.09,pan});burst(c,w,{type:'bandpass',freq:rand(700,950),q:1.6,gain:.03*s,decay:.07,pan});}
    else if(surface==='stone'){burst(c,w,{type:'bandpass',freq:rand(1300,1900),q:1.1,gain:.016*s,decay:.045,pan});tone(c,w,{freq:rand(110,140),gain:.012*s,attack:.002,decay:.05,pan});}
    else if(surface==='sand')burst(c,w,{kind:'pink',type:'bandpass',freq:rand(900,1400),q:.7,gain:.028*s,attack:.012,decay:.12,pan});
    else{burst(c,w,{kind:'pink',type:'lowpass',freq:rand(600,900),q:.5,gain:.03*s,attack:.006,decay:.1,pan});burst(c,w,{type:'highpass',freq:3800,q:.5,gain:.008*s,decay:.06,pan});}
  }
  /** The pilot lands from a hop (out of the plane, onto a dock, into a boat). */
  land(surface:Surface){this.step(surface,1);window.setTimeout(()=>this.step(surface,.6),110);}
  boardBoat(){const c=this.c;tone(c,this.veh,{freq:92,to:70,gain:.07,attack:.005,decay:.35});burst(c,this.world,{kind:'pink',type:'lowpass',freq:700,gain:.05,attack:.03,decay:.5,sweep:.5});
    window.setTimeout(()=>burst(c,this.world,{kind:'pink',type:'bandpass',freq:500,q:1.2,gain:.03,attack:.02,decay:.3}),350);}
  leaveBoat(){const c=this.c;burst(c,this.world,{kind:'pink',type:'lowpass',freq:650,gain:.035,attack:.03,decay:.4,sweep:.6});}
  bump(strength:number){const c=this.c;tone(c,this.veh,{freq:85,to:45,gain:.08*strength,attack:.004,decay:.25});burst(c,this.world,{kind:'pink',type:'lowpass',freq:900,gain:.05*strength,attack:.01,decay:.35,sweep:.5});}
  impact(){const c=this.c;tone(c,this.veh,{freq:90,to:38,gain:.09,attack:.004,decay:.3});burst(c,this.veh,{kind:'brown',type:'lowpass',freq:400,gain:.06,attack:.005,decay:.35});}
  latch(){const c=this.c;tone(c,this.veh,{freq:1500,type:'triangle',gain:.012,attack:.002,decay:.04});tone(c,this.veh,{freq:1050,type:'triangle',gain:.01,attack:.002,decay:.05,when:c.ctx.currentTime+.07});}
  /** Tyres meeting tarmac: a short chirp and a soft thump, both scaled by how firmly it touched (0..1+). */
  touchdown(strength=1){const c=this.c,s=Math.min(1.3,Math.max(.25,strength));burst(c,this.veh,{type:'bandpass',freq:rand(1500,1900),q:1.5,gain:.03*s,attack:.004,decay:.1+.06*s,sweep:.6});
    window.setTimeout(()=>burst(c,this.veh,{type:'bandpass',freq:rand(1400,1800),q:1.6,gain:.018*s,attack:.004,decay:.1,sweep:.6}),70);tone(c,this.veh,{freq:70,to:48,gain:.05*s,attack:.005,decay:.3});}
  /** A friendly two-tone boat horn (rounded, filtered: a toot, not a buzz). */
  horn(){const c=this.c,t=c.ctx.currentTime;for(const [f,g] of [[262,.03],[330,.022],[524,.006]] as const){tone(c,this.veh,{freq:f,type:'triangle',gain:g,attack:.05,decay:.7,when:t});}}
  bell(){const c=this.c;[[523.3,.05],[1318.5,.022],[2093,.01],[784,.018]].forEach(([f,g],i)=>tone(c,this.ui,{freq:f,gain:g,attack:.004,decay:2.6-i*.4}));}
  /** Secret discovered: a small ascending bell arpeggio. */
  discovery(){const c=this.c,t=c.ctx.currentTime;[659.3,830.6,987.8,1318.5].forEach((f,i)=>{tone(c,this.ui,{freq:f,gain:.028,attack:.005,decay:1.2,when:t+i*.11});tone(c,this.ui,{freq:f*2.01,gain:.006,attack:.005,decay:.7,when:t+i*.11});});}
  panelOpen(){const c=this.c,t=c.ctx.currentTime;tone(c,this.ui,{freq:523.3,gain:.022,attack:.004,decay:.5,when:t});tone(c,this.ui,{freq:784,gain:.018,attack:.004,decay:.6,when:t+.07});burst(c,this.ui,{kind:'pink',type:'bandpass',freq:1800,q:.6,gain:.008,attack:.08,decay:.25});}
  panelClose(){const c=this.c;tone(c,this.ui,{freq:587.3,to:523.3,gain:.015,attack:.004,decay:.4});}
  dayNight(toNight:boolean){const c=this.c,t=c.ctx.currentTime,notes=toNight?[987.8,784,659.3]:[659.3,784,987.8];
    notes.forEach((f,i)=>tone(c,this.ui,{freq:f,type:'triangle',gain:.012,attack:.01,decay:.9,when:t+i*.09}));}
  /* Missions: warm, wooden little cues (a job taken, a parcel lifted, someone stepping aboard, a job done). */
  missionAccept(){const c=this.c,t=c.ctx.currentTime;tone(c,this.ui,{freq:587.3,type:'triangle',gain:.022,attack:.004,decay:.35,when:t});tone(c,this.ui,{freq:880,type:'triangle',gain:.018,attack:.004,decay:.45,when:t+.08});}
  missionPickup(){const c=this.c;tone(c,this.world,{freq:140,to:95,gain:.05,attack:.004,decay:.2});burst(c,this.world,{kind:'pink',type:'bandpass',freq:900,q:1.2,gain:.03,attack:.005,decay:.12});
    tone(c,this.ui,{freq:784,gain:.015,attack:.004,decay:.4,when:c.ctx.currentTime+.12});}
  missionBoard(){this.boardBoat();const c=this.c;tone(c,this.ui,{freq:659.3,gain:.016,attack:.005,decay:.5,when:c.ctx.currentTime+.25});}
  missionComplete(){const c=this.c,t=c.ctx.currentTime;[523.3,659.3,784,1046.5,1318.5].forEach((f,i)=>{tone(c,this.ui,{freq:f,type:i%2?'sine':'triangle',gain:.022,attack:.005,decay:1,when:t+i*.075});});}
  missionFail(){const c=this.c;tone(c,this.ui,{freq:440,to:349.2,type:'triangle',gain:.02,attack:.006,decay:.6});}
  /* Racing: soft, rounded cues that sit with the island theme (no buzzers). */
  /** Countdown 3, 2, 1: a short marimba-like tick; GO: the same note an octave up with a fifth. */
  raceBeep(){const c=this.c;tone(c,this.ui,{freq:659.3,type:'triangle',gain:.03,attack:.004,decay:.22});tone(c,this.ui,{freq:1318.5,gain:.006,attack:.004,decay:.12});}
  raceGo(){const c=this.c,t=c.ctx.currentTime;tone(c,this.ui,{freq:1318.5,type:'triangle',gain:.032,attack:.004,decay:.5,when:t});tone(c,this.ui,{freq:1975.5,gain:.012,attack:.004,decay:.45,when:t});
    burst(c,this.ui,{kind:'pink',type:'highpass',freq:3000,gain:.006,attack:.01,decay:.3});}
  /** Through a gate: two quick rising notes, randomised a touch so a long course never drones. */
  raceGate(){const c=this.c,t=c.ctx.currentTime,b=rand(0,1)<.5?784:830.6;tone(c,this.ui,{freq:b,gain:.022,attack:.003,decay:.25,when:t});tone(c,this.ui,{freq:b*1.335,gain:.02,attack:.003,decay:.35,when:t+.06});}
  raceLap(){const c=this.c,t=c.ctx.currentTime;[784,987.8,1174.7].forEach((f,i)=>tone(c,this.ui,{freq:f,type:'triangle',gain:.022,attack:.004,decay:.5,when:t+i*.08}));}
  raceFinish(){const c=this.c,t=c.ctx.currentTime;[523.3,659.3,784,1046.5].forEach((f,i)=>{tone(c,this.ui,{freq:f,gain:.026,attack:.005,decay:1.1,when:t+i*.09});tone(c,this.ui,{freq:f*2,gain:.005,attack:.005,decay:.6,when:t+i*.09});});}
  /** New personal best: the finish phrase, then a little sparkle on top. */
  racePB(){this.raceFinish();const c=this.c,t=c.ctx.currentTime+.42;[1568,1975.5,2349.3,3136].forEach((f,i)=>tone(c,this.ui,{freq:f,gain:.011,attack:.004,decay:.7,when:t+i*.06}));}
  /** Missed a gate: one low, soft falling note (a nudge, not a buzzer). */
  raceMiss(){const c=this.c;tone(c,this.ui,{freq:392,to:330,type:'triangle',gain:.026,attack:.006,decay:.45});}
  /** A multiplayer race is starting: a gentle bell, so you notice even while looking elsewhere. */
  raceStart(){const c=this.c;[[659.3,.035],[1318.5,.012],[1975.5,.006]].forEach(([f,g],i)=>tone(c,this.ui,{freq:f,gain:g,attack:.004,decay:1.6-i*.3}));}
  soundOn(){const c=this.c;tone(c,this.ui,{freq:784,gain:.015,attack:.01,decay:.5});}
}
