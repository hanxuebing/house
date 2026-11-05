import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {cleanCrowdMatte} from '../src/survival/domain/crowd-matte';

test('crowd cleanup removes measured dark frame-edge pixels while preserving bright ink and opaque anatomy',()=>{
 const pixels=new Uint8ClampedArray([35,38,45,79,9,9,11,111,16,16,8,31,18,20,25,160,11,14,19,220,130,160,190,50,5,9,12,0]);
 const source=[...pixels];cleanCrowdMatte(pixels);
 for(const offset of [0,4,8,24])assert.deepEqual([...pixels.slice(offset,offset+4)],[0,0,0,0]);
 assert.deepEqual([...pixels.slice(12,16)],[18,20,25,80]);
 assert.deepEqual([...pixels.slice(16,24)],source.slice(16,24),'opaque dark anatomy and bright low-alpha glyphs retain exact RGB/alpha');
});

// Execute the actual atlas conversion with a tiny texture manager. Phaser's
// Frame.add/setTrim contracts are represented; no browser/GPU is required.
test('clean atlas retains packed/trimmed frame geometry, pivots and metadata and replaces raw GPU residency',()=>{
 const code=ts.transpileModule(readFileSync(new URL('../src/survival/render/crowd.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const exports:Record<string,unknown>={};
 const require=(name:string)=>name==='phaser'?{__esModule:true,default:{}}:name.endsWith('crowd-matte')?{cleanCrowdMatte}:name.endsWith('society')?{CATEGORIES:[],STATES:[]}:{};
 new Function('require','module','exports',code)(require,{exports},exports);
 const prepare=exports.prepareCrowdTexture as (scene:unknown,key:string)=>string;
 const frame={cutX:128,cutY:36,cutWidth:99,cutHeight:252,realWidth:158,realHeight:255,x:29,y:3,width:99,height:252,data:{trim:true},rotated:false,autoRound:1,customPivot:true,pivotX:.4,pivotY:.95,customData:{name:'original',tags:['a']}};
 const source={source:[{}],customData:{meta:{scale:1}},smoothPixelArt:false,getSourceImage:()=>({}),getFrameNames:()=>['adult-male-a-idle-0'],get:(name:string)=>name==='__BASE'?{cutWidth:2,cutHeight:1}:frame};
 const pixels=new Uint8ClampedArray([35,38,45,79,11,14,19,220]);
 const frames:Record<string,Record<string,unknown>>={};
 const clean={customData:{} as unknown,smoothPixelArt:true as boolean|null,context:{drawImage(){},getImageData:()=>({data:pixels}),putImageData(){}},add:(name:string,index:number,x:number,y:number,w:number,h:number)=>{
  const result={sourceIndex:index,cutX:x,cutY:y,cutWidth:w,cutHeight:h,trim:undefined as unknown,setTrim(...values:number[]){this.trim=values;},updateUVsInverted(){}};frames[name]=result;return result;
 },refresh(){}};
 const resident=new Map<string,unknown>([['crowd-adult-male-motion',source]]),removed:string[]=[];
 const manager={exists:(key:string)=>resident.has(key),get:(key:string)=>resident.get(key),createCanvas:(key:string,w:number,h:number)=>{assert.equal(w,2);assert.equal(h,1);resident.set(key,clean);return clean;},remove:(key:string)=>{removed.push(key);resident.delete(key);}};
 const key=prepare({textures:manager},'crowd-adult-male-motion');
 assert.equal(key,'crowd-adult-male-motion-matte-clean');assert.equal(resident.size,1);assert.deepEqual(removed,['crowd-adult-male-motion']);
 const copied=frames['adult-male-a-idle-0']!;
 for(const name of ['cutX','cutY','cutWidth','cutHeight','autoRound','customPivot','pivotX','pivotY'] as const)assert.equal(copied[name],frame[name]);
 assert.deepEqual(copied.trim,[158,255,29,3,99,252]);assert.deepEqual(copied.customData,frame.customData);assert.notEqual(copied.customData,frame.customData);
 assert.deepEqual(clean.customData,source.customData);assert.equal(clean.smoothPixelArt,false);assert.deepEqual([...pixels],[0,0,0,0,11,14,19,220]);
 assert.equal(prepare({textures:manager},'crowd-adult-male-motion'),key,'preparation is cached by TextureManager');
 assert.equal(prepare({textures:{exists:()=>false}},'crowd-fallback-motion'),'crowd-fallback-motion','minimal renderer hosts retain the original atlas');
 assert.equal(prepare({textures:{exists:(key:string)=>key==='crowd-unsupported-motion',get:()=>({getSourceImage(){}}),remove(){}}},'crowd-unsupported-motion'),'crowd-unsupported-motion','incomplete texture hosts retain the original atlas');
});
