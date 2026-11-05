import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campVisualState,advanceSceneClock,ambientFrame} from '../../public/survival/adaptation/scene-state.js';
import {ShadowCrowd} from '../../public/survival/adaptation/crowd.js';
import {PHOSPHOR_DEFAULTS} from '../../public/survival/adaptation/phosphor-ascii.js';
import {GLYPH_RAMP,glyphDensityIndex} from '../../public/survival/adaptation/phosphor-glyphs.js';
import {ReferenceScene,REFERENCE_LAYERS,REFERENCE_SCALE,REFERENCE_OFFSET_X} from '../../public/survival/adaptation/reference-scene.js';

globalThis.Phaser={TintModes:{FILL:1}};

const clone=value=>JSON.parse(JSON.stringify(value));
const residents=[{id:1,category:'adult-male',variant:'a',appearance:'戴着旧帽子的人'},{id:2,category:'girl',variant:'b',appearance:'穿着旧外套的女孩'}];
function node(type='node'){
 const value={type,visible:true,alpha:1,x:0,y:0,scaleX:1,scaleY:1,frame:{realHeight:100},children:[],commands:[],anims:{resume(){this.paused=false;},pause(){this.paused=true;}}};
 const methods={
  setVisible(v){this.visible=v;return this;},setAlpha(v){this.alpha=v;return this;},setOrigin(x,y=x){this.originX=x;this.originY=y;return this;},setTint(v){this.tint=v;return this;},setTintMode(v){this.tintMode=v;return this;},setBlendMode(v){this.blendMode=v;return this;},setDisplaySize(w,h){this.width=w;this.height=h;return this;},
  setScale(x,y=x){this.scaleX=x;this.scaleY=y;return this;},setPosition(x,y){this.x=x;this.y=y;return this;},setFlipX(v){this.flipX=v;return this;},setFlipY(v){this.flipY=v;return this;},
  add(child){this.children.push(child);return this;},sort(key){this.children.sort((a,b)=>a[key]-b[key]);return this;},destroy(){this.destroyed=true;return this;},
  play(key){this.animation=key;return this;},setInteractive(){this.interactive=true;this.input={enabled:true};return this;},on(event,callback){(this.handlers??=new Map()).set(event,callback);return this;},clear(){this.commands=[];return this;}
 };
 Object.assign(value,methods);
 for(const method of ['fillStyle','fillRect','lineStyle','lineBetween','strokeRect','strokeEllipse'])value[method]=function(...args){this.commands.push([method,...args]);return this;};
 return value;
}
function rendererStub({gl=false,missingAtlases=[]}={}){
 const nodes=[],atlases=[],images=[],animations=new Map(),textures=new Map(),events=new Map(),sourceFrames=new Map();
 const filterNodes=new Map(),filters=[],camera={width:960,height:640,filters:{internal:{add:controller=>filters.push(controller)}}};
 const add=type=>(...args)=>{const item=node(type);if(type==='image'||type==='sprite'){
  item.x=args[0];item.y=args[1];item.setTexture=(key,name)=>{item.texture={key};item.frameName=name;const frame=sourceFrames.get(key)?.[name??'__BASE'];item.frame={name,realHeight:frame?.sourceSize.h??100,realWidth:frame?.sourceSize.w??100};return item;};item.setTexture(args[2],args[3]);
  item.play=key=>{item.animation=key;const first=animations.get(key)?.frames[0];if(first)item.setTexture(first.key,first.frame);return item;};
 }nodes.push(item);return item;};
 return {nodes,atlases,images,filters,eventHandlers:events,anims:{exists:key=>animations.has(key),create:def=>animations.set(def.key,def)},
  add:{container:add('container'),graphics:add('graphics'),image:add('image'),sprite:add('sprite'),rectangle:add('rectangle')},
  load:{atlas:(...args)=>{atlases.push(args);if(!missingAtlases.includes(args[0])){textures.set(args[0],{});sourceFrames.set(args[0],JSON.parse(fs.readFileSync(new URL('../../public'+args[2],import.meta.url),'utf8')).frames);}},image:(key,path)=>{images.push([key,path]);if(!missingAtlases.includes(key)){const png=fs.readFileSync(new URL('../../public'+path,import.meta.url));assert.equal(png.subarray(1,4).toString(),'PNG');textures.set(key,{});sourceFrames.set(key,{__BASE:{sourceSize:{w:png.readUInt32BE(16),h:png.readUInt32BE(20)}}});}},on(){}},
  textures:{exists:key=>textures.has(key),createCanvas(key){const texture={context:{createRadialGradient(){return{addColorStop(){}};},fillRect(){}},refresh(){}};textures.set(key,texture);return texture;}},
  game:{renderer:{gl,renderNodes:{hasNode:key=>filterNodes.has(key),addNodeConstructor:(key,value)=>filterNodes.set(key,value)}}},cameras:{main:camera,add(){throw Error('Characters must not bypass the world camera');}},children:{list:nodes},events:{once:(key,callback)=>events.set(key,callback)}
 };
}

function assertFocalLayers(record){
 const{sprite,underlay}=record;assert.ok(underlay);assert.equal(underlay.texture.key,sprite.texture.key);assert.equal(underlay.frame.name,sprite.frame.name);
 for(const key of ['x','y','originX','originY','scaleX','scaleY','flipX','flipY'])assert.equal(underlay[key],sprite[key],key);
 assert.equal(underlay.tintMode,globalThis.Phaser.TintModes.FILL);assert.equal(underlay.tint,0xa8eaff);assert.equal(underlay.alpha,.4);assert.equal(underlay.interactive,undefined);assert.equal(sprite.interactive,true);assert.equal(sprite.blendMode,'ADD');assert.equal(underlay.anims.paused,true);assert.equal(underlay.animation,undefined,'only the original layer owns the animation clock');
 const tint=underlay.tint,bodyLuma=(.2126*((tint>>16)&255)+.7152*((tint>>8)&255)+.0722*(tint&255))/255*underlay.alpha*(240/255);
 assert.ok(glyphDensityIndex(bodyLuma)>=GLYPH_RAMP.findIndex(([name])=>name==='X'),'opaque source body must reach a shape-bearing glyph before additive source detail');
}

test('fresh and population-only states cannot display unbuilt facilities or a stranger',()=>{
 const fresh=campVisualState({fire:0,builder:-1,population:0,buildings:{},options:{}});
 assert.equal(fresh.heat,0);assert.equal(fresh.builderPresent,false);assert.equal(fresh.homes,0);assert.equal(fresh.workshop,false);assert.equal(fresh.trading,false);
 const crowded=campVisualState({population:80,builder:null,buildings:{},options:{}});
 assert.equal(crowded.homes,0);assert.equal(crowded.workshop,false);assert.equal(crowded.builderPresent,false);
});

test('facility visibility follows native building keys and module views remain read-only',()=>{
 const state={fire:4,builder:0,population:2,buildings:{hut:2,workshop:1,'trading post':1,smokehouse:1},module:'world',location:{x:23,y:34},options:{motion:true,background:.05}};
 const before=clone(state),view=campVisualState(state);
 assert.equal(view.homes,2);assert.equal(view.workshop,true);assert.equal(view.trading,true);assert.equal(view.builderPresent,true);assert.equal(view.heat,1);assert.equal(view.mode,'map');assert.deepEqual(view.location,{x:23,y:34});assert.deepEqual(state,before);
 assert.equal(campVisualState({...state,module:'ship'}).mode,'ship');assert.equal(campVisualState({...state,module:'space'}).mode,'ship');
 assert.equal(campVisualState({...state,buildings:{hut:20},options:{motion:true,reduced:true}}).homes,5);
 assert.equal(campVisualState({...state,options:{motion:true,reduced:true}}).motion,false);
 assert.equal(campVisualState({fire:Infinity,population:NaN,options:{background:NaN}}).background,.05);
 assert.equal(campVisualState({options:{background:.68}}).background,.18);
 assert.equal(campVisualState({options:{background:-1}}).background,0);
});

test('environment time freezes and local dust and lamp dips stay finite and restrained',()=>{
 assert.equal(advanceSceneClock(10,100,false),10);assert.equal(advanceSceneClock(10,100,true),10.1);assert.equal(advanceSceneClock(10,9000,true),10.1);
 assert.deepEqual(ambientFrame(10),ambientFrame(advanceSceneClock(10,100,false)));
 for(const t of [0,17.3,23,12600,NaN]){
  const frame=ambientFrame(t);assert.ok(frame.lamp>=.1&&frame.lamp<=.5);
  assert.equal(frame.scan.length,2);assert.equal(frame.dust.length,12);
  for(const p of frame.scan)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.width<=31&&p.alpha>=.1&&p.alpha<=.16);
  for(const p of frame.dust)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.alpha<=.1&&p.size<=2);
 }
});

test('crowd preloads only the independent survival assets and waits until the stranger can work',()=>{
 const environment=rendererStub();ShadowCrowd.preload(environment);
 assert.equal(environment.atlases.length,12);for(const[,png,json]of environment.atlases){assert.match(png,/^\/survival\/assets\/crowd\//);assert.match(json,/\.json$/);}
 const crowd=new ShadowCrowd(environment);crowd.installAnimations();crowd.sync([{id:0,category:'adult-female',variant:'a',appearance:'女人'},...residents]);
 crowd.update(100,true,{builderLevel:0});assert.equal(crowd.records.get(0).state,'rest');
 const womanScale=crowd.records.get(0).sprite.scaleX;crowd.update(100,true,{builderLevel:4});assert.equal(crowd.records.get(0).state,'work');assert.equal(crowd.records.get(0).height,126);assert.equal(crowd.records.get(0).sprite.scaleX,womanScale);
 assertFocalLayers(crowd.records.get(0));crowd.records.get(0).sprite.setTexture('crowd-adult-female-activity','adult-female-a-work-2');crowd.update(0,false,{builderLevel:4});assertFocalLayers(crowd.records.get(0));assert.equal(crowd.records.get(1).underlay,null);
 assert.equal(crowd.records.get(0).sprite.tint,0xaee3f2);assert.equal(crowd.records.get(0).sprite.alpha,.76);assert.equal(crowd.records.get(1).sprite.tint,0x98ccdc);assert.ok(crowd.records.get(1).group.alpha<.5);
 const seconds=crowd.seconds,scale=crowd.records.get(2).sprite.scaleX;crowd.update(100,false,{builderLevel:4});assert.equal(crowd.seconds,seconds);assert.equal(crowd.records.get(2).sprite.scaleX,scale);assert.equal(crowd.records.get(2).sprite.anims.paused,true);
 crowd.sync([]);assert.equal(crowd.records.size,0);
});

test('a large population stays in the roster while eight restrained background figures frame the focal pair',()=>{
 const environment=rendererStub(),crowd=new ShadowCrowd(environment);ShadowCrowd.preload(environment);crowd.installAnimations();
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:'adult-male',variant:'a',appearance:'居民'+i}));
 const original=clone(roster);crowd.sync([...roster,{id:-1,category:'adult-male',variant:'b',appearance:'我'},{id:0,category:'adult-female',variant:'a',appearance:'女人'}]);crowd.update(100,true,{builderLevel:4});
 assert.equal(crowd.records.size,82);assert.deepEqual(roster,original);
 const normal=[...crowd.records.values()].filter(r=>r.resident.id>0),visible=normal.filter(r=>r.group.visible);
 assert.equal(visible.length,8);assert.ok(normal.every(r=>r.height<64));assert.ok(visible.every(r=>r.group.x<270||r.group.x>610));assert.ok(visible.every(r=>r.group.alpha<.5));
 const poses=visible.map(r=>[r.group.x,r.group.y,r.state,r.sprite.scaleX]);crowd.reduced=true;crowd.update(100,true,{builderLevel:4});assert.deepEqual(visible.map(r=>[r.group.x,r.group.y,r.state,r.sprite.scaleX]),poses);
 crowd.destroy();assert.equal(crowd.records.size,0);
});

test('actual scene lifecycle gates signal sources, applies one phosphor pass and restores the camp after exploration',async t=>{
 globalThis.Phaser={Scene:class{},Game:class{constructor(config){this.config=config;}},AUTO:1,Scale:{FIT:1,CENTER_BOTH:1},BlendModes:{ADD:1},TintModes:{FILL:1},Display:{Color:{GetColor:(r,g,b)=>(r<<16)|(g<<8)|b}},Renderer:{WebGL:{RenderNodes:{BaseFilterShader:class{}}}},Filters:{Controller:class{constructor(camera,nodeName){this.camera=camera;this.nodeName=nodeName;}}}};
 const {createCamp}=await import('../../public/survival/adaptation/camp-scene.js');
 let state={fire:0,builder:-1,population:0,buildings:{},roster:[],options:{ascii:true,motion:true,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),environment=rendererStub({gl:true,missingAtlases:Object.values(REFERENCE_LAYERS).map(layer=>layer.key)});Object.assign(scene,environment);
 scene.preload();assert.equal(environment.atlases.length,16);assert.ok(environment.atlases.some(([key])=>key==='urban-ruins'));assert.ok(environment.atlases.some(([key,png,json])=>key==='phosphor-objects-v11'&&png==='/survival/assets/phosphor-objects-v11.png'&&json==='/survival/assets/phosphor-objects-v11.json'));
 scene.create();t.diagnostic('cold scene objects including the lone player: '+environment.nodes.length);scene.update(0,0);
 assert.equal(environment.nodes.length,34,'one underlay makes the initially lone player readable');
 assert.equal(scene.artKey,'phosphor-objects-v11');assert.deepEqual(environment.filters.map(f=>f.nodeName),['SurvivalPhosphorAsciiV1','EmberPixelCrt']);assert.ok(environment.filters.every(f=>f.camera===scene.cameras.main));
 assert.equal(scene.ascii.cellWidth,6);assert.equal(scene.ascii.cellHeight,8);assert.equal(scene.ascii.cellWidth,PHOSPHOR_DEFAULTS.cellWidth);assert.equal(scene.ascii.cellHeight,PHOSPHOR_DEFAULTS.cellHeight);assert.equal(scene.ascii.colorMode,1);assert.equal(scene.ascii.signalGain,1.18);assert.equal(scene.ascii.backgroundDarkness,.05);assert.equal('foregroundClarity'in scene.ascii,false);assert.equal('nearFieldClarity'in scene.ascii,false);
 const fragments=scene.ground.commands.filter(([command])=>command==='fillRect');assert.equal(fragments.length,38);assert.ok(fragments.every(([,x,y,w,h])=>y>=535&&w<=15&&h<=4));assert.ok(fragments.reduce((area,[,,,w,h])=>area+w*h,0)<960*640*.005);
 const ruinHeight=scene.mainRuin.frame.realHeight*scene.mainRuin.scaleY,ruinWidth=scene.mainRuin.frame.realWidth*scene.mainRuin.scaleX;
 assert.equal(scene.mainRuin.texture.key,'phosphor-hero-building-v13');assert.equal(scene.mainRuin.frameName,'ruin-block');assert.equal(ruinHeight,478);assert.ok(ruinWidth>470&&ruinWidth<520);assert.ok(scene.mainRuin.x-ruinWidth/2>500);assert.ok(scene.mainRuin.y-ruinHeight<120);assert.ok(scene.mainRuin.alpha>scene.distantTower.alpha*3);assert.equal(scene.stove.frame.realHeight*scene.stove.scaleY,104);
 assert.equal(scene.fire.visible,false);assert.equal(scene.fireHalo.alpha,0);assert.equal(scene.radio.visible,false);assert.equal(scene.generator.visible,false);assert.equal(scene.homes.some(home=>home.visible),false);assert.equal(scene.crowd.records.size,1);assert.ok(scene.crowd.records.has(-1));assert.equal(scene.cot.visible,false);
 const player=scene.crowd.records.get(-1);assert.equal(player.height,210);assert.deepEqual([player.group.x,player.group.y],[334,596]);assert.deepEqual([player.sprite.originX,player.sprite.originY],[.5,1]);assert.equal(player.sprite.scaleX,player.sprite.scaleY);assert.equal(player.group.children.length,3);assert.equal(player.sprite.tint,0xd3f8ff);assertFocalLayers(player);
 state={...state,fire:4,builder:0,population:2,buildings:{hut:2,workshop:1,'trading post':1},roster:residents};scene.update(100,100);
 assert.equal(scene.homes.filter(home=>home.visible).length,2);assert.equal(scene.generator.visible,true);assert.equal(scene.radio.visible,true);assert.equal(scene.crowd.records.size,4);assert.equal(scene.crowd.records.get(0).state,'rest');assert.equal(scene.ascii.enabled,1);
 const woman=scene.crowd.records.get(0);assert.equal(woman.height,126);assert.deepEqual([woman.group.x,woman.group.y],[219,567]);assert.deepEqual([woman.sprite.originX,woman.sprite.originY],[.5,1]);assert.equal(woman.sprite.scaleX,woman.sprite.scaleY);assert.equal(woman.group.children.length,3);assert.ok(scene.crowd.records.get(1).height<64);assert.ok(scene.crowd.records.get(2).height<45);assertFocalLayers(woman);
 // Check the actual trimmed atlas extents, including mirrored rest/work poses,
 // against the largest flame frame at maximum pulse. Feet and fire stay put.
 const readAtlas=path=>JSON.parse(fs.readFileSync(new URL(path,import.meta.url),'utf8')).frames;
 const bounds=(frame,x,height,flip=false)=>{const scale=height/frame.sourceSize.h,a=(frame.spriteSourceSize.x-frame.sourceSize.w/2)*scale,b=(frame.spriteSourceSize.x+frame.spriteSourceSize.w-frame.sourceSize.w/2)*scale;return flip?{left:x-b,right:x-a}:{left:x+a,right:x+b};};
 const flames=Object.entries(readAtlas('../../public/assets/sprites/machines.json')).filter(([key])=>key.startsWith('fire-')).map(([,frame])=>bounds(frame,scene.fire.x,90*1.035));
 const stoveBounds=bounds(readAtlas('../../public/survival/assets/phosphor-objects-v11.json')['barrel-stove'],scene.stove.x,104);
 const maleFrames=Object.entries(readAtlas('../../public/survival/assets/crowd/adult-male-motion.json')).filter(([key])=>key.startsWith('adult-male-b-idle-'));
 const femaleFrames=Object.entries(readAtlas('../../public/survival/assets/crowd/adult-female-activity.json')).filter(([key])=>/^adult-female-a-(rest|work)-/.test(key));
 for(const[,frame]of maleFrames){const person=bounds(frame,player.group.x,player.height);for(const flame of flames)assert.ok(person.right<flame.left,'player must leave the flame visible');assert.ok(person.right<stoveBounds.left,'player must leave the stove visible');assert.ok(frame.spriteSourceSize.w*player.height/frame.sourceSize.h/scene.ascii.cellWidth>=10,'actual player ink needs ten base-grid columns at the unscaled reference size');assert.ok(frame.spriteSourceSize.h*player.height/frame.sourceSize.h>=196);}
 assert.ok(stoveBounds.right<scene.mainRuin.x-ruinWidth/2,'the large ruin must leave the near camp in open space');
 for(const[,frame]of femaleFrames){const person=bounds(frame,woman.group.x,woman.height,true);for(const flame of flames)assert.ok(person.right<flame.left,'woman must leave the flame visible');for(const[,maleFrame]of maleFrames)assert.ok(person.right<bounds(maleFrame,player.group.x,player.height).left,'focal people must not overlap');}
 const saved=clone(state);state={...state,module:'world',away:true,location:{x:29,y:34}};scene.update(200,100);assert.equal(scene.environment.visible,false);assert.equal(scene.crowd.root.visible,false);assert.equal(scene.remote.visible,true);
 state=saved;scene.update(300,100);assert.equal(scene.environment.visible,true);assert.equal(scene.crowd.root.visible,true);assert.equal(scene.remote.visible,false);assert.equal(scene.crowd.records.size,4);
 for(const options of [{motion:false,reduced:false},{motion:true,reduced:true}]){
  state={...state,options:{...state.options,...options}};
  const frozen={clock:scene.elapsed,crowdClock:scene.crowd.seconds,fireScale:scene.fire.scaleX,fireGlow:scene.fireHalo.alpha,crtTime:scene.crt.time,dust:clone(scene.dust.commands),scan:clone(scene.signalTrace.commands),lights:clone(scene.deviceLights.commands),poses:[...scene.crowd.records.values()].map(r=>[r.group.x,r.group.y,r.state,r.sprite.flipX,r.height,r.sprite.scaleX,r.sprite.scaleY])};
  scene.update(400,100);
  assert.equal(scene.elapsed,frozen.clock);assert.equal(scene.crowd.seconds,frozen.crowdClock);assert.equal(scene.fire.anims.paused,true);assert.equal(scene.fire.scaleX,frozen.fireScale);assert.equal(scene.fireHalo.alpha,frozen.fireGlow);assert.equal(scene.crt.time,frozen.crtTime);assert.deepEqual(scene.dust.commands,frozen.dust);assert.deepEqual(scene.signalTrace.commands,frozen.scan);assert.deepEqual(scene.deviceLights.commands,frozen.lights);assert.deepEqual([...scene.crowd.records.values()].map(r=>[r.group.x,r.group.y,r.state,r.sprite.flipX,r.height,r.sprite.scaleX,r.sprite.scaleY]),frozen.poses);
  assert.ok([...scene.crowd.records.values()].every(r=>r.sprite.anims.paused));
  assertFocalLayers(player);assertFocalLayers(woman);
 }
 state={...state,options:{ascii:false,motion:true,background:.08}};scene.update(450,100);assert.equal(scene.ascii.enabled,0);assert.equal(scene.ascii.backgroundDarkness,.08);assert.ok(scene.elapsed>.3);
 state={...state,module:'space'};scene.update(500,100);assert.equal(scene.remote.visible,true);assert.equal(scene.crowd.root.visible,false);
 environment.eventHandlers.get('shutdown')();assert.equal(scene.crowd.records.size,0);
 const fallbackGame=createCamp({snapshot:()=>state}),fallback=new fallbackGame.config.scene(),fallbackEnvironment=rendererStub({missingAtlases:['phosphor-objects-v11','phosphor-hero-building-v13']});Object.assign(fallback,fallbackEnvironment);fallback.preload();fallback.create();assert.equal(fallback.artKey,'urban-ruins');assert.equal(fallback.mainRuin.texture.key,'urban-ruins');assert.equal(fallback.ascii,undefined);assert.equal(fallback.crt,undefined);assert.equal(fallback.fire.texture.key,'machines');
 fallbackEnvironment.eventHandlers.get('shutdown')();assert.equal(fallback.crowd.records.size,0);
 state={...state,module:'room',away:false};
 const scanFallback=new game.config.scene(),scanEnvironment=rendererStub({missingAtlases:['phosphor-hero-building-v13']});Object.assign(scanFallback,scanEnvironment);scanFallback.preload();scanFallback.create();assert.equal(scanFallback.mainRuin.texture.key,'phosphor-objects-v11');assert.equal(scanFallback.crowd.records.has(-1),true);scanEnvironment.eventHandlers.get('shutdown')();
});

test('all signal source frames resolve with matching fallback names and no old detail overlay',()=>{
 const source=fs.readFileSync(new URL('../../public/survival/adaptation/camp-scene.js',import.meta.url),'utf8');
 const oldAtlas=JSON.parse(fs.readFileSync(new URL('../../public/survival/assets/urban-ruins.json',import.meta.url),'utf8'));
 const atlas=JSON.parse(fs.readFileSync(new URL('../../public/survival/assets/phosphor-objects-v11.json',import.meta.url),'utf8'));
 assert.deepEqual(Object.keys(atlas.frames),Object.keys(oldAtlas.frames));
 for(const match of source.matchAll(/this\.prop\([^,]+,'([^']+)'/g))assert.ok(atlas.frames[match[1]],match[1]);
 assert.equal(/LivingCity|peopleCamera|city-neon|motionBlur/.test(source),false);
 assert.ok(source.includes("installPhosphorAscii(this)"));assert.ok(source.includes("installPixelFilters(this)"));assert.equal(/installAsciiFilter|foregroundClarity|nearField|ascii-filter\.js/.test(source),false);
});

test('approved study slices are real scene images with one camera, native interactions and reversible display routing',async t=>{
 const {createCamp}=await import('../../public/survival/adaptation/camp-scene.js');
 const previousDocument=globalThis.document,stage={dataset:{}},hover={textContent:''};globalThis.document={getElementById:id=>id==='port-scene'?stage:id==='resident-hover'?hover:null};t.after(()=>{globalThis.document=previousDocument;});
 let state={fire:3,builder:4,population:2,buildings:{hut:2,workshop:1,'trading post':1},roster:residents,options:{ascii:true,motion:false,background:.05}};
 const selections=[],game=createCamp({snapshot:()=>state,onSelect:resident=>selections.push(resident.id)}),scene=new game.config.scene(),environment=rendererStub({gl:true});Object.assign(scene,environment);scene.preload();scene.create();
 const ref=scene.reference;assert.equal(ref.ready,true);assert.equal(scene.referenceMode,true);assert.equal(stage.dataset.art,'reference');assert.equal(environment.images.length,4);
 for(const layer of Object.values(REFERENCE_LAYERS)){assert.ok(environment.images.some(([key,path])=>key===layer.key&&path.endsWith('/'+layer.file)));const image=environment.nodes.find(n=>n.texture?.key===layer.key);assert.equal(image.frame.realWidth,layer.width);assert.equal(image.frame.realHeight,layer.height);}
 assert.equal(ref.root.scaleX,REFERENCE_SCALE);assert.equal(ref.root.scaleY,REFERENCE_SCALE);assert.equal(ref.root.x,REFERENCE_OFFSET_X);assert.ok(Math.abs(ref.root.x*2+967*ref.root.scaleX-960)<.00001);assert.equal(665*ref.root.scaleY,640);
 assert.equal(scene.environment.visible,false);assert.equal(scene.camp.visible,true);assert.equal(scene.dust.visible,false);assert.equal(ref.root.visible,true);assert.equal(scene.ascii.enabled,0);assert.equal(scene.crt.enabled,0);assert.equal(environment.filters.length,2);
 assert.equal(scene.stove.visible,false);assert.equal(scene.fire.visible,false);assert.equal(scene.fireHalo.visible,false);assert.equal(scene.smoke.visible,false);assert.equal(scene.generator.visible,true);assert.equal(scene.radio.visible,true);assert.equal(scene.homes.filter(h=>h.visible).length,2);
 assert.equal(scene.crowd.records.size,4);assert.equal(scene.crowd.records.get(-1).group.visible,false);assert.equal(scene.crowd.records.get(-1).sprite.input.enabled,false);assert.equal(scene.crowd.records.get(0).group.visible,true);assert.equal(scene.crowd.records.get(0).state,'work');
 const normal=scene.crowd.records.get(1);assert.equal(normal.referenceUnderlay.visible,true);assert.equal(normal.referenceUnderlay.frame.name,normal.sprite.frame.name);assert.equal(normal.referenceUnderlay.tintMode,1);assert.equal(normal.sprite.interactive,true);normal.sprite.handlers.get('pointerdown')();assert.deepEqual(selections,[1]);
 ref.person.handlers.get('pointerover')();assert.equal(hover.textContent,'我');ref.person.handlers.get('pointerout')();assert.match(hover.textContent,/炉边/);
 assert.equal(ref.tone.commands.length,0,'the default slider must preserve the approved base pixels');assert.equal(ref.flame.alpha,1);assert.equal(ref.flame.scaleX,1);assert.equal(ref.flame.originY,112/208);assert.equal(ref.flame.y-208*ref.flame.originY,427);assert.equal(ref.person.input.enabled,true);
 const input=clone(state),levels=[];
 for(let fire=0;fire<=4;fire++){state={...state,fire};scene.update(0,0);levels.push(ref.flame.alpha);assert.equal(ref.stove.visible,true);assert.equal(ref.flame.visible,fire>0);if(fire===0)assert.ok(ref.smoke.commands.some(([command])=>command==='fillRect'));}
 assert.ok(levels[1]<levels[2]&&levels[2]<levels[3]);assert.equal(levels[3],1);assert.ok(ref.flare.alpha>0);assert.deepEqual(state,{...input,fire:4});
 state={...state,options:{...state.options,motion:true}};scene.update(100,100);
 for(const settings of [{motion:false,reduced:false},{motion:true,reduced:true}]){
  state={...state,options:{...state.options,...settings}};const before={t:scene.elapsed,person:ref.person.scaleX,flame:ref.flame.alpha,scale:ref.flame.scaleX,embers:clone(ref.embers.commands),smoke:clone(ref.smoke.commands),poses:[...scene.crowd.records.values()].map(r=>[r.group.x,r.group.y,r.state,r.sprite.frame.name])};scene.update(200,100);
  assert.deepEqual({t:scene.elapsed,person:ref.person.scaleX,flame:ref.flame.alpha,scale:ref.flame.scaleX,embers:ref.embers.commands,smoke:ref.smoke.commands,poses:[...scene.crowd.records.values()].map(r=>[r.group.x,r.group.y,r.state,r.sprite.frame.name])},before);
 }
 state={...state,options:{ascii:true,motion:false,background:.15}};scene.update(300,0);assert.ok(ref.tone.commands.some(([command])=>command==='fillRect'));
 state={...state,options:{ascii:false,motion:false,background:.05}};scene.update(400,0);assert.equal(scene.referenceMode,false);assert.equal(ref.root.visible,false);assert.equal(ref.person.input.enabled,false);assert.equal(scene.environment.visible,true);assert.equal(scene.stove.visible,true);assert.equal(scene.fire.visible,true);assert.equal(scene.crowd.records.get(-1).group.visible,true);assert.equal(scene.crowd.records.get(-1).sprite.input.enabled,true);assert.equal(normal.referenceUnderlay.visible,false);assert.equal(normal.sprite.blendMode,'NORMAL');assert.equal(scene.ascii.enabled,0);assert.equal(scene.crt.enabled,1);assert.equal(stage.dataset.art,'generated');
 for(const module of ['world','ship','space']){state={...state,module,options:{ascii:true,motion:false,background:.05}};scene.update(500,0);assert.equal(scene.referenceMode,false);assert.equal(ref.root.visible,false);assert.equal(scene.remote.visible,true);assert.equal(scene.crowd.root.visible,false);assert.equal(scene.ascii.enabled,1);assert.equal(scene.crt.enabled,1);}
 state={...state,module:'room',away:false};scene.update(600,0);assert.equal(scene.referenceMode,true);assert.equal(ref.root.visible,true);assert.equal(ref.person.input.enabled,true);assert.equal(scene.crowd.records.size,4);assert.equal(scene.crowd.records.get(-1).group.visible,false);assert.equal(scene.generator.visible,true);
 environment.eventHandlers.get('shutdown')();assert.equal(ref.root,null);assert.equal(scene.crowd.records.size,0);
 for(const layer of Object.values(REFERENCE_LAYERS)){
  const fallbackGame=createCamp({snapshot:()=>state}),fallback=new fallbackGame.config.scene(),fallbackEnvironment=rendererStub({gl:true,missingAtlases:[layer.key]});Object.assign(fallback,fallbackEnvironment);fallback.preload();fallback.create();assert.equal(fallback.reference.ready,false);assert.equal(fallback.referenceMode,false);assert.equal(fallback.environment.visible,true);assert.equal(fallback.stove.visible,true);assert.equal(fallback.ascii.enabled,1);assert.equal(fallback.crt.enabled,1);assert.equal(fallback.crowd.records.get(-1).group.visible,true);fallbackEnvironment.eventHandlers.get('shutdown')();
 }
});

test('reference smoke fades after extinguishing using only the shared elapsed time',()=>{
 const scene=rendererStub();ReferenceScene.preload(scene);const ref=new ReferenceScene(scene);assert.equal(ref.ready,true);
 ref.update({active:true,heat:.75},2);ref.update({active:true,heat:0},3);assert.equal(ref.flame.visible,false);assert.ok(ref.smoke.commands.length>0);
 const paused=clone(ref.smoke.commands);ref.update({active:true,heat:0},3);assert.deepEqual(ref.smoke.commands,paused);
 ref.update({active:true,heat:0},9);assert.equal(ref.smoke.commands.length,0);assert.equal(ref.stove.visible,true);ref.destroy();assert.equal(ref.root,null);
});
