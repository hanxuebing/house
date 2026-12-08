import { message, type Locale, type NativeRuntime, type NativeLocation } from '@district17/survival-engine';
import type { ActionView, QuickActionId } from './ui/types';

export const clampProgress = (value: number): number => Math.max(0, Math.min(1, value));

export function hasLocation(module: NativeLocation): boolean {
  return !!(module.tab && module.panel);
}

export function nativeRequired(core: NativeRuntime): boolean {
  if (core.Engine.GAME_OVER) return false;
  return nativeAway(core);
}

export function nativeAway(core: NativeRuntime): boolean {
  return core.Engine.activeModule === core.World || core.Engine.activeModule === core.Space;
}

export function fireControlId(core: NativeRuntime): string {
  return Number(core.State.game?.fire?.value) > 0 ? 'stokeButton' : 'lightButton';
}

export function usesStarterFuel(core: NativeRuntime): boolean {
  return core.$SM.get('stores.wood') === undefined;
}

export function controlNode(doc: Document, id: QuickActionId, core: NativeRuntime): HTMLElement | null {
  return doc.getElementById(id === 'fire' ? fireControlId(core) : id === 'gather' ? 'gatherButton' : 'trapsButton');
}

export function actionView(node: HTMLElement | null, core: NativeRuntime, jquery: JQueryStatic, label: string, blocked: boolean, locale: Locale = 'zh-Hans'): ActionView {
  const unlocked = !!node && !node.hidden && node.style.display !== 'none';
  const target = node ? jquery(node) : undefined;
  const remaining = node ? Number(core.$SM.get('cooldown.' + node.id, true)) || 0 : 0;
  const cooldown = Number(target?.data('cooldown')) || 0;
  const cooling = unlocked && (target?.data('onCooldown') === true || remaining > 0);
  const locked = unlocked && (target?.data('disabled') === true || node.classList.contains('disabled'));
  const width = node?.querySelector<HTMLElement>('div.cooldown')?.style.width || '';
  const progress = !unlocked ? 0 : /^\s*[\d.]+%\s*$/.test(width)
    ? clampProgress(parseFloat(width) / 100) : cooldown > 0 ? clampProgress(remaining / cooldown) : 0;
  const cost = nativeCosts(node, core, locale);
  const enabled = unlocked && !cooling && !locked;
  const statusId = !unlocked ? 'locked' : blocked ? 'busy' : cooling ? 'cooling' : cost.shortage ? 'shortage'
    : enabled ? 'ready' : 'unavailable';
  const state = statusId === 'ready'
    ? cost.label || message(locale, node?.id === 'trapsButton' ? 'ui.action.status.trapsReady' : 'ui.action.status.ready')
    : message(locale, `ui.action.status.${statusId}`);
  return {
    label, disabled: blocked || !enabled || cost.shortage, progress, cooling, title: cost.label,
    state, statusId,
  };
}

export function nativeCosts(node: HTMLElement | null, core: NativeRuntime, locale: Locale = 'zh-Hans'): { label: string; shortage: boolean } {
  if (!node) return { label: '', shortage: false };
  const stores = core.State.stores || {};
  if (['lightButton', 'stokeButton'].includes(node.id) && usesStarterFuel(core)) {
    return { label: message(locale, 'ui.action.starterFuel'), shortage: false };
  }
  const labels = [...node.querySelectorAll<HTMLElement>('.tooltip .row_key')];
  const values = [...node.querySelectorAll<HTMLElement>('.tooltip .row_val')];
  let shortage = false;
  const caption: string[] = [];
  labels.forEach((element, index) => {
    const label = element.textContent?.trim() || '', cost = Number(values[index]?.textContent);
    if (!Number.isFinite(cost) || cost < 0) return;
    caption.push(label + ' ' + cost);
    const key = element.dataset.resourceKey ?? Object.keys(stores).find(candidate => core.translate(candidate) === label);
    if (key !== undefined && Number.isFinite(Number(stores[key])) && Number(stores[key]) < cost) shortage = true;
  });
  return { label: caption.join(' / '), shortage };
}

export function dispatchNative(node: HTMLElement | null, core: NativeRuntime, jquery: JQueryStatic, travel: (() => void) | undefined, activation?: Event): boolean {
  if (!node || actionView(node, core, jquery, '', !!core.Events.activeEvent() || nativeAway(core)).disabled) return false;
  if (travel) {
    travel();
    if (actionView(node, core, jquery, '', !!core.Events.activeEvent() || nativeAway(core)).disabled) return false;
  }
  jquery(node).trigger('click', activation ? [activation] : undefined);
  return true;
}
