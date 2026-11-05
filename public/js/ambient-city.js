import {seededUnit,quantizedTime,loopPosition,flickerAt,windowLevel} from './ambient-motion.js';
const P=globalThis.Phaser;
const CYAN=0x61e8f2,MAGENTA=0xf36aa8,AMBER=0xffba68;
const clampGain=value=>Number.isFinite(value)?Math.max(0,Math.min(1.5,value)):1;
const clampBlur=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):.35;
const TRAFFIC_START=-110,TRAFFIC_END=1070,TRAFFIC_SPAN=TRAFFIC_END-TRAFFIC_START;
const pixel=value=>Math.round(value);
function trafficPose(car,time,reduced=false){
 const x=loopPosition(time,TRAFFIC_START,TRAFFIC_END,car.speed,car.phase,reduced),progress=(x-TRAFFIC_START)/TRAFFIC_SPAN;
 return {x,y:car.y+car.slope*(progress-.5)+Math.sin(time*.43+car.seed)*2};
}

/** Layered 16-bit city scenery. Environment poses update at 12Hz, not the renderer. */
export class LivingCity{
 constructor(scene,{reduced=false}={}){
  this.scene=scene;this.reduced=!!reduced;this.root=scene.add.container(0,0);
  this.lastTime=null;this.lastGlow=null;this.lastPowered=null;this.lastBlur=null;
  this.windows=[];this.traffic=[];this.signs=[];this.halos=[];
  this.createGlowTexture();
  this.createDistantMass();
  this.windowLight=this.graphic();
  this.distantBeams=this.graphic().setBlendMode(P.BlendModes.ADD);
  this.farMist=this.graphic();
  // Traffic planes sit between building planes, so vehicles disappear behind towers.
  this.createTrafficPlane([
   ['aircar-cyan',20,83,31,170,CYAN,3],
   ['aircar-magenta',22,137,-24,620,MAGENTA,-4],
   ['cargo-shuttle',29,185,18,430,AMBER,9]
  ]);
  this.createTowers([
   ['tower-spire',85,332,285,.65,0xa8bacf],
   ['tower-stack',300,332,272,.76,0xb5c4d4],
   ['tower-cylinder',504,332,252,.73,0xb4c6d7],
   ['tower-twin',834,334,279,.72,0xabbfd0]
  ]);
  this.createTrafficPlane([
   ['patrol',30,156,-43,390,CYAN,-25],
   ['aircar-magenta',32,211,35,720,MAGENTA,16],
   ['cargo-shuttle',40,260,-26,120,AMBER,-10]
  ]);
  this.image('skybridge',449,288,233).setAlpha(.80);
  this.createTowers([
   ['tower-pagoda',199,340,250,.92,0xe1d9ed],
   ['tower-crown',380,339,308,1,0xffffff],
   ['tower-bridge',593,340,278,1,0xffffff],
   ['tower-slab',951,340,302,.92,0xcbd8e7]
  ]);
  this.facadeProjection=this.graphic().setBlendMode(P.BlendModes.ADD);
  this.createSigns();
  this.createTrafficPlane([
   ['aircar-cyan',40,242,64,540,CYAN,-12],
   ['aircar-magenta',36,288,-56,260,MAGENTA,8],
   ['cargo-shuttle',50,313,33,835,AMBER,-3],
   ['patrol',33,106,72,110,CYAN,-24]
  ]);
  this.mist=this.graphic();this.steam=this.graphic();
  this.update(0,{glow:1,powered:true});
 }
 graphic(parent=this.root){const g=this.scene.add.graphics();parent.add(g);return g;}
 image(frame,x,y,width,parent=this.root){
  const image=this.scene.add.image(x,y,'city-neon',frame).setOrigin(.5,1);
  image.setScale(width/image.frame.realWidth);parent.add(image);return image;
 }
 createGlowTexture(){
  if(this.scene.textures.exists('city-soft-light'))return;
  const texture=this.scene.textures.createCanvas('city-soft-light',128,128),ctx=texture.context;
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const[position,alpha]of [[0,.72],[.16,.32],[.45,.075],[.76,.012],[1,0]])gradient.addColorStop(position,'rgba(255,255,255,'+alpha+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);texture.refresh();
 }
 halo(x,y,width,height,color,alpha){
  const image=this.scene.add.image(x,y,'city-soft-light').setDisplaySize(width,height).setTint(color).setBlendMode(P.BlendModes.ADD);
  this.root.add(image);this.halos.push({image,alpha});return image;
 }
 createDistantMass(){
  const mass=this.graphic();
  // Quiet silhouettes provide scale behind eight distinct detailed towers.
  for(let i=0;i<15;i++){
   const x=i*70-12,w=40+Math.floor(seededUnit(140+i)*40),h=95+Math.floor(seededUnit(250+i)*175),top=332-h;
   mass.fillStyle(i%3===0?0x192238:0x172936,.92).fillRect(x,top,w,h);
   mass.fillStyle(0x365167,.50).fillRect(x,top,2,h).fillRect(x,top,w,2);
   const roof=i%4===0?10:5;mass.fillStyle(0x27384c,.9).fillRect(x+7,top-roof,9,roof);
   for(let row=0;row<6;row++)for(let col=0;col<3;col++)this.windows.push({x:pixel(x+7+col*(w-16)/3),y:pixel(top+16+row*(h-29)/6),w:3,h:2,seed:1000+i*31+row*3+col,color:i%4===0?AMBER:CYAN});
  }
  // Colored air stays in the distance, rather than blurring readable props.
  this.halo(367,155,360,185,0x456ce1,.10);
  this.halo(595,202,270,200,MAGENTA,.12);
 }
 createTowers(entries){
  for(const[frame,x,y,height,alpha,tint]of entries){
   const image=this.image(frame,x,y,1);
   image.setScale(height/image.frame.realHeight).setAlpha(alpha).setTint(tint);
  }
 }
 createSigns(){
  // Concentrate signs in the visible gap between the foreground facade and log screen.
  const specifications=[
   ['sign-tall',344,227,68,MAGENTA,83],
   ['sign-tall',613,259,88,CYAN,191],
   ['sign-wide',471,134,126,CYAN,271],
   ['sign-wide',542,302,97,AMBER,419]
  ];
  for(const[frame,x,y,size,color,seed]of specifications){
   const sign=frame==='sign-tall'?this.image(frame,x,y,1):this.image(frame,x,y,size);
   if(frame==='sign-tall')sign.setScale(size/sign.frame.realHeight);
   const width=sign.frame.realWidth*sign.scaleX,height=sign.frame.realHeight*sign.scaleY;
   this.halo(x,y-height*.50,width*2.5,height*1.35,color,.21);
   this.signs.push({image:sign,seed});
  }
  const rim=this.graphic().setBlendMode(P.BlendModes.ADD);
  rim.lineStyle(1,CYAN,.62).lineBetween(448,274,500,274);
  rim.lineStyle(3,CYAN,.10).lineBetween(448,275,500,275);
  rim.lineStyle(1,MAGENTA,.66).lineBetween(604,282,645,282);
  rim.lineStyle(3,MAGENTA,.11).lineBetween(604,283,645,283);
 }
 createTrafficPlane(entries){
  const plane=this.scene.add.container(0,0);this.root.add(plane);
  const trails=this.graphic(plane);
  for(const[frame,width,y,speed,phase,color,slope]of entries){
   // Far samples are painted first; the crisp source sprite always covers them.
   // Images share their traffic plane, so the existing tower occlusion is retained.
   const ghosts=[3,2,1].map(step=>({step,sprite:this.image(frame,0,y,width,plane).setOrigin(.5,.5).setFlipX(speed<0).setBlendMode(P.BlendModes.NORMAL).setAlpha(0).setVisible(false)}));
   const sprite=this.image(frame,0,y,width,plane).setOrigin(.5,.5).setFlipX(speed<0);
   this.traffic.push({sprite,ghosts,trails,width,y,speed,phase,color,slope,seed:phase+width});
  }
 }
 update(seconds,{glow=1,powered=true,motionBlur=.35,motion=true}={}){
  if(!this.root)return;
  const moving=motion&&!this.reduced,t=quantizedTime(moving?seconds:0,12),gain=clampGain(glow),on=powered!==false;
  const blur=moving?clampBlur(motionBlur):0;
  if(t===this.lastTime&&gain===this.lastGlow&&on===this.lastPowered&&blur===this.lastBlur)return;
  this.lastTime=t;this.lastGlow=gain;this.lastPowered=on;this.lastBlur=blur;
  this.windowLight.clear();
  for(const w of this.windows){
   const alpha=windowLevel(t,w.seed,this.reduced)*(.43+gain*.16);
   this.windowLight.fillStyle(w.color,alpha).fillRect(w.x,w.y,w.w,w.h);
  }
  for(const{image,alpha}of this.halos)image.setAlpha(alpha*gain*(on?1:.55));
  for(const{image,seed}of this.signs)image.setAlpha((on?.93:.54)*flickerAt(t,seed,this.reduced));
  this.drawProjections(t,gain,on);
  this.drawTraffic(t,gain,blur);
  this.drawMist(t);
  this.drawSteam(t);
 }
 drawProjections(t,gain,powered){
  const level=gain*(powered?1:.3);
  this.distantBeams.clear();
  // Search lights stay behind the detailed skyline; no cone crosses camp faces.
  for(const[sourceX,sourceY,baseX,color,phase]of [[292,322,340,CYAN,.3],[613,326,505,MAGENTA,2.1]]){
   const target=baseX+Math.sin(t*.12+phase)*102;
   this.distantBeams.fillStyle(color,.012*level).fillTriangle(sourceX,sourceY,target-45,19,target+45,19);
   this.distantBeams.fillStyle(color,.016*level).fillTriangle(sourceX,sourceY,target-23,19,target+23,19);
   this.distantBeams.fillStyle(color,.016*level).fillTriangle(sourceX,sourceY,target-8,19,target+8,19);
  }
  this.facadeProjection.clear();
  // Two small ad-projector sweeps are confined to tower faces, not the courtyard.
  for(const[x,y,w,h,color,phase]of [[367,112,29,181,CYAN,0],[574,144,37,150,MAGENTA,1.9]]){
   const scan=y+((t*6+phase*37)%h);
   this.facadeProjection.fillStyle(color,.024*level).fillRect(x,scan,w,4);
   this.facadeProjection.fillStyle(color,.065*level).fillRect(x+2,scan+1,w-4,1);
   for(let row=0;row<4;row++)this.facadeProjection.fillStyle(color,.023*level).fillRect(x+4,y+14+row*35,6+row*3,2);
  }
 }
 drawTraffic(t,gain,blur=0){
  for(const trails of new Set(this.traffic.map(car=>car.trails)))trails.clear();
  for(const car of this.traffic){
   const{x,y}=trafficPose(car,t,this.reduced);
   car.sprite.setPosition(pixel(x),pixel(y));
   for(const ghost of car.ghosts){
    // At default .35 the fastest car's oldest sample is 5.54 logical px behind.
    const age=.22*blur*ghost.step/3,sampleTime=t-age;
    const pose=blur>0&&sampleTime>=0?trafficPose(car,sampleTime):null;
    // A wrapped flight is a teleport, not a path across the whole screen.
    // Discard pre-wrap samples until the short shutter has filled again.
    const visible=!!pose&&Math.abs(pose.x-x)<TRAFFIC_SPAN*.5;
    ghost.sprite.setVisible(visible).setAlpha(visible?blur*[0,.22,.14,.08][ghost.step]:0);
    if(visible)ghost.sprite.setPosition(pixel(pose.x),pixel(pose.y));
   }
   const direction=car.speed>0?1:-1,tailX=x-direction*car.width*.39,tailY=y+1;
   // Short trails read as propulsion, without filling all lanes with luminous lines.
   car.trails.lineStyle(3,car.color,.07*gain).lineBetween(tailX,tailY,tailX-direction*(car.width*.56+6),tailY);
   car.trails.lineStyle(1,car.color,.46*gain).lineBetween(tailX,tailY,tailX-direction*(car.width*.35+4),tailY);
   car.trails.fillStyle(0xd8fbff,.74).fillRect(pixel(tailX)-1,pixel(tailY),2,1);
  }
 }
 drawMist(t){
  this.farMist.clear();this.mist.clear();
  for(let i=0;i<4;i++){
   const x=pixel(loopPosition(t,-310,1100,1.4+i*.25,i*297,this.reduced)),y=126+i*36;
   this.farMist.fillStyle(i%2?0x8b719f:0x6a91b6,.017).fillRect(x,y,236+i*18,5);
   this.farMist.fillStyle(0x667b9c,.010).fillRect(x-21,y+5,271+i*18,4);
  }
  for(let i=0;i<5;i++){
   const x=pixel(loopPosition(t,-290,1070,2.7+i*.5,i*241,this.reduced)),y=296+i*8;
   this.mist.fillStyle(i%2?0x7a6a9e:0x739aa8,.024+(i%2)*.008).fillRect(x,y,205+i*13,4);
   this.mist.fillStyle(0x5a7a96,.016).fillRect(x-17,y+4,235+i*13,3);
  }
 }
 drawSteam(t){
  this.steam.clear();
  for(let vent=0;vent<2;vent++)for(let i=0;i<5;i++){
   const life=((this.reduced?0:t*.061)+i*.19+vent*.12)%1;
   const x=pixel((vent?615:304)+life*15+Math.sin(t*.45+i+vent)*3),y=pixel(328-life*58),w=7+Math.floor(life*12),alpha=(1-life)*.085;
   this.steam.fillStyle(0x9da6c2,alpha).fillRect(x-w*.5,y,w,4);
   this.steam.fillStyle(0x7d9bad,alpha*.5).fillRect(x-w*.5-3,y+4,w+6,3);
  }
 }
 destroy(){
  this.root?.destroy(true);this.root=null;this.windows.length=0;this.traffic.length=0;this.signs.length=0;this.halos.length=0;
 }
}
