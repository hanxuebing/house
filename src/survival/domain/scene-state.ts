import type { AmbientFrame, CampVisualState, SceneSnapshot } from './types';

const bounded = (value: unknown, min: number, max: number, fallback = 0): number => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
const count = (buildings: Record<string, unknown>, key: string): number => Math.floor(bounded(buildings[key], 0, 999));

/** Read-only rendering projection: native inventory, population and clock stay authoritative. */
export function campVisualState(state: SceneSnapshot = {}): CampVisualState {
  const buildings = state.buildings || {}, options = state.options || {};
  const builder = state.builder != null && Number.isFinite(Number(state.builder)) ? Number(state.builder) : -1;
  const module = state.module || 'room', away = !!state.away || module === 'world';
  const location = state.location && Number.isFinite(state.location.x) && Number.isFinite(state.location.y) ? { x: state.location.x, y: state.location.y } : null;
  return {
    heat: bounded(state.fire, 0, 4) / 4, population: Math.floor(bounded(state.population, 0, 80)),
    // Level 0 is still approaching; level 1 is the Chapter 02 arrival.
    builderPresent: builder >= 1, builderLevel: builder,
    homes: Math.min(5, count(buildings, 'hut')), workshop: count(buildings, 'workshop') > 0,
    trading: count(buildings, 'trading post') > 0, smokehouse: count(buildings, 'smokehouse') > 0,
    industry: count(buildings, 'steelworks') > 0 || count(buildings, 'armoury') > 0,
    away, mode: module === 'ship' || module === 'space' ? 'ship' : away ? 'map' : 'camp', location,
    motion: options.motion !== false && !options.reduced, ascii: options.ascii !== false,
    background: bounded(options.background, 0, .18, .05),
  };
}

export function advanceSceneClock(seconds: number, delta: number, motion = true): number {
  const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return motion ? elapsed + bounded(delta, 0, 100) / 1000 : elapsed;
}

export function ambientFrame(seconds: number): AmbientFrame {
  const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const cycle = t % 23, drop = cycle > 17.15 && cycle < 17.42;
  return {
    tick: Math.floor(t * 12), lamp: drop ? .13 : .46, radio: .5 + Math.sin(t * 1.7) * .08,
    scan: Array.from({ length: 2 }, (_, i) => ({ x: [64, 626][i] + Math.floor(t * .3 + i) % 3 * 7, y: [378, 277][i] + Math.floor(t * .6 + i) % 4 * 12, width: 18 + i * 13, alpha: .13 + Math.sin(t * .8 + i * 2) * .025 })),
    dust: Array.from({ length: 12 }, (_, i) => ({ x: (i * 173.3 + t * (1.5 + i % 4)) % 970 - 5, y: 270 + (i * 89.7 + t * (2.5 + i % 3 * .7)) % 335, alpha: .025 + i % 4 * .014, size: i % 5 === 0 ? 2 : 1 })),
  };
}
