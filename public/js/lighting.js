// Runtime light textures, independent of the sprite artwork. No baked background lighting.
import {resolveFireVisual} from './fire-visual.js';
const P=globalThis.Phaser;
export class LightingRig{
 constructor(scene){
  this.scene=scene;
  if(!scene.textures.exists('soft-emission')){
   const texture=scene.textures.createCanvas('soft-emission',256,256),ctx=texture.context;
   const g=ctx.createRadialGradient(128,128,0,128,128,128);
   for(const[p,a]of [[0,.9],[.09,.65],[.23,.31],[.45,.11],[.72,.025],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+a+')');
   ctx.fillStyle=g;ctx.fillRect(0,0,256,256);texture.refresh();
  }
  const light=(x,y,w,h,color)=>scene.add.image(x,y,'soft-emission').setDisplaySize(w,h).setTint(color).setBlendMode(P.BlendModes.ADD);
  this.fireHalo=light(351,430,265,240,0xff9e32);
  this.fireCore=light(351,430,84,92,0xffc86a);
  this.firePool=light(351,500,350,92,0xff9f32);
  this.wallReflection=light(269,457,82,128,0xffac51);
  this.hutDoor=light(670,415,135,135,0xffb14c);
  this.screen=light(854,462,94,78,0x59e6f3);
  this.condenser=light(528,470,78,110,0x42dcd8);
  this.beacon=light(855,258,135,135,0x68ffcf);
  this.drone=light(648,154,92,92,0x5be8ec);
  this.station=light(520,245,330,74,0x45e3ec);
  this.laser=light(480,360,105,105,0xff4b72);
  this.beams=scene.add.graphics().setBlendMode(P.BlendModes.ADD);
 }
 update(s,t,drone,gain=1){
  gain=Math.max(0,Math.min(1.5,Number(gain)||0));
  const camp=!s.trip,heat=resolveFireVisual(s.fire?s.heat:0),fire=camp&&heat.burning;
  const intensity=heat.intensity,radius=heat.radius,pulse=1+Math.sin(t*5.3)*(.025+.035*intensity);
  this.fireHalo.setVisible(fire).setDisplaySize(265*radius,240*radius).setAlpha(gain*.88*intensity*pulse);
  this.fireCore.setVisible(fire).setDisplaySize(84*(.5+.85*heat.level),92*(.5+.85*heat.level)).setAlpha(gain*.95*intensity*pulse);
  this.firePool.setVisible(fire).setDisplaySize(350*radius,92*(.5+.5*intensity)).setAlpha(gain*.72*intensity*pulse);
  this.wallReflection.setVisible(fire).setDisplaySize(82*radius,128*(.7+.3*intensity)).setAlpha(gain*.23*intensity);
  this.hutDoor.setVisible(camp&&s.buildings.hut).setAlpha(gain*.48);
  this.screen.setVisible(camp&&s.buildings.bench).setAlpha(gain*(.64+Math.sin(t*2)*.05));
  this.condenser.setVisible(camp&&s.buildings.collector).setAlpha(gain*.48);
  this.beacon.setVisible(camp&&s.buildings.beacon).setAlpha(gain*(.6+Math.sin(t*1.5)*.12));
  this.drone.setPosition(drone.x,drone.y-20).setAlpha(gain*.54);
  this.station.setVisible(!!s.trip&&s.trip.routeId!=='relay').setAlpha(gain*.51);
  this.beams.clear();
  const star=(x,y,color,size=35)=>{
   this.beams.lineStyle(5,color,.05*gain).lineBetween(x-size,y,x+size,y);
   this.beams.lineStyle(2,color,.24*gain).lineBetween(x-size,y,x+size,y);
   this.beams.lineStyle(1,0xd7fff3,.85*gain).lineBetween(x-size*.45,y,x+size*.45,y);
   this.beams.lineStyle(1,color,.32*gain).lineBetween(x,y-size*.28,x,y+size*.28);
  };
  star(drone.x,drone.y-20,0x65eaf2,29);
  if(camp&&s.buildings.bench)star(854,462,0x62dff3,31);
  if(camp&&s.buildings.beacon){
   const x=855,y=258;
   this.beams.lineStyle(16,0x3fffb8,.035*gain).lineBetween(x,0,x,y);
   this.beams.lineStyle(5,0x52ffc6,.10*gain).lineBetween(x,0,x,y);
   this.beams.lineStyle(1,0xb6ffe0,.65*gain).lineBetween(x,0,x,y);
   star(x,y,0x68ffcf,56);
  }
  if(s.trip){
   const y=340+Math.sin(t*.65)*72,x=400+(Math.sin(t*.75)*.5+.5)*230;
   this.beams.lineStyle(17,0xff315c,.04*gain).lineBetween(398,y,650,y);
   this.beams.lineStyle(6,0xff4669,.15*gain).lineBetween(398,y,650,y);
   this.beams.lineStyle(2,0xff8ca7,.75*gain).lineBetween(398,y,650,y);
   this.beams.lineStyle(1,0xffe0e8,.9*gain).lineBetween(398,y,650,y);
   this.laser.setVisible(true).setPosition(x,y).setAlpha(gain*.64);star(x,y,0xff6387,39);
  }else this.laser.setVisible(false);
 }
}

