import test from'node:test';
import assert from'node:assert/strict';

test('the actual CRT node defaults to its old effect and disables only for explicit zero or false',async()=>{
 const previous=globalThis.Phaser,constructors=new Map(),attached=[],uniforms=new Map();
 class BaseFilterShader{constructor(name,manager,unused,fragment){this.name=name;this.fragment=fragment;this.programManager={setUniform:(key,value)=>uniforms.set(key,value)};}}
 globalThis.Phaser={Renderer:{WebGL:{RenderNodes:{BaseFilterShader}}},Filters:{Controller:class{constructor(camera,name){this.camera=camera;this.name=name;}}}};
 try{
  const{installPixelFilters,PIXEL_CRT_FRAGMENT}=await import('../../public/js/pixel-filter.js');
  const camera={filters:{internal:{add:value=>attached.push(value)}}};
  const renderer={gl:{},renderNodes:{hasNode:name=>constructors.has(name),addNodeConstructor:(name,type)=>constructors.set(name,type)}};
  const{neon}=installPixelFilters({game:{renderer},cameras:{main:camera}});
  assert.deepEqual(attached,[neon]);assert.equal(neon.enabled,1);
  assert.deepEqual({strength:neon.strength,time:neon.time,crt:neon.crt,softness:neon.softness},{strength:1.05,time:0,crt:.45,softness:.18});
  const Node=constructors.get(neon.name),node=new Node({});assert.equal(node.fragment,PIXEL_CRT_FRAGMENT);
  const upload=()=>{uniforms.clear();node.setupUniforms(neon,{width:960,height:640});return Object.fromEntries(uniforms);};
  assert.deepEqual(upload(),{enabled:1,resolution:[960,640],strength:1.05,time:0,crt:.45,softness:.18});
  for(const value of [0,false]){neon.enabled=value;assert.equal(upload().enabled,0,String(value));}
  for(const value of [1,true,null,undefined,NaN,'0']){neon.enabled=value;assert.equal(upload().enabled,1,String(value));}
  delete neon.enabled;assert.equal(upload().enabled,1,'legacy callers without the property retain the original effect');
  Object.assign(neon,{enabled:0,softness:10});assert.equal(upload().enabled,0);assert.equal(upload().softness,.6,'existing uniform bounds remain unchanged');
  assert.equal(installPixelFilters({game:{renderer:{gl:null}}}),null);
 }finally{if(previous===undefined)delete globalThis.Phaser;else globalThis.Phaser=previous;}
});

test('the shader bypass returns untouched RGBA before curvature, grain, glow or color-floor processing',async()=>{
 const previous=globalThis.Phaser;
 globalThis.Phaser??={Renderer:{WebGL:{RenderNodes:{BaseFilterShader:class{}}}}};
 try{
 const{PIXEL_CRT_FRAGMENT}=await import('../../public/js/pixel-filter.js');
 assert.match(PIXEL_CRT_FRAGMENT,/uniform float enabled;/);
 const main=PIXEL_CRT_FRAGMENT.slice(PIXEL_CRT_FRAGMENT.indexOf('void main(){')+'void main(){'.length);
 const bypass=/^\s*if\(enabled<\.5\)\{gl_FragColor=texture2D\(uMainSampler,outTexCoord\);return;\}/;
 assert.match(main,bypass,'the first main statement is an exact source-texture return');
 const originalBranch=main.replace(bypass,'');
 assert.match(originalBranch,/^\s*vec2 d=1\.0\/resolution;/);
 for(const retained of ['centered*dot(centered,centered)*.004*crt','float diffusion=softness*.22','glow*strength*.32','float scan=.976+.024','grain(floor(outTexCoord*resolution)','max(color,vec3(.0015,.004,.006))'])assert.ok(originalBranch.includes(retained),retained);
 }finally{if(previous===undefined)delete globalThis.Phaser;else globalThis.Phaser=previous;}
});
