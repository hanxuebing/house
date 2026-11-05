import {installPixelFilters} from './pixel-filter.js';
import {LightingRig} from './lighting.js';
import {LivingCity} from './ambient-city.js';
import {StreetLife} from './street-life.js';
import {installAsciiFilter} from './ascii-filter.js';
import {patrolPose} from './actor-motion.js';
import {CampFire} from './fire-visual.js';
import {SceneDressing} from './scene-dressing.js';
import {ShipVisual} from './ship-visual.js';
const P=globalThis.Phaser;
export class WorldScene extends P.Scene{
 constructor(){super('sprite-world');this.state=null;this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;this.animated=[];this.actors=[];this.actorSeconds=0;this.visual={ascii:true,cellWidth:8,cellHeight:10,colorMode:0,backgroundDarkness:.65,foregroundClarity:.45,glow:1.05,crt:true,crtStrength:.45,softness:.18,motionBlur:.45,motion:!this.reduced};}
 preload(){
  const sheets={environment:'environment-v07',residents:'residents','residents-idle':'residents-idle-v08',machines:'machines','street-life':'street-life-v07','city-neon':'city-neon-v07',life:'life-v09','life-motion':'life-motion-v09'};
  for(const[key,file]of Object.entries(sheets))this.load.atlas(key,'assets/sprites/'+file+'.png','assets/sprites/'+file+'.json');
  this.load.on('loaderror',()=>{document.getElementById('scene-weather').textContent='素材加载未完成，请刷新。';});
 }
 prop(group,frame,x,y,width,alpha=1){
  let shadow;
  if(!['paving','grate','pipes','rail'].includes(frame)){
   shadow=this.add.graphics().fillStyle(0x030616,.34*alpha).fillRect(x-width*.34,y-4,width*.75,7).fillRect(x-width*.28,y+3,width*.64,3);group.add(shadow);
  }
  const obj=this.add.image(x,y,'environment',frame).setOrigin(.5,1);obj.setScale(width/obj.frame.realWidth).setAlpha(alpha);obj.groundShadow=shadow;group.add(obj);return obj;
 }
 actor(group,type,x,y,height){
  const obj=this.add.sprite(x,y,'residents-idle',`idle-${type}-0`).setOrigin(.5,1);
  const record={obj,type,key:'idle-'+type,mode:'idle',scaleIdle:height/obj.frame.realHeight,scaleWalk:height/this.textures.getFrame('residents',`resident-${type}-0`).realHeight};
  obj.setScale(record.scaleIdle);group.add(obj);this.actors.push(record);this.animated.push(record);if(this.visual.motion)obj.play(record.key);return obj;
 }
 setActorMode(record,mode){
  if(record.mode===mode)return;
  record.mode=mode;record.key=(mode==='walk'?'walk-':'idle-')+record.type;
  record.obj.play(record.key).setScale(mode==='walk'?record.scaleWalk:record.scaleIdle);
  if(!this.visual.motion)record.obj.anims.pause();
 }
 machine(group,name,x,y,height){
  const obj=this.add.sprite(x,y,'machines',name+'-0').setOrigin(.5,1);obj.setScale(height/obj.frame.realHeight);group.add(obj);this.animated.push({obj,key:name});if(this.visual.motion)obj.play(name);return obj;
 }
 create(){
  this.animated=[];this.actors=[];this.actorSeconds=0;
  for(let row=0;row<4;row++)this.anims.create({key:'walk-'+row,frames:[0,1,2,3].map(i=>({key:'residents',frame:`resident-${row}-${i}`})),frameRate:6,repeat:-1});
  for(let row=0;row<4;row++)this.anims.create({key:'idle-'+row,frames:[0,0,0,1,1,1,2,3,3,3,3,3].map(i=>({key:'residents-idle',frame:`idle-${row}-${i}`})),frameRate:6,repeat:-1});
  for(const name of ['fire','drone','beacon','pump'])this.anims.create({key:name,frames:[0,1,2,3].map(i=>({key:'machines',frame:name+'-'+i})),frameRate:name==='fire'?9:5,repeat:-1});
  const sky=this.add.graphics();
  for(let i=0;i<34;i++)sky.fillStyle(P.Display.Color.GetColor(7+Math.floor(i*.25),8+Math.floor(i*.35),24+Math.floor(i*.65)),1).fillRect(0,i*10,960,10);
  this.city=new LivingCity(this,{reduced:this.reduced});
  const floor=this.add.graphics();
  for(let row=0;row<19;row++)floor.fillStyle(row%2===0?0x20293b:0x222b3d,1).fillRect(0,337+row*16,960,16);
  floor.lineStyle(1,0x4d566d,.30);
  for(let y=350;y<640;y+=43)floor.lineBetween(0,y,960,y);
  for(let x=-400;x<1500;x+=100)floor.lineBetween(480+(x-480)*.5,337,x,640);
  floor.lineStyle(2,0x0c1827,.65).lineBetween(0,339,960,339).lineBetween(0,344,960,344);
  floor.lineStyle(1,0x54c4cb,.25).lineBetween(0,341,670,341);
  for(let i=0;i<95;i++){const x=(i*137+29)%953,y=354+(i*47)%279;floor.fillStyle(i%3===0?0x768193:0x080e20,i%3===0?.16:.25).fillRect(x,y,2+i%5,1);}
  const ground=this.add.container();
  for(let i=0;i<8;i++)this.prop(ground,i%3===0?'grate':'paving',70+(i*137)%850,400+(i*61)%220,65+(i%3)*15,.6);
  this.lights=this.add.graphics();
  this.camp=this.add.container();
  this.prop(this.camp,'facade',120,439,285);this.prop(this.camp,'pipes',292,403,135,.75);
  this.prop(this.camp,'crates',160,536,108);this.prop(this.camp,'barrel',60,580,50);this.prop(this.camp,'timber',203,602,118);
  this.hut=this.prop(this.camp,'shelter',658,448,237);
  this.condenser=this.prop(this.camp,'condenser',507,507,95);
  this.bench=this.prop(this.camp,'workbench',815,525,137);
  this.pump=this.machine(this.camp,'pump',520,500,35);
  this.beacon=this.machine(this.camp,'beacon',620,397,157);
  this.brazier=this.prop(this.camp,'brazier',352,500,75);
  this.fire=this.machine(this.camp,'fire',351,452,69);
  this.dressing=new SceneDressing(this,this.camp,{reduced:this.reduced});
  this.mainActor=this.actor(this.camp,0,286,530,85);
  this.resident=this.actor(this.camp,1,591,530,79);
  this.neighbor=this.actor(this.camp,2,754,485,72);
  this.courier=this.actor(this.camp,3,800,607,78);
  this.actors.find(a=>a.obj===this.resident).patrol={from:525,to:635,speed:14,pause:1.3,phase:3};
  this.actors.find(a=>a.obj===this.courier).patrol={from:680,to:865,speed:20,pause:1.1,phase:6};
  this.expeditions={};
  for(const route of ['waterworks','depot','relay']){
   const g=this.add.container();this.expeditions[route]=g;
   if(route==='waterworks'){this.prop(g,'condenser',150,458,153);this.prop(g,'condenser',814,424,126);this.prop(g,'pipes',259,366,155);this.prop(g,'gate',520,471,356);}
   if(route==='depot'){this.prop(g,'facade',142,420,240);this.prop(g,'gate',552,460,325);for(let i=0;i<5;i++)this.prop(g,'crates',112+i*171,545+(i%2)*30,100+(i%2)*20);}
   if(route==='relay'){this.prop(g,'tower',620,437,210);this.prop(g,'beacon',462,497,193);this.prop(g,'pipes',162,445,206);this.prop(g,'crates',784,555,121);}
   this.prop(g,'terminal',746,516,90);this.prop(g,'barrel',866,602,53);this.actor(g,0,299,578,96);
  }
  const droneLayer=this.add.container();
  this.droneEchoes=Array.from({length:3},()=>{const echo=this.add.image(420,188,'machines','drone-0').setOrigin(.5,1).setVisible(false);droneLayer.add(echo);return echo;});
  this.drone=this.machine(droneLayer,'drone',420,188,46);
  this.beam=this.add.graphics();
  this.lighting=new LightingRig(this);
  this.street=new StreetLife(this,{reduced:this.reduced});
  // The sealed hangar is an opaque later world layer, so outdoor street props
  // cannot cut through the ship. The shared history terminal is created later.
  this.expeditions.spaceport=this.add.container().setVisible(false);
  this.shipVisual=new ShipVisual(this,{camp:this.camp,port:this.expeditions.spaceport,reduced:this.reduced});
  const hangar=this.shipVisual.decor;
  this.prop(hangar,'gate',461,424,439,.72);this.prop(hangar,'pipes',105,448,163,.78);
  this.prop(hangar,'crates',126,576,120);this.prop(hangar,'crates',811,584,126);
  this.prop(hangar,'barrel',871,606,43);this.prop(hangar,'terminal',656,540,69);
  this.portActor=this.actor(this.expeditions.spaceport,0,254,578,96);
  this.beaconLight=this.add.image(620,258,'soft-emission').setDisplaySize(112,112).setTint(0x68ffcf).setBlendMode(P.BlendModes.ADD);
  this.beaconBeam=this.add.graphics().setBlendMode(P.BlendModes.ADD);
  this.embers=Array.from({length:24},(_,i)=>({p:this.add.rectangle(352,450,i%3===0?3:2,i%3===0?3:2,0xf6b24b),phase:i*2.17,life:i/24}));
  this.campFire=new CampFire(this,{flame:this.fire,brazier:this.brazier,embers:this.embers,reduced:this.reduced});
  this.rain=this.add.graphics();
  this.shade=this.add.rectangle(480,320,960,640,0x020418,.18);
  this.createHistoryTerminal();
  this.flash=this.add.rectangle(480,320,960,640,0x94f0c9,0);
  this.asciiFx=installAsciiFilter(this);
  this.fx=installPixelFilters(this);this.ready=true;this.setVisual(this.visual);
  const onContextLost=()=>{document.getElementById('render-status').textContent='画面连接中断，请刷新。';};
  this.game.canvas.addEventListener('webglcontextlost',onContextLost);
  this.events.once('shutdown',()=>{this.game.canvas.removeEventListener('webglcontextlost',onContextLost);this.city?.destroy();this.campFire?.destroy();this.dressing?.destroy?.();this.shipVisual?.destroy();this.city=null;this.animated.length=0;this.actors.length=0;this.ready=false;});
  if(this.state)this.sync(this.state,true);
 }
 createHistoryTerminal(){
  // Root's DOM history is anchored at inner screen x690/y100/w250/h230.
  // This opaque foreground console masks rain, props and light beams behind it.
  this.historyGlow=this.add.image(815,216,'soft-emission').setDisplaySize(310,290).setTint(0x36d7dd).setAlpha(.24).setBlendMode(P.BlendModes.ADD);
  const body=this.add.graphics();
  body.fillStyle(0x09121a,1).fillRect(680,86,270,260);
  body.lineStyle(3,0x465761,1).strokeRect(680,86,270,260);
  body.lineStyle(1,0x7a9da6,.8).strokeRect(685,91,260,250);
  body.fillStyle(0x041b24,1).fillRect(690,100,250,230);
  body.lineStyle(1,0x43b7bc,.8).strokeRect(690,100,250,230);
  body.fillStyle(0x1a303a,1).fillRect(716,347,200,19);
  body.fillStyle(0x0b141c,1).fillRect(722,366,188,17);
  body.fillStyle(0x263841,1).fillRect(739,383,10,39).fillRect(884,383,10,39);
  body.lineStyle(3,0x304b52,1).lineBetween(917,349,936,383).lineBetween(936,383,936,423);
  body.fillStyle(0x74f7e5,1).fillRect(927,335,7,3);
  for(let i=0;i<6;i++)body.fillStyle(0x43515b,1).fillRect(699+i*6,336,3,2);
  this.historyBezel=body;
 }
 setVisual(config={}){
  const previous=this.visual;
  this.visual={ascii:typeof config.ascii==='boolean'?config.ascii:previous.ascii,cellWidth:Number.isFinite(config.cellWidth)?Math.max(4,Math.min(16,config.cellWidth)):previous.cellWidth,cellHeight:Number.isFinite(config.cellHeight)?Math.max(6,Math.min(20,config.cellHeight)):previous.cellHeight,colorMode:config.colorMode===0||config.colorMode===1?config.colorMode:previous.colorMode,backgroundDarkness:Number.isFinite(config.backgroundDarkness)?Math.max(0,Math.min(.85,config.backgroundDarkness)):previous.backgroundDarkness,foregroundClarity:Number.isFinite(config.foregroundClarity)?Math.max(0,Math.min(.65,config.foregroundClarity)):previous.foregroundClarity,glow:Number.isFinite(config.glow)?Math.max(0,Math.min(1.5,config.glow)):previous.glow,crt:typeof config.crt==='boolean'?config.crt:previous.crt,crtStrength:Number.isFinite(config.crtStrength)?Math.max(0,Math.min(1,config.crtStrength)):previous.crtStrength,softness:Number.isFinite(config.softness)?Math.max(0,Math.min(.6,config.softness)):previous.softness,motionBlur:Number.isFinite(config.motionBlur)?Math.max(0,Math.min(1,config.motionBlur)):previous.motionBlur,motion:!this.reduced&&(typeof config.motion==='boolean'?config.motion:previous.motion)};
  const v=this.visual;
  document.querySelector('.scene-frame')?.classList.toggle('crt-disabled',!v.crt);
  if(!this.ready)return;
  for(const {obj,key}of this.animated){if(v.motion){if(obj.anims.currentAnim)obj.anims.resume();else obj.play(key);}else obj.anims.pause();}
  if(!v.motion){this.tweens.killTweensOf(this.flash);this.flash.setAlpha(0);}
  if(!v.motion||v.motionBlur===0)this.droneEchoes?.forEach(echo=>echo.setVisible(false));
  if(this.asciiFx){Object.assign(this.asciiFx.ascii,{enabled:v.ascii?1:0,cellWidth:v.cellWidth,cellHeight:v.cellHeight,colorMode:v.colorMode,backgroundDarkness:v.backgroundDarkness,foregroundClarity:v.foregroundClarity});}
  if(this.fx){this.fx.neon.strength=v.glow;this.fx.neon.softness=v.softness;this.fx.neon.crt=v.crt?v.crtStrength:0;document.getElementById('render-status').textContent=(v.ascii?'原色ASCII':'16位像素')+(v.crt?' · CRT磷光':' · 霓虹柔光');}
  else document.getElementById('render-status').textContent='当前设备使用像素画模式';
 }
 sync(s,initial=false){
  this.state=s;if(!this.ready)return;
  const requested=s.ending==='escape'?'spaceport':s.trip?.routeId||'camp';
  const mode=requested==='camp'||this.expeditions[requested]?requested:'camp';
  if(mode!==this.mode){this.mode=mode;this.camp.setVisible(mode==='camp');for(const[id,g]of Object.entries(this.expeditions))g.setVisible(id===mode);if(!initial)this.pulse();}
  const c=s.buildings;this.hut.setVisible(c.hut);this.condenser.setVisible(c.collector);this.pump.setVisible(c.collector);this.bench.setVisible(c.bench);this.beacon.setVisible(c.beacon);
  for(const obj of [this.hut,this.condenser,this.bench])obj.groundShadow?.setVisible(obj.visible);
  this.mainActor.setVisible(s.fire);
  this.resident.setVisible(c.hut&&s.people>=1);
  this.neighbor.setVisible(c.hut&&s.people>=2);
  this.courier.setVisible(c.hut&&s.people>=3);
  this.portActor?.setVisible(s.ending!=='escape');this.shipVisual?.sync(s);
  this.shade.setAlpha(s.fire?0:.18);
 }
 pulse(){if(!this.ready||!this.visual.motion)return;this.flash.setAlpha(.18);this.tweens.add({targets:this.flash,alpha:0,duration:650});}
 update(time,delta){
  if(!this.ready||!this.state)return;
  const t=this.visual.motion?time/1000:0,s=this.state,port=this.mode==='spaceport';
  const renderState=s.ending==='escape'?{...s,trip:{routeId:'spaceport'}}:s,trip=!!renderState.trip;
  if(this.visual.motion){
   this.actorSeconds+=Math.max(0,Math.min(Number.isFinite(delta)?delta:0,100))/1000;
   for(const actor of this.actors){if(!actor.patrol)continue;const pose=patrolPose(this.actorSeconds,actor.patrol);actor.obj.setX(pose.x).setFlipX(pose.flipX);this.setActorMode(actor,pose.moving?'walk':'idle');}
  }
  const blur=this.visual.motion?this.visual.motionBlur:0;
  this.city.update(t,{glow:this.visual.glow,powered:true,motion:this.visual.motion,motionBlur:blur});
  this.street.update(t,{glow:this.visual.glow,motion:this.visual.motion,powered:true});
  this.dressing.update(t,{glow:this.visual.glow,motion:this.visual.motion,heat:s.fire?s.heat/100:0});
  this.campFire.update(renderState,t,{motion:this.visual.motion});
  this.shipVisual?.update(s,t,{motion:this.visual.motion,glow:this.visual.glow,delta});
  this.drone.setVisible(!port).setPosition(420+Math.sin(t*.28)*168,174+Math.sin(t*.9)*8);
  this.droneEchoes.forEach((echo,i)=>{
   const sample=t-(3-i)/3*.18*blur;
   echo.setVisible(!port&&blur>0).setFrame(this.drone.frame.name).setScale(this.drone.scaleX,this.drone.scaleY).setPosition(420+Math.sin(sample*.28)*168,174+Math.sin(sample*.9)*8).setAlpha([.035,.075,.14][i]*Math.sqrt(blur));
  });
  this.beam.clear();if(!port&&this.visual.motion&&Math.sin(t*.6)>.2)this.beam.fillStyle(0x68d7c7,.07).fillTriangle(this.drone.x,this.drone.y,this.drone.x-70,350,this.drone.x+80,350);
  this.lights.clear();
  if(s.fire&&!trip){
   if(s.buildings.bench)this.lights.fillStyle(0x7ee7e0,.4).fillRect(844,456,20,10);
   if(s.buildings.beacon){this.lights.lineStyle(1,0x68eac4,.5);for(let i=0;i<3;i++){const r=(t*23+i*32)%105;this.lights.strokeEllipse(620,251,r*2,r*.55);}}
  }
  this.rain.clear();if(!port)for(let i=0;i<38;i++){const y=(t*52+i*39.7)%650,x=(i*83.3)%960;this.rain.lineStyle(1,0x77aeb5,y<330?.22:.08).lineBetween(x,y,x-2,y+9);}
  // The beacon moved left to keep the physical history console unobstructed.
  const lightState=s.buildings.beacon?{...renderState,buildings:{...s.buildings,beacon:false}}:renderState;
  this.lighting.update(lightState,t,this.drone,this.visual.glow);
  const beaconOn=!trip&&s.buildings.beacon,gain=this.visual.glow;
  this.beaconLight.setVisible(beaconOn).setAlpha(gain*(.5+Math.sin(t*1.5)*.10));
  this.beaconBeam.clear();if(beaconOn){this.beaconBeam.lineStyle(10,0x3fffb8,.035*gain).lineBetween(620,0,620,258);this.beaconBeam.lineStyle(3,0x52ffc6,.12*gain).lineBetween(620,0,620,258);this.beaconBeam.lineStyle(1,0xb6ffe0,.6*gain).lineBetween(620,0,620,258);}
  this.historyGlow.setAlpha(.17+gain*.07);
  if(this.fx)this.fx.neon.time=t;
 }
}
export function createWorld(){const scene=new WorldScene();const game=new P.Game({type:P.AUTO,parent:'scene',width:960,height:640,backgroundColor:'#060919',pixelArt:true,roundPixels:true,scale:{mode:P.Scale.FIT,autoCenter:P.Scale.CENTER_BOTH},scene:[scene],audio:{noAudio:true},banner:false});return{scene,game};}

