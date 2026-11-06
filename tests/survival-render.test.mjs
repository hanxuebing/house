import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const clone=value=>JSON.parse(JSON.stringify(value));

// Compile the production TypeScript and execute it with an offscreen fixture.
// Only Phaser's renderer and browser resources are replaced; no GPU is claimed.
function loadRenderer(globals={}){
 const uploaded=new Map();
 const Phaser={Scene:class{},Game:class{constructor(config){this.config=config;}},AUTO:1,Scale:{FIT:1,CENTER_BOTH:1},BlendModes:{ADD:1},TintModes:{FILL:1},Renderer:{WebGL:{RenderNodes:{BaseFilterShader:class{constructor(name,manager,key,fragment){this.name=name;this.fragment=fragment;this.programManager={setUniform:(key,value)=>uploaded.set(key,value)};}}}}},Filters:{Controller:class{constructor(camera,name){this.camera=camera;this.nodeName=name;}}}};
 const context=vm.createContext({console,Uint8ClampedArray,AbortController,document:{getElementById:()=>null},...globals});
 const cache=new Map();
 const load=file=>{
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  const source=fs.readFileSync(file,'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
  const require=name=>name==='phaser'?{__esModule:true,default:Phaser}:load(path.resolve(path.dirname(file),name+'.ts'));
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
  play(key){this.animation=key;return this;},setInteractive(){this.interactive=true;this.input={enabled:true};return this;},on(event,callback){(this.handlers??=new Map()).set(event,callback);return this;},clear(){this.commands=[];return this;}
 };
 Object.assign(value,methods);
 for(const method of ['fillStyle','fillRect','fillTriangle','lineStyle','lineBetween','strokeRect','strokeEllipse'])value[method]=function(...args){this.commands.push([method,...args]);return this;};
 return value;
}
function rendererStub({gl=false,missingAtlases=[]}={}){
 const nodes=[],atlases=[],images=[],animations=new Map(),textures=new Map(),events=new Map(),sourceFrames=new Map(),gradients=[];
 const filterNodes=new Map(),filters=[],camera={width:1506,height:640,scrollX:0,scrollY:0,setScroll(x,y){this.scrollX=x;this.scrollY=y;return this;},filters:{internal:{add:controller=>filters.push(controller)}}};
 const add=type=>(...args)=>{const item=node(type);if(type==='image'||type==='sprite'){
  item.x=args[0];item.y=args[1];item.setTexture=(key,name)=>{item.texture={key};item.frameName=name;const frame=sourceFrames.get(key)?.[name??'__BASE'];item.frame={name,realHeight:frame?.sourceSize.h??100,realWidth:frame?.sourceSize.w??100};return item;};item.setTexture(args[2],args[3]);
  item.play=key=>{item.animation=key;const first=animations.get(key)?.frames[0];if(first)item.setTexture(first.key,first.frame);return item;};
 }nodes.push(item);return item;};
 return {nodes,atlases,images,filters,gradients,eventHandlers:events,anims:{exists:key=>animations.has(key),create:def=>animations.set(def.key,def)},
  add:{container:add('container'),graphics:add('graphics'),image:add('image'),sprite:add('sprite'),rectangle:add('rectangle')},
  load:{atlas:(...args)=>{atlases.push(args);if(!missingAtlases.includes(args[0])){textures.set(args[0],{});sourceFrames.set(args[0],JSON.parse(fs.readFileSync(new URL('../public'+args[2],import.meta.url),'utf8')).frames);}},image:(key,path)=>{images.push([key,path]);if(!missingAtlases.includes(key)){const png=fs.readFileSync(new URL('../public'+path,import.meta.url));assert.equal(png.subarray(1,4).toString(),'PNG');textures.set(key,{});sourceFrames.set(key,{__BASE:{sourceSize:{w:png.readUInt32BE(16),h:png.readUInt32BE(20)}}});}},on(){}},
  textures:{exists:key=>textures.has(key),createCanvas(key){const texture={key,context:{createRadialGradient(...args){const stops=[];gradients.push({key,args,stops});return{addColorStop(...stop){stops.push(stop);}};},fillRect(){}},refresh(){}};textures.set(key,texture);return texture;}},
  game:{renderer:{gl,renderNodes:{hasNode:key=>filterNodes.has(key),addNodeConstructor:(key,value)=>filterNodes.set(key,value)}}},cameras:{main:camera,add(){throw Error('Characters must not bypass the world camera');}},children:{list:nodes},events:{once:(key,callback)=>events.set(key,callback)}
 };
}

test('typed scene retains approved plate colors, responsive fit, native selection and hover callbacks',()=>{
 const stage={dataset:{}},label={textContent:'Vue owns this text'};
 const runtime=loadRenderer({document:{getElementById:id=>id==='port-scene'?stage:label}});
 const {createCamp}=runtime.load('camp-scene');
 const residents=[{id:1,category:'adult-male',variant:'a',appearance:'一个居民'},{id:2,category:'girl',variant:'b',appearance:'一个女孩'}];
 const state={fire:3,builder:4,population:2,buildings:{hut:2,workshop:1},roster:residents,options:{ascii:true,motion:false,background:.05}};
 const selected=[],hover=[],game=createCamp({snapshot:()=>state,onSelect:r=>selected.push(r.id),onHover:text=>hover.push(text)});
 const scene=new game.config.scene(),environment=rendererStub({gl:true});Object.assign(scene,environment);
 scene.preload();scene.create();const reference=scene.reference;
 assert.equal(environment.atlases.length,16);assert.equal(environment.images.length,6);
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
 const before=clone(state);scene.update(100,100);assert.deepEqual(state,before,'renderer never mutates authoritative snapshots');
 environment.eventHandlers.get('shutdown')();assert.equal(scene.crowd.records.size,0);assert.equal(reference.root,null);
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
 assert.ok(env.images.some(([key,file])=>key==='study-live-wide-extension'&&file==='/survival/assets/study-live-v1/wide-extension-v2.png'));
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
 const env=rendererStub({missingAtlases:['study-live-wide-extension']});Object.assign(scene,env);
 scene.preload();scene.create();
 assert.equal(ReferenceScene.isAsset('study-live-wide-extension'),true,'optional extension uses normal reference-asset load-error handling');
 assert.equal(scene.reference.ready,true);assert.equal(scene.referenceMode,true);
 assert.equal(scene.reference.extension.length,0);
 assert.equal(scene.reference.root.children[0],scene.reference.base);
 assert.equal(scene.reference.flame.visible,true);
 scene.reference.person.handlers.get('pointerover')();assert.equal(hover[0],'我');
 env.eventHandlers.get('shutdown')();
});

test('typed fire intensity, extinguishing smoke, reduced motion and map/display routing remain dynamic',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 let state={fire:4,builder:4,population:0,roster:[],options:{ascii:true,motion:true,background:.05}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene(),env=rendererStub({gl:true});Object.assign(scene,env);scene.preload();scene.create();
 assert.equal(scene.reference.flare.visible,true);
 state={...state,fire:0};scene.update(100,100);
 assert.equal(scene.reference.flame.visible,false);assert.equal(scene.reference.flare.visible,false);assert.equal(scene.reference.stove.visible,true);
 assert.ok(scene.reference.smoke.commands.some(([name])=>name==='fillRect'));
 const clock=scene.elapsed,smoke=clone(scene.reference.smoke.commands);
 state={...state,options:{...state.options,motion:false}};scene.update(200,100);
 assert.equal(scene.elapsed,clock);assert.deepEqual(clone(scene.reference.smoke.commands),smoke);
 state={...state,options:{...state.options,motion:true,reduced:true}};scene.update(300,100);assert.equal(scene.elapsed,clock);
 state={...state,options:{...state.options,reduced:false}};
 for(let i=0;i<60;i++)scene.update(400+i*100,100);
 assert.equal(scene.reference.smoke.commands.filter(([name])=>name==='fillRect').length,0,'extinguishing smoke fades after 5.5 seconds');
 state={...state,module:'world',away:true,location:{x:29,y:34}};scene.update(7000,100);
 assert.equal(scene.reference.root.visible,false);assert.equal(scene.remote.visible,true);assert.equal(scene.crowd.root.visible,false);assert.equal(scene.ascii.enabled,1);
 state={...state,module:'room',away:false};scene.update(7100,100);assert.equal(scene.reference.root.visible,true);assert.equal(scene.remote.visible,false);
 state={...state,options:{...state.options,ascii:false}};scene.update(7200,100);
 assert.equal(scene.reference.root.visible,false);assert.equal(scene.environment.visible,true);assert.equal(scene.ascii.enabled,0);assert.equal(scene.crt.enabled,1);
 env.eventHandlers.get('shutdown')();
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

test('typed crowd retains all eighty residents, eight representatives, frame-aligned focal ink and read-only poses',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd');
 const env=rendererStub(),crowd=new ShadowCrowd(env);ShadowCrowd.preload(env);crowd.installAnimations();
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:'adult-male',variant:'a',appearance:'居民'+i}));
 const before=clone(roster);crowd.sync([...roster,{id:-1,category:'adult-male',variant:'b',appearance:'我'},{id:0,category:'adult-female',variant:'a',appearance:'女人'}]);
 crowd.update(100,true,{builderLevel:4});assert.equal(crowd.records.size,82);assert.deepEqual(roster,before);
 assert.equal([...crowd.records.values()].filter(record=>record.resident.id>0&&record.group.visible).length,8);
 const player=crowd.records.get(-1),woman=crowd.records.get(0);
 assert.equal(player.height,210);assert.equal(woman.height,126);assert.equal(woman.state,'work');
 assert.equal(player.underlay.tintMode,1);assert.equal(player.underlay.frame.name,player.sprite.frame.name);assert.equal(player.underlay.scaleX,player.sprite.scaleX);
 const seconds=crowd.seconds;crowd.reduced=true;crowd.update(100,true);assert.equal(crowd.seconds,seconds);assert.equal(player.sprite.anims.paused,true);
 crowd.update(100,false,{referenceMode:true});assert.equal(player.group.visible,false);assert.equal(crowd.records.get(1).referenceUnderlay.visible,true);
 crowd.destroy();assert.equal(crowd.records.size,0);
});

test('typed shader strings and bounded uniforms preserve original color, CRT diffusion and exact bypass',async()=>{
 const runtime=loadRenderer(),phosphor=runtime.load('phosphor-ascii'),pixel=runtime.load('pixel-filter');
 const previous=globalThis.Phaser;globalThis.Phaser=runtime.Phaser;
 try{
  const originalAscii=await import('../public/survival/adaptation/phosphor-ascii.js');
  const originalCrt=await import('../public/js/pixel-filter.js');
  assert.equal(phosphor.PHOSPHOR_FRAGMENT,originalAscii.PHOSPHOR_FRAGMENT);assert.equal(pixel.PIXEL_CRT_FRAGMENT,originalCrt.PIXEL_CRT_FRAGMENT);
 }finally{if(previous===undefined)delete globalThis.Phaser;else globalThis.Phaser=previous;}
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

test('typed portrait reads Vue display settings, freezes its scan and disposes pending resources without auto-install',async()=>{
 const rectangles=[],listeners=new Set(),timers=new Map(),requests=[],imagePaths=[];
 const ctx={clearRect(){},fillRect(...args){rectangles.push([this.fillStyle,...args]);},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
 const ink={clearRect(){},drawImage(){},getImageData(){return{data:new Uint8ClampedArray(160*184*4)};}};
 const source={getContext:()=>ink},canvas={width:160,height:184,getContext:()=>ctx,setAttribute(){}};
 let display={motion:false,reduced:false};
 const media={matches:false,addEventListener(type,fn){listeners.add(fn);},removeEventListener(type,fn){listeners.delete(fn);}};
 const atlas=JSON.parse(fs.readFileSync(new URL('../public/survival/assets/crowd/adult-male-motion.json',import.meta.url),'utf8'));
 const runtime=loadRenderer({
  document:{hidden:false,getElementById:()=>null,createElement:()=>source},
  matchMedia:()=>media,
  fetch:async(url,init)=>{requests.push([url,init.signal]);return{ok:true,json:async()=>atlas};},
  Image:class{set src(value){imagePaths.push(value);queueMicrotask(()=>this.onload?.());}},
  setInterval(fn){timers.set(1,fn);return 1;},clearInterval(id){timers.delete(id);},
 });
 const {installPortrait}=runtime.load('portrait');assert.equal(requests.length,0,'imports have no DOM/network side effect');
 const dispose=installPortrait(canvas,()=>display);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests[0][0],'/survival/assets/crowd/adult-male-motion.json');assert.equal(imagePaths[0],'/survival/assets/crowd/adult-male-motion.png');assert.equal(timers.size,1);
 const scan=()=>rectangles.filter(([style])=>style==='#9ff4db0c').at(-1)[2],tick=timers.get(1);
 assert.equal(scan(),14);tick();assert.equal(scan(),14);
 display={motion:true,reduced:false};tick();assert.equal(scan(),21);
 display={motion:true,reduced:true};tick();assert.equal(scan(),21);
 const count=rectangles.length;dispose();dispose();tick();assert.equal(rectangles.length,count);
 assert.equal(timers.size,0);assert.equal(listeners.size,0);assert.equal(requests[0][1].aborted,true);
});

