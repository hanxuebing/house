import {BUILDINGS,SHIP_REPAIRS,SHIP_ROUTE,routeById} from './content.js';

export const CONTROL_TABS=['camp','build','expedition'];

/** UI projection only: Camp remains responsible for costs and legal actions. */
export function compactView(state,{tab='camp',wasTravelling=false}={}){
  const travelling=!!state.trip;
  const activeTab=state.ending?'camp':travelling?'expedition':wasTravelling?'camp':CONTROL_TABS.includes(tab)?tab:'camp';
  const missing=Object.keys(BUILDINGS).filter(id=>!state.buildings[id]);
  const unlocked=id=>BUILDINGS[id].requires==='fire'?state.fire:state.buildings[BUILDINGS[id].requires];
  // The workbench advances the story; the collector remains an available
  // optional improvement instead of blocking the first expedition.
  const nextBuildId=['hut','bench','beacon'].find(id=>missing.includes(id))||missing[0]||null;
  return {
    tab:activeTab,travelling,nextBuildId,
    additionalBuildIds:missing.filter(id=>id!==nextBuildId&&unlocked(id)),
    builtCount:Object.values(state.buildings).filter(Boolean).length
  };
}

export function eventSummary(text,limit=38){
  const normalized=String(text??'').replace(/\s+/g,' ').trim(),characters=Array.from(normalized);
  return characters.length<=limit?normalized:characters.slice(0,limit-1).join('')+'…';
}

export function populationNotice({people,capacity,remaining,reason}){
  const message={
    '缺住所':'先搭建隔热棚',
    '低温':'炉火太弱，请添柴',
    '缺食水':'请补足口粮和净水',
    '已满':'隔热棚住满了',
    '已结束':'居民到访已结束',
    '等待':`约${remaining}秒后来访`
  }[reason]||'等待下一位居民';
  return `${people}/${capacity}位居民 · ${message}`;
}

export function journeyCopy(state){
  const repaired=Object.keys(SHIP_REPAIRS).filter(id=>state.ship?.repairs?.[id]).length,ready=!!state.ship?.found&&repaired===Object.keys(SHIP_REPAIRS).length;
  let copy;
  if(state.ending==='escape')copy={phase:'07 / 越过轨道',title:'北桥站，全员离港',summary:'所有人都已登船。地表的炉灯，落在了身后。',narrative:'舷梯收起时，北桥站没有留下任何一个人。你们带着火边的故事，越过了管理AI的轨道边界。'};
  else if(state.ending)copy={phase:'留守 / 一种选择',title:'你们选择留下',summary:'留守结局已达成。也可以继续寻找出路。',narrative:'你们曾选择留在这颗星球。炉边的生活会继续，而信标记录里的封存航站，仍有一条尚未走过的路。'};
  else if(ready)copy={phase:'06 / 准备离港',title:'带所有人一起离开',summary:'飞船已修好。备齐口粮和净水各6份，全员登船。',narrative:'舱体、推进器与导航都已修复。船上为每位居民留了位置；你们只差一次航行的补给。城市只是这颗AI管理星球的一小格，而外面的航路仍然存在。'};
  else if(state.ship?.found)copy={phase:'05 / 修复飞船',title:`离港准备 ${repaired}/3`,summary:`修复进度 ${repaired}/3。舱体、推进器和导航都要恢复。`,narrative:'你们把封存航站的记录带回北桥站。那艘船仍有离开星球的能力，只是需要重新密封舱体、修复推进器，再写入一份不受城市网络调度的航路。'};
  else if(state.buildings.beacon)copy={phase:'04 / 航站回波',title:'信号之后，还有一条路',summary:'信标收到封存航站坐标。前往寻找离开星球的方法。',narrative:'信标并非终点。回波里藏着一处封存航站的坐标，和不属于城市配给系统的离港记录。你们决定先去看看，那里是否还留着一艘船。'};
  else if(state.buildings.bench)copy={phase:'03 / 城市边缘',title:'把远方的线索带回来',summary:'探索三处设施，带回能源芯，修复中继信标。',narrative:'北桥站有了工作台。居民们把找到的零件分门别类，在旧地图上标出三处仍有电的设施。信标也许能让你们联系到城市之外的地方。'};
  else if(state.buildings.hut)copy={phase:'02 / 营地',title:'火边开始有了日常',summary:'居民开始帮忙。建好工作台就能远征。',narrative:'有人在火边留下，也有人带来了热水、旧门牌和没有投递完成的包裹。北桥站从一个人的炉子，变成了几个人共同维持的营地。'};
  else if(state.fire)copy={phase:'01 / 炉火',title:'让火边多一个人',summary:'回收物资，搭起第一座隔热棚。',narrative:'先回收物资，再搭一个挡风的地方。管理网络把旧区标成了空置，但这里仍有人的足迹。火是你们第一件不需要许可的东西。'};
  else copy={phase:'未登记热源',title:'一座离线的炉子',summary:'先点燃炉子，让旧区有一处暖光。',narrative:'城市调度AI把旧区标成了空置。风里还有人，却没有一盏灯为他们亮着。你在北桥站找到一座不用联网的炉子。'};
  if(state.trip){const route=routeById(state.trip.routeId);copy={...copy,title:route?.name||'远征途中',narrative:state.trip.routeId===SHIP_ROUTE.id?'沿着信标回波前往封存航站。带回记录，才能让所有人一起准备离开。':'每次相遇都可以交涉。所有所得先放入背包，记得带它们回家。'};}
  return {...copy,repaired,ready};
}

export function campNextStep(state){
  const journey=journeyCopy(state);
  if(state.ending)return {hidden:true,tab:'camp',label:'当前篇章已结束',emphasized:false};
  if(state.ship?.found)return {hidden:false,tab:'build',label:journey.ready?'查看飞船与离港准备 →':`修复飞船 · ${journey.repaired}/3 →`,emphasized:!journey.ready};
  if(state.buildings.beacon)return {hidden:false,tab:'expedition',label:'前往封存航站，寻找飞船 →',emphasized:true};
  return {hidden:false,tab:state.buildings.bench?'expedition':'build',label:state.buildings.bench?'整备远征，寻找能源芯 →':'查看下一项建设 →',emphasized:false};
}

/** Distinguish the postgame clue from the original three energy-core routes. */
export function tripResultCopy(state){
  const trip=state.trip;if(!trip)return null;
  const shipRoute=trip.routeId===SHIP_ROUTE.id,complete=trip.step>=3;
  const coreEarned=complete&&!shipRoute&&!state.completed.includes(trip.routeId);
  return {
    shipRoute,complete,
    title:!complete?'路还在前面':shipRoute?'找到了飞船坐标':'这一程走完了',
    note:!complete?'物资暂存背包，回营后入库':shipRoute?'带回记录，才能解锁飞船修复':coreEarned?'能源芯已放入背包':'这一处已探索，零件已放入背包',
    action:complete?'home':'next',
    label:!complete?'继续前进 →':shipRoute?'带回飞船记录 ←':coreEarned?'带着能源芯回家 ←':'带回物资 ←',
    subtitle:complete?'返营后保存本次所得':'下一处遭遇'
  };
}
