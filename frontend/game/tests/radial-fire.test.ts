import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {fireField,radialFireFalloff,radialFireLightAt,RADIAL_FIRE_FRAME} from '../src/survival/domain/radial-fire';

test('fire field is circular in logical camera pixels and fades continuously to the same ambient in every direction',()=>{
 const field=fireField(.75,3.4);
 for(const distance of[0,50,field.radius*.5,field.radius*.9,field.radius,field.radius+40]){
  const expected=radialFireLightAt(field.centerX+distance,field.centerY,.75,3.4);
  for(let i=0;i<16;i++){
   const angle=i*Math.PI/8;
   assert.ok(Math.abs(radialFireLightAt(field.centerX+Math.cos(angle)*distance,field.centerY+Math.sin(angle)*distance,.75,3.4)-expected)<1e-10);
  }
 }
 assert.equal(radialFireLightAt(field.centerX+field.radius+1,field.centerY,.75,3.4),field.ambient);
 const edge=radialFireLightAt(field.centerX+field.radius-.01,field.centerY,.75,3.4);
 assert.ok(Math.abs(edge-field.ambient)<1e-8,'the radius has no hard step');
 assert.ok(radialFireLightAt(field.centerX+1,field.centerY,.75,3.4)>radialFireLightAt(field.centerX+200,field.centerY,.75,3.4));
});

test('unlit ambience is uniform, while rising native heat expands and brightens the radial field',()=>{
 const dark=fireField(0),{centerX,centerY}=dark;
 for(const [x,y]of[[0,0],[centerX,centerY],[1506,640]])assert.equal(radialFireLightAt(x!,y!,0,100),dark.ambient);
 let prior=fireField(0),priorCenter=dark.ambient,priorNearby=dark.ambient;
 for(const heat of[.25,.5,.75,1]){
  const field=fireField(heat,2),center=radialFireLightAt(centerX,centerY,heat,2),nearby=radialFireLightAt(centerX+350,centerY,heat,2);
  assert.ok(field.radius>prior.radius);assert.ok(center>priorCenter);assert.ok(nearby>priorNearby);
  prior=field;priorCenter=center;priorNearby=nearby;
 }
 assert.deepEqual(fireField(NaN,NaN),fireField(0,0));
 assert.deepEqual(fireField(-2,-1),fireField(0,0));
 assert.deepEqual(fireField(2,0),fireField(1,0));
 assert.equal(radialFireLightAt(NaN,0,1),dark.ambient);
 assert.deepEqual(fireField(.75,20),fireField(.75,20),'a frozen scene clock freezes flicker');
});

test('the surface filter uses a full logical frame independent of filter texture resolution and leaves bypass exact',()=>{
 const uploaded=new Map<string,unknown>(),constructors=new Map<string,unknown>();
 class Controller{constructor(public camera:unknown,public name:string){}}
 class Shader{programManager={setUniform:(name:string,value:unknown)=>uploaded.set(name,value)};constructor(public name:string,_manager:unknown,_key:unknown,public source:string){}}
 const Phaser={Filters:{Controller},Renderer:{WebGL:{RenderNodes:{BaseFilterShader:Shader}}}};
 const code=ts.transpileModule(readFileSync(new URL('../src/survival/render/radial-fire.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const exports:Record<string,unknown>={};
 new Function('require','module','exports',code)((name:string)=>name==='phaser'?{__esModule:true,default:Phaser}:{fireField,radialFireFalloff,RADIAL_FIRE_FRAME},{exports},exports);
 const install=exports.installRadialFireLight as (scene:unknown,surfaces:unknown)=>{enabled:number|boolean;heat:number;time:number;reveal:number}|null;
 const active:unknown[]=[],surfaces={enableFilters(){return this;},filterCamera:{},filters:{internal:{add:(value:unknown)=>active.push(value)}},filtersFocusContext:false,filtersAutoFocus:false};
 const scene={game:{renderer:{gl:{},renderNodes:{hasNode:(key:string)=>constructors.has(key),addNodeConstructor:(key:string,value:unknown)=>constructors.set(key,value)}}}};
 const controller=install(scene,surfaces)!;assert.ok(controller);assert.equal(active.length,1);assert.equal(surfaces.filtersFocusContext,true);assert.equal(surfaces.filtersAutoFocus,true);
 controller.heat=.75;controller.time=7;
 const Node=exports.RadialFireNode as new(manager:unknown)=>{setupUniforms:(controller:unknown,context:unknown)=>void;source:string};
 const node=new Node({});node.setupUniforms(controller,{width:740,height:300});
 assert.deepEqual(uploaded.get('frameSize'),[1506,640]);
 assert.deepEqual(uploaded.get('lightCenter'),[fireField(.75,7).centerX,fireField(.75,7).centerY]);
 controller.reveal=.25;node.setupUniforms(controller,{width:740,height:300});
 assert.equal(uploaded.get('radius'),fireField(.75,7,.25).radius);
 assert.equal(uploaded.get('intensity'),fireField(.75,7,.25).intensity);
 controller.enabled=false;node.setupUniforms(controller,{width:1506,height:640});assert.equal(uploaded.get('enabled'),0);
 assert.match(node.source,/gl_FragColor=source;return/);assert.doesNotMatch(node.source,/sourceColor\(.*[+-].*uv/);
 assert.equal(install({game:{renderer:{gl:null}}},surfaces),null);
 assert.equal(install(scene,{}),null);
});

test('distant light stays subtle and ordered by distance, with an unchanged center and cutoff',()=>{
 const field=fireField(1,0);
 let previous=Infinity;
 for(let distance=0;distance<=field.radius+20;distance+=2){
  const light=radialFireLightAt(field.centerX+distance,field.centerY,1,0);
  assert.ok(light<=previous+1e-12);previous=light;
 }
 assert.equal(radialFireFalloff(0),0);assert.equal(radialFireFalloff(1),1);
 const near=.1,old=near*near*(3-2*near),next=radialFireFalloff(near);
 assert.ok(next>old);assert.ok(next<.05);
 assert.equal(radialFireLightAt(field.centerX+field.radius,field.centerY,1),field.ambient);
});
