import {Camp} from './rules.js';
import {BUILDINGS,ROUTES,SHIP_ROUTE,SHIP_REPAIRS,RESOURCE_NAMES,OUTCOMES,findEvent,routeById} from './content.js';
import {createWorld} from './scene-sprites.js';
import {icon,actionIcon} from './icons.js';
import {compactView,CONTROL_TABS,eventSummary,populationNotice,journeyCopy,tripResultCopy,campNextStep} from './compact-state.js';
const $=id=>document.getElementById(id),SAVE='ember-station-save-v1';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let saved;try{saved=JSON.parse(localStorage.getItem(SAVE));}catch{}
let camp=new Camp({saved}),key='',busy=null,testController=null,generation=0,lastCommand='',lastEncounter='',lastLog='',lastRoutes='',lastStage=-1,sound=false,audio;
let controlUI={tab:'camp',wasTravelling:false},lastBuild='',lastTrip='',lastBuildingList='',lastRepairs='',lastStay='',narrative='',lastPopulation=null;
const {scene}=createWorld();
$('ascii-enabled').checked=scene.visual.ascii;$('ascii-width').value=String(scene.visual.cellWidth);$('ascii-size').value=String(scene.visual.cellHeight);
$('ascii-color-mode').value=String(scene.visual.colorMode);$('ascii-background').value=String(scene.visual.backgroundDarkness);
$('foreground-clarity').value=String(scene.visual.foregroundClarity);
$('foreground-clarity').disabled=!scene.visual.ascii||scene.visual.colorMode===1;
$('glow-level').value=String(scene.visual.glow);
$('phosphor-softness').value=String(scene.visual.softness);
$('motion-blur').value=String(scene.visual.motionBlur);$('motion-blur').disabled=!scene.visual.motion;
$('crt-enabled').checked=scene.visual.crt;$('crt-strength').value=String(scene.visual.crtStrength);
$('ambient-enabled').checked=scene.visual.motion;$('ambient-enabled').disabled=scene.reduced;
if(scene.reduced)$('ambient-note').textContent='跟随系统减少动态设置';
for(const[id,glyph]of [['fullscreen','expand'],['sound','muted'],['visual-open','display'],['key-open','link'],['journal-open','book'],['history-open','book'],['history-open-large','book'],['key-clear','disconnect'],['key-enable','link'],['reset','restart'],['again','restart']]){const button=$(id),label=button.textContent;button.classList.add('utility-button');button.innerHTML=icon(glyph)+'<span class="utility-label">'+esc(label)+'</span>';}
const symbols={wood:'≋',scrap:'⚙',food:'▰',water:'◊',core:'✦'};
const fmt=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const costText=cost=>Object.entries(cost).map(([k,n])=>`${RESOURCE_NAMES[k]} ${n}`).join(' / ')||'无需物资';
const gainText=delta=>Object.entries(delta).filter(([,n])=>n>0).map(([k,n])=>`${RESOURCE_NAMES[k]} +${n}`).join('  ');
$('inventory').innerHTML=Object.keys(RESOURCE_NAMES).map(k=>`<div class="resource ${k}"><span class="glyph" aria-hidden="true">${symbols[k]}</span><b id="res-${k}">0</b><small>${RESOURCE_NAMES[k]}</small></div>`).join('');
function tone(kind='reward'){
  if(!sound)return;try{audio??=new AudioContext();audio.resume();const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;o.type='sine';o.frequency.setValueAtTime(kind==='build'?330:440,t);o.frequency.exponentialRampToValueAtTime(kind==='build'?660:620,t+.13);g.gain.setValueAtTime(.035,t);g.gain.exponentialRampToValueAtTime(.001,t+.3);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.31);}catch{}
}
let rewardTimer;
function reward(text,kind='reward'){const el=$('reward-float');el.textContent=text;el.classList.remove('reward-pop');void el.offsetWidth;el.classList.add('reward-pop');clearTimeout(rewardTimer);rewardTimer=setTimeout(()=>{el.textContent='';},2200);tone(kind);if(kind==='build')scene.pulse();}
function save(){try{localStorage.setItem(SAVE,JSON.stringify(camp.snapshot()));}catch{}}
function invalidate(){generation++;busy?.controller.abort();busy=null;testController?.abort();testController=null;}
function reset(){invalidate();camp=new Camp();lastCommand=lastEncounter=lastLog=lastRoutes=lastBuild=lastTrip=lastBuildingList=lastRepairs=lastStay='';controlUI={tab:'camp',wasTravelling:false};lastStage=-1;lastPopulation=null;$('journal-dialog').close();$('event-dialog').close();$('ending').hidden=true;save();render();reward('一座新的炉子，等你点亮。');}
function command(action,title,subtitle,enabled=true,primary=false,locked='物资不足'){return `<button class="command${primary?' primary':''}" data-action="${action}" data-state="${enabled?'ready':'locked'}" ${enabled?'':'disabled'}>${icon(actionIcon(action))}<span class="control-copy"><span class="control-title">${title}</span>${subtitle?'<small>'+subtitle+'</small>':''}</span><span class="control-state">${enabled?'就绪':locked}</span>${['gather','stoke'].includes(action)?'<span class="cooldown-track" aria-hidden="true" hidden><span class="cooldown"></span></span>':''}</button>`;}
function panelCommand(tab,title,subtitle){return `<button class="command primary" data-control-tab="${tab}">${icon(actionIcon('next'))}<span class="control-copy"><span class="control-title">${title}</span><small>${subtitle}</small></span><span class="control-state">前往</span></button>`;}
function replaceControls(id,html,key){const parent=$(id),focused=document.activeElement?.closest('#'+id+' button'),value=focused?.getAttribute(key);parent.innerHTML=html;if(focused){const next=(value&&[...parent.querySelectorAll('button')].find(b=>b.getAttribute(key)===value&&!b.disabled))||parent.querySelector('button.primary:enabled,button:enabled');next?.focus({preventScroll:true});}}
function focusActiveAction(){const panel=$('panel-'+controlUI.tab),next=panel.querySelector('button.primary:enabled')||panel.querySelector('#event-options button:enabled')||panel.querySelector('button[data-action]:enabled,button[data-route]:enabled')||panel.querySelector('button:enabled')||$('tab-'+controlUI.tab);next.focus({preventScroll:true});}
function renderNavigation(view){
  controlUI={tab:view.tab,wasTravelling:view.travelling};
  for(const id of CONTROL_TABS){const active=id===view.tab,tab=$('tab-'+id);tab.disabled=(view.travelling&&id!=='expedition')||(!!camp.s.ending&&id!=='camp');tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;$('panel-'+id).hidden=!active;}
  $('tab-expedition').textContent=view.travelling?'遭遇':'远征';
  const next=$('camp-next-panel'),step=campNextStep(camp.s);next.hidden=step.hidden;next.dataset.controlTab=step.tab;next.textContent=step.label;next.classList.toggle('journey-next',step.emphasized);next.classList.toggle('primary',step.emphasized);
}
function renderCommands(){
  const s=camp.s,t=s.trip;let html='';
  if(s.ending)html=command('again','重新开始 ↻','换一个种子，遇见不同的人',true,true);
  else if(!s.fire)html=command('ignite','[ 点燃炉子 ]','燃材 1 · 让这里暖起来',true,true);
  else if(!t){
    html+=command('gather','回收旧区物资','燃材 +3 / 零件 +2 / 少量补给',true,!s.buildings.hut);
    html+=command('stoke',s.heat<=0?'添柴复燃':'给炉子添柴',s.heat<=0?'燃材 1 · 重新点亮炉火':'燃材 1 · 让暖光更亮',camp.canPay({wood:1}));
    if(camp.shipReady())html+=command('finish:escape','全员登船 · 离开星球','航行补给：口粮 6 / 净水 6',camp.canPay({food:6,water:6}),true);
  }
  if(html!==lastCommand){replaceControls('commands',html,'data-action');lastCommand=html;}
  for(const[action,duration]of [['gather',2.5],['stoke',4]]){
    const button=$('commands').querySelector(`[data-action="${action}"]`);if(!button)continue;
    const remaining=s.cooldowns[action],cooling=remaining>0,affordable=action!=='stoke'||camp.canPay({wood:1});
    button.disabled=cooling||!affordable;button.dataset.state=cooling?'cooldown':affordable?'ready':'locked';
    button.querySelector('.cooldown-track').hidden=!cooling;
    button.querySelector('.cooldown').style.width=`${Math.min(1,Math.max(0,remaining/duration))*100}%`;
    button.querySelector('.control-state').textContent=cooling?(Math.ceil(remaining*10)/10).toFixed(1)+'s':affordable?'就绪':'物资不足';
  }
  const stayAvailable=s.buildings.beacon&&!s.trip&&!s.ending;$('stay-options').hidden=!stayAvailable;if(!stayAvailable)$('stay-options').open=false;
  const stayHtml=stayAvailable?command('finish:connect','留守 · 接入城市网络','结束此段故事，恢复临时配给')+command('finish:independent','留守 · 维持独立营地','结束此段故事，保留互助频道'):'';
  if(stayHtml!==lastStay){replaceControls('stay-commands',stayHtml,'data-action');lastStay=stayHtml;}
}
function renderBuilds(view){
  const s=camp.s,ids=[view.nextBuildId,...view.additionalBuildIds].filter(Boolean),shipFound=s.ship.found,journey=journeyCopy(s);
  $('build-title').textContent=shipFound?'飞船修复':'下一项建设';$('ship-repair-count').hidden=!shipFound;$('ship-repair-count').textContent=`${journey.repaired} / 3`;$('ship-repairs').hidden=!shipFound;
  const nextRepair=Object.keys(SHIP_REPAIRS).find(id=>camp.canRepairShip(id))||Object.keys(SHIP_REPAIRS).find(id=>!s.ship.repairs[id]);
  const repairsHtml=shipFound?Object.entries(SHIP_REPAIRS).map(([id,repair])=>s.ship.repairs[id]?`<div class="repair-complete"><span>✓ ${esc(repair.name)}</span><small>已修复</small></div>`:command('repair:'+id,repair.name,costText(repair.cost),camp.canRepairShip(id),id===nextRepair)).join('')+(camp.shipReady()?panelCommand('camp','准备全员登船 →','备齐航行补给后即可离港'):''):'';
  if(repairsHtml!==lastRepairs){replaceControls('ship-repairs',repairsHtml,'data-action');lastRepairs=repairsHtml;}
  const html=ids.map((id,index)=>{const b=BUILDINGS[id],unlocked=b.requires==='fire'?s.fire:s.buildings[b.requires];return command('build:'+id,(index||shipFound?'可选 · ':'建造')+b.name,costText(b.cost),camp.canBuild(id),index===0&&!shipFound,unlocked?'物资不足':'待解锁');}).join('');
  if(html!==lastBuild){replaceControls('build-commands',html,'data-action');lastBuild=html;}
  const next=BUILDINGS[view.nextBuildId];
  $('build-note').textContent=shipFound?(journey.ready?'三项修复完成。下一步是航行补给与全员登船。':'舱体、推进器、导航可按任意顺序修复。') :!s.fire?'先在营地点燃炉子，开始建设。':!next?'设施齐备。信标发现了封存航站，去那里寻找离港记录。':next.requires!=='fire'&&!s.buildings[next.requires]?'需要先建好'+BUILDINGS[next.requires].name+'。':next.text;
  $('build-expedition-link').hidden=!s.buildings.bench||s.resources.core>=3||s.buildings.beacon||!!s.ending;
  $('building-count').textContent=`${view.builtCount} / ${Object.keys(BUILDINGS).length}`;
  const list=Object.entries(BUILDINGS).map(([id,b])=>`<li><span>${b.name}</span><span>${s.buildings[id]?'已建成':(b.requires==='fire'?s.fire:s.buildings[b.requires])?'未建设':'待解锁'}</span></li>`).join('');
  if(list!==lastBuildingList){$('building-list').innerHTML=list;lastBuildingList=list;}
}
function renderEncounter(){
  const s=camp.s,t=s.trip,e=findEvent(s.pending?.eventId);
  if(!t){$('encounter').hidden=true;lastEncounter='';lastTrip='';$('trip-commands').innerHTML='';return;}
  $('encounter').hidden=false;$('event-count').textContent=`${s.pending?Math.min(t.step+1,3):t.step} / 3`;
  const sig=s.pending?.id||`result-${s.resolved}`;
  if(sig!==lastEncounter){
    lastEncounter=sig;$('proposal').value='';$('proposal-section').open=false;
    if(e){$('portrait').textContent=e.glyph;$('event-title').textContent=e.title;$('event-text').textContent=eventSummary(e.text);$('event-name').textContent=e.name;replaceControls('event-options',e.choices.map(o=>`<button data-option="${o.id}" title="${esc(o.hint)}">${icon({offer:'gift',explain:'talk',bypass:'bypass'}[o.id])}<span class="control-copy"><span class="control-title">${esc(o.label)}</span><small>${esc(costText(o.cost))}</small></span><span class="control-state">可选择</span></button>`).join(''),'data-option');$('proposal-section').hidden=false;}
    else{const result=tripResultCopy(s);$('portrait').textContent=result.complete?'✦':'↗';$('event-title').textContent=result.title;$('event-text').textContent=eventSummary(s.log.find(l=>['reward','warning','milestone'].includes(l.kind))?.text||'你整理好背包，继续前进。');$('event-name').textContent=result.note;replaceControls('event-options',command(result.action,result.label,result.subtitle,true,true),'data-action');$('proposal-section').hidden=true;$('decision-status').textContent='';}
  }
  const tripHtml=t.step<3?command('home','结束远征 · 返回营地','',true):'';
  if(tripHtml!==lastTrip){replaceControls('trip-commands',tripHtml,'data-action');lastTrip=tripHtml;}
  $('event-options').setAttribute('aria-busy',String(!!busy));
  for(const b of $('event-options').querySelectorAll('[data-option]')){const legal=camp.legalOption(b.dataset.option),chosen=busy?.optionId===b.dataset.option;b.disabled=!!busy||!legal;b.dataset.state=chosen?'busy':busy?'locked':legal?'ready':'locked';b.querySelector('.control-state').textContent=chosen?'交涉中':busy?'等待回应':legal?'可选择':'物资不足';}
  if(s.pending&&!busy)$('decision-status').textContent=key?'Jev 将根据现场情况判断。':'演示回应 · 接入智脑可由 Jev 判断。';
  if(busy)$('decision-status').innerHTML='<span class="loading-glyph">✣</span> 正在交涉… 营地仍在生产。';
}
function renderRoutes(){
  const s=camp.s;$('route-panel').hidden=!!s.trip;$('route-build-link').hidden=s.buildings.bench||!!s.ending;$('route-count').textContent=`${ROUTES.filter(r=>s.completed.includes(r.id)).length} / 3`;
  $('route-note').textContent=!s.buildings.bench?'工作台就绪后，可以整备出发。':s.buildings.beacon&&!s.ship.found?'新线索：封存航站。完成三次检视后，把飞船记录带回营地。':s.ship.found?'旧设施仍可补充修船材料。每次出发：口粮2 / 净水2。':'每次出发：口粮2 / 净水2。原三处设施首次走完可带回能源芯。';
  const routes=camp.routes(),shipRoute=routes.find(r=>r.id===SHIP_ROUTE.id),ordered=shipRoute?[shipRoute,...routes.filter(r=>r.id!==SHIP_ROUTE.id)]:routes;
  const html=ordered.map(r=>{const enabled=camp.canEmbark(r.id),done=s.completed.includes(r.id),current=s.trip?.routeId===r.id,clue=r.id===SHIP_ROUTE.id;return `<button class="route${clue?' ship-route':''}" data-route="${r.id}" data-state="${current?'selected':!enabled?'locked':done?'completed':'ready'}" ${current?'aria-current="location"':''} ${enabled?'':'disabled'}><span class="route-symbol" aria-hidden="true">${r.glyph}</span><span><strong>${r.name}${clue?' · 新线索':''}</strong><small>${clue?'寻找离港记录，不计入三设施进度':done?'再次探索可获得更多零件':r.text}</small></span><em>${current?'探索中':done?'已探索':!s.buildings.bench?'未解锁':!enabled?'待整备':'出发 ↗'}</em></button>`;}).join('');if(html!==lastRoutes){replaceControls('routes',html,'data-route');lastRoutes=html;}
}
function render(){
  const focused=document.activeElement,s=camp.s,stage=camp.stage(),view=compactView(s,controlUI),journey=journeyCopy(s);scene.sync(s);for(const k of Object.keys(RESOURCE_NAMES))$('res-'+k).textContent=s.resources[k];
  $('phase-label').textContent=journey.phase;$('objective').textContent=s.ending==='escape'?'北桥站全员已离开AI管理的星球。':s.ending?'留守结局已达成，也可以继续寻找出路。':camp.objective();
  $('ai-mode').textContent=key?'Jev 已接入':'演示模式';$('ai-mode').classList.toggle('connected',!!key);
  $('population').textContent=s.trip?`体力 ${s.trip.health} / 6`:`${s.people} 位居民`;$('heat-value').textContent=!s.fire?'未点燃':s.heat<=0?'已熄灭':s.heat<12?'余烬 '+Math.ceil(s.heat)+'%':Math.round(s.heat)+'%';$('heat-meter').value=s.heat;
  const arrival=camp.populationStatus(),arrivalText=populationNotice(arrival);if($('arrival-status').textContent!==arrivalText)$('arrival-status').textContent=arrivalText;
  if(lastPopulation!==null&&lastPopulation>=1&&s.people>lastPopulation)reward(`新居民到访 · ${s.people}/${arrival.capacity}`,'build');lastPopulation=s.people;
  $('command-title').textContent=journey.title;narrative=journey.narrative;
  $('scene-story').textContent=!s.ending&&s.fire&&s.heat<=0?'炉火熄了，添一块燃材继续准备。':journey.summary;
  $('location').textContent=s.ending==='escape'?'轨道边界 / 离开管理星球':s.trip?`远征 / ${routeById(s.trip.routeId)?.name||'未知设施'}`:'北桥站 / 第17旧区';
  $('scene-weather').textContent=s.ending==='escape'?'地表炉灯正在远去。':s.fire&&s.heat<=0?(s.trip?'营地炉火已熄灭，返营后可添柴。':'炉火熄了，添一块燃材重新点亮。'):s.trip?'巡检单元正在扫描。':journey.ready?'离港准备就绪。':s.ship.found?'检视清单：外壳、推进器、离线导航。':s.buildings.beacon?'信标收到封存航站的回波。':s.buildings.hut?'有人回来了。':s.fire?'热源已建立。':'风穿过空楼。';
  $('duty-row').hidden=!s.people||!!s.trip||!!s.ending;$('duty').value=s.duty;$('duty-income').textContent=`全员 ${s.people}人×2 · 每8秒 +${s.people*2}`;
  renderCommands();renderBuilds(view);renderEncounter();renderRoutes();renderNavigation(view);
  const logSig=s.log.map(l=>l.id).join(',');if(logSig!==lastLog){$('log').innerHTML=s.log.slice(0,3).map(l=>`<li class="${esc(l.kind)}">${esc(l.text)}</li>`).join('');$('history-full').innerHTML=s.log.map(l=>`<li class="${esc(l.kind)}"><time>${fmt(l.time)}</time><span>${esc(l.text)}</span></li>`).join('');lastLog=logSig;}
  $('log-time').textContent=fmt(s.elapsed);
  $('ending').hidden=!s.ending;$('ending').dataset.ending=s.ending||'';$('continue-story').hidden=!['connect','independent'].includes(s.ending);$('again').classList.toggle('primary',s.ending==='escape');
  if(s.ending){$('ending-title').textContent=s.ending==='escape'?'北桥站，全员离港':s.ending==='connect'?'留在星球，重新登记':'留在星球，独立生活';$('ending-copy').textContent=s.ending==='escape'?'最后一位居民登上舷梯。你们一起离开AI管理的星球，没有人被留下。舷窗之外，地表的炉灯缩成一点；越过轨道天际后，新的天空才真正展开。':s.ending==='connect'?'你们选择留在这颗星球。居民记录送达城市网络，第一辆配给车正在路上。北桥站得到了临时配给，但封存航站里那条离港航路，仍可以继续寻找。':'你们选择留在这颗星球，维持独立的互助营地。信标广播求助和交换，也保留着封存航站的回波。日后，你们仍可以继续寻找出路。';}
  if(stage>lastStage&&lastStage>=0&&stage>1)scene.pulse();lastStage=stage;
  if(focused&&focused!==document.body&&!document.querySelector('dialog[open]')&&(document.activeElement===document.body||document.activeElement?.closest('[hidden]')))focusActiveAction();
}
async function requestDecision(payload,apiKey,controller){
  const requestId=crypto.randomUUID(),timer=setTimeout(()=>controller.abort(),7500);
  try{const res=await fetch('/api/decision',{method:'POST',headers:{'Content-Type':'application/json','X-Smartbrain-Key':apiKey},body:JSON.stringify({requestId,...payload}),signal:controller.signal});const data=await res.json();if(!res.ok)throw new Error([401,403].includes(res.status)?'Key无效或没有模型权限。':'连接暂时不可用。');if(data.requestId!==requestId||!OUTCOMES[data.reaction])throw new Error('回应未通过校验。');return data;}finally{clearTimeout(timer);}
}
async function choose(optionId){
  if(busy||!camp.legalOption(optionId))return;
  const owner=camp,pendingId=camp.s.pending.id,gen=generation,controller=new AbortController();busy={controller,id:pendingId,optionId};render();
  let reaction,source='demo',notice='';
  if(key){try{const result=await requestDecision(camp.decision(optionId,$('proposal').value),key,controller);reaction=result.reaction;source='jev';notice=`Jev判断 · ${result.elapsedMs}ms`;}catch{if(gen!==generation||owner!==camp||controller.signal.aborted&&camp.s.pending?.id!==pendingId)return;reaction=camp.demoReaction(optionId);notice='连接未完成，本次使用演示回应。';}}
  else{reaction=camp.demoReaction(optionId);notice='本地演示回应';}
  if(gen!==generation||owner!==camp||camp.s.pending?.id!==pendingId)return;
  busy=null;const result=camp.resolve(pendingId,optionId,reaction,source);if(!result){render();return;}
  render();$('decision-status').textContent=notice;reward(`${OUTCOMES[reaction].label} · ${gainText(result.delta)}`);save();if(!document.querySelector('dialog[open]'))focusActiveAction();
}
function act(action){
  if(action==='ignite'){if(camp.ignite())reward('第一簇火光 +20','build');}
  else if(action==='gather'){const delta=camp.gather();if(delta)reward(gainText(delta));}
  else if(action==='stoke'){if(camp.stoke())reward('炉火更亮了');}
  else if(action.startsWith('build:')){const id=action.slice(6);if(camp.build(id))reward(`${BUILDINGS[id].name}已建好`,'build');}
  else if(action.startsWith('repair:')){const id=action.slice(7);if(camp.repairShip(id))reward(`${SHIP_REPAIRS[id].name}已修复 · ${journeyCopy(camp.s).repaired}/3`,'build');}
  else if(action==='next')camp.nextEncounter();
  else if(action==='home'){const loot={...camp.s.trip?.loot},wasFound=camp.s.ship.found;invalidate();if(camp.returnHome()){const discovered=!wasFound&&camp.s.ship.found;reward((discovered?'飞船记录已带回 · 修复已解锁　':'')+(gainText(loot)||(!discovered?'回到温暖的火边':'')),discovered?'build':'reward');}}
  else if(action.startsWith('finish:')){if(camp.finish(action.slice(7)))reward(camp.s.ending==='escape'?'全员登船 · 离港程序启动':'你们选择留在这颗星球','build');}
  else if(action==='continue-story'){if(camp.continueStory()){lastStage=-1;reward('你们重新展开星图，寻找出路。','build');}}
  else if(action==='again')reset();render();save();
}
document.addEventListener('click',event=>{const b=event.target.closest('button');if(!b||b.disabled)return;if(b.dataset.controlTab){controlUI.tab=b.dataset.controlTab;render();document.querySelector('.control-panels').scrollTop=0;$('tab-'+controlUI.tab).focus({preventScroll:true});}else if(b.dataset.action)act(b.dataset.action);else if(b.dataset.option)choose(b.dataset.option);else if(b.dataset.route&&camp.embark(b.dataset.route)){render();save();document.querySelector('.control-panels').scrollTop=0;focusActiveAction();}});
document.querySelector('.control-tabs').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  const tabs=[...document.querySelectorAll('.control-tabs [role="tab"]:enabled')],current=tabs.indexOf(document.activeElement);if(current<0)return;
  event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?tabs.length-1:(current+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[index].click();
});
$('duty').addEventListener('change',e=>{camp.setDuty(e.target.value);save();});
$('sound').onclick=()=>{sound=!sound;$('sound').innerHTML=icon(sound?'sound':'muted')+'<span class="utility-label">'+(sound?'声音 开':'声音 关')+'</span>';$('sound').setAttribute('aria-pressed',String(sound));if(sound)tone();};
$('key-open').onclick=()=>$('key-dialog').showModal();
$('history-open').onclick=()=>$('history-dialog').showModal();
$('history-open-large').onclick=()=>{$('journal-dialog').close();$('history-dialog').showModal();};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('.monitor-shell').requestFullscreen();}catch{$('fullscreen').querySelector('.utility-label').textContent='全屏不可用';}};
document.addEventListener('fullscreenchange',()=>{const active=!!document.fullscreenElement;$('fullscreen').setAttribute('aria-pressed',String(active));$('fullscreen').innerHTML=icon('expand')+'<span class="utility-label">'+(active?'退出全屏':'全屏')+'</span>';});
$('visual-open').onclick=()=>$('visual-dialog').showModal();
for(const id of ['ascii-enabled','ascii-width','ascii-size','ascii-color-mode','ascii-background','foreground-clarity','glow-level','phosphor-softness','motion-blur','crt-enabled','crt-strength','ambient-enabled'])$(id).addEventListener('input',()=>{scene.setVisual({ascii:$('ascii-enabled').checked,cellWidth:Number($('ascii-width').value),cellHeight:Number($('ascii-size').value),colorMode:Number($('ascii-color-mode').value),backgroundDarkness:Number($('ascii-background').value),foregroundClarity:Number($('foreground-clarity').value),glow:Number($('glow-level').value),softness:Number($('phosphor-softness').value),motionBlur:Number($('motion-blur').value),crt:$('crt-enabled').checked,crtStrength:Number($('crt-strength').value),motion:$('ambient-enabled').checked});$('crt-strength').disabled=!scene.visual.crt;$('motion-blur').disabled=!scene.visual.motion;for(const control of ['ascii-width','ascii-size','ascii-color-mode','ascii-background'])$(control).disabled=!scene.visual.ascii;$('foreground-clarity').disabled=!scene.visual.ascii||scene.visual.colorMode===1;});
$('key-dialog').addEventListener('close',()=>{$('api-key').value='';});
$('key-clear').onclick=()=>{key='';invalidate();$('api-key').value='';$('key-status').textContent='Key已清除。当前使用本地演示回应。';$('key-enable').disabled=false;render();};
$('key-enable').onclick=async()=>{
  const candidate=$('api-key').value.trim();if(candidate.length<8){$('key-status').textContent='请填写你的智脑Key。';return;}
  const gen=++generation;busy?.controller.abort();busy=null;testController?.abort();const controller=new AbortController();testController=controller;$('key-enable').disabled=true;$('key-status').textContent='正在测试1次真实调用…';
  const payload={state:{situation:'2072年旧区居民提交了现场门牌照片，申请临时通行。',npc_persona:'巡检单元优先核验现场证据。'},questions:{reaction:{type:'choice',instructions:'根据现场证据，选择本次有限的合理回应。',criteria:Object.fromEntries(Object.entries(OUTCOMES).map(([id,o])=>[id,o.criteria]))}}};
  try{const data=await requestDecision(payload,candidate,controller);if(gen!==generation)return;key=candidate;$('api-key').value='';$('key-status').textContent=`已接入 ${data.model} · 本次往返 ${data.elapsedMs}ms。关闭窗口即可继续。`;}
  catch{if(gen===generation)$('key-status').textContent='连接未成功。请检查Key、模型权限、余额或网络；游戏仍可使用演示模式。';}
  finally{if(gen===generation){testController=null;$('key-enable').disabled=false;render();}}
};
function showJournal(){const s=camp.s;$('journal-story').textContent=narrative;$('journal-stats').textContent=`营地运行 ${fmt(s.elapsed)} · 已探索 ${ROUTES.filter(r=>s.completed.includes(r.id)).length}/3处 · 遭遇 ${s.resolved}次 · 温暖积分 ${s.score}`+(s.ship.found?` · 飞船修复 ${journeyCopy(s).repaired}/3`:'');$('story-entries').innerHTML=camp.storyEntries().map(entry=>`<details class="story-entry" data-story="${esc(entry.id)}"><summary>${esc(entry.title)}</summary><p>${esc(entry.text)}</p></details>`).join('');$('journal-dialog').showModal();}
$('journal-open').onclick=showJournal;
$('story-open').onclick=()=>{$('history-dialog').close();showJournal();};
$('event-read').onclick=()=>{const s=camp.s,e=findEvent(s.pending?.eventId);$('event-full-title').textContent=e?.title||$('event-title').textContent;$('event-full-name').textContent=e?.name||routeById(s.trip?.routeId)?.name||'';$('event-full-text').textContent=e?.text||s.log.find(l=>['reward','warning','milestone'].includes(l.kind))?.text||$('event-text').textContent;$('event-choice-notes').innerHTML=e?e.choices.map(o=>`<li><b>${esc(o.label)}</b><span>${esc(costText(o.cost))} · ${esc(o.hint)}</span></li>`).join(''):'';$('event-full-loot').textContent=s.trip?((s.trip.routeId===SHIP_ROUTE.id&&s.trip.step>=3?'飞船坐标记录（返营后保存）；':'')+(gainText(s.trip.loot)||'尚未取得额外物资。')):'物资已收入营地。';$('event-dialog').showModal();};
$('reset').onclick=reset;$('again').onclick=reset;
let last=performance.now(),saveTime=0;
setInterval(()=>{const now=performance.now(),dt=Math.min((now-last)/1000,2);last=now;if(document.hidden)return;camp.tick(dt);render();saveTime+=dt;if(saveTime>=2){saveTime=0;save();}},160);
document.addEventListener('visibilitychange',()=>{last=performance.now();if(document.hidden)save();});
window.addEventListener('pagehide',save);render();
