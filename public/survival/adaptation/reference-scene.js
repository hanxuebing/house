import{GLYPHS}from'./phosphor-glyphs.js';

const DIRECTORY='/survival/assets/study-live-v1/';
export const REFERENCE_LAYERS=Object.freeze({
 base:{key:'study-live-base',file:'base.png',x:0,y:0,width:967,height:665},
 person:{key:'study-live-person',file:'person.png',x:324,y:400,width:108,height:232},
 stove:{key:'study-live-stove',file:'stove-body.png',x:441,y:427,width:116,height:208},
 flame:{key:'study-live-flame',file:'flame.png',x:441,y:427,width:116,height:208}
});
export const REFERENCE_SCALE=640/665;
export const REFERENCE_OFFSET_X=(960-967*REFERENCE_SCALE)/2;
const glyphs=new Map(GLYPHS);
function mark(graphics,char,x,y,color,alpha){
 graphics.fillStyle(color,alpha);
 for(const[row,bits]of glyphs.get(char).entries())for(const[column,bit]of [...bits].entries())if(bit==='1')graphics.fillRect(Math.round(x)+column,Math.round(y)+row,1,1);
}

// A visual rig only: the approved plate is already ASCII/CRT. Its pixels pass
// through the existing main camera unchanged while native systems keep running.
export class ReferenceScene{
 static preload(scene){for(const layer of Object.values(REFERENCE_LAYERS))scene.load.image(layer.key,DIRECTORY+layer.file);}
 static isAsset(key){return Object.values(REFERENCE_LAYERS).some(layer=>layer.key===key);}
 constructor(scene){
  this.ready=Object.values(REFERENCE_LAYERS).every(layer=>scene.textures.exists(layer.key));this.lastHeat=0;this.extinguishedAt=null;this.root=null;
  if(!this.ready)return;
  this.root=scene.add.container().setPosition(REFERENCE_OFFSET_X,0).setScale(REFERENCE_SCALE).setVisible(false);
  this.base=scene.add.image(0,0,REFERENCE_LAYERS.base.key).setOrigin(0,0);this.root.add(this.base);
  this.tone=scene.add.graphics();this.root.add(this.tone);
  this.person=scene.add.image(378,632,REFERENCE_LAYERS.person.key).setOrigin(.5,1);this.root.add(this.person);
  this.person.setInteractive({useHandCursor:false}).on('pointerover',()=>{const label=globalThis.document?.getElementById('resident-hover');if(label)label.textContent='我';}).on('pointerout',()=>{const label=globalThis.document?.getElementById('resident-hover');if(label)label.textContent='炉边的影子慢慢多了起来。';});
  this.stove=scene.add.image(441,427,REFERENCE_LAYERS.stove.key).setOrigin(0,0);this.root.add(this.stove);
  // Flame ink ends at local row 111; keep its bottom at the barrel's rim.
  this.flame=scene.add.image(499,539,REFERENCE_LAYERS.flame.key).setOrigin(.5,112/208);this.root.add(this.flame);
  this.flare=scene.add.image(499,539,REFERENCE_LAYERS.flame.key).setOrigin(.5,112/208).setBlendMode('ADD');this.root.add(this.flare);
  this.embers=scene.add.graphics();this.smoke=scene.add.graphics();this.root.add(this.embers);this.root.add(this.smoke);
 }
 update({active=false,heat=0,background=.05}={},seconds=0){
  if(!this.ready)return;
  this.root.setVisible(active);
  if(this.person.input)this.person.input.enabled=active;
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0,h=Math.max(0,Math.min(1,Number(heat)||0));
  if(this.lastHeat>0&&h===0)this.extinguishedAt=t;else if(h>0)this.extinguishedAt=null;this.lastHeat=h;
  // All animation derives from Camp.elapsed, which freezes for both settings.
  const breath=1+Math.sin(t*1.45)*.0025,pulse=1+Math.sin(t*7.3)*.018;
  this.person.setScale(breath);
  this.flame.setVisible(h>0).setAlpha(Math.min(1,h/.75)*pulse).setScale(1+(pulse-1)*.35);
  this.flare.setVisible(h>.75).setAlpha(Math.max(0,(h-.75)/.25)*.16*pulse).setScale(this.flame.scaleX);
  this.tone.clear();const delta=Math.max(0,Math.min(.18,Number(background)||0))-.05;
  if(delta<0)this.tone.fillStyle(0x00040b,-delta/.05*.45).fillRect(0,0,967,665);
  else if(delta>0)this.tone.fillStyle(0x4babbc,delta/.13*.1).fillRect(0,0,967,665);
  this.embers.clear();
  for(let i=0;i<Math.floor(h*6);i++){
   const phase=(t*(.37+i*.035)+i*.193)%1;
   mark(this.embers,i%3===0?'+':'.',493+Math.sin(i*4+phase*7)*(8+phase*16),493-phase*76,0xffc778,(1-phase)*(.3+h*.35));
  }
  this.smoke.clear();const age=this.extinguishedAt===null?Infinity:t-this.extinguishedAt;
  if(age<5.5||h>0&&h<.42)for(let i=0;i<4;i++){
   const phase=(t*.14+i*.23)%1,fade=age<5.5?1-age/5.5:.35;
   mark(this.smoke,i%2?':':'.',493+Math.sin(phase*7)*10,478-phase*100,0xb6dce6,(1-phase)*.3*fade);
  }
 }
 destroy(){this.root?.destroy(true);this.root=null;}
}
