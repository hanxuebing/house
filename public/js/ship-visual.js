const P=globalThis.Phaser;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const smooth=(start,end,value)=>{const p=clamp((value-start)/(end-start),0,1);return p*p*(3-2*p);};
const mix=(a,b,t)=>a+(b-a)*t;
export const LAUNCH_SECONDS=9;

// A disposable visual pose, never a repair, discovery or ending progression.
export function launchPose(seconds){
 const time=Number.isFinite(seconds)?clamp(seconds,0,LAUNCH_SECONDS):0;
 const lift=smooth(1.2,3.2,time),boost=smooth(3.2,7,time),orbit=smooth(6.5,9,time);
 return {x:mix(462+36*boost,480,orbit),y:mix(464-50*lift-360*boost,208,orbit),
  scale:mix(1.2-.72*boost,.68,orbit),angle:mix(-12*lift-58*boost,-18,orbit),orbit,
  power:time<7?.12+.85*smooth(.1,1.8,time):mix(.35,.07,orbit)};
}

export function shipVisualState(state){
 const source=state?.ship,repairs=source?.repairs;
 return {found:source?.found===true,escape:state?.ending==='escape',
  hull:repairs?.hull===true,drive:repairs?.drive===true,navigation:repairs?.navigation===true};
}

export function shipRevealed(state){
 const ship=shipVisualState(state);
 const trip=state?.trip;
 const inHangar=trip?.routeId==='spaceport'&&Number.isFinite(trip.step)&&(trip.step>=3||trip.step===2&&state.pending!=null);
 return ship.found||ship.escape||inHangar;
}

/** Pixel transport, sealed hangar and a small camp repair-status display. */
export class ShipVisual{
 constructor(scene,{camp,port,reduced=false}){
  this.scene=scene;this.reduced=!!reduced;this.launchElapsed=0;this.wasEscaping=false;this.revealElapsed=0;
  this.portRoot=scene.add.container(0,0);port.add(this.portRoot);
  this.hangar=this.graphic(this.portRoot);this.drawHangar();
  this.decor=scene.add.container(0,0);this.portRoot.add(this.decor);
  this.padShadow=this.graphic(this.portRoot).fillStyle(0x020713,.40).fillRect(337,529,246,8).fillStyle(0x020713,.18).fillRect(355,537,214,3);
  this.orbit=this.graphic(this.portRoot);this.drawOrbit();this.orbit.setAlpha(0);
  this.trajectory=this.graphic(this.portRoot).setBlendMode(P.BlendModes.ADD);
  this.craft=scene.add.container(462,464).setVisible(false);this.portRoot.add(this.craft);
  this.engines=this.graphic(this.craft).setBlendMode(P.BlendModes.ADD);
  this.createShipTexture();
  this.ship=scene.add.image(0,0,'old-transport-v1').setOrigin(.5,.5);this.craft.add(this.ship);
  this.details=this.graphic(this.craft);
  this.hangarLights=this.graphic(this.portRoot);
  this.consoleRoot=scene.add.container(133,232);camp.add(this.consoleRoot);
  this.consoleBody=this.graphic(this.consoleRoot).fillStyle(0x152332,1).fillRect(0,0,92,56).lineStyle(2,0x627a88,1).strokeRect(1,1,90,54).fillStyle(0x061a27,1).fillRect(6,6,80,44);
  this.consoleInk=this.graphic(this.consoleRoot);this.consoleRoot.setVisible(false);
 }
 graphic(parent){const graphic=this.scene.add.graphics();parent.add(graphic);return graphic;}
 createShipTexture(){
  if(this.scene.textures.exists('old-transport-v1'))return;
  const texture=this.scene.textures.createCanvas('old-transport-v1',256,128),ctx=texture.context;
  const rect=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  // Integer rectangles keep the silhouette, wing steps and metal clusters pixel crisp.
  for(const[color,x,y,w,h]of [
   ['#172335',38,54,183,43],['#172335',217,60,23,31],['#172335',239,69,11,15],
   ['#34465b',47,53,174,37],['#607486',62,44,143,18],['#8a9aa2',70,43,128,4],
   ['#3a5268',215,58,18,27],['#536b7c',231,66,9,18],['#7f929b',239,72,6,5],
   ['#24394e',59,90,160,11],['#172a3d',71,100,133,5],
   ['#233548',84,22,44,28],['#627487',91,22,32,7],['#435c70',78,34,68,18],
   ['#8d9ca3',85,34,47,4],['#263c50',92,91,79,16],['#607385',102,103,48,8],['#26384c',111,111,31,5],
   ['#23364c',24,49,43,24],['#617a8a',29,48,31,6],['#304b61',19,79,48,23],['#718594',24,78,35,5],
   ['#101c2c',16,54,12,14],['#101c2c',12,85,13,13],['#b37542',18,57,6,8],['#b37542',14,88,7,6],
   ['#41586a',83,53,77,30],['#8e9da3',87,50,68,5],['#a8adb0',88,57,62,2],
   ['#233b4d',95,64,47,16],['#758995',99,66,39,10],
   ['#162c40',172,47,39,18],['#395e73',177,48,12,11],['#3f7080',193,48,15,13],
   ['#9fb6b7',179,45,26,2],['#e0bd75',71,84,14,3],['#e0bd75',164,77,19,2],
   ['#9c693d',105,76,20,5],['#16283b',111,74,11,2],
   ['#1c2c40',75,102,7,14],['#85949a',72,114,17,4],['#1c2c40',190,100,6,11],['#85949a',184,110,17,4]
  ])rect(color,x,y,w,h);
  for(let i=0;i<9;i++)rect(i%2?'#afbac0':'#24384b',65+i*16,71+(i%3)*7,3,1);
  for(let i=0;i<3;i++){rect('#d6a65f',51+i*7,84,3,5);rect('#223449',53+i*7,84,2,2);}
  texture.refresh();
 }
 drawHangar(){
  const g=this.hangar;g.fillStyle(0x07101e,1).fillRect(0,0,960,640);
  for(let x=0;x<960;x+=64){g.fillStyle(x%128?0x142338:0x17283c,1).fillRect(x,65,61,290);g.lineStyle(1,0x365064,.35).lineBetween(x,65,x,355);}
  g.fillStyle(0x030b16,1).fillRect(192,82,473,254);
  for(let i=0;i<38;i++)g.fillStyle(i%4?0x738da9:0x9cc6cf,.35).fillRect(207+(i*83)%438,96+(i*41)%206,i%5===0?2:1,1);
  g.fillStyle(0x1d3048,1).fillRect(0,337,960,303);
  for(let y=349;y<640;y+=36)g.lineStyle(1,0x547185,.26).lineBetween(0,y,960,y);
  for(let x=-300;x<1300;x+=120)g.lineBetween(466+(x-466)*.35,337,x,640);
  for(const x of [151,655]){g.fillStyle(0x34465a,1).fillRect(x,76,22,412);g.fillStyle(0x627789,.65).fillRect(x,76,3,412);g.fillStyle(0x111f32,1).fillRect(x+8,94,8,368);}
  for(let i=0;i<12;i++){g.fillStyle(i%2?0xb58b4c:0x182b3f,.75).fillRect(298+i*26,542,25,5);g.fillStyle(i%2?0x182b3f:0xb58b4c,.75).fillRect(298+i*26,551,25,5);}
  g.lineStyle(2,0x3b7180,.7).lineBetween(314,395,610,395).lineBetween(314,397,314,520).lineBetween(610,397,610,520);
  g.fillStyle(0x5c8493,.28).fillRect(314,520,296,2);
 }
 drawOrbit(){
  const g=this.orbit;g.fillStyle(0x030815,1).fillRect(0,0,960,640);
  for(let i=0;i<95;i++)g.fillStyle(i%4?0xa2b9c9:0x6ec6cd,.25+(i%3)*.15).fillRect((i*137+31)%958,(i*71+17)%630,i%13===0?2:1,1);
  for(let y=248;y<640;y+=8){
   const half=Math.sqrt(Math.max(0,560**2-(y-800)**2));
   g.fillStyle(y<288?0x2b8296:y<336?0x1c5b78:0x15344f,1).fillRect(Math.round(480-half),y,Math.round(half*2),8);
   if(y<280)g.fillStyle(0x83e1e4,.55).fillRect(Math.round(480-half),y,Math.round(half*2),2);
   if(y>304&&y%24===0)g.fillStyle(0x567a8e,.16).fillRect(480-half*.64,y,half*.75,3);
  }
 }
 sync(state){
  const ship=shipVisualState(state);this.consoleRoot.setVisible(ship.found);
  return ship;
 }
 update(state,seconds,{motion=true,glow=1,delta=0}={}){
  const ship=this.sync(state),moving=motion&&!this.reduced,gain=Number.isFinite(glow)?clamp(glow,0,1.5):1;
  const revealed=shipRevealed(state),dt=(Number.isFinite(delta)?clamp(delta,0,100):0)/1000;
  if(!revealed)this.revealElapsed=0;
  else if(ship.found||ship.escape||!moving)this.revealElapsed=.8;
  else this.revealElapsed=Math.min(.8,this.revealElapsed+dt);
  const reveal=smooth(0,.8,this.revealElapsed);
  if(ship.escape&&!this.wasEscaping)this.launchElapsed=moving?0:LAUNCH_SECONDS;
  if(!ship.escape)this.launchElapsed=0;
  else if(moving)this.launchElapsed=Math.min(LAUNCH_SECONDS,this.launchElapsed+dt);
  this.wasEscaping=ship.escape;
  const pose=ship.escape?launchPose(this.launchElapsed):launchPose(0),time=moving&&Number.isFinite(seconds)?seconds:0;
  this.craft.setVisible(revealed).setAlpha(reveal).setPosition(pose.x,pose.y).setScale(pose.scale).setAngle(pose.angle);
  this.padShadow.setAlpha(reveal*(ship.escape?1-smooth(1.2,3.3,this.launchElapsed):1));
  this.orbit.setAlpha(ship.escape?pose.orbit:0);
  this.drawEngines(ship.escape?pose.power:(ship.drive ? .14 : 0),moving?this.launchElapsed:0,gain);
  this.drawRepairs(ship,gain);this.drawConsole(ship,time);
  this.hangarLights.clear().setAlpha(ship.escape?1-pose.orbit:1);
  if(reveal<1){
   // Early encounters remain outside a sealed bay. The third pending encounter reveals
   // the ship; returning with its location makes that discovery persistent.
   const alpha=1-reveal,g=this.hangarLights;
   g.fillStyle(0x172c40,alpha).fillRect(306,353,315,181);
   for(let x=308;x<620;x+=31)g.fillStyle(0x344c60,alpha*.8).fillRect(x,355,2,176);
   g.lineStyle(2,0x718491,alpha).strokeRect(306,353,315,181);
   for(let i=0;i<10;i++)g.fillStyle(i%2?0x22364a:0xbe955d,alpha).fillRect(309+i*31,515,29,6);
  }
  for(const x of [171,644])this.hangarLights.fillStyle(0x63d9df,(.62+Math.sin(time*.8)*.025)*gain).fillRect(x,166,3,61);
  this.trajectory.clear();
  if(ship.escape&&moving&&this.launchElapsed>2&&pose.orbit<.8){
   const previous=launchPose(this.launchElapsed-.45),alpha=(1-pose.orbit)*gain;
   this.trajectory.lineStyle(5,0x5bd7e5,.035*alpha).lineBetween(previous.x,previous.y,pose.x,pose.y);
   this.trajectory.lineStyle(1,0xa1f1eb,.16*alpha).lineBetween(previous.x,previous.y,pose.x,pose.y);
  }
 }
 drawEngines(power,time,gain){
  const g=this.engines;g.clear();if(power<=0)return;
  const length=6+power*(18+Math.sin(time*29)*2);
  for(const y of [-6,25]){
   g.fillStyle(0x45b3dc,.18*gain).fillRect(-113-length,y-5,length+6,14);
   g.fillStyle(0x78e8e8,.48*gain).fillRect(-113-length*.72,y-2,length*.72+6,7);
   g.fillStyle(0xf9d48b,.9*gain).fillRect(-114-length*.32,y,length*.32+6,3);
  }
 }
 drawRepairs(ship,gain){
  const g=this.details;g.clear();
  if(ship.hull){g.fillStyle(0x8195a0,1).fillRect(-28,5,33,10);g.lineStyle(1,0xacc0c2,.8).lineBetween(-25,7,1,7);}
  if(ship.navigation){g.fillStyle(0x63e5e8,.72*gain).fillRect(49,-14,11,7).fillRect(65,-14,13,9);}
  if(ship.drive){g.fillStyle(0x66e8da,.8*gain).fillRect(-110,-9,4,7).fillRect(-114,25,5,5);}
 }
 drawConsole(ship,time){
  const g=this.consoleInk;g.clear();if(!ship.found)return;
  g.lineStyle(1,0x66bdc8,.83).lineBetween(17,24,70,24).lineBetween(70,24,77,29).lineBetween(77,29,16,32).lineBetween(16,32,17,24);
  g.lineBetween(33,24,42,13).lineBetween(42,13,49,24).lineBetween(39,32,45,39).lineBetween(45,39,55,32);
  for(const[index,ready]of [ship.hull,ship.drive,ship.navigation].entries())g.fillStyle(ready?0x75e7c7:0x8a5c51,1).fillRect(19+index*23,44,6,3);
  if(ship.navigation)g.fillStyle(0x91eeed,.65).fillRect(10+(Math.floor(time*4)%69),9,3,1);
 }
 destroy(){this.portRoot?.destroy(true);this.consoleRoot?.destroy(true);this.portRoot=null;this.consoleRoot=null;}
}
