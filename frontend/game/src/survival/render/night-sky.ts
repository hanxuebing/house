import Phaser from 'phaser';
import { GLYPHS } from '../domain/phosphor-glyphs';
import { CITY_BLAST_SLOTS, CITY_FOG_BANKS, CITY_SMOKE_PUFFS, cityBlastFrames, cityHorizonFrame, nightSkyFrame, type CityBlastFrame, type CityBlastSite } from '../domain/night-sky';
import { distantTrailFrame, type DistantTrail } from '../domain/distant-trails';
import { scanLight,SCAN_SEGMENTS } from '../domain/scan-light';

import { skyCeiling } from '../domain/skyline';
export { skyCeiling } from '../domain/skyline';
const glyphs=new Map(GLYPHS);
type Star = ReturnType<typeof nightSkyFrame>['stars'][number];
interface CityBlastEffects {
  root: Phaser.GameObjects.Container;
  flash: Phaser.GameObjects.Image;
  fire: Phaser.GameObjects.Image;
  dust: Phaser.GameObjects.Image;
  smoke: Phaser.GameObjects.Image[];
  fog: Phaser.GameObjects.Image[];
  sparks: Phaser.GameObjects.Graphics;
}
interface CityBackdrop {
  root: Phaser.GameObjects.Container;
  horizon?: { image: Phaser.GameObjects.Image; y: number };
  sites: readonly CityBlastSite[];
}

/** Decorative only: no inputs, physics, timers, saved state, or second camera. */
export class NightSky {
  readonly root: Phaser.GameObjects.Container;
  readonly stars: Phaser.GameObjects.Graphics;
  readonly beams: Phaser.GameObjects.Graphics;
  readonly aircraft: Phaser.GameObjects.Graphics;
  readonly trails: Phaser.GameObjects.Graphics;
  private readonly trailGlow: Phaser.GameObjects.Image;
  private lastMotion=true;
  private readonly starGlows=new Map<number,Phaser.GameObjects.Image>();
  private readonly droneGlows: Phaser.GameObjects.Image[]=[];
  private readonly groundGlows: Phaser.GameObjects.Image[]=[];
  private readonly cityEffects:CityBlastEffects[]=[];
  private lastTick=-1;
  private readonly seed: number;

  constructor(scene: Phaser.Scene, seed=Math.floor(Math.random()*0xffffffff), private readonly ceiling=skyCeiling,
    private readonly city?:CityBackdrop) {
    this.seed=seed;
    this.root=scene.add.container();
    if(city)this.root.add(city.root);
    this.beams=scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.stars=scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.aircraft=scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.trails=scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.root.add(this.beams);
    const glow=(color:number) => {
      const light=scene.add.image(0,0,'district-soft-light').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      this.root.add(light);return light;
    };
    for(const star of nightSkyFrame(0,seed).stars) if(this.inSky(star)&&star.size>1.1) this.starGlows.set(star.id,glow(star.color));
    for(let i=0;i<3;i++) { this.droneGlows.push(glow(0xff91cf));this.groundGlows.push(glow(0xffedf8)); }
    this.trailGlow=glow(0xb7cbd1);
    this.root.add([this.stars,this.trails,this.aircraft]);
    const haze=(color:number)=>scene.add.image(0,0,'district-soft-light').setTint(color);
    for(let slot=0;city?.sites.length&&slot<CITY_BLAST_SLOTS;slot++){
      const root=scene.add.container().setVisible(false);
      const smoke=Array.from({length:CITY_SMOKE_PUFFS},(_,index)=>haze(index%3===0?0x80848a:0x5b6168));
      const fog=Array.from({length:CITY_FOG_BANKS},(_,index)=>haze(index===1?0x8b959c:0x747e86));
      const dust=haze(0x8a7e6e);
      const flash=haze(0xffc895).setBlendMode(Phaser.BlendModes.ADD);
      const fire=haze(0xe88950).setBlendMode(Phaser.BlendModes.ADD);
      const sparks=scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
      root.add([...fog,...smoke,dust,fire,flash,sparks]);
      this.root.add(root);
      this.cityEffects.push({root,flash,fire,dust,smoke,fog,sparks});
    }
  }
  private inSky(star:Star):boolean { return star.y+24<this.ceiling(star.x); }
  private glyph(char:string,x:number,y:number,color:number,alpha:number,size=1,angle=0):void {
    const c=Math.cos(angle),s=Math.sin(angle);
    this.aircraft.fillStyle(color,alpha);
    for(const [row,bits]of(glyphs.get(char)??[]).entries())for(const[column,bit]of[...bits].entries())if(bit==='1'){
      const dx=(column-2)*size,dy=(row-3)*size;
      this.aircraft.fillRect(Math.round(x+dx*c-dy*s),Math.round(y+dx*s+dy*c),Math.max(.7,size),Math.max(.7,size));
    }
  }
  private distantTrail(trail:DistantTrail|null):void {
    const g=this.trails;
    this.trailGlow.setVisible(false);
    if(!trail)return;
    const open=(x:number,y:number)=>y>=6&&y<this.ceiling(x)-12;
    if(trail.alpha>0&&open(trail.x,trail.y)){
      // A thin, fading return rather than a bright laser or a large particle fan.
      for(let i=0;i<7;i++){
        const a=i/7,b=(i+1)/7;
        const ax=trail.tailX+(trail.x-trail.tailX)*a,ay=trail.tailY+(trail.y-trail.tailY)*a;
        const bx=trail.tailX+(trail.x-trail.tailX)*b,by=trail.tailY+(trail.y-trail.tailY)*b;
        if(open(ax,ay)&&open(bx,by))g.lineStyle(trail.width,trail.color,trail.alpha*(.15+.85*b)*.85).lineBetween(ax,ay,bx,by);
      }
      g.fillStyle(trail.color,trail.alpha).fillRect(Math.round(trail.x),Math.round(trail.y),1+trail.depth*1.5,.8+trail.depth*.7);
      this.trailGlow.setPosition(trail.x,trail.y).setTint(trail.color).setDisplaySize(10+trail.depth*13,8+trail.depth*9).setAlpha(trail.alpha*.16).setVisible(true);
    }
    const burst=trail.burst;
    if(burst&&open(burst.x,burst.y)){
      // An occasional distant breakup: no shockwave, ground light, sound or screen flash.
      const size=.9+trail.depth+Math.sin(burst.progress*Math.PI)*1.5;
      g.fillStyle(0xd8c6ad,burst.alpha).fillRect(burst.x-size/2,burst.y-size/2,size,size);
      this.trailGlow.setPosition(burst.x,burst.y).setTint(0xc6b29b).setDisplaySize(15+burst.progress*9,13+burst.progress*7).setAlpha(burst.alpha*.26).setVisible(true);
      for(const fragment of burst.fragments){
        if(open(fragment.x,fragment.y)&&open(fragment.tailX,fragment.tailY))g.lineStyle(.8,trail.color,fragment.alpha*.75).lineBetween(fragment.tailX,fragment.tailY,fragment.x,fragment.y);
      }
    }
  }
  private drawCityBlast(effects:CityBlastEffects,frame:CityBlastFrame):void {
    effects.root.setVisible(true);
    const {x,y,age,strength,flash,fire,dust,smoke,fog}=frame;
    const bloom=28+strength*34+Math.min(age,.4)*54;
    effects.flash.setPosition(x,y).setDisplaySize(bloom,bloom*.67).setAlpha(flash*.77);
    effects.fire.setPosition(x,y+2).setDisplaySize(25+strength*24,25).setAlpha(fire*.52);
    effects.dust.setPosition(x,y+8).setDisplaySize(22+Math.min(age,3)*24,12+Math.min(age,3)*7).setAlpha(dust*.43);
    effects.fog.forEach((image,index)=>{
      const bank=fog[index]!;
      image.setPosition(bank.x,bank.y).setDisplaySize(bank.width,bank.width*.34).setAlpha(bank.alpha);
    });
    effects.smoke.forEach((image,index)=>{
      const puff=smoke[index]!;
      image.setPosition(puff.x,puff.y).setDisplaySize(puff.width,puff.width*.8).setAlpha(puff.alpha);
    });
    const sparks=effects.sparks;
    sparks.clear();
    if(flash>0)sparks.fillStyle(0xffead5,flash*.88).fillRect(x-2,y-1,4+strength*2,3);
    if(fire>0)sparks.fillStyle(0xffb57e,fire*.78).fillRect(x-1,y-2-fire*2,2,2+fire*3);
    if(age<1.8 && fire>0){
      sparks.fillStyle(0xf9aa69,fire*.62);
      for(let i=0;i<6;i++){
        const spread=(i-2.5)*(3+age*6);
        const lift=(8+(i*17)%19)*age;
        sparks.fillRect(Math.round(x+spread),Math.round(y-lift+age*age*8),1.2,1.2);
      }
    }else if(fire>0){
      for(let i=0;i<3;i++){
        const drift=(age*(.68+i*.11)+i*.29+frame.id*.37)%1;
        sparks.fillStyle(0xf7bd91,fire*(1-drift)*.47);
        sparks.fillRect(Math.round(x+(i-1)*(2+drift*9)),Math.round(y-3-drift*(10+i*3)),1,1);
      }
    }
  }
  private updateCity(seconds:number,motion:boolean):void {
    if(!this.city)return;
    const blasts=motion?cityBlastFrames(seconds,this.seed,this.city.sites):[];
    const {alpha,lift,shakeX,shakeY}=cityHorizonFrame(seconds,this.seed,blasts,motion);
    this.city.root.setPosition(shakeX,shakeY);
    const horizon=this.city.horizon;
    if(horizon)horizon.image.setPosition(horizon.image.x,horizon.y+lift).setAlpha(alpha);
    this.cityEffects.forEach(effects=>effects.root.setVisible(false));
    for(const blast of blasts){
      const effects=this.cityEffects[blast.id%CITY_BLAST_SLOTS]!;
      effects.root.setPosition(shakeX,shakeY);
      this.drawCityBlast(effects,blast);
    }
  }
  update(seconds:number,active:boolean,motion=true):void {
    this.root.setVisible(active);
    if(!active)return;
    seconds=Number.isFinite(seconds)?Math.max(0,seconds):0;
    const tick=Math.floor(seconds*24);
    if(tick===this.lastTick&&motion===this.lastMotion)return;
    this.lastTick=tick;this.lastMotion=motion;
    const frame=nightSkyFrame(seconds,this.seed);
    this.stars.clear();this.beams.clear();this.aircraft.clear();this.trails.clear();
    this.trails.setVisible(motion);
    this.distantTrail(motion?distantTrailFrame(seconds,this.seed,this.ceiling):null);
    this.updateCity(seconds,motion);
    for(const star of frame.stars){
      if(!this.inSky(star))continue;
      const size=Math.max(1,star.size),glow=this.starGlows.get(star.id);
      glow?.setPosition(star.x,star.y).setDisplaySize(21+size*15+star.halo*14,21+size*15+star.halo*14).setAlpha(star.alpha*.23).setVisible(true);
      this.stars.fillStyle(star.color,star.alpha).fillRect(Math.round(star.x),Math.round(star.y),size,size);
      if(size>1.3){
        this.stars.fillStyle(0xc6f5ff,star.alpha*.65).fillRect(star.x-3*size,star.y+.4*size,7*size,.7).fillRect(star.x+.4*size,star.y-3*size,.7,7*size);
        this.stars.fillStyle(star.color,star.alpha*.1).fillRect(star.x-6*size,star.y+.4*size,13*size,.6);
      }
    }
    this.droneGlows.forEach(light=>light.setVisible(false));
    this.groundGlows.forEach(light=>light.setVisible(false));
    frame.drones.slice(0,3).forEach((drone,index)=>{
      const {x,y,angle,scale}=drone;
      const visibility=Math.max(0,Math.min(1,(this.ceiling(x)-y-7)/27));
      const alpha=drone.alpha*visibility;
      if(alpha<.01)return;
      const c=Math.cos(angle),s=Math.sin(angle);
      const point=(dx:number,dy:number)=>({x:x+(dx*c-dy*s)*scale,y:y+(dx*s+dy*c)*scale});
      const lens=point(0,9),footX=drone.scanX,footY=drone.scanY,spread=drone.scanWidth;
      const signal=drone.scanAlpha*alpha;
      const power=Math.min(1,signal*2.4);
      // Spatial color ramp, not a flashing tint: each frustum band keeps the
      // pink optical bloom outside a narrow overexposed near-white core.
      for(let i=0;i<SCAN_SEGMENTS;i++){
        const u=i/SCAN_SEGMENTS,v=(i+1)/SCAN_SEGMENTS;
        const ax=lens.x+(footX-lens.x)*u,ay=lens.y+(footY-lens.y)*u;
        const bx=lens.x+(footX-lens.x)*v,by=lens.y+(footY-lens.y)*v;
        const nearWidth=spread*u,farWidth=spread*v,light=scanLight((u+v)/2);
        this.beams.fillStyle(light.color,power*(.021-.007*v));
        this.beams.fillTriangle(ax-nearWidth,ay,ax+nearWidth,ay,bx-farWidth,by);
        this.beams.fillTriangle(ax+nearWidth,ay,bx+farWidth,by,bx-farWidth,by);
        this.beams.lineStyle(7,light.color,power*.075).lineBetween(ax,ay,bx,by);
        this.beams.lineStyle(2.5,light.color,power*.27).lineBetween(ax,ay,bx,by);
        this.beams.lineStyle(.8,light.core,power*.94).lineBetween(ax,ay,bx,by);
        this.beams.lineStyle(.65,light.color,power*.13)
          .lineBetween(ax-nearWidth,ay,bx-farWidth,by)
          .lineBetween(ax+nearWidth,ay,bx+farWidth,by);
        if(i%2===1)this.beams.fillStyle(light.core,power*.24).fillRect(bx,by,1,2);
      }
      this.beams.lineStyle(2.5,0xffc5e9,power*.14).lineBetween(footX-spread*.5,footY,footX+spread*.5,footY);
      this.beams.lineStyle(.9,0xfffafe,power*.64).lineBetween(footX-spread*.5,footY,footX+spread*.5,footY);
      this.beams.fillStyle(0xffffff,power*.9).fillRect(footX-3,footY-.5,6,1);
      this.groundGlows[index]!.setPosition(footX,footY).setDisplaySize(spread*2.8,20).setAlpha(power*.2).setVisible(true);
      this.droneGlows[index]!.setPosition(lens.x,lens.y).setDisplaySize(56*scale,35*scale).setAlpha(power*.32).setVisible(true);
      const segment=(ax:number,ay:number,bx:number,by:number,opacity:number)=>{
        const a=point(ax,ay),b=point(bx,by);
        this.aircraft.lineStyle(.7,0x93d7e9,alpha*opacity).lineBetween(a.x,a.y,b.x,b.y);
      };
      segment(-21,-3,-5,3,.65);segment(21,-3,5,3,.65);
      segment(-17,6,-4,2,.4);segment(17,6,4,2,.4);
      segment(-5,-2,5,-2,.8);segment(-5,4,5,4,.5);
      const rotor=Math.sin(seconds*10+drone.id)*.8;
      for(const dx of[-21,21]){
        const a=point(dx,-3),b=point(dx*.8,6);
        this.glyph('O',a.x,a.y,0xc1ecf6,alpha*.8,.72*scale,angle);
        this.glyph('=',b.x,b.y,0x7abcca,alpha*.45,.65*scale,angle+rotor*.12);
        segment(dx-6,-4,dx+6,-4,.4+rotor*.1);
      }
      this.glyph('#',x,y,0xa6dcec,alpha,.85*scale,angle);
      this.glyph('0',lens.x,lens.y,0xffdef2,alpha*.95,.55*scale,angle);
      const nav=point(-8,1);
      this.aircraft.fillStyle(0xb5a7ff,alpha*(.55+.2*Math.sin(seconds*2+drone.id))).fillRect(nav.x,nav.y,1.5,1);
    });
  }
}
