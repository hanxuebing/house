import Phaser from 'phaser';
import { message, type Locale } from '@district17/survival-engine';
import {GLYPHS} from '../domain/phosphor-glyphs';
import {CAMP_FRAME} from './scene-frame';
import {NightSky} from './night-sky';
import {skyCeiling} from '../domain/skyline';
import {cleanFlamePixels} from '../domain/fire-light';
import {cleanReferencePersonPixels,referencePersonMask} from '../domain/character-matte';
import {blendSurfaceRepair} from '../domain/surface-repair';
import {defaultHover,type HoverCallback} from '../scene-hover';
export {defaultHover,type HoverCallback} from '../scene-hover';

const DIRECTORY='/survival/assets/study-live-v1/';
export const REFERENCE_LAYERS=Object.freeze({
 base:{key:'study-live-base',file:'base.webp',x:0,y:0,width:967,height:665},
 person:{key:'study-live-person',file:'person.png',x:324,y:400,width:108,height:232},
 stove:{key:'study-live-stove',file:'stove-body.png',x:441,y:427,width:116,height:208},
 flame:{key:'study-live-flame',file:'flame.png',x:441,y:427,width:116,height:208}
});
export const REFERENCE_SCALE=640/665;
export const REFERENCE_OFFSET_X=(960-967*REFERENCE_SCALE)/2;
export const REFERENCE_EXTENSION=Object.freeze({key:'study-live-wide-extension',file:'wide-extension-v2.webp'});
export const REFERENCE_REPAIR=Object.freeze({key:'study-live-base-repair',file:'base-clean-v1.webp',x:418,y:400,width:140,height:238});
const CITY_HORIZON={key:'study-live-city-horizon',file:'city-fire-horizon-v1.png',x:-6,y:190,width:788,height:267};
// Topmost visible roof in each 12px column of the composited art, in camera pixels.
// Infinity marks a column with no city silhouette.
const CITY_ROOF_STEP=12;
const OPEN=Infinity;
const CITY_LAYERS=[
 {key:'study-live-city-business',file:'city-business-v2.png',x:295,y:170,needsExtension:false,
  roof:[408,406,388,387,343,336,334,OPEN,OPEN,OPEN,349,348,172,177,174,175,181,341,229,229,226,357,357,272,270,273,284,304,368,371,389,OPEN,389,380,380,406,OPEN,OPEN,OPEN],
  blastSites:[{x:478,y:221},{x:537,y:299},{x:616,y:306}]},
 {key:'study-live-city-residential',file:'city-residential-v2.png',x:0,y:319,needsExtension:true,
  roof:[361,357,357,360,367,394,365,357,354,354,366,371,365,367,373,409,416,372,365,365,334,330,323,323,334,347,359,359,395,399,OPEN,OPEN,OPEN],
  blastSites:[{x:110,y:380},{x:289,y:358}]},
];
const extendedWidth=CAMP_FRAME.width/REFERENCE_SCALE;
const extendedLeft=(967-extendedWidth)/2;
const glyphs=new Map(GLYPHS);
const personLayer=REFERENCE_LAYERS.person;
const personMask=referencePersonMask(personLayer.width,personLayer.height);
function backgroundTexture(scene:Phaser.Scene):string {
 const original=REFERENCE_LAYERS.base.key,key='study-live-base-feathered';
 if(scene.textures.exists(key))return key;
 if(!scene.textures.exists(REFERENCE_REPAIR.key)||typeof scene.textures.get!=='function')return original;
 const texture=scene.textures.createCanvas(key,967,665);
 if(!texture)return original;
 try{
  const base=scene.textures.get(original).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  const repair=scene.textures.get(REFERENCE_REPAIR.key).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  const person=scene.textures.get(personLayer.key).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  texture.context.imageSmoothingEnabled=false;
  texture.context.drawImage(base,0,0);const pixels=texture.context.getImageData(0,0,967,665);
  texture.context.clearRect(0,0,967,665);texture.context.drawImage(repair,0,0,967,665);
  const patch=texture.context.getImageData(0,0,967,665);
  blendSurfaceRepair(pixels.data,patch.data,967,665,REFERENCE_REPAIR);
  // Restore the original street from the crop, using repaired pixels only
  // under the figure. The rectangle's edges then match the original scene.
  const {x,y,width,height}=personLayer;
  texture.context.clearRect(0,0,width,height);
  texture.context.drawImage(person,0,0);
  const crop=texture.context.getImageData(0,0,width,height).data;
  for(let row=0;row<height;row++)for(let col=0;col<width;col++){
   const local=row*width+col,offset=((y+row)*967+x+col)*4,coverage=personMask[local]!/255;
   for(let c=0;c<4;c++)pixels.data[offset+c]=Math.round(crop[local*4+c]!*(1-coverage)+patch.data[offset+c]!*coverage);
  }
  texture.context.putImageData(pixels,0,0);texture.refresh();return key;
 }catch{scene.textures.remove(key);return original;}
}
function personTexture(scene:Phaser.Scene):string {
 const original=REFERENCE_LAYERS.person.key,key='study-live-person-cutout';
 if(scene.textures.exists(key))return key;
 if(typeof scene.textures.get!=='function')return original;
 const texture=scene.textures.createCanvas(key,108,232);
 if(!texture)return original;
 try{
  const base=scene.textures.get(REFERENCE_LAYERS.base.key).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  const person=scene.textures.get(original).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
  texture.context.drawImage(base,-324,-400);
  const background=texture.context.getImageData(0,0,108,232);
  texture.context.clearRect(0,0,108,232);texture.context.drawImage(person,0,0);
  const pixels=texture.context.getImageData(0,0,108,232);
  cleanReferencePersonPixels(pixels.data,background.data,108,232);
  for(let i=0;i<personMask.length;i++)pixels.data[i*4+3]=Math.round(pixels.data[i*4+3]!*personMask[i]!/255);
  texture.context.putImageData(pixels,0,0);texture.refresh();return key;
 }catch{
  scene.textures.remove(key);return original;
 }
}
function flameTexture(scene:Phaser.Scene):string {
 const original=REFERENCE_LAYERS.flame.key,key='study-live-emissive-flame';
 if(scene.textures.exists(key))return key;
 // Small one-time prerender; immutable original PNGs remain available.
 if(typeof scene.textures.get!=='function')return original;
 const source=scene.textures.get(original).getSourceImage() as HTMLImageElement|HTMLCanvasElement;
 const texture=scene.textures.createCanvas(key,116,208);
 if(!texture)return original;
 try{
  texture.context.drawImage(source,0,0);
  const pixels=texture.context.getImageData(0,0,116,208);
  cleanFlamePixels(pixels.data);texture.context.putImageData(pixels,0,0);texture.refresh();return key;
 }catch{
  scene.textures.remove(key);return original;
 }
}
function mark(graphics: Phaser.GameObjects.Graphics,char: string,x: number,y: number,color: number,alpha: number): void{
 graphics.fillStyle(color,alpha);
 for(const[row,bits]of (glyphs.get(char)??[]).entries())for(const[column,bit]of [...bits].entries())if(bit==='1')graphics.fillRect(Math.round(x)+column,Math.round(y)+row,1,1);
}

// A visual rig only: the approved plate is already ASCII/CRT. Its pixels pass
// through the existing main camera unchanged while native systems keep running.
export class ReferenceScene{
 readonly ready: boolean;
 wasBurning=false;
 extinguishedAt: number | null=null;
 root: Phaser.GameObjects.Container | null=null;
 emissionRoot: Phaser.GameObjects.Container | null=null;
 extension: Phaser.GameObjects.Image[]=[];
 base!: Phaser.GameObjects.Image;
 tone!: Phaser.GameObjects.Graphics;
 nightSky?: NightSky;
 person!: Phaser.GameObjects.Image;
 stove!: Phaser.GameObjects.Image;
 flame!: Phaser.GameObjects.Image;
 flare!: Phaser.GameObjects.Image;
 embers!: Phaser.GameObjects.Graphics;
 smoke!: Phaser.GameObjects.Graphics;
 static preload(scene: Phaser.Scene): void{
  for(const layer of Object.values(REFERENCE_LAYERS))scene.load.image(layer.key,DIRECTORY+layer.file);
  scene.load.image(REFERENCE_EXTENSION.key,DIRECTORY+REFERENCE_EXTENSION.file);
  scene.load.image(REFERENCE_REPAIR.key,DIRECTORY+REFERENCE_REPAIR.file);
  scene.load.image(CITY_HORIZON.key,DIRECTORY+CITY_HORIZON.file);
  for(const layer of CITY_LAYERS)scene.load.image(layer.key,DIRECTORY+layer.file);
 }
 static isAsset(key: string): boolean{return key===REFERENCE_REPAIR.key||key===REFERENCE_EXTENSION.key||key===CITY_HORIZON.key||CITY_LAYERS.some(layer=>layer.key===key)||Object.values(REFERENCE_LAYERS).some(layer=>layer.key===key);}
 constructor(scene: Phaser.Scene,onHover: HoverCallback=defaultHover,getLocale: ()=>Locale=()=> 'zh-Hans'){
  this.ready=Object.values(REFERENCE_LAYERS).every(layer=>scene.textures.exists(layer.key));this.wasBurning=false;this.extinguishedAt=null;this.root=null;
  if(!this.ready)return;
  this.root=scene.add.container().setPosition(REFERENCE_OFFSET_X,0).setScale(REFERENCE_SCALE).setVisible(false);
  this.emissionRoot=scene.add.container().setPosition(REFERENCE_OFFSET_X,0).setScale(REFERENCE_SCALE).setVisible(false);
  if(scene.textures.exists(REFERENCE_EXTENSION.key)){
   // Only the new outer strips are drawn. The model's center cannot bake in
   // another person or flame behind the original independently animated layers.
   for(const side of ['left','right'] as const){
    const image=scene.add.image(extendedLeft,0,REFERENCE_EXTENSION.key).setOrigin(0,0);
    const width=image.frame.realWidth,height=image.frame.realHeight;
    const edge=width*(extendedWidth-967)/(2*extendedWidth);
    image.setDisplaySize(extendedWidth,665).setCrop(side==='left'?0:width-edge,0,edge,height);
    this.extension.push(image);this.root.add(image);
   }
  }
  this.base=scene.add.image(0,0,backgroundTexture(scene)).setOrigin(0,0).setDisplaySize(967,665);this.root.add(this.base);
  this.tone=scene.add.graphics();this.root.add(this.tone);
  const city=CITY_LAYERS.filter(layer=>scene.textures.exists(layer.key)&&(!layer.needsExtension||this.extension.length>0));
  let backdrop;
  if(city.length){
   // The horizon sits behind the city cutouts in camera space, outside campfire exposure.
   const root=scene.add.container();
   const horizon=this.extension.length&&scene.textures.exists(CITY_HORIZON.key)
    ?scene.add.image(CITY_HORIZON.x,CITY_HORIZON.y,CITY_HORIZON.key).setOrigin(0,0).setDisplaySize(CITY_HORIZON.width,CITY_HORIZON.height)
    :undefined;
   if(horizon)root.add(horizon);
   for(const layer of city)root.add(scene.add.image(layer.x,layer.y,layer.key).setOrigin(0,0));
   backdrop={root,horizon:horizon?{image:horizon,y:CITY_HORIZON.y}:undefined,sites:city.flatMap(layer=>layer.blastSites)};
  }
  const ceiling=(x:number)=>city.reduce((height,layer)=>Math.min(height,layer.roof[Math.floor((x-layer.x)/CITY_ROOF_STEP)]??OPEN),skyCeiling(x));
  this.nightSky=new NightSky(scene,undefined,ceiling,backdrop);
  this.nightSky.root.setPosition(extendedLeft,0).setScale(1/REFERENCE_SCALE);
  this.emissionRoot.add(this.nightSky.root);
  this.person=scene.add.image(378,632,personTexture(scene)).setOrigin(.5,1);this.root.add(this.person);
  this.person.setInteractive({useHandCursor:false}).on('pointerover',()=>onHover(message(getLocale(),'scene.hover.player'))).on('pointerout',()=>onHover(''));
  this.stove=scene.add.image(441,427,REFERENCE_LAYERS.stove.key).setOrigin(0,0);this.root.add(this.stove);
  // Flame ink ends at local row 111; keep its bottom at the barrel's rim.
  const flame=flameTexture(scene);
  this.flame=scene.add.image(499,539,flame).setOrigin(.5,112/208);this.emissionRoot.add(this.flame);
  this.flare=scene.add.image(499,539,flame).setOrigin(.5,112/208).setBlendMode('ADD');this.emissionRoot.add(this.flare);
  this.embers=scene.add.graphics();this.smoke=scene.add.graphics();this.emissionRoot.add(this.embers);this.emissionRoot.add(this.smoke);
 }
 update({active=false,heat=0,burning=heat>0,background=.05,reveal=1,motion=true}: {active?: boolean;heat?: number;burning?: boolean;background?: number;reveal?: number;motion?: boolean}={},seconds=0): void{
  if(!this.ready||!this.root)return;
  this.root.setVisible(active);
  this.emissionRoot?.setVisible(active);
  this.nightSky?.update(seconds,active,motion);
  if(this.person.input)this.person.input.enabled=active;
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0,h=Math.max(0,Math.min(1,Number(heat)||0));
  const emission=Math.sqrt(Math.max(0,Math.min(1,reveal)));
  // Native extinction starts smoke immediately while the displayed light fades.
  if(this.wasBurning&&!burning)this.extinguishedAt=t;else if(burning)this.extinguishedAt=null;this.wasBurning=burning;
  // All animation derives from Camp.elapsed, which freezes for both settings.
  const breath=1+Math.sin(t*1.45)*.0025,pulse=1+Math.sin(t*7.3)*.018;
  this.person.setScale(breath);
  this.flame.setVisible(h>0).setAlpha(Math.min(1,h/.75)*pulse*emission).setScale(1+(pulse-1)*.35);
  this.flare.setVisible(h>.75).setAlpha(Math.max(0,(h-.75)/.25)*.16*pulse*emission).setScale(this.flame.scaleX);
  this.tone.clear();const delta=Math.max(0,Math.min(.18,Number(background)||0))-.05;
  if(delta<0)this.tone.fillStyle(0x00040b,-delta/.05*.45).fillRect(extendedLeft,0,extendedWidth,665);
  else if(delta>0)this.tone.fillStyle(0x4babbc,delta/.13*.1).fillRect(extendedLeft,0,extendedWidth,665);
  this.embers.clear();
  for(let i=0;i<Math.floor(h*6);i++){
   const phase=(t*(.37+i*.035)+i*.193)%1;
   mark(this.embers,i%3===0?'+':'.',493+Math.sin(i*4+phase*7)*(8+phase*16),493-phase*76,0xffc778,(1-phase)*(.3+h*.35)*emission);
  }
  this.smoke.clear();const age=this.extinguishedAt===null?Infinity:t-this.extinguishedAt;
  if(age<5.5||h>0&&h<.42)for(let i=0;i<4;i++){
   const phase=(t*.14+i*.23)%1,fade=age<5.5?1-age/5.5:.35;
   mark(this.smoke,i%2?':':'.',493+Math.sin(phase*7)*10,478-phase*100,0xb6dce6,(1-phase)*.3*fade);
  }
 }
 destroy(): void{this.root?.destroy(true);this.root=null;this.emissionRoot?.destroy(true);this.emissionRoot=null;}
}
