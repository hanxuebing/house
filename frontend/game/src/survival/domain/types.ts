/** Persisted native data enters through unknown-valued fields. Domain accessors
 * validate only their own extension and leave the native simulation untouched. */
export interface SurvivalState {
  stores?: Record<string, unknown>;
  game?: {
    population?: unknown;
    fire?: { value?: unknown };
    world?: unknown;
    buildings?: Record<string, unknown>;
    [key: string]: unknown;
  };
  emberSociety?: unknown;
  district17?: unknown;
  [key: string]: unknown;
}

export type ResidentCategory = 'adult-male' | 'adult-female' | 'elder-male' | 'elder-female' | 'boy' | 'girl';
export type ResidentActivity = 'idle' | 'walk' | 'work' | 'rest';
export interface Resident {
  id: number;
  category: ResidentCategory;
  variant: 'a' | 'b';
  appearance: string;
  phase?: number;
}
export interface EmberSociety {
  seed: number;
  nextId: number;
  roster: Resident[];
  interactions: Record<string, unknown>;
}
export interface ResidentPose { x: number; y: number; state: ResidentActivity; flipX: boolean }
export interface Point { x: number; y: number }
export type InteractionAction = 'offer' | 'explain' | 'scout' | 'followup';
export type RoutePayment = 'food' | 'wood';
export type Reaction = 'assist' | 'exchange' | 'obstruct';
export type ResourceAmounts = Record<string, number>;
export type Landmark = 'H' | 'V' | 'I' | 'C' | 'S' | 'O' | 'Y' | 'P' | 'B' | 'F';
export interface ClueCandidate extends Point { tile: Landmark; distance: number }
export interface RouteReport extends ClueCandidate {
  id: string;
  sourceId: number;
  detail: 'rumour' | 'precise';
  verified: boolean;
}
export interface RelationMemory {
  trust: number;
  revision: number;
  offerAttempts: number;
  scoutAttempts: number;
  followupAttempts: number;
  given: boolean;
  explained: boolean;
  followed: boolean;
  givenAt: number;
  nextAt: number;
}
export interface DistrictData {
  version: 1;
  elapsed: number;
  relations: Record<string, unknown>;
  reports: RouteReport[];
  settled: string[];
  serial: number;
  claimDay: number;
  claims: number;
  introduced?: boolean;
  [key: string]: unknown;
}
export interface NativeWorldData {
  map: unknown[][];
  mask: unknown[][];
}
export interface InteractionFailure { ok: false; reason: string }
export interface InteractionAvailability { ok: true; cost: ResourceAmounts }
export type InteractionStatus = InteractionFailure | InteractionAvailability;
export interface PreparedInteraction extends InteractionAvailability {
  token: string;
  residentId: number;
  action: InteractionAction;
  proposal: string;
  payment?: RoutePayment;
  candidate: ClueCandidate | null;
  revision: number;
}
export type PrepareResult = InteractionFailure | PreparedInteraction;
export interface InteractionSettlement {
  ok: true;
  rewards: ResourceAmounts;
  cost: ResourceAmounts;
  report: RouteReport | null;
  message: string;
}
export type SettlementResult = InteractionFailure | InteractionSettlement;
export interface DecisionPayload {
  requestId: string;
  state: {
    setting: string;
    action: InteractionAction;
    proposal: string;
    resident: { appearance: string; child: boolean; trust: number; receivedFood: boolean; fulfilledRoute: boolean };
    camp: { population: number; day: number; fire: number };
    verifiedOffer: { cost: ResourceAmounts; hasPayment: boolean };
    availableClue: { kind: string; distance: number } | null;
  };
  questions: { reaction: { type: 'choice'; instructions: string; criteria: Record<Reaction, string> } };
}
export type ReactionResult =
  | { cancelled: true }
  | { cancelled?: false; reaction: Reaction; source: 'local' | 'fallback' | 'jev' };
export type DecisionTransport = (input: RequestInfo | URL, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'> & Partial<Pick<Response, 'status'>>>;
export interface ReactionRequest {
  key?: string;
  requestId: string;
  payload: DecisionPayload;
  localReaction: Reaction;
  signal?: AbortSignal;
  isCurrent?: () => boolean;
  fetchImpl?: DecisionTransport;
  timeoutMs?: number;
}

export interface DisplaySettings {
  ascii: boolean;
  motion: boolean;
  background: number;
  reduced: boolean;
}
export type NativeModuleName = 'room' | 'outside' | 'path' | 'world' | 'ship' | 'space' | 'fabricator';
export type WorldQuadrant = 'northwest' | 'northeast' | 'southwest' | 'southeast';
export type WorldBackdrop = WorldQuadrant | 'default';
export interface SceneSnapshot {
  /** Cumulative residents lost, derived from persisted society IDs. */
  deaths?: number;
  memorialSeed?: number;
  population?: unknown;
  fire?: unknown;
  /** Page-local first-ignition signal; not serialized into game saves. */
  ignition?: number;
  builder?: unknown;
  linCenKnown?: boolean;
  /** UI run identity for an arrival that occurred during this session. */
  linCenArrival?: number;
  linCenArrivalBlocked?: boolean;
  buildings?: Record<string, unknown>;
  roster?: Resident[];
  away?: boolean;
  module?: NativeModuleName;
  worldQuadrant?: WorldQuadrant;
  worldEvent?: boolean;
  launchConfirmation?: boolean;
  location?: Point | null;
  elapsed?: number;
  day?: number;
  options?: Partial<DisplaySettings>;
}
export type CampSnapshot = SceneSnapshot;
export interface CampVisualState {
  heat: number;
  population: number;
  builderPresent: boolean;
  builderLevel: number;
  homes: number;
  workshop: boolean;
  trading: boolean;
  smokehouse: boolean;
  industry: boolean;
  away: boolean;
  mode: 'ship' | 'map' | 'camp';
  location: Point | null;
  motion: boolean;
  ascii: boolean;
  background: number;
}
export interface AmbientFrame {
  tick: number;
  lamp: number;
  radio: number;
  scan: Array<Point & { width: number; alpha: number }>;
  dust: Array<Point & { alpha: number; size: number }>;
}
export type GlyphRows = readonly string[];
export type Glyph = readonly [character: string, rows: GlyphRows];
export interface SamplingLayout {
  resolution: number[];
  cell: number[];
  sampleOffset: number[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
