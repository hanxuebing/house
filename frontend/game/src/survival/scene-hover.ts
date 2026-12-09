/** DOM-only bridge between Phaser object hover and the scene's floating caption. */
export type HoverCallback = (text: string) => void;
export interface SceneHoverController {
  show(text: string): void;
  hide(): void;
  destroy(): void;
}

const controllers = new WeakMap<HTMLElement, SceneHoverController>();

export const defaultHover: HoverCallback = text => {
  const tooltip = globalThis.document?.getElementById('resident-hover');
  if (!tooltip) return;
  const controller = controllers.get(tooltip);
  if (controller) { controller.show(text); return; }
  tooltip.textContent = text;
  tooltip.hidden = !text;
};

/** Follow the pointer in CSS pixels, independently of the game's FIT camera.
 * The element lives above the canvas so the fire/CRT never rasterizes its prose. */
export function installSceneHover(host: HTMLElement, tooltip: HTMLElement): SceneHoverController {
  const doc = host.ownerDocument, view = doc.defaultView;
  let pointer: { x: number; y: number } | null = null;
  let disposed = false;
  const hide = () => {
    tooltip.hidden = true;
    tooltip.textContent = '';
  };
  const place = () => {
    if (!pointer || tooltip.hidden) return;
    const margin = 12, gap = 16;
    const width = view?.innerWidth || doc.documentElement.clientWidth;
    const height = view?.innerHeight || doc.documentElement.clientHeight;
    const bounds = tooltip.getBoundingClientRect();
    let x = pointer.x + gap, y = pointer.y - bounds.height - gap;
    if (x + bounds.width > width - margin) x = pointer.x - bounds.width - gap;
    if (y < margin) y = pointer.y + gap;
    x = Math.max(margin, Math.min(x, width - bounds.width - margin));
    y = Math.max(margin, Math.min(y, height - bounds.height - margin));
    tooltip.style.left = Math.round(x) + 'px';
    tooltip.style.top = Math.round(y) + 'px';
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch') { pointer = null; hide(); return; }
    pointer = { x: event.clientX, y: event.clientY };
    if (tooltip.textContent && !host.closest('[inert], [aria-hidden="true"]')) tooltip.hidden = false;
    place();
  };
  const leave = () => { pointer = null; hide(); };
  const press = (event: PointerEvent) => { if (event.pointerType === 'touch') leave(); };
  const visibility = () => { if (doc.hidden) leave(); };
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
  const controller: SceneHoverController = {
    show(text) {
      if (disposed) return;
      const content = text.trim();
      if (!content || host.closest('[inert], [aria-hidden="true"]')) { hide(); return; }
      tooltip.textContent = content;
      tooltip.hidden = !pointer;
      place();
    },
    hide,
    destroy() {
      if (disposed) return;
      disposed = true;
      leave();
      controllers.delete(tooltip);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerenter', move);
      host.removeEventListener('pointerleave', leave);
      host.removeEventListener('pointercancel', leave);
      host.removeEventListener('pointerdown', press);
      view?.removeEventListener('blur', leave);
      view?.removeEventListener('resize', leave);
      view?.removeEventListener('scroll', leave, true);
      doc.removeEventListener('visibilitychange', visibility);
      doc.removeEventListener('keydown', key);
    },
  };
  hide();
  controllers.set(tooltip, controller);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerenter', move);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('pointercancel', leave);
  host.addEventListener('pointerdown', press);
  view?.addEventListener('blur', leave);
  view?.addEventListener('resize', leave);
  view?.addEventListener('scroll', leave, true);
  doc.addEventListener('visibilitychange', visibility);
  doc.addEventListener('keydown', key);
  return controller;
}
