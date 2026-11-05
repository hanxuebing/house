/* Integration for the MPL-2.0 source port. Core simulation remains in script/. */
(function(){
 'use strict';
 const nativeInit=Engine.init;
 Engine.init=function(options){
  // The original audio files are not distributed in this port.
  for(const key of Object.keys(AudioEngine))if(typeof AudioEngine[key]==='function')AudioEngine[key]=function(){};
  AudioEngine.isAudioContextRunning=function(){return true;};
  Events.Marketing=[];
  Engine.event=function(){};
  Engine.isMobile=function(){return false;};
  const nativeNotify=Notifications.notify;
  Notifications.notify=function(module,text,noQueue){if(String(text).includes('__EMBER_ARRIVAL__'))return;return nativeNotify.call(this,module,text,noQueue);};
  Notifications.clearHidden=function(){document.querySelectorAll('#notifications .notification').forEach((node,i)=>{if(i>=18)node.remove();});};
  nativeInit.call(this,options);
  document.getElementById('scene-log-slot').append(document.getElementById('notifications'));
  document.querySelectorAll('.menu .menuBtn').forEach(node=>{if(node.textContent===_('share.'))node.remove();});
  Promise.all([import('./society.js'),import('./interactions.js')]).then(([society,interactions])=>start(society,interactions)).catch(showError);
 };
 function showError(error){console.error('Expedition integration:',error);document.getElementById('port-error').textContent='场景附加层未能载入，右侧原版玩法仍可继续。';}
 function start({reconcileSociety},{localReaction,settleInteraction,decisionPayload}){
  let roster=[],key='',selected=null,pending=null,scene=null;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),display={ascii:true,motion:!reduced.matches,background:.65,reduced:reduced.matches};
  const byId=id=>document.getElementById(id),dialogs=Array.from(document.querySelectorAll('dialog'));
  let previousLock=false;
  function open(dialog){if(dialog.open)return;previousLock=Engine.keyLock;Engine.keyLock=true;Engine.keyPressed=false;dialog.showModal();}
  for(const dialog of dialogs)dialog.addEventListener('close',()=>{Engine.keyLock=previousLock||!!Events.activeEvent();if(dialog.id==='resident-dialog'){pending?.abort();pending=null;selected=null;byId('resident-proposal').value='';setBusy(false);}});
  document.addEventListener('keydown',event=>{if(dialogs.some(d=>d.open)&&event.key!=='Escape')event.stopPropagation();},true);
  document.addEventListener('keyup',event=>{if(dialogs.some(d=>d.open))event.stopPropagation();},true);
  byId('port-settings').onclick=()=>open(byId('display-dialog'));
  byId('port-key').onclick=()=>open(byId('key-dialog'));
  byId('key-apply').onclick=()=>{key=byId('port-api-key').value.trim();byId('port-api-key').value='';byId('key-status').textContent=key?'本页已保存Key；仅在主动交涉时调用。':'当前使用本地回应。';};
  byId('key-clear').onclick=()=>{key='';byId('port-api-key').value='';byId('key-status').textContent='Key已清除，当前使用本地回应。';};
  byId('key-dialog').addEventListener('close',()=>{byId('port-api-key').value='';});
  byId('port-ascii').onchange=e=>{display.ascii=e.target.checked;};
  byId('port-motion').checked=display.motion;
  byId('port-motion').onchange=e=>{display.motion=e.target.checked;};
  byId('port-background').oninput=e=>{display.background=Number(e.target.value);};
  reduced.addEventListener('change',e=>{display.reduced=e.matches;});
  function snapshot(){return{population:Number(State.game?.population)||0,fire:Number(State.game?.fire?.value)||0,builder:Number(State.game?.builder?.level??-1),buildings:State.game?.buildings||{},roster,away:Engine.activeModule===World,options:display};}
  function sync(){
   if(Events.activeEvent())for(const dialog of dialogs)if(dialog.open)dialog.close();
   const existed=!!State.emberSociety;
   const previousPopulation=State.emberSociety?.roster?.length||0;
   const result=reconcileSociety(State,State.game?.population||0);
   roster=result.roster;
   if(existed&&result.added.length){
    for(const resident of result.added.slice(0,3))Notifications.notify(null,resident.appearance+'走进灯光，在空出的地方坐了下来。');
    if(result.added.length>3)Notifications.notify(null,'还有'+(result.added.length-3)+'个身影跟了进来。院子里渐渐有了说话声。');
   }
   if(!existed||previousPopulation!==roster.length)Engine.saveGame();
   byId('camp-count').textContent='居民 '+roster.length+' / 80';
   byId('camp-caption').textContent=snapshot().away?'我的离线终端 · 城市探索中':'2072 · 第17旧区 · 未登记热源';
   byId('port-status').textContent=Engine.activeModule===World?'城市图：方向键 / WASD移动。每一步都会消耗补给；带着收获返回营地。':Engine.activeModule===Path?'我先准备净水、口粮、装备与背包，再离开灯光。':roster.length?'人多起来了。建造设施、安排生产，再去城市里寻找更远的出路。':'先点火、收集燃材、修建住所。有人会沿着光找过来。';
  }
  function setBusy(busy){document.querySelectorAll('[data-resident-action]').forEach(button=>{button.disabled=busy;});byId('resident-leave').textContent=busy?'结束这段交谈':'留在火边歇歇';}
  function openResident(resident){
   if(Events.activeEvent()||byId('resident-dialog').open)return;
   selected=resident;byId('resident-title').textContent='灯下的一个身影';byId('resident-description').textContent=resident.appearance+'。衣服上还沾着路上的灰。';
   byId('resident-result').textContent=State.emberSociety?.interactions[resident.id]?'我们已经交换过物资。对方还在这里生活。':'我可以分出食物，或试着说明这里的情况。';
   byId('resident-proposal').value='';setBusy(false);open(byId('resident-dialog'));
  }
  byId('resident-leave').onclick=()=>byId('resident-dialog').close();
  async function act(action){
   if(!selected||pending)return;
   const resident=selected,run=State;
   if(run.emberSociety?.interactions[resident.id]){byId('resident-result').textContent='我们已经交换过物资。';return;}
   if(action==='offer'&&!(Number(run.stores?.['cured meat'])>=1||Number(run.stores?.meat)>=1)){byId('resident-result').textContent='我还没有可以分出的食物。';return;}
   const proposal=byId('resident-proposal').value,controller=new AbortController();pending=controller;setBusy(true);
   let reaction=localReaction(resident,action,proposal,run.emberSociety.seed),mode='本地回应';
   try{
    if(key){
     byId('resident-result').textContent='对方听着我的话……';
     const requestId=crypto.randomUUID(),timer=setTimeout(()=>controller.abort(),7500);
     try{
      const response=await fetch('/api/decision',{method:'POST',headers:{'Content-Type':'application/json','X-Smartbrain-Key':key},body:JSON.stringify(decisionPayload(run,resident,action,proposal,requestId)),signal:controller.signal});
      if(!response.ok)throw Error('model unavailable');
      const data=await response.json();
      if(data.requestId!==requestId||!['assist','exchange','obstruct'].includes(data.reaction))throw Error('invalid response');
      reaction=data.reaction;mode='Jev回应';
     }catch(error){if(!byId('resident-dialog').open||selected!==resident)return;mode='连接未完成，使用本地回应';}
     finally{clearTimeout(timer);}
    }
    if(State!==run||selected!==resident||!byId('resident-dialog').open)return;
    const result=settleInteraction(run,resident.id,action,reaction);
    if(!result.ok){byId('resident-result').textContent=result.reason;return;}
    $SM.fireUpdate('stores');Engine.saveGame();
    const reward=Object.entries(result.rewards).map(([item,n])=>_(item)+' +'+n).join('，');
    byId('resident-result').textContent=result.message+(reward?' '+reward:'')+'（'+mode+'）';
    Notifications.notify(null,resident.appearance+'停下手里的事，和我说了几句话。'+(reward?'我得到：'+reward+'。':''));
   }finally{if(pending===controller){pending=null;setBusy(false);}}
  }
  document.querySelectorAll('[data-resident-action]').forEach(button=>{button.onclick=()=>act(button.dataset.residentAction);});
  sync();const interval=setInterval(sync,750);
  import('./camp-scene.js').then(({createCamp})=>{scene=createCamp({snapshot,onSelect:openResident,onError:showError});}).catch(showError);
  window.addEventListener('pagehide',()=>{clearInterval(interval);pending?.abort();key='';scene?.destroy(true);},{once:true});
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
 }
})();
