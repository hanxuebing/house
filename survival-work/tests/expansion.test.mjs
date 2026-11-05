import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function endingHarness(beacon){
 let time=0,serial=0;const tasks=[],observers=[],animations=[];
 const schedule=(callback,delay)=>{tasks.push({id:++serial,at:time+delay,callback});return serial;};
 class Node{
  constructor(tag='div',text=''){this.tag=tag;this.text=text;this.innerHTML=text;this.classes=new Set();this.children=[];this.parent=null;}
  querySelectorAll(selector){const cls=selector.slice(1),found=[];for(const child of this.children){if(child.classes.has(cls))found.push(child);found.push(...child.querySelectorAll(selector));}return found;}
  replaceChildren(...children){this.children=children;this.innerHTML=children.map(child=>child.tag==='br'?'<br>':child.text).join('');}
 }
 const body=new Node('body');
 const document={querySelectorAll:selector=>body.querySelectorAll(selector),createElement:tag=>new Node(tag),createTextNode:text=>new Node('#text',text)};
 class Query{
  constructor(node){this.node=node;}
  addClass(cls){this.node.classes.add(cls);return this;}
  html(text){this.node.innerHTML=text;return this;}
  text(text){this.node.innerHTML=text;this.node.text=text;return this;}
  appendTo(parent){
   const target=parent==='body'?body:parent.node;this.node.parent=target;target.children.push(this.node);
   for(const observer of observers)if(observer.active&&(observer.target===target||observer.options.subtree&&observer.target.querySelectorAll('.outro').includes(this.node)))observer.callback([{addedNodes:[this.node]}]);
   return this;
  }
  animate(properties,duration,easing,complete){animations.push({node:this.node,properties,duration});if(typeof complete==='function')schedule(complete,duration);return this;}
  remove(){const siblings=this.node.parent?.children,index=siblings?.indexOf(this.node);if(index>=0)siblings.splice(index,1);return this;}
 }
 class Observer{
  constructor(callback){this.callback=callback;observers.push(this);}
  observe(target,options){this.target=target;this.options=options;this.active=true;}
  disconnect(){this.active=false;}
 }
 const buttons=[],$=value=>new Query(typeof value==='string'?new Node():value);
 const context=vm.createContext({console,document,MutationObserver:Observer,Engine:{init(){}},$,$SM:{get:()=>beacon?1:0},_:text=>text,Button:{Button:options=>{buttons.push(options);return new Query(new Node('button'));}},setTimeout:schedule,Promise,Set,Map});
 const source=path=>fs.readFileSync(new URL('../../public/survival/'+path,import.meta.url),'utf8');
 vm.runInContext(source('script/space.js'),context,{filename:'native-space.js'});
 const native=context.Space.showExpansionEnding;
 vm.runInContext(source('adaptation/bootstrap.js'),context,{filename:'district-bootstrap.js'});
 async function advance(target){
  while(true){tasks.sort((a,b)=>a.at-b.at);const next=tasks[0];if(!next||next.at>target)break;tasks.shift();time=next.at;next.callback();await Promise.resolve();}
  time=target;await Promise.resolve();await Promise.resolve();
 }
 return{context,document,body,tasks,buttons,observers,animations,advance,native};
}

test('without the native fleet beacon, the translated expansion ending resolves without creating an outro or scheduling scenes',async()=>{
 const h=endingHarness(false);await h.context.Space.showExpansionEnding();
 assert.equal(h.document.querySelectorAll('.outroContainer').length,0);assert.equal(h.tasks.length,0);assert.equal(h.buttons.length,0);
});

test('the actual four native outro nodes become nuclear-survival Chinese while branch timing and the wait handler stay intact',async()=>{
 const h=endingHarness(true);let done=false;
 const finished=h.context.Space.showExpansionEnding().then(()=>{done=true;});
 assert.deepEqual(h.tasks.map(task=>task.at),[2000,7000,14000,17000,19500]);
 const container=h.document.querySelectorAll('.outroContainer')[0];assert.ok(container);assert.equal(h.observers.length,1);
 await h.advance(1999);assert.equal(container.querySelectorAll('.outro').length,0);
 await h.advance(2000);assert.match(container.querySelectorAll('.outro')[0].innerHTML,/运输艇.*<br>旧避难坐标/);
 await h.advance(7000);assert.match(container.querySelectorAll('.outro')[1].innerHTML,/核战前留下的轨道避难船队/);
 await h.advance(14000);assert.equal(container.querySelectorAll('.outro')[2].innerHTML,'舱内的空气一点点耗尽。');
 await h.advance(17000);assert.equal(container.querySelectorAll('.outro')[3].innerHTML,'这只救生舱很冷。');
 for(const node of container.querySelectorAll('.outro'))assert.equal(/the beacon|the air|the capsule|wanderer/.test(node.innerHTML),false);
 assert.equal(h.animations.filter(animation=>animation.properties.opacity===1).length,4);
 await h.advance(19500);assert.equal(h.buttons.length,1);assert.equal(h.buttons[0].id,'wait-btn');assert.equal(done,false);
 const button={disabled:false,addClass(name){this.disabled=name==='disabled';return this;}};h.buttons[0].click(button);assert.equal(button.disabled,true);
 await h.advance(24499);assert.equal(h.document.querySelectorAll('.outroContainer').length,1);assert.equal(done,false);
 await h.advance(24500);assert.equal(h.document.querySelectorAll('.outroContainer').length,0);assert.equal(done,false);
 await h.advance(27500);await finished;assert.equal(done,true);assert.equal(h.observers[0].active,false);
});
