/* Read-only field overview and single-dispatch bridge to the native controls.
   No native node is cloned and no inventory or cooldown rule is implemented. */
const clamp=value=>Math.max(0,Math.min(1,value));

export function nativeProgress(node,{remaining=0,cooldown=0}={}){
 const width=node?.querySelector?.('div.cooldown')?.style?.width||'';
 if(/^\s*[\d.]+%\s*$/.test(width))return clamp(parseFloat(width)/100);
 if(cooldown>0&&Number.isFinite(remaining))return clamp(remaining/cooldown);
 return 0;
}
export function nativeControlSnapshot(node,{disabled=false,onCooldown=false,remaining=0,cooldown=0}={}){
 const unlocked=!!node&&!node.hidden&&node.style?.display!=='none';
 const cooling=unlocked&&(onCooldown===true||remaining>0);
 const locked=unlocked&&(disabled===true||node.classList.contains('disabled'));
 return {unlocked,enabled:unlocked&&!cooling&&!locked,cooling,progress:unlocked?nativeProgress(node,{remaining,cooldown}):0};
}
export function invokeNativeControl(node,{jquery,blocked=false,travel=()=>{},readMeta=()=>({})}={}){
 if(blocked||!jquery||!nativeControlSnapshot(node,readMeta(node)).enabled)return false;
 travel();
 if(!nativeControlSnapshot(node,readMeta(node)).enabled)return false;
 jquery(node).trigger('click');return true;
}
export const fireControlId=state=>Number(state?.game?.fire?.value)>0?'stokeButton':'lightButton';
export function nativeCostInfo(node,{state,translate=key=>key}={}){
 if(!node)return{label:'',shortage:false};
 const stores=state?.stores||{};
 if(['lightButton','stokeButton'].includes(node.id)&&!Number.isFinite(Number(stores.wood)))return{label:'屋内余材',shortage:false};
 const labels=[...(node.querySelectorAll?.('.tooltip .row_key')||[])],values=[...(node.querySelectorAll?.('.tooltip .row_val')||[])];
 let shortage=false;const caption=[];
 for(let index=0;index<labels.length;index++){
  const label=labels[index].textContent.trim(),cost=Number(values[index]?.textContent);
  if(!Number.isFinite(cost)||cost<0)continue;
  caption.push(label+' '+cost);
  const key=Object.keys(stores).find(candidate=>translate(candidate)===label);
  if(key!==undefined&&Number.isFinite(Number(stores[key]))&&Number(stores[key])<cost)shortage=true;
 }
 return{label:caption.join(' / '),shortage};
}

export function createStudyConsole({document:doc=globalThis.document,window:win=globalThis,interval=120}={}){
 const byId=id=>doc?.getElementById(id),workspace=byId('native-workspace'),body=byId('native-workspace-body');
 if(!workspace||!body)return{sync(){},destroy(){}};
 const runtime=()=>({engine:win.Engine,events:win.Events,jquery:win.jQuery||win.$,state:win.State,sm:win.$SM,translate:typeof win._==='function'?win._:key=>key,room:win.Room,outside:win.Outside,path:win.Path,world:win.World,space:win.Space,ship:win.Ship,fabricator:win.Fabricator});
 let lastModule=null,stopped=false;
 const activeEvent=rt=>!!rt.events?.activeEvent?.();
 const away=rt=>!!(rt.world&&rt.engine?.activeModule===rt.world||rt.space&&rt.engine?.activeModule===rt.space);
 const moduleExists=module=>!!(module?.tab&&module?.panel);
 const nativeRequired=rt=>activeEvent(rt)||[rt.world,rt.path,rt.ship,rt.space,rt.fabricator].some(module=>module&&rt.engine?.activeModule===module);
 const meta=(node,rt)=>{
  if(!node||!rt.jquery)return{};
  const target=rt.jquery(node),stored=rt.sm?.get?.('cooldown.'+node.id,true);
  return{disabled:target.data('disabled')===true,onCooldown:target.data('onCooldown')===true,remaining:Number(stored)||0,cooldown:Number(target.data('cooldown'))||0};
 };
 const syncBody=()=>{const open=workspace.open;body.setAttribute('aria-hidden',String(!open));body.inert=!open;};
 const scroll=()=>{win.requestAnimationFrame?.(()=>{if(!stopped&&workspace.open)workspace.scrollIntoView({block:'start',behavior:'auto'});});};
 const travel=(module,rt)=>{if(moduleExists(module)&&rt.engine?.activeModule!==module)rt.engine.travelTo(module);};
 const openWorkspace=(module,{scrollTo=true}={})=>{
  const rt=runtime();if(module&&!moduleExists(module))return false;
  workspace.open=true;syncBody();travel(module,rt);if(scrollTo)scroll();return true;
 };
 const setAction=(id,node,label,rt,blocked)=>{
  const button=byId(id);if(!button)return;
  const info=nativeControlSnapshot(node,meta(node,rt)),cost=nativeCostInfo(node,rt);
  button.disabled=blocked||!info.enabled||cost.shortage;button.dataset.cooling=String(info.cooling);button.title=cost.label;
  button.querySelector('.field-action-label').textContent=label;
  button.querySelector('.field-action-state').textContent=!info.unlocked?'未解锁':blocked?'当前行动中':info.cooling?'冷却中':cost.shortage?'物资不足':info.enabled?(cost.label||(id==='field-traps'?'检查 / 就绪':'就绪')):'暂不可用';
  const bar=button.querySelector('.field-progress');if(bar)bar.style.width=(info.progress*100).toFixed(2)+'%';
 };
 function sync(){
  if(stopped)return;
  const rt=runtime(),module=rt.engine?.activeModule,event=activeEvent(rt),blocked=event||away(rt);
  const required=nativeRequired(rt);
  if(required&&(!workspace.open||module!==lastModule)){workspace.open=true;syncBody();scroll();}
  lastModule=module;syncBody();
  const fireId=fireControlId(rt.state);
  setAction('field-fire',byId(fireId),fireId==='lightButton'?'点火':'添柴',rt,blocked);
  setAction('field-gather',byId('gatherButton'),'搜集',rt,blocked);
  setAction('field-traps',byId('trapsButton'),'感应陷阱',rt,blocked);
  const pack=byId('field-pack'),canPack=moduleExists(rt.path);if(pack){pack.disabled=blocked||!canPack;pack.querySelector('.field-action-state').textContent=canPack?'整备 / 装备':'未解锁';}
  const build=byId('field-build');if(build)build.disabled=blocked||!doc.querySelector('#buildBtns .button, #craftBtns .button, #buyBtns .button');
  const workers=byId('field-workers');if(workers)workers.disabled=blocked||!moduleExists(rt.outside);
  const name=rt.world&&module===rt.world?'CITY / 外出探索':rt.space&&module===rt.space?'FLIGHT / 最终飞行':rt.path&&module===rt.path?'PACK / 出发准备':rt.fabricator&&module===rt.fabricator?'FABRICATOR / 制造':rt.ship&&module===rt.ship?'TRANSPORT / 运输艇':'SIGNAL / SHELTER';
  if(byId('field-mode'))byId('field-mode').textContent=name;
  if(byId('workspace-state'))byId('workspace-state').textContent=workspace.open?(required?'当前行动进行中':'点击收起'):'点击展开';
  const stores=rt.state?.stores||{},number=key=>Number.isFinite(Number(stores[key]))?Math.max(0,Math.floor(Number(stores[key]))).toLocaleString('zh-CN'):'—';
  if(byId('field-wood'))byId('field-wood').textContent=Object.hasOwn(stores,'wood')?number('wood'):'—';
  if(byId('field-food'))byId('field-food').textContent=Object.hasOwn(stores,'cured meat')?number('cured meat'):'—';
 }
 const bindings=[];
 const bind=(id,handler)=>{const button=byId(id);if(button){button.addEventListener('click',handler);bindings.push([button,handler]);}};
 for(const[id,target,module]of [['field-fire',null,'room'],['field-gather','gatherButton','outside'],['field-traps','trapsButton','outside']])bind(id,()=>{
  const rt=runtime(),node=byId(target||fireControlId(rt.state));
  invokeNativeControl(node,{jquery:rt.jquery,blocked:activeEvent(rt)||away(rt)||nativeCostInfo(node,rt).shortage,readMeta:n=>meta(n,rt),travel:()=>travel(rt[module],rt)});sync();
 });
 bind('field-pack',()=>{const rt=runtime();if(!activeEvent(rt)&&!away(rt)&&moduleExists(rt.path))openWorkspace(rt.path);sync();});
 bind('field-build',()=>{const rt=runtime();if(!activeEvent(rt)&&!away(rt))openWorkspace(rt.room);sync();});
 bind('field-workers',()=>{const rt=runtime();if(!activeEvent(rt)&&!away(rt))openWorkspace(rt.outside);sync();});
 bind('field-open-full',()=>openWorkspace());bind('field-open-workspace',()=>openWorkspace());
 const toggle=()=>{if(!workspace.open&&nativeRequired(runtime()))workspace.open=true;syncBody();};workspace.addEventListener('toggle',toggle);
 const observer=typeof win.MutationObserver==='function'?new win.MutationObserver(()=>{if(activeEvent(runtime())&&!workspace.open){workspace.open=true;syncBody();scroll();}}):null;
 observer?.observe(body,{childList:true,subtree:true});
 sync();const timer=win.setInterval(sync,interval);
 const destroy=()=>{if(stopped)return;stopped=true;win.clearInterval(timer);observer?.disconnect();workspace.removeEventListener('toggle',toggle);for(const[button,handler]of bindings)button.removeEventListener('click',handler);win.removeEventListener?.('pagehide',destroy);};
 win.addEventListener?.('pagehide',destroy,{once:true});
 return{sync,openWorkspace,destroy};
}
if(typeof document!=='undefined'&&!globalThis.__houseBridge?.isDisposed?.()){
 const console=createStudyConsole();
 globalThis.__houseBridge?.registerCleanup(console.destroy);
}
