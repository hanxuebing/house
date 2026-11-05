import{CATEGORIES,STATES,residentPose,activityText,unit}from'./society.js';
export class ShadowCrowd{
 constructor(scene,{reduced=false,onSelect=()=>{}}={}){this.scene=scene;this.reduced=reduced;this.onSelect=onSelect;this.root=scene.add.container();this.records=new Map();this.seconds=0;}
 static preload(scene){for(const category of CATEGORIES)for(const sheet of ['motion','activity'])scene.load.atlas('crowd-'+category+'-'+sheet,'/survival/assets/crowd/'+category+'-'+sheet+'.png','/survival/assets/crowd/'+category+'-'+sheet+'.json');}
 installAnimations(){for(const category of CATEGORIES)for(const variant of ['a','b'])for(const state of STATES){const sheet=state==='idle'||state==='walk'?'motion':'activity',key='shadow-'+category+'-'+variant+'-'+state;if(this.scene.anims.exists(key))continue;const order=state==='idle'?[0,0,1,1,2,3,3,3]:[0,1,2,3];this.scene.anims.create({key,frames:order.map(i=>({key:'crowd-'+category+'-'+sheet,frame:category+'-'+variant+'-'+state+'-'+i})),frameRate:state==='walk'?6:state==='work'?4:3,repeat:-1});}}
 sync(residents){
  const live=new Set(residents.map(r=>r.id));
  for(const[id,record]of this.records)if(!live.has(id)){record.group.destroy(true);this.records.delete(id);}
  for(const resident of residents){
   if(this.records.has(resident.id))continue;
   const category=resident.category,variant=resident.variant,frame=category+'-'+variant+'-idle-0';
   const group=this.scene.add.container();this.root.add(group);
   const child=category==='boy'||category==='girl';
   // Actual idle ink is only 79–89 of the player's 257 source pixels wide.
   // At 210px it retains at least eight 8px columns, rather than a thin toy.
   const height=resident.id===-1?210:resident.id===0?126:(child?42:category.startsWith('elder')?56:60)*(0.94+unit(resident.id*41)*.12);
   // A short signal return grounds the figure. Source anatomy and animation
   // remain intact; the same camera turns every resident into colored glyphs.
   group.add(this.scene.add.rectangle(0,-1,height*.42,1,0x91ddea,.22));
   // These source people are near-black silhouettes. Multiplying their tint
   // cannot create a readable signal, so only the two focal figures get an
   // alpha-matched cyan body underneath the original additive detail.
   const underlay=resident.id===-1||resident.id===0?this.scene.add.sprite(0,0,'crowd-'+category+'-motion',frame).setOrigin(.5,1).setTint(0xa8eaff).setTintMode(globalThis.Phaser.TintModes.FILL).setAlpha(.4):null;
   if(underlay){underlay.setScale(height/underlay.frame.realHeight);group.add(underlay);}
   const referenceUnderlay=resident.id>0?this.scene.add.sprite(0,0,'crowd-'+category+'-motion',frame).setOrigin(.5,1).setTint(0xa8eaff).setTintMode(globalThis.Phaser.TintModes.FILL).setAlpha(.23).setVisible(false):null;
   if(referenceUnderlay){referenceUnderlay.setScale(height/referenceUnderlay.frame.realHeight);group.add(referenceUnderlay);}
   const tint=resident.id===-1?0xd3f8ff:resident.id===0?0xaee3f2:0x98ccdc,alpha=resident.id===-1?1:resident.id===0?.76:.78;
   const sprite=this.scene.add.sprite(0,0,'crowd-'+category+'-motion',frame).setOrigin(.5,1).setTint(tint).setAlpha(alpha);sprite.setScale(height/sprite.frame.realHeight);group.add(sprite);
   if(underlay)sprite.setBlendMode('ADD');
   const record={resident,group,sprite,underlay,referenceUnderlay,state:null,height};this.records.set(resident.id,record);
   const hover=text=>{const label=document.getElementById('resident-hover');if(label)label.textContent=text;};
   sprite.setInteractive({useHandCursor:resident.id>0}).on('pointerover',()=>hover(resident.id===-1?'我':resident.appearance+' · '+activityText(resident,record.state||'idle'))).on('pointerout',()=>hover('炉边的影子慢慢多了起来。')).on('pointerdown',()=>{if(resident.id>0)this.onSelect(resident);});
  }
  // The roster remains complete. A restrained sample stands for the larger
  // shelter; hidden residents keep their records, identity and simulation pose.
  const slots=new Map(residents.filter(r=>r.id>0).slice(0,8).map((r,i)=>[r.id,i]));
  for(const record of this.records.values()){
   const focal=record.resident.id<=0;record.stageSlot=slots.get(record.resident.id);
   record.group.setVisible(focal||record.stageSlot!==undefined).setAlpha(focal?1:record.stageSlot%3===2?.42:.34);
  }
 }
 update(delta,motion=true,{builderLevel=4,referenceMode=false}={}){
  const moving=motion&&!this.reduced;if(moving)this.seconds+=Math.min(100,Math.max(0,Number(delta)||0))/1000;
  for(const record of this.records.values()){
   const{resident,sprite,group,underlay,referenceUnderlay}=record;
   group.setVisible(resident.id===-1?!referenceMode:resident.id===0||record.stageSlot!==undefined);
   if(resident.id>0){group.setAlpha(referenceMode?(record.stageSlot%3===2?.82:.72):(record.stageSlot%3===2?.42:.34));sprite.setBlendMode(referenceMode?'ADD':'NORMAL');referenceUnderlay.setVisible(referenceMode);}
   if(resident.id===-1&&sprite.input)sprite.input.enabled=!referenceMode;
   let pose;
   if(resident.id===-1)pose={x:334,y:596,state:'idle',flipX:false};
   else if(resident.id===0)pose={x:219,y:567,state:builderLevel>=4?'work':'rest',flipX:true};
   else{
    const original=residentPose(resident,this.seconds,true),u=Math.max(0,Math.min(1,(original.x-55)/845)),v=Math.max(0,Math.min(1,(original.y-525)/97));
    const right=(record.stageSlot??resident.id)%3===2;
    pose={...original,x:right?638+u*267:37+u*207,y:right?539+v*78:493+v*125};
   }
   group.setPosition(pose.x,pose.y);sprite.setFlipX(pose.flipX);
   const next=pose.state,key='shadow-'+resident.category+'-'+resident.variant+'-'+next;
   if(record.state!==next){sprite.play(key);record.state=next;}
   if(moving)sprite.anims.resume();else sprite.anims.pause();
   for(const body of [underlay,referenceUnderlay])if(body){
    // Copy the actual displayed frame instead of running a second animation
    // clock. Texture changes, trimmed frames and stop/reduced states coincide.
    body.setTexture(sprite.texture.key,sprite.frame.name).setPosition(sprite.x,sprite.y).setOrigin(sprite.originX,sprite.originY).setScale(sprite.scaleX,sprite.scaleY).setFlipX(sprite.flipX).setFlipY(sprite.flipY);
    body.anims.pause();
   }
  }
  this.root.sort('y');
 }
 destroy(){this.root.destroy(true);this.records.clear();}
}
