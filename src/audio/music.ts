import {type Core,glide} from './core';

// Background music: the island theme, streamed (not decoded into memory) through two <audio> elements that
// hand over to each other. The track fades out over its last ~8 s and fades in over its first ~6 s, so the
// next pass starts under the outgoing tail: an endless loop with no gap and no restart when anything else
// in the site changes. Only ever one controller; elements are created once and reused.
const SRC='/audio/island-theme.mp3';
const HANDOVER=7.2; // seconds before the end at which the next pass starts

export class Music{
  private els:HTMLAudioElement[]=[];private gains:GainNode[]=[];private active=0;started=false;private timer=0;
  readonly bus:GainNode;
  /** 0..1 how much to duck under vehicles (smoothed by the caller's glide). */
  constructor(private c:Core){
    this.bus=c.ctx.createGain();this.bus.gain.value=0;this.bus.connect(c.groups.music);
    for(let i=0;i<2;i++){
      const el=new Audio();el.src=SRC;el.preload=i===0?'auto':'metadata';el.crossOrigin='anonymous';(el as HTMLAudioElement&{playsInline:boolean}).playsInline=true;
      const g=c.ctx.createGain();g.gain.value=i===0?1:0;c.ctx.createMediaElementSource(el).connect(g);g.connect(this.bus);
      this.els.push(el);this.gains.push(g);
    }
  }
  private resume:boolean[]=[true,false];
  /** Call from a user gesture (or after one). Safe to call repeatedly: it never restarts the track. */
  play(){
    this.started=true;
    this.els.forEach((el,i)=>{if(this.resume[i]&&el.paused)void el.play().catch(()=>{});});
    if(!this.timer)this.timer=window.setInterval(()=>this.tick(),250);
  }
  pause(){this.resume=this.els.map((e,i)=>!e.paused||(i===this.active));for(const el of this.els)el.pause();window.clearInterval(this.timer);this.timer=0;}
  /** Fade the whole music layer (fades in from silence at first start). */
  level(v:number,tc=1.2){glide(this.bus.gain,v,this.c.ctx.currentTime,tc);}
  private tick(){
    const a=this.els[this.active];if(!a.duration||a.paused)return;
    if(a.duration-a.currentTime<HANDOVER){
      // Start the next pass underneath the outgoing fade-out; equal gains, the recording does the crossfade.
      const n=1-this.active,b=this.els[n];b.currentTime=0;this.gains[n].gain.value=1;void b.play().catch(()=>{});
      const old=this.active;this.active=n;this.resume[n]=true;
      window.setTimeout(()=>{const e=this.els[old];e.pause();e.currentTime=0;this.resume[old]=false;},(HANDOVER+.5)*1000);
    }
  }
  /** QA: jump to `sec` seconds before the end of the current pass. */
  seekToEnd(sec:number){const a=this.els[this.active];if(a.duration)a.currentTime=Math.max(0,a.duration-sec);}
  get currentTime(){return this.els[this.active].currentTime;}
  get playingCount(){return this.els.filter(e=>!e.paused).length;}
}
