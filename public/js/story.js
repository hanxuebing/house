// Fixed, original story fragments are reconstructed from whitelisted game state.
// They remain readable after a reload without persisting arbitrary log text.
const fragment=(title,...paragraphs)=>({title,text:paragraphs.join('\n\n'),paragraphs});
export const STORY={
 fire:fragment('一盏不联网的火','炉子没有识别口，也不询问住址。你把旧木片塞进去，直到第一簇火光照亮地上的灰。','街对面的屏幕仍在播报：“该区常住人口：零。”'),
 resident1:fragment('乔宁留下的保温箱','门帘被轻轻掀开。乔宁穿着袖口洗白的外套，抱着一个掉漆的保温箱。她先把手伸到火边，过了很久才肯坐下。','“名单上没有我的住址，连箱子都被算作无人认领。”她原本替附近的人照看伤病，如今也找不到能过夜的地方。','她把杯子排在炉旁，用干布垫住漏风的棚缝。营地第一次有了热水以外的气味：一小包舍不得拆开的茶。'),
 resident2:fragment('岑舟的手写标签','第二个来客叫岑舟。窄框眼镜的镜腿缠着胶布，说话前总先敲两下手里的旧计数器。','他曾给配给站核对库存。昨天，调度又让他把口粮送进一幢早已拆掉的楼。“我没有照做。那些袋子是真的，人也是。”','他在营地的袋口系上手写标签，把进货日期排得整整齐齐。你终于能在昏暗里摸到需要的那一份，而不必翻遍所有木箱。'),
 resident3:fragment('阿祁带来的路图','阿祁推车进来，反光外套磨出了毛边，右手只有一只旧手套。停车后，他习惯性地回头找路牌。','他做过旧区配送。最后一批包裹被要求退回，理由是收件地址已撤销。“门还在，人也在。我想先问问他们。”','他把自行车靠在棚边，摊开一张用油笔补过的路图。此后，出发的人总会在门口听见一句：别走高架，今晚那边又封了。'),
 collector:fragment('不必获准的水','冷凝管里落下第一滴水。乔宁接住杯子，笑着问：“这杯不用先证明我们住在这里吧？”'),
 bench:fragment('能修的东西','工作台亮起一盏小灯。乔宁把自己的保温箱推过来，又收回手：“先修你要用的。这个还能等。”'),
 beacon:fragment('来自整颗星球的回执','信标送出旧区坐标，收到的却不是配给确认。回执上写着：“行星调度节点：撤离已完成。登记人口：零。”','在这份记录里，消失的并非一条街。附页还有一组停止更新的坐标，标注为“封存航站”。','乔宁盯着那一行字：“我们明明一直在这里。”你把航站坐标抄到不联网的纸上。'),
 ship:fragment('维护船没有被拆走','你把从航站带回的旧航图铺在工作台上。图角盖着一枚手工章：地表维护运输艇，封存待拆。','机库里那艘船仍然完整地躺着。外壳、推进器、离线导航各缺一段修复，但它不需要地面调度替你决定目的地。','乔宁看了很久：“如果名单上真的没有我们，至少别让它替我们决定下一站。”'),
 hull:fragment('补好的外壳','拼合的金属板挡住了舱壁裂口，填缝材料慢慢凝固。船里第一次听不见风穿过孔洞的声音。'),
 drive:fragment('推进器的低鸣','推进器点检通过。一道短而稳定的振动穿过工作台，炉旁杯子里的水晃了晃。这一次不是远处列车。'),
 navigation:fragment('离线星图','旧航图进入导航存储器。屏幕没有索要居民编号，只显示星位与推力余量。离线导航不经过地面许可网络。'),
 connect:fragment('让这里重新在线','居民存在记录送达了城市节点。你留下了姓名与地址，等待第一辆真正驶向旧区的配给车。炉边的人终于不用再把自己解释成一个错误。'),
 independent:fragment('留下自己的灯','你保留独立营地，只让信标广播交换与求助。第一张手写回信从邻区传来：他们也看见了那盏火。'),
 escape:fragment('纸上没有规定的下一站','口粮和净水固定在舱壁上，离线导航锁定了星位。最后一次回望时，北桥站的炉子已经收好余火。','运输艇越过行星调度的地面网格。屏幕没有给出新地址，只有一条正在变长的航迹。你们开始自己给下一站起名字。')
};
export function storyEntriesFor(state){
 const ids=[];
 if(state.fire)ids.push('fire');
 for(let person=1;person<=Math.min(3,state.people);person++)ids.push('resident'+person);
 for(const key of ['collector','bench','beacon'])if(state.buildings[key])ids.push(key);
 if(state.ship.found){ids.push('ship');for(const key of ['hull','drive','navigation'])if(state.ship.repairs[key])ids.push(key);}
 if(state.previousEnding)ids.push(state.previousEnding);
 if(state.ending&&state.ending!==state.previousEnding)ids.push(state.ending);
 return ids.filter(id=>STORY[id]).map(id=>({id,title:STORY[id].title,text:STORY[id].text}));
}
