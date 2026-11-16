import type { MessageId, NativeState } from '@district17/survival-engine';
import { isRecord } from './types';

type ConversationIdFromMessage<Id> = Id extends `linCen.${infer Name}.opening` ? Name : never;
type ConversationId = ConversationIdFromMessage<MessageId>;
export type LinCenChoice = 0 | 1 | 2;
type Portrait = 'cup' | 'wrench' | 'supplies' | 'map' | 'cuff' | 'photo-instant' | 'measure' | 'file' | 'badge'
  | 'lantern' | 'radio' | 'navigator' | 'ledger' | 'checklist' | 'beacon' | 'return-map' | 'receiver' | 'farewell-instant';
type Milestone = 'arrival' | 'recovering' | 'company' | 'settlement' | 'residents' | 'roads' | 'returned' | 'shuttle' | 'reinforced' | 'beacon';
type Gift = { item: 'cured meat' | 'medicine'; amount: number };
type Conversation = {
  id: ConversationId;
  milestone: Milestone;
  portrait: Portrait;
  preferred: LinCenChoice;
  gift?: Gift;
};

export const LIN_CEN_CHOICES = [0, 1, 2] as const;
export const LIN_CEN_ART = '/survival/assets/lin-cen/';
export const LIN_CEN_CONVERSATIONS: readonly Conversation[] = [
  { id: 'cup', milestone: 'arrival', portrait: 'cup', preferred: 0 },
  { id: 'hinge', milestone: 'recovering', portrait: 'wrench', preferred: 0 },
  { id: 'window', milestone: 'company', portrait: 'measure', preferred: 1 },
  { id: 'workbench', milestone: 'company', portrait: 'file', preferred: 2 },
  { id: 'name', milestone: 'settlement', portrait: 'badge', preferred: 0 },
  { id: 'lamp', milestone: 'settlement', portrait: 'lantern', preferred: 1 },
  { id: 'shifts', milestone: 'residents', portrait: 'ledger', preferred: 1, gift: { item: 'cured meat', amount: 1 } },
  { id: 'static', milestone: 'settlement', portrait: 'radio', preferred: 0 },
  { id: 'compass', milestone: 'roads', portrait: 'navigator', preferred: 1, gift: { item: 'cured meat', amount: 1 } },
  { id: 'passages', milestone: 'roads', portrait: 'map', preferred: 1 },
  { id: 'relay', milestone: 'roads', portrait: 'cuff', preferred: 2 },
  { id: 'supplies', milestone: 'roads', portrait: 'supplies', preferred: 0, gift: { item: 'medicine', amount: 1 } },
  { id: 'hours', milestone: 'roads', portrait: 'map', preferred: 2 },
  { id: 'return', milestone: 'returned', portrait: 'return-map', preferred: 0, gift: { item: 'cured meat', amount: 1 } },
  { id: 'silence', milestone: 'returned', portrait: 'receiver', preferred: 1 },
  { id: 'hull', milestone: 'shuttle', portrait: 'wrench', preferred: 0 },
  { id: 'manual', milestone: 'shuttle', portrait: 'map', preferred: 1, gift: { item: 'medicine', amount: 1 } },
  { id: 'checklist', milestone: 'shuttle', portrait: 'checklist', preferred: 1 },
  { id: 'alloy', milestone: 'reinforced', portrait: 'checklist', preferred: 0 },
  { id: 'signal', milestone: 'reinforced', portrait: 'receiver', preferred: 0 },
  { id: 'photo', milestone: 'reinforced', portrait: 'photo-instant', preferred: 1 },
  { id: 'beacon', milestone: 'beacon', portrait: 'beacon', preferred: 1 },
  { id: 'farewell', milestone: 'reinforced', portrait: 'farewell-instant', preferred: 0 },
];

const MAX_AFFINITY = 10;
const ENDING_AFFINITY = 6;
const LEGACY_ENDING_AFFINITY = 8;
type LinCenProgress = {
  affinity: number;
  answers: Partial<Record<ConversationId, LinCenChoice>>;
  scoreByAnswers: boolean;
};

function readProgress(state: NativeState): LinCenProgress {
  const saved = isRecord(state.linCen) ? state.linCen : {};
  const affinity = typeof saved.affinity === 'number' && Number.isFinite(saved.affinity)
    ? Math.min(MAX_AFFINITY, Math.max(0, Math.floor(saved.affinity))) : 0;
  return {
    affinity,
    answers: isRecord(saved.answers) ? saved.answers : {},
    scoreByAnswers: saved.scoreByAnswers === true,
  };
}

export function knowsLinCenName(state: NativeState): boolean {
  const saved = state.linCen;
  return (isRecord(saved) && saved.nameRevealed === true) || Object.hasOwn(readProgress(state).answers, 'name');
}

export function revealLinCenName(state: NativeState): boolean {
  if (knowsLinCenName(state)) return false;
  state.linCen = { ...(isRecord(state.linCen) ? state.linCen : {}), nameRevealed: true };
  return true;
}

function hasBeacon(state: NativeState): boolean {
  return Number(state.stores?.['fleet beacon']) > 0;
}

export function hasLinCenEnding(state: NativeState): boolean {
  return hasBeacon(state) && readProgress(state).affinity >= ENDING_AFFINITY;
}

function reached(state: NativeState, milestone: Milestone): boolean {
  const level = Number(state.game?.builder?.level ?? -1);
  if (level < 1) return false;
  const residents = Number(state.game?.population) > 0;
  const location = isRecord(state.features?.location) ? state.features.location : {};
  const world = state.game?.world;
  switch (milestone) {
    case 'arrival': return true;
    case 'recovering': return level >= 3;
    case 'company': return level >= 4;
    case 'settlement': return Number(state.game?.buildings?.hut) > 0 || residents;
    case 'residents': return residents;
    case 'roads': return !!(location.world || world?.map || Number(state.stores?.compass) > 0);
    case 'returned': {
      if (location.spaceShip || world?.ship) return true;
      const mask = world?.mask;
      const radius = mask ? (mask.length - 1) / 2 : 0;
      const initialReveal = isRecord(state.character?.perks) && state.character.perks.scout ? 4 : 2;
      return !!mask?.some((column, x) => column?.some((seen, y) =>
        seen === true && Math.abs(x - radius) + Math.abs(y - radius) > initialReveal));
    }
    case 'shuttle': return !!location.spaceShip;
    case 'reinforced': return !!location.spaceShip && Number(state.game?.spaceShip?.hull) > 0;
    case 'beacon': return !!location.spaceShip && hasBeacon(state);
  }
}

export function nextLinCenConversation(state: NativeState): Conversation | undefined {
  const { answers } = readProgress(state);
  return LIN_CEN_CONVERSATIONS.find(({ id, milestone }) => !Object.hasOwn(answers, id) && reached(state, milestone));
}

export function answerLinCen(state: NativeState, id: ConversationId, choice: LinCenChoice) {
  const progress = readProgress(state);
  const beat = LIN_CEN_CONVERSATIONS.find(candidate => candidate.id === id);
  if (!beat || !reached(state, beat.milestone) || Object.hasOwn(progress.answers, id) || !LIN_CEN_CHOICES.includes(choice)) return;
  const favorable = choice === beat.preferred;
  const affinity = Math.min(MAX_AFFINITY, progress.affinity + Number(favorable));
  state.linCen = {
    ...(isRecord(state.linCen) ? state.linCen : {}),
    affinity,
    answers: { ...progress.answers, [id]: choice },
    scoreByAnswers: progress.scoreByAnswers || progress.affinity < LEGACY_ENDING_AFFINITY,
  };
  return {
    affinityGained: affinity > progress.affinity,
    gift: favorable ? beat.gift : undefined,
    portrait: favorable && beat.gift ? 'supplies' : beat.portrait,
  } as const;
}

export interface LinCenView {
  id: ConversationId;
  speaker: 'person.linCen' | 'person.firesideWoman';
  portrait: Portrait;
  response?: LinCenChoice;
  gift?: Gift;
}
