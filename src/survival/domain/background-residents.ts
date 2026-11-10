import { message, type Locale, type MessageId } from '@district17/survival-engine';
import { unit } from './society';
import type { Point, Resident, ResidentActivity, ResidentPose } from './types';

export interface BackgroundResidentPose extends ResidentPose { activity: string }
export const BACKGROUND_RESIDENT_LIMIT = 8;
const PARTNERS = [1, 0, 5, 4, 3, 2, 7, 6] as const;
const ROUTINES = [0, 0, 1, 2, 2, 1, 3, 3, 4, 5] as const;
export const backgroundPartner = (slot: number): number => PARTNERS[slot] ?? -1;
export const isStrongWorker = (resident: Resident): boolean =>
  resident.id > 0 && resident.category === 'adult-male' && resident.variant === 'a';
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Display-only daily routines. Walking, working, resting and quiet face-to-face
 * pauses reuse the four original atlas states; no occupation or resource changes. */
export function backgroundResidentPose(resident: Resident, seconds: number, slot: number, hasCompanion = false, locale: Locale = 'zh-Hans'): BackgroundResidentPose {
  const place = Math.floor(clamp(Number.isFinite(slot) ? slot : 0, 0, ROUTINES.length - 1));
  const groupSeed = 1717 + ROUTINES[place]! * 793;
  const seed = Math.max(0, Number(resident.id) || 0) * 79 + 17;
  const child = resident.category === 'boy' || resident.category === 'girl';
  const elder = resident.category.startsWith('elder');
  const strongWorker = isStrongWorker(resident);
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
  type ActivityId = Extract<MessageId, `scene.activity.${string}`>;
  const pose = (point: Point, state: ResidentActivity, activity: ActivityId, flipX = unit(seed + 20) > .5): BackgroundResidentPose => ({ ...point, state, activity: message(locale, activity), flipX });
  const walk = (from: Point, to: Point, duration: number, activity: ActivityId): BackgroundResidentPose => {
    const progress = clamp(time / duration, 0, 1);
    return pose({ x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }, 'walk', activity, to.x < from.x);
  };
  const watch = !strongWorker && unit(seed + 21) < (elder ? .7 : .22);
  const taskActivity = child ? 'scene.activity.read'
    : strongWorker || unit(seed + 23) >= .5 ? 'scene.activity.repair' : 'scene.activity.sortSupplies';
  switch (stage) {
    case 0: return pose(home, 'idle', 'scene.activity.lookout', Math.floor(time / (3 + unit(seed + 22) * 3)) % 2 === 0);
    case 1: return walk(home, task, timings[1]!, 'scene.activity.headToSpot');
    case 2: return watch ? pose(task, 'idle', 'scene.activity.watchStreet') : pose(task, 'work', taskActivity);
    case 3: return walk(task, meeting, timings[3]!, hasCompanion ? 'scene.activity.joinCompanion' : 'scene.activity.walkCamp');
    case 4: return pose(meeting, 'idle', hasCompanion ? 'scene.activity.talk' : 'scene.activity.watchCamp', !left);
    case 5: return walk(meeting, rest, timings[5]!, 'scene.activity.findRest');
    case 6: return pose(rest, 'rest', elder ? 'scene.activity.elderRest' : child ? 'scene.activity.childRest' : 'scene.activity.workBreak');
    default: return walk(rest, home, timings[7]!, 'scene.activity.returnAfterRest');
  }
}
