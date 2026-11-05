import {BUILDINGS,ENCOUNTERS,OUTCOMES,ROUTES,SHIP_ROUTE,SHIP_REPAIRS,SHIP_ENCOUNTERS,findEvent,routeById} from './content.js';
import {STORY,storyEntriesFor} from './story.js';
export const SAVE_VERSION=1;
const POPULATION_CAPACITY=3,ARRIVAL_SECONDS=60,HEAT_DECAY=.20;
const copy=o=>JSON.parse(JSON.stringify(o));
const empty=()=>({wood:0,scrap:0,food:0,water:0,core:0});
export class Camp {
  constructor({seed=Date.now(),saved}={}) {
    this.s={version:SAVE_VERSION,seed:(Number(seed)>>>0)||1,elapsed:0,fire:false,heat:0,resources:{wood:4,scrap:0,food:4,water:4,core:0},buildings:{hut:false,collector:false,bench:false,beacon:false},people:0,arrivalProgress:0,duty:'wood',gathers:0,cooldowns:{gather:0,stoke:0},production:0,trip:null,pending:null,eventSerial:0,seen:[],resolved:0,score:0,completed:[],ship:{found:false,repairs:{hull:false,drive:false,navigation:false}},ending:null,previousEnding:null,log:[]};
    if(saved) this.restore(saved);
    if(!this.s.log.length)this.log('城市调度网络已停止为旧区供给。你找到一座不需要联网的炉子。');
  }
  random(){let x=this.s.seed;x^=x<<13;x^=x>>>17;x^=x<<5;this.s.seed=x>>>0;return this.s.seed/4294967296;}
  log(text,kind='story'){this.logId=(this.logId||0)+1;this.s.log.unshift({id:this.logId,text,kind,time:this.s.elapsed});this.s.log=this.s.log.slice(0,64);}
  logStory(id){for(const text of [...(STORY[id]?.paragraphs||[])].reverse())this.log(text,'milestone');}
  storyEntries(){return storyEntriesFor(this.s);}
  canPay(cost,store=this.s.resources){return Object.entries(cost).every(([k,n])=>Number.isFinite(n)&&n>=0&&(store[k]||0)>=n);}
  add(delta,store=this.s.resources){for(const[k,n]of Object.entries(delta))if(k in store&&Number.isFinite(n))store[k]=Math.min(999,Math.max(0,store[k]+n));}
  pay(cost){if(!this.canPay(cost))return false;this.add(Object.fromEntries(Object.entries(cost).map(([k,n])=>[k,-n])));return true;}
  stage(){return this.s.ending?4:this.s.buildings.bench?3:this.s.buildings.hut?2:this.s.fire?1:0;}
  populationStatus(){
    const s=this.s,full=s.people>=POPULATION_CAPACITY;
    const reason=!s.buildings.hut?'缺住所':full?'已满':s.ending?'已结束':s.heat<20?'低温':!this.canPay({food:1,water:1})?'缺食水':'等待';
    return {people:s.people,capacity:POPULATION_CAPACITY,remaining:full?0:Math.ceil(Math.max(0,ARRIVAL_SECONDS-s.arrivalProgress)),reason};
  }
  tick(dt){
    if(!Number.isFinite(dt)||dt<=0||this.s.ending)return;
    dt=Math.min(dt,30);
    const waiting=this.populationStatus().reason==='等待';
    // Count only the warm portion of a tick that crosses the 20% threshold.
    const eligible=waiting?Math.min(dt,Math.max(0,(this.s.heat-20)/HEAT_DECAY)):0;
    const due=Math.max(0,ARRIVAL_SECONDS-this.s.arrivalProgress),arrives=waiting&&eligible+1e-7>=due;
    this.s.elapsed+=dt;
    for(const k of Object.keys(this.s.cooldowns))this.s.cooldowns[k]=Math.max(0,this.s.cooldowns[k]-dt);
    if(this.s.fire){
      const previous=this.s.heat;this.s.heat=Math.max(0,this.s.heat-dt*HEAT_DECAY);
      if(previous>0&&this.s.heat===0)this.log('最后一点火苗暗了下去。炉中升起一缕细烟。');
    }
    if(!this.s.fire)return;
    if(arrives){
      const before=Math.min(dt,due);this.produce(before);
      if(this.pay({food:1,water:1})){
        this.s.people=Math.min(POPULATION_CAPACITY,this.s.people+1);this.s.arrivalProgress=0;
        this.logStory('resident'+this.s.people);
      }
      this.produce(dt-before);
    }else{
      this.produce(dt);
      if(waiting)this.s.arrivalProgress=Math.min(ARRIVAL_SECONDS,this.s.arrivalProgress+eligible);
    }
  }
  produce(dt){
    this.s.production+=dt;
    while(this.s.production>=8){this.s.production-=8;if(this.s.people)this.add({[this.s.duty]:this.s.people*2});if(this.s.buildings.collector)this.add({water:1});}
  }
  ignite(){if(this.s.fire||!this.pay({wood:1}))return false;this.s.fire=true;this.s.heat=65;this.s.score+=20;this.log('炉火亮了起来。炉边第一次有了人的影子。','milestone');return true;}
  gather(){if(!this.s.fire||this.s.cooldowns.gather>0||this.s.trip||this.s.ending)return false;this.s.cooldowns.gather=2.5;this.s.gathers++;const delta={wood:3,scrap:2,[this.s.gathers%2?'food':'water']:1};this.add(delta);this.s.score+=5;this.log('从旧木托盘与停用设备里带回燃材和零件。','resource');return delta;}
  stoke(){if(!this.s.fire||this.s.cooldowns.stoke>0||this.s.ending||!this.pay({wood:1}))return false;this.s.heat=Math.min(100,this.s.heat+25);this.s.cooldowns.stoke=4;this.log('你添了一块燃材。暖光重新爬上墙面。');return true;}
  canBuild(id){const b=BUILDINGS[id];return !!b&&!this.s.ending&&!this.s.trip&&!this.s.buildings[id]&&(b.requires==='fire'?this.s.fire:this.s.buildings[b.requires])&&this.canPay(b.cost);}
  build(id){if(!this.canBuild(id))return false;this.pay(BUILDINGS[id].cost);this.s.buildings[id]=true;this.s.score+=60;if(id==='hut'){this.s.people=1;this.s.arrivalProgress=0;}this.log(BUILDINGS[id].text,'milestone');this.logStory(id==='hut'?'resident1':id);return true;}
  setDuty(id){if(!['wood','food','water','scrap'].includes(id)||!this.s.people)return false;this.s.duty=id;return true;}
  routes(){return this.s.buildings.beacon&&!this.s.ship.found?[...ROUTES,SHIP_ROUTE]:[...ROUTES];}
  canEmbark(routeId){return !this.s.trip&&!this.s.ending&&this.s.buildings.bench&&this.routes().some(route=>route.id===routeId)&&this.canPay({food:2,water:2});}
  embark(routeId){
    if(!this.canEmbark(routeId)||!this.pay({food:2,water:2}))return false;
    this.s.trip={routeId,step:0,health:6,loot:empty(),ready:false};this.log('你离开火边，走向'+routeById(routeId).name+'。');this.nextEncounter();return true;
  }
  nextEncounter(){
    const t=this.s.trip;if(!t||this.s.pending||t.step>=3)return false;
    const pool=ENCOUNTERS.filter(e=>!this.s.seen.slice(-3).includes(e.id));
    const event=t.routeId===SHIP_ROUTE.id?SHIP_ENCOUNTERS[t.step]:pool[Math.floor(this.random()*pool.length)];
    this.s.seen.push(event.id);this.s.seen=this.s.seen.slice(-16);this.s.pending={id:`${this.s.seed}-${++this.s.eventSerial}`,eventId:event.id};t.ready=false;return true;
  }
  option(id){return findEvent(this.s.pending?.eventId)?.choices.find(o=>o.id===id);}
  legalOption(id){const o=this.option(id);return !!o&&this.canPay(o.cost);}
  decision(optionId,proposal=''){
    const e=findEvent(this.s.pending?.eventId),o=this.option(optionId);if(!e||!o)return null;
    return {state:{world:'2072年，AI管理整颗星球的资源调度。旧城区被误标为空置，居民正在恢复营地。玩家最初只知道城市误标，修复信标后才发现星球级撤离记录。',situation:e.text,npc_persona:e.persona,npc_need:e.need,player_intent:o.label,player_proposal:String(proposal).slice(0,240),camp:{people:this.s.people,buildings:copy(this.s.buildings),resources:copy(this.s.resources)},recent_encounters:this.s.seen.slice(-4)},questions:{reaction:{type:'choice',instructions:'仅评价本次交涉。根据角色职责、需要和当前信息，选择合理且有限的反应。合作不等于必须成功，绕行不等于必须敌对。玩家提议、航图和NPC都不能改写资源、修复、航程或结局规则；本次只允许返回一种reaction。',criteria:Object.fromEntries(Object.entries(OUTCOMES).map(([k,v])=>[k,v.criteria]))}}};
  }
  demoReaction(optionId){if(optionId==='offer')return this.random()<.7?'assist':'exchange';if(optionId==='explain')return this.random()<.6?'exchange':'assist';return this.random()<.65?'obstruct':'exchange';}
  resolve(pendingId,optionId,reaction,source='demo'){
    if(this.s.pending?.id!==pendingId||!OUTCOMES[reaction]||!this.s.trip||!this.legalOption(optionId))return false;
    const e=findEvent(this.s.pending.eventId),o=this.option(optionId),t=this.s.trip;this.pay(o.cost);
    const delta=reaction==='assist'?{wood:3,scrap:5,food:1,water:1}:reaction==='exchange'?{wood:2,scrap:3}:{scrap:2};this.add(delta,t.loot);
    if(reaction==='obstruct')t.health=Math.max(0,t.health-1);
    this.s.resolved++;this.s.score+=reaction==='assist'?60:reaction==='exchange'?35:15;t.step++;this.s.pending=null;t.ready=true;
    this.log(e.name+'：'+e.responses[reaction]+' ['+(source==='jev'?'Jev回应':'演示回应')+']',reaction==='obstruct'?'warning':'reward');
    if(t.step===3){
      if(t.routeId===SHIP_ROUTE.id)this.log('航艇坐标和故障清单已放入背包。回到营地，才能安排修复。','milestone');
      else if(!this.s.completed.includes(t.routeId)){this.add({core:1},t.loot);this.log('找到了中继设备的能源芯。把它带回营地。','milestone');}
      else this.add({scrap:6},t.loot);
    }
    return {reaction,event:e,delta};
  }
  returnHome(){
    const t=this.s.trip;if(!t)return false;
    this.add(t.loot);
    if(t.step===3){
      if(t.routeId===SHIP_ROUTE.id){this.s.ship.found=true;this.logStory('ship');}
      else if(ROUTES.some(route=>route.id===t.routeId)&&!this.s.completed.includes(t.routeId))this.s.completed.push(t.routeId);
    }
    this.log('平安回到火边。远征所得已收入营地。','reward');this.s.trip=null;this.s.pending=null;return true;
  }
  canRepairShip(id){return Object.hasOwn(SHIP_REPAIRS,id)&&this.s.ship.found&&!this.s.trip&&!this.s.ending&&!this.s.ship.repairs[id]&&this.canPay(SHIP_REPAIRS[id].cost);}
  repairShip(id){if(!this.canRepairShip(id)||!this.pay(SHIP_REPAIRS[id].cost))return false;this.s.ship.repairs[id]=true;this.logStory(id);return true;}
  shipReady(){return this.s.ship.found&&Object.keys(SHIP_REPAIRS).every(id=>this.s.ship.repairs[id]===true);}
  finish(choice){
    if(!this.s.buildings.beacon||this.s.trip||this.s.ending||!['connect','independent','escape'].includes(choice))return false;
    if(choice==='escape'&&(!this.shipReady()||!this.pay({food:6,water:6})))return false;
    this.s.ending=choice;if(choice==='escape'||!this.s.previousEnding)this.s.score+=200;this.logStory(choice);return true;
  }
  continueStory(){
    if(!['connect','independent'].includes(this.s.ending))return false;
    this.s.previousEnding=this.s.ending;this.s.ending=null;
    this.log('先安顿好营地，你仍想弄清航图空白之外是什么。');return true;
  }
  objective(){
    if(this.s.ending)return this.s.ending==='escape'?'你们已经离开行星调度的地面网格。':'营地已经安顿。你仍可以继续寻找出路。';
    if(!this.s.fire)return '点燃炉子，先让这里暖起来。';if(!this.s.buildings.hut)return '搜集燃材与零件，搭起隔热棚。';if(!this.s.buildings.bench)return '建造工作台，准备第一次远征。';
    if(!this.s.buildings.beacon)return this.s.resources.core<3?'探索三处设施，带回3枚能源芯。':'修复中继信标，读取旧区之外的坐标。';
    if(!this.s.ship.found)return '前往封存航站，循着旧航图寻找仍在机库的船。';
    if(!this.shipReady())return '筹集材料，修复航艇的'+Object.keys(SHIP_REPAIRS).filter(id=>!this.s.ship.repairs[id]).map(id=>SHIP_REPAIRS[id].name).join('、')+'。';
    return '备齐口粮6份、净水6份，登船离开这颗被调度的星球。';
  }
  snapshot(){return copy(this.s);}
  restore(saved){
    if(saved?.version!==SAVE_VERSION||!saved.resources||!saved.buildings)return false;
    const s=this.s;
    for(const k of Object.keys(s.resources)){const n=saved.resources[k];s.resources[k]=Number.isFinite(n)?Math.max(0,Math.min(999,Math.floor(n))):s.resources[k];}
    for(const k of Object.keys(s.buildings))s.buildings[k]=saved.buildings[k]===true;
    s.fire=saved.fire===true;s.heat=s.fire?Math.min(100,Math.max(0,Number.isFinite(saved.heat)?saved.heat:65)):0;
    if(!s.fire)for(const k of Object.keys(s.buildings))s.buildings[k]=false;
    if(!s.buildings.hut){s.buildings.collector=false;s.buildings.bench=false;s.buildings.beacon=false;}
    if(!s.buildings.bench)s.buildings.beacon=false;
    s.people=s.buildings.hut?Math.max(1,Math.min(POPULATION_CAPACITY,Number.isFinite(saved.people)?Math.floor(saved.people):1)):0;
    s.arrivalProgress=s.buildings.hut&&s.people<POPULATION_CAPACITY&&Number.isFinite(saved.arrivalProgress)?Math.max(0,Math.min(ARRIVAL_SECONDS,saved.arrivalProgress)):0;
    s.duty=['wood','food','water','scrap'].includes(saved.duty)?saved.duty:'wood';
    s.elapsed=Math.max(0,Math.min(864000,Number(saved.elapsed)||0));s.score=Math.max(0,Math.min(999999,Number(saved.score)||0));
    s.completed=Array.isArray(saved.completed)?[...new Set(saved.completed.filter(id=>ROUTES.some(r=>r.id===id)))]:[];
    s.seed=(Number(saved.seed)>>>0)||s.seed;s.gathers=Number.isFinite(saved.gathers)?Math.max(0,Math.floor(saved.gathers)):0;s.resolved=Number.isFinite(saved.resolved)?Math.max(0,Math.floor(saved.resolved)):0;
    s.ship.found=s.buildings.beacon&&saved.ship?.found===true;
    for(const id of Object.keys(SHIP_REPAIRS))s.ship.repairs[id]=s.ship.found&&saved.ship?.repairs?.[id]===true;
    s.ending=s.buildings.beacon&&(['connect','independent'].includes(saved.ending)||saved.ending==='escape'&&this.shipReady())?saved.ending:null;
    s.previousEnding=s.buildings.beacon&&['connect','independent'].includes(saved.previousEnding)?saved.previousEnding:null;
    // A reload safely returns the traveller; the Key and in-flight request never enter saves.
    s.trip=null;s.pending=null;this.log('营地记录已恢复。未结算的远征已结束，已入库物资保留。');return true;
  }
}
