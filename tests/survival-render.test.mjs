import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as survivalEngine from '@district17/survival-engine';
const clone=value=>JSON.parse(JSON.stringify(value));

// Compile the production TypeScript and execute it with an offscreen fixture.
// Only Phaser's renderer and browser resources are replaced; no GPU is claimed.
function loadRenderer(globals={}){
 const uploaded=new Map();
 const Phaser={Scene:class{},Game:class{constructor(config){this.config=config;}},AUTO:1,Scale:{FIT:1,CENTER_BOTH:1},BlendModes:{ADD:1,NORMAL:0},TintModes:{MULTIPLY:0,FILL:1},Renderer:{WebGL:{RenderNodes:{BaseFilterShader:class{constructor(name,manager,key,fragment){this.name=name;this.fragment=fragment;this.programManager={setUniform:(key,value)=>uploaded.set(key,value)};}}}}},Filters:{Controller:class{constructor(camera,name){this.camera=camera;this.nodeName=name;}}}};
 const context=vm.createContext({console,performance,Uint8ClampedArray,AbortController,document:{getElementById:()=>null},...globals});
 const cache=new Map();
 const load=file=>{
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  const source=fs.readFileSync(file,'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
  const require=name=>{
   if(name==='phaser')return{__esModule:true,default:Phaser};
   if(name==='@district17/survival-engine')return survivalEngine;
   return load(path.resolve(path.dirname(file),name+'.ts'));
  };
  const factory=vm.runInContext('(function(require,module,exports){'+output+'\n})',context,{filename:file});
  factory(require,module,module.exports);return module.exports;
 };
 return{load:name=>load(fileURLToPath(new URL('../src/survival/render/'+name+'.ts',import.meta.url))),context,uploaded,Phaser};
}
function node(type='node'){
 const value={type,visible:true,alpha:1,x:0,y:0,scaleX:1,scaleY:1,frame:{realWidth:100,realHeight:100},children:[],commands:[],anims:{resume(){this.paused=false;},pause(){this.paused=true;}}};
 const methods={
  setVisible(v){this.visible=v;return this;},setAlpha(v){this.alpha=v;return this;},setOrigin(x,y=x){this.originX=x;this.originY=y;return this;},setTint(v){this.tint=v;return this;},setTintMode(v){this.tintMode=v;return this;},setBlendMode(v){this.blendMode=v;return this;},setDisplaySize(w,h){this.width=w;this.height=h;this.scaleX=w/this.frame.realWidth;this.scaleY=h/this.frame.realHeight;return this;},
  setCrop(x,y,width,height){this.crop={x,y,width,height};return this;},
  setScale(x,y=x){this.scaleX=x;this.scaleY=y;return this;},setPosition(x,y){this.x=x;this.y=y;return this;},setFlipX(v){this.flipX=v;return this;},setFlipY(v){this.flipY=v;return this;},
  add(child){this.children.push(child);return this;},sort(key){this.children.sort((a,b)=>a[key]-b[key]);return this;},destroy(){this.destroyed=true;return this;},
  play(key){this.animation=key;return this;},setInteractive(config){this.interactive=true;this.interactiveConfig=config;this.input={enabled:true};return this;},on(event,callback){(this.handlers??=new Map()).set(event,callback);return this;},clear(){this.commands=[];return this;}
 };
 Object.assign(value,methods);
 for(const method of ['fillStyle','fillRect','fillTriangle','lineStyle','lineBetween','strokeRect','strokeEllipse'])value[method]=function(...args){this.commands.push([method,...args]);return this;};
 return value;
}
function rendererStub({gl=false,missingAtlases=[]}={}){
 const nodes=[],atlases=[],images=[],animations=new Map(),textures=new Map(),events=new Map(),sourceFrames=new Map(),gradients=[];
 const finishImage=(key,path)=>{
  if(missingAtlases.includes(key))return;
  const image=fs.readFileSync(new URL('../public'+path,import.meta.url));textures.set(key,{});
  if(path.endsWith('.jpg'))assert.equal(image.readUInt16BE(0),0xffd8);
  else if(path.endsWith('.webp')){
   assert.equal(image.toString('ascii',8,16),'WEBPVP8L');
   const dimensions=image.readUInt32LE(21);
   sourceFrames.set(key,{__BASE:{sourceSize:{w:(dimensions&0x3fff)+1,h:((dimensions>>>14)&0x3fff)+1}}});
  }else{
   assert.equal(image.subarray(1,4).toString(),'PNG');
   sourceFrames.set(key,{__BASE:{sourceSize:{w:image.readUInt32BE(16),h:image.readUInt32BE(20)}}});
  }
 };
 const filterNodes=new Map(),filters=[],camera={width:1506,height:640,scrollX:0,scrollY:0,setScroll(x,y){this.scrollX=x;this.scrollY=y;return this;},filters:{internal:{add:controller=>filters.push(controller)}}};
 const add=type=>(...args)=>{const item=node(type);if(type==='image'||type==='sprite'){
  item.x=args[0];item.y=args[1];item.setTexture=(key,name)=>{item.texture={key};item.frameName=name;const frame=sourceFrames.get(key)?.[name??'__BASE'];item.frame={name,realHeight:frame?.sourceSize.h??100,realWidth:frame?.sourceSize.w??100,customPivot:!!frame?.pivot,pivotX:frame?.pivot?.x??.5,pivotY:frame?.pivot?.y??.5};return item;};item.setTexture(args[2],args[3]);
  item.play=key=>{item.animation=key;const first=animations.get(key)?.frames[0];if(first)item.setTexture(first.key,first.frame);return item;};
 }nodes.push(item);return item;};
 return {nodes,atlases,images,filters,gradients,eventHandlers:events,anims:{exists:key=>animations.has(key),create:def=>animations.set(def.key,def)},
  add:{container:add('container'),graphics:add('graphics'),image:add('image'),sprite:add('sprite'),rectangle:add('rectangle')},
  load:{atlas:(...args)=>{atlases.push(args);if(!missingAtlases.includes(args[0])){textures.set(args[0],{});sourceFrames.set(args[0],JSON.parse(fs.readFileSync(new URL('../public'+args[2],import.meta.url),'utf8')).frames);}},image:(key,path)=>{
   images.push([key,path]);
   finishImage(key,path);
  },on(){}},
  textures:{exists:key=>textures.has(key),createCanvas(key){const texture={key,context:{createRadialGradient(...args){const stops=[];gradients.push({key,args,stops});return{addColorStop(...stop){stops.push(stop);}};},fillRect(){}},refresh(){}};textures.set(key,texture);return texture;}},
  game:{renderer:{gl,renderNodes:{hasNode:key=>filterNodes.has(key),addNodeConstructor:(key,value)=>filterNodes.set(key,value)}}},cameras:{main:camera,add(){throw Error('Characters must not bypass the world camera');}},children:{list:nodes},events:{once:(key,callback)=>events.set(key,callback)}
 };
}

test('typed scene retains approved plate colors, responsive fit, native selection and hover callbacks',()=>{
 const stage={dataset:{}},label={textContent:'Vue owns this text'};
 const runtime=loadRenderer({document:{getElementById:id=>id==='port-scene'?stage:label}});
 const {createCamp}=runtime.load('camp-scene');
 const residents=[{id:1,category:'adult-male',variant:'a',appearance:'一个居民'},{id:2,category:'girl',variant:'b',appearance:'一个女孩'}];
 const state={fire:3,builder:0,population:2,buildings:{hut:2,workshop:1},roster:residents,options:{ascii:true,motion:false,background:.05}};
 const selected=[],hover=[],game=createCamp({snapshot:()=>state,onSelect:r=>selected.push(r.id),onHover:text=>hover.push(text)});
 const scene=new game.config.scene(),environment=rendererStub({gl:true});Object.assign(scene,environment);
 scene.preload();scene.create();const reference=scene.reference;
 assert.equal(environment.atlases.length,18+runtime.load('builder-figure').BUILDER_FIGURES.filter(asset=>asset.ready).length);assert.equal(environment.images.length,16);
 assert.equal(game.config.width,1506);assert.equal(game.config.height,640);
 assert.equal(environment.cameras.main.scrollX,-273);assert.equal(environment.cameras.main.scrollY,0);
 assert.equal(reference.ready,true);assert.equal(scene.referenceMode,true);assert.equal(stage.dataset.art,'reference');
 assert.equal(reference.root.scaleX,640/665);assert.equal(reference.root.scaleY,reference.root.scaleX);
 assert.ok(Math.abs(reference.root.x-(960-967*640/665)/2)<1e-10);
 assert.equal(reference.base.tint,undefined,'source plate RGB is not retinted');
 assert.equal(reference.person.tint,undefined);assert.equal(reference.flame.alpha,1);
 assert.equal(scene.ascii.enabled,0);assert.equal(scene.crt.enabled,0,'both image-altering passes bypass the approved plate');
 reference.person.handlers.get('pointerover')();reference.person.handlers.get('pointerout')();
 const record=scene.crowd.records.get(1);record.sprite.handlers.get('pointerover')();record.sprite.handlers.get('pointerdown')();
 assert.deepEqual(selected,[1]);assert.equal(hover[0],'我');assert.match(hover[2],/一个居民/);
 assert.equal(label.textContent,'Vue owns this text','callbacks avoid direct label writes');
 assert.equal(record.referenceUnderlay.visible,true);assert.equal(scene.crowd.records.get(-1).group.visible,false);
 assert.equal(scene.crowd.records.has(0),false,'the woman is still outside before the Chapter 02 arrival');
 state.builder=1;scene.update(100,100);
 const woman=scene.crowd.records.get(0);
 assert.ok(woman?.builderFigure,'the fireside figure appears when the arrival happens');
 state.builder=4;scene.update(200,100);
 assert.equal(scene.crowd.records.get(0),woman,'the figure remains after recovery');
 const before=clone(state);scene.update(300,100);assert.deepEqual(state,before,'renderer never mutates authoritative snapshots');
 environment.eventHandlers.get('shutdown')();assert.equal(scene.crowd.records.size,0);assert.equal(reference.root,null);
});

test('English camp hover localizes the player, fireside woman, residents and memorial',()=>{
 const {createCamp}=loadRenderer().load('camp-scene');
 const resident={id:1,category:'adult-male',variant:'a',appearance:'戴着旧帽子、肩膀宽厚的男人'};
 const state={fire:3,builder:1,population:1,roster:[resident],deaths:1,options:{ascii:true,motion:false}};
 const hover=[],selected=[],before=clone(state);
 const game=createCamp({snapshot:()=>state,locale:'en',onHover:text=>hover.push(text),onSelect:person=>selected.push(person.id)});
 const scene=new game.config.scene();Object.assign(scene,rendererStub());scene.preload();scene.create();
 scene.reference.person.handlers.get('pointerover')();assert.equal(hover.at(-1),'Me');
 scene.crowd.records.get(0).builderFigure.image.handlers.get('pointerover')();assert.match(hover.at(-1),/^Woman by the fire · Sitting/);
 const sprite=scene.crowd.records.get(1).sprite;
 sprite.handlers.get('pointerover')();assert.match(hover.at(-1),/^A broad-shouldered man in a worn hat · /);
 sprite.handlers.get('pointerdown')();assert.deepEqual(selected,[1]);
 scene.memorials.root.children[0].handlers.get('pointerover')();assert.match(hover.at(-1),/fallen companions/);
 for(const text of hover)assert.doesNotMatch(text,/\p{Script=Han}|\{term:/u);
 assert.deepEqual(state,before);
});

test('reference renderer restores the character crop in the plate and keeps the transparent sprite interactive',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:2,builder:4,population:0,roster:[],options:{ascii:true,motion:false}},game=createCamp({snapshot:()=>state});
 const scene=new game.config.scene(),env=rendererStub(),rendered=new Map();
 const create=env.textures.createCanvas;
 env.textures.get=key=>({getSourceImage:()=>({key})});
 env.textures.createCanvas=(key,width,height)=>{
  const texture=create(key);let current;
  Object.assign(texture.context,{
   clearRect(){current=undefined;},
   drawImage(source){
    current=new Uint8ClampedArray(width*height*4);
    const repair=source.key==='study-live-base-repair';
    for(let i=0;i<current.length;i+=4)current.set(repair?[15,24,32,255]:source.key==='study-live-person'?[8,15,21,255]:[9,15,20,255],i);
    if(source.key==='study-live-base'&&width===967){
     for(let y=400;y<632;y++)for(let x=324;x<432;x++)current.set([5,9,13,255],(y*width+x)*4);
    }
    if(source.key==='study-live-person'){
     current.set([170,228,241,255],(100*width+50)*4);
     current.set([121,199,219,255],(208*width+12)*4);
    }
   },
   getImageData(x,y,w,h){
    const data=new Uint8ClampedArray(w*h*4);
    for(let row=0;row<h;row++)data.set(current.subarray(((y+row)*width+x)*4,((y+row)*width+x+w)*4),row*w*4);
    return {data};
   },
   putImageData(pixels){rendered.set(key,pixels.data);},
  });return texture;
 };
 Object.assign(scene,env);scene.preload();scene.create();
 const r=scene.reference,pixels=rendered.get(r.person.texture.key);
 const plate=rendered.get(r.base.texture.key);
 const pixelAt=(x,y)=>[...plate.slice((y*967+x)*4,(y*967+x)*4+4)];
 for(const [x,y] of [[324,400],[431,400],[324,631],[431,631]]){
  assert.deepEqual(pixelAt(x,y),[8,15,21,255],`the crop edge must use the original scenery at ${x},${y}`);
 }
 assert.deepEqual(pixelAt(377,520),[15,24,32,255],'the background underneath the figure is repaired');
 assert.deepEqual(pixelAt(336,608),[121,199,219,255],'ground ink remains fixed in the plate');
 assert.equal(pixels[(208*108+12)*4+3],0,'ground ink cannot move with the player or show a lit seam');
 assert.deepEqual(pixelAt(270,520),[9,15,20,255],'surrounding original artwork stays intact');
 assert.ok(pixels,'the sprite actually consumes the cleaned upload');assert.equal(pixels[3],0);
 assert.deepEqual([...pixels.slice((100*108+50)*4,(100*108+50)*4+4)],[170,228,241,255]);
 assert.equal(r.person.x,378);assert.equal(r.person.y,632);assert.equal(r.person.originX,.5);assert.equal(r.person.originY,1);
 assert.equal(r.person.input.enabled,true);assert.ok(r.person.handlers.has('pointerover'));
 env.eventHandlers.get('shutdown')();
});

test('wide shelter draws only the two outpainted side strips while preserving the live center',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:0,builder:4,population:0,roster:[],options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub();Object.assign(scene,env);
 scene.preload();scene.create();const reference=scene.reference;
 assert.ok(env.images.some(([key,file])=>key==='study-live-wide-extension'&&file==='/survival/assets/study-live-v1/wide-extension-v2.webp'));
 assert.equal(reference.extension.length,2);
 for(let i=0;i<2;i++)assert.equal(reference.root.children[i],reference.extension[i],'new scenery stays behind the original plate');
 assert.equal(reference.root.children[2],reference.base);
 const [left,right]=reference.extension;
 const visibleBounds=image=>({
  left:image.x+image.crop.x*image.scaleX,
  right:image.x+(image.crop.x+image.crop.width)*image.scaleX,
  top:image.y+image.crop.y*image.scaleY,
  bottom:image.y+(image.crop.y+image.crop.height)*image.scaleY,
 });
 const leftBounds=visibleBounds(left),rightBounds=visibleBounds(right);
 const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,message+': '+actual+' versus '+expected);
 for(const image of reference.extension){
  assert.equal(image.texture.key,'study-live-wide-extension');
  assert.ok(image.frame.realWidth>0&&image.frame.realHeight>0);
  assert.ok(image.crop.width>0&&image.crop.width<image.frame.realWidth/2);
  assert.equal(image.input,undefined,'background strips never intercept character input');
 }
 close(leftBounds.right,0,'left crop stops before original art');
 close(rightBounds.left,967,'right crop starts after original art');
 close(leftBounds.top,0,'left crop aligns with original top');
 close(rightBounds.top,0,'right crop aligns with original top');
 close(leftBounds.bottom,665,'left crop retains original full height');
 close(rightBounds.bottom,665,'right crop retains original full height');
 const worldX=x=>reference.root.x+x*reference.root.scaleX;
 close(worldX(leftBounds.left),env.cameras.main.scrollX,'left extension reaches wide camera edge');
 close(worldX(rightBounds.right),env.cameras.main.scrollX+env.cameras.main.width,'right extension reaches wide camera edge');
 const [sky]=reference.emissionRoot.children;
 const [city]=sky.children;
 const [horizon,business,residential]=city.children;
 assert.equal(horizon.texture.key,'study-live-city-horizon');
 assert.equal(horizon.input,undefined);
 assert.equal(business.texture.key,'study-live-city-business');
 assert.equal(residential.texture.key,'study-live-city-residential');
 assert.equal(sky,reference.nightSky.root);
 for(const [image,x,y] of [[business,295,170],[residential,0,319]]){
  close(worldX(sky.x+image.x*sky.scaleX)-env.cameras.main.scrollX,x,'city layer aligns with its camera-space cutout');
  close(image.y*sky.scaleY*reference.root.scaleY,y,'city layer keeps its original elevation');
  assert.equal(image.input,undefined);
 }
 assert.ok(reference.nightSky.ceiling(470)<180,'the tallest building occludes sky effects');
 assert.equal(reference.person.x,378);assert.equal(reference.person.y,632);
 assert.equal(reference.stove.x,441);assert.equal(reference.stove.y,427);
 assert.equal(reference.flame.visible,false,'outpainting does not replace the extinguishable fire');
 assert.equal(reference.root.scaleX,reference.root.scaleY,'original people retain their proportions');
 env.eventHandlers.get('shutdown')();
});

test('background is one coherent surface and repair failure keeps the original source operational',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:0,builder:4,population:0,roster:[],options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub();Object.assign(scene,env);scene.preload();scene.create();
 const r=scene.reference;
 assert.equal(r.base.visible,true);assert.equal(r.base.width,967);assert.equal(r.base.height,665);
 assert.equal(r.base.input,undefined);
 state.fire=4;scene.update(100,100);assert.equal(r.base.alpha,1,'source surface no longer changes opacity separately');
 env.eventHandlers.get('shutdown')();
 const fallback=createCamp({snapshot:()=>state}),fallbackScene=new fallback.config.scene(),missing=rendererStub({missingAtlases:['study-live-base-repair']});
 Object.assign(fallbackScene,missing);fallbackScene.preload();fallbackScene.create();
 assert.equal(fallbackScene.reference.ready,true);assert.equal(fallbackScene.reference.base.visible,true);assert.equal(fallbackScene.reference.base.texture.key,'study-live-base');
 missing.eventHandlers.get('shutdown')();
});

test('an unavailable optional panorama keeps the original live plate and interactions operational',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene'),{ReferenceScene}=runtime.load('reference-scene');
 const state={fire:3,builder:4,population:0,roster:[],options:{ascii:true,motion:false}};
 const hover=[],game=createCamp({snapshot:()=>state,onHover:text=>hover.push(text)}),scene=new game.config.scene();
 const env=rendererStub({missingAtlases:['study-live-wide-extension','study-live-city-business']});Object.assign(scene,env);
 scene.preload();scene.create();
 assert.equal(ReferenceScene.isAsset('study-live-wide-extension'),true,'optional extension uses normal reference-asset load-error handling');
 assert.equal(ReferenceScene.isAsset('study-live-city-business'),true);
 assert.equal(scene.reference.emissionRoot.children[0],scene.reference.nightSky.root,'missing city art or its foreground plate leaves the original sky');
 assert.equal(scene.reference.ready,true);assert.equal(scene.referenceMode,true);
 assert.equal(scene.reference.extension.length,0);
 assert.equal(scene.reference.root.children[0],scene.reference.base);
 assert.equal(scene.reference.flame.visible,true);
 scene.reference.person.handlers.get('pointerover')();assert.equal(hover[0],'我');
 env.eventHandlers.get('shutdown')();
});

test('Lin Cen materializes once per live arrival and the original camp character takes over',()=>{
 for(const gl of [true,false]){
  const {load}=loadRenderer(),{createCamp}=load('camp-scene');
  const state={builder:0,fire:3,options:{motion:true}};
  const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({gl});
  if(gl){
   const add=env.add.container;
   env.add.container=(...args)=>{
    const container=add(...args);
    container.enableFilters=()=>container;
    container.filterCamera=env.cameras.main;
    container.focusFiltersOverride=(...focus)=>{container.focus=focus;};
    container.filters={internal:{add:value=>env.filters.push(value)}};
    return container;
   };
  }
  Object.assign(scene,env);scene.preload();scene.create();
  const frame=()=>scene.update(0,100);
  const filter=()=>env.filters.find(value=>value.nodeName==='District17LinCenArrival');
  state.builder=1;state.linCenArrival=1;state.linCenArrivalBlocked=true;frame();
  const builder=scene.crowd.linCen;
  assert.equal(filter(),undefined);
  assert.equal(builder.group.alpha,1);
  state.linCenArrivalBlocked=false;frame();
  if(gl){
   assert.equal(filter().active,true);assert.equal(filter().progress,0);
   assert.equal(filter().height,168);
   assert.deepEqual(builder.group.focus,[128,262,256,296]);
  }else assert.ok(builder.group.alpha<.01);
  for(let i=0;i<10;i++)frame();
  if(gl) assert.ok(filter().progress>.4 && filter().progress<.5);
  else assert.ok(builder.group.alpha>.3 && builder.group.alpha<.6);
  for(let i=0;i<16;i++)frame();
  assert.equal(filter()?.active??false,false);
  assert.equal(builder.group.alpha,1);
  assert.equal(builder.builderFigure.image.input.enabled,true);
  state.linCenArrivalBlocked=true;frame();
  state.linCenArrivalBlocked=false;frame();
  assert.equal(filter()?.active??false,false,'returning to camp cannot replay the arrival');
  state.linCenArrival=2;state.options.reduced=true;frame();
  state.options.reduced=false;frame();
  assert.equal(filter()?.active??false,false,'the reduced motion skip also consumes this arrival');
  assert.equal(builder.group.alpha,1);
  state.linCenArrival=3;frame();
  assert.equal(gl?filter().active:builder.group.alpha<.01,true);
  state.options.motion=false;frame();
  assert.equal(filter()?.active??false,false);
  assert.equal(builder.group.alpha,1);
  env.eventHandlers.get('shutdown')();
 }
});

test('typed fire intensity, extinguishing smoke, reduced motion and map/display routing remain dynamic',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 let state={fire:4,builder:4,population:0,roster:[],options:{ascii:true,motion:true,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({gl:true});Object.assign(scene,env);scene.preload();scene.create();
 assert.equal(scene.reference.flare.visible,true);
 state={...state,fire:0};scene.update(100,100);
 assert.equal(scene.reference.flame.visible,true,'light starts fading from the displayed heat');assert.equal(scene.reference.stove.visible,true);
 assert.ok(scene.reference.smoke.commands.some(([name])=>name==='fillRect'));
 const clock=scene.elapsed,smoke=clone(scene.reference.smoke.commands);
 state={...state,options:{...state.options,motion:false}};scene.update(200,100);
 assert.equal(scene.reference.flame.visible,false);assert.equal(scene.reference.flare.visible,false);
 assert.equal(scene.elapsed,clock);assert.deepEqual(clone(scene.reference.smoke.commands),smoke);
 state={...state,options:{...state.options,motion:true,reduced:true}};scene.update(300,100);assert.equal(scene.elapsed,clock);
 state={...state,options:{...state.options,reduced:false}};
 for(let i=0;i<60;i++)scene.update(400+i*100,100);
 assert.equal(scene.reference.smoke.commands.filter(([name])=>name==='fillRect').length,0,'extinguishing smoke fades after 5.5 seconds');
 state={...state,module:'world',away:true,location:{x:29,y:34},worldQuadrant:'southwest'};scene.update(7000,100);
 assert.equal(scene.reference.root.visible,false);assert.equal(scene.remote.visible,true);assert.equal(scene.crowd.root.visible,false);
 assert.equal(scene.remoteArtwork.texture.key,'__MISSING');
 assert.equal(scene.remoteArtwork.visible,false);assert.equal(scene.remoteScreen.visible,true);
 assert.equal(scene.remoteArtwork.x,480);
 assert.equal(scene.ascii.enabled,0,'the city view bypasses camera glyph conversion');
 assert.equal(scene.crt.enabled,1);
 state={...state,worldEvent:true};
 for(const [quadrant,texture] of [['northwest','city-outskirts'],['northeast','city-shutdown-district'],['southwest','urban-encounter-ink'],['southeast','city-locked-core']]){
  state={...state,worldQuadrant:quadrant};scene.update(7000,0);
  assert.equal(scene.remoteArtwork.texture.key,texture,`city backdrop in the ${quadrant} quadrant`);
  assert.equal(scene.remoteArtwork.width,game.config.width);
  assert.equal(scene.ascii.enabled,0);
 }
 state={...state,options:{...state.options,ascii:false,motion:false}};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.texture.key,'city-locked-core');
 assert.equal(scene.ascii.enabled,0);
 assert.equal(scene.remoteArtwork.visible,true);assert.equal(scene.remoteScreen.visible,false);
 assert.equal(scene.remoteArtwork.width,game.config.width,'the painted version fills the same frame');
 state={...state,worldEvent:false};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.texture.key,'__MISSING','closing the event clears its illustration');
 assert.equal(scene.remoteArtwork.visible,false);
 state={...state,module:'ship',options:{...state.options,ascii:true}};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.visible,false);assert.equal(scene.remoteScreen.visible,true);
 assert.ok(scene.remoteScreen.commands.some(([name])=>name==='strokeRect'),'ship keeps its own drawing');
 assert.equal(scene.ascii.enabled,1);
 state={...state,launchConfirmation:true};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.texture.key,'ship-boarding-ascii');
 assert.equal(scene.remoteArtwork.visible,true);assert.equal(scene.remoteScreen.visible,false);
 assert.equal(scene.ascii.enabled,0,'the boarding illustration already contains its own glyphs');
 state={...state,options:{...state.options,ascii:false}};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.texture.key,'ship-boarding');
 state={...state,launchConfirmation:false,options:{...state.options,ascii:true}};scene.update(7000,0);
 assert.equal(scene.remoteArtwork.visible,false);assert.equal(scene.remoteScreen.visible,true);
 state={...state,module:'room',away:false};scene.update(7100,100);assert.equal(scene.reference.root.visible,true);assert.equal(scene.remote.visible,false);
 state={...state,options:{...state.options,ascii:false}};scene.update(7200,100);
 assert.equal(scene.reference.root.visible,false);assert.equal(scene.environment.visible,true);assert.equal(scene.ascii.enabled,0);assert.equal(scene.crt.enabled,1);
 env.eventHandlers.get('shutdown')();

 const missing=rendererStub({gl:true,missingAtlases:['city-locked-core','ship-boarding-ascii']});
 const fallback=new game.config.scene();Object.assign(fallback,missing);
 state={...state,module:'world',away:true,worldEvent:true,worldQuadrant:'southeast',options:{...state.options,ascii:true}};
 fallback.preload();fallback.create();
 assert.equal(fallback.remoteArtwork.visible,false);
 assert.equal(fallback.remoteScreen.visible,false,'a missing event background leaves a dark frame');
 assert.equal(fallback.ascii.enabled,0);
 state={...state,worldQuadrant:'southwest'};fallback.update(7300,100);
 assert.equal(fallback.remoteArtwork.texture.key,'urban-encounter-ink','a missing regional image does not disable the others');
 state={...state,module:'ship',launchConfirmation:true};fallback.update(7300,100);
 assert.equal(fallback.remoteArtwork.texture.key,'ship-boarding');
 assert.equal(fallback.ascii.enabled,1);
 missing.eventHandlers.get('shutdown')();
});

test('city and boarding art load in preload and require no requests during exploration',()=>{
 const {createCamp}=loadRenderer().load('camp-scene');
 const state={module:'room',away:false,worldEvent:true,worldQuadrant:'southeast',options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene();
 const env=rendererStub({missingAtlases:['city-locked-core']});
 const requested=()=>env.images.filter(([,url])=>url.includes('/backgrounds-v1/')).map(([key])=>key);
 Object.assign(scene,env);scene.preload();scene.create();
 const preloaded=['city-outskirts','city-shutdown-district','urban-encounter-ink','city-locked-core','urban-encounter','ship-boarding-ascii','ship-boarding'];
 assert.deepEqual(requested(),preloaded);
 Object.assign(state,{module:'world',away:true});scene.update(10,10);scene.update(20,10);
 assert.equal(scene.remoteArtwork.visible,false);
 assert.equal(scene.remoteScreen.visible,false);

 state.worldQuadrant='southwest';scene.update(30,10);
 assert.equal(scene.remoteArtwork.texture.key,'urban-encounter-ink');
 assert.equal(scene.remoteArtwork.visible,true);

 state.worldQuadrant='southeast';scene.update(50,10);
 assert.equal(scene.remoteArtwork.texture.key,'__MISSING');
 assert.equal(scene.remoteArtwork.visible,false);
 assert.deepEqual(requested(),preloaded);
});

test('the camp animation clock waits for gameplay and the first city event paints immediately',()=>{
 const {createCamp}=loadRenderer().load('camp-scene');
 const state={module:'world',worldEvent:true,worldQuadrant:'southwest',options:{ascii:true,motion:true}};
 let playing=false;
 const game=createCamp({snapshot:()=>state,isPlaying:()=>playing}),scene=new game.config.scene();
 const env=rendererStub({gl:true});Object.assign(scene,env);
 scene.preload();scene.create();
 scene.update(10,10);
 assert.equal(scene.elapsed,0);
 assert.equal(scene.remoteArtwork.texture.key,'__MISSING');

 playing=true;scene.update(20,10);
 assert.ok(scene.elapsed>0);
 assert.equal(scene.remoteArtwork.texture.key,'urban-encounter-ink');
 state.worldEvent=false;scene.update(30,10);
 assert.equal(scene.remoteArtwork.texture.key,'__MISSING');
 state.worldQuadrant='southeast';state.worldEvent=true;scene.update(40,10);
 assert.equal(scene.remoteArtwork.texture.key,'city-locked-core');
 assert.equal(scene.remoteArtwork.visible,true);
 assert.equal(scene.remoteScreen.visible,false);
 assert.equal(scene.ascii.enabled,0);
});

test('one surface group owns fire exposure while emissive fire stays outside and native heat is unchanged',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:0,builder:4,population:0,roster:[],options:{ascii:true,motion:false,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub();Object.assign(scene,env);scene.preload();scene.create();
 const r=scene.reference;
 assert.equal(r.base.alpha,1);assert.equal(r.person.alpha,1);assert.equal(r.flame.visible,false);
 assert.ok(scene.litWorld.children.includes(r.root));assert.ok(scene.litWorld.children.includes(scene.crowd.root));
 assert.ok(!scene.litWorld.children.includes(r.emissionRoot));assert.ok(r.emissionRoot.children.includes(r.flame));
 const exposure=scene.litWorld.children.find(image=>image.texture?.key==='study-live-fire-exposure');
 assert.equal(exposure.blendMode,'MULTIPLY');
 assert.equal(exposure.x,env.cameras.main.scrollX);
 const latest=()=>env.gradients.filter(gradient=>gradient.key===exposure.texture.key).at(-1);
 const ambient=latest().stops.at(-1)[1];
 assert.equal(latest().stops[0][1],ambient,'without a fire the plate has uniform ambient light');
 let radius=latest().args[5];
 for(let heat=1;heat<=4;heat++){
  state.fire=heat;scene.update(heat*100,100);
  assert.equal(state.fire,heat);assert.equal(scene.litWorld.alpha,1);
  assert.equal(r.base.alpha,1);assert.equal(r.person.alpha,1);assert.ok(r.extension.every(image=>image.alpha===1));
  const gradient=latest();
  assert.ok(gradient.args[5]>radius);radius=gradient.args[5];
  assert.notEqual(gradient.stops[0][1],ambient,'near the fire receives more light than the far field');
  assert.equal(gradient.stops.at(-1)[1],ambient);
 }
 assert.equal(scene.litWorld.alpha,1);assert.equal(r.person.alpha,1);
 state.fire=0;scene.update(900,100);assert.equal(latest().stops[0][1],ambient);
 env.eventHandlers.get('shutdown')();
});

test('first-fire surface radius and emissive ink share one three-second reveal without changing native heat',()=>{
 const doc={hidden:false,getElementById:()=>null},runtime=loadRenderer({document:doc}),{createCamp}=runtime.load('camp-scene');
 const state={fire:0,ignition:0,builder:-1,population:0,roster:[],options:{ascii:true,motion:true,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({gl:true});
 const add=env.add.container;
 env.add.container=(...args)=>{
  const item=add(...args);item.enableFilters=()=>item;item.filterCamera=env.cameras.main;
  item.filters={internal:{add:value=>env.filters.push(value)}};return item;
 };
 Object.assign(scene,env);scene.preload();scene.create();
 assert.ok(scene.fireField);
 state.fire=3;state.ignition=1;scene.update(100,100);
 assert.equal(scene.fireField.heat,.75);assert.equal(scene.fireField.reveal,0);assert.equal(scene.reference.flame.alpha,0);
 for(let frame=1;frame<=10;frame++)scene.update(100+frame*100,100);
 const partial=scene.fireField.reveal;assert.ok(partial>0&&partial<1);assert.ok(scene.reference.flame.alpha>0);
 doc.hidden=true;scene.update(1200,100);assert.equal(scene.fireField.reveal,partial);
 doc.hidden=false;
 for(let frame=1;frame<=20;frame++)scene.update(1200+frame*100,100);
 assert.equal(scene.fireField.reveal,1);assert.equal(state.fire,3);
 state.fire=4;scene.update(3300,100);assert.equal(scene.fireField.reveal,1);
 state.fire=0;scene.update(3400,100);state.fire=3;scene.update(3500,100);assert.equal(scene.fireField.reveal,1);
 state.ignition=2;state.options.reduced=true;scene.update(3600,100);assert.equal(scene.fireField.reveal,1);
 env.eventHandlers.get('shutdown')();
});

test('stoking and cooling share one second of fire and surface exposure in WebGL and Canvas',()=>{
 for(const gl of [true,false]){
  const doc={hidden:false,getElementById:()=>null},runtime=loadRenderer({document:doc}),{createCamp}=runtime.load('camp-scene');
  const state={fire:1,ignition:0,builder:4,population:0,deaths:2,roster:[],options:{ascii:true,motion:true}};
  const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({gl});
  if(gl){
   const add=env.add.container;
   env.add.container=(...args)=>{
    const item=add(...args);item.enableFilters=()=>item;item.filterCamera=env.cameras.main;
    item.filters={internal:{add:value=>env.filters.push(value)}};return item;
   };
  }
  Object.assign(scene,env);scene.preload();scene.create();
  const displayedHeat=()=>gl?scene.fireField.heat:(env.gradients.filter(g=>g.key==='study-live-fire-exposure').at(-1).args[5]*2-380)/360;
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} should equal ${expected}`);
  let time=0;
  const frame=()=>scene.update(time+=100,100);
  const advance=frames=>{for(let i=0;i<frames;i++)frame();};
  close(displayedHeat(),.25);
  const markers=scene.memorials.root.children;
  const exposure=()=>Math.min(...markers.map(marker=>marker.alpha));
  const lowExposure=exposure();
  assert.ok(lowExposure>.07&&lowExposure<.11);
  state.fire=3;const snapshot=clone(state);frame();close(displayedHeat(),.25);
  close(exposure(),lowExposure);
  advance(5);close(displayedHeat(),.5);
  assert.ok(exposure()>lowExposure);
  close(scene.reference.flame.alpha,(.5/.75)*(1+Math.sin(scene.elapsed*7.3)*.018));
  doc.hidden=true;advance(10);close(displayedHeat(),.5);
  doc.hidden=false;advance(5);close(displayedHeat(),.75);
  assert.ok(exposure()>.07&&exposure()<.4);
  assert.equal(scene.fireField?.reveal??1,1,'later stokes do not replay the opening');
  assert.deepEqual(state,snapshot,'interpolation cannot change native fire or save data');
  state.fire=2;frame();advance(5);close(displayedHeat(),.625);advance(5);close(displayedHeat(),.5);
  state.fire=0;frame();close(displayedHeat(),.5);
  assert.ok(scene.reference.smoke.commands.some(([name])=>name==='fillRect'),'native extinction still starts smoke immediately');
  advance(10);close(displayedHeat(),0);close(exposure(),.07);assert.equal(scene.reference.flame.visible,false);
  state.fire=4;state.options.reduced=true;frame();close(displayedHeat(),1);
  assert.ok(exposure()>=.3);
  state.fire=2;state.options.reduced=false;state.options.motion=false;frame();close(displayedHeat(),.5);
  env.eventHandlers.get('shutdown')();
 }
});

test('night effects share the scene clock, remain behind people, never intercept input and clean up with the plate',()=>{
 const doc={hidden:false,getElementById:()=>null};
 const runtime=loadRenderer({document:doc}),{createCamp}=runtime.load('camp-scene');
 const state={fire:3,builder:4,population:0,roster:[],options:{ascii:true,motion:true,background:.05}};
 const before=clone(state),game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub();
 Object.assign(scene,env);scene.preload();scene.create();
 const reference=scene.reference,night=reference.nightSky;
 assert.ok(night);assert.ok(night.stars.commands.length>0,'night sky is visible from the first frame');
 assert.ok(reference.emissionRoot.children.includes(night.root));assert.ok(!reference.root.children.includes(night.root),'sky emitters are outside surface attenuation');
 assert.equal(night.root.input,undefined);assert.equal(night.stars.input,undefined);assert.equal(night.beams.input,undefined);assert.equal(night.aircraft.input,undefined);
 const count=env.nodes.length;
 for(let i=0;i<30;i++)scene.update(i*100,100);
 assert.equal(env.nodes.length,count,'animation reuses all graphics and glows');
 assert.deepEqual(state,before,'night scenery cannot change authoritative state');
 const frozen=()=>clone([night.stars.commands,night.aircraft.commands,night.beams.commands]);
 state.options.motion=false;const paused=frozen(),clock=scene.elapsed;scene.update(9000,100);
 assert.equal(scene.elapsed,clock);assert.deepEqual(frozen(),paused);
 state.options.motion=true;state.options.reduced=true;scene.update(9100,100);assert.deepEqual(frozen(),paused);
 state.options.reduced=false;doc.hidden=true;scene.update(9200,100);assert.deepEqual(frozen(),paused);
 doc.hidden=false;scene.update(9300,100);assert.ok(scene.elapsed>clock);assert.notDeepEqual(frozen(),paused);
 state.module='world';state.away=true;scene.update(9400,100);assert.equal(night.root.visible,false);
 state.module='room';state.away=false;state.options.ascii=false;scene.update(9500,100);assert.equal(night.root.visible,false);
 const root=reference.root;env.eventHandlers.get('shutdown')();assert.equal(root.destroyed,true);assert.equal(reference.root,null);
});

test('typed crowd retains all eighty residents, frame-aligned focal ink and read-only poses',()=>{
 const runtime=loadRenderer(),{ShadowCrowd,STRONG_WORKER_ATLAS}=runtime.load('crowd');
 const env=rendererStub({missingAtlases:runtime.load('builder-figure').BUILDER_FIGURES.map(asset=>asset.key)}),crowd=new ShadowCrowd(env);ShadowCrowd.preload(env);crowd.installAnimations();
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:'adult-male',variant:'a',appearance:'居民'+i}));
 const before=clone(roster);crowd.sync([...roster,{id:-1,category:'adult-male',variant:'b',appearance:'我'},{id:0,category:'adult-female',variant:'a',appearance:'女人'}]);
 crowd.update(100,true,{builderLevel:4});assert.equal(crowd.records.size,82);assert.deepEqual(roster,before);
 assert.deepEqual([...crowd.records.values()].filter(record=>record.resident.id>0&&record.group.visible).map(record=>record.resident.id),
  [1,2,3,4,5,6,7,8,9,10]);
 const worker=crowd.records.get(9),states=new Set();
 assert.equal(worker.sprite.texture.key,STRONG_WORKER_ATLAS);
 for(let frame=0;frame<800;frame++){
  crowd.update(100,true,{referenceMode:true});
  states.add(worker.state);
  assert.equal(worker.referenceUnderlay.frame.name,worker.sprite.frame.name);
 }
 assert.deepEqual(states,new Set(['idle','walk','work','rest']));
 const player=crowd.records.get(-1),woman=crowd.records.get(0);
 assert.equal(player.height,210);assert.equal(woman.height,126);assert.equal(woman.state,'rest');
 assert.equal(player.underlay.tintMode,1);assert.equal(player.underlay.frame.name,player.sprite.frame.name);assert.equal(player.underlay.scaleX,player.sprite.scaleX);
 const seconds=crowd.seconds;crowd.reduced=true;crowd.update(100,true);assert.equal(crowd.seconds,seconds);assert.equal(player.sprite.anims.paused,true);
 assert.equal(worker.sprite.anims.paused,true);
 crowd.update(100,false,{referenceMode:true});assert.equal(player.group.visible,false);assert.equal(crowd.records.get(1).referenceUnderlay.visible,true);
 crowd.destroy();assert.equal(crowd.records.size,0);
});

test('typed shaders preserve original color, CRT diffusion and exact bypass',()=>{
 const runtime=loadRenderer(),phosphor=runtime.load('phosphor-ascii'),pixel=runtime.load('pixel-filter');
 const exactBypass=/^\s*if\(enabled<\.5\)\{gl_FragColor=texture2D\(uMainSampler,outTexCoord\);return;\}/;
 for (const shader of [phosphor.PHOSPHOR_FRAGMENT, pixel.PIXEL_CRT_FRAGMENT]) {
  const main=shader.slice(shader.indexOf('void main(){')+'void main(){'.length);
  assert.match(main,exactBypass);
 }
 assert.match(phosphor.PHOSPHOR_FRAGMENT,/vec3 foreground=average;/);
 assert.match(phosphor.PHOSPHOR_FRAGMENT,/mix\(background,foreground,mark\)/);
 assert.equal([...phosphor.PHOSPHOR_FRAGMENT.matchAll(/vec3 sample[0-4]=sourceColor/g)].length,5);
 assert.match(pixel.PIXEL_CRT_FRAGMENT,/float diffusion=softness\*\.22/);
 assert.match(pixel.PIXEL_CRT_FRAGMENT,/glow\*strength\*\.32/);
 const constructors=new Map(),attached=[],camera={width:960,height:640,filters:{internal:{add:controller=>attached.push(controller)}}};
 const renderer={gl:{},renderNodes:{hasNode:key=>constructors.has(key),addNodeConstructor:(key,value)=>constructors.set(key,value)}};
 const scene={game:{renderer,canvas:{getBoundingClientRect:()=>({width:414,height:276})}},cameras:{main:camera}};
 const ascii=phosphor.installPhosphorAscii(scene).ascii,crt=pixel.installPixelFilters(scene).neon;
 assert.equal(attached.length,2);const AsciiNode=constructors.get('SurvivalPhosphorAsciiV1'),asciiNode=new AsciiNode({});
 asciiNode.setupUniforms(ascii,{width:960,height:640});assert.deepEqual(clone(runtime.uploaded.get('cellSize')),[14,19]);
 assert.equal(runtime.uploaded.get('signalGain'),1.18);ascii.enabled=0;asciiNode.setupUniforms(ascii,{width:960,height:640});assert.equal(runtime.uploaded.get('enabled'),0);
 const crtNode=new pixel.PixelCrtNode({});
 for(const value of [0,false]){crt.enabled=value;crtNode.setupUniforms(crt,{width:960,height:640});assert.equal(runtime.uploaded.get('enabled'),0);}
 for(const value of [1,true,undefined]){crt.enabled=value;crtNode.setupUniforms(crt,{width:960,height:640});assert.equal(runtime.uploaded.get('enabled'),1);}
 crt.softness=10;crtNode.setupUniforms(crt,{width:960,height:640});assert.equal(runtime.uploaded.get('softness'),.6);
 assert.equal(phosphor.installPhosphorAscii({game:{renderer:{gl:null}}}),null);assert.equal(pixel.installPixelFilters({game:{renderer:{gl:null}}}),null);
});

test('missing plate textures preserve the original pixel/ASCII fallback without adding a second camera',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:3,builder:0,population:0,options:{ascii:true,motion:true}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({missingAtlases:['study-live-flame']});Object.assign(scene,env);scene.preload();scene.create();
 assert.equal(scene.reference.ready,false);assert.equal(scene.referenceMode,false);assert.equal(scene.environment.visible,true);
 assert.equal(scene.artKey,'phosphor-objects-v11');assert.equal(scene.fire.texture.key,'machines');assert.equal(scene.ascii,undefined);assert.equal(scene.crt,undefined);
 env.eventHandlers.get('shutdown')();
});

test('distant sky trails reuse graphics, remain decorative and disappear for reduced motion and exploration',()=>{
 const runtime=loadRenderer(),{NightSky}=runtime.load('night-sky'),{distantTrailFrame}=runtime.load('../domain/distant-trails');
 const env=rendererStub(),night=new NightSky(env,41),count=env.nodes.length;
 let streakTime,burstTime;
 for(let t=0;t<1800;t+=.1){
  const frame=distantTrailFrame(t,41);
  if(streakTime===undefined&&frame?.alpha>.1)streakTime=t;
  if(burstTime===undefined&&frame?.burst?.alpha>.05)burstTime=t;
  if(streakTime!==undefined&&burstTime!==undefined)break;
 }
 assert.ok(streakTime!==undefined&&streakTime<10,'the first trail is readable within ten seconds');
 assert.ok(burstTime!==undefined);
 night.update(streakTime,true,true);
 assert.ok(night.trails.commands.some(command=>command[0]==='lineBetween'));
 assert.equal(night.trails.visible,true);assert.equal(night.trails.input,undefined);
 const trailCommands=clone(night.trails.commands);
 night.update(streakTime,true,false);
 assert.equal(night.trails.visible,false);assert.deepEqual(night.trails.commands,[]);
 night.update(streakTime,true,true);assert.deepEqual(night.trails.commands,trailCommands);
 night.update(burstTime,true,true);
 assert.ok(night.trails.commands.some(command=>command[0]==='fillRect'));
 for(let t=0;t<600;t+=.25)night.update(t,true,true);
 assert.equal(env.nodes.length,count,'no new particles, textures or timers are allocated for a sighting');
 night.update(streakTime,false,true);assert.equal(night.root.visible,false);
});

test('distant city blasts use local light and pooled smoke and fog, and honor motion controls',()=>{
 const runtime=loadRenderer(),{NightSky}=runtime.load('night-sky'),{cityBlastFrames}=runtime.load('../domain/night-sky');
 const sites=[{x:474,y:217}],env=rendererStub();
 const city=env.add.container(),horizon=env.add.image(0,0,'study-live-city-horizon');
 const night=new NightSky(env,41,undefined,{root:city,horizon:{image:horizon,y:190},sites});
 const [effects]=night.cityEffects,count=env.nodes.length;
 let start=5;
 while(start<13&&!cityBlastFrames(start,41,sites).length)start+=.025;
 assert.ok(start<13);
 night.update(start+.1,true,true);
 assert.equal(effects.root.visible,true);
 assert.ok(effects.flash.alpha>.4 && effects.flash.width<100);
 assert.equal(effects.flash.x,sites[0].x);
 assert.equal(effects.root.x,city.x);assert.equal(effects.root.y,city.y);
 assert.notEqual(Math.abs(city.x)+Math.abs(city.y),0);
 assert.equal(effects.root.input,undefined);
 night.update(start+4,true,true);
 assert.equal(effects.flash.alpha,0);
 assert.ok(effects.smoke.some(puff=>puff.alpha>.12 && puff.y<sites[0].y-20));
 night.update(start+4,true,false);
 assert.equal(effects.root.visible,false);
 assert.equal(city.x,0);assert.equal(city.y,0);assert.equal(horizon.alpha,.86);
 night.update(start+4,true,true);
 assert.equal(effects.root.visible,true);
 night.update(start+37,true,true);
 assert.ok(effects.fire.alpha>.03);
 assert.ok(effects.fog.some(bank=>bank.alpha>.08&&bank.width>80));
 assert.ok(night.cityEffects.filter(slot=>slot.root.visible).length>1);
 night.update(start+89,true,true);
 assert.equal(effects.root.visible,false);
 assert.equal(env.nodes.length,count);
 night.update(start+4,false,true);
 assert.equal(night.root.visible,false);
});

test('background representatives follow varied daily routines without spawning people or advancing hidden/reduced scenes',()=>{
 const runtime=loadRenderer(),{ShadowCrowd,STRONG_WORKER_ATLAS}=runtime.load('crowd');
 const env=rendererStub({missingAtlases:[STRONG_WORKER_ATLAS]}),hovers=[],crowd=new ShadowCrowd(env,{onHover:text=>hovers.push(text)});
 ShadowCrowd.preload(env);
 crowd.installAnimations();
 const categories=['adult-male','adult-female','elder-male','elder-female','boy','girl'];
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:categories[i%6],variant:'a',appearance:'居民'+i}));
 const before=clone(roster);crowd.sync(roster);const count=env.nodes.length,states=new Set(),patterns=new Set();
 for(let frame=0;frame<1200;frame++){
  crowd.update(100,true,{referenceMode:true});
  const visible=[...crowd.records.values()].filter(record=>record.group.visible);
  assert.equal(visible.length,10);
  visible.forEach(record=>{states.add(record.state);assert.ok(record.activity);});
  patterns.add(visible.map(record=>record.state).join(','));
 }
 assert.deepEqual(states,new Set(['idle','walk','work','rest']));assert.ok(patterns.size>20);
 assert.ok(new Set([...crowd.records.values()].filter(record=>record.group.visible).map(record=>record.sprite.anims.timeScale)).size>4,'individual animation speeds do not share one beat');
 assert.equal(env.nodes.length,count);assert.deepEqual(roster,before);
 assert.equal(crowd.records.get(80).sprite.anims.paused,true,'hidden representatives do not run extra animation clocks');
 const first=crowd.records.get(1);first.sprite.handlers.get('pointerover')();assert.ok(hovers.at(-1).endsWith(first.activity));
 const extra=crowd.records.get(13);assert.ok(extra.group.visible);assert.match(extra.sprite.frameName,/^adult-male-a-/);
 const seconds=crowd.seconds,positions=clone([...crowd.records.values()].map(record=>[record.group.x,record.group.y]));
 crowd.reduced=true;crowd.update(100,true,{referenceMode:true});assert.equal(crowd.seconds,seconds);
 assert.deepEqual([...crowd.records.values()].map(record=>[record.group.x,record.group.y]),positions);
 crowd.reduced=false;crowd.root.setVisible(false);crowd.update(100,true,{referenceMode:true});assert.equal(crowd.seconds,seconds);
 assert.equal(first.sprite.anims.paused,true);crowd.root.setVisible(true);crowd.update(100,true,{referenceMode:true});assert.ok(crowd.seconds>seconds);
 crowd.destroy();
});


test('the woman keeps the same seated texture through every story stage and view while preserving breathing, hover and identity',()=>{
 let now=0;
 const runtime=loadRenderer({performance:{now:()=>now}}),{ShadowCrowd}=runtime.load('crowd'),{BUILDER_FIGURES}=runtime.load('builder-figure');
 const env=rendererStub(),hover=[],crowd=new ShadowCrowd(env,{onHover:text=>hover.push(text)});ShadowCrowd.preload(env);crowd.installAnimations();
 const builder={id:0,category:'adult-female',variant:'a',appearance:'袖口磨损、留着低马尾的女人'},before=clone(builder);
 crowd.sync([builder]);const record=crowd.records.get(0),image=record.builderFigure.image,count=env.nodes.length;
 const authored=BUILDER_FIGURES.find(asset=>asset.ready),frameName=image.frameName,frameHeight=image.frame.realHeight;
 const installed=fs.readFileSync(new URL('../public'+authored.directory+authored.file+'.png',import.meta.url));
 assert.deepEqual(installed,fs.readFileSync(new URL('../output/character-cells/woman-character-cells-v18.png',import.meta.url)),'the active woman uses the approved character-cell PNG without changing its pixels');
 for(const referenceMode of [true,false])for(const level of [0,1,2,3,4,10]){
  crowd.update(0,false,{builderLevel:level,referenceMode});
  assert.equal(image.texture.key,authored.key);assert.equal(image.frameName,frameName);assert.equal(image.frame.realHeight,frameHeight);assert.equal(record.height,168);assert.equal(record.state,'rest');
  assert.equal(record.group.x,207);assert.equal(record.group.y,611);
  assert.equal(image.frame.realHeight*image.scaleY,168);assert.equal(image.originX,.5);assert.equal(image.originY,1);
  assert.equal(record.sprite.visible,false);assert.equal(record.sprite.input.enabled,false);assert.equal(record.underlay.visible,false);
  assert.equal(image.tintMode,runtime.Phaser.TintModes.MULTIPLY);
  assert.equal(image.alpha,.9);
  const neutral=image.scaleY;crowd.update(100,true,{builderLevel:level,referenceMode});
  assert.notEqual(image.scaleY,neutral);assert.ok(Math.abs(image.y)<=.35);assert.equal(record.group.y,611);
  crowd.reduced=true;const seconds=crowd.seconds;crowd.update(100,true,{builderLevel:level,referenceMode});
  assert.equal(crowd.seconds,seconds);assert.equal(image.scaleY,neutral);assert.equal(image.y,0);crowd.reduced=false;
 }
 assert.equal(image.interactiveConfig.pixelPerfect,true);assert.equal(image.interactiveConfig.alphaTolerance,32);
 image.handlers.get('pointerover')();assert.equal(hover.at(-1),'火边的女人 · 坐着望向远处，好像在思索什么...');
 crowd.update(0,false,{linCenKnown:true});
 const observe=()=>{
  image.handlers.get('pointerout')();assert.equal(hover.at(-1),'');
  image.handlers.get('pointerover')();assert.match(hover.at(-1),/^林岑/);
  return hover.at(-1);
 };
 const observations=new Set();
 for(let index=0;index<6;index++){
  const current=observe();observations.add(current);
  now+=179999;
  assert.equal(observe(),current,'re-entering before three minutes repeats the same line');
  now++;
  crowd.update(0,false,{linCenKnown:true});
  assert.equal(hover.at(-1),current,'expiration does not replace an open tooltip');
 }
 assert.equal(observations.size,6);
 assert.equal(observe(),[...observations][0]);
 assert.equal(env.nodes.length,count);assert.deepEqual(builder,before);crowd.destroy();assert.equal(crowd.root.destroyed,true);
});


test('standing and seated builder motion shares a slow six-second rhythm and becomes neutral when disabled',()=>{
 const {builderBreathScale,builderBreathOffset,BUILDER_BREATH_SECONDS}=loadRenderer().load('builder-figure');
 assert.equal(BUILDER_BREATH_SECONDS,6);
 const standing=builderBreathScale(1.5,true,'standing'),seated=builderBreathScale(1.5,true,'seated');
 assert.equal(builderBreathOffset(1.5,true,'standing'),-.8);assert.equal(builderBreathOffset(1.5,true,'seated'),-.35);
 assert.equal(builderBreathOffset(4.5,true,'seated'),.35);
 assert.equal(builderBreathOffset(1.5,false,'standing'),0);assert.equal(builderBreathOffset(1.5,false,'seated'),0);
 for(let seconds=0;seconds<=12;seconds+=.1){assert.ok(Math.abs(builderBreathOffset(seconds+.1,true,'seated')-builderBreathOffset(seconds,true,'seated'))<.13,'no abrupt or random vertical steps');}
 assert.ok(Math.abs(standing.y-1-.0045)<1e-9);assert.ok(Math.abs(seated.y-1-.0025)<1e-9);
 assert.ok(Math.abs(standing.x-1)<.002);assert.ok(Math.abs(seated.x-1)<.002);
 assert.ok((standing.y-1)*174<1);assert.ok((seated.y-1)*118<1);
 assert.deepEqual(clone(builderBreathScale(1.5,false,'standing')),{x:1,y:1});
 assert.deepEqual(clone(builderBreathScale(1.5,false,'seated')),{x:1,y:1});
});


test('missing seated art keeps the same woman resting in the crowd fallback at every stage',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd'),{BUILDER_FIGURES}=runtime.load('builder-figure');
 const hover=[],env=rendererStub({missingAtlases:BUILDER_FIGURES.filter(asset=>asset.ready).map(asset=>asset.key)}),crowd=new ShadowCrowd(env,{onHover:text=>hover.push(text)});ShadowCrowd.preload(env);crowd.installAnimations();
 crowd.sync([{id:0,category:'adult-female',variant:'a',appearance:'同一位女人'}]);
 for(const referenceMode of [true,false])for(const level of [0,1,2,3,4]){
  crowd.update(100,false,{builderLevel:level,referenceMode});const record=crowd.records.get(0);
  assert.equal(record.builderFigure,undefined);assert.equal(record.sprite.visible,true);assert.equal(record.state,'rest');
  assert.match(record.sprite.animation,/-rest$/);assert.equal(record.resident.appearance,'同一位女人');
  record.sprite.handlers.get('pointerover')();assert.equal(hover.at(-1),'火边的女人 · 坐着望向远处，好像在思索什么...');
 }
 crowd.update(0,false,{linCenKnown:true});
 crowd.records.get(0).sprite.handlers.get('pointerover')();assert.match(hover.at(-1),/^林岑/);
 crowd.destroy();
});


test('background perspective follows foot depth while focal people, aligned ink and click targets remain intact',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd'),{backgroundResidentHeight}=runtime.load('../domain/resident-depth');
 const env=rendererStub(),selected=[],crowd=new ShadowCrowd(env,{onSelect:resident=>selected.push(resident.id)});
 crowd.installAnimations();
 const categories=['adult-male','adult-female','elder-male','elder-female','boy','girl'];
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:categories[i%6],variant:'a',appearance:'居民'+i}));
 crowd.sync([...roster,{id:-1,category:'adult-male',variant:'b',appearance:'我'},{id:0,category:'adult-female',variant:'a',appearance:'女人'}]);
 const player=crowd.records.get(-1),woman=crowd.records.get(0),playerScale=player.sprite.scaleY,womanScale=woman.sprite.scaleY;
 const ranges=new Map(),count=env.nodes.length,groundOffsets=new Map([...crowd.records].map(([id,record])=>[id,record.ground.y]));
 for(let i=0;i<1000;i++){
  crowd.update(100,true,{referenceMode:true});
  for(const record of crowd.records.values()){
   if(record.resident.id<=0||!record.group.visible)continue;
   const expected=backgroundResidentHeight(record.resident.category,record.group.y,record.resident.id);
   assert.equal(record.height,expected);assert.equal(record.sprite.scaleY,expected/record.sprite.frame.realHeight);
   assert.equal(record.sprite.originY,1);assert.equal(record.sprite.y,0,'feet stay anchored at the same ground position');
   assert.equal(record.referenceUnderlay.scaleY,record.sprite.scaleY);assert.equal(record.referenceUnderlay.frame.name,record.sprite.frame.name);
   assert.equal(record.ground.width,expected*.42);assert.equal(record.ground.y,groundOffsets.get(record.resident.id));
   const range=ranges.get(record.resident.id)||[Infinity,0];range[0]=Math.min(range[0],expected);range[1]=Math.max(range[1],expected);ranges.set(record.resident.id,range);
  }
 }
 assert.equal(env.nodes.length,count);assert.equal(player.sprite.scaleY,playerScale);assert.equal(woman.sprite.scaleY,womanScale);
 assert.ok([...ranges.values()].every(([far,near])=>near-far>5),'every walking representative changes scale with depth');
 assert.equal(crowd.records.size,82);assert.equal([...crowd.records.values()].filter(record=>record.resident.id>0&&record.group.visible).length,10);
 crowd.records.get(1).sprite.handlers.get('pointerdown')();assert.deepEqual(selected,[1]);
 crowd.destroy();
});


test('the builder ASCII pose shares the lit-world surface and never becomes a light-emission overlay',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:3,builder:4,population:0,roster:[],options:{ascii:true,motion:true,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub();Object.assign(scene,env);scene.preload();scene.create();
 const builder=scene.crowd.records.get(0),image=builder.builderFigure.image;
 assert.ok(scene.litWorld.children.includes(scene.crowd.root));assert.ok(scene.crowd.root.children.includes(builder.group));assert.ok(builder.group.children.includes(image));
 assert.ok(!scene.reference.emissionRoot.children.includes(image));assert.ok(!scene.reference.emissionRoot.children.includes(builder.group));
 assert.equal(scene.ascii,undefined,'the source-compatible renderer fixture has no second ASCII camera/pass');
 const count=env.nodes.length;for(let i=0;i<20;i++)scene.update(i*100,100);assert.equal(env.nodes.length,count);
 env.eventHandlers.get('shutdown')();
});


test('the fixed seated artwork is used directly from construction across stages and display modes without conversion',()=>{
 const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
 const env=rendererStub(),parent=env.add.container(),hover=[];
 BuilderFigure.preload(env);
 const asset=BUILDER_FIGURES.find(asset=>asset.ready);
 const canvas=env.textures.createCanvas;let created=0;
 env.textures.createCanvas=(...args)=>{created++;return canvas(...args);};
 env.textures.get=()=>{throw Error('direct ASCII must not read or rewrite source pixels');};
 const figure=BuilderFigure.create(env,parent,text=>hover.push(text));
 assert.equal(figure.image.texture.key,asset.key);assert.equal(figure.image.frameName,'standing');
 assert.equal(figure.image.frame.realHeight*figure.image.scaleY,asset.displayHeight);assert.equal(figure.image.alpha,.9);assert.equal(figure.image.tintMode,runtime.Phaser.TintModes.MULTIPLY);assert.equal(created,0,'construction already uses the fixed complete picture');
 figure.update(0,false,4,true);
 const image=figure.image,count=env.nodes.length;
 assert.equal(image.texture.key,asset.key);assert.equal(image.frameName,'standing');
 assert.equal(image.tintMode,runtime.Phaser.TintModes.MULTIPLY);
 assert.equal(image.blendMode,runtime.Phaser.BlendModes.NORMAL);
 assert.equal(created,0,'authored ASCII characters never pass through a Canvas conversion');
 assert.equal(image.frame.realHeight*image.scaleY,asset.displayHeight);
 assert.equal(image.originY,1);assert.equal(image.y,0);
 const neutral=image.scaleY;figure.update(1.5,true,4,true);
 assert.notEqual(image.scaleY,neutral);assert.equal(image.y,-.35);assert.equal(image.alpha,.915);
 assert.equal(parent.y,0,'drift never changes the crowd group anchor');
 image.handlers.get('pointerover')();assert.equal(hover.at(-1),'火边的女人 · 坐着望向远处，好像在思索什么...');
 figure.update(1.5,false,4,true);assert.equal(image.alpha,.9);assert.equal(image.scaleY,neutral);assert.equal(image.y,0);
 for(const referenceMode of [false,true])for(const level of [0,1,2,3,4,10]){
  figure.update(0,false,level,referenceMode);assert.equal(image.texture.key,asset.key);assert.equal(image.frameName,'standing');assert.equal(image.tintMode,runtime.Phaser.TintModes.MULTIPLY);assert.equal(image.alpha,.9);assert.equal(image.scaleY,neutral);assert.equal(created,0);
 }
 assert.equal(env.nodes.length,count,'pose and material changes reuse one image');
});


test('only the current seated asset is loaded and retired textures are ignored even when cached',()=>{
 const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
 const authored=BUILDER_FIGURES.find(asset=>asset.ready),retired=['builder-standing-a-v2','builder-standing-b-v2','builder-seated-e-v2'];
 assert.equal(BUILDER_FIGURES.length,1,'only the approved woman has an asset configuration');
 const env=rendererStub(),parent=env.add.container();BuilderFigure.preload(env);
 assert.deepEqual(env.atlases,[[authored.key,authored.directory+authored.file+'.png',authored.directory+authored.file+'.json']]);
 const exists=env.textures.exists;env.textures.exists=key=>retired.includes(key)||exists(key);
 const figure=BuilderFigure.create(env,parent,()=>{});
 for(const reference of [true,false])for(const level of [0,1,2,3,4]){
  figure.update(0,false,level,reference);assert.equal(figure.image.texture.key,authored.key);assert.equal(figure.state,'rest');
 }
 env.textures.exists=key=>retired.includes(key);
 assert.equal(BuilderFigure.create(env,parent,()=>{}),null,'missing active art never revives a retired pose');
 figure.update(0,false,4,true);assert.equal(figure.image.visible,false);
});


test('wooden memorials receive their own exposure and follow camp visibility',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:4,population:0,deaths:12,memorialSeed:42,options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene();
 Object.assign(scene,rendererStub({gl:true}));scene.preload();scene.create();
 assert.ok(!scene.litWorld.children.includes(scene.memorials.root),'the world filter does not attenuate the marker exposure a second time');
 const stones=scene.memorials.root.children;
 assert.equal(stones.length,12);
 assert.ok(stones.every(stone=>stone.type==='image'&&stone.texture.key==='memorial-wood-ascii-v2'));
 assert.equal(new Set(stones.map(stone=>stone.frameName)).size,12);
 assert.ok(stones.every(stone=>stone.tint===0xade7ef));
 assert.ok(stones.every(stone=>stone.frame.customPivot&&stone.originX===stone.frame.pivotX&&stone.originY===stone.frame.pivotY&&stone.height>=96));
 assert.ok(stones.every(stone=>stone.originY>.6&&stone.originY<1));
 assert.ok(stones.every(stone=>stone.alpha>=.38&&stone.alpha<.63),'full fire makes the outer marker silhouettes legible');
 state.options.ascii=false;scene.update(0,16);
 assert.ok(stones.every(stone=>stone.alpha===1),'the generated scene already uses the unfiltered sprites');
 state.module='world';scene.update(0,16);assert.equal(scene.litWorld.visible,false);
 assert.equal(scene.memorials.root.visible,false);
 state.module='room';state.deaths=0;scene.update(0,16);
 assert.equal(scene.memorials.root.visible,true);assert.ok(stones.every(stone=>!stone.visible));
});

test('missing optional memorial atlas retains bitmap grave markers and the native scene',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const errors=[],state={fire:4,deaths:2,options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state,onError:error=>errors.push(error)}),scene=new game.config.scene();
 Object.assign(scene,rendererStub({missingAtlases:[runtime.load('memorials').MEMORIAL_ATLAS]}));scene.preload();scene.create();
 assert.equal(scene.memorials.root.children.length,2);
 assert.ok(scene.memorials.root.children.every(stone=>stone.type==='graphics'&&stone.alpha>=.3));
 assert.equal(errors.length,0);
});

test('memorial hover uses the scene description callback and clears on exit, hidden graves and save changes',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene'),{MEMORIAL_DESCRIPTION}=runtime.load('memorials');
 const descriptions=[],ambient='';
 const state={fire:4,population:0,deaths:2,memorialSeed:42,options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state,onHover:text=>descriptions.push(text)}),scene=new game.config.scene();
 Object.assign(scene,rendererStub());scene.preload();scene.create();
 const [first,second]=scene.memorials.root.children;
 assert.equal(MEMORIAL_DESCRIPTION,'死去的同伴已找到栖身之所，安息吧...');
 assert.equal(first.interactiveConfig.useHandCursor,false);
 assert.equal(first.interactiveConfig.pixelPerfect,true);
 assert.equal(first.interactiveConfig.alphaTolerance,32);
 assert.equal(first.handlers.has('pointerdown'),false,'memorial hover never opens a resident or another action');
 first.handlers.get('pointerover')();assert.equal(descriptions.at(-1),MEMORIAL_DESCRIPTION);
 first.handlers.get('pointerout')();assert.equal(descriptions.at(-1),ambient);
 second.handlers.get('pointerover')();assert.equal(descriptions.at(-1),MEMORIAL_DESCRIPTION);
 state.deaths=1;scene.update(0,16);
 assert.equal(second.visible,false);assert.equal(second.input.enabled,false);assert.equal(descriptions.at(-1),ambient);
 first.handlers.get('pointerover')();state.module='world';scene.update(0,16);
 assert.equal(first.input.enabled,false);assert.equal(descriptions.at(-1),ambient);
 state.module='room';scene.update(0,16);assert.equal(first.input.enabled,true);
 first.handlers.get('pointerover')();state.memorialSeed=99;scene.update(0,16);
 assert.equal(first.destroyed,true);assert.equal(descriptions.at(-1),ambient);
 const replacement=scene.memorials.root.children.at(-1);
 assert.equal(replacement.input.enabled,true);
});

test('memorial hover retains the default description target and the missing-atlas bitmap fallback',()=>{
 const label={textContent:'原场景描述'},runtime=loadRenderer({document:{getElementById:id=>id==='resident-hover'?label:null}});
 const {CampMemorials,MEMORIAL_ATLAS,MEMORIAL_DESCRIPTION}=runtime.load('memorials');
 const env=rendererStub({missingAtlases:[MEMORIAL_ATLAS]}),graves=new CampMemorials(env);
 graves.update(1,42);
 const stone=graves.root.children[0];
 assert.equal(stone.type,'graphics');assert.equal(stone.interactive,true);
 assert.equal(stone.handlers.has('pointerdown'),false);
 stone.handlers.get('pointerover')();assert.equal(label.textContent,MEMORIAL_DESCRIPTION);
 stone.handlers.get('pointerout')();assert.equal(label.textContent,'');
 stone.handlers.get('pointerover')();graves.update(1,42,false);
 assert.equal(stone.input.enabled,false);assert.equal(label.textContent,'');
 graves.update(1,42,true);assert.equal(stone.input.enabled,true);
 stone.handlers.get('pointerover')();graves.update(0,42);
 assert.equal(stone.visible,false);assert.equal(stone.input.enabled,false);
 assert.equal(label.textContent,'');
});
