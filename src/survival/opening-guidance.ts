import type { NativeRuntime } from '@district17/survival-engine';
import type { OpeningGuidance, UnlockView } from './ui/types';
import { clampProgress, hasLocation } from './native-controls';

function countdown(remaining: number): string {
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

/** Use the live item and location names in both the button and its hover help. */
export function explorationUnlock(core?: NativeRuntime): UnlockView {
  const navigationItem = core?.translate('compass') || '手持导航仪';
  const merchant = core?.translate('The Nomad') || 'B.W.O 安保';
  const exchange = core?.translate('trading post') || '交换站';
  return {
    label: `获得${navigationItem}后开启`,
    detail: `向${merchant}购买${navigationItem}，或在${exchange}中购买；获得后开放行囊与出发。`,
  };
}

/** Read actual engine deadlines without creating timers or changing saved progress. */
export function openingGuidance(core: NativeRuntime, now: number): OpeningGuidance {
  const game = core.State.game, stores = core.State.stores || {};
  const builder = game?.builder?.level ?? -1, fire = game?.fire?.value ?? 0, temperature = game?.temperature?.value ?? 0;
  const timers = core.Room.openingTimers || {};
  const speed = core.Engine.options.doubleTime ? .5 : 1;
  const builderDelay = (core.Room._BUILDER_STATE_DELAY ?? 30000) * speed;
  const gatherDelay = (core.Room._NEED_WOOD_DELAY ?? 15000) * speed;
  const warmDelay = (core.Room._ROOM_WARM_DELAY ?? 30000) * speed;
  const remaining = (timer: { dueAt: number }) => Math.max(0, timer.dueAt - now);
  const timed = (milliseconds: number, total: number, detail: string, approximate = false): UnlockView => ({
    label: milliseconds <= 0 ? '即将开启' : `${approximate ? '约 ' : ''}${countdown(milliseconds)} 后开启`,
    detail, progress: clampProgress(1 - milliseconds / total),
  });
  const view: OpeningGuidance = { firstIgnition: builder < 0 && fire === 0 && stores.wood === undefined && !core.Engine.GAME_OVER };
  if (core.Engine.GAME_OVER) return view;

  if (!hasLocation(core.Outside)) {
    view.gather = timers.gather ? timed(remaining(timers.gather), builderDelay + gatherDelay, '备用柴将尽，准备外出搜集')
      : builder === 0 && timers.builder ? timed(remaining(timers.builder) + gatherDelay, timers.builder.duration + gatherDelay, '火光引来来客，随后开放搜集')
      : { label: '先点燃炉火', detail: '点火后，搜集将逐步开放' };
  }

  if (builder < 3) {
    view.construction = { label: builder < 0 ? '先点燃炉火' : '保持炉火 · 等待恢复', detail: '让屋内升至温暖，来客恢复后可协助建设' };
    if (builder >= 0 && fire >= 3 && timers.builder && (temperature >= 3 || timers.warmth)) {
      const warmAt = temperature >= 3 ? 0 : remaining(timers.warmth!) + Math.max(0, 2 - temperature) * warmDelay;
      // Arrival is unconditional; the following two recovery checks require warmth.
      const nextCheck = remaining(timers.builder) + (builder === 0 ? builderDelay : 0);
      const firstWarmCheck = nextCheck + Math.max(0, Math.ceil((warmAt - nextCheck) / builderDelay)) * builderDelay;
      const readyAt = firstWarmCheck + (builder <= 1 ? builderDelay : 0);
      const total = Math.max(builderDelay * 4, warmDelay * 3);
      view.construction = timed(readyAt, total, '保持炉火；恢复后打开建设，搜集材料制作', true);
    } else if (builder >= 0 && fire < 3) {
      view.construction = { label: '请添柴，保持温暖', detail: '火力至少3档，屋内温暖后才能继续恢复' };
    }
  } else if (builder === 3) {
    view.construction = { label: '已恢复 · 点击查看', detail: '打开建设，让她开始协助；首个陷阱需要10废木材', progress: 1 };
  } else if (stores.wood !== undefined && Number(stores.wood) < 5 && !Object.values(game?.buildings || {}).some(count => count > 0)) {
    view.construction = { label: `搜集废木材 ${Math.max(0, Math.floor(stores.wood))}/5`, detail: '达到5份显示首个配方，建造陷阱需10份', progress: clampProgress(stores.wood / 5) };
  }

  if (!(Number(game?.buildings?.trap) > 0)) {
    view.traps = { label: builder < 3 ? '先解锁建设' : '先建造陷阱', detail: '在建设与制作中，用10份废木材建造第一个陷阱' };
  }
  if (!hasLocation(core.Path)) {
    view.exploration = explorationUnlock(core);
  }
  return view;
}
