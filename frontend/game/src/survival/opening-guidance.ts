import { message, type Locale, type NativeRuntime } from '@district17/survival-engine';
import type { OpeningGuidance, UnlockView } from './ui/types';
import { clampProgress, hasLocation } from './native-controls';

function countdown(remaining: number): string {
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

/** Use the live item and location names in both the button and its hover help. */
export function explorationUnlock(locale: Locale = 'zh-Hans'): UnlockView {
  return {
    label: message(locale, 'ui.opening.exploration.label'),
    detail: message(locale, 'ui.opening.exploration.detail'),
  };
}

/** Read actual engine deadlines without creating timers or changing saved progress. */
export function openingGuidance(core: NativeRuntime, now: number, locale: Locale = 'zh-Hans'): OpeningGuidance {
  const game = core.State.game, stores = core.State.stores || {};
  const builder = game?.builder?.level ?? -1, fire = game?.fire?.value ?? 0, temperature = game?.temperature?.value ?? 0;
  const timers = core.Room.openingTimers || {};
  const speed = core.Engine.options.doubleTime ? .5 : 1;
  const builderDelay = (core.Room._BUILDER_STATE_DELAY ?? 30000) * speed;
  const gatherDelay = (core.Room._NEED_WOOD_DELAY ?? 15000) * speed;
  const warmDelay = (core.Room._ROOM_WARM_DELAY ?? 30000) * speed;
  const remaining = (timer: { dueAt: number }) => Math.max(0, timer.dueAt - now);
  const timed = (milliseconds: number, total: number, detail: string, approximate = false): UnlockView => ({
    label: milliseconds <= 0 ? message(locale, 'ui.opening.countdown.soon')
      : message(locale, approximate ? 'ui.opening.countdown.approximate' : 'ui.opening.countdown.exact', countdown(milliseconds)),
    detail, progress: clampProgress(1 - milliseconds / total),
  });
  const view: OpeningGuidance = { firstIgnition: builder < 0 && fire === 0 && stores.wood === undefined && !core.Engine.GAME_OVER };
  if (core.Engine.GAME_OVER) return view;

  if (!hasLocation(core.Outside)) {
    view.gather = timers.gather ? timed(remaining(timers.gather), builderDelay + gatherDelay, message(locale, 'ui.opening.gather.fuel'))
      : builder === 0 && timers.builder ? timed(remaining(timers.builder) + gatherDelay, timers.builder.duration + gatherDelay, message(locale, 'ui.opening.gather.arrival'))
      : { label: message(locale, 'ui.opening.fireFirst'), detail: message(locale, 'ui.opening.gather.afterFire') };
  }

  if (builder < 3) {
    view.construction = { label: message(locale, builder < 0 ? 'ui.opening.fireFirst' : 'ui.opening.construction.wait'), detail: message(locale, 'ui.opening.construction.recovery') };
    if (builder >= 0 && fire >= 3 && timers.builder && (temperature >= 3 || timers.warmth)) {
      const warmAt = temperature >= 3 ? 0 : remaining(timers.warmth!) + Math.max(0, 2 - temperature) * warmDelay;
      // Arrival is unconditional; the following two recovery checks require warmth.
      const nextCheck = remaining(timers.builder) + (builder === 0 ? builderDelay : 0);
      const firstWarmCheck = nextCheck + Math.max(0, Math.ceil((warmAt - nextCheck) / builderDelay)) * builderDelay;
      const readyAt = firstWarmCheck + (builder <= 1 ? builderDelay : 0);
      const total = Math.max(builderDelay * 4, warmDelay * 3);
      view.construction = timed(readyAt, total, message(locale, 'ui.opening.construction.keepWarm'), true);
    } else if (builder >= 0 && fire < 3) {
      view.construction = { label: message(locale, 'ui.opening.construction.stoke'), detail: message(locale, 'ui.opening.construction.temperature') };
    }
  } else if (builder === 3) {
    view.construction = { label: message(locale, 'ui.opening.construction.recovered'), detail: message(locale, 'ui.opening.construction.firstRecipe'), progress: 1 };
  } else if (stores.wood !== undefined && Number(stores.wood) < 5 && !Object.values(game?.buildings || {}).some(count => count > 0)) {
    view.construction = { label: message(locale, 'ui.opening.construction.gatherProgress', Math.max(0, Math.floor(stores.wood))), detail: message(locale, 'ui.opening.construction.recipeThreshold'), progress: clampProgress(stores.wood / 5) };
  }

  if (!(Number(game?.buildings?.trap) > 0)) {
    view.traps = { label: message(locale, builder < 3 ? 'ui.opening.traps.unlockConstruction' : 'ui.opening.traps.build'), detail: message(locale, 'ui.opening.traps.first') };
  }
  if (!hasLocation(core.Path)) {
    view.exploration = explorationUnlock(locale);
  }
  return view;
}
