/* District 17 integration. Original MPL-2.0 simulation remains in script/. */
(function(){
 'use strict';
 // The Vue host owns teardown. The standalone entry still tears down on pagehide.
 const bridge=globalThis.__houseBridge,cleanups=[];
 let disposed=false,started=false;
 const isDisposed=()=>disposed||bridge?.isDisposed?.()===true;
 const ownCleanup=cleanup=>{if(isDisposed())cleanup();else cleanups.push(cleanup);};
 function dispose(){
  if(disposed)return;disposed=true;
  for(const cleanup of cleanups.splice(0).reverse())cleanup();
 }
 bridge?.registerCleanup(dispose);
 if(typeof window!=='undefined'){
  window.addEventListener('pagehide',dispose,{once:true});
  ownCleanup(()=>window.removeEventListener('pagehide',dispose));
 }
 const listen=(target,type,handler,options)=>{target.addEventListener(type,handler,options);ownCleanup(()=>target.removeEventListener(type,handler,options));};
 const assign=(target,property,handler)=>{const previous=target[property];target[property]=handler;ownCleanup(()=>{if(target[property]===handler)target[property]=previous;});};
 // Translate only the four nodes created by this optional native ending.
 // Its beacon branch, timers, wait-button handler and Promise remain native.
 const nativeExpansionEnding=Space.showExpansionEnding;
 const expansionCopy=new Map([
  ['the beacon pulses gently as the ship glides through space.<br>coordinates are locked. nothing to do but wait.',['信标轻轻闪烁，运输艇离开了笼罩地面的灰。','旧避难坐标已经锁定，现在只剩等待。']],
  ['the beacon glows a solid blue, and then goes dim. the ship slows.<br>gradually, the vast wanderer homefleet comes into view.<br>massive worldships drift unnaturally through clouds of debris, scarred and dead.',['信标变为蓝色，又慢慢黯淡。运输艇开始减速。','核战前留下的轨道避难船队，逐渐出现在舷窗之外。','庞大的船体静默地漂在残骸之间。它们也没有等到地面的关停指令。']],
  ['the air is running out.',['舱内的空气一点点耗尽。']],
  ['the capsule is cold.',['这只救生舱很冷。']]
 ]);
 Space.showExpansionEnding=function(...args){
  if(isDisposed())return Promise.resolve();
  const before=new Set(document.querySelectorAll('.outroContainer')),result=nativeExpansionEnding.apply(this,args),observers=[];
  for(const container of document.querySelectorAll('.outroContainer'))if(!before.has(container)){
   const translate=()=>{for(const node of container.querySelectorAll('.outro')){
    const paragraphs=expansionCopy.get(node.innerHTML);if(!paragraphs)continue;
    const children=[];paragraphs.forEach((text,index)=>{if(index)children.push(document.createElement('br'));children.push(document.createTextNode(text));});node.replaceChildren(...children);
   }};
   if(typeof MutationObserver==='function'){const observer=new MutationObserver(translate);observer.observe(container,{childList:true,subtree:true});observers.push(observer);}translate();
  }
  const disconnect=()=>observers.forEach(observer=>observer.disconnect());ownCleanup(disconnect);
  return Promise.resolve(result).finally(disconnect);
 };
 const nativeInit=Engine.init;
 Engine.init=function(options){
  if(isDisposed())return;
  for(const name of Object.keys(AudioEngine))if(typeof AudioEngine[name]==='function')AudioEngine[name]=function(){};
  AudioEngine.isAudioContextRunning=()=>true;
  Events.Marketing=[];Engine.event=function(){};Engine.isMobile=()=>false;
  const nativeNotify=Notifications.notify;
  Notifications.notify=function(module,text,noQueue){if(String(text).includes('__EMBER_ARRIVAL__'))return;return nativeNotify.call(this,module,text,noQueue);};
  Notifications.clearHidden=function(){document.querySelectorAll('#notifications .notification').forEach((node,index)=>{if(index>=24)node.remove();});};
  nativeInit.call(this,options);
  document.getElementById('scene-log-slot').append(document.getElementById('notifications'));
  document.querySelectorAll('.menu .menuBtn').forEach(node=>{if(node.textContent===_('share.'))node.remove();});
  Promise.all([import('./society.js'),import('./interactions.js'),import('./decision-client.js')]).then(([society,decisions,client])=>{if(!isDisposed())start(society,decisions,client);}).catch(showError);
 };
 function showError(error){if(isDisposed())return;console.error('District 17 integration:',error?.message||'unknown');const output=document.getElementById('port-error');if(output)output.textContent='附加画面暂未载入，文字玩法仍可继续。';}
 function start({reconcileSociety},decisions,{requestReaction}){
  if(isDisposed()||started)return;started=true;
  const {districtState,advanceDistrict,activeDay,interactionStatus,prepareInteraction,localReaction,settlePrepared,decisionPayload,memorySummary,reportText}=decisions;
  let roster=[],key='',selected=null,pending=null,scene=null,interval=null,requestVersion=0,lastState=State,lastClock=performance.now(),lastReportSignature='';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),display={ascii:true,motion:!reduced.matches,background:.05,reduced:reduced.matches};
  const byId=id=>document.getElementById(id),dialogs=Array.from(document.querySelectorAll('dialog')),locks=new WeakMap();
  function open(dialog){
   if(!dialog||dialog.open||dialogs.some(other=>other.open))return false;
   locks.set(dialog,!!Engine.keyLock);Engine.keyLock=true;Engine.keyPressed=false;dialog.showModal();return true;
  }
  function setBusy(busy){document.querySelectorAll('[data-resident-action]').forEach(button=>{button.disabled=busy;});byId('resident-proposal').disabled=busy;byId('resident-leave').textContent=busy?'结束这段交谈':'回到炉边';}
  function cancelPending(){requestVersion++;pending?.abort();pending=null;setBusy(false);}
  ownCleanup(()=>{clearInterval(interval);cancelPending();key='';selected=null;scene?.destroy(true);scene=null;byId('port-api-key').value='';});
  for(const dialog of dialogs)listen(dialog,'close',()=>{
   Engine.keyLock=dialogs.some(other=>other.open)||!!Events.activeEvent()||!!locks.get(dialog);
   locks.delete(dialog);
   if(dialog.id==='resident-dialog'){cancelPending();selected=null;byId('resident-proposal').value='';}
  });
  listen(document,'keydown',event=>{if(dialogs.some(dialog=>dialog.open)&&event.key!=='Escape')event.stopPropagation();},true);
  listen(document,'keyup',event=>{if(dialogs.some(dialog=>dialog.open))event.stopPropagation();},true);
  assign(byId('port-settings'),'onclick',()=>open(byId('display-dialog')));
  assign(byId('port-key'),'onclick',()=>open(byId('key-dialog')));
  assign(byId('key-apply'),'onclick',()=>{cancelPending();key=byId('port-api-key').value.trim();byId('port-api-key').value='';byId('key-status').textContent=key?'本页已保存Key；只有主动交涉时才调用。':'当前使用本地判断，全部玩法照常开放。';});
  assign(byId('key-clear'),'onclick',()=>{cancelPending();key='';byId('port-api-key').value='';byId('key-status').textContent='Key已清除，当前使用本地判断。';});
  listen(byId('key-dialog'),'close',()=>{byId('port-api-key').value='';});
  assign(byId('port-ascii'),'onchange',event=>{display.ascii=event.target.checked;});
  byId('port-motion').checked=display.motion;assign(byId('port-motion'),'onchange',event=>{display.motion=event.target.checked;});
  assign(byId('port-background'),'oninput',event=>{display.background=Number(event.target.value);});
  listen(reduced,'change',event=>{display.reduced=event.matches;});
  function moduleName(){
   for(const[name,module]of [['world',World],['path',Path],['outside',Outside],['ship',Ship],['space',Space],['fabricator',Fabricator]])if(Engine.activeModule===module)return name;
   return'room';
  }
  function snapshot(){
   const module=moduleName(),data=districtState(State),position=World.curPos;
   return{population:Number(State.game?.population)||0,fire:Number(State.game?.fire?.value)||0,builder:Number(State.game?.builder?.level??-1),buildings:State.game?.buildings||{},roster,away:module==='world',module,location:module==='world'&&Array.isArray(position)?{x:position[0],y:position[1]}:null,elapsed:data.elapsed,day:activeDay(State),options:display};
  }
  function renderIntel(){
   const data=districtState(State),button=byId('port-intel'),list=byId('intel-list');
   if(button)button.hidden=!State.game?.world?.map&&!data.reports.length;
   if(!list)return;
   const signature=data.reports.map(report=>[report.id,report.detail,report.verified].join(':')).join('|');
   if(signature===lastReportSignature&&list.childElementCount)return;
   lastReportSignature=signature;list.replaceChildren();
   for(const report of data.reports){const item=document.createElement('li');item.textContent=reportText(report);list.append(item);}
   const status=byId('intel-status');if(status)status.textContent=data.reports.length?`${data.reports.length}条路线，${data.reports.filter(report=>report.verified).length}条已返营核验。情报不改变迷雾；实地发现仍按原探索规则保存。`:'还没有记录。城市图解锁后，可以向熟悉街道的人交换路线。';
  }
  if(byId('port-intel'))assign(byId('port-intel'),'onclick',()=>{renderIntel();open(byId('intel-dialog'));});
  function sync(){
   if(isDisposed())return;
   const now=performance.now(),dt=Math.min(2,Math.max(0,(now-lastClock)/1000));lastClock=now;
   if(State!==lastState){for(const dialog of dialogs)if(dialog.open)dialog.close();cancelPending();selected=null;roster=[];lastState=State;lastReportSignature='';}
   if(Events.activeEvent())for(const dialog of dialogs)if(dialog.open)dialog.close();
   if(document.hidden)return;
   const data=districtState(State);
   if(!data.introduced){
    data.introduced=true;
    for(const text of ['失控的ASI秘密掌握了核武器。人类没能及时关闭它，同时升起的闪光把世界推入混乱。','后来，人口锐减，活着的人四散奔逃。我独自留在这座废弃都市，靠捡回来的东西过一天算一天。','今天，我找到一间还能挡风的旧值班室。先让炉子亮起来。'])Notifications.notify(null,text);
    Engine.saveGame();
   }
   for(const report of advanceDistrict(State,dt))Notifications.notify(null,'你平安带回了见闻，核实了'+reportText(report)+'。提供路线的人会记得你回来过。');
   const existed=!!State.emberSociety,previousPopulation=State.emberSociety?.roster?.length||0,result=reconcileSociety(State,State.game?.population||0);roster=result.roster;
   if(existed&&result.added.length){
    for(const resident of result.added.slice(0,3))Notifications.notify(null,resident.appearance+'拍掉肩上的灰，在火边站了一会儿，才把行李放下。');
    if(result.added.length>3)Notifications.notify(null,'还有'+(result.added.length-3)+'个身影跟进来。空院子里终于有了低低的说话声。');
   }
   if(!existed||previousPopulation!==roster.length)Engine.saveGame();
   byId('camp-count').textContent='幸存者 '+roster.length+' / 80';
   const view=snapshot();byId('camp-caption').textContent='灾后第'+view.day+'日 · '+(view.away?'带着补给走进废城':'第17街区 · 炉火与避难处');
   byId('port-status').textContent=view.module==='world'?'方向键 / WASD探索城市。每一步消耗补给，平安回来才保存新发现。':view.module==='path'?'准备口粮、饮水、背包和装备。再想想，这一趟最想带回什么。':view.module==='space'?'地面缩成一片灰色。最后一段路，靠你自己飞过去。':roster.length?'安排生产，修好能用的东西。你可以与灯下的人交涉，交换真实路线，再带着见闻回来。':'先照看好炉火，再去捡些燃材。陌生人会沿着灯光找来。';
   if(selected&&!roster.some(resident=>resident.id===selected.id))byId('resident-dialog').close();
   if(selected&&byId('resident-memory'))byId('resident-memory').textContent=memorySummary(State,selected.id);
   renderIntel();
  }
  function openResident(resident){
   if(Events.activeEvent()||Engine.activeModule===World||byId('resident-dialog').open)return;
   selected=resident;byId('resident-title').textContent='火边的一个幸存者';byId('resident-description').textContent=resident.appearance+'。衣服上沾着废城的灰，随身的包裹始终放在脚边。';
   if(byId('resident-memory'))byId('resident-memory').textContent=memorySummary(State,resident.id);
   byId('resident-result').textContent='分食与交换都有实际成本。城市图解锁后，路线可用一份食物交换，也可以提出用10份燃材换取。';
   byId('resident-proposal').value='';setBusy(false);if(!open(byId('resident-dialog')))selected=null;
  }
  assign(byId('resident-leave'),'onclick',()=>byId('resident-dialog').close());
  async function act(action){
   if(isDisposed()||!selected||pending||Engine.activeModule===World||Events.activeEvent())return;
   const resident=selected,run=State,proposal=byId('resident-proposal').value,requestId=crypto.randomUUID(),attempt=prepareInteraction(run,resident.id,action,proposal,requestId);
   if(!attempt.ok){byId('resident-result').textContent=attempt.reason;return;}
   const controller=new AbortController(),version=++requestVersion;pending=controller;setBusy(true);
   let reaction=localReaction(resident,action,proposal,run.emberSociety.seed,run),mode='本地判断';
   const isCurrent=()=>!isDisposed()&&State===run&&selected===resident&&byId('resident-dialog').open&&pending===controller&&requestVersion===version&&!Events.activeEvent()&&Engine.activeModule!==World;
   try{
    if(key)byId('resident-result').textContent='对方听着你的打算……';
    const choice=await requestReaction({key,requestId,payload:decisionPayload(run,resident,action,proposal,requestId,attempt),localReaction:reaction,signal:controller.signal,isCurrent});
    if(choice.cancelled)return;reaction=choice.reaction;mode=choice.source==='jev'?'Jev判断':choice.source==='fallback'?'连接未完成，使用本地判断':'本地判断';
    if(!isCurrent())return;
    const result=settlePrepared(run,attempt,reaction);if(!result.ok){byId('resident-result').textContent=result.reason;return;}
    $SM.fireUpdate('stores');Engine.saveGame();renderIntel();
    const gain=Object.entries(result.rewards).map(([item,amount])=>_(item)+' +'+amount).join('，');
    byId('resident-result').textContent=result.message+(gain?' '+gain:'')+'（'+mode+'）';
    if(byId('resident-memory'))byId('resident-memory').textContent=memorySummary(run,resident.id);
    Notifications.notify(null,resident.appearance+'与你交换了几句话。'+result.message+(gain?' '+gain:'')+'（'+mode+'）');
   }finally{if(pending===controller){pending=null;setBusy(false);}}
  }
  document.querySelectorAll('[data-resident-action]').forEach(button=>{assign(button,'onclick',()=>act(button.dataset.residentAction));});
  sync();interval=setInterval(sync,750);
  import('./camp-scene.js').then(({createCamp})=>{if(isDisposed())return;scene=createCamp({snapshot,onSelect:openResident,onError:showError});bridge?.onReady(scene);}).catch(showError);
  listen(window,'pageshow',event=>{if(event.persisted)location.reload();});
 }
})();
