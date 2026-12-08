import type { ButtonHelp, ButtonHelpResolver } from './types';
import { HELP_TARGET_SELECTOR } from './types';

export interface HintPlacement {
  left: number;
  top: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'below' | 'above' | 'right';
}
export interface ButtonHintView extends HintPlacement {
  id: string;
  help: ButtonHelp;
  portal: HTMLElement;
  mode: 'floating' | 'combat';
}
interface Rect { left: number; right: number; top: number; bottom: number }
interface Size { width: number; height: number }

/** Viewport coordinates; the popup flips above when there is more room there. */
export function placeButtonHint(anchor: Rect, popup: Size, viewport: Size): HintPlacement {
  const margin = Math.min(10, viewport.width / 2, viewport.height / 2), gap = 8;
  const maxWidth = Math.max(0, Math.min(310, viewport.width - margin * 2));
  const maxHeight = Math.max(0, viewport.height - margin * 2);
  const width = Math.min(popup.width || 320, maxWidth), height = Math.min(popup.height || 96, maxHeight);
  const below = viewport.height - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const placement = below >= height || below >= above ? 'below' : 'above';
  return {
    left: Math.max(margin, Math.min(anchor.left, viewport.width - width - margin)),
    top: Math.max(margin, Math.min(placement === 'below' ? anchor.bottom + gap : anchor.top - height - gap, viewport.height - height - margin)),
    maxWidth, maxHeight, placement,
  };
}

interface ManagedTarget {
  element: HTMLElement;
  title: string | null;
  marker: string | null;
  describedBy: string | null;
  describedWithHint: string | null;
}
export interface ButtonHintOverlay {
  setPopupElement(element: HTMLElement | null): void;
  dismiss(): void;
  dispose(): void;
}
export interface ButtonHintOptions {
  resolve: ButtonHelpResolver;
  onChange(view: ButtonHintView | null): void;
  document?: Document;
  window?: Window & Pick<typeof globalThis, 'HTMLElement' | 'Node' | 'MutationObserver'> & { ResizeObserver?: typeof ResizeObserver };
  delay?: number;
}
let sequence = 0;

/** Event delegation also handles controls generated later by the native engine. */
export function installButtonHints({
  resolve, onChange, document: doc = globalThis.document, window: win = globalThis.window, delay = 250,
}: ButtonHintOptions): ButtonHintOverlay {
  const id = 'game-button-hint-' + (++sequence);
  let candidate: ManagedTarget | null = null, view: ButtonHintView | null = null, popup: HTMLElement | null = null;
  let hovered: HTMLElement | null = null, focused: HTMLElement | null = null;
  let awaitingInteraction = false;
  let pending: ReturnType<typeof setTimeout> | undefined, polling: ReturnType<typeof setInterval> | undefined;
  let sceneObserver: MutationObserver | undefined;
  let observer: MutationObserver | undefined, resize: ResizeObserver | undefined, disposed = false;
  const removers: Array<() => void> = [];
  const listen = (target: EventTarget, type: string, callback: EventListener, capture = false) => {
    target.addEventListener(type, callback, { capture, passive: true });
    removers.push(() => target.removeEventListener(type, callback, capture));
  };
  const viewport = (): Size => ({ width: win.innerWidth, height: win.innerHeight });
  const readHelp = (managed: ManagedTarget): ButtonHelp | null => {
    try { return resolve(managed.element, managed.title ?? undefined); } catch { return null; }
  };
  const eligible = (target: HTMLElement): boolean => {
    if (doc.hidden) return false;
    if (!target.isConnected || target.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const dialog = target.closest('dialog');
    if (dialog && !dialog.open) return false;
    if (!dialog && doc.querySelector('dialog[open]')) return false;
    const rect = target.getBoundingClientRect();
    const style = win.getComputedStyle(target);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  const locate = (source: EventTarget | null): HTMLElement | null => {
    if (!source || !('closest' in source) || typeof source.closest !== 'function') return null;
    if (source.closest('#terminal-system, #terminal-system-toggle, .menuBtn, .chapter-record, .resident-proposal-options > summary')) return null;
    const input = source.closest('input, textarea');
    if (input && !input.matches('input[type="checkbox"], input[type="range"]')) return null;
    const element = source.closest(HELP_TARGET_SELECTOR);
    if (source.closest('#dropMenu') && !element?.matches('[data-inventory-hint]')) return null;
    return element && element instanceof win.HTMLElement ? element : null;
  };
  const restoreDescription = (managed: ManagedTarget): void => {
    const target = managed.element;
    // Preserve external ARIA references added while the hint was visible.
    const current = target.getAttribute('aria-describedby');
    if (managed.describedWithHint !== null && current === managed.describedWithHint) {
      if (managed.describedBy === null) target.removeAttribute('aria-describedby');
      else target.setAttribute('aria-describedby', managed.describedBy);
    } else if (current?.split(/\s+/).includes(id)) {
      const retained = current.split(/\s+/).filter(value => value && value !== id).join(' ');
      if (retained) target.setAttribute('aria-describedby', retained);
      else if (managed.describedBy === '') target.setAttribute('aria-describedby', '');
      else target.removeAttribute('aria-describedby');
    }
    managed.describedWithHint = null;
    managed.describedBy = target.getAttribute('aria-describedby');
  };
  const restore = (managed: ManagedTarget): void => {
    const target = managed.element;
    restoreDescription(managed);
    if (!target.hasAttribute('title') && managed.title !== null) target.setAttribute('title', managed.title);
    if (target.getAttribute('data-game-hint-managed') === 'true') {
      if (managed.marker === null) target.removeAttribute('data-game-hint-managed');
      else target.setAttribute('data-game-hint-managed', managed.marker);
    }
  };
  const combatDock = (target: HTMLElement): HTMLElement | null => {
    const dialog = target.closest('#native-event-dialog[open]');
    return dialog?.querySelector('.eventPanel #fight')
      ? dialog.querySelector<HTMLElement>('#native-event-hint') : null;
  };
  const createView = (target: HTMLElement, help: ButtonHelp, size: Size): ButtonHintView => {
    const dock = combatDock(target);
    const dialog = target.closest<HTMLElement>('dialog[open]');
    if (!dock && dialog && target.closest('#workers .workerRow')) {
      const bounds = dialog.getBoundingClientRect(), anchor = target.getBoundingClientRect();
      if (bounds.width > 20 && bounds.height > 20) {
        const maxWidth = Math.min(310, bounds.width - 20, win.innerWidth - 20);
        const height = Math.min(size.height || 96, bounds.height - 20);
        const width = Math.min(size.width || 310, maxWidth);
        if (bounds.right - anchor.right - 18 >= width) {
          return { id, help, portal: dialog, mode: 'floating', placement: 'right',
            left: anchor.right + 8, top: Math.max(bounds.top + 10, Math.min(anchor.top, bounds.bottom - height - 10)),
            maxWidth, maxHeight: bounds.height - 20 };
        }
        const placed = placeButtonHint({ left: anchor.left - bounds.left, right: anchor.right - bounds.left, top: anchor.top - bounds.top, bottom: anchor.bottom - bounds.top }, size, { width: bounds.width, height: bounds.height });
        return { id, help, portal: dialog, mode: 'floating', ...placed, left: placed.left + bounds.left, top: placed.top + bounds.top };
      }
    }
    return dock ? { id, help, portal: dock, mode: 'combat', left: 0, top: 0, maxWidth: 0, maxHeight: 0, placement: 'below' }
      : { id, help, portal: target.closest<HTMLElement>('#dropMenu') ?? dialog ?? doc.body, mode: 'floating', ...placeButtonHint(target.getBoundingClientRect(), size, viewport()) };
  };
  const insideDock = (source: EventTarget | null): boolean =>
    !!source && source instanceof win.Node && view?.mode === 'combat' && view.portal.contains(source);
  const publish = (next: ButtonHintView): void => {
    if (JSON.stringify(view?.help) === JSON.stringify(next.help) && view?.portal === next.portal && view?.mode === next.mode &&
      view?.left === next.left && view?.top === next.top && view?.placement === next.placement &&
      view?.maxWidth === next.maxWidth && view?.maxHeight === next.maxHeight) return;
    view = next; onChange(next);
  };
  function conceal(): void {
    clearTimeout(pending); clearInterval(polling); pending = undefined; polling = undefined;
    resize?.disconnect(); resize = undefined; popup = null;
    if (candidate) restoreDescription(candidate);
    if (view) { view = null; onChange(null); }
  }
  function dismiss(): void {
    conceal();
    observer?.disconnect(); observer = undefined;
    sceneObserver?.disconnect(); sceneObserver = undefined;
    const prior = candidate; candidate = null;
    if (prior) restore(prior);
  }
  function refresh(): void {
    const managed = candidate;
    if (!managed || disposed) return;
    if (!eligible(managed.element)) { dismiss(); return; }
    // Vue/native code may update the original title as costs change.
    const changedTitle = managed.element.getAttribute('title');
    if (changedTitle !== null) { managed.title = changedTitle; managed.element.removeAttribute('title'); }
    if (!view) return;
    const help = readHelp(managed);
    if (!help) { dismiss(); return; }
    const bounds = popup?.getBoundingClientRect();
    const width = bounds?.width || Math.min(320, win.innerWidth - 20);
    const height = bounds?.height || 96;
    publish(createView(managed.element, help, { width, height }));
  }
  function show(): void {
    pending = undefined;
    if (!candidate || disposed || !eligible(candidate.element)) { dismiss(); return; }
    const latestTitle = candidate.element.getAttribute('title');
    if (latestTitle !== null) { candidate.title = latestTitle; candidate.element.removeAttribute('title'); }
    const help = readHelp(candidate);
    if (!help) { dismiss(); return; }
    const target = candidate.element;
    const oldReferences = (candidate.describedBy ?? '').trim();
    candidate.describedWithHint = oldReferences ? oldReferences + ' ' + id : id;
    target.setAttribute('aria-describedby', candidate.describedWithHint);
    publish(createView(target, help, { width: 320, height: 96 }));
    polling = setInterval(refresh, 200);
  }
  const begin = (target: HTMLElement | null, immediate: boolean): void => {
    if (awaitingInteraction) return;
    // Pointer moves within one control must not force layout on every event.
    if (target && candidate?.element === target) {
      if (immediate && !view) { clearTimeout(pending); show(); }
      return;
    }
    if (!target || !eligible(target)) { dismiss(); return; }
    dismiss();
    const managed: ManagedTarget = {
      element: target, title: target.getAttribute('title'), marker: target.getAttribute('data-game-hint-managed'),
      describedBy: target.getAttribute('aria-describedby'), describedWithHint: null,
    };
    if (!readHelp(managed)) return;
    candidate = managed;
    target.removeAttribute('title'); target.setAttribute('data-game-hint-managed', 'true');
    // Keep native popups suppressed for this entire interaction, including the
    // delay and the time after clicking. Only visible hints need refresh polling.
    observer = new win.MutationObserver(() => refresh());
    observer.observe(target, { attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'title', 'hidden'], childList: true, characterData: true, subtree: true });
    if (combatDock(target)) {
      sceneObserver = new win.MutationObserver(() => { if (!target.isConnected) dismiss(); });
      const host = target.closest('#native-event-host');
      if (host) sceneObserver.observe(host, { childList: true, subtree: true });
    }
    if (immediate) show(); else pending = setTimeout(show, delay);
  };
  const pointer = (event: Event) => {
    if (doc.hidden || (awaitingInteraction && event.type !== 'pointermove')) return;
    awaitingInteraction = false;
    if (insideDock(event.target)) return;
    const mouse = event as PointerEvent;
    let target = locate(event.target);
    if (!target && typeof doc.elementFromPoint === 'function') {
      target = locate(doc.elementFromPoint(mouse.clientX, mouse.clientY));
    }
    hovered = target;
    begin(target, !!target && !!combatDock(target));
  };
  const releaseIfOutside = () => {
    if (candidate && (candidate.element === hovered || candidate.element === focused)) return;
    dismiss();
  };
  listen(doc, 'pointerover', pointer, true);
  listen(doc, 'pointermove', pointer, true);
  listen(doc, 'pointerout', event => {
    if (insideDock((event as PointerEvent).relatedTarget)) return;
    hovered = locate((event as PointerEvent).relatedTarget);
    if (candidate && candidate.element !== hovered) dismiss();
  }, true);
  listen(doc, 'focusin', event => { focused = locate(event.target); begin(focused, true); }, true);
  listen(doc, 'focusout', event => {
    focused = locate((event as FocusEvent).relatedTarget);
    // A click can disable/blur a cooling button while the pointer stays on it.
    releaseIfOutside();
  }, true);
  // Clicking keeps the hovered hint visible; mutations refresh its costs/state.
  // Moving away, closing a dialog or removing the target still dismisses it.
  listen(doc, 'pointerdown', () => { if (!doc.hidden) awaitingInteraction = false; }, true);
  listen(doc, 'keydown', event => {
    if (doc.hidden) return;
    awaitingInteraction = false;
    if ((event as KeyboardEvent).key === 'Escape') dismiss();
  }, true);
  listen(doc, 'scroll', event => { if (!insideDock(event.target)) dismiss(); }, true);
  listen(win, 'resize', () => refresh());
  // Browsers restore focus (and may emit pointerover) when returning to a tab.
  // Resume help only after fresh pointer or keyboard input, keeping focus intact.
  const suspend = () => {
    awaitingInteraction = true;
    hovered = null; focused = null;
    dismiss();
  };
  listen(win, 'blur', suspend);
  listen(doc, 'visibilitychange', () => { if (doc.hidden) suspend(); });
  // Closing a top-layer dialog hides its tooltip even if no pointer event follows.
  listen(doc, 'close', () => { if (view && candidate?.element.closest('dialog')?.open === false) dismiss(); }, true);
  return {
    dismiss,
    setPopupElement(element) {
      if (popup !== element) { resize?.disconnect(); resize = undefined; popup = element; }
      if (element && view) {
        if (!resize && typeof win.ResizeObserver === 'function') {
          const popupResize = new win.ResizeObserver(() => refresh());
          resize = popupResize; popupResize.observe(element);
        }
        refresh();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true; dismiss(); for (const remove of removers.splice(0)) remove();
    },
  };
}
