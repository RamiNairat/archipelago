import {type Core,glide,noiseLoop,filter,gain,osc,chain} from './core';

const smooth=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
/** A mellow piston-engine timbre: strong fundamental, quickly falling harmonics, slightly uneven (no square-wave buzz). */
function engineWave(c:Core,amps:number[]){const real=new Float32Array(amps.length+1),imag=new Float32Array(amps.length+1);amps.forEach((a,i)=>{const ph=i*1.7;real[i+1]=a*Math.cos(ph);imag[i+1]=a*Math.sin(ph);});return c.ctx.createPeriodicWave(real,imag,{disableNormalization:false});}

// ------------------------------------------------------------------ aircraft
// Four layers, all continuous and all smoothly driven by throttle, airspeed and whether the engine is running:
//   engine  - a warm low piston note (plus a sub-octave) through a lowpass that opens with throttle,
//             with a slow, irregular flutter so it never sounds like a perfect loop;
//   prop    - soft band-limited air "thrum" amplitude-modulated at the blade-pass frequency (no helicopter chop);
//   wind    - broadband airflow rising with airspeed;
//   rush    - a thin high air layer only at high speed.
export class AircraftAudio{
  readonly out:GainNode;private eng:OscillatorNode;private sub:OscillatorNode;private lp:BiquadFilterNode;private engGain:GainNode;
  private propBp:BiquadFilterNode;private propGain:GainNode;private blade:OscillatorNode;private bladeDepth:GainNode;
  private windBp:BiquadFilterNode;private windGain:GainNode;private rushGain:GainNode;private combBp!:BiquadFilterNode;private combGain!:GainNode;
  private rumbleLp:BiquadFilterNode;private rumbleGain:GainNode;private tyreBp:BiquadFilterNode;private tyreGain:GainNode;private squealGain:GainNode;
  /** Smoothed "engine running" level (spins up / winds down). */
  private run=0;
  constructor(private c:Core){
    this.out=gain(c,1);this.out.connect(c.groups.vehicles);
    // Engine.
    this.eng=osc(c,engineWave(c,[1,.62,.42,.3,.2,.14,.09,.06,.04]),60);this.sub=osc(c,'sine',30);
    this.lp=filter(c,'lowpass',320,.6);this.engGain=gain(c,0);const subGain=gain(c,.3);
    const flutterNode=gain(c,1);this.eng.connect(this.lp);chain(this.sub,subGain,this.lp);chain(this.lp,this.engGain,flutterNode,this.out);
    const flutter=noiseLoop(c,'brown'),flutterLp=filter(c,'lowpass',6,.5),flutterAmt=gain(c,.35);chain(flutter,flutterLp,flutterAmt,flutterNode.gain);
    // Firing roughness: fast, irregular amplitude jitter plus a little combustion noise riding the 2nd harmonic,
    // so the engine reads as a machine rather than an organ note.
    const grit=noiseLoop(c,'pink'),gritLp=filter(c,'lowpass',45,.5),gritAmt=gain(c,1.1);chain(grit,gritLp,gritAmt,flutterNode.gain);
    const comb=noiseLoop(c,'pink');this.combBp=filter(c,'bandpass',120,3.5);this.combGain=gain(c,0);chain(comb,this.combBp,this.combGain,this.out);
    // Propeller thrum.
    const air=noiseLoop(c,'pink');this.propBp=filter(c,'bandpass',600,.9);const am=gain(c,.55);this.propGain=gain(c,0);
    chain(air,this.propBp,am,this.propGain,this.out);this.blade=osc(c,'sine',30);this.bladeDepth=gain(c,.45);chain(this.blade,this.bladeDepth,am.gain);
    // Airflow.
    const w=noiseLoop(c,'pink');this.windBp=filter(c,'bandpass',700,.45);this.windGain=gain(c,0);chain(w,this.windBp,this.windGain,this.out);
    const r=noiseLoop(c,'white');const hp=filter(c,'highpass',3200,.5),lp2=filter(c,'lowpass',9000,.5);this.rushGain=gain(c,0);chain(r,hp,lp2,this.rushGain,this.out);
    // On the wheels: a low runway rumble, a soft tyre roar, and (only while braking hard) a faint tyre squeal.
    const rb=noiseLoop(c,'brown');this.rumbleLp=filter(c,'lowpass',140,.7);this.rumbleGain=gain(c,0);chain(rb,this.rumbleLp,this.rumbleGain,this.out);
    const ty=noiseLoop(c,'pink');this.tyreBp=filter(c,'bandpass',500,.8);this.tyreGain=gain(c,0);chain(ty,this.tyreBp,this.tyreGain,this.out);
    const sq=noiseLoop(c,'white'),sqBp=filter(c,'bandpass',2500,7);this.squealGain=gain(c,0);chain(sq,sqBp,this.squealGain,this.out);
  }
  /** running: 0 off, 1 pilot aboard (idle at zero throttle). airbrake / wheelBrake 0..1. */
  update(o:{running:number;throttle:number;speed:number;airbrake:number;grounded:boolean;wheelBrake:number;grass:boolean;dt:number}){
    const t=this.c.ctx.currentTime;
    // Spin up quickly, wind down slowly (like a real prop).
    this.run+=(o.running-this.run)*(1-Math.exp(-o.dt*(o.running>this.run?1.6:.55)));
    const r=this.run,th=Math.min(1,Math.max(0,o.throttle))*Math.min(1,r*1.5),sp=o.speed;
    const f0=(50+th*34+Math.min(sp,60)*.22)*(.55+.45*Math.min(1,r*1.4));
    glide(this.eng.frequency,f0,t,.25);glide(this.sub.frequency,f0/2,t,.25);
    glide(this.lp.frequency,420+th*680+r*80,t,.3);glide(this.combBp.frequency,f0*2,t,.25);glide(this.combGain.gain,r>.01?(.05+th*.06)*Math.min(1,r*1.3):0,t,.3);
    glide(this.engGain.gain,r>.01?(.045+th*.05)*Math.min(1,r*1.3):0,t,.3);
    const blade=f0*.5;
    glide(this.blade.frequency,blade,t,.3);glide(this.propBp.frequency,420+th*520+sp*3,t,.3);
    glide(this.propGain.gain,r>.01?(.03+th*.05)*r:0,t,.35);
    // Airflow falls away with airspeed on the approach; the airbrake adds a lower, rougher buffet.
    glide(this.windBp.frequency,(480+Math.min(sp,60)*24)*(1-o.airbrake*.2),t,.4);glide(this.windGain.gain,smooth(sp,8,52)*.1*(1+o.airbrake*.4),t,.5);
    glide(this.rushGain.gain,smooth(sp,36,56)*.022,t,.6);
    const roll=o.grounded?smooth(sp,.4,26):0;
    glide(this.rumbleLp.frequency,90+Math.min(sp,40)*5,t,.2);glide(this.rumbleGain.gain,roll*(o.grass?.06:.035),t,.15);
    glide(this.tyreBp.frequency,380+Math.min(sp,40)*16,t,.2);glide(this.tyreGain.gain,(o.grounded?smooth(sp,2,28):0)*(o.grass?.008:.018),t,.15);
    glide(this.squealGain.gain,o.grounded&&!o.grass?smooth(sp,3,18)*Math.max(0,o.wheelBrake-.3)*.008:0,t,.12);
  }
  /** 0..1 perceived loudness, for ducking the music. */
  get loudness(){return this.run;}
}

// ---------------------------------------------------------------------- boat
// The water leads, the motor follows: a soft, low outboard purr (rounded wave, lowpassed, a lazy gurgle),
// a hull wash that swells with speed, a hiss of wake and spray at planing speed.
export class BoatAudio{
  readonly out:GainNode;private eng:OscillatorNode;private lp:BiquadFilterNode;private engGain:GainNode;private gurgle:OscillatorNode;
  private washBp:BiquadFilterNode;private washGain:GainNode;private sprayHp:BiquadFilterNode;private sprayGain:GainNode;private run=0;
  constructor(private c:Core){
    this.out=gain(c,1);this.out.connect(c.groups.vehicles);
    this.eng=osc(c,engineWave(c,[1,.34,.18,.1,.05]),38);this.lp=filter(c,'lowpass',260,.5);this.engGain=gain(c,0);const mod=gain(c,1);chain(this.eng,this.lp,this.engGain,mod,this.out);
    this.gurgle=osc(c,'sine',7);const gd=gain(c,.22);chain(this.gurgle,gd,mod.gain);
    const bubbles=noiseLoop(c,'brown'),bl=filter(c,'lowpass',9,.5),bd=gain(c,.3);chain(bubbles,bl,bd,mod.gain);
    const putt=noiseLoop(c,'pink'),pl=filter(c,'lowpass',35,.5),pd=gain(c,1.2);chain(putt,pl,pd,mod.gain);
    // Hull wash (slowly breathing so it never sounds static).
    const wash=noiseLoop(c,'pink');this.washBp=filter(c,'bandpass',650,.55);this.washGain=gain(c,0);const wmod=gain(c,1);chain(wash,this.washBp,this.washGain,wmod,this.out);
    const breathe=osc(c,'sine',.23),bd2=gain(c,.25);chain(breathe,bd2,wmod.gain);
    const spray=noiseLoop(c,'white');this.sprayHp=filter(c,'highpass',2600,.6);const sl=filter(c,'lowpass',8500,.5);this.sprayGain=gain(c,0);chain(spray,this.sprayHp,sl,this.sprayGain,this.out);
  }
  update(o:{running:number;speed:number;throttle:number;boost:boolean;dt:number}){
    const t=this.c.ctx.currentTime;this.run+=(o.running-this.run)*(1-Math.exp(-o.dt*(o.running>this.run?2:.9)));
    const r=this.run,v=Math.abs(o.speed),load=Math.max(0,o.throttle),rev=o.speed<-.3;
    glide(this.eng.frequency,(52+v*2.6+load*9+(o.boost?9:0))*(rev?.9:1)*(.7+.3*r),t,.35);
    glide(this.lp.frequency,330+v*26+load*140,t,.4);
    glide(this.engGain.gain,r>.01?(.014+load*.013+v*.0005)*r:0,t,.35);
    glide(this.gurgle.frequency,5+v*.6,t,.5);
    glide(this.washBp.frequency,520+v*40,t,.5);glide(this.washGain.gain,r>.01?(.03+smooth(v,.5,16)*.16)*Math.min(1,r*2):0,t,.45);
    glide(this.sprayHp.frequency,2200+v*60,t,.5);glide(this.sprayGain.gain,smooth(v,8,24)*.05*(o.boost?1.4:1)*r,t,.5);
  }
  get loudness(){return this.run*.6;}
}
