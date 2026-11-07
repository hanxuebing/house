import { isRecord, type EmberSociety, type Resident, type ResidentActivity, type ResidentCategory, type ResidentPose, type SurvivalState, type Point } from './types';

export const CATEGORIES: readonly ResidentCategory[] = ['adult-male', 'adult-female', 'elder-male', 'elder-female', 'boy', 'girl'];
export const STATES: readonly ResidentActivity[] = ['idle', 'walk', 'work', 'rest'];
const APPEARANCES: Record<ResidentCategory, readonly [string, string]> = {
  'adult-male': ['戴着旧帽子、肩膀宽厚的男人', '头发凌乱、穿长外套的瘦高男人'],
  'adult-female': ['扎着低马尾、穿短夹克的女人', '留着齐耳短发、穿长外套的女人'],
  'elder-male': ['头发稀疏、肩背微弯的老人', '戴着软帽、步子缓慢的老人'],
  'elder-female': ['挽着发髻、穿长外套的老妇人', '短卷发、裹着宽披肩的老妇人'],
  boy: ['头发翘起、穿宽大上衣的男孩', '戴着小帽子、裤脚卷起的男孩'],
  girl: ['扎着短马尾、穿连帽外套的女孩', '留着短发、穿及膝外套的女孩'],
};

export function unit(seed: unknown): number {
  let x = Number(seed) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function createResident(seed: number, id: number): Resident {
  const offset = Math.floor(unit(seed) * 6);
  const category = CATEGORIES[(id - 1 + offset) % 6];
  const variant = unit(seed + id * 97) < .5 ? 'a' : 'b';
  return { id, category, variant, appearance: APPEARANCES[category][variant === 'a' ? 0 : 1], phase: unit(seed + id * 431) * 64 };
}

export function isResident(value: unknown): value is Resident {
  return isRecord(value) && typeof value.id === 'number' && Number.isFinite(value.id)
    && CATEGORIES.includes(value.category as ResidentCategory)
    && (value.variant === 'a' || value.variant === 'b') && typeof value.appearance === 'string'
    && (value.phase === undefined || typeof value.phase === 'number' && Number.isFinite(value.phase));
}

/** Sanitize extension records on import without changing the native save fields. */
export function reconcileSociety(state: SurvivalState, population: unknown, seed = Date.now()): { roster: Resident[]; added: Resident[]; society: EmberSociety } {
  const raw = isRecord(state.emberSociety) ? state.emberSociety : { seed: Number(seed) >>> 0, nextId: 1, roster: [], interactions: {} };
  const roster = Array.isArray(raw.roster) ? raw.roster.filter(isResident) : [];
  // Preserve existing array identity for already-valid saves and selected residents.
  if (!Array.isArray(raw.roster) || roster.length !== raw.roster.length) raw.roster = roster;
  if (!isRecord(raw.interactions)) raw.interactions = {};
  if (typeof raw.seed !== 'number' || !Number.isFinite(raw.seed)) raw.seed = Number(seed) >>> 0;
  raw.nextId = Math.max(Number(raw.nextId) || 1, ...roster.map(r => (Number(r.id) || 0) + 1));
  // Every required field has been validated or assigned above.
  const society = raw as unknown as EmberSociety;
  state.emberSociety = society;
  const target = Math.max(0, Math.min(80, Math.floor(Number(population) || 0))), added: Resident[] = [];
  if (society.roster.length > target) society.roster.length = target;
  while (society.roster.length < target) {
    const resident = createResident(society.seed, society.nextId++);
    society.roster.push(resident); added.push(resident);
  }
  return { roster: society.roster, added, society };
}

export function residentPose(resident: Resident, seconds: number, motion = true): ResidentPose {
  const id = Math.max(0, Number(resident.id) || 0), seed = id * 79 + 17;
  const home = { x: 55 + unit(seed) * 845, y: 535 + unit(seed + 3) * 86 };
  const child = resident.category === 'boy' || resident.category === 'girl';
  const work = child ? { x: 706 + unit(seed + 7) * 180, y: 548 + unit(seed + 11) * 66 } : { x: [155, 470, 575, 785][id % 4] + unit(seed + 8) * 32, y: 525 + unit(seed + 10) * 74 };
  const rest = { x: 70 + unit(seed + 15) * 820, y: 586 + unit(seed + 18) * 36 };
  if (!motion) return { ...home, state: 'idle', flipX: id % 2 === 0 };
  const time = (Math.max(0, Number(seconds) || 0) + (Number(resident.phase) || 0)) % 64;
  const between = (from: Point, to: Point, t: number): ResidentPose => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, state: 'walk', flipX: to.x < from.x });
  if (time < 6) return { ...home, state: 'idle', flipX: id % 2 === 0 };
  if (time < 16) return between(home, work, (time - 6) / 10);
  if (time < 30) return { ...work, state: 'work', flipX: id % 3 === 0 };
  if (time < 40) return between(work, rest, (time - 30) / 10);
  if (time < 54) return { ...rest, state: 'rest', flipX: id % 2 === 0 };
  return between(rest, home, (time - 54) / 10);
}

export function activityText(resident: Resident, state: ResidentActivity): string {
  if (state === 'walk') return '正在慢慢走动';
  if (state === 'rest') return '坐下歇息';
  if (state === 'idle') return '站在灯光下';
  return resident.category === 'boy' || resident.category === 'girl' ? '正在阅读、玩耍或照料植物' : '正在整理物品';
}

/** IDs are never reused; departures remain recorded across saves and arrivals. */
export function memorialCount(value: unknown): number {
  if (!isRecord(value) || !Array.isArray(value.roster)) return 0;
  const nextId = Number(value.nextId);
  if (!Number.isSafeInteger(nextId) || nextId < 1) return 0;
  return Math.min(12, Math.max(0, nextId - 1 - value.roster.filter(isResident).length));
}
