import{LivingCity}from'../../js/ambient-city.js';
import{installAsciiFilter}from'../../js/ascii-filter.js';
import{installPixelFilters}from'../../js/pixel-filter.js';
import{ShadowCrowd}from'./crowd.js';
const P=globalThis.Phaser;
export function createCamp({snapshot,onSelect=()=>{},onError=console.error,parent='port-scene'}){
 class Camp extends P.Scene{
  constructor(){super('AnonymousCamp');this.elapsed=0;this.lastSignature='';}
  preload(){
   for(const[key,name]of [['city-neon','city-neon-v07'],['environment','environment-v07'],['street-life','street-life-v07'],['machines','machines']])this.load.atlas(key,'/assets/sprites/'+name+'.png','/assets/sprites/'+name+'.json');
   ShadowCrowd.preload(this);
   this.load.on('loaderror',file=>onError(new Error('Missing scene asset: '+file.key)));
  }
  prop(texture,frame,x,y,height){const sprite=this.add.image(x,y,texture,frame).setOrigin(.5,1);sprite.setScale(height/sprite.frame.realHeight);return sprite;}
  halo(x,y,w,h,color,alpha){return this.add.image(x,y,'city-soft-light').setDisplaySize(w,h).setTint(color).setAlpha(alpha).setBlendMode(P.BlendModes.ADD);}
  create(){
   this.add.rectangle(480,320,960,640,0x0d172a);
   this.city=new LivingCity(this,{reduced:snapshot().options.reduced});
   const ground=this.add.graphics();
   ground.fillStyle(0x243442).fillRect(0,337,960,303);
   ground.fillStyle(0x41515b).fillRect(0,505,960,135);
   ground.lineStyle(1,0x58666d,.32);
   for(let y=512;y<640;y+=24)ground.lineBetween(0,y,960,y);
   for(let x=-80;x<1100;x+=80)ground.lineBetween(x,505,x-100,640);
   ground.fillStyle(0x121d2a).fillRect(0,345,960,14);
   ground.fillStyle(0x77b7c1,.26).fillRect(0,359,960,2);
   this.prop('environment','facade',142,503,158);
   this.prop('environment','shelter',388,503,127);
   this.prop('environment','facade',650,503,151);
   this.homes=[];
   for(let i=0;i<5;i++)this.homes.push(this.prop('environment','shelter',87+i*181,435,74).setVisible(false));
   this.prop('environment','workbench',484,537,68);
   this.prop('street-life','repair',593,541,76);
   this.prop('environment','terminal',790,531,85);
   this.prop('environment','crates',150,540,45);
   this.prop('street-life','bench',112,622,39);
   this.prop('street-life','bench',842,625,36);
   this.prop('street-life','vending',882,529,79);
   for(const[x,y]of [[34,546],[690,536],[930,619]]){
    this.halo(x,y-50,200,160,0x75c2d0,.24);this.halo(x,y+8,170,55,0x83b3bc,.23);
    this.prop('street-life','lamp-cyan',x,y,147);
   }
   this.prop('street-life','lightbox',638,438,57);
   this.prop('street-life','billboard',218,421,75);
   this.prop('environment','brazier',331,546,46);
   this.fireHalo=this.halo(332,527,245,190,0xff8e38,.2);
   this.groundHalo=this.halo(332,545,260,76,0xffbd69,.26);
   this.fire=this.add.sprite(332,537,'machines','fire-0').setOrigin(.5,1);
   if(!this.anims.exists('port-flame'))this.anims.create({key:'port-flame',frames:[0,1,2,3].map(i=>({key:'machines',frame:'fire-'+i})),frameRate:8,repeat:-1});
   this.fire.play('port-flame');this.smoke=this.add.graphics();
   this.ascii=installAsciiFilter(this)?.ascii;this.crt=installPixelFilters(this)?.neon;
   this.crowd=new ShadowCrowd(this,{reduced:snapshot().options.reduced,onSelect});this.crowd.installAnimations();
   // People retain crisp silhouettes; only the environment passes through ASCII.
   this.cameras.main.ignore(this.crowd.root);
   this.peopleCamera=this.cameras.add(0,0,960,640,false,'people');
   this.peopleCamera.ignore(this.children.list.filter(node=>node!==this.crowd.root));
   this.events.once('shutdown',()=>{this.crowd.destroy();this.city.destroy();});
   this.update(0,0);
  }
  update(time,delta){
   if(!this.crowd)return;
   const state=snapshot(),motion=state.options.motion&&!state.options.reduced;
   if(motion)this.elapsed+=Math.min(100,Math.max(0,Number(delta)||0));
   const seconds=this.elapsed/1000,heat=Math.max(0,Math.min(4,Number(state.fire)||0))/4;
   this.city.reduced=state.options.reduced;this.city.update(seconds,{glow:1,powered:true,motionBlur:motion?.35:0,motion:true});
   if(this.ascii){this.ascii.enabled=state.options.ascii?1:0;this.ascii.cellWidth=8;this.ascii.cellHeight=10;this.ascii.backgroundDarkness=state.options.background;this.ascii.foregroundClarity=.6;}
   if(this.crt){this.crt.time=seconds;this.crt.crt=.35;this.crt.softness=.1;this.crt.strength=.9;}
   const pulse=motion?1+Math.sin(seconds*7.3)*.06:1;
   this.fire.setVisible(heat>0).setScale((12+heat*58)/this.fire.frame.realHeight*pulse);
   this.fireHalo.setAlpha(heat*(.28+heat*.20)*pulse).setDisplaySize(135+heat*160,100+heat*140);
   this.groundHalo.setAlpha(heat*.3);
   if(motion)this.fire.anims.resume();else this.fire.anims.pause();
   this.smoke.clear();
   if(heat<.4)for(let i=0;i<5;i++){const phase=(seconds*.18+i*.18)%1;this.smoke.fillStyle(0xa1b0bd,(1-phase)*.13).fillRect(329+Math.sin(phase*7)*8,513-phase*62,5+phase*12,4);}
   this.homes.forEach((home,i)=>home.setVisible((state.population||0)>i*12));
   const signature=[state.population,state.builder>=0,state.away,state.roster.map(r=>r.id).join(',')].join('|');
   if(signature!==this.lastSignature){
    const residents=state.roster.slice();
    if(!state.away)residents.push({id:-1,category:'adult-male',variant:'b',appearance:'我'});
    if(state.builder>=0)residents.push({id:0,category:'adult-female',variant:'a',appearance:'袖口磨损、留着低马尾的女人'});
    this.crowd.sync(residents);this.lastSignature=signature;
   }
   this.crowd.reduced=state.options.reduced;this.crowd.update(delta,motion);
  }
 }
 return new P.Game({type:P.AUTO,parent,width:960,height:640,backgroundColor:'#101b29',pixelArt:true,antialias:false,roundPixels:true,transparent:false,fps:{target:30},scale:{mode:P.Scale.FIT,autoCenter:P.Scale.CENTER_BOTH},scene:Camp,audio:{noAudio:true}});
}
