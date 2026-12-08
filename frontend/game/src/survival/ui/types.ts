/** Vue owns terminal UI state; the simulation/controller owns game rules. */
import { message, type Locale } from '@district17/survival-engine';
import { storyArchive, type StoryChapter } from '../domain/story';
import type { NativeModuleName, RoutePayment } from '../domain/types';
import type { ProductionResource } from '../production';
import type { EventIllustrationKind } from './event-illustration';
import type { LinCenChoice, LinCenView } from '../domain/lin-cen';
export type WorkspaceTask = Exclude<NativeModuleName, 'world' | 'space'>;
export const isNonModalCampTask = (module: NativeModuleName) => module === 'room' || module === 'outside' || module === 'path';
export type TerminalDialog = 'display' | 'key' | 'resident' | 'intel' | 'restart' | 'sound' | 'linCen';

export function isSettingsDialog(dialog: TerminalDialog | null): boolean {
  return dialog === 'display' || dialog === 'key' || dialog === 'restart';
}

export type QuickActionId = 'fire' | 'gather' | 'traps' | 'pack';
export type SurvivalActionId = QuickActionId | 'build' | 'workers' | 'workspace';
export type ResidentAction = 'offer' | 'explain' | 'scout' | 'followup';
export type DeparturePhase = 'idle' | 'flying' | 'cruising' | 'finishing';

export interface UnlockView {
  label: string;
  detail: string;
  /** Completed fraction. Absent for conditions that cannot be timed. */
  progress?: number;
}

export interface OpeningGuidance {
  firstIgnition: boolean;
  gather?: UnlockView;
  construction?: UnlockView;
  traps?: UnlockView;
  exploration?: UnlockView;
}

export interface ActionView {
  label: string;
  state: string;
  statusId?: 'locked' | 'busy' | 'cooling' | 'shortage' | 'ready' | 'unavailable' | 'loading';
  fireMode?: 'light' | 'stoke';
  disabled: boolean;
  /** Remaining cooldown, in the inclusive range 0..1. */
  progress: number;
  cooling: boolean;
  title: string;
  unlock?: UnlockView;
}

export interface DisplaySettings {
  ascii: boolean;
  motion: boolean;
  background: number;
  reduced: boolean;
}

export interface LevelReading {
  level: number | null;
  label: string;
}

export interface SurvivalUiState {
  locale: Locale;
  languageMessage: string;
  caption: string;
  population: string;
  populationChange: number;
  /** Distinguishes consecutive population changes with the same sign and magnitude. */
  populationChangeRevision: number;
  status: string;
  statusAttention: boolean;
  error: string;
  mode: string;
  story: StoryChapter;
  researchAppendix: StoryChapter | null;
  /** Page-memory run identity for story reminders; never written into the save. */
  storyRun: number;
  supplies: Array<{ key: string; label: string; quantity: string }>;
  buildings: Array<{ key: string; label: string; quantity: string; maximum?: string; description: string }>;
  actions: Record<QuickActionId, ActionView>;
  opening: OpeningGuidance;
  buildDisabled: boolean;
  workersDisabled: boolean;
  saveAvailable: boolean;
  saveMessage: string;
  saveFailed: boolean;
  workspaceOpen: boolean;
  eventActive: boolean;
  combatIntro: boolean;
  worldBackdropPending: boolean;
  eventIllustration: EventIllustrationKind | null;
  workspaceRequired: boolean;
  workspaceTitle: string;
  workspaceModule: NativeModuleName;
  workspaceTasks: Array<{ id: WorkspaceTask; label: string; available: boolean }>;
  production: ProductionResource[];
  indoorProductionSlowdown: number;
  workspaceStatus: string;
  temperature: LevelReading;
  fire: LevelReading;
  display: DisplaySettings;
  sound: { enabled: boolean; promptPending: boolean };
  /** Playback view state only; never part of the native game save. */
  musicCue: 'silent' | 'gameplay' | 'departure';
  departurePhase: DeparturePhase;
  /** Key draft is page-memory UI state, never part of the game save. */
  key: { available: boolean; draft: string; canApply: boolean; configured: boolean; connected: boolean; checking: boolean; status: string };
  linCen: { available: boolean; speaker: LinCenView['speaker']; view: LinCenView | null; anchor: { x: number; y: number } | null };
  resident: {
    title: string;
    description: string;
    memory: string;
    proposal: string;
    result: string;
    busy: boolean;
  };
  intel: {
    visible: boolean;
    status: string;
    reports: Array<{ id: string; landmark: string; route: string; verified: boolean }>;
  };
  dialog: TerminalDialog | null;
}

/** Inputs emit intent. Components do not calculate costs, rewards or cooldowns. */
export interface SurvivalUiController {
  readonly state: SurvivalUiState;
  openDialog(kind: TerminalDialog): void | false;
  closeDialog(kind: TerminalDialog): void | false;
  confirmRestart(): void | false;
  saveProgress(): boolean;
  setLocale(locale: Locale): boolean;
  setDisplay(patch: Partial<DisplaySettings>): void;
  setSoundEnabled(enabled: boolean): void;
  setKeyDraft(value: string): void;
  applyKey(): void | boolean;
  checkKey(): Promise<void | boolean> | void;
  clearKey(): void | boolean;
  setProposal(value: string): void;
  openLinCen(): void | false;
  answerLinCen(choice: LinCenChoice): void | false | 'affinity-gained';
  continueLinCen(): void | false;
  interact(action: ResidentAction, payment?: RoutePayment): void | Promise<void | false>;
  performAction(id: SurvivalActionId, activation?: Event): void | boolean;
  setWorkspaceOpen(open: boolean): void | boolean;
  selectWorkspaceTask(task: WorkspaceTask): void | false;
  resetWorkers(): void | false;
}

const action = (locale: Locale, label: string, statusId: 'locked' | 'loading' = 'locked'): ActionView => ({
  label, statusId, state: message(locale, `ui.action.status.${statusId}`), disabled: true, progress: 0, cooling: false, title: '',
});

/** Original pre-initialization defaults, shared by the controller and UI tests. */
export function createInitialUiState(jevAvailable = false, locale: Locale = 'zh-Hans'): SurvivalUiState {
  return {
    locale, languageMessage: '',
    caption: message(locale, 'ui.camp.initial.caption'), population: message(locale, 'ui.camp.initial.population', 0),
    populationChange: 0, populationChangeRevision: 0,
    status: message(locale, 'ui.camp.initial.status'), statusAttention: false, error: '',
    mode: message(locale, 'ui.camp.mode.shelter'),
    story: storyArchive(locale).chapters.shelter, researchAppendix: null, storyRun: 0,
    supplies: [],
    buildings: [],
    opening: { firstIgnition: false },
    actions: {
      fire: { ...action(locale, message(locale, 'ui.action.fire.light'), 'loading'), fireMode: 'light' },
      gather: action(locale, message(locale, 'ui.action.gather')),
      traps: action(locale, message(locale, 'ui.action.traps')),
      pack: action(locale, message(locale, 'ui.action.pack')),
    },
    buildDisabled: true, workersDisabled: true,
    saveAvailable: false, saveMessage: '', saveFailed: false,
    workspaceOpen: false, eventActive: false, combatIntro: false, worldBackdropPending: false, eventIllustration: null, workspaceRequired: false, workspaceTitle: message(locale, 'ui.workspace.title.room'), workspaceStatus: message(locale, 'ui.workspace.expand'),
    workspaceModule: 'room', workspaceTasks: [
      { id: 'room', label: message(locale, 'ui.workspace.title.room'), available: false },
      { id: 'outside', label: message(locale, 'ui.workspace.title.outside'), available: false },
      { id: 'path', label: message(locale, 'ui.workspace.pathLauncher'), available: false },
    ], production: [], indoorProductionSlowdown: 0,
    temperature: { level: null, label: message(locale, 'ui.camp.instrument.waiting') },
    fire: { level: null, label: message(locale, 'ui.camp.instrument.waiting') },
    display: { ascii: true, motion: true, background: 0.05, reduced: false },
    sound: { enabled: false, promptPending: true },
    musicCue: 'silent', departurePhase: 'idle',
    key: { available: jevAvailable, draft: '', canApply: false, configured: false, connected: false, checking: false, status: message(locale, 'ui.dialog.key.status.local') },
    linCen: { available: false, speaker: 'person.firesideWoman', view: null, anchor: null },
    resident: { title: message(locale, 'ui.resident.initialTitle'), description: '', memory: '', proposal: '', result: '', busy: false },
    intel: { visible: false, status: message(locale, 'ui.dialog.intel.status.initial'), reports: [] },
    dialog: null,
  };
}
