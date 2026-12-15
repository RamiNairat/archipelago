import {type Core,glide,noiseLoop,filter,gain,osc,chain,burst,tone} from './core';

// World-event sounds: a cargo plane's heavy distant drone (follows the aircraft's distance), a lighthouse
// siren that wails a few times as the emergency beacon starts, and a whale's breath when you are close.
export class EventAudio{
  private droneGain:GainNode;private droneLp:BiquadFilterNode;private a:OscillatorNode;private b:OscillatorNode;
  constructor(private c:Core){
    const out=c.groups.environment;
    this.a=osc(c,'sawtooth',62);this.b=osc(c,'sawtooth',65.5);this.droneLp=filter(c,'lowpass',220,.7);this.droneGain=gain(c,0);
    const n=noiseLoop(c,'brown'),nl=filter(c,'lowpass',300,.5),ng=gain(c,.6);
    chain(this.a,this.droneLp);chain(this.b,this.droneLp);chain(n,nl,ng,this.droneLp);chain(this.droneLp,this.droneGain,out);
  }
  /** distance in metres to the cargo plane (Infinity when there is none). */
  cargo(distance:number){
    const t=this.c.ctx.currentTime,level=Number.isFinite(distance)?Math.min(1,180/Math.max(distance,60))**1.6:0;
    glide(this.droneGain.gain,level*.05,t,.6);glide(this.droneLp.frequency,160+level*260,t,.6);
  }
  /** A slow two-tone wail, softened by distance (0..1 strength). */
  siren(strength:number){
    const c=this.c,t=c.ctx.currentTime,s=Math.min(1,strength);if(s<.03)return;
    for(let i=0;i<3;i++){tone(c,c.groups.environment,{freq:620,to:880,type:'triangle',gain:.014*s,attack:.6,decay:1.1,when:t+i*2.2});tone(c,c.groups.environment,{freq:880,to:620,type:'triangle',gain:.012*s,attack:.3,decay:.9,when:t+i*2.2+1.1});}
  }
  /** The whale's blow: a breathy whoosh. */
  blow(strength:number){if(strength<.03)return;burst(this.c,this.c.groups.environment,{kind:'pink',type:'bandpass',freq:700,q:.7,gain:.06*Math.min(1,strength),attack:.08,decay:1.4,sweep:.5});}
}
