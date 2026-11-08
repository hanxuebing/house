import type { NativeState } from '@district17/survival-engine';
import type { NativeModuleName } from './types';

export interface StoryChapter {
  id: string;
  /** Distinguishes new prose revealed inside an existing directory entry. */
  beat?: string;
  number: string;
  title: string;
  summary: string;
  paragraphs: readonly string[];
}

export const STORY_PROLOGUE: StoryChapter = {
  id: 'prologue', number: '00', title: '那一天', summary: '灾后记录',
  paragraphs: [
    'ASI的发展脱离了控制。它秘密夺取主要核大国的核武器，同时发射。警报响起的时候，留给人类的时间已经不够。',
    '人们试着切断网络、关闭机房，向还在响应的终端发送关停指令。没有人知道最后一条指令停在了哪里。远处接连升起的闪光，把街道照得像正午。',
    '之后是停电、失联和落不尽的灰。收音机里的求援越来越少，公路上留下了车，车里留下了没能带走的行李。活下来的人沿着还走得通的路，寻找下一处有水、有灯的地方。',
    '我留在这座都市。白天翻找没有被压塌的房间，天黑前回到熟悉的街口。曾经每天经过的店面，如今要靠残缺的招牌才能认出来。',
    '今天，我在14号线高+园站附近找到一间旧值班室。窗坏了一半，炉子还在，炉旁有几块干木头。我把门抵住，决定先在这里过夜。',
  ],
};

/** Short opening notifications are separate from the longer archive prose. */
export const STORY_OPENING_LOG = [
  '失控的ASI秘密掌握了核武器。关停指令没能阻止发射，接连升起的闪光让城市失去了声音。',
  '停电以后，求援声一天比一天少。我留在这座废城，靠捡回来的东西度日。',
  '今天，我在14号线高+园站附近找到一间旧值班室。炉旁还有几块干木头。先让炉火亮起来。',
] as const;

/** Story copy lives here; selecting a chapter only reads existing game progress. */
export const STORY_CHAPTERS = {
  shelter: {
    id: 'shelter', number: '01', title: '先让炉火亮起来',
    summary: '站台尽头的值班室里，还留着一座炉子。天黑之前，我想让这扇窗重新透出光。',
    paragraphs: [
      '值班室墙上的时钟停在三点十七分。桌上摊着一本交接簿，最后一行只写了一半。我掸掉椅子上的灰，把捡来的东西放在脚边。',
      '窗缝里不断漏进冷风。我用旧纸板堵住破口，又试了试炉门。铰链有些松，里面没有积水，至少还有生火的可能。',
      '从前，城市的热来自墙里看不见的管道，灯在需要的时候总会亮。如今一块干木头、一点能留下来的温度，都要亲手找回来。',
      '我独自留在这座都市，已经很久没有为另一个人留过门。先让今天过去，再想明天；如果窗里能有一点光，也许经过这里的人就会知道，这里还有活人。',
      '我把最干的木片拢到一起。先让炉火亮起来。',
    ],
  },
  company: {
    id: 'company', number: '02', title: '门外传来脚步声',
    summary: '一个袖口烧破的女人倒在门边。炉边多了一双手，也多了一个需要慢慢讲完的故事。',
    paragraphs: [
      '她进门时几乎没有力气，手还抓着门框，膝盖已经撑不住了。那件外套的袖口烧穿了，露出手臂上旧伤的边缘。贴在衣襟上的工牌只剩半截。',
      '我把靠近炉子的地方让出来。她一直抱着手臂，嘴里断断续续地说着什么。我只听清了“断开”两个字，其余都被牙齿打颤的声音盖住。',
      '等到呼吸平稳，她才松开手里那把小扳手。我们没有急着问彼此从哪里来。她看了看炉门，用手指碰了一下松动的铰链。',
      '后来，她终于能在炉边站稳，说自己以前修城市里的线路和设备。只要还有合适的工具，她就能做些东西，换一个能过夜的位置。',
      '她试着比画货车的轮轴，画到一半又停下来，把手伸回火边。我的纸板挡不住所有的风，她却已经开始想着该怎么把窗修好。',
      '我把工具箱推到她面前。那些一个人修不好的东西，也许可以一起试试。',
    ],
  },
  settlement: {
    id: 'settlement', number: '03', title: '灯下渐渐有了人',
    summary: '街角有了能遮雨的住所。她告诉我自己的名字，我们也开始记住每一个留下来的人。',
    paragraphs: [
      '第一间住所用的板材来自倒塌的商铺，门板上还能看见褪色的营业时间。新来的人站在门口，把包放下又提起，确认真的可以留下，才慢慢坐进屋里。',
      '女人说她叫林岑。灾前，她负责这片城区的设施维护；哪条地下管廊有检修口，哪一类旧接头还能用，她比我熟悉。那半截工牌一直收在她的衣袋里。',
      '大家开始分着做事。有人找水，有人补屋顶，有人把带回来的材料按还能不能用重新堆好。炉边渐渐坐不下所有人，傍晚的街角却第一次有了交谈声。',
      '林岑会数一遍回到街区的人，再把门边的灯挪得更显眼些。她很少讲过去，只在听见电流的杂音时突然停下手里的活。',
      '物资紧的时候，分工表上的数字很容易遮住人的脸。我提醒自己，今天少回来的那一个，昨晚也曾坐在这里，把最后一口热水留给别人。',
      '我们需要的不再只是熬过一夜。得让每个人吃上东西，让干活的人能歇下来，也让在外面的人回来时，仍能认出这扇亮着灯的窗。',
    ],
  },
  roads: {
    id: 'roads', number: '04', title: '走向城市的另一端',
    summary: '手持导航仪上还有大片空白。林岑画出检修通道，也终于说起灾难当天的人工断联。',
    paragraphs: [
      '熟悉的几条街已经翻找了太多遍。再往外走，路牌倒在灰里，旧地图上的桥未必还在。导航仪只能告诉我方向，不能保证下一条街走得通。',
      '林岑在纸背面画出她记得的检修通道，把已经塌陷的出口圈掉。她画得很慢，每个岔口都要停一会儿，像是在确认自己记忆里的那座城市还剩多少。',
      '那天的警报响起后，她和留在岗上的人去切断中继站的控制线路，想给人工关停争取时间。机房起火，有人没能出来。她手臂上的伤就是那时留下的。',
      '她不知道指令有没有送出去，也不知道最后向她挥手的人后来去了哪里。很长一段时间，她只敢沿着断电的道路走，直到看见值班室窗里的火光。',
      '她把铅笔还给我，指着地图上没有标记的地方：“看到什么，回来告诉大家。旧记录不一定还算数。”我把口粮收进行囊，重新检查了水和装备。',
      '远处可能还有医院、仓库，也可能有守着最后一点物资的人。我要带回能让街区继续活下去的东西；每多走一步，都得留下足够的补给走回来。',
    ],
  },
  departure: {
    id: 'departure', number: '05', title: '一艘还能修好的运输艇',
    summary: '废墟里留下了一艘应急运输艇。我们开始修它，也开始认真讨论，天空中是否还有人等着回答。',
    paragraphs: [
      '运输艇半埋在倒塌的设施后面，舱门边还留着应急转运的标记。电路大多烧坏了，承重的骨架却没有断。它曾把人送离危险，如今自己也成了等待修复的东西。',
      '我把看到的结构画给林岑。她认出其中几种接口，找来旧维护手册，在能确认的地方写上替换办法，拿不准的地方留着问号。她又把一份手动导航图夹进清单，提醒我，自动航线失灵时还得靠自己判断方向。',
      '灾前的应急系统曾把轨道设施列作避难与中继节点。如今地面几乎收不到回应，我们只能设法升到尘云上方，确认那里是否还有可用的航线和通信。',
      '林岑提醒我，旧坐标只能说明那里曾经有东西。没有人能凭一条停留在灾前的记录，保证今天还有人接应。我们把这句话也写在了整备清单上。',
      '她决定留在街区，和其他人照看设备与住所。我先去确认上面的情况；如果还能建立联系，就把这条路上的见闻传回来。谁都没有把未知的天空当成现成的救援。',
      '每一块补上船体的合金，都来自有人冒险走过的街道。临走前，我又检查了一遍清单。这里已经有了值得牵挂的人，我得认真对待他们托付给我的这趟路。',
    ],
  },
  flight: {
    id: 'flight', number: '06', title: '灰色天幕之外',
    summary: '运输艇穿过灰云。林岑和街区留在地面，我带着他们补好的船体，去确认那条没有回音的航线。',
    paragraphs: [
      '起飞前，林岑用那把小扳手检查了最后一处接头。她没说一路平安，只在整备清单的背面画了一个很小的炉子，让我别忘了回信。',
      '推进器点燃，熟悉的街道往下退去。值班室、补过的屋顶、门前堆好的木材，很快就分不清了。我想起她第一次进门时，连门框都快抓不住。',
      '云里夹着残骸，运输艇在冲击中震动。仪表的读数提醒我，地面上拼起来的每一道接缝，正在撑住这段离开的路。最后这一段路，要靠自己飞过去。',
      '穿过尘云以后，窗外终于能看见星光。通信里仍是杂音。我试着呼叫地面，把街区的位置和这一路的情况一遍遍报出去。',
      '接下来要确认的，是旧航线尽头究竟还剩什么。在收到回答之前，我只知道，地面还有人会在傍晚添柴，等一段从天空传回来的消息。',
    ],
  },
} satisfies Record<string, StoryChapter>;

const COMPANY_ARRIVAL: StoryChapter = {
  ...STORY_CHAPTERS.company,
  beat: 'company-arrival',
  summary: '门外传来拖步声。一个袖口烧破的女人倒在角落里，还没能说清自己从哪里来。',
  // The native chapter unlocks at collapse, before warmth lets her recover.
  paragraphs: [...STORY_CHAPTERS.company.paragraphs.slice(0, 2),
    '她的手指蜷在一把小扳手上，怎么也不肯松开。我没有再问，先把挡风的纸板挪近一点。等她缓过来，也许就能听清那些断断续续的话。'],
};

/** Four native timed scenes, with the existing beacon branch and final action intact. */
export const STORY_EPILOGUE = [
  {
    source: 'the beacon pulses gently as the ship glides through space.<br>coordinates are locked. nothing to do but wait.',
    paragraphs: ['信标轻轻闪烁，旧避难坐标已经锁定。运输艇沿着留下来的航线滑行，地面的呼叫声渐渐混进更深的杂音。',
      '我把整备清单压在控制台边。纸角那个小小的炉子，随着船体的震动轻轻颤着。林岑说得对，得亲眼看过，才知道旧记录还剩多少是真的。'],
  },
  {
    source: 'the beacon glows a solid blue, and then goes dim. the ship slows.<br>gradually, the vast wanderer homefleet comes into view.<br>massive worldships drift unnaturally through clouds of debris, scarred and dead.',
    paragraphs: ['信标变为蓝色，又慢慢黯淡。运输艇开始减速，核战前的轨道避难船队逐渐出现在舷窗之外。',
      '没有引航灯，没有对接许可。巨大的船体漂在残骸之间，破损的舷窗一排排黑着。我换了几个呼叫频道，收到的只有自己的回声。',
      '地面的人曾把这里写进撤离预案。现在，预案上的名字仍在，能够回答的人却一个也没有。远处的星光弯成一道细弧，周围的残骸都在朝同一点缓慢偏移，导航仪始终校不准那个方向。'],
  },
  {
    source: 'the air is running out.',
    paragraphs: ['舱内的空气一点点耗尽。仪表上的余量还在减少，窗外的船队却没有任何回应。',
      '我重新接通地面频道，报出坐标，说明这里没有接应。杂音盖过了后半句话。我又说了一遍，希望那边至少能听见“不要照着旧记录出发”。'],
  },
  {
    source: 'the capsule is cold.',
    paragraphs: ['手指开始发僵。我摸到整备清单纸角的折痕，想起值班室的炉门，想起那个抱着手臂进来的女人，后来怎样替每个晚归的人留灯。',
      '我希望她此刻已经添好了柴。那扇窗还可以亮着，等走在路上的人看见。',
      '这只救生舱很冷。',
      '耳机里忽然响起一个被杂音扯碎的声音：“我听见了。你先别——”是林岑。我正要回答，窗外那道细弧骤然张开，远处的星光沿着它的边缘层层弯折。运输艇开始向后滑，推进器已经抵不住那股拉力。',
      '残骸掠过舷窗，舰队、地球和来时的航线一起扭成狭长的光。我抓紧操纵杆，被卷进那道把空间折起来的虫洞。仪表上只剩一片跳动的读数；穿过它的那一刻，所有声音都断了。',
      '震动停下后，一颗蓝色的星球铺满舷窗。海岸线与导航图上的地球完全重合，可大陆上没有覆盖城市的灰云，夜色里亮着连成片的灯。电台自动接入当地频段，传来的天气预报平静得让人不敢相信。',
      '氧气警报把我拉回座位。我翻开林岑留下的手动导航图，把剩下的动力用于下降，沿着熟悉的坐标落进城市外围的一片空地。舱外检测灯转绿时，我才敢松开安全带，推开那扇一直紧闭的门。',
      '风带着青草和潮湿泥土的气味涌进来。远处有车流，有鸟叫，广播里报出我熟悉的站名。这里是另一个地球，城市还在正常运转，天空干净得能看见很远的云。',
      '我站在舱门口，大口呼吸，直到手不再发抖。清单纸角的小炉子还在，林岑的最后半句话也保存在记录里。我把地面频道留着，轻声说：“我活下来了。我会想办法回信。”',
      '阳光落在手背上。我终于可以不再数着余量呼吸。'],
  },
] as const;

export function storyChapter(state: NativeState, module: NativeModuleName): StoryChapter {
  const location = state.features?.location as Record<string, unknown> | undefined;
  if (module === 'space') return STORY_CHAPTERS.flight;
  if (location?.spaceShip) return STORY_CHAPTERS.departure;
  if (location?.world || state.game?.world?.map || Number(state.stores?.compass) > 0) return STORY_CHAPTERS.roads;
  if (Number(state.game?.buildings?.hut) > 0 || Number(state.game?.population) > 0) return STORY_CHAPTERS.settlement;
  const builderLevel = Number(state.game?.builder?.level ?? -1);
  if (builderLevel >= 1) return builderLevel < 4 ? COMPANY_ARRIVAL : STORY_CHAPTERS.company;
  return STORY_CHAPTERS.shelter;
}
