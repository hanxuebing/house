import {quantizedTime} from './ambient-motion.js';
const P=globalThis.Phaser;
const gainOf=value=>Number.isFinite(value)?Math.max(0,Math.min(1.5,value)):1;
const heatOf=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;

/** Camp-only objects. Add after the camp props and before its resident sprites. */
export class SceneDressing{
 constructor(scene,parent,{reduced=false}={}){
  this.scene=scene;this.reduced=!!reduced;this.root=scene.add.container(0,0);
  parent.add(this.root);this.props=[];this.animations=[];this.motionState=null;this.lastFrame=null;this.lastGlow=null;this.lastHeat=null;this.lastMotion=null;
  this.shadows=this.graphic();
  // Existing municipal props now share the courtyard with the improvised home.
  this.prop('street-life','bench',77,626,37);
  this.prop('street-life','rail',437,631,30);
  this.prop('street-life','signal',26,481,97);
  this.prop('street-life','aerial',106,181,63,{shadow:false});
  this.prop('street-life','cabinet',246,451,65);
  this.prop('street-life','repair',785,563,55);
  this.prop('street-life','dock',894,634,25);
  // A small meal corner, stored supplies and bedding read at game scale without
  // covering the fire at x351 or the resident faces above the main walkway.
  this.prop('life','stool-table',151,622,45);
  this.prop('life','mug-kettle',139,584,18,{shadow:false});
  this.prop('life','meal-crate',219,572,28);
  this.animatedProp('planter',257,605,35);
  this.prop('life','bedroll',678,493,25);
  this.prop('life','tool-cart',712,564,48);
  this.prop('life','water-jugs',547,616,29);
  this.prop('life','boots',734,481,17);
  this.radio=this.prop('life','radio',171,584,18,{shadow:false});
  this.prop('life','books',186,626,19);
  this.prop('life','bike',655,633,49);
  this.prop('life','tarp',563,450,22);
  this.prop('life','sacks',229,601,37);
  this.animatedProp('cat',708,505,23);
  this.animatedProp('laundry',174,364,64,{shadow:false});
  this.animatedProp('lantern',241,394,31,{shadow:false});
  this.createGlowTexture();
  this.lanternGlow=this.halo(241,382,75,87,0xffb75c);
  this.serviceGlow=this.halo(786,535,44,53,0x5de0ed);
  this.details=this.graphic();
  this.steam=this.graphic();
  this.update(0,{glow:1,motion:!this.reduced,heat:0});
 }
 graphic(){const graphic=this.scene.add.graphics();this.root.add(graphic);return graphic;}
 prop(texture,frame,x,y,height,{shadow=true,parent=this.root}={}){
  const image=this.scene.add.image(x,y,texture,frame).setOrigin(.5,1);
  image.setScale(height/image.frame.realHeight);parent.add(image);this.props.push(image);
  if(shadow){
   const width=image.displayWidth;
   this.shadows.fillStyle(0x020714,.30).fillRect(x-width*.34,y-3,width*.68,5);
   this.shadows.fillStyle(0x071020,.15).fillRect(x-width*.42,y+2,width*.84,2);
  }
  return image;
 }
 animatedProp(family,x,y,height,{shadow=true}={}){
  const key='life-'+family;
  if(!this.scene.anims.exists(key)){
   const frames=family==='cat'?[0,0,0,0,0,0,1,2,3]:[0,1,2,3];
   this.scene.anims.create({key,frames:frames.map(index=>({key:'life-motion',frame:family+'-'+index})),frameRate:family==='cat'?6:(family==='lantern'?3:2),repeat:-1});
  }
  const sprite=this.scene.add.sprite(x,y,'life-motion',family+'-0').setOrigin(.5,1);
  sprite.setScale(height/sprite.frame.realHeight);this.root.add(sprite);this.props.push(sprite);this.animations.push({sprite,key});
  if(shadow){const width=sprite.displayWidth;this.shadows.fillStyle(0x020714,.30).fillRect(x-width*.34,y-3,width*.68,5);}
  return sprite;
 }
 setMotion(moving){
  if(this.motionState===moving)return;this.motionState=moving;
  for(const{sprite,key}of this.animations){
   if(moving){if(sprite.anims.currentAnim)sprite.anims.resume();else sprite.play(key);}
   else sprite.anims.pause();
  }
 }
 createGlowTexture(){
  if(this.scene.textures.exists('dressing-soft-light'))return;
  const texture=this.scene.textures.createCanvas('dressing-soft-light',128,128),ctx=texture.context;
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const[position,alpha]of [[0,.72],[.18,.29],[.48,.06],[.78,.008],[1,0]])gradient.addColorStop(position,'rgba(255,255,255,'+alpha+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);texture.refresh();
 }
 halo(x,y,width,height,color){
  const image=this.scene.add.image(x,y,'dressing-soft-light').setDisplaySize(width,height).setTint(color).setBlendMode(P.BlendModes.ADD);
  this.root.add(image);return image;
 }
 update(seconds,{glow=1,motion=true,heat=0}={}){
  if(!this.root)return;
  const moving=motion&&!this.reduced,t=quantizedTime(moving?seconds:0,12),frame=Math.floor(t*12),gain=gainOf(glow),warm=heatOf(heat);
  this.setMotion(moving);
  if(frame===this.lastFrame&&gain===this.lastGlow&&warm===this.lastHeat&&moving===this.lastMotion)return;
  this.lastFrame=frame;this.lastGlow=gain;this.lastHeat=warm;this.lastMotion=moving;
  this.lanternGlow.setAlpha(gain*(.15+warm*.035)*(.97+Math.sin(t*.9)*.03));
  this.serviceGlow.setAlpha(gain*(.065+Math.sin(t*.7)*.005));
  this.details.clear();
  // One radio indicator and a few tiny doorstep marks add life without tiny text.
  this.details.fillStyle(0xffc775,.56+Math.sin(t*1.1)*.12).fillRect(173,575,4,1);
  for(let bar=0;bar<3;bar++){const h=1+Math.floor((Math.sin(t*1.3+bar*1.6)*.5+.5)*3);this.details.fillStyle(0xffbf68,.60).fillRect(173+bar*2,580-h,1,h);}
  this.details.fillStyle(0x0c1324,.25).fillRect(664,500,3,1).fillRect(670,503,3,1).fillRect(690,515,4,1);
  this.details.fillStyle(0xc4bda0,.32).fillRect(194,610,3,2).fillRect(202,612,2,1);
  this.steam.clear();
  if(moving)for(const[x,y,phase]of [[136,568,0],[212,553,.47]])for(let plume=0;plume<4;plume++){
   const life=(t*.25+plume*.25+phase)%1,drift=Math.sin(t*.55+plume+phase)*life*3;
   this.steam.fillStyle(0xb8c8cf,(1-life)*.065*(1+warm*.15)).fillRect(Math.round(x+drift-life),Math.round(y-life*22),2+Math.floor(life*2),2);
  }
 }
 destroy(){this.root?.destroy(true);this.root=null;this.props.length=0;this.animations.length=0;}
}
