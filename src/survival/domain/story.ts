import { message, type Locale, type MessageId, type NativeState } from '@district17/survival-engine';
import type { NativeModuleName } from './types';

export interface StoryChapter {
  id: string;
  /** Distinguishes new prose revealed inside an existing directory entry. */
  beat?: string;
  appendix?: true;
  number: string;
  title: string;
  summary: string;
  paragraphs: readonly string[];
}

const chapterDefinitions = {
  prologue: { number: '00', paragraphs: [
    'story.chapter.prologue.paragraph.launch',
    'story.chapter.prologue.paragraph.shutdown',
    'story.chapter.prologue.paragraph.aftermath',
    'story.chapter.prologue.paragraph.scavenging',
    'story.chapter.prologue.paragraph.station',
  ] },
  shelter: { number: '01', paragraphs: [
    'story.chapter.shelter.paragraph.clock',
    'story.chapter.shelter.paragraph.stove',
    'story.chapter.shelter.paragraph.warmth',
    'story.chapter.shelter.paragraph.window',
    'story.chapter.shelter.paragraph.ignition',
    'story.chapter.shelter.paragraph.navigation',
  ] },
  company: { number: '02', paragraphs: [
    'story.chapter.company.paragraph.collapse',
    'story.chapter.company.paragraph.disconnect',
    'story.chapter.company.paragraph.wrench',
    'story.chapter.company.paragraph.trade',
    'story.chapter.company.paragraph.axle',
    'story.chapter.company.paragraph.tools',
  ] },
  settlement: { number: '03', paragraphs: [
    'story.chapter.settlement.paragraph.shelter',
    'story.chapter.settlement.paragraph.name',
    'story.chapter.settlement.paragraph.shifts',
    'story.chapter.settlement.paragraph.lights',
    'story.chapter.settlement.paragraph.faces',
    'story.chapter.settlement.paragraph.community',
    'story.chapter.settlement.paragraph.navigation',
  ] },
  roads: { number: '04', paragraphs: [
    'story.chapter.roads.paragraph.gaps',
    'story.chapter.roads.paragraph.passages',
    'story.chapter.roads.paragraph.relay',
    'story.chapter.roads.paragraph.memory',
    'story.chapter.roads.paragraph.pencil',
    'story.chapter.roads.paragraph.return',
  ] },
  departure: { number: '05', paragraphs: [
    'story.chapter.departure.paragraph.hull',
    'story.chapter.departure.paragraph.manual',
    'story.chapter.departure.paragraph.orbit',
    'story.chapter.departure.paragraph.coordinates',
    'story.chapter.departure.paragraph.choice',
    'story.chapter.departure.paragraph.checklist',
  ] },
  flight: { number: '06', paragraphs: [
    'story.chapter.flight.paragraph.lastJoint',
    'story.chapter.flight.paragraph.liftoff',
    'story.chapter.flight.paragraph.impacts',
    'story.chapter.flight.paragraph.stars',
    'story.chapter.flight.paragraph.reply',
  ] },
} satisfies Record<string, { number: string; paragraphs: readonly MessageId[] }>;

type ChapterId = keyof typeof chapterDefinitions;

/** Keep the opening notifications separate from the longer archive prose. */
const openingLog: readonly MessageId[] = [
  'story.opening.launch',
  'story.opening.silence',
  'story.opening.stove',
];

/** The native outro emits these four source strings on their original timers. */
const epilogueScenes = [
  {
    source: 'the beacon pulses gently as the ship glides through space.<br>coordinates are locked. nothing to do but wait.',
    panels: [{ art: 'approach', file: 'approach-instant', paragraphs: [
      'story.epilogue.approach.paragraph.beacon', 'story.epilogue.approach.paragraph.checklist',
    ] }],
    restart: false,
  },
  {
    source: 'the beacon glows a solid blue, and then goes dim. the ship slows.<br>gradually, the vast wanderer homefleet comes into view.<br>massive worldships drift unnaturally through clouds of debris, scarred and dead.',
    panels: [{ art: 'fleet', paragraphs: [
      'story.epilogue.fleet.paragraph.arrival',
      'story.epilogue.fleet.paragraph.silence',
      'story.epilogue.fleet.paragraph.evacuation',
    ] }],
    restart: false,
  },
  {
    source: 'the air is running out.',
    panels: [{ art: 'air', paragraphs: [
      'story.epilogue.air.paragraph.oxygen',
      'story.epilogue.air.paragraph.warning',
    ] }],
    restart: false,
  },
  {
    source: 'the capsule is cold.',
    panels: [{ art: 'blackout', file: 'blackout-instant', paragraphs: [
      'story.epilogue.return.paragraph.fingers',
      'story.epilogue.return.paragraph.light',
      'story.epilogue.return.paragraph.cold',
      'story.epilogue.return.paragraph.voice',
    ] }, { art: 'rescue', paragraphs: [
      'story.epilogue.return.paragraph.waking',
      'story.epilogue.return.paragraph.rescue',
    ] }, { art: 'resolve', file: 'resolve-instant', paragraphs: [
      'story.epilogue.return.paragraph.war',
      'story.epilogue.return.paragraph.isolation',
      'story.epilogue.return.paragraph.briefing',
      'story.epilogue.return.paragraph.resolve',
    ] }],
    restart: true,
  },
] as const;

function buildStoryArchive(locale: Locale) {
  const localizeParagraphs = (ids: readonly MessageId[]) => ids.map(id => message(locale, id));
  const chapter = (id: ChapterId): StoryChapter => {
    const { number, paragraphs } = chapterDefinitions[id];
    return {
      id, number,
      title: message(locale, `story.chapter.${id}.title`),
      summary: message(locale, `story.chapter.${id}.summary`),
      paragraphs: localizeParagraphs(paragraphs),
    };
  };
  const chapters = {
    shelter: chapter('shelter'), company: chapter('company'), settlement: chapter('settlement'),
    roads: chapter('roads'), departure: chapter('departure'), flight: chapter('flight'),
  };
  const arrival: StoryChapter = {
    ...chapters.company, beat: 'company-arrival',
    summary: message(locale, 'story.chapter.company.arrival.summary'),
    // The native chapter unlocks at collapse, before warmth lets her recover.
    paragraphs: [...chapters.company.paragraphs.slice(0, 2), message(locale, 'story.chapter.company.arrival.paragraph.paperboard')],
  };
  return {
    prologue: chapter('prologue'), chapters, arrival,
    researchAppendix: {
      id: 'south-ridge-appendix', appendix: true, number: '01',
      title: message(locale, 'story.appendix.southRidge.title'),
      summary: message(locale, 'story.appendix.southRidge.summary'),
      paragraphs: localizeParagraphs([
        'story.appendix.southRidge.block1', 'story.appendix.southRidge.block2', 'story.appendix.southRidge.block3',
        'story.appendix.southRidge.block4', 'story.appendix.southRidge.block5', 'story.appendix.southRidge.block6',
      ]),
    } satisfies StoryChapter,
    openingLog: localizeParagraphs(openingLog),
    epilogue: epilogueScenes.map(scene => ({
      ...scene,
      panels: scene.panels.map(panel => ({
        art: panel.art,
        file: 'file' in panel ? panel.file : panel.art,
        alt: message(locale, `story.epilogue.art.${panel.art}`),
        paragraphs: localizeParagraphs(panel.paragraphs),
      })),
    })),
  };
}

const archives = new Map<Locale, ReturnType<typeof buildStoryArchive>>();

export function storyArchive(locale: Locale = 'zh-Hans') {
  let archive = archives.get(locale);
  if (!archive) {
    archive = buildStoryArchive(locale);
    archives.set(locale, archive);
  }
  return archive;
}

export const STORY_CHAPTERS = storyArchive().chapters;

export function researchAppendix(state: NativeState, locale: Locale): StoryChapter | null {
  return state.game?.world?.southRidgeResearch === 'archived' ? storyArchive(locale).researchAppendix : null;
}

export function storyChapter(state: NativeState, module: NativeModuleName, locale: Locale = 'zh-Hans'): StoryChapter {
  const { chapters, arrival } = storyArchive(locale);
  const location = state.features?.location as Record<string, unknown> | undefined;
  if (module === 'space') return chapters.flight;
  if (location?.spaceShip) return chapters.departure;
  if (location?.world || state.game?.world?.map || Number(state.stores?.compass) > 0) return chapters.roads;
  if (Number(state.game?.buildings?.hut) > 0 || Number(state.game?.population) > 0) return chapters.settlement;
  const builderLevel = Number(state.game?.builder?.level ?? -1);
  if (builderLevel >= 1) return builderLevel < 4 ? arrival : chapters.company;
  return chapters.shelter;
}
