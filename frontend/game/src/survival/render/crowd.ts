import Phaser from 'phaser';
import {message,type Locale} from '@district17/survival-engine';
import {CATEGORIES,STATES,activityText,residentAppearance,unit} from '../domain/society';
import type {Resident,ResidentActivity,ResidentPose} from '../domain/types';
import {defaultHover,type HoverCallback} from './reference-scene';
import {cleanCrowdMatte} from '../domain/crowd-matte';
import {BACKGROUND_RESIDENT_LIMIT,backgroundResidentPose,backgroundPartner,isStrongWorker} from '../domain/background-residents';
import {BuilderFigure,BUILDER_FIGURE_HEIGHT} from './builder-figure';
import {backgroundResidentHeight} from '../domain/resident-depth';
interface CrowdRecord { resident: Resident;group: Phaser.GameObjects.Container;sprite: Phaser.GameObjects.Sprite;underlay: Phaser.GameObjects.Sprite | null;referenceUnderlay: Phaser.GameObjects.Sprite | null;ground: Phaser.GameObjects.Rectangle;state: ResidentActivity | null;height: number;animationPrefix: string;builderFigure?: BuilderFigure;stageSlot?: number;activity?: string }
export interface CrowdOptions { reduced?: boolean;locale?: Locale;getLocale?: ()=>Locale;onSelect?: (resident: Resident)=>void;onHover?: HoverCallback }
const STRONG_WORKER = 'adult-male-strong';
export const STRONG_WORKER_ATLAS = 'crowd-' + STRONG_WORKER;
const STRONG_WORKER_FILE = '/survival/assets/crowd/strong-worker/' + STRONG_WORKER;
const LIN_CEN_OBSERVATIONS = [
 'scene.hover.linCen.thinking',
 'scene.hover.linCen.reading',
 'scene.hover.linCen.inspecting',
 'scene.hover.linCen.sorting',
 'scene.hover.linCen.notes',
 'scene.hover.linCen.listening',
] as const;
const LIN_CEN_OBSERVATION_MS = 3 * 60 * 1000;
const EXTRA_WORKER_LANES = [
 {x:555,y:539,width:74,depth:78},
 {x:805,y:493,width:105,depth:80},
] as const;

/** One cleaned atlas replaces each raw GPU texture before any animation uses it. */
export function prepareCrowdTexture(scene:Phaser.Scene,sourceKey:string):string{
 const manager=scene.textures,key=sourceKey+'-matte-clean';
 if(manager.exists(key))return key;
 if(!manager.exists(sourceKey))return sourceKey;
 if(typeof manager.get!=='function'||typeof manager.remove!=='function')return sourceKey;
 const source=manager.get(sourceKey);
 if(!source||!Array.isArray(source.source)||source.source.length!==1)return sourceKey;
 let clean:Phaser.Textures.CanvasTexture|null=null;
 try{
  const image=source.getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  const base=source.get('__BASE');
  clean=manager.createCanvas(key,base.cutWidth,base.cutHeight);
  if(!clean)return sourceKey;
  clean.context.drawImage(image,0,0);
  const pixels=clean.context.getImageData(0,0,base.cutWidth,base.cutHeight);
  cleanCrowdMatte(pixels.data);clean.context.putImageData(pixels,0,0);
  // Match Phaser's atlas parser: packed rectangle, logical source geometry,
  // rotation and custom pivot are independent and must all survive cleanup.
  for(const name of source.getFrameNames()){
   const frame=source.get(name),copy=clean.add(name,0,frame.cutX,frame.cutY,frame.cutWidth,frame.cutHeight);
   if(!copy)throw new Error('Duplicate crowd frame: '+name);
   if(frame.x!==0||frame.y!==0||frame.realWidth!==frame.width||frame.realHeight!==frame.height)copy.setTrim(frame.realWidth,frame.realHeight,frame.x,frame.y,frame.width,frame.height);
   if(frame.rotated){copy.rotated=true;copy.updateUVsInverted();}
   copy.autoRound=frame.autoRound;copy.customPivot=frame.customPivot;copy.pivotX=frame.pivotX;copy.pivotY=frame.pivotY;
   copy.customData=structuredClone(frame.customData);
  }
  clean.customData=structuredClone(source.customData);clean.smoothPixelArt=source.smoothPixelArt;
  clean.refresh();
 }catch{
  if(clean&&manager.exists(key))manager.remove(key);
  return sourceKey;
 }
 // There are no sprites or animation frames referring to the raw atlas yet.
 // Removing it here keeps GPU residency at twelve atlases, not twenty-four.
 manager.remove(sourceKey);
 return key;
}
export class ShadowCrowd{
 scene: Phaser.Scene; reduced: boolean;onSelect: (resident: Resident)=>void;onHover: HoverCallback;
 root: Phaser.GameObjects.Container;records: Map<number,CrowdRecord>;seconds: number;
 private readonly textureKeys=new Map<string,string>();
 private readonly cleanedKeys=new Set<string>();
 private readonly ownedAnimations=new Set<string>();
 private readonly getLocale: ()=>Locale;
 private get locale(): Locale { return this.getLocale(); }
 private workerTexture?: string;
 private linCenKnown = false;
 private linCenObservation?: { index: number; expiresAt: number };
 constructor(scene: Phaser.Scene,{reduced=false,locale='zh-Hans',getLocale=()=>locale,onSelect=()=>{},onHover=defaultHover}: CrowdOptions={}){this.onHover=onHover;this.scene=scene;this.reduced=reduced;this.getLocale=getLocale;this.onSelect=onSelect;this.root=scene.add.container();this.records=new Map();this.seconds=0;}
 static preload(scene: Phaser.Scene): void{
  BuilderFigure.preload(scene);
  for(const category of CATEGORIES)for(const sheet of ['motion','activity'])scene.load.atlas('crowd-'+category+'-'+sheet,'/survival/assets/crowd/'+category+'-'+sheet+'.png','/survival/assets/crowd/'+category+'-'+sheet+'.json');
  scene.load.atlas(STRONG_WORKER_ATLAS,STRONG_WORKER_FILE+'.png',STRONG_WORKER_FILE+'.json');
 }
 private texture(category:string,sheet:string):string{const key='crowd-'+category+'-'+sheet;return this.textureKeys.get(key)??key;}
 get linCen() {
  return this.records.get(0);
 }
 get builderHead(): { x: number; y: number } | null {
  const builder=this.linCen;
  return builder && this.root.visible ? {x:builder.group.x,y:builder.group.y-builder.height} : null;
 }
 private installAnimation(prefix:string,state:ResidentActivity,texture:string,order:readonly number[]):void{
  const key='shadow-'+prefix+'-'+state;
  if(this.scene.anims.exists(key))return;
  this.scene.anims.create({key,frames:order.map(i=>({key:texture,frame:prefix+'-'+state+'-'+i})),frameRate:state==='walk'?6:state==='work'?4:3,repeat:-1});
  this.ownedAnimations.add(key);
 }
 installAnimations(): void{
  for(const category of CATEGORIES)for(const sheet of ['motion','activity']){
   const raw='crowd-'+category+'-'+sheet,key=prepareCrowdTexture(this.scene,raw);
   this.textureKeys.set(raw,key);if(key!==raw)this.cleanedKeys.add(key);
  }
  for(const category of CATEGORIES)for(const variant of ['a','b'])for(const state of STATES){
   const sheet=state==='idle'||state==='walk'?'motion':'activity';
   this.installAnimation(category+'-'+variant,state,this.texture(category,sheet),state==='idle'?[0,0,1,1,2,3,3,3]:[0,1,2,3]);
  }
  if(this.scene.textures.exists(STRONG_WORKER_ATLAS)){
   this.workerTexture=prepareCrowdTexture(this.scene,STRONG_WORKER_ATLAS);
   if(this.workerTexture!==STRONG_WORKER_ATLAS)this.cleanedKeys.add(this.workerTexture);
   for(const state of STATES)this.installAnimation(STRONG_WORKER,state,this.workerTexture,state==='walk'?[0,1,2,3]:[0,1,2,3,2,1]);
  }
 }
 sync(residents: Resident[]): void{
  const live=new Set(residents.map(r=>r.id));
  for(const[id,record]of this.records)if(!live.has(id)){record.group.destroy(true);this.records.delete(id);}
  for(const resident of residents){
   if(this.records.has(resident.id))continue;
   const {category,variant}=resident;
   const workerTexture=isStrongWorker(resident)?this.workerTexture:undefined;
   const animationPrefix=workerTexture?STRONG_WORKER:category+'-'+variant,frame=animationPrefix+'-idle-0';
   const texture=workerTexture??this.texture(category,'motion');
   const group=this.scene.add.container();this.root.add(group);
   // Actual idle ink is only 79–89 of the player's 257 source pixels wide.
   // At 210px it retains at least eight 8px columns, rather than a thin toy.
   const height=resident.id===-1?210:resident.id===0?126:backgroundResidentHeight(category,493,resident.id);
   // A short signal return grounds the figure. Source anatomy and animation
   // remain intact; the same camera turns every resident into colored glyphs.
   const ground=this.scene.add.rectangle(0,-1,height*.42,1,0x91ddea,.22);group.add(ground);
   // These source people are near-black silhouettes. Multiplying their tint
   // cannot create a readable signal, so only the two focal figures get an
   // alpha-matched cyan body underneath the original additive detail.
   const underlay=resident.id===-1||resident.id===0?this.scene.add.sprite(0,0,this.texture(category,'motion'),frame).setOrigin(.5,1).setTint(0xa8eaff).setTintMode(Phaser.TintModes.FILL).setAlpha(.4):null;
   if(underlay){underlay.setScale(height/underlay.frame.realHeight);group.add(underlay);}
   const referenceUnderlay=resident.id>0?this.scene.add.sprite(0,0,texture,frame).setOrigin(.5,1).setTint(0xa8eaff).setTintMode(Phaser.TintModes.FILL).setAlpha(.23).setVisible(false):null;
   if(referenceUnderlay){referenceUnderlay.setScale(height/referenceUnderlay.frame.realHeight);group.add(referenceUnderlay);}
   const tint=resident.id===-1?0xd3f8ff:resident.id===0?0xaee3f2:0x98ccdc;
   // Match the pale underlay of the other residents and keep the brighter
   // workwear and tool detail subordinate to that shared silhouette.
   const alpha=workerTexture ? .32 : resident.id===-1 ? 1 : resident.id===0 ? .76 : .78;
   const sprite=this.scene.add.sprite(0,0,texture,frame).setOrigin(.5,1).setTint(tint).setAlpha(alpha);sprite.setScale(height/sprite.frame.realHeight);group.add(sprite);
   if(underlay)sprite.setBlendMode('ADD');
   const record: CrowdRecord={resident,group,sprite,underlay,referenceUnderlay,ground,state:null,height,animationPrefix};this.records.set(resident.id,record);
   const hover=this.onHover;
   const hoverLinCen: HoverCallback = text => {
    if (!text || !this.linCenKnown) {
     hover(text);
     return;
    }
    const now = performance.now();
    let observation = this.linCenObservation;
    if (!observation || now >= observation.expiresAt) {
     const index = observation ? (observation.index + 1) % LIN_CEN_OBSERVATIONS.length : 0;
     observation = { index, expiresAt: now + LIN_CEN_OBSERVATION_MS };
     this.linCenObservation = observation;
    }
    hover(message(this.locale, LIN_CEN_OBSERVATIONS[observation.index]!));
   };
   if(resident.id===0){
    const figure=BuilderFigure.create(this.scene,group,hoverLinCen,this.locale,()=>this.onSelect(resident));
    if(figure){record.builderFigure=figure;record.height=BUILDER_FIGURE_HEIGHT;sprite.setVisible(false);if(sprite.input)sprite.input.enabled=false;underlay?.setVisible(false);}
   }
   sprite.setInteractive({useHandCursor:resident.id>0,...(workerTexture?{pixelPerfect:true,alphaTolerance:32}:{})}).on('pointerover',()=>{
    if(resident.id===-1){hover(message(this.locale,'scene.hover.player'));return;}
    if(resident.id===0){hoverLinCen(message(this.locale,'scene.hover.builder',message(this.locale,'scene.activity.builderSeated')));return;}
    const appearance=residentAppearance(resident,this.locale);
    const activity=record.activity??activityText(resident,record.state||'idle',this.locale);
    hover(message(this.locale,'scene.hover.resident',appearance,activity));
   }).on('pointerout',()=>hover('')).on('pointerdown',()=>{if(resident.id>0)this.onSelect(resident);})
    .on('pointerup',()=>{if(resident.id===0)this.onSelect(resident);});
   if(record.builderFigure&&sprite.input)sprite.input.enabled=false;
  }
  // The roster remains complete. A restrained sample stands for the larger
  // shelter; hidden residents retain identity and resample their visual pose when shown.
  const background=residents.filter(r=>r.id>0);
  const visible=background.slice(0,BACKGROUND_RESIDENT_LIMIT);
  visible.push(...background.slice(BACKGROUND_RESIDENT_LIMIT).filter(isStrongWorker).slice(0,EXTRA_WORKER_LANES.length));
  const slots=new Map(visible.map((r,i)=>[r.id,i]));
  for(const record of this.records.values()){
   const focal=record.resident.id<=0;record.stageSlot=slots.get(record.resident.id);
   record.group.setVisible(focal||record.stageSlot!==undefined).setAlpha(focal?1:(record.stageSlot??0)%3===2?.42:.34);
  }
 }
 update(delta: number,motion=true,{builderLevel=4,referenceMode=false,linCenKnown=false}: {builderLevel?: number;referenceMode?: boolean;linCenKnown?: boolean}={}): void{
  this.linCenKnown=linCenKnown;
  const moving=motion&&!this.reduced&&this.root.visible;if(moving)this.seconds+=Math.min(100,Math.max(0,Number(delta)||0))/1000;
  const slots=new Set([...this.records.values()].filter(record=>record.resident.id>0&&record.stageSlot!==undefined).map(record=>record.stageSlot!));
  for(const record of this.records.values()){
   const{resident,sprite,group,underlay,referenceUnderlay}=record;
   group.setVisible(resident.id===-1?!referenceMode:resident.id===0||record.stageSlot!==undefined);
   if(resident.id>0){group.setAlpha(referenceMode?((record.stageSlot??0)%3===2?.82:.72):((record.stageSlot??0)%3===2?.42:.34));sprite.setBlendMode(referenceMode?'ADD':'NORMAL');referenceUnderlay?.setVisible(referenceMode);}
   if(resident.id===-1&&sprite.input)sprite.input.enabled=!referenceMode;
   if(resident.id>0&&record.stageSlot===undefined){sprite.anims.pause();underlay?.anims.pause();referenceUnderlay?.anims.pause();continue;}
   if(record.builderFigure){
    sprite.setVisible(false);sprite.anims.pause();underlay?.setVisible(false);underlay?.anims.pause();
    record.builderFigure.update(this.seconds,moving,builderLevel,referenceMode);
    const anchor=record.builderFigure.anchor;group.setPosition(anchor.x,anchor.y);
    record.height=record.builderFigure.height;record.state=record.builderFigure.state;record.activity=record.builderFigure.activity;continue;
   }
   let pose: ResidentPose;
   if(resident.id===-1)pose={x:334,y:596,state:'idle',flipX:false};
   else if(resident.id===0){pose={x:219,y:567,state:'rest',flipX:true};record.activity=message(this.locale,'scene.activity.builderSeated');}
   else{
    const slot=record.stageSlot??0;
    const original=backgroundResidentPose(resident,this.seconds,slot,slots.has(backgroundPartner(slot)),this.locale);record.activity=original.activity;
    const u=Math.max(0,Math.min(1,(original.x-55)/845)),v=Math.max(0,Math.min(1,(original.y-525)/97));
    const lane=EXTRA_WORKER_LANES[slot-BACKGROUND_RESIDENT_LIMIT];
    const right=slot%3===2;
    pose=lane?{...original,x:lane.x+u*lane.width,y:lane.y+v*lane.depth}
     :{...original,x:right?638+u*267:37+u*207,y:right?539+v*78:493+v*125};
   }
   group.setPosition(pose.x,pose.y);sprite.setFlipX(pose.flipX);
   const next=pose.state,key='shadow-'+record.animationPrefix+'-'+next;
   if(record.state!==next){sprite.play(key);record.state=next;}
   if(resident.id>0){
    // Only ground depth determines size: work/rest changes never reset stature.
    record.height=backgroundResidentHeight(resident.category,pose.y,resident.id)*(record.animationPrefix===STRONG_WORKER?1.10:1);
    sprite.setScale(record.height/sprite.frame.realHeight);
    record.ground.setDisplaySize(record.height*.42,1);
   }
   if(resident.id>0)sprite.anims.timeScale=(resident.category.startsWith('elder')?.8:resident.category==='boy'||resident.category==='girl'?1.05:.92)+unit(resident.id*23)*.18;
   if(moving)sprite.anims.resume();else sprite.anims.pause();
   for(const body of [underlay,referenceUnderlay])if(body){
    // Copy the actual displayed frame instead of running a second animation
    // clock. Texture changes, trimmed frames and stop/reduced states coincide.
    body.setTexture(sprite.texture.key,sprite.frame.name).setPosition(sprite.x,sprite.y).setOrigin(sprite.originX,sprite.originY).setScale(sprite.scaleX,sprite.scaleY).setFlipX(sprite.flipX).setFlipY(sprite.flipY);
    body.anims.pause();
   }
  }
  this.root.sort('y');
 }
 destroy(): void{
  this.root.destroy(true);this.records.clear();
  for(const key of this.ownedAnimations)if(typeof this.scene.anims.remove==='function')this.scene.anims.remove(key);
  for(const key of this.cleanedKeys)if(this.scene.textures.exists(key))this.scene.textures.remove(key);
  this.ownedAnimations.clear();this.cleanedKeys.clear();this.textureKeys.clear();
 }
}
