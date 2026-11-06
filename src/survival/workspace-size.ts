import type { NativeRuntime } from '@district17/survival-engine';

const quickActions = new Set(['lightButton', 'stokeButton', 'gatherButton', 'trapsButton']);

/** Use layout coordinates so the dialog's entry transform and current scroll do not affect sizing. */
function layoutTop(element: HTMLElement, dialog: HTMLElement): number | null {
  let top = 0;
  let current: HTMLElement | null = element;
  while (current && current !== dialog) {
    top += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return current === dialog ? top : null;
}

function layoutBottom(element: HTMLElement | null, dialog: HTMLElement): number {
  if (!element?.offsetHeight) return 0;
  const top = layoutTop(element, dialog);
  return top === null ? 0 : top + element.offsetHeight;
}

/** Fit the visible native tab around its controls without resizing the engine's slider. */
export function installWorkspaceSize(core: NativeRuntime): () => void {
  const dialog = document.getElementById('native-workspace-body');
  const scroll = dialog?.querySelector<HTMLElement>('.workspace-scroll');
  const card = scroll?.querySelector<HTMLElement>('.legacy-card');
  const view = dialog?.ownerDocument.defaultView;
  if (!dialog || !scroll || !card || !view) return () => {};

  let pending = 0;
  let lastHeight = '';
  let lastCardHeight = '';
  const measure = () => {
    pending = 0;
    const active = core.Engine.activeModule;
    const panel = active?.panel?.[0];
    if (!panel || !scroll.contains(panel) || active === core.World || active === core.Space) {
      dialog.removeAttribute('data-workspace-compact');
      return;
    }

    dialog.setAttribute('data-workspace-compact', '');
    const get = (selector: string) => scroll.querySelector<HTMLElement>(selector);
    let bottom = Math.max(layoutBottom(get('#header'), dialog), layoutBottom(get('.workspace-empty'), dialog));
    for (const child of Array.from(panel.children)) {
      if (!(child instanceof HTMLElement) || child.id === 'storesContainer' || quickActions.has(child.id)) continue;
      bottom = Math.max(bottom, layoutBottom(child, dialog));
    }
    // The native inventory lives under Room and slides into the active tab.
    bottom = Math.max(bottom, layoutBottom(get('#stores'), dialog));
    if (active === core.Room || active === core.Path || active === core.Fabricator) {
      bottom = Math.max(bottom, layoutBottom(get('#weapons'), dialog));
    }
    const height = `${Math.max(144, bottom + 18)}px`;
    if (lastHeight !== height) {
      dialog.style.setProperty('--workspace-fit-height', height);
      lastHeight = height;
    }
    const cardTop = layoutTop(card, dialog);
    const cardHeight = cardTop === null ? '706px' : `${Math.max(1, bottom - cardTop + 8)}px`;
    if (lastCardHeight !== cardHeight) {
      dialog.style.setProperty('--workspace-fit-card', cardHeight);
      lastCardHeight = cardHeight;
    }
  };

  const schedule = () => {
    if (!pending) pending = view.requestAnimationFrame(measure);
  };
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      if (record.target === dialog) return record.attributeName === 'open' || record.attributeName === 'data-required';
      if (!scroll.contains(record.target)) return false;
      if (record.type === 'childList' || record.attributeName === 'hidden') return true;
      if (!(record.target instanceof HTMLElement)) return false;
      // The vertical inventory offset can finish after a tab's selection changes.
      return record.target.id === 'outerSlider' || record.target.id === 'storesContainer' || record.target.classList.contains('headerButton');
    })) schedule();
  });
  observer.observe(dialog, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-required', 'style', 'class', 'hidden'] });
  view.addEventListener('resize', schedule);
  measure();

  return () => {
    observer.disconnect();
    view.removeEventListener('resize', schedule);
    if (pending) view.cancelAnimationFrame(pending);
    dialog.removeAttribute('data-workspace-compact');
    dialog.style.removeProperty('--workspace-fit-height');
    dialog.style.removeProperty('--workspace-fit-card');
  };
}
