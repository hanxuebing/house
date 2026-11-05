const clampHeat=heat=>Number.isFinite(heat)?Math.max(0,Math.min(100,heat)):0;
const smooth=(start,end,value)=>{const p=Math.max(0,Math.min(1,(value-start)/(end-start)));return p*p*(3-2*p);};

// Fire is a permanent progression milestone; heat alone describes its current glow.
export function resolveFireVisual(heat){
 heat=clampHeat(heat);
 const level=heat/100,strength=smooth(8,100,heat),intensity=Math.pow(level,.72);
 const phase=heat===0?'out':heat<12?'embers':heat<38?'low':'flame';
 return {heat,level,phase,burning:heat>0,flameVisible:phase==='low'||phase==='flame',
  intensity,radius:.4+1.1*Math.sqrt(level),flameScaleX:.45+.85*strength,flameScaleY:.4+1.2*strength,
  flameAlpha:smooth(10,25,heat)*(.52+.48*strength),animationRate:.4+1.1*Math.sqrt(level),
  emberAlpha:Math.min(1,level/.12)*(.45+.3*level)};
}

/** Owns fire poses, loose embers, coals and one finite wisp when a warm fire dies. */
export class CampFire{
 constructor(scene,{flame,brazier,embers=[],reduced=false}){
  this.flame=flame;this.brazier=brazier;this.embers=embers;this.reduced=!!reduced;
  this.base={x:flame.x,y:flame.y,scaleX:flame.scaleX,scaleY:flame.scaleY};
  this.coals=scene.add.graphics();this.smoke=scene.add.graphics();
  if(flame.parentContainer){flame.parentContainer.add(this.coals);flame.parentContainer.add(this.smoke);}
  this.lastTime=null;this.displayHeat=null;this.wasBurning=false;this.smokeAge=Infinity;
 }
 update(state,seconds,{motion=true}={}){
  const time=Number.isFinite(seconds)?Math.max(0,seconds):0,moving=!!motion&&!this.reduced;
  const dt=this.lastTime===null?0:Math.max(0,Math.min(.25,time-this.lastTime));this.lastTime=time;
  const target=state.fire?clampHeat(state.heat):0,camp=!state.trip;
  const extinguished=this.wasBurning&&target===0&&state.fire;
  if(!state.fire)this.smokeAge=Infinity;
  else if(extinguished)this.smokeAge=0;
  else if(target>0)this.smokeAge=Infinity;
  else if(moving&&Number.isFinite(this.smokeAge))this.smokeAge+=dt;
  this.wasBurning=target>0;
  this.displayHeat=this.displayHeat===null||!moving||target===0?target:this.displayHeat+(target-this.displayHeat)*(1-Math.exp(-dt*9));
  const visual=resolveFireVisual(this.displayHeat),t=moving?time:0;
  const pulse=1+Math.sin(t*5.7)*.018*visual.intensity;
  this.flame.setVisible(camp&&visual.flameVisible).setAlpha(visual.flameAlpha)
   .setScale(this.base.scaleX*visual.flameScaleX,this.base.scaleY*visual.flameScaleY*pulse);
  if(this.flame.anims){
   this.flame.anims.timeScale=visual.animationRate;
   if(moving&&camp&&visual.flameVisible)this.flame.anims.resume();else this.flame.anims.pause();
  }
  this.coals.clear().setVisible(camp&&visual.burning);
  if(visual.burning){
   const x=this.base.x,y=this.base.y;
   this.coals.fillStyle(visual.level>.35?0xff9b38:0xc34b29,visual.emberAlpha);
   this.coals.fillRect(x-13,y-3,9,3).fillRect(x-2,y-2,7,3).fillRect(x+8,y-4,5,3);
   this.coals.fillStyle(0xffd278,visual.emberAlpha*.6).fillRect(x-8,y-3,3,1).fillRect(x+2,y-2,2,1);
  }
  const count=Math.floor(this.embers.length*visual.intensity);
  this.embers.forEach((ember,index)=>{
   const particle=ember.p??ember,visible=camp&&visual.burning&&index<count;
   particle.setVisible(visible);
   if(!visible){particle.setAlpha(0);return;}
   const phase=ember.phase??index*2.17,initial=ember.life??index/Math.max(1,this.embers.length);
   const life=(t*(.14+.28*visual.level)+initial)%1;
   particle.setPosition(this.base.x+Math.sin(phase+t)*life*(12+22*visual.level),this.base.y-7-life*(25+85*visual.level))
    .setAlpha((1-life)*(.25+.65*visual.level));
  });
  this.smoke.clear().setVisible(camp&&this.smokeAge<6);
  if(this.smokeAge<6){
   const age=this.smokeAge/6;
   for(let i=0;i<7;i++){
    const rise=Math.min(1,age+i*.06),x=Math.round(this.base.x+Math.sin(rise*4+i*.8)*4),y=Math.round(this.base.y-4-rise*55);
    const width=3+Math.floor(rise*6),alpha=.16*(1-age)*(1-i*.08);
    this.smoke.fillStyle(0x919aa8,alpha).fillRect(x,y,width,2);
    this.smoke.fillStyle(0x919aa8,alpha*.4).fillRect(x-1,y+2,width+2,1);
   }
  }
  return visual;
 }
 destroy(){this.coals?.destroy();this.smoke?.destroy();this.coals=null;this.smoke=null;}
}
