import{CATEGORIES,STATES,residentPose,activityText,unit}from'./society.js';
export class ShadowCrowd{
 constructor(scene,{reduced=false,onSelect=()=>{}}={}){this.scene=scene;this.reduced=reduced;this.onSelect=onSelect;this.root=scene.add.container();this.records=new Map();this.seconds=0;}
 static preload(scene){for(const category of CATEGORIES)for(const sheet of ['motion','activity'])scene.load.atlas('crowd-'+category+'-'+sheet,'assets/crowd/'+category+'-'+sheet+'.png','assets/crowd/'+category+'-'+sheet+'.json');}
 installAnimations(){for(const category of CATEGORIES)for(const variant of ['a','b'])for(const state of STATES){const sheet=state==='idle'||state==='walk'?'motion':'activity',key='shadow-'+category+'-'+variant+'-'+state;if(this.scene.anims.exists(key))continue;const order=state==='idle'?[0,0,1,1,2,3,3,3]:[0,1,2,3];this.scene.anims.create({key,frames:order.map(i=>({key:'crowd-'+category+'-'+sheet,frame:category+'-'+variant+'-'+state+'-'+i})),frameRate:state==='walk'?6:state==='work'?4:3,repeat:-1});}}
 sync(residents){
  const live=new Set(residents.map(r=>r.id));
  for(const[id,record]of this.records)if(!live.has(id)){record.group.destroy(true);this.records.delete(id);}
  for(const resident of residents){
   if(this.records.has(resident.id))continue;
   const category=resident.category,variant=resident.variant,frame=category+'-'+variant+'-idle-0';
   const group=this.scene.add.container();this.root.add(group);
   const child=category==='boy'||category==='girl',height=(child?34:category.startsWith('elder')?48:52)*(0.94+unit(resident.id*41)*.12);
   group.add(this.scene.add.rectangle(0,-1,height*.4,4,0x01030a,.45));
   const sprite=this.scene.add.sprite(0,0,'crowd-'+category+'-motion',frame).setOrigin(.5,1);sprite.setScale(height/sprite.frame.realHeight);group.add(sprite);
   const record={resident,group,sprite,state:null,height};this.records.set(resident.id,record);
   sprite.setInteractive({useHandCursor:resident.id>0}).on('pointerover',()=>{document.getElementById('resident-hover').textContent=resident.id===-1?'我':resident.appearance+' · '+activityText(resident,record.state||'idle');}).on('pointerout',()=>{document.getElementById('resident-hover').textContent='灯下的每一个影子，都意味着这里还有人。';}).on('pointerdown',()=>{if(resident.id>0)this.onSelect(resident);});
  }
 }
 update(delta,motion=true){
  const moving=motion&&!this.reduced;if(moving)this.seconds+=Math.min(100,Math.max(0,Number(delta)||0))/1000;
  for(const record of this.records.values()){
   const{resident,sprite,group}=record;
   const pose=resident.id===-1?{x:293,y:530,state:'idle',flipX:false}:resident.id===0?{x:428,y:539,state:'work',flipX:true}:residentPose(resident,this.seconds,true);
   group.setPosition(pose.x,pose.y);sprite.setFlipX(pose.flipX);
   const next=pose.state,key='shadow-'+resident.category+'-'+resident.variant+'-'+next;
   if(record.state!==next){sprite.play(key);record.state=next;}
   if(moving)sprite.anims.resume();else sprite.anims.pause();
  }
  this.root.sort('y');
 }
 destroy(){this.root.destroy(true);this.records.clear();}
}
