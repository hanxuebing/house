import type { MessageId } from './i18n/messages.js';
import type { EventDefinition, EventScene, WorldSave } from './types.js';

export const SOUTH_RIDGE_TILE = 'R';
export const SOUTH_RIDGE_SITE = 'southRidgeResearch';
export const SOUTH_RIDGE_GUARD = 'south ridge security unit';

type ResearchStage = NonNullable<WorldSave['southRidgeResearch']>;
const returnScene: Record<ResearchStage, string> = {
  patrolDown: 'vestibule',
  guardDown: 'guardWreck',
  cardTaken: 'dataDoor',
  cardAccepted: 'greenLight',
  doorOpen: 'serverRoom',
  archived: 'copied',
};

export function addSouthRidgeLandmark(map: string[][], isTerrain: (tile: string) => boolean, preferred?: readonly [number, number]): boolean {
  if (!Array.isArray(map) || map.some(column => column?.includes(SOUTH_RIDGE_TILE))) return false;
  if (preferred) {
    const [x, y] = preferred;
    if (isTerrain(map[x]?.[y])) {
      map[x][y] = SOUTH_RIDGE_TILE;
      return true;
    }
  }
  const south = map.length - 1;
  // Prefer the central stretch of the south edge to keep the round trip practical.
  const center = Math.floor(south / 2);
  for (let offset = 1; offset <= south - center; offset++) {
    for (const x of [center + offset, center - offset]) {
      if (isTerrain(map[x]?.[south])) {
        map[x][south] = SOUTH_RIDGE_TILE;
        return true;
      }
    }
  }
  if (isTerrain(map[center]?.[south])) {
    map[center][south] = SOUTH_RIDGE_TILE;
    return true;
  }
  // Imported maps may already have an occupied south edge.
  for (let offset = 0; offset <= south; offset++) {
    for (const [x, y] of [[0, offset], [south, offset], [offset, 0], [offset, south - 1]]) {
      if (isTerrain(map[x]?.[y])) {
        map[x][y] = SOUTH_RIDGE_TILE;
        return true;
      }
    }
  }
  return false;
}

export function southRidgeEntry(world: WorldSave): string {
  const stage = world.southRidgeResearch;
  return stage && Object.hasOwn(returnScene, stage) ? returnScene[stage] : 'start';
}

type CombatStats = Required<Pick<EventScene, 'health' | 'damage' | 'hit' | 'attackDelay' | 'ranged'>>;

export function createSouthRidgeEvent(t: (id: MessageId) => string, world: () => WorldSave, reference: CombatStats, leaveText: string): EventDefinition {
  const leave = { text: leaveText, nextScene: 'end' } as const;
  const setStage = (stage: ResearchStage) => { world().southRidgeResearch = stage; };
  const guard = {
    combat: true,
    enemy: SOUTH_RIDGE_GUARD,
    enemyPortrait: 'robot',
    chara: 'R',
    ranged: reference.ranged,
    health: reference.health * .4,
    damage: Math.round(reference.damage * .4),
    hit: reference.hit * .4,
    attackDelay: reference.attackDelay,
  } satisfies EventScene;
  return {
    title: t('event.expedition.southRidge.title'),
    scenes: {
      start: {
        text: [t('event.expedition.southRidge.arrival')],
        buttons: { enterResearch: { text: t('event.expedition.southRidge.enter'), nextScene: { 1: 'patrol' } }, leave },
      },
      patrol: {
        ...guard,
        enemyName: t('event.expedition.southRidge.patrol'),
        notification: t('event.expedition.southRidge.patrolAlert'),
        deathMessage: t('event.expedition.southRidge.patrolDown'),
        buttons: { continueInside: { text: t('event.expedition.southRidge.continue'), nextScene: { 1: 'vestibule' } } },
      },
      vestibule: {
        text: [t('event.expedition.southRidge.vestibule')],
        onLoad: () => setStage('patrolDown'),
        buttons: { approachGuard: { text: t('event.expedition.southRidge.approachGuard'), nextScene: { 1: 'guard' } }, leave },
      },
      guard: {
        ...guard,
        enemyName: t('event.expedition.southRidge.guard'),
        notification: t('event.expedition.southRidge.guardAlert'),
        deathMessage: t('event.expedition.southRidge.guardDown'),
        buttons: { inspectGuard: { text: t('event.expedition.southRidge.inspectGuard'), nextScene: { 1: 'guardWreck' } } },
      },
      guardWreck: {
        text: [t('event.expedition.southRidge.cardFound')],
        onLoad: () => setStage('guardDown'),
        buttons: { takeVioletCard: { text: t('event.expedition.southRidge.takeCard'), nextScene: { 1: 'dataDoor' } }, leave },
      },
      dataDoor: {
        text: [t('event.expedition.southRidge.dataDoor')],
        onLoad: () => setStage('cardTaken'),
        buttons: {
          swipeVioletCard: {
            text: t('event.expedition.southRidge.swipeCard'),
            onChoose: () => { if (world().southRidgeResearch !== 'cardTaken') return false; },
            nextScene: { 1: 'greenLight' },
          },
          leave,
        },
      },
      greenLight: {
        text: [t('event.expedition.southRidge.greenLight')],
        onLoad: () => setStage('cardAccepted'),
        buttons: { openDataDoor: { text: t('event.expedition.southRidge.openDoor'), nextScene: { 1: 'serverRoom' } }, leave },
      },
      serverRoom: {
        text: [t('event.expedition.southRidge.bloodCheck'), t('event.expedition.southRidge.serverRoom')],
        onLoad: () => setStage('doorOpen'),
        buttons: { readArchive: { text: t('event.expedition.southRidge.readArchive'), nextScene: { 1: 'copied' } }, leave },
      },
      copied: {
        text: [t('event.expedition.southRidge.copied')],
        onLoad: () => setStage('archived'),
        buttons: { leave },
      },
    },
  };
}
