// A small in-page navigator for the mission QA: walks (W/A/S/D relative to the camera, like a player) or drives the
// boat (W to go, A/D to steer, S to brake) through waypoints with real key presses. `__nav.go(points, {tol, slow})`
// then wait for `__nav.done`. Stuck detection nudges sideways for a moment.
export async function installNav(p){await p.evaluate(()=>{
  const nav={keys:new Set(),pts:[],i:0,done:true,tol:2,slow:18,stuck:0,last:null,nudge:0,
    set(k,on){if(on&&!this.keys.has(k)){this.keys.add(k);document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}));}
      else if(!on&&this.keys.has(k)){this.keys.delete(k);document.body.dispatchEvent(new KeyboardEvent('keyup',{key:k,bubbles:true}));}},
    release(){for(const k of [...this.keys])this.set(k,false);},
    go(pts,o={}){this.pts=pts;this.i=0;this.done=false;this.tol=o.tol??2;this.slow=o.slow??18;this.stuck=0;this.last=null;if(!this.running){this.running=true;const loop=()=>{requestAnimationFrame(loop);this.step();};loop();}},
    step(){
      if(this.done){this.release();return;}
      const t=window.__travel,mode=t.mode,boat=mode==='boating'?t.boats[t.boat]:null,me=boat??(mode==='onFoot'?t.walker:null);if(!me){this.release();return;}
      const [tx,tz]=this.pts[this.i],dx=tx-me.x,dz=tz-me.z,d=Math.hypot(dx,dz),final=this.i===this.pts.length-1;
      if(d<(final?this.tol:Math.max(this.tol,boat?8:2.5))){if(final){this.done=true;this.release();if(boat)this.set('s',Math.abs(boat.speed)>.5);return;}this.i++;return;}
      // Stuck (a wall, a post, a beach): a short sideways nudge.
      const f=window.__frames;if(f%30===0){if(this.last&&Math.hypot(me.x-this.last.x,me.z-this.last.z)<(boat?.6:.25))this.stuck++;else this.stuck=0;this.last={x:me.x,z:me.z};if(this.stuck>2){this.nudge=40;this.stuck=0;}}
      if(boat){const want=Math.atan2(dx,-dz),err=Math.atan2(Math.sin(want-boat.heading),Math.cos(want-boat.heading)),slow=final&&d<this.slow;
        this.set('d',err>.06);this.set('a',err<-.06);
        if(this.nudge>0){this.nudge--;this.set('w',false);this.set('s',true);return;}
        this.set('w',Math.abs(err)<1.3&&(!slow||boat.speed<Math.max(2.5,d*.35)));this.set('s',(slow&&boat.speed>Math.max(3,d*.45))||(Math.abs(err)>1.8&&boat.speed>6));this.set('shift',!final||d>60);return;}
      // On foot: movement is relative to the camera's heading.
      const v=new window.__camera.position.constructor();window.__camera.getWorldDirection(v);const c=Math.atan2(v.x,-v.z),l=d||1;let ux=dx/l,uz=dz/l;
      if(this.nudge>0){this.nudge--;[ux,uz]=[-uz,ux];}
      const fwd=ux*Math.sin(c)-uz*Math.cos(c),side=ux*Math.cos(c)+uz*Math.sin(c);
      this.set('w',fwd>.35);this.set('s',fwd<-.35);this.set('d',side>.35);this.set('a',side<-.35);this.set('shift',d>6);
    }};
  window.__nav=nav;});}
