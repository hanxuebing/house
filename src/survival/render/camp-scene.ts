import Phaser from 'phaser';
import { message, type Locale } from '@district17/survival-engine';
import{installPhosphorAscii,PHOSPHOR_DEFAULTS,type PhosphorController}from'./phosphor-ascii';
import{installPixelFilters,type PixelCrtController}from'./pixel-filter';
import{ShadowCrowd,STRONG_WORKER_ATLAS}from'./crowd';
import{BuilderFigure}from'./builder-figure';
import{campVisualState,advanceSceneClock,ambientFrame}from'../domain/scene-state';
import{ReferenceScene,type HoverCallback}from'./reference-scene';
import{CampMemorials,GRAVE_SITES,MEMORIAL_ATLAS}from'./memorials';
import{CAMP_FRAME}from'./scene-frame';
import{installCanvasFireLight,installRadialFireLight,type RadialFireController}from'./radial-fire';
import{FirstFireTransition}from'../domain/first-fire';
import{FireHeatTransition}from'../domain/fire-heat';
import type {Resident,SceneSnapshot,CampVisualState,WorldBackdrop} from '../domain/types';
export interface CampOptions {snapshot: ()=>SceneSnapshot;locale?: Locale;onSelect?: (resident: Resident)=>void;onError?: (error: Error)=>void;onHover?: HoverCallback;parent?: string | HTMLElement;onProgress?: (progress: number)=>void;onFirstFrame?: ()=>void;onBuilderAnchor?: (anchor: {x: number; y: number} | null)=>void;onWorldBackdrop?: (backdrop: WorldBackdrop | null)=>void}
const P=Phaser;
const URBAN='/survival/assets/urban-ruins';
const PHOSPHOR='/survival/assets/phosphor-objects-v11';
const HERO='/survival/assets/phosphor-hero-building-v13';
const BACKGROUND_ART='/survival/assets/backgrounds-v1/';
const CITY_ART={
 northwest:'city-outskirts',
 northeast:'city-shutdown-district',
 southwest:'urban-encounter-ink',
 southeast:'city-locked-core',
};
const CITY_FALLBACK_ART='urban-encounter';
const SHIP_BOARDING_ART='ship-boarding';
const SHIP_BOARDING_ASCII_ART='ship-boarding-ascii';
const REMOTE_ART=[...Object.values(CITY_ART),CITY_FALLBACK_ART,SHIP_BOARDING_ASCII_ART,SHIP_BOARDING_ART];

export function createCamp({snapshot,locale='zh-Hans',onSelect=()=>{},onError=console.error,onHover,parent='port-scene',onProgress,onFirstFrame,onBuilderAnchor,onWorldBackdrop}: CampOptions): Phaser.Game{
 class Camp extends P.Scene{
  elapsed: number;lastSignature: string;lastAmbient: number;smokeAge: number;lastHeat: number;
  lastRemote?: string;lastDevice?: string;artKey='urban-ruins';referenceMode=false;
  builderAnchor: {x: number; y: number} | null=null;
  environment!: Phaser.GameObjects.Container;camp!: Phaser.GameObjects.Container;remote!: Phaser.GameObjects.Container;
  remoteArtwork!: Phaser.GameObjects.Image;
  worldBackdrop: WorldBackdrop|null=null;
  requestedRemoteArtwork=new Set<string>();
  litWorld!: Phaser.GameObjects.Container;fireField: RadialFireController|null=null;
  canvasFireLight: ReturnType<typeof installCanvasFireLight>=null;
  distantTower!: Phaser.GameObjects.Image;distantFactory!: Phaser.GameObjects.Image;mainRuin!: Phaser.GameObjects.Image;
  ground!: Phaser.GameObjects.Graphics;signalTrace!: Phaser.GameObjects.Graphics;dust!: Phaser.GameObjects.Graphics;
  deviceLights!: Phaser.GameObjects.Graphics;smoke!: Phaser.GameObjects.Graphics;remoteScreen!: Phaser.GameObjects.Graphics;
  generator!: Phaser.GameObjects.Image;radio!: Phaser.GameObjects.Image;filter!: Phaser.GameObjects.Image;supply!: Phaser.GameObjects.Image;
  medical!: Phaser.GameObjects.Image;cot!: Phaser.GameObjects.Image;stove!: Phaser.GameObjects.Image;
  fireHalo!: Phaser.GameObjects.Image;groundHalo!: Phaser.GameObjects.Image;wallHalo!: Phaser.GameObjects.Image;
  fire!: Phaser.GameObjects.Sprite;homes!: Phaser.GameObjects.Image[];reference!: ReferenceScene;crowd!: ShadowCrowd;
  ascii?: PhosphorController;crt?: PixelCrtController;
  ignition=new FirstFireTransition();
  fireHeat=new FireHeatTransition();
  memorials!: CampMemorials;

  constructor(){super('District17Shelter');this.elapsed=0;this.lastSignature='';this.lastAmbient=-1;this.smokeAge=Infinity;this.lastHeat=0;}
  preload(): void{
   this.requestedRemoteArtwork.clear();
   this.worldBackdrop=null;
   if(onProgress){
    this.load.on('progress',onProgress);
    this.load.once('complete',()=>this.load.off('progress',onProgress));
   }
   this.load.atlas('urban-ruins',URBAN+'.webp',URBAN+'.json');
   this.load.atlas('phosphor-objects-v11',PHOSPHOR+'.webp',PHOSPHOR+'.json');
   this.load.atlas('phosphor-hero-building-v13',HERO+'.webp',HERO+'.json');
   this.load.atlas('machines','/assets/sprites/machines.webp','/assets/sprites/machines.json');
   CampMemorials.preload(this);
   ShadowCrowd.preload(this);
   ReferenceScene.preload(this);
   // The previous atlas remains a source-art fallback, never a second layer.
   this.load.on('loaderror',(file: Phaser.Loader.File)=>{if(!ReferenceScene.isAsset(file.key)&&!BuilderFigure.isAsset(file.key)&&file.key!==MEMORIAL_ATLAS&&file.key!==STRONG_WORKER_ATLAS&&!['phosphor-objects-v11','phosphor-hero-building-v13',...REMOTE_ART].includes(file.key))onError(new Error('Missing district asset: '+file.key));});
  }
  prop(group: Phaser.GameObjects.Container,frame: string,x: number,y: number,height: number,alpha=1,key=this.artKey): Phaser.GameObjects.Image{
   const sprite=this.add.image(x,y,key,frame).setOrigin(.5,1).setAlpha(alpha);
   sprite.setScale(height/sprite.frame.realHeight);group.add(sprite);return sprite;
  }
  halo(group: Phaser.GameObjects.Container,x: number,y: number,w: number,h: number,color: number,alpha: number): Phaser.GameObjects.Image{
   const sprite=this.add.image(x,y,'district-soft-light').setDisplaySize(w,h).setTint(color).setAlpha(alpha).setBlendMode(P.BlendModes.ADD);
   group.add(sprite);return sprite;
  }
  createGlow(): void{
   if(this.textures.exists('district-soft-light'))return;
   const texture=this.textures.createCanvas('district-soft-light',96,96);if(!texture)return;const ctx=texture.context;
   const gradient=ctx.createRadialGradient(48,48,0,48,48,48);gradient.addColorStop(0,'rgba(255,255,255,1)');gradient.addColorStop(.28,'rgba(255,255,255,.45)');gradient.addColorStop(1,'rgba(255,255,255,0)');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);texture.refresh();
  }
  create(): void{
   this.cameras.main.setScroll(CAMP_FRAME.scrollX,0);
   this.artKey=this.textures.exists('phosphor-objects-v11')?'phosphor-objects-v11':'urban-ruins';
   this.createGlow();this.environment=this.add.container();
   const sky=this.add.graphics();this.environment.add(sky);
   sky.fillStyle(0x01040c,1).fillRect(CAMP_FRAME.scrollX,0,CAMP_FRAME.width,CAMP_FRAME.height);
   // The approved plate has one large broken building, not a strip of icons.
   // Its cropped right edge suggests the district continuing beyond the glass.
   this.distantTower=this.prop(this.environment,'ruin-tower',71,506,214,.22).setTint(0x9addec);
   this.distantFactory=this.prop(this.environment,'ruin-factory',216,526,133,.19).setTint(0x9addec);
   const hero=this.textures.exists('phosphor-hero-building-v13');
   this.mainRuin=this.prop(this.environment,'ruin-block',792,590,478,hero?.95:.83,hero?'phosphor-hero-building-v13':this.artKey).setTint(hero?0xffffff:0xc5f5ff);
   this.ground=this.add.graphics();this.environment.add(this.ground);
   const ground=this.ground;
   // Uneven rubble returns collect near the feet, with open dark gaps between.
   // No tiled floor, miniature instrument windows, or regular grid is drawn.
   for(let i=0;i<38;i++){
    const x=19+(i*137.7)%927,y=535+(i*43.3)%96,w=3+(i*7)%13,h=i%4===0?4:2;
    ground.fillStyle(0xa9e5f2,.11+(i%4)*.035).fillRect(x,y,w,h);
   }
   ground.lineStyle(1,0x8bbdce,.16).lineBetween(38,582,97,570).lineBetween(97,570,121,579).lineBetween(121,579,175,565);
   ground.lineBetween(488,621,541,605).lineBetween(541,605,572,612).lineBetween(747,618,789,603).lineBetween(789,603,847,611);
   // The generated scenery needs its own rubble along the two outer banks.
   for(const [i,[x,y]] of GRAVE_SITES.entries()){
    const spread=14+(i*7)%15;
    ground.lineBetween(x-spread,y+2,x+spread,y);
    ground.fillStyle(0xa9e5f2,.15).fillRect(x+spread+5,y+5,4+i%5,2);
   }
   this.litWorld=this.add.container();
   this.reference=new ReferenceScene(this,onHover,locale);
   if(this.reference.root)this.litWorld.add(this.reference.root);
   this.memorials=new CampMemorials(this,onHover,locale);this.litWorld.add(this.memorials.root);
   this.camp=this.add.container();this.litWorld.add(this.camp);
   this.homes=[[76,535,77,.27],[185,514,65,.23],[280,528,58,.19],[651,580,72,.2],[863,572,66,.17]].map(([x,y,h,a])=>this.prop(this.camp,'tarp-shelter',x,y,h,a).setTint(0xafe9f8).setVisible(false));
   this.generator=this.prop(this.camp,'generator',611,611,86,.56).setVisible(false);
   this.radio=this.prop(this.camp,'radio',651,591,39,.45).setVisible(false);
   this.filter=this.prop(this.camp,'water-filter',735,612,59,.3).setVisible(false);
   this.supply=this.prop(this.camp,'supply-crates',123,611,55,.34).setVisible(false);
   this.medical=this.prop(this.camp,'medical-case',243,610,28,.28).setVisible(false);
   this.cot=this.prop(this.camp,'camp-cot',209,585,40,.25).setVisible(false);
   this.stove=this.prop(this.camp,'barrel-stove',447,596,104,.95).setTint(0xffb46a);
   this.fireHalo=this.halo(this.camp,447,530,178,169,0xffa64b,0);
   this.groundHalo=this.halo(this.camp,447,594,239,52,0xffa64b,0);
   this.wallHalo=this.halo(this.camp,474,515,158,129,0xffb35d,0);
   this.fire=this.add.sprite(447,542,'machines','fire-0').setOrigin(.5,1);this.camp.add(this.fire);
   if(!this.anims.exists('district-flame'))this.anims.create({key:'district-flame',frames:[0,1,2,3].map(i=>({key:'machines',frame:'fire-'+i})),frameRate:8,repeat:-1});
   this.fire.play('district-flame');
   this.smoke=this.add.graphics();this.camp.add(this.smoke);
   this.deviceLights=this.add.graphics();this.camp.add(this.deviceLights);
   this.signalTrace=this.add.graphics();this.environment.add(this.signalTrace);
   this.dust=this.add.graphics();
   this.crowd=new ShadowCrowd(this,{reduced:snapshot().options?.reduced,locale,onSelect,onHover});this.crowd.installAnimations();this.litWorld.add(this.crowd.root);
   this.fireField=installRadialFireLight(this,this.litWorld);
   if(!this.fireField&&this.reference.ready)this.canvasFireLight=installCanvasFireLight(this,this.litWorld,CAMP_FRAME.scrollX);
   this.remote=this.add.container().setVisible(false);this.remoteScreen=this.add.graphics();this.remote.add(this.remoteScreen);
   this.remoteArtwork=this.add.image(CAMP_FRAME.scrollX+CAMP_FRAME.width/2,CAMP_FRAME.height/2,'__MISSING').setVisible(false);
   this.remote.add(this.remoteArtwork);
   // One source-to-glyph pass includes people, props and the sparse ground.
   this.ascii=installPhosphorAscii(this)?.ascii;this.crt=installPixelFilters(this)?.neon;
   this.events.once('shutdown',()=>{this.crowd.destroy();this.reference.destroy();});
   this.update(0,0);
   if(onFirstFrame)this.game.events.once(P.Core.Events.POST_RENDER,onFirstFrame);
  }
  requestRemoteArtwork(key: string): void{
   if(this.requestedRemoteArtwork.has(key))return;
   this.requestedRemoteArtwork.add(key);
   this.load.image(key,`${BACKGROUND_ART}${key}.jpg`);
   this.load.start();
  }
  remoteTexture(preferred: string,fallback: string): string|null{
   if(!this.textures.exists(preferred))this.requestRemoteArtwork(preferred);
   if(this.textures.exists(preferred))return preferred;
   if(preferred===fallback)return null;
   // Once the preferred image finishes unsuccessfully, try the original fallback.
   if(!this.textures.exists(fallback)&&this.load.isReady())this.requestRemoteArtwork(fallback);
   return this.textures.exists(fallback)?fallback:null;
  }
  drawRemote(state: SceneSnapshot,view: CampVisualState,seconds: number): void{
   const g=this.remoteScreen;g.clear().fillStyle(0x01040c,1).fillRect(CAMP_FRAME.scrollX,0,CAMP_FRAME.width,CAMP_FRAME.height);
   for(let i=0;i<5;i++)g.lineStyle(1,0x8bdded,.16).lineBetween(260+i*90,488,248+i*90,514).lineBetween(250+i*90,505,291+i*90,505);
   for(const[x,y,dx,dy]of [[46,48,1,1],[925,48,-1,1],[46,592,1,-1],[925,592,-1,-1]])g.lineStyle(2,0xc1eff6,.46).lineBetween(x,y,x+dx*17,y).lineBetween(x,y,x,y+dy*17);
   if(view.mode==='ship'){
    g.lineStyle(2,0xb1e7f0,.86).lineBetween(279,342,672,342).lineBetween(672,342,725,313).lineBetween(725,313,672,285).lineBetween(672,285,287,285).lineBetween(287,285,279,342);
    g.lineBetween(400,285,449,181).lineBetween(449,181,512,285).lineBetween(406,342,449,392).lineBetween(449,392,503,342);
    g.lineBetween(335,285,335,342).lineBetween(556,285,556,342).lineBetween(607,285,607,342);
    g.lineStyle(2,0xffc17d,.8).strokeRect(649,297,38,25);
    if(state.module==='space')for(let i=0;i<14;i++)g.fillStyle(0xc5f4ff,.48).fillRect((i*173+seconds*7)%810+70,(i*83)%420+100,2,2);
   }else{
    const location=view.location||{x:30,y:30},cx=480,cy=325;
    // A coordinate instrument, not a second or invented gameplay map.
    for(let i=0;i<6;i++){
     const x=267+i*72,y=440-((i*31+Math.abs(location.x)*7)%118),h=27+(i*43)%104;
     g.lineStyle(2,0x95deec,.62).lineBetween(x,y,x,y-h).lineBetween(x,y-h,x+35,y-h).lineBetween(x+35,y-h,x+35,y-13);
     g.lineStyle(1,0x95deec,.3).lineBetween(x+12,y-h-9,x+47,y-h-9).lineBetween(x+47,y-h-9,x+47,y-20);
    }
    g.lineStyle(2,0xd5f7ff,.86).lineBetween(cx-12,cy,cx+12,cy).lineBetween(cx,cy-12,cx,cy+12);
    g.lineStyle(1,0xffc17d,.55).strokeEllipse(cx,cy,85,44);
   }
  }
  update(time: number,delta: number): void{
   if(!this.crowd)return;
   const state=snapshot(),view=campVisualState(state),previous=this.elapsed;
   this.elapsed=advanceSceneClock(this.elapsed,delta,view.motion&&!globalThis.document?.hidden);const seconds=this.elapsed,dt=seconds-previous;
   const campVisible=view.mode==='camp';this.referenceMode=campVisible&&view.ascii&&this.reference.ready;
   const cityVisible=view.mode==='map';
   const cityEvent=cityVisible&&state.worldEvent;
   const cityArt=state.worldQuadrant?CITY_ART[state.worldQuadrant]:CITY_FALLBACK_ART;
   // Warm the current quadrant while the player is still on the map.
   if(cityVisible&&!this.textures.exists(cityArt))this.requestRemoteArtwork(cityArt);
   const remoteTexture=state.launchConfirmation
    ?this.remoteTexture(view.ascii?SHIP_BOARDING_ASCII_ART:SHIP_BOARDING_ART,SHIP_BOARDING_ART)
    :cityEvent&&this.textures.exists(cityArt)?cityArt:null;
   const artworkVisible=remoteTexture!==null;
   const remoteScreenVisible=!campVisible&&!cityEvent&&!artworkVisible;
   const bypassAscii=cityVisible||remoteTexture===SHIP_BOARDING_ASCII_ART;
   this.remoteArtwork.setVisible(artworkVisible);
   this.remoteScreen.setVisible(remoteScreenVisible);
   if(remoteTexture&&this.remoteArtwork.texture.key!==remoteTexture){
    this.remoteArtwork.setTexture(remoteTexture).setDisplaySize(CAMP_FRAME.width,CAMP_FRAME.height);
   }else if(!remoteTexture&&this.remoteArtwork.texture.key!=='__MISSING'){
    this.remoteArtwork.setTexture('__MISSING');
   }
   const worldBackdrop=cityEvent&&remoteTexture===cityArt?state.worldQuadrant??'default':null;
   if(worldBackdrop!==this.worldBackdrop){
    this.worldBackdrop=worldBackdrop;
    // Unmask the canvas only after Phaser has replaced the previous frame.
    if(onWorldBackdrop)this.game.events.once(P.Core.Events.POST_RENDER,()=>onWorldBackdrop(worldBackdrop));
   }
   const reveal=this.ignition.update(state.ignition,campVisible?dt:0,view.heat>0,view.motion),emission=Math.sqrt(reveal);
   const heat=this.fireHeat.update(view.heat,campVisible?dt:0,view.motion,reveal===0);
   if(this.ascii)Object.assign(this.ascii,{...PHOSPHOR_DEFAULTS,enabled:view.ascii&&!this.referenceMode&&!bypassAscii?1:0,backgroundDarkness:view.background});
   if(this.crt){this.crt.enabled=this.referenceMode?0:1;this.crt.time=seconds;this.crt.crt=.36;this.crt.softness=.1;this.crt.strength=.95;}
   this.environment.setVisible(campVisible&&!this.referenceMode);this.camp.setVisible(campVisible);this.crowd.root.setVisible(campVisible);this.dust.setVisible(campVisible&&!this.referenceMode);this.remote.setVisible(!campVisible);
   this.litWorld.setVisible(campVisible);
   if(this.fireField){this.fireField.active=this.referenceMode;this.fireField.enabled=this.referenceMode?1:0;this.fireField.heat=heat;this.fireField.time=seconds;this.fireField.reveal=reveal;}
   this.canvasFireLight?.(this.referenceMode,heat,seconds,reveal);
   this.litWorld.setAlpha(this.referenceMode&&!this.fireField&&!this.canvasFireLight?(.07+.93*heat*emission):1);
   this.memorials.update(state.deaths,state.memorialSeed,campVisible);
   this.reference.update({active:this.referenceMode,heat,burning:view.heat>0,background:view.background,reveal,motion:view.motion},seconds);
   const element=typeof parent==='string'?globalThis.document?.getElementById(parent):parent;if(element?.dataset)element.dataset.art=this.referenceMode?'reference':'generated';
   const frame=ambientFrame(seconds);
   if(remoteScreenVisible&&(this.lastAmbient!==frame.tick||this.lastRemote!==[view.mode,view.location?.x,view.location?.y].join('|'))){this.drawRemote(state,view,seconds);this.lastRemote=[view.mode,view.location?.x,view.location?.y].join('|');}
   this.homes.forEach((home,i)=>home.setVisible(i<view.homes));
   this.generator.setVisible(view.workshop||view.industry);this.filter.setVisible(view.workshop);this.radio.setVisible(view.trading);this.supply.setVisible(view.builderLevel>=3||view.population>0);this.medical.setVisible(view.population>0);this.cot.setVisible(view.builderLevel>=0);
   const pulse=1+Math.sin(seconds*7.3)*.035;
   this.fire.setVisible(heat>0&&!this.referenceMode).setAlpha(emission).setScale((20+heat*70)/this.fire.frame.realHeight*pulse);
   for(const sprite of [this.stove,this.fireHalo,this.groundHalo,this.wallHalo,this.smoke])sprite.setVisible(!this.referenceMode);
   this.fireHalo.setAlpha(heat*(.18+heat*.16)*pulse*emission).setDisplaySize((150+heat*104)*(.1+.9*reveal),(130+heat*104)*(.1+.9*reveal));
   this.groundHalo.setAlpha(heat*.23*emission);this.wallHalo.setAlpha(heat*.12*emission);
   if(view.motion)this.fire.anims.resume();else this.fire.anims.pause();
   if(this.lastHeat>0&&view.heat===0)this.smokeAge=0;else if(view.heat>0)this.smokeAge=Infinity;
   if(Number.isFinite(this.smokeAge)&&view.motion)this.smokeAge+=dt;
   this.lastHeat=view.heat;
   if(this.lastAmbient!==frame.tick||this.lastDevice!==[view.workshop,view.trading,heat].join('|')){
    this.dust.clear();for(const p of frame.dust)this.dust.fillStyle(0xb7f0ff,p.alpha).fillRect(p.x,p.y,p.size,p.size);
    this.signalTrace.clear();for(const p of frame.scan)this.signalTrace.lineStyle(2,0xc0f4ff,p.alpha).lineBetween(p.x,p.y,p.x+p.width,p.y);
    this.deviceLights.clear();
    if(view.workshop)this.deviceLights.fillStyle(0xc4f7ff,frame.lamp).fillRect(602,564,10,4);
    if(view.trading)this.deviceLights.fillStyle(0xffc17d,frame.radio).fillRect(641,570,12,3);
    this.smoke.clear();
    if(heat>0&&heat<.42||this.smokeAge<5.5)for(let i=0;i<4;i++){
     const phase=(seconds*.14+i*.23)%1,fade=this.smokeAge<5.5?1-this.smokeAge/5.5:1;
     this.smoke.fillStyle(0xb6dce6,(1-phase)*.075*fade).fillRect(444+Math.sin(phase*7)*10,510-phase*90,4+phase*12,4);
    }
    this.lastAmbient=frame.tick;this.lastDevice=[view.workshop,view.trading,heat].join('|');
   }
   const roster=Array.isArray(state.roster)?state.roster.slice(0,view.population):[];
   const signature=[view.population,view.builderLevel,campVisible,roster.map(r=>r.id).join(',')].join('|');
   if(signature!==this.lastSignature){
    const residents=roster.slice();
    if(campVisible)residents.push({id:-1,category:'adult-male',variant:'b',appearance:message(locale,'scene.hover.player')});
    if(view.builderPresent)residents.push({id:0,category:'adult-female',variant:'a',appearance:message(locale,'scene.hover.builderAppearance')});
    this.crowd.sync(residents);this.lastSignature=signature;
   }
   this.crowd.reduced=!!state.options?.reduced;this.crowd.update(delta,view.motion,{builderLevel:view.builderLevel,referenceMode:this.referenceMode});
   if(onBuilderAnchor){
    const head=this.crowd.builderHead;
    const anchor=head&&{x:(head.x-CAMP_FRAME.scrollX)/CAMP_FRAME.width,y:head.y/CAMP_FRAME.height};
    if(anchor?.x!==this.builderAnchor?.x||anchor?.y!==this.builderAnchor?.y){
     this.builderAnchor=anchor;onBuilderAnchor(anchor);
    }
   }
  }
 }
 return new P.Game({type:P.AUTO,parent,width:CAMP_FRAME.width,height:CAMP_FRAME.height,backgroundColor:'#01040c',pixelArt:true,antialias:false,roundPixels:true,transparent:false,fps:{target:30},scale:{mode:P.Scale.FIT,autoCenter:P.Scale.CENTER_BOTH},scene:Camp,audio:{noAudio:true}});
}
