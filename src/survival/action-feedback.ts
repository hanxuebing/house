import { inventoryIconPath } from './inventory-icons';
import { message, type Locale, type NativeRuntime, type NativeState } from '@district17/survival-engine';

export const ACTION_FEEDBACK_DURATION = 1200;
export const HARVEST_FEEDBACK_DURATION = 2400;
interface HarvestReward { key: string; amount: number }
const actionSelector = '#buildBtns > .button, #craftBtns > .button, #buyBtns > .button';
const count = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const quantity = (state: NativeState, item: string): number => count(state.stores?.[item]) + count(state.game?.buildings?.[item]);

interface Attempt {
  button: HTMLElement;
  state: NativeState;
  item: string;
  before: number;
  left: number;
  top: number;
  settled: boolean;
  confirmation?: number;
}
interface ActionFeedbackOptions {
  document?: Document;
  motion?: () => boolean;
  locale?: Locale;
}

/** Observe settled native actions without wrapping handlers or changing game state. */
export function installActionFeedback(core: NativeRuntime, {
  document: doc = globalThis.document,
  motion = () => true,
  locale = 'zh-Hans',
}: ActionFeedbackOptions = {}): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const attempts = new WeakMap<Event, Attempt>();
  const pending = new WeakMap<HTMLElement, Attempt>();
  const floats = new Map<HTMLElement, { timer: number; button: HTMLElement }>();
  const confirmations = new Set<number>();
  let disposed = false;

  const remove = (element: HTMLElement) => {
    view.clearTimeout(floats.get(element)?.timer);
    floats.delete(element);
    element.remove();
  };
  const clear = () => Array.from(floats.keys()).forEach(remove);
  const show = (attempt: Pick<Attempt, 'button' | 'left' | 'top'>, message: string, shortage = false, rewards?: HarvestReward[]) => {
    if (!attempt.button.isConnected || doc.hidden) return;
    const dialog = attempt.button.closest('dialog');
    if (dialog && !dialog.open) return;
    const element = doc.createElement('span');
    element.className = 'action-result-float';
    element.textContent = message;
    element.dataset.result = shortage ? 'shortage' : 'success';
    if (rewards) {
      element.classList.add('action-harvest-float');
      for (const reward of rewards) {
        const row = doc.createElement('span');
        row.className = 'action-harvest-item';
        row.dataset.resource = reward.key;
        const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        icon.setAttribute('viewBox', '0 0 24 24');
        icon.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', inventoryIconPath(reward.key));
        icon.append(path);
        const name = doc.createElement('span');
        name.textContent = core.translate(reward.key);
        const amount = doc.createElement('strong');
        amount.textContent = `+${reward.amount.toLocaleString('zh-CN')}`;
        row.append(icon, name, amount);
        element.append(row);
      }
    }
    if (shortage || rewards) { element.setAttribute('role', 'status'); }
    else element.setAttribute('aria-hidden', 'true');
    element.setAttribute('popover', 'manual');
    element.dataset.motion = String(motion());
    const edge = rewards ? Math.min(140, view.innerWidth / 2) : 16;
    element.style.left = `${Math.max(edge, Math.min(attempt.left, view.innerWidth - edge))}px`;
    element.style.top = `${Math.max(4, attempt.top - (rewards ? rewards.length * 26 + 20 : 22))}px`;
    const duration = rewards ? HARVEST_FEEDBACK_DURATION : ACTION_FEEDBACK_DURATION;
    element.style.setProperty('--action-result-duration', `${duration}ms`);
    (dialog ?? doc.body).append(element);
    if (typeof element.showPopover === 'function') element.showPopover();
    floats.set(element, { timer: view.setTimeout(() => remove(element), duration), button: attempt.button });
  };
  const settle = (attempt: Attempt) => {
    if (attempt.settled) return;
    attempt.settled = true;
    if (attempt.confirmation !== undefined) {
      view.clearTimeout(attempt.confirmation);
      confirmations.delete(attempt.confirmation);
    }
    if (pending.get(attempt.button) === attempt) pending.delete(attempt.button);
    if (disposed || core.State !== attempt.state) return;
    const gained = quantity(core.State, attempt.item) - attempt.before;
    if (gained > 0) show(attempt, `+${gained}`);
  };
  const capture = (event: Event) => {
    const source = event.target;
    if (!source || !('closest' in source) || typeof source.closest !== 'function') return;
    const button = source.closest(actionSelector) as HTMLElement | null;
    const item = button?.getAttribute('buildThing');
    if (!button || !item) return;
    // Finish a stopped-propagation click before a second synchronous click starts.
    const previous = pending.get(button);
    if (previous) settle(previous);
    const bounds = button.getBoundingClientRect();
    const attempt: Attempt = { button, state: core.State, item, before: quantity(core.State, item),
      left: bounds.left + bounds.width / 2, top: bounds.top, settled: false };
    attempts.set(event, attempt);
    pending.set(button, attempt);
    // Trusted pointer events may run microtasks between capture and the native
    // handler. Use the next task as a fallback when propagation is stopped.
    attempt.confirmation = view.setTimeout(() => settle(attempt), 0);
    confirmations.add(attempt.confirmation);
  };
  const harvest = (event: Event) => {
    const detail = (event as CustomEvent<{ action: string; rewards: Record<string, number> }>).detail;
    if (disposed || !detail || !['gather', 'traps'].includes(detail.action)) return;
    const button = doc.getElementById(`field-${detail.action}`) ?? doc.getElementById(detail.action === 'gather' ? 'gatherButton' : 'trapsButton');
    if (!button) return;
    const rewards = Object.entries(detail.rewards || {}).flatMap(([key, amount]) =>
      typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? [{ key, amount }] : []);
    if (!rewards.length) return;
    for (const [element, feedback] of floats) {
      if (feedback.button === button && element.classList.contains('action-harvest-float')) remove(element);
    }
    const bounds = button.getBoundingClientRect();
    show({ button, left: bounds.left + bounds.width / 2, top: bounds.top }, '', false, rewards);
  };
  const shortage = (event: Event) => {
    const button = event.target as HTMLElement | null;
    if (!button?.matches('.button') || disposed) return;
    // Repeated failed clicks refresh one message rather than stacking text.
    for (const [element, feedback] of floats) {
      if (feedback.button === button && element.dataset.result === 'shortage') remove(element);
    }
    const bounds = button.getBoundingClientRect();
    show({ button, left: bounds.left + bounds.width / 2, top: bounds.top }, message(locale, 'ui.action.status.shortage'), true);
  };
  const pickup = (event: Event) => {
    const button = event.target as HTMLElement | null;
    if (!button?.matches('.lootTake') || disposed) return;
    const bounds = button.getBoundingClientRect();
    show({ button, left: bounds.left + bounds.width / 2, top: bounds.top }, '+1');
  };
  const bubble = (event: Event) => {
    const attempt = attempts.get(event);
    if (attempt) settle(attempt);
  };
  const close = (event: Event) => {
    for (const element of floats.keys()) if (element.parentElement === event.target) remove(element);
  };
  const scroll = (event: Event) => {
    const target = event.target;
    if (target === doc) { clear(); return; }
    if (!target || !('contains' in target) || typeof target.contains !== 'function') return;
    for (const [element, feedback] of floats) if (target.contains(feedback.button)) remove(element);
  };
  const visibility = () => { if (doc.hidden) clear(); };
  doc.addEventListener('survival:harvest', harvest);
  doc.addEventListener('survival:action-shortage', shortage, true);
  doc.addEventListener('survival:loot-pickup', pickup, true);
  doc.addEventListener('click', capture, true);
  doc.addEventListener('click', bubble);
  doc.addEventListener('close', close, true);
  doc.addEventListener('scroll', scroll, true);
  doc.addEventListener('visibilitychange', visibility);
  view.addEventListener('resize', clear);

  return () => {
    disposed = true;
    doc.removeEventListener('survival:harvest', harvest);
    doc.removeEventListener('survival:action-shortage', shortage, true);
    doc.removeEventListener('survival:loot-pickup', pickup, true);
    doc.removeEventListener('click', capture, true);
    doc.removeEventListener('click', bubble);
    doc.removeEventListener('close', close, true);
    doc.removeEventListener('scroll', scroll, true);
    doc.removeEventListener('visibilitychange', visibility);
    view.removeEventListener('resize', clear);
    confirmations.forEach(timer => view.clearTimeout(timer));
    confirmations.clear();
    clear();
  };
}
