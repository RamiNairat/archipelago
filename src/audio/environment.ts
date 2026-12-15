import {type Core,glide,noiseLoop,filter,gain,osc,chain,panner,burst,tone} from './core';

const smooth=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const rand=(a:number,b:number)=>a+Math.random()*(b-a);

export type Place={coast:number;dock:number;dockAngle:number;inland:number;onLand:boolean;overWater:boolean;airport:number;windy:number};

// The world's bed of sound. Continuous layers (sea swell, wind with gusts) are always there and only change
// level; everything event-like (breaking waves, gulls, songbirds, crickets, water lapping at piles) is
// scheduled sparsely, with random timing, pitch and stereo position, so nothing ever loops audibly.
export class EnvironmentAudio{
  readonly out:GainNode;
  private humGain:GainNode;private rainGain:GainNode;private patterGain:GainNode;private seaLp:BiquadFilterNode;private seaGain:GainNode;private windBp:BiquadFilterNode;private windGain:GainNode;
  private next={wave:0,gull:0,bird:0,lap:0,cricket:0};private crickets=[{f:4300,pan:-.5,phase:0},{f:4750,pan:.45,phase:.4},{f:3900,pan:.1,phase:.8}];
  constructor(private c:Core){
    this.out=gain(c,1);this.out.connect(c.groups.environment);
    // Sea: deep brown-noise swell whose filter breathes slowly.
    const sea=noiseLoop(c,'pink');this.seaLp=filter(c,'lowpass',520,.4);this.seaGain=gain(c,0);chain(sea,this.seaLp,this.seaGain,this.out);
    const swell=osc(c,'sine',.09),sd=gain(c,160);chain(swell,sd,this.seaLp.frequency);
    // Wind: soft band of pink noise with two slow, out-of-phase gust LFOs.
    const wind=noiseLoop(c,'pink');this.windBp=filter(c,'bandpass',520,.35);this.windGain=gain(c,0);const gust=gain(c,1);chain(wind,this.windBp,this.windGain,gust,this.out);
    const g1=osc(c,'sine',.061),g1d=gain(c,.28),g2=osc(c,'sine',.137),g2d=gain(c,.18);chain(g1,g1d,gust.gain);chain(g2,g2d,gust.gain);
    const gf=osc(c,'sine',.043),gfd=gain(c,140);chain(gf,gfd,this.windBp.frequency);
    // Distant airfield: a soft low hum of ground equipment, only when you are on an airfield island.
    const hum=noiseLoop(c,'brown'),hb=filter(c,'bandpass',140,1.4);this.humGain=gain(c,0);chain(hum,hb,this.humGain,this.out);
    // Rain: a soft broadband hiss plus a brighter patter band (both silent unless it rains).
    const rn=noiseLoop(c,'white'),rh=filter(c,'highpass',900,.5),rl=filter(c,'lowpass',6500,.5);this.rainGain=gain(c,0);chain(rn,rh,rl,this.rainGain,this.out);
    const pt=noiseLoop(c,'pink'),pb=filter(c,'bandpass',2600,.9);this.patterGain=gain(c,0);chain(pt,pb,this.patterGain,this.out);
  }
  /** Thunder: a long low roll; near strikes open with a crack. strength 0..1. */
  thunder(strength:number,when:number){
    const c=this.c,t=c.ctx.currentTime+when,s=Math.min(1,Math.max(.2,strength));
    if(s>.65)burst(c,this.out,{kind:'white',type:'bandpass',freq:rand(700,1100),q:.6,gain:.05*s,attack:.004,decay:.35,when:t,sweep:.4});
    burst(c,this.out,{kind:'brown',type:'lowpass',freq:rand(140,240),q:.5,gain:.16*s,attack:rand(.05,.25),decay:rand(2.8,4.6),when:t+.03,sweep:.6});
    burst(c,this.out,{kind:'brown',type:'lowpass',freq:rand(90,150),q:.5,gain:.1*s,attack:.4,decay:3,when:t+rand(.4,1),sweep:.7});
  }
  update(o:{place:Place;night:number;altitude:number;onFoot:boolean;boating:boolean;flying:boolean;quiet:number;boatSpeed:number;dt:number;wx:{rain:number;wind:number;fog:number;storm:number;birds:number;waves:number}}){
    const t=this.c.ctx.currentTime,p=o.place,n=o.night,day=1-n;
    const low=1-smooth(o.altitude,20,140);                 // sea fades as you climb
    const nearSea=Math.max(p.coast,p.overWater?.75:0);
    // Fog hushes the world a little; rain and storms bring their own beds.
    const wx=o.wx,q=(1-o.quiet)*(1-wx.fog*.28);
    // Continuous beds.
    glide(this.seaGain.gain,(.04+.1*nearSea)*low*(1-.25*n)*q*(1+(wx.waves-1)*.6),t,1.2);
    glide(this.rainGain.gain,wx.rain*(.045+.03*wx.storm)*(o.flying?.55:1)*(1-o.quiet),t,1.5);glide(this.patterGain.gain,wx.rain*.018*(o.flying?.3:1)*(1-o.quiet),t,1.5);
    glide(this.seaLp.frequency,(420+nearSea*380)*(1-.3*n),t,1.5);
    const windLevel=((o.flying?.015:.04+.03*p.coast+.05*p.windy)*(1-.35*n)+Math.max(0,wx.wind-.3)*(o.flying?.025:.07))*q;
    glide(this.humGain.gain,(o.onFoot?.011:.005)*p.airport*(1-.4*n)*q,t,2);
    glide(this.windGain.gain,windLevel,t,1.5);glide(this.windBp.frequency,(o.flying?380:560)*(1-.2*n)*(1+Math.max(0,wx.wind-.3)*.5),t,2);
    if(q<.05)return;
    // Breaking waves on the shore: slow "shhh" swells, panned toward nothing in particular.
    if(t>this.next.wave&&p.coast>.15&&low>.3){this.next.wave=t+rand(4.5,9);
      const g=(.05+.08*p.coast)*low*(1-.35*n)*q;burst(this.c,this.out,{kind:'pink',type:'bandpass',freq:rand(700,1100),q:.5,gain:g,attack:rand(1.2,2),decay:rand(2.2,3.5),pan:rand(-.5,.5),sweep:.55});}
    // Gulls: day, near the coast, low. Rare and varied.
    if(t>this.next.gull){this.next.gull=t+rand(7,16);if(day>.5&&p.coast>.2&&o.altitude<90&&Math.random()<wx.birds)this.gull(rand(.4,1)*p.coast*q,rand(-.8,.8));}
    // Songbirds: day, on land away from the surf.
    if(t>this.next.bird){this.next.bird=t+rand(3,8);if(day>.5&&o.onFoot&&p.inland>.25&&Math.random()<wx.birds)this.songbird(p.inland*q,rand(-.8,.8));}
    // Water lapping at dock piles and against a slow hull.
    if(t>this.next.lap){this.next.lap=t+rand(.35,1.1);const lap=Math.max(p.dock,o.boating?smooth(3-Math.abs(o.boatSpeed),0,3)*.8:0);
      if(lap>.05)burst(this.c,this.out,{kind:'pink',type:'bandpass',freq:rand(380,820),q:1.4,gain:.032*lap*q,attack:.02,decay:rand(.12,.25),pan:o.boating?rand(-.6,.6):p.dockAngle*.8});}
    // Crickets: night, on land. A few individuals, each with its own pitch, place and rhythm.
    if(n>.5&&(o.onFoot||p.onLand)&&!o.flying&&wx.rain<.3&&t>this.next.cricket){this.next.cricket=t+.9;
      for(const cr of this.crickets){if(Math.random()<.25)continue;const start=t+cr.phase*.3+Math.random()*.1,pulses=2+Math.floor(Math.random()*3);
        for(let i=0;i<pulses;i++)tone(this.c,this.out,{freq:cr.f,gain:.006*(n-.5)*2*(.5+.5*p.inland+.3)*q,attack:.004,decay:.028,when:start+i*.055,pan:cr.pan});}}
  }
  private gull(level:number,pan:number){
    const c=this.c,t=c.ctx.currentTime,calls=1+Math.floor(Math.random()*3),base=rand(1150,1500);
    for(let i=0;i<calls;i++){const s=t+i*rand(.25,.4),o=c.ctx.createOscillator(),g=gain(c,0),f=filter(c,'bandpass',1600,2.2),pn=panner(c,pan);o.type='triangle';
      o.frequency.setValueAtTime(base,s);o.frequency.linearRampToValueAtTime(base*1.4,s+.06);o.frequency.exponentialRampToValueAtTime(base*.78,s+.28);
      g.gain.setValueAtTime(0,s);g.gain.linearRampToValueAtTime(.016*level,s+.03);g.gain.exponentialRampToValueAtTime(.0005,s+.3);
      chain(o,f,g,pn,this.out);o.start(s);o.stop(s+.33);o.onended=()=>{o.disconnect();f.disconnect();g.disconnect();pn.disconnect();};}
  }
  private songbird(level:number,pan:number){
    const t=this.c.ctx.currentTime,notes=3+Math.floor(Math.random()*5),base=rand(2600,3800);
    for(let i=0;i<notes;i++){const f=base*(1+(Math.random()-.4)*.35);tone(this.c,this.out,{freq:f,to:f*rand(.8,1.25),gain:.009*level,attack:.008,decay:rand(.05,.1),when:t+i*rand(.08,.14),pan});}
  }
}
