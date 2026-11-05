import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const asset=name=>fs.readFileSync(new URL('../public/survival/adaptation/'+name,import.meta.url),'utf8');
const flush=async()=>{for(let index=0;index<10;index++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};

function target(){
 const listeners=new Map();
 return{listeners,addEventListener(type,handler){const list=listeners.get(type)||new Set();list.add(handler);listeners.set(type,list);},removeEventListener(type,handler){listeners.get(type)?.delete(handler);},emit(type,event={}){for(const handler of [...(listeners.get(type)||[])])handler(event);},listenerCount(){return[...listeners.values()].reduce((sum,list)=>sum+list.size,0);}};
}
function harness({deferModules=false,deferScene=false,withBridge=true}={}){
 const registered=[],ready=[],timers=new Set(),media=Object.assign(target(),{matches:false});
 let hostDisposed=false,nativeInits=0,destroys=0,sceneOptions=null;
 const modules=deferred(),scene=deferred(),nodes=new Map(),dialogs=[];
 const element=id=>{
  if(nodes.has(id))return nodes.get(id);
  const node=Object.assign(target(),{id,value:'',textContent:'',checked:true,disabled:false,open:false,append(){},showModal(){this.open=true;},close(){this.open=false;this.emit('close');}});
  nodes.set(id,node);return node;
 };
 for(const id of ['display-dialog','key-dialog','resident-dialog','intel-dialog'])dialogs.push(element(id));
 element('intel-list').childElementCount=0;element('intel-list').replaceChildren=()=>{};
 const actions=['offer','explain','scout','followup'].map(action=>Object.assign(element('action-'+action),{dataset:{residentAction:action}}));
 const document=Object.assign(target(),{hidden:false,getElementById:element,querySelectorAll(selector){if(selector==='dialog')return dialogs;if(selector==='[data-resident-action]')return actions;return[];},createElement:()=>element('created')});
 const state={game:{population:1,fire:{value:1},buildings:{}},emberSociety:{seed:1,roster:[{id:1}]}};
 const resident={id:1,appearance:'一个幸存者'};
 const decisions={districtState:()=>({introduced:true,elapsed:1,reports:[]}),advanceDistrict:()=>[],activeDay:()=>1,memorySummary:()=>'',reportText:()=>'',prepareInteraction:()=>({ok:true}),localReaction:()=> 'assist',decisionPayload:()=>({}),settlePrepared:()=>({ok:true,rewards:{},message:'回应'})};
 let reactionRequest=null;
 const client={requestReaction:options=>{reactionRequest=options;return new Promise(()=>{});}};
 const sceneModule={createCamp:options=>{sceneOptions=options;return{destroy(){destroys++;}};}};
 const fakeImport=path=>{
  if(path==='./camp-scene.js')return deferScene?scene.promise:Promise.resolve(sceneModule);
  const value=path==='./society.js'?{reconcileSociety:()=>({roster:[resident],added:[]})}:path==='./interactions.js'?decisions:client;
  return deferModules?modules.promise.then(()=>value):Promise.resolve(value);
 };
 const context=vm.createContext(Object.assign(target(),{console,document,Engine:{init(){nativeInits++;},saveGame(){},keyLock:false},Space:{showExpansionEnding(){}},AudioEngine:{},Events:{activeEvent:()=>false},Notifications:{notify(){}},State:state,World:{},Path:{},Outside:{},Ship:{},Fabricator:{},_:text=>text,$SM:{fireUpdate(){}},matchMedia:()=>media,AbortController,crypto:{randomUUID:()=> 'bridge-request'},performance:{now:()=>0},location:{reload(){}},setInterval(callback){timers.add(callback);return callback;},clearInterval(callback){timers.delete(callback);},__import:fakeImport,__houseBridge:{registerCleanup(fn){registered.push(fn);},isDisposed:()=>hostDisposed,onReady(game){ready.push(game);}}}));
 context.window=context;if(!withBridge)delete context.__houseBridge;
 // Only replace the import syntax so the VM can deterministically delay network modules.
 // Every lifecycle branch and handler still executes the production bootstrap body.
 vm.runInContext(asset('bootstrap.js').replaceAll('import(', '__import('),context,{filename:'bootstrap.js'});
 const dispose=()=>{hostDisposed=true;for(const cleanup of registered)cleanup();};
 return{context,nodes,document,media,timers,ready,modules,scene,sceneModule,resident,dispose,element,get nativeInits(){return nativeInits;},get destroys(){return destroys;},get sceneOptions(){return sceneOptions;},get reactionRequest(){return reactionRequest;}};
}

test('Vue disposal before dependency imports settle never starts the overlay or creates a scene',async()=>{
 const h=harness({deferModules:true});
 h.context.Engine.init();assert.equal(h.nativeInits,1);
 h.dispose();h.modules.resolve();await flush();
 assert.equal(h.timers.size,0);assert.equal(h.ready.length,0);assert.equal(h.sceneOptions,null);
 h.context.Engine.init();assert.equal(h.nativeInits,1,'disposed bootstrap cannot initialize native rules again');
 assert.equal(h.context.listenerCount(),0);
});

test('disposal while scene import is pending prevents a detached Phaser canvas',async()=>{
 const h=harness({deferScene:true});h.context.Engine.init();await flush();
 assert.equal(h.timers.size,1);h.dispose();assert.equal(h.timers.size,0);
 h.scene.resolve(h.sceneModule);await flush();assert.equal(h.sceneOptions,null);assert.equal(h.ready.length,0);
 assert.equal(h.media.listenerCount(),0);assert.equal(h.document.listenerCount(),0);
});

test('Vue teardown aborts an in-flight Jev request, releases handlers and destroys the game once',async()=>{
 const h=harness();h.context.Engine.init();await flush();
 assert.equal(h.ready.length,1);assert.ok(h.sceneOptions);
 h.element('port-api-key').value='memory-only-key';h.element('key-apply').onclick();
 assert.equal(h.element('port-api-key').value,'');
 h.sceneOptions.onSelect(h.resident);h.element('action-explain').onclick();await flush();
 assert.equal(h.reactionRequest.key,'memory-only-key');assert.equal(h.reactionRequest.signal.aborted,false);
 h.dispose();assert.equal(h.reactionRequest.signal.aborted,true);assert.equal(h.reactionRequest.isCurrent(),false);
 assert.equal(h.destroys,1);assert.equal(h.timers.size,0);assert.equal(h.media.listenerCount(),0);assert.equal(h.document.listenerCount(),0);assert.equal(h.context.listenerCount(),0);
 assert.equal(h.element('port-settings').onclick,undefined);assert.equal(h.element('action-explain').onclick,undefined);
 h.dispose();h.context.emit('pagehide');assert.equal(h.destroys,1,'pagehide after Vue unmount is idempotent');
});

test('the standalone entry still releases its scene and interval on pagehide',async()=>{
 const h=harness({withBridge:false});
 h.context.Engine.init();await flush();h.context.emit('pagehide');
 assert.equal(h.destroys,1);assert.equal(h.timers.size,0);assert.equal(h.context.listenerCount(),0);
});

test('the thermal instrument registers an idempotent Vue disposer and does not update after unmount',()=>{
 let dispose,interval,cleared=0,points=0;
 const window=target(),scope={dataset:{}},label={},value={},trace={setAttribute(){points++;}};
 const nodes={'thermal-instrument':scope,'thermal-level':label,'thermal-value':value,'thermal-trace':trace};
 const context=vm.createContext({document:{hidden:false,getElementById:id=>nodes[id]},window,State:{game:{fire:{value:3}}},setInterval(fn){interval=fn;return 7;},clearInterval(id){assert.equal(id,7);cleared++;},__houseBridge:{isDisposed:()=>false,registerCleanup(fn){dispose=fn;}}});
 vm.runInContext(asset('terminal-readout.js').replaceAll('export ',''),context);
 assert.equal(label.textContent,'燃烧');assert.equal(points,1);
 dispose();dispose();interval();window.emit('pagehide');assert.equal(cleared,1);assert.equal(points,1);assert.equal(window.listenerCount(),0);
});

test('already disposed hosts do not install instruments, portrait fetches or control observers',()=>{
 for(const name of ['terminal-readout.js','terminal-portrait.js','study-console.js']){
  const source=asset(name).replace(/^import .*?;\s*/m,'').replaceAll('export ','');
  const context=vm.createContext({document:{getElementById(){throw Error('disposed DOM should not be read');}},__houseBridge:{isDisposed:()=>true}});
  vm.runInContext(source,context,{filename:name});
 }
});
