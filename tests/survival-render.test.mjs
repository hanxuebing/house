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
 const Phaser={Scene:class{},Game:class{constructor(config){this.config=config;}},AUTO:1,Scale:{FIT:1,CENTER_BOTH:1},BlendModes:{ADD:1,NORMAL:0},TintModes:{MULTIPLY:0,FILL:1},Renderer:{WebGL:{RenderNodes:{BaseFilterShader:class{constructor(name,manager,key,fragment){this.name=name;this.fragment=fragment;this.programManager={setUniform:(key,value)=>uploaded.set(key,value)};}}}}},Filters:{Controller:class{constructor(camera,name){this.camera=camera;this.nodeName=name;}}}};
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
  play(key){this.animation=key;return this;},setInteractive(config){this.interactive=true;this.interactiveConfig=config;this.input={enabled:true};return this;},on(event,callback){(this.handlers??=new Map()).set(event,callback);return this;},clear(){this.commands=[];return this;}
 };
 Object.assign(value,methods);
 for(const method of ['fillStyle','fillRect','fillTriangle','lineStyle','lineBetween','strokeRect','strokeEllipse'])value[method]=function(...args){this.commands.push([method,...args]);return this;};
 return value;
}
function rendererStub({gl=false,missingAtlases=[]}={}){
 const nodes=[],atlases=[],images=[],animations=new Map(),textures=new Map(),events=new Map(),sourceFrames=new Map(),gradients=[];
 const filterNodes=new Map(),filters=[],camera={width:1506,height:640,scrollX:0,scrollY:0,setScroll(x,y){this.scrollX=x;this.scrollY=y;return this;},filters:{internal:{add:controller=>filters.push(controller)}}};
 const add=type=>(...args)=>{const item=node(type);if(type==='image'||type==='sprite'){
  item.x=args[0];item.y=args[1];item.setTexture=(key,name)=>{item.texture={key};item.frameName=name;const frame=sourceFrames.get(key)?.[name??'__BASE'];item.frame={name,realHeight:frame?.sourceSize.h??100,realWidth:frame?.sourceSize.w??100,customPivot:!!frame?.pivot,pivotX:frame?.pivot?.x??.5,pivotY:frame?.pivot?.y??.5};return item;};item.setTexture(args[2],args[3]);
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
 assert.equal(environment.atlases.length,17+runtime.load('builder-figure').BUILDER_FIGURES.filter(asset=>asset.ready).length);assert.equal(environment.images.length,6);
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

test('stoking and cooling share one second of fire and surface exposure in WebGL and Canvas',()=>{
 for(const gl of [true,false]){
  const doc={hidden:false,getElementById:()=>null},runtime=loadRenderer({document:doc}),{createCamp}=runtime.load('camp-scene');
  const state={fire:1,ignition:0,builder:4,population:0,roster:[],options:{ascii:true,motion:true}};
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
  state.fire=3;const snapshot=clone(state);frame();close(displayedHeat(),.25);
  advance(5);close(displayedHeat(),.5);
  close(scene.reference.flame.alpha,(.5/.75)*(1+Math.sin(scene.elapsed*7.3)*.018));
  doc.hidden=true;advance(10);close(displayedHeat(),.5);
  doc.hidden=false;advance(5);close(displayedHeat(),.75);
  assert.equal(scene.fireField?.reveal??1,1,'later stokes do not replay the opening');
  assert.deepEqual(state,snapshot,'interpolation cannot change native fire or save data');
  state.fire=2;frame();advance(5);close(displayedHeat(),.625);advance(5);close(displayedHeat(),.5);
  state.fire=0;frame();close(displayedHeat(),.5);
  assert.ok(scene.reference.smoke.commands.some(([name])=>name==='fillRect'),'native extinction still starts smoke immediately');
  advance(10);close(displayedHeat(),0);assert.equal(scene.reference.flame.visible,false);
  state.fire=4;state.options.reduced=true;frame();close(displayedHeat(),1);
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

test('typed crowd retains all eighty residents, eight representatives, frame-aligned focal ink and read-only poses',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd');
 const env=rendererStub({missingAtlases:runtime.load('builder-figure').BUILDER_FIGURES.map(asset=>asset.key)}),crowd=new ShadowCrowd(env);ShadowCrowd.preload(env);crowd.installAnimations();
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


test('rare sky trails reuse graphics, remain decorative and disappear for reduced motion and exploration',()=>{
 const runtime=loadRenderer(),{NightSky}=runtime.load('night-sky'),{distantTrailFrame}=runtime.load('../domain/distant-trails');
 const env=rendererStub(),night=new NightSky(env,41),count=env.nodes.length;
 let streakTime,burstTime;
 for(let t=0;t<1800;t+=.1){
  const frame=distantTrailFrame(t,41);
  if(streakTime===undefined&&frame?.alpha>.1)streakTime=t;
  if(burstTime===undefined&&frame?.burst?.alpha>.05)burstTime=t;
  if(streakTime!==undefined&&burstTime!==undefined)break;
 }
 assert.ok(streakTime!==undefined);assert.ok(burstTime!==undefined);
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

test('background representatives follow varied daily routines without spawning people or advancing hidden/reduced scenes',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd');
 const env=rendererStub(),hovers=[],crowd=new ShadowCrowd(env,{onHover:text=>hovers.push(text)});
 crowd.installAnimations();
 const categories=['adult-male','adult-female','elder-male','elder-female','boy','girl'];
 const roster=Array.from({length:80},(_,i)=>({id:i+1,category:categories[i%6],variant:'a',appearance:'居民'+i}));
 const before=clone(roster);crowd.sync(roster);const count=env.nodes.length,states=new Set(),patterns=new Set();
 for(let frame=0;frame<1200;frame++){
  crowd.update(100,true,{referenceMode:true});
  const visible=[...crowd.records.values()].filter(record=>record.group.visible);
  assert.equal(visible.length,8);
  visible.forEach(record=>{states.add(record.state);assert.ok(record.activity);});
  patterns.add(visible.map(record=>record.state).join(','));
 }
 assert.deepEqual(states,new Set(['idle','walk','work','rest']));assert.ok(patterns.size>20);
 assert.ok(new Set([...crowd.records.values()].filter(record=>record.group.visible).map(record=>record.sprite.anims.timeScale)).size>4,'individual animation speeds do not share one beat');
 assert.equal(env.nodes.length,count);assert.deepEqual(roster,before);
 assert.equal(crowd.records.get(80).sprite.anims.paused,true,'hidden representatives do not run extra animation clocks');
 const first=crowd.records.get(1);first.sprite.handlers.get('pointerover')();assert.ok(hovers.at(-1).endsWith(first.activity));
 const seconds=crowd.seconds,positions=clone([...crowd.records.values()].map(record=>[record.group.x,record.group.y]));
 crowd.reduced=true;crowd.update(100,true,{referenceMode:true});assert.equal(crowd.seconds,seconds);
 assert.deepEqual([...crowd.records.values()].map(record=>[record.group.x,record.group.y]),positions);
 crowd.reduced=false;crowd.root.setVisible(false);crowd.update(100,true,{referenceMode:true});assert.equal(crowd.seconds,seconds);
 assert.equal(first.sprite.anims.paused,true);crowd.root.setVisible(true);crowd.update(100,true,{referenceMode:true});assert.ok(crowd.seconds>seconds);
 crowd.destroy();
});


test('independent builder art keeps its scene anchor while gently breathing without new nodes or gameplay writes',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd'),{BUILDER_FIGURES}=runtime.load('builder-figure');
 const env=rendererStub(),hover=[],crowd=new ShadowCrowd(env,{onHover:text=>hover.push(text)});ShadowCrowd.preload(env);crowd.installAnimations();
 const builder={id:0,category:'adult-female',variant:'a',appearance:'袖口磨损、留着低马尾的女人'};
 const before=clone(builder);crowd.sync([builder]);crowd.update(0,false,{builderLevel:0,referenceMode:true});
 const record=crowd.records.get(0),standing=record.builderFigure.image;
 assert.equal(record.height,174);assert.equal(record.state,'idle');assert.equal(record.sprite.visible,false);assert.equal(record.sprite.input.enabled,false);
 assert.equal(record.underlay.visible,false);assert.equal(standing.originX,.5);assert.equal(standing.originY,1);
 assert.equal(standing.texture.key,BUILDER_FIGURES[0].key);assert.equal(standing.frame.realHeight,1575);
 assert.equal(record.group.x,219);assert.equal(record.group.y,567);assert.equal(standing.x,0);assert.equal(standing.y,0);
 assert.equal(standing.blendMode,runtime.Phaser.BlendModes.NORMAL);assert.equal(standing.tintMode,runtime.Phaser.TintModes.FILL);assert.ok(standing.alpha>=.48&&standing.alpha<=.52);
 const neutral=standing.scaleY,count=env.nodes.length;
 for(let frame=0;frame<12;frame++)crowd.update(100,true,{builderLevel:0,referenceMode:true});
 assert.notEqual(standing.scaleY,neutral);assert.ok(Math.abs(standing.frame.realHeight*standing.scaleY-174)<=174*.0045+.00001);
 assert.ok(Math.abs(standing.y)<=.8,'only the image drifts within the small standing amplitude');assert.equal(record.group.y,567);
 crowd.update(100,false,{builderLevel:4,referenceMode:true});
 const authored=BUILDER_FIGURES.find(asset=>asset.preRenderedAscii);
 const authoredAtlas=JSON.parse(fs.readFileSync(new URL('../public'+authored.directory+authored.file+'.json',import.meta.url),'utf8'));
 assert.equal(standing.texture.key,authored.key);assert.equal(standing.frame.realHeight,authoredAtlas.frames.standing.sourceSize.h);assert.equal(standing.frame.realHeight*standing.scaleY,168);assert.equal(record.state,'rest');
 assert.equal(record.group.x,207);assert.equal(record.group.y,611,'the seated hip rests on the left slope');
 assert.equal(standing.interactiveConfig.pixelPerfect,true);assert.equal(standing.interactiveConfig.alphaTolerance,32);
 crowd.update(100,false,{builderLevel:4,referenceMode:true});assert.equal(standing.frame.realHeight*standing.scaleY,168);assert.equal(standing.alpha,.9);
 assert.equal(env.nodes.length,count,'changing stages or breathing reuses one image');
 standing.handlers.get('pointerover')();assert.equal(hover.at(-1),'火边的女人 · 坐着望向远处，好像在思索什么...');
 assert.deepEqual(builder,before);crowd.destroy();assert.equal(crowd.root.destroyed,true);assert.equal(crowd.records.size,0);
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


test('missing seated builder art falls back to the standing set without changing the woman identity',()=>{
 const runtime=loadRenderer(),{ShadowCrowd}=runtime.load('crowd'),{BUILDER_FIGURES}=runtime.load('builder-figure');
 const env=rendererStub({missingAtlases:BUILDER_FIGURES.filter(asset=>asset.posture==='seated').map(asset=>asset.key)}),crowd=new ShadowCrowd(env);ShadowCrowd.preload(env);crowd.installAnimations();
 crowd.sync([{id:0,category:'adult-female',variant:'a',appearance:'同一位女人'}]);
 for(const level of [2,3,4]){
  crowd.update(100,false,{builderLevel:level});const record=crowd.records.get(0);
  assert.equal(record.builderFigure.image.texture.key,BUILDER_FIGURES[1].key);assert.equal(record.height,174);assert.equal(record.state,'idle');assert.equal(record.resident.appearance,'同一位女人');
 }
 crowd.destroy();
});


test('builder sketch keeps a soft white contour and faint structural ink without a solid silhouette',()=>{
 const {sketchBuilderAlpha}=loadRenderer().load('builder-figure');
 const width=17,height=23,pixels=new Uint8ClampedArray(width*height*4);
 for(let y=3;y<20;y++)for(let x=3;x<14;x++){
  const i=(y*width+x)*4,value=x<9?35:170;pixels.set([value,value,value,255],i);
 }
 const rgb=Array.from(pixels).filter((_value,index)=>index%4!==3);
 sketchBuilderAlpha(pixels,width,height);
 const alpha=(x,y)=>pixels[(y*width+x)*4+3]/255;
 assert.ok(alpha(3,10)>.7&&alpha(3,10)<=.83,'outer contour remains readable');
 assert.ok(alpha(4,10)>.6&&alpha(4,10)<.7,'second contour pixel is softer');
 assert.ok(alpha(5,10)>.35&&alpha(5,10)<.4,'third contour pixel keeps the seated pose readable at final scale');
 assert.ok(alpha(6,10)>=.06&&alpha(6,10)<=.15,'interior stays a faint shadow');
 assert.ok(alpha(2,10)>0&&alpha(2,10)<=.2,'one soft exterior pixel avoids a hard sticker edge');
 assert.equal(alpha(0,0),0);assert.deepEqual(Array.from(pixels).filter((_value,index)=>index%4!==3),rgb);
 const still=clone(pixels);const second=new Uint8ClampedArray(width*height*4);
 for(let y=3;y<20;y++)for(let x=3;x<14;x++){const i=(y*width+x)*4,value=x<9?35:170;second.set([value,value,value,255],i);}
 sketchBuilderAlpha(second,width,height);assert.deepEqual(clone(second),still,'contour gaps are fixed artwork rather than frame noise');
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
 assert.equal(crowd.records.size,82);assert.equal([...crowd.records.values()].filter(record=>record.resident.id>0&&record.group.visible).length,8);
 crowd.records.get(1).sprite.handlers.get('pointerdown')();assert.deepEqual(selected,[1]);
 crowd.destroy();
});


test('builder ASCII cache paints real bitmap glyphs with transparent cells instead of solid white tiles',()=>{
 const runtime=loadRenderer(),{asciiBuilderPixels}=runtime.load('builder-figure'),{GLYPH_RAMP}=runtime.load('../domain/phosphor-glyphs');
 const width=24,height=16,source=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<12;x++)source.set([120,120,120,210],(y*width+x)*4);
 const before=clone(source),output=asciiBuilderPixels(source,width,height),glyph=GLYPH_RAMP.at(-1)[1];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const alpha=output[(y*width+x)*4+3];
  const expected=x<10&&y<14&&glyph[Math.floor(y/2)][Math.floor(x/2)]==='1';
  assert.equal(alpha>0,expected,'only actual 5×7 glyph bits become visible');
 }
 assert.deepEqual(clone(source),before,'the original raster sampling data is not rewritten');
 const quiet=asciiBuilderPixels(new Uint8ClampedArray(width*height*4),width,height);assert.ok([...quiet].every(value=>value===0));
 assert.ok([...output].filter((_value,index)=>index%4===3).some(alpha=>alpha===0),'character spacing and holes retain transparent background');
});

test('character-cell builder shading uses whole filled cells and real bitmap glyphs in six body shades',()=>{
 const runtime=loadRenderer(),{characterCellBuilderPixels}=runtime.load('builder-figure'),{GLYPHS}=runtime.load('../domain/phosphor-glyphs');
 const width=24,height=32,source=new Uint8ClampedArray(width*height*4);
 const cells=[{x:0,y:0,rgb:[20,35,40]},{x:12,y:0,rgb:[70,100,108]},{x:0,y:16,rgb:[180,210,215]}];
 for(const cell of cells)for(let y=cell.y;y<cell.y+16;y++)for(let x=cell.x;x<cell.x+12;x++)source.set([...cell.rgb,255],(y*width+x)*4);
 for(let y=16;y<32;y++)for(let x=12;x<24;x++)source.set([255,0,255,0],(y*width+x)*4);
 const before=new Uint8ClampedArray(source),output=characterCellBuilderPixels(source,width,height);
 const rgba=(x,y)=>Array.from(output.subarray((y*width+x)*4,(y*width+x)*4+4));
 const luma=rgb=>rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
 const glyphs=new Set(GLYPHS.filter(([name])=>name!==' ').map(([,rows])=>rows.join(''))),bases=[],inks=[];
 for(const cell of cells){
  const base=rgba(cell.x+11,cell.y+15),colors=new Map(),rows=[];
  for(let y=0;y<16;y++)for(let x=0;x<12;x++){
   const pixel=rgba(cell.x+x,cell.y+y);assert.equal(pixel[3],255,'body and glyph cover every pixel of the selected character cell');
   colors.set(pixel.join(','),pixel);
   if(x>=10||y>=14)assert.deepEqual(pixel,base,'the reserved character column and row keep the same solid body color');
  }
  assert.equal(colors.size,2,'each selected cell has one flat body color and one glyph ink color');
  const ink=[...colors.values()].find(color=>color.join(',')!==base.join(','));bases.push(base);inks.push(ink);
  for(let gy=0;gy<7;gy++){
   let row='';
   for(let gx=0;gx<5;gx++){
    const pixel=rgba(cell.x+gx*2,cell.y+gy*2);row+=pixel.join(',')===base.join(',')?'0':'1';
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)assert.deepEqual(rgba(cell.x+gx*2+dx,cell.y+gy*2+dy),pixel,'each bitmap bit is a complete 2 by 2 block');
   }
   rows.push(row);
  }
  assert.ok(glyphs.has(rows.join('')),'the visible mark is one actual nonblank 5 by 7 ASCII bitmap');
 }
 for(let y=16;y<32;y++)for(let x=12;x<24;x++)assert.deepEqual(rgba(x,y),[0,0,0,0],'empty source cells remain entirely transparent');
 assert.ok(luma(bases[0])<luma(bases[2]),'source shadows and highlights retain different body shades');
 assert.ok(luma(inks[0])>luma(bases[0]),'dark body blocks receive lighter character ink');
 assert.ok(luma(inks[2])<luma(bases[2]),'light body blocks receive darker character ink');
 const bodyRange=luma(bases[2])-luma(bases[0]);
 assert.ok(Math.abs(luma(inks[0])-luma(bases[0]))<bodyRange/2,'dark-block lettering has less contrast than the body shadow-to-highlight range');
 assert.ok(Math.abs(luma(inks[2])-luma(bases[2]))<bodyRange/2,'light-block lettering preserves the more prominent body shading');
 assert.deepEqual(source,before,'character-cell rendering never edits source pixels');
 const rampWidth=12*256,ramp=new Uint8ClampedArray(rampWidth*16*4);
 for(let y=0;y<16;y++)for(let x=0;x<rampWidth;x++){const level=Math.floor(x/12);ramp.set([level,level,level,255],(y*rampWidth+x)*4);}
 const shaded=characterCellBuilderPixels(ramp,rampWidth,16),palette=new Set();
 for(let column=0;column<256;column++){const index=(15*rampWidth+column*12+11)*4;palette.add(Array.from(shaded.subarray(index,index+3)).join(','));}
 assert.equal(palette.size,6,'the complete luminance range resolves to exactly six flat body colors');
});

test('character-cell builder coverage rejects faint fringes and ignores transparent RGB when choosing body shades',()=>{
 const {characterCellBuilderPixels}=loadRenderer().load('builder-figure');
 const width=36,height=16,source=new Uint8ClampedArray(width*height*4);
 for(let cell=0;cell<2;cell++)for(let n=0;n<67+cell;n++){const x=cell*12+n%12,y=Math.floor(n/12);source.set([70,105,110,255],(y*width+x)*4);}
 for(let y=0;y<16;y++)for(let x=24;x<36;x++)source.set([255,255,255,31],(y*width+x)*4);
 const output=characterCellBuilderPixels(source,width,height);
 for(let y=0;y<16;y++)for(let x=0;x<width;x++){
  const index=(y*width+x)*4;
  if(x>=12&&x<24)assert.equal(output[index+3],255,'68 of 192 covered source pixels retain a complete character cell');
  else assert.deepEqual(Array.from(output.subarray(index,index+4)),[0,0,0,0],'67 covered pixels or an alpha-31 fringe cannot form a body block');
 }
 const dim=new Uint8ClampedArray(12*16*4),bright=new Uint8ClampedArray(dim.length);
 for(let n=0;n<192;n++){
  if(n<100){dim.set([65,95,100,180],n*4);bright.set([65,95,100,180],n*4);}
  else{const alpha=n%2?0:31;dim.set([0,0,0,alpha],n*4);bright.set([255,0,255,alpha],n*4);}
 }
 const dimBefore=new Uint8ClampedArray(dim),brightBefore=new Uint8ClampedArray(bright);
 assert.deepEqual(characterCellBuilderPixels(dim,12,16),characterCellBuilderPixels(bright,12,16),'invisible and sub-threshold RGB cannot brighten or recolor an occupied cell');
 assert.deepEqual(dim,dimBefore);assert.deepEqual(bright,brightBefore);
 const weighted=new Uint8ClampedArray(12*16*4),uniform=new Uint8ClampedArray(weighted.length);
 const shadow=[20,40,45],highlight=[180,210,215];
 for(let n=0;n<192;n++){weighted.set(n<96?[...shadow,255]:[...highlight,32],n*4);uniform.set([...shadow,255],n*4);}
 assert.deepEqual(characterCellBuilderPixels(weighted,12,16),characterCellBuilderPixels(uniform,12,16),'barely covered bright pixels cannot outweigh opaque shadows in the representative body tone');
 const letterNoise=new Uint8ClampedArray(weighted.length),lightPlane=new Uint8ClampedArray(weighted.length),plainBody=new Uint8ClampedArray(weighted.length),plainLight=new Uint8ClampedArray(weighted.length);
 for(let n=0;n<192;n++){
  letterNoise.set(n<60?[240,245,245,255]:[45,75,80,255],n*4);
  lightPlane.set(n<132?[240,245,245,255]:[45,75,80,255],n*4);
  plainBody.set([45,75,80,255],n*4);plainLight.set([240,245,245,255],n*4);
 }
 assert.deepEqual(characterCellBuilderPixels(letterNoise,12,16),characterCellBuilderPixels(plainBody,12,16),'a minority of source letter strokes cannot wash out the underlying body color');
 assert.deepEqual(characterCellBuilderPixels(lightPlane,12,16),characterCellBuilderPixels(plainLight,12,16),'a true majority light plane still keeps its highlight rather than being mistaken for letter noise');
});

test('the authored woman caches one character-cell texture while preserving source art, hover, scale and the legacy view',()=>{
 const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
 const {CELL_COLUMNS,CELL_ROWS}=runtime.load('../domain/phosphor-glyphs'),cellWidth=CELL_COLUMNS*2,cellHeight=CELL_ROWS*2;
 const authored=BUILDER_FIGURES.find(asset=>asset.characterCellFill),legacy=BUILDER_FIGURES[2];assert.ok(authored,'the seated woman explicitly opts into character-cell body shading');
 const atlas=JSON.parse(fs.readFileSync(new URL('../public'+authored.directory+authored.file+'.json',import.meta.url),'utf8'));
 const packed=atlas.frames.standing.frame,sourceImage={width:atlas.meta.size.w,height:atlas.meta.size.h,pixels:new Uint8ClampedArray(atlas.meta.size.w*atlas.meta.size.h*4)};
 for(let y=packed.y;y<packed.y+packed.h;y++)for(let x=packed.x;x<packed.x+packed.w;x++){
  if(x<packed.x+packed.w*.8&&y>packed.y+packed.h*.03)sourceImage.pixels.set(x<packed.x+packed.w*.4?[25,45,50,255]:[170,195,195,255],(y*sourceImage.width+x)*4);
 }
 const original=new Uint8ClampedArray(sourceImage.pixels),env=rendererStub(),canvases=new Map(),created=[],draws=[],hover=[];let samples=0;
 const exists=env.textures.exists;
 env.textures.exists=key=>canvases.has(key)||exists(key);
 env.textures.get=key=>{
  if(key!==authored.key)throw Error('the minimal source fixture only exposes the authored woman');
  return{get:()=>({cutX:packed.x,cutY:packed.y,cutWidth:packed.w,cutHeight:packed.h}),getSourceImage:()=>sourceImage};
 };
 env.textures.remove=key=>canvases.delete(key);
 env.textures.createCanvas=(key,width,height)=>{
  const texture={key,width,height,pixels:new Uint8ClampedArray(width*height*4),refreshes:0,context:{}};
  texture.context.drawImage=(image,sx,sy,sw,sh,dx,dy,dw,dh)=>{
   samples++;draws.push({sx,sy,sw,sh,dx,dy,dw,dh});assert.equal(image,sourceImage);
   for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
    const sourceX=Math.min(image.width-1,Math.floor(sx+(x+.5)*sw/dw)),sourceY=Math.min(image.height-1,Math.floor(sy+(y+.5)*sh/dh));
    const from=(sourceY*image.width+sourceX)*4,to=((dy+y)*width+dx+x)*4;
    texture.pixels.set(image.pixels.subarray(from,from+4),to);
   }
  };
  texture.context.getImageData=(x,y,w,h)=>{assert.deepEqual([x,y,w,h],[0,0,width,height]);return{data:new Uint8ClampedArray(texture.pixels)};};
  texture.context.putImageData=pixels=>texture.pixels.set(pixels.data);
  texture.refresh=()=>texture.refreshes++;
  canvases.set(key,texture);created.push(texture);return texture;
 };
 const addImage=env.add.image;
 env.add.image=(...args)=>{
  const image=addImage(...args),setTexture=image.setTexture;
  image.setTexture=(key,frame)=>{setTexture(key,frame);const canvas=canvases.get(key);if(canvas){image.frame.realWidth=canvas.width;image.frame.realHeight=canvas.height;}return image;};return image;
 };
 BuilderFigure.preload(env);const parent=env.add.container(),figure=BuilderFigure.create(env,parent,text=>hover.push(text));
 figure.update(0,false,4,true);
 const image=figure.image,key=authored.key+'-ascii-cells-v4',texture=canvases.get(key);
 const expectedHeight=authored.characterCellRows*cellHeight,sampledWidth=Math.round(packed.w/packed.h*expectedHeight),expectedWidth=Math.ceil(packed.w/packed.h*expectedHeight/cellWidth)*cellWidth;
 const expectedScale=authored.displayHeight/expectedHeight,logicalCellHeight=authored.displayHeight/authored.characterCellRows;
 assert.equal(image.texture.key,key);assert.equal(image.frameName,'__BASE');assert.equal(created.length,1);assert.equal(samples,1);assert.equal(texture.refreshes,1);
 assert.equal(authored.characterCellRows,36);assert.equal(texture.height,expectedHeight);assert.equal(texture.width,expectedWidth);assert.equal(texture.width%cellWidth,0);assert.equal(texture.height%cellHeight,0);
 assert.deepEqual(draws,[{sx:packed.x,sy:packed.y,sw:packed.w,sh:packed.h,dx:(expectedWidth-sampledWidth)/2,dy:0,dw:sampledWidth,dh:expectedHeight}],'the source atlas crop is centered inside the full-cell canvas');
 assert.ok(Math.abs(draws[0].dw/draws[0].dh-packed.w/packed.h)<=1/draws[0].dh,'source proportions survive with only integer-pixel rounding');
 assert.equal(draws[0].dx,(texture.width-draws[0].dw)/2,'extra grid columns add balanced padding instead of stretching the body');
 assert.equal(image.frame.realHeight*image.scaleY,168);assert.equal(image.scaleX,expectedScale);assert.equal(cellWidth*image.scaleX,logicalCellHeight*CELL_COLUMNS/CELL_ROWS);assert.equal(cellHeight*image.scaleY,logicalCellHeight);assert.equal(image.alpha,.9);assert.equal(image.tintMode,runtime.Phaser.TintModes.MULTIPLY);
 assert.equal(figure.anchor.x,207);assert.equal(figure.anchor.y,611);assert.equal(image.interactiveConfig.pixelPerfect,true);assert.equal(image.interactiveConfig.alphaTolerance,32);
 const alpha=new Set(Array.from(texture.pixels).filter((_value,index)=>index%4===3));assert.deepEqual([...alpha].sort((a,b)=>a-b),[0,255]);
 const frozen=new Uint8ClampedArray(texture.pixels),count=env.nodes.length;
 figure.update(1.5,true,4,true);assert.equal(image.alpha,.915);assert.equal(image.y,-.35);
 image.handlers.get('pointerover')();assert.equal(hover.at(-1),'火边的女人 · 坐着望向远处，好像在思索什么...');image.handlers.get('pointerout')();assert.equal(hover.at(-1),'');
 figure.update(0,false,4,false);assert.equal(image.texture.key,legacy.key);assert.equal(image.alpha,.5);assert.equal(figure.height,legacy.displayHeight);assert.equal(figure.anchor.x,219);assert.equal(figure.anchor.y,567);
 figure.update(0,false,4,true);assert.equal(image.texture.key,key);assert.equal(created.length,1);assert.equal(samples,1,'returning to the reference view reuses the completed cells cache');
 assert.equal(env.nodes.length,count);assert.deepEqual(texture.pixels,frozen);assert.deepEqual(sourceImage.pixels,original);
 parent.destroy();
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


test('direct ASCII builder artwork bypasses conversion and preserves glyph shading while retaining the slow image drift',()=>{
 const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
 const env=rendererStub(),parent=env.add.container(),hover=[];
 BuilderFigure.preload(env);
 const asset=BUILDER_FIGURES[2];asset.preRenderedAscii=true;
 const canvas=env.textures.createCanvas;let created=0;
 env.textures.createCanvas=(...args)=>{created++;return canvas(...args);};
 env.textures.get=()=>{throw Error('direct ASCII must not read or rewrite source pixels');};
 const figure=BuilderFigure.create(env,parent,text=>hover.push(text));
 try{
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
  figure.update(0,false,0,true);assert.equal(image.tintMode,runtime.Phaser.TintModes.FILL,'ordinary source art keeps its existing material');assert.equal(image.alpha,.5);
  assert.equal(env.nodes.length,count,'pose and material changes reuse one image');
 }finally{delete asset.preRenderedAscii;}
});


test('authored ASCII seated art is preferred only in the reference view and retains the old seated fallback on load failure',()=>{
 for(const missing of [false,true]){
  const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
  const candidate=BUILDER_FIGURES[0],oldPosture=candidate.posture;
  candidate.preRenderedAscii=true;candidate.posture='seated';
  const env=rendererStub({missingAtlases:missing?[candidate.key]:[]}),parent=env.add.container();BuilderFigure.preload(env);
  const figure=BuilderFigure.create(env,parent,()=>{});
  try{
   figure.update(0,false,4,true);
   assert.equal(figure.image.texture.key,missing?BUILDER_FIGURES[2].key:candidate.key);
   assert.equal(figure.image.alpha,missing?.5:.9);
   figure.update(0,false,4,false);
   assert.equal(figure.image.texture.key,BUILDER_FIGURES[2].key,'non-reference retains the original seated art');
   assert.equal(figure.image.alpha,.5,'non-reference restores the original opacity');
  }finally{delete candidate.preRenderedAscii;candidate.posture=oldPosture;}
 }
});


test('generated seated ASCII asset loads from its own directory and falls back to the previous seated figure when unavailable',()=>{
 const runtime=loadRenderer(),{BuilderFigure,BUILDER_FIGURES}=runtime.load('builder-figure');
 const authored=BUILDER_FIGURES.find(asset=>asset.preRenderedAscii),legacy=BUILDER_FIGURES[2];
 assert.ok(authored.directory.endsWith('/builder-ascii-v3/'));
 const env=rendererStub({missingAtlases:[authored.key]}),parent=env.add.container();BuilderFigure.preload(env);
 assert.ok(env.atlases.some(([key,png,json])=>key===authored.key&&png===authored.directory+authored.file+'.png'&&json===authored.directory+authored.file+'.json'));
 const figure=BuilderFigure.create(env,parent,()=>{});figure.update(0,false,4,true);
 assert.equal(figure.image.texture.key,legacy.key);assert.equal(figure.height,legacy.displayHeight);
 assert.equal(figure.image.interactiveConfig.pixelPerfect,true);
});

test('memorial PNG ink belongs to the main lit world and follows camp visibility',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const state={fire:4,population:0,deaths:12,memorialSeed:42,options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state}),scene=new game.config.scene();
 Object.assign(scene,rendererStub({gl:true}));scene.preload();scene.create();
 assert.ok(scene.litWorld.children.includes(scene.memorials.root));
 const stones=scene.memorials.root.children;
 assert.equal(stones.length,12);
 assert.ok(stones.every(stone=>stone.type==='image'&&stone.texture.key==='memorial-ascii-v5'));
 assert.equal(new Set(stones.map(stone=>stone.frameName)).size,12);
 assert.ok(stones.every(stone=>stone.tint===0xade7ef));
 assert.ok(stones.every(stone=>stone.frame.customPivot&&stone.originX===stone.frame.pivotX&&stone.originY===stone.frame.pivotY&&stone.height>=76));
 assert.ok(stones.every(stone=>stone.originY>.6&&stone.originY<1));
 state.module='world';scene.update(0,16);assert.equal(scene.litWorld.visible,false);
 state.module='room';state.deaths=0;scene.update(0,16);
 assert.equal(scene.litWorld.visible,true);assert.ok(stones.every(stone=>!stone.visible));
});

test('missing optional memorial PNG retains bitmap graves and the native scene',()=>{
 const runtime=loadRenderer(),{createCamp}=runtime.load('camp-scene');
 const errors=[],state={fire:4,deaths:2,options:{ascii:true,motion:false}};
 const game=createCamp({snapshot:()=>state,onError:error=>errors.push(error)}),scene=new game.config.scene();
 Object.assign(scene,rendererStub({missingAtlases:['memorial-ascii-v5']}));scene.preload();scene.create();
 assert.equal(scene.memorials.root.children.length,2);
 assert.ok(scene.memorials.root.children.every(stone=>stone.type==='graphics'));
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
 const {CampMemorials,MEMORIAL_DESCRIPTION}=runtime.load('memorials');
 const env=rendererStub({missingAtlases:['memorial-ascii-v5']}),graves=new CampMemorials(env);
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
