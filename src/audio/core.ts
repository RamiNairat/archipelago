// Audio core: one AudioContext for the life of the page, four mix groups (music, vehicles, environment, ui)
// under a master bus with a gentle limiter, shared noise buffers, and small helpers for smooth parameter moves.
// Nothing here makes a sound on its own; the controllers in this folder build on it.

export type Group='music'|'vehicles'|'environment'|'ui';
export type Core={ctx:AudioContext;master:GainNode;out:AudioNode;groups:Record<Group,GainNode>;noise:{white:AudioBuffer;pink:AudioBuffer;brown:AudioBuffer}};

/** Relative mix levels (tuned by measuring integrated loudness per mode; music sits underneath everything). */
export const MIX:Record<Group,number>={music:.23,vehicles:.9,environment:.8,ui:.55};

function makeNoise(ctx:AudioContext,kind:'white'|'pink'|'brown',seconds=4){
  const len=Math.floor(ctx.sampleRate*seconds),b=ctx.createBuffer(2,len,ctx.sampleRate);
  for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,last=0;
    for(let i=0;i<len;i++){const w=Math.random()*2-1;
      if(kind==='white')d[i]=w*.5;
      else if(kind==='pink'){b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;d[i]=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11;b6=w*.115926;}
      else{last=(last+.02*w)/1.02;d[i]=last*3.2;}}
    // Crossfade the buffer's tail into its head so the loop point is inaudible.
    const x=Math.floor(ctx.sampleRate*.25);for(let i=0;i<x;i++){const t=i/x;d[i]=d[i]*t+d[len-x+i]*(1-t);}
  }
  return b;
}

let core:Core|null=null;
export function getCore(){return core;}
export function createCore():Core{
  if(core)return core;
  const ctx=new AudioContext({latencyHint:'playback'});
  const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-10;limiter.knee.value=8;limiter.ratio.value=6;limiter.attack.value=.004;limiter.release.value=.25;
  const master=ctx.createGain();master.gain.value=0;master.connect(limiter);limiter.connect(ctx.destination);
  const groups={} as Record<Group,GainNode>;
  for(const g of Object.keys(MIX) as Group[]){const n=ctx.createGain();n.gain.value=MIX[g];n.connect(master);groups[g]=n;}
  core={ctx,master,out:limiter,groups,noise:{white:makeNoise(ctx,'white'),pink:makeNoise(ctx,'pink',6),brown:makeNoise(ctx,'brown',6)}};
  return core;
}

/** Smoothly move an AudioParam (exponential approach; never a click). */
export function glide(p:AudioParam,value:number,t:number,tc=.12){p.cancelScheduledValues(t);p.setTargetAtTime(value,t,tc);}
/** A looping noise source starting at a random offset (so layers sharing a buffer never phase). */
export function noiseLoop(c:Core,kind:'white'|'pink'|'brown'){const s=c.ctx.createBufferSource();s.buffer=c.noise[kind];s.loop=true;s.start(0,Math.random()*s.buffer!.duration);return s;}
export function filter(c:Core,type:BiquadFilterType,freq:number,q=.7){const f=c.ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;return f;}
export function gain(c:Core,v=0){const g=c.ctx.createGain();g.gain.value=v;return g;}
export function osc(c:Core,type:OscillatorType|PeriodicWave,freq:number){const o=c.ctx.createOscillator();if(type instanceof PeriodicWave)o.setPeriodicWave(type);else o.type=type;o.frequency.value=freq;o.start();return o;}
export function panner(c:Core,pan=0){const p=c.ctx.createStereoPanner();p.pan.value=pan;return p;}
/** Chain nodes left to right; returns the last. */
export function chain(...nodes:(AudioNode|AudioParam)[]){for(let i=0;i<nodes.length-1;i++)(nodes[i] as AudioNode).connect(nodes[i+1] as AudioNode);return nodes[nodes.length-1];}
/** A one-shot filtered noise burst with an attack/decay envelope (footsteps, splashes, taps). */
export function burst(c:Core,out:AudioNode,o:{kind?:'white'|'pink'|'brown';type?:BiquadFilterType;freq:number;q?:number;gain:number;attack?:number;decay:number;when?:number;pan?:number;sweep?:number}){
  const t=(o.when??c.ctx.currentTime),s=c.ctx.createBufferSource();s.buffer=c.noise[o.kind??'white'];
  const f=filter(c,o.type??'bandpass',o.freq,o.q??1),g=gain(c,0),p=panner(c,o.pan??0);
  if(o.sweep)f.frequency.exponentialRampToValueAtTime(Math.max(40,o.freq*o.sweep),t+(o.attack??.005)+o.decay);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.gain,t+(o.attack??.005));g.gain.exponentialRampToValueAtTime(.0001,t+(o.attack??.005)+o.decay);
  chain(s,f,g,p,out);s.start(t,Math.random()*(s.buffer!.duration-1),(o.attack??.005)+o.decay+.05);
  s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();p.disconnect();};
}
/** A one-shot tone with optional pitch glide. */
export function tone(c:Core,out:AudioNode,o:{freq:number;to?:number;type?:OscillatorType;gain:number;attack?:number;decay:number;when?:number;pan?:number}){
  const t=(o.when??c.ctx.currentTime),x=c.ctx.createOscillator(),g=gain(c,0),p=panner(c,o.pan??0);x.type=o.type??'sine';x.frequency.setValueAtTime(o.freq,t);
  if(o.to)x.frequency.exponentialRampToValueAtTime(o.to,t+(o.attack??.01)+o.decay);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.gain,t+(o.attack??.01));g.gain.exponentialRampToValueAtTime(.0001,t+(o.attack??.01)+o.decay);
  chain(x,g,p,out);x.start(t);x.stop(t+(o.attack??.01)+o.decay+.05);x.onended=()=>{x.disconnect();g.disconnect();p.disconnect();};
}
