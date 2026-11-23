/// <reference types="jquery" preserve="true" />
import type { EnemyPortrait } from './combat-portraits.js';

/** Public engine boundary. Original JSON save names and primitive values are retained. */
export type ResourceMap = Record<string, number>;
export interface CombatDefeat {
  gained: ResourceMap;
  lost: ResourceMap;
  maxHealth: number;
  freeCapacity: number;
  capacity: number;
}
export interface WorldSave {
  map?: string[][];
  mask?: boolean[][];
  /** Expedition-local until the player returns home, including the story-only access card. */
  southRidgeResearch?: 'patrolDown' | 'guardDown' | 'cardTaken' | 'cardAccepted' | 'doorOpen' | 'archived';
  [key: string]: unknown;
}
export interface NativeGameState {
  population?: number;
  buildings?: ResourceMap;
  workers?: ResourceMap;
  fire?: { value?: number; [key: string]: unknown };
  temperature?: { value?: number; [key: string]: unknown };
  builder?: { level?: number; [key: string]: unknown };
  world?: WorldSave;
  spaceShip?: { hull?: number; thrusters?: number; [key: string]: unknown };
  [key: string]: unknown;
}
export interface NativeState {
  version?: number;
  game?: NativeGameState;
  stores?: ResourceMap;
  outfit?: ResourceMap;
  district17CombatDefeat?: CombatDefeat;
  features?: Record<string, unknown>;
  character?: Record<string, unknown>;
  income?: Record<string, { delay?: number; timeLeft?: number; stores?: ResourceMap }>;
  cooldown?: ResourceMap;
  config?: Record<string, unknown>;
  [key: string]: unknown;
}
export interface StateUpdate { category: string; stateName: string }
export interface NativeLocation {
  name: string;
  tab?: JQuery;
  panel?: JQuery;
  init(options?: Record<string, unknown>): void;
  onArrival?(transition?: number): void;
  onDeparture?(): void;
  keyDown?(event: KeyboardEvent): void;
  keyUp?(event: KeyboardEvent): void;
}
export interface EngineOptions {
  state?: NativeState;
  newGame?: boolean;
  debug?: boolean;
  log?: boolean;
  dropbox?: boolean;
  doubleTime?: boolean;
}
export interface EngineSystem {
  VERSION: number;
  MAX_STORE: number;
  SAVE_DISPLAY: number;
  GAME_OVER: boolean;
  options: EngineOptions;
  activeModule?: NativeLocation;
  keyLock?: boolean;
  keyPressed?: boolean;
  init(options?: EngineOptions): void;
  saveGame(): void;
  loadGame(newGame?: boolean): void;
  deleteSave(noReload?: boolean): void;
  import64(code: string): boolean;
  export64(): string;
  generateExport64(): string;
  travelTo(module: NativeLocation): void;
  setTimeout(callback: () => void, delay: number, skipDouble?: boolean): number;
  setInterval(callback: () => void, delay: number, skipDouble?: boolean): number;
  keyDown(event: JQuery.KeyDownEvent): void;
  keyUp(event: JQuery.KeyUpEvent): void;
  log(message: string): void;
  event(category?: string, action?: string): void;
  isMobile(): boolean;
  updateSlider(): void;
  updateOuterSlider(): void;
}
export interface RoomSystem extends NativeLocation {
  _STOKE_COOLDOWN: number;
  readonly Craftables: Readonly<Partial<Record<string, { readonly type: string; readonly maximum?: number }>>>;
  /** Live opening timers; presentation metadata only, never serialized in State. */
  openingTimers?: Partial<Record<'warmth' | 'builder' | 'gather', { dueAt: number; duration: number }>>;
  _ROOM_WARM_DELAY?: number;
  _BUILDER_STATE_DELAY?: number;
  _NEED_WOOD_DELAY?: number;
  lightFire(button?: JQuery): void;
  stokeFire(button?: JQuery): void;
  coolFire(): void;
  adjustTemp(): void;
  updateBuilderState(): void;
  buy(button: JQuery): void;
  build(button: JQuery): void;
}
export interface OutsideSystem extends NativeLocation {
  _HUT_ROOM: number;
  readonly _INCOME: Readonly<Record<string, { readonly delay: number; readonly stores: Readonly<ResourceMap> }>>;
  gatherWood(): void;
  checkTraps(): void;
  increasePopulation(): void;
  getMaxPopulation(): number;
  updateWorkersView(): void;
  increaseWorker(button: JQuery): void;
  decreaseWorker(button: JQuery): void;
}
export interface PathSystem extends NativeLocation {
  outfit?: ResourceMap;
  getCapacity(): number;
  getFreeSpace(): number;
  getWeight(item: string): number;
  embark(): void;
  openPath(): void;
}
export interface WorldSystem extends NativeLocation {
  RADIUS: number;
  TILE: Record<string, string>;
  health: number;
  water: number;
  curPos: [number, number];
  state: WorldSave | null;
  departureOutfit?: ResourceMap;
  dead?: boolean;
  getMaxHealth(): number;
  getDistance(): number;
  isTerrain(tile: string): boolean;
  setHp(value: number): void;
  setWater(value: number): void;
  getSupplyStepInterval(supply: 'water' | 'rations'): number;
  useSupplies(): boolean;
  outpostUsed(x?: number, y?: number): boolean;
  goHome(): void;
  die(waitForConfirmation?: boolean): void;
  move(direction: [number, number]): void;
  mapSearch(tile: string, map: string[][]): Array<[number, number]>;
  lightMap(x: number, y: number, mask: boolean[][]): void;
}
export interface ShipSystem extends NativeLocation { reinforceHull(): void; upgradeEngine(): void; }
export interface SpaceSystem extends NativeLocation {
  altitude?: number;
  hull?: number;
  done?: boolean;
  ship?: JQuery;
  shipX?: number; shipY?: number; lastMove?: number | null;
  up?: boolean; down?: boolean; left?: boolean; right?: boolean;
  ascentEndsAt?: number; nextAltitudeAt?: number; nextAsteroidAt?: number;
  FTB_SPEED: number;
  _shipTimer?: number;
  _volumeTimer?: number;
  _timer?: number;
  _panelTimeout?: number; _altitudeTimeout?: number; _asteroidTimeout?: number;
  startAscent(remaining?: number, skipInitialAsteroid?: boolean, altitudeDelay?: number): void;
  scheduleAsteroid(delay: number): void;
  animateAsteroid(asteroid: JQuery, duration: number): void;
  createAsteroid(noNext?: boolean): void;
  moveShip(): void;
  lowerVolume(): void;
  updateHull(): void;
  setTitle(): void;
  crash(): void;
  endGame(): void;
  showExpansionEnding(): Promise<void>;
}
export interface FabricatorSystem extends NativeLocation { fabricate(button: JQuery): void; }
export interface ButtonOptions {
  id?: string;
  text?: string;
  cooldown?: number;
  click?: (button: JQuery) => void | boolean;
  cost?: ResourceMap;
  width?: string;
  ttPos?: string;
  boosted?: () => boolean;
  purchase?: boolean;
}
export interface ButtonSystem {
  Button: new (options: ButtonOptions) => JQuery;
  saveCooldown: boolean;
  cooldown(button: JQuery, mode?: number | 'state'): void;
  clearCooldown(button: JQuery, ended?: boolean): void;
  setDisabled(button: JQuery, disabled: boolean): void;
  isDisabled(button: JQuery): boolean;
}
export interface EventButton {
  text: string;
  cost?: ResourceMap;
  reward?: ResourceMap;
  cooldown?: number;
  nextScene?: 'end' | Record<number, string>;
  nextEvent?: string;
  onChoose?: (input?: string | null) => void | false;
  onClick?: () => void;
  available?: () => boolean;
  notification?: string;
  link?: string;
}
export interface EventScene {
  text?: string[];
  combat?: boolean;
  notification?: string;
  enemy?: string;
  enemyName?: string;
  enemyPortrait?: EnemyPortrait;
  plural?: boolean;
  chara?: string;
  damage?: number;
  health?: number;
  hit?: number;
  attackDelay?: number;
  ranged?: boolean;
  loot?: Record<string, { min: number; max: number; chance: number }>;
  buttons?: Record<string, EventButton>;
  onLoad?: () => void;
  [key: string]: unknown;
}
export interface EventDefinition {
  title: string;
  scenes: Record<string, EventScene>;
  audio?: string;
  isAvailable?: () => boolean;
  [key: string]: unknown;
}
export interface EventsSystem {
  Global: EventDefinition[];
  Room: EventDefinition[];
  Outside: EventDefinition[];
  Encounters: EventDefinition[];
  Marketing: EventDefinition[];
  Setpieces: Record<string, EventDefinition>;
  Executioner: Record<string, EventDefinition>;
  activeScene?: string;
  combatIntro: boolean;
  _dotTimer?: number;
  BLINK_INTERVAL: number | false;
  init(options?: Record<string, unknown>): void;
  activeEvent(): EventDefinition | null;
  startEvent(event: EventDefinition): void;
  endEvent(): void;
  loadScene(name: string): void;
  drawVictoryHealing(): void;
  loseFight(gained?: ResourceMap): void;
  restoreCombatDefeat(): boolean;
  doHeal(item: string, amount: number): boolean;
}
export interface StateManagerSystem {
  init(options?: Record<string, unknown>): void;
  /** Dynamic save-path compatibility is restricted to this boundary. */
  get(path: string, requestZero?: boolean): unknown;
  set(path: string, value: unknown, noEvent?: boolean): void;
  setM(path: string, values: Record<string, unknown>, noEvent?: boolean): void;
  add(path: string, value: number, noEvent?: boolean): number;
  addM(path: string, values: ResourceMap, noEvent?: boolean): number;
  remove(path: string, noEvent?: boolean): void;
  fireUpdate(path: string, save?: boolean): void;
  collectIncome(): void;
  updateOldState(): void;
}
export interface NotificationsSystem {
  notify(module: NativeLocation | null, text: string, noQueue?: boolean, warning?: true | string, highlightQuantities?: boolean): void;
  clearHidden(): void;
}
export interface AudioSystem {
  init(): void;
  isAudioContextRunning(): boolean;
  tryResumingAudioContext(): void;
  setMasterVolume(value: number, delay?: number): void;
  loadAudioFile(source: string): void;
}
export interface ProductionMaterialShortage {
  material: string;
  required: number;
  available: number;
}

export interface NativeRuntime {
  Engine: EngineSystem;
  Room: RoomSystem;
  Outside: OutsideSystem;
  World: WorldSystem;
  Path: PathSystem;
  Ship: ShipSystem;
  Space: SpaceSystem;
  Fabricator: FabricatorSystem;
  Events: EventsSystem;
  Notifications: NotificationsSystem;
  Button: ButtonSystem;
  $SM: StateManagerSystem;
  AudioEngine: AudioSystem;
  readonly State: NativeState;
  readonly productionShortages: ReadonlyMap<string, readonly ProductionMaterialShortage[]>;
  translate(text: string, ...values: Array<string | number>): string;
  /** Replacement is intentional on import/restart, and keeps all readers live. */
  replaceState(state: NativeState): void;
  dispose(): void;
}
