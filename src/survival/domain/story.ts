import type { NativeState } from '@district17/survival-engine';
import type { NativeModuleName } from './types';

export interface StoryChapter {
  id: string;
  number: string;
  title: string;
  summary: string;
  paragraphs: readonly string[];
}

/** Story copy lives here; selecting a chapter only reads existing game progress. */
export const STORY_CHAPTERS = {
  shelter: {
    id: 'shelter', number: '01', title: '先让炉火亮起来',
    summary: '废弃的值班室里，还有一座炉子。天黑之前，我需要留住一点温度。',
    paragraphs: ['我独自留在这座都市，翻找还能用的东西。先让今天过去，再想明天。',
      '值班室的窗挡不住风，但炉子还在。也许只要有一点光，今晚就不必在黑暗里度过。'],
  },
  company: {
    id: 'company', number: '02', title: '门外传来脚步声',
    summary: '光从窗缝里漏出去。有人循着炉火，走到了这间值班室。',
    paragraphs: ['我原以为这片街区只剩下自己。直到门外传来脚步声，一个疲惫的身影停在了光里。',
      '炉边多了一个人。那些一个人修不好的东西，也许可以一起试试。'],
  },
  settlement: {
    id: 'settlement', number: '03', title: '灯下渐渐有了人',
    summary: '临时住所沿着街角搭起。这里开始有了人声，也有了需要一起承担的明天。',
    paragraphs: ['人们带着不多的行李留下。有人修补屋顶，有人搜集食物，炉边渐渐坐不下所有人。',
      '我们需要的不再只是熬过一夜。让每个人吃上东西，让这片街区能继续亮着灯。'],
  },
  roads: {
    id: 'roads', number: '04', title: '走向城市的另一端',
    summary: '离线地图上，街区之外仍是一片空白。带上补给，也记得回来的路。',
    paragraphs: ['熟悉的几条街已经翻找了太多遍。更远的楼群里，也许还有物资，还有没有传回来的消息。',
      '我把口粮收进行囊。每走远一步，炉火就更小一点；只有平安回来，见闻才算真正带回家。'],
  },
  departure: {
    id: 'departure', number: '05', title: '一艘还能修好的运输艇',
    summary: '废墟中留下了一条通向天空的路。离开之前，还有许多东西需要修好。',
    paragraphs: ['那艘运输艇还没有彻底报废。损伤的外壳和沉默的引擎，像是在等人重新唤醒。',
      '我不知道云层上面还有什么。但如果能让它再次起飞，也许就能找到街区之外的答案。'],
  },
  flight: {
    id: 'flight', number: '06', title: '灰色天幕之外',
    summary: '地面正缩成一片灰。熟悉的街道留在身后，前方还没有人替我探过路。',
    paragraphs: ['运输艇穿过低垂的云。炉火、屋顶、街角的人影，渐渐隐进看不清的地面。',
      '我握紧操纵杆。最后这一段路，要靠自己飞过去。'],
  },
} satisfies Record<string, StoryChapter>;

export function storyChapter(state: NativeState, module: NativeModuleName): StoryChapter {
  const location = state.features?.location as Record<string, unknown> | undefined;
  if (module === 'space') return STORY_CHAPTERS.flight;
  if (location?.spaceShip) return STORY_CHAPTERS.departure;
  if (location?.world || state.game?.world?.map || Number(state.stores?.compass) > 0) return STORY_CHAPTERS.roads;
  if (Number(state.game?.buildings?.hut) > 0 || Number(state.game?.population) > 0) return STORY_CHAPTERS.settlement;
  if (Number(state.game?.builder?.level ?? -1) >= 1) return STORY_CHAPTERS.company;
  return STORY_CHAPTERS.shelter;
}
