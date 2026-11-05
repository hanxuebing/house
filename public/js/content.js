export const RESOURCE_NAMES={wood:'燃材',scrap:'零件',food:'口粮',water:'净水',core:'能源芯'};
export const BUILDINGS={
  hut:{name:'隔热棚',cost:{wood:9,scrap:4},text:'有了挡风的地方，第一位旧区居民留下了。温暖和食水会吸引更多人，最多容纳3位居民。',requires:'fire'},
  collector:{name:'集水器',cost:{wood:8,scrap:5},text:'冷凝管开始滴水。它不需要配给许可。',requires:'hut'},
  bench:{name:'工作台',cost:{wood:12,scrap:8},text:'一块旧电路板亮了。现在可以整理远征装备。',requires:'hut'},
  beacon:{name:'中继信标',cost:{scrap:12,core:3},text:'旧区的坐标重新出现在城市网络里。',requires:'bench'},
};
export const ROUTES=[
  {id:'waterworks',name:'配给站',glyph:'≋',text:'自动配给仍在运转，名单里却没有你们。',color:'#8ccdbb'},
  {id:'depot',name:'自动仓库',glyph:'▦',text:'分拣机在空旷的货架之间反复清点库存。',color:'#d6b56f'},
  {id:'relay',name:'中继塔',glyph:'⌁',text:'一道请求，就能让城市知道这里还有人。',color:'#83b9d9'},
];
export const SHIP_ROUTE={id:'spaceport',name:'封存航站',glyph:'↟',text:'信标回执留下一组封存坐标，那里不在现行路网之中。',color:'#b7b4df'};
export const SHIP_REPAIRS={
  hull:{name:'外壳',cost:{scrap:12,wood:6},text:'外壳裂口已经封好，舱室重新密闭。'},
  drive:{name:'推进器',cost:{scrap:18,water:3},text:'冷却回路接通，推进器通过点检。'},
  navigation:{name:'离线导航',cost:{scrap:10},text:'旧星图已装入离线导航，不再等待地面通行许可。'}
};
export const routeById=id=>ROUTES.find(route=>route.id===id)||(id===SHIP_ROUTE.id?SHIP_ROUTE:undefined);
export const OUTCOMES={
  assist:{label:'协助',criteria:'提议符合对方的需求或职责，并提供了足够可信的理由；对方愿意提供有限协助。'},
  exchange:{label:'交换',criteria:'对方愿意进行有条件的交换或短暂放行，但不额外帮助。'},
  obstruct:{label:'受阻',criteria:'提议与对方的明确职责或当前需求冲突；对方要求绕行或补充证明。'},
};
const choices=(gift='递出一份口粮')=>[
  {id:'offer',label:gift,cost:{food:1},hint:'付出一点物资，表达合作意愿',approach:'合作'},
  {id:'explain',label:'说明旧区的情况',cost:{},hint:'提供你们仍在生活的现场记录',approach:'说明'},
  {id:'bypass',label:'从维护通道绕过去',cost:{},hint:'节省物资，但会消耗体力',approach:'绕行'},
];
export const ENCOUNTERS=[
  {id:'nurse',name:'乔宁 / 社区护工',glyph:'+',title:'还有人需要热水',persona:'务实而温和，最在乎伤病者和食品是否足够。',text:'乔宁提着一个停电的保温箱。她在名单外照顾着两位老人。',need:'需要食物和一处能烧热水的地方',choices:choices(),responses:{assist:'她分出净水与应急包，又在你的地图上标了一条近路。',exchange:'你们交换了补给。她说，下次可以来火边坐坐。',obstruct:'她必须先照顾病人。你绕过隔离护栏，继续前进。'}},
  {id:'inspector',name:'巡检单元 03',glyph:'◉',title:'未登记的热源',persona:'严格执行城市管理规则，但允许居民提交现场证据申请临时通行。',text:'巡检镜头扫过你的背包：“该区域的登记人口为零。请解释热源。”',need:'需要可信的居民存在证明，而不是空口命令',choices:choices('递出补给作为现场证明'),responses:{assist:'镜头转为青色。你获得了临时通行，并领回一箱遗漏的物资。',exchange:'它记录了你的说明，留出一条临时通道。',obstruct:'核验没有通过。你沿废弃管线绕行了一段。'}},
  {id:'courier',name:'阿祁 / 旧区配送员',glyph:'>',title:'投递失败的包裹',persona:'机灵，重视互助和可兑现的交换，不喜欢被指挥。',text:'阿祁的配送车卡在识别闸前。货物就在车上，收件地址却已被撤销。',need:'需要有人帮忙确认地址，或以补给换取搬运',choices:choices(),responses:{assist:'你们一起卸下了货物。他把多出的零件塞给了你。',exchange:'他愿意交换一部分货物，保留足够口粮继续赶路。',obstruct:'闸门再次亮红。你们暂时分开，从两侧寻找通道。'}},
  {id:'ration',name:'岑舟 / 配给站值班员',glyph:'=',title:'名单之外',persona:'谨慎，关心实际库存和现场证明；能在授权范围内处理临时配给。',text:'岑舟指着终端：“系统只允许给有效地址发水。可我知道那里有人。”',need:'需要可核验的现场记录与合理的配给请求',choices:choices(),responses:{assist:'他为旧区建立了临时记录，还让你带走一批回收电池。',exchange:'你换到了净水，终端里多了一条待审核记录。',obstruct:'他暂时无法改变配额。你沿站外的旧水渠继续找路。'}},
  {id:'sorter',name:'回收分拣机',glyph:'#',title:'这不是垃圾',persona:'依据物品状态和用途分类，可接受明确的重复利用说明。',text:'机械臂正把一箱完好的旧件推向压缩口。箱子上写着“低利用率资产”。',need:'需要说明旧件的实际用途，或完成一次等价交换',choices:choices('交出补给包装申请交换'),responses:{assist:'机械臂改为分拣可用件。一整箱零件落在你面前。',exchange:'它划出一小批可回收零件，允许你带走。',obstruct:'压缩口暂时关闭。你从外围捡到几件漏下的零件。'}},
  {id:'greenhouse',name:'自维持温室',glyph:'♧',title:'仍在生长',persona:'温室管理程序优先维持植物存活，可接受合理的资源共享。',text:'无人照料的温室仍有绿色。门口的屏幕显示：“等待授权领取。”',need:'需要保护作物并确认不会破坏维持设备',choices:choices(),responses:{assist:'灌溉灯依次亮起。你带走口粮，也留下了旧区的坐标。',exchange:'一道侧门开启。它允许你取走当日的剩余收成。',obstruct:'温室要求补充说明。你带着少量落果离开。'}},
  {id:'guard',name:'低电量物流单元',glyph:'[]',title:'最后一程',persona:'优先安全返航与交付货物，电量不足时会接受可信的互助。',text:'物流单元在原地缓慢转圈。它的返航路径经过一条已不存在的道路。',need:'需要一条可用路线或能节省电量的帮忙',choices:choices(),responses:{assist:'你重新指了一条地面路径。它留下备用电池和一包物资。',exchange:'你们交换了路线与补给，它沿旧路慢慢离开。',obstruct:'它暂时停机等待。你爬过断裂路面，绕到另一侧。'}},
  {id:'resident',name:'旧区居民',glyph:'@',title:'门牌还在',persona:'警惕陌生人，但愿意帮助真正关心旧区的人。',text:'有人从卷帘门后探出头：“城里说我们已经搬走了，你也是来清点的吗？”',need:'需要确认你的善意与重建营地的实际行动',choices:choices(),responses:{assist:'门被拉开。里面的人送出燃材，又告诉你哪里还留着能源芯。',exchange:'你们交换了必需品。门牌被郑重地交给你拍照。',obstruct:'门轻轻关上。你尊重他们的决定，继续沿路寻找。'}},
];
export const SHIP_ENCOUNTERS=[
  {id:'spaceport-gate',name:'通航闸 09',glyph:'[]',title:'撤离已经完成',persona:'封存维护区的旧通航闸，只核对现场凭证。记录显示撤离完成，但允许人工检视维护入口。',text:'封存航站的闸口亮着：“撤离已经完成，请返回登记住址。”闸后却还有一道未封死的维护门。',need:'需要确认这里仍有活人，以及本次进入不会损坏封存设备',choices:choices('递交一份口粮作补给样本'),responses:{assist:'闸口登记了现场补给，开启检视通道。你在旧路牌上找到“航图档案”的方向。',exchange:'你留下现场记录，从闸口侧面的检视通道进入。旧路牌指向航图档案。',obstruct:'闸口拒绝改写撤离记录。你沿外墙绕到维护门，仍能继续寻找航图档案。'}},
  {id:'spaceport-charts',name:'纸本航图柜',glyph:'≡',title:'不再更新的星位',persona:'航图档案室的离线索引设备，只管理纸本目录；不会修改人口记录或直接修复航艇。',text:'档案室的屏幕停在旧年份。纸本航图柜里夹着一张手工清单：“维护运输艇，机库三号，封存待拆。”',need:'需要妥善读取旧航图，保留离线导航所需的原始星位',choices:choices('留下密封口粮，请求检视档案'),responses:{assist:'索引设备标出可读的旧航图。机库三号没有拆解回执，你带上复印件继续前进。',exchange:'你抄下星位与机库编号，把原件留在柜内。离线航图仍然有用。',obstruct:'柜锁没有响应。你从公开索引抄下星位，再沿地面的旧标线寻找机库三号。'}},
  {id:'spaceport-hangar',name:'封存机库',glyph:'⌂',title:'还有一艘船',persona:'机库内仍待拆解的维护运输艇与低功耗检视终端，只报告现状，不能代替玩家支付修复费用或批准起飞。',text:'卷门后是一艘小型维护运输艇，舱门还在，发动机没有被拆走。检视终端列出三处故障：外壳、推进器、离线导航。',need:'需要带回真实机况和坐标，在营地准备修复材料',choices:choices('留下一份口粮，标记人工检视现场'),responses:{assist:'检视终端打印出故障清单。你记下船的位置，准备带着航图和坐标回到营地。',exchange:'你完成外观检查，抄下三项故障和机库坐标。接下来需要回营地筹集材料。',obstruct:'终端拒绝启动全面点检。你仍从铭牌和手工检视中确认三项故障，带着机库坐标返回。'}}
];
export const findEvent=id=>ENCOUNTERS.find(e=>e.id===id)||SHIP_ENCOUNTERS.find(e=>e.id===id);
