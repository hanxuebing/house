import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import path from'node:path';import vm from'node:vm';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';
const work=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.resolve(work,'../public/survival'),assets=path.join(root,'assets/crowd');
const read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
function chain(){const o={length:0};const p=new Proxy(o,{get(t,k){if(k in t)return t[k];if(k==='then')return undefined;return()=>p;}});return p;}
function native(){
 const empty=chain(),$=arg=>typeof arg==='function'?undefined:empty;
 $.extend=function(...args){if(args[0]===true)return structuredClone(args.at(-1));return Object.assign({},...args);};$.isEmptyObject=o=>!o||!Object.keys(o).length;$.inArray=(x,a)=>a.indexOf(x);$.each=(o,fn)=>Object.entries(o).forEach(([k,v])=>fn(k,v));
 $.Callbacks=()=>{const list=[];return{add:fn=>list.push(fn),fire:value=>list.forEach(fn=>fn(value)),remove:fn=>{const i=list.indexOf(fn);if(i>=0)list.splice(i,1);}};};
 const storage={gameState:'OTHER_GAME',untouched:'KEEP',removeItem(k){delete this[k];}};
 const c={console,$,jQuery:$,State:{version:1.3,game:{population:0,workers:{},buildings:{}},stores:{},features:{},character:{},income:{},outfit:{}},_:s=>s,oldIE:false,lang:'zh_cn',Storage:function(){},localStorage:storage,location:{search:'',reload(){}},navigator:{userAgent:'unit-test'},document:{},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},Base64:{},Space:{},Prestige:{get:()=>({}),set(){}},AudioLibrary:{},AudioEngine:new Proxy({},{get:()=>()=>{}}),Notifications:{notify(){}},Button:{setDisabled(){},cooldown(){},clearCooldown(){}},Header:{addLocation:()=>empty}};
 c.window=c;vm.createContext(c);
 for(const file of ['script/engine.js','script/state_manager.js','script/room.js','script/outside.js','script/world.js','script/path.js'])vm.runInContext(read(file),c,{filename:file,timeout:5000});
 c.Engine.log=()=>{};c.Engine.event=()=>{};c.Engine.saveGame=()=>{};c.Engine.setTimeout=()=>1;c.Engine.updateOuterSlider=()=>{};c.Room.compassTooltip=()=>{};c.Room.updateIncomeView=()=>{};
 return c;
}
test('native pinned source files retained; only documented engine adaptation differs',()=>{
 const lock=JSON.parse(fs.readFileSync(path.join(work,'upstream-lock.json'),'utf8'));
 const entries=lock.files||lock;
 assert.equal(entries.length,56);
 for(const file of entries){
  let bytes=fs.readFileSync(path.join(root,file.path==='index.html'?'upstream-index.html':file.path));
  if(file.path==='script/engine.js'){
   let text=bytes.toString();text=text.replaceAll("localStorage['district17-survival-state-v1']",'localStorage.gameState').replace("localStorage.removeItem('district17-survival-state-v1');",'localStorage.clear();').replace("localStorage['district17-survival-language'] = lang;",'localStorage.lang = lang;').replace('// Ember port: audio assets are not bundled; no sound solicitation.','setTimeout(notifyAboutSound, 3000);');bytes=Buffer.from(text);
  }
  const digest=createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
  assert.equal(digest,file.gitBlob,file.path);
 }
});
test('native map generation, landmarks and exploration fog are operational',()=>{
 const c=native();c.World.init();const map=c.State.game.world.map,mask=c.State.game.world.mask;assert.equal(map.length,61);assert.equal(map[30][30],c.World.TILE.VILLAGE);assert.ok(map.every(row=>row.length===61&&row.every(t=>typeof t==='string')));
 for(const tile of ['I','C','S','W','X'])assert.equal(c.World.mapSearch(tile,map).length,1,tile);
 const count=()=>mask.flat().filter(Boolean).length,before=count();assert.ok(before<30);c.World.lightMap(35,30,mask);assert.ok(count()>before);assert.equal(mask[35][30],true);
});
test('native backpack weight, upgrades and supplies retain their original mechanics',()=>{
 const c=native();c.Path.outfit={'cured meat':2,'rifle':1,'bullets':10};assert.equal(c.Path.getCapacity(),10);assert.equal(c.Path.getFreeSpace(),2);c.State.stores.rucksack=1;assert.equal(c.Path.getCapacity(),20);c.State.stores['cargo drone']=1;assert.equal(c.Path.getCapacity(),110);
 c.World.foodMove=1;c.World.waterMove=0;c.World.water=10;c.World.health=4;c.World.setHp=n=>{c.World.health=n;};c.World.setWater=n=>{c.World.water=n;};c.World.updateSupplies=()=>{};assert.equal(c.World.useSupplies(),true);assert.equal(c.Path.outfit['cured meat'],1);assert.equal(c.World.water,9);
});
test('native safe return commits discoveries and resources; death discards this expedition',()=>{
 const c=native();c.World.init();const oldMask=structuredClone(c.State.game.world.mask);c.World.state=structuredClone(c.State.game.world);c.World.state.mask[0][0]=true;c.Path.outfit={wood:7,'cured meat':2};c.Path.onArrival=()=>{};c.World.goHome();assert.equal(c.State.game.world.mask[0][0],true);assert.equal(c.State.stores.wood,7);assert.equal(c.World.state,null);
 c.State.game.world.mask=oldMask;c.World.state=structuredClone(c.State.game.world);c.World.state.mask[0][0]=true;c.World.dead=false;c.Path.outfit={wood:9};c.World.die();assert.equal(c.World.state,null);assert.equal(Object.keys(c.Path.outfit).length,0);assert.equal(c.State.game.world.mask[0][0],undefined);assert.equal(c.State.stores.wood,7);
});
test('native housing capacity, arrivals, increasing costs and production inputs remain active',()=>{
 const c=native();c.State.game.buildings.hut=2;assert.equal(c.Outside.getMaxPopulation(),8);assert.equal(c.Room.Craftables.hut.cost().wood,200);c.Outside.increasePopulation();assert.ok(c.State.game.population>0&&c.State.game.population<=8);
 c.State.stores={wood:5,meat:5};c.State.income={charcutier:{delay:10,stores:{wood:-5,meat:-5,'cured meat':1}}};c.$SM.collectIncome();assert.equal(c.State.stores.wood,0);assert.equal(c.State.stores.meat,0);assert.equal(c.State.stores['cured meat'],1);c.State.income.charcutier.timeLeft=0;c.$SM.collectIncome();assert.equal(c.State.stores['cured meat'],1);
});
test('new save and restart cannot clear the original game or other origin saves',()=>{
 const c=native();const saveSource=read('script/engine.js');assert.ok(!saveSource.includes('localStorage.clear()'));assert.ok(!saveSource.includes('localStorage.gameState'));
 const saveBody=saveSource.match(/saveGame: function\(\) \{([\s\S]*?)\n    \},/)[0];vm.runInContext('Object.assign(Engine,{'+saveBody.replace(/,\s*$/,'')+'});',c);
 c.Engine.saveGame();assert.ok(c.localStorage['district17-survival-state-v1']);assert.equal(c.localStorage.gameState,'OTHER_GAME');c.Engine.deleteSave(true);assert.equal(c.localStorage.gameState,'OTHER_GAME');assert.equal(c.localStorage.untouched,'KEEP');assert.equal(c.localStorage['district17-survival-state-v1'],undefined);
});

test('native combat healing consumes carried medicine and clamps health without free recovery',()=>{
 const c=native();vm.runInContext(read('script/events.js'),c);c.Events.activeEvent=()=>false;c.World.updateSupplies=()=>{};
 c.Path.outfit={medicine:1};c.World.health=3;const max=c.World.getMaxHealth();
 c.Events.doHeal('medicine',20,chain());assert.equal(c.Path.outfit.medicine,0);assert.equal(c.World.health,max);
 c.World.health=2;c.Events.doHeal('medicine',20,chain());assert.equal(c.World.health,2);
});

test('native ship repairs spend alloy and the original flying module receives liftoff',()=>{
 const c=native();for(const file of ['script/ship.js','script/space.js'])vm.runInContext(read(file),c);
 c.$SM.setM('game.spaceShip',{hull:0,thrusters:1});assert.equal(c.Ship.reinforceHull(),false);
 c.$SM.set('stores["alien alloy"]',3);c.Ship.reinforceHull();c.Ship.upgradeEngine();
 assert.equal(c.$SM.get('stores["alien alloy"]'),1);assert.equal(c.Ship.getMaxHull(),1);assert.equal(c.Space.getSpeed(),5);
 let entered=0;c.Space.onArrival=()=>entered++;c.Ship.liftOff();assert.equal(entered,1);assert.equal(c.Engine.activeModule,c.Space);
 assert.equal(typeof c.Space.moveShip,'function');assert.equal(typeof c.Space.startAscent,'function');
});

test('native fabricator retains blueprint gates and real material payments',()=>{
 const c=native();vm.runInContext(read('script/fabricator.js'),c);const fabricator=vm.runInContext('Fabricator',c);
 assert.ok(!fabricator.canFabricate('hypo'));c.$SM.set('character.blueprints.hypo',true);assert.equal(fabricator.canFabricate('hypo'),true);
 const button={},base=c.$;c.$=Object.assign(arg=>arg===button?{attr:()=> 'energy blade'}:base(arg),base);
 assert.equal(fabricator.fabricate(button),false);assert.equal(c.$SM.get('stores["energy blade"]',true),0);
 c.$SM.set('stores["alien alloy"]',2);fabricator.fabricate(button);assert.equal(c.$SM.get('stores["alien alloy"]'),1);assert.equal(c.$SM.get('stores["energy blade"]'),1);
});
