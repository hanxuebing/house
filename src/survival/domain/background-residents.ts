import { unit } from './society';
import type { Point, Resident, ResidentActivity, ResidentPose } from './types';

export interface BackgroundResidentPose extends ResidentPose { activity: string }
const PARTNERS = [1, 0, 5, 4, 3, 2, 7, 6] as const;
const PAIRS = [0, 0, 1, 2, 2, 1, 3, 3] as const;
export const backgroundPartner = (slot: number): number => PARTNERS[slot] ?? -1;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Display-only daily routines. Walking, working, resting and quiet face-to-face
 * pauses reuse the four original atlas states; no occupation or resource changes. */
export function backgroundResidentPose(resident: Resident, seconds: number, slot: number, hasCompanion = false): BackgroundResidentPose {
  const place = Math.floor(clamp(Number.isFinite(slot) ? slot : 0, 0, 7));
  const pair = PAIRS[place]!, groupSeed = 1717 + pair * 793;
  const seed = Math.max(0, Number(resident.id) || 0) * 79 + 17;
  const child = resident.category === 'boy' || resident.category === 'girl';
  const elder = resident.category.startsWith('elder');
  const left = place < backgroundPartner(place);
  const home: Point = { x: 95 + unit(seed) * 740, y: 540 + unit(seed + 3) * 60 };
  const task: Point = { x: [175, 365, 570, 770][Math.floor(unit(seed + 5) * 4)]! + unit(seed + 8) * 35, y: 535 + unit(seed + 10) * 52 };
  const rest: Point = { x: 100 + unit(seed + 15) * 720, y: 588 + unit(seed + 18) * 30 };
  const meeting: Point = { x: 365 + unit(groupSeed + 7) * 190 + (left ? -62 : 62), y: 550 + unit(groupSeed + 8) * 27 };
  const timings = [
    5 + unit(groupSeed) * 5, 7 + unit(groupSeed + 1) * 6,
    11 + unit(groupSeed + 2) * 10, 7 + unit(groupSeed + 3) * 5,
    6 + unit(groupSeed + 4) * 5, 6 + unit(groupSeed + 5) * 5,
    11 + unit(groupSeed + 6) * 10, 7 + unit(groupSeed + 9) * 5,
  ];
  const cycle = timings.reduce((sum, duration) => sum + duration, 0);
  let time = ((Number.isFinite(seconds) ? Math.max(0, seconds) : 0) + unit(groupSeed + 10) * cycle) % cycle;
  let stage = 0;
  while (stage < timings.length - 1 && time >= timings[stage]!) time -= timings[stage++]!;
  const pose = (point: Point, state: ResidentActivity, activity: string, flipX = unit(seed + 20) > .5): BackgroundResidentPose => ({ ...point, state, activity, flipX });
  const walk = (from: Point, to: Point, duration: number, activity: string): BackgroundResidentPose => {
    const progress = clamp(time / duration, 0, 1);
    return pose({ x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }, 'walk', activity, to.x < from.x);
  };
  const watch = unit(seed + 21) < (elder ? .7 : .22);
  switch (stage) {
    case 0: return pose(home, 'idle', '站在营地边，留意周围动静', Math.floor(time / (3 + unit(seed + 22) * 3)) % 2 === 0);
    case 1: return walk(home, task, timings[1]!, '慢慢走向营地里的落脚处');
    case 2: return pose(task, watch ? 'idle' : 'work', watch ? '停下来望着街道' : child ? '在角落里安静阅读' : unit(seed + 23) < .5 ? '低头整理手边的物资' : '检查、修补手边的旧物');
    case 3: return walk(task, meeting, timings[3]!, hasCompanion ? '走向停留的同伴' : '在营地里慢慢走动');
    case 4: return pose(meeting, 'idle', hasCompanion ? '与身旁的人低声交谈' : '驻足观察营地', !left);
    case 5: return walk(meeting, rest, timings[5]!, '找一处安静的地方歇息');
    case 6: return pose(rest, 'rest', elder ? '坐下缓缓歇息' : child ? '坐在角落里休息' : '暂时停下手里的活，坐着歇息');
    default: return walk(rest, home, timings[7]!, '歇息后沿着营地慢慢返回');
  }
}
