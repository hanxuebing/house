import {quantizedTime} from './ambient-motion.js';
const P=globalThis.Phaser;
export class StreetLife{
 constructor(scene,{reduced=false}={}){
  this.scene=scene;this.reduced=reduced;this.lastFrame=-1;
  this.groundShadows=scene.add.graphics();
  const prop=(name,x,y,height)=>{const p=scene.add.image(x,y,'street-life',name).setOrigin(.5,1);p.setScale(height/p.frame.realHeight);if(['lamp-warm','lamp-cyan','vending'].includes(name))this.groundShadows.fillStyle(0x030616,.42).fillRect(x-p.displayWidth*.22,y-3,p.displayWidth*.48,6);return p;};
  this.warmLamp=prop('lamp-warm',435,553,235);
  this.cyanLamp=prop('lamp-cyan',647,554,278);
  this.sign=prop('lightbox',263,346,92);
  this.billboard=prop('billboard',465,356,106);
  this.vent=prop('extractor',218,459,46);
  this.exhaust=prop('exhaust',49,440,68);
  this.cable=prop('cable',297,330,28);
  this.puddle=prop('puddle',451,592,26).setAlpha(.66);
  this.machine=prop('vending',900,590,104);
  const halo=(x,y,w,h,color)=>scene.add.image(x,y,'soft-emission').setDisplaySize(w,h).setTint(color).setBlendMode(P.BlendModes.ADD);
  const warmWidth=this.warmLamp.frame.realWidth*this.warmLamp.scaleX;
  // Light cores measured from v07 PNG colors; retain asset proportions.
  this.warmSource={x:435+(.7668-.5)*warmWidth,y:553-235+.0828*235};
  this.cyanSource={x:647+(.5014-.5)*this.cyanLamp.frame.realWidth*this.cyanLamp.scaleX,y:554-278+.0927*278};
  this.cyanHeads=[{x:647+(.1774-.5)*this.cyanLamp.displayWidth,y:554-278+.0931*278},{x:647+(.8141-.5)*this.cyanLamp.displayWidth,y:554-278+.0923*278}];
  this.steamSource={x:this.exhaust.x+(.8843-.5)*this.exhaust.displayWidth,y:this.exhaust.y-68+.1938*68};
  this.fanSource={x:218+(.4372-.5)*this.vent.displayWidth,y:459-46+.4912*46};
  this.warmHalo=halo(this.warmSource.x,this.warmSource.y,126,122,0xffb65c);
  this.warmPool=halo(this.warmSource.x,550,165,39,0xffb253);
  this.cyanHalo=halo(this.cyanHeads[0].x,this.cyanHeads[0].y,93,94,0x4ce5ef);
  this.cyanHaloRight=halo(this.cyanHeads[1].x,this.cyanHeads[1].y,93,94,0x4ce5ef);
  this.cyanPool=halo(this.cyanSource.x,557,159,31,0x46d7e6);
  this.signHalo=halo(253,297,94,103,0xed698b);
  this.boardHalo=halo(465,298,210,94,0x64dcec);
  this.machineHalo=halo(898,532,75,99,0x64e6da);
  this.projection=scene.add.graphics().setBlendMode(P.BlendModes.ADD);
  this.emission=scene.add.graphics().setBlendMode(P.BlendModes.ADD);
  this.displays=scene.add.graphics();
  this.steam=scene.add.graphics();
 }
 update(seconds,{glow=1,motion=true,powered=true}={}){
  const moving=motion&&!this.reduced,t=quantizedTime(moving?seconds:0,12),frame=Math.floor(t*12);
  const strength=Number.isFinite(glow)?Math.max(0,Math.min(1.5,glow)):1;
  // A worn fixture loses power for two brief intervals in an otherwise long cycle.
  const warmPhase=(t+1.3)%13.7,warm=moving&&(warmPhase>10.8&&warmPhase<10.98||warmPhase>11.2&&warmPhase<11.37)?.36:1;
  const cyanPhase=(t+4.1)%17.1,cyan=moving&&cyanPhase>14.3&&cyanPhase<14.55?.55:.94;
  this.warmHalo.setAlpha(warm*strength*.62);this.warmPool.setAlpha(warm*strength*.46);
  this.cyanHalo.setAlpha(cyan*strength*.44);this.cyanHaloRight.setAlpha(cyan*strength*.44);this.cyanPool.setAlpha(cyan*strength*.39);
  this.signHalo.setAlpha(strength*(.30+Math.sin(t*.9)*.05));
  this.boardHalo.setAlpha(strength*(powered?.30:.15));this.machineHalo.setAlpha(strength*.32);
  if(frame===this.lastFrame&&powered===this.powered&&strength===this.lastStrength)return;this.lastFrame=frame;this.powered=powered;this.lastStrength=strength;
  this.cable.setAngle(Math.sin(t*.45)*.8);
  this.drawProjection(t,strength,powered);
  this.emission.clear();
  this.emission.fillStyle(0xffd589,warm*.88).fillRect(Math.round(this.warmSource.x)-7,Math.round(this.warmSource.y)-1,14,3);
  for(const head of this.cyanHeads)this.emission.fillStyle(0x9cfbff,cyan*.7).fillRect(Math.round(head.x)-9,Math.round(head.y)-1,18,3);
  const r=this.billboard,w=r.frame.realWidth*r.scaleX,h=r.frame.realHeight*r.scaleY;
  // Inset measured from the generated sprite's dark display, not its outer housing.
  const x=Math.round(r.x-w*.5+w*.0727),y=Math.round(r.y-h+h*.17),dw=Math.round(w*.8343),dh=Math.round(h*.5263);
  this.displays.clear().fillStyle(0x041720,1).fillRect(x,y,dw,dh);
  // Three local screen programs: telemetry bars, route map, delivery pulse.
  const mode=Math.floor(t/7)%3;
  this.displays.lineStyle(1,0x27565f,.8).strokeRect(x+2,y+2,dw-4,dh-4);
  if(mode===0){
   for(let i=0;i<7;i++){const v=5+Math.floor((Math.sin(t*.9+i*.8)*.5+.5)*(dh-15));this.displays.fillStyle(i%3===0?0xef9a6c:0x64d9d1,.85).fillRect(x+7+i*(dw-14)/7,y+dh-5-v,Math.max(3,dw/12),v);}
  }else if(mode===1){
   this.displays.lineStyle(2,0x51babb,.9).lineBetween(x+8,y+dh-9,x+dw*.42,y+dh*.4).lineBetween(x+dw*.42,y+dh*.4,x+dw-8,y+10);
   for(let i=0;i<4;i++){const px=x+9+i*(dw-18)/3,py=y+dh-9-i*(dh-18)/3;this.displays.fillStyle(i===Math.floor(t)%4?0xf4c178:0x67d9cc,1).fillRect(px-2,py-2,4,4);}
  }else{
   this.displays.fillStyle(0x3c7989,.7).fillRect(x+7,y+8,dw-14,4);
   const scan=6+(Math.floor(t*8)%(Math.max(1,dh-16)));this.displays.fillStyle(0x8cf6e4,.7).fillRect(x+7,y+scan,dw-14,2);
   this.displays.fillStyle(0xf4bb6a,.8).fillRect(x+dw-14,y+dh-11,5,5);
  }
  const signOn=Math.floor(t*.6)%5!==4;
  this.sign.setAlpha(signOn?1:.72);
  this.displays.fillStyle(0x59d8db,.75).fillRect(888,514,18,3);
  for(let i=0;i<4;i++)this.displays.fillStyle(i===Math.floor(t*1.5)%4?0xf3b16b:0x39696e,.9).fillRect(888+i*5,524,3,3);
  // Pixel reflection shards move at 12fps; no full-plane texture upload.
  for(let i=0;i<6;i++){const shift=Math.sin(t*1.3+i)*3;this.emission.fillStyle(i%2?0x55d7dc:0xe9809e,.10+Math.sin(t*.7+i)*.025).fillRect(this.puddle.x-this.puddle.displayWidth*.38+i*this.puddle.displayWidth*.11+shift,583+(i%3)*3,8+(i%2)*5,2);}
  // Small blocky plumes from the exhaust; they rise without covering the log terminal.
  this.steam.clear();
  for(let i=0;i<9;i++){const life=(t*.17+i/9)%1,px=this.steamSource.x+Math.sin(i*2.1+t*.45)*life*16,py=this.steamSource.y-life*85;this.steam.fillStyle(0xa0bcc1,(1-life)*.10).fillRect(px-5-life*7,py,10+life*14,4+life*5);}
  const fanPhase=Math.floor(t*5)%4;
  this.displays.fillStyle(0x64a9ad,.58);
  const fanX=Math.round(this.fanSource.x),fanY=Math.round(this.fanSource.y);
  if(fanPhase%2)this.displays.fillRect(fanX-4,fanY,9,2).fillRect(fanX,fanY-4,2,10);
  else this.displays.fillRect(fanX-3,fanY-3,3,3).fillRect(fanX+2,fanY+2,3,3);
 }
 drawProjection(t,gain,powered){
  const g=this.projection,level=gain*(powered?1:.35);g.clear();
  // Lightbox spill stays on the left wall, below its sign and away from faces.
  const sweep=Math.sin(t*.22)*5;
  for(let i=0;i<3;i++)g.fillStyle(0xe574a6,.032*level).fillRect(198+sweep+i*3,383+i*9,37-i*5,2);
  // A faint stepped billboard reflection lies in the empty wet patch, not over
  // the resident walkway or the fire. Geometry stays crisp; bloom softens light.
  const phase=(t*5)%16;
  for(let i=0;i<4;i++){
   const y=563+i*5+phase*.15,w=47+i*11,x=455-w*.5+Math.sin(t*.31+i)*2;
   g.fillStyle(i%2?0x56d9e2:0xe77ba4,.033*level).fillRect(x,y,w,2);
  }
 }
}

