import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {nativeProgress,nativeControlSnapshot,invokeNativeControl,fireControlId,nativeCostInfo,createStudyConsole} from '../../public/survival/adaptation/study-console.js';

const source=name=>fs.readFileSync(new URL('../../public/survival/'+name,import.meta.url),'utf8');
const html=source('index.html'),css=source('adaptation/study-console.css');
function node(id='native'){
 const classes=new Set(),listeners=new Map(),bar={style:{width:'0%'}},label={textContent:''},status={textContent:''};
 return{id,hidden:false,style:{},dataset:{},parentElement:{hidden:true},data:{},bar,label,status,attributes:{},
  classList:{contains:value=>classes.has(value),add:value=>classes.add(value),remove:value=>classes.delete(value)},
  querySelector:selector=>selector==='div.cooldown'||selector==='.field-progress'?bar:selector==='.field-action-label'?label:status,
  addEventListener(type,handler){listeners.set(type,handler);},removeEventListener(type){listeners.delete(type);},listeners,
  setAttribute(key,value){this.attributes[key]=value;},scrollIntoView(){this.scrolls=(this.scrolls||0)+1;}};
}

test('a field click dispatches the actual native Button click handler once, including cooldown and payment',()=>{
 const original=source('script/Button.js'),click=original.match(/\.click\((function\(\) \{[\s\S]*?\n\t\t\t\})\)\s*\.data\("handler"/)[1];
 const button=node(),inventory={wood:2};let paid=0,cooldowns=0;
 button.data.handler=()=>{inventory.wood--;paid++;};button.data.cooldown=10;
 let nativeHandler;
 const jquery=target=>({hasClass:name=>target.classList.contains(name),data:name=>target.data[name],trigger:event=>{assert.equal(event,'click');nativeHandler.call(target);}});
 const Button={cooldown:()=>{cooldowns++;button.classList.add('disabled');button.data.onCooldown=true;button.bar.style.width='100%';}};
 nativeHandler=vm.runInNewContext('('+click+')',{$:jquery,Button});
 const meta=target=>({onCooldown:target.data.onCooldown});
 assert.equal(invokeNativeControl(button,{jquery,readMeta:meta}),true);
 assert.equal(inventory.wood,1);assert.equal(paid,1);assert.equal(cooldowns,1);
 assert.equal(invokeNativeControl(button,{jquery,readMeta:meta}),false);
 assert.equal(inventory.wood,1);assert.equal(paid,1);assert.equal(cooldowns,1);
});

test('own locks and modal blocks prevent dispatch while an offscreen ancestor does not lock an unlocked button',()=>{
 const button=node();let calls=0;const jquery=()=>({trigger(){calls++;}});
 assert.equal(nativeControlSnapshot(button).enabled,true,'ancestor hidden is deliberately ignored');
 assert.equal(invokeNativeControl(button,{jquery,blocked:true}),false);assert.equal(calls,0);
 button.style.display='none';assert.equal(nativeControlSnapshot(button).unlocked,false);
 delete button.style.display;button.hidden=true;assert.equal(nativeControlSnapshot(button).unlocked,false);
 button.hidden=false;
 assert.equal(invokeNativeControl(button,{jquery,travel:()=>button.classList.add('disabled')}),false,'recheck after native onArrival');
 assert.equal(calls,0);
});

test('cooldown mapping reads native percentage width and never uses hidden layout widths',()=>{
 const button=node();button.bar.style.width='73.5%';
 assert.equal(nativeProgress(button,{remaining:0,cooldown:10}),.735);
 assert.deepEqual(nativeControlSnapshot(button,{onCooldown:true}),{unlocked:true,enabled:false,cooling:true,progress:.735});
 button.bar.style.width='0px';assert.equal(nativeProgress(button,{remaining:4,cooldown:10}),.4);
 button.bar.style.width='130%';assert.equal(nativeProgress(button),1);button.bar.style.width='0%';assert.equal(nativeProgress(button),0);
 assert.equal(fireControlId({game:{fire:{value:0}}}),'lightButton');assert.equal(fireControlId({game:{fire:{value:3}}}),'stokeButton');
});

test('fire captions use the real native tooltip costs while preserving the original first free ignition',()=>{
 const button=node('lightButton');button.querySelectorAll=selector=>[{textContent:selector.includes('row_key')?'燃材':'5'}];
 const translate=key=>key==='wood'?'燃材':key;
 assert.deepEqual(nativeCostInfo(button,{state:{stores:{}},translate}),{label:'屋内余材',shortage:false});
 assert.deepEqual(nativeCostInfo(button,{state:{stores:{wood:0}},translate}),{label:'燃材 5',shortage:true});
 assert.equal(nativeCostInfo(button,{state:{stores:{wood:4}},translate}).shortage,true);
 assert.equal(nativeCostInfo(button,{state:{stores:{wood:5}},translate}).shortage,false);
 button.id='stokeButton';button.querySelectorAll=selector=>[{textContent:selector.includes('row_key')?'燃材':'1'}];
 assert.equal(nativeCostInfo(button,{state:{stores:{wood:0}},translate}).shortage,true);
 assert.equal(nativeCostInfo(button,{state:{stores:{wood:1}},translate}).shortage,false);
});

test('workspace reveals before native navigation and automatic transitions scroll only once',()=>{
 const ids=['native-workspace','native-workspace-body','field-pack','field-fire','field-gather','field-traps','field-build','field-workers','field-open-full','field-open-workspace','field-mode','workspace-state','field-wood','field-food'];
 const elements=new Map(ids.map(id=>[id,node(id)])),workspace=elements.get('native-workspace'),body=elements.get('native-workspace-body');workspace.open=false;
 const makeModule=()=>({tab:{length:1},panel:{}}),Room=makeModule(),Outside=makeModule(),Path=makeModule(),World=makeModule(),Space=makeModule(),Ship=makeModule(),Fabricator=makeModule();
 let event=null,travelCalls=0,timer;
 const doc={getElementById:id=>elements.get(id)||null,querySelector:()=>null};
 const win={Room,Outside,Path,World,Space,Ship,Fabricator,State:{game:{fire:{value:0}},stores:{}},Events:{activeEvent:()=>event},Engine:{activeModule:Room,travelTo(module){assert.equal(workspace.open,true);assert.equal(body.inert,false);this.activeModule=module;travelCalls++;}},
  setInterval:callback=>{timer=callback;return 1;},clearInterval(){},requestAnimationFrame:fn=>fn(),addEventListener(){}};
 const ui=createStudyConsole({document:doc,window:win});assert.equal(workspace.open,false);assert.equal(body.inert,true);assert.equal(body.attributes['aria-hidden'],'true');
 elements.get('field-pack').listeners.get('click')();assert.equal(travelCalls,1);assert.equal(workspace.open,true);assert.equal(body.inert,false);
 const first=workspace.scrolls;timer();timer();assert.equal(workspace.scrolls,first,'same-module ticks do not steal scrolling');
 win.Engine.activeModule=World;timer();assert.equal(workspace.scrolls,first+1);timer();assert.equal(workspace.scrolls,first+1);
 win.Engine.activeModule=Ship;workspace.open=false;timer();assert.equal(workspace.open,true);assert.equal(elements.get('field-mode').textContent,'TRANSPORT / 运输艇');
 win.Engine.activeModule=Room;workspace.open=false;event={};timer();assert.equal(workspace.open,true);assert.equal(body.inert,false);ui.destroy();
});

test('the study shell has one log/status node and keeps measured native geometry outside a closed details subtree',()=>{
 assert.equal([...html.matchAll(/id="scene-log-slot"/g)].length,1);assert.equal([...html.matchAll(/id="port-status"/g)].length,1);
 assert.match(html,/<details class="native-workspace"[^>]*>[\s\S]*?<\/summary><\/details><section id="native-workspace-body"/);
 assert.equal(/<details class="native-workspace"[^>]*\bopen\b/.test(html),false);
 assert.match(css,/#native-workspace:not\(\[open\]\)\+#native-workspace-body\{display:block;position:fixed;left:-12000px;top:0;width:706px;visibility:hidden;pointer-events:none/);
 assert.match(css,/\.native-workspace-body \.legacy-card #wrapper\{width:700px/);
 assert.match(css,/\.play-layout\.study-layout\{display:grid;grid-template-columns:minmax\(0,1\.62fr\) minmax\(300px,1fr\)/);
 assert.match(html,/id="field-portrait" width="160" height="184"/);
 assert.match(css,/@media\(max-width:640px\)/);
});
