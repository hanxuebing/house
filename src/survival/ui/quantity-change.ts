export function formatQuantityChange(delta: number): string {
  return `${delta > 0 ? '+' : '-'}${Math.abs(delta).toLocaleString('zh-CN')}`;
}

export function showQuantityChange(anchor: HTMLElement, delta: number, duration?: number): (() => void) | undefined {
  const doc = anchor.ownerDocument, view = doc.defaultView;
  const bounds = anchor.getBoundingClientRect();
  if (!view || !bounds.width || !bounds.height) return;

  const change = doc.createElement('span');
  change.className = 'quantity-change';
  change.dataset.direction = delta > 0 ? 'increase' : 'decrease';
  change.textContent = formatQuantityChange(delta);
  change.setAttribute('aria-hidden', 'true');
  change.setAttribute('popover', 'manual');
  change.style.left = `${bounds.right}px`;
  change.style.top = `${Math.max(20, bounds.top - 3)}px`;
  doc.body.append(change);
  if (typeof change.showPopover === 'function') change.showPopover();

  const hide = () => {
    if (timer !== undefined) view.clearTimeout(timer);
    change.remove();
    doc.removeEventListener('scroll', hide, true);
    view.removeEventListener('resize', hide);
    doc.removeEventListener('visibilitychange', hideWhenHidden);
  };
  const hideWhenHidden = () => { if (doc.hidden) hide(); };
  const timer = duration === undefined ? undefined : view.setTimeout(hide, duration);
  doc.addEventListener('scroll', hide, { capture: true, passive: true });
  view.addEventListener('resize', hide);
  doc.addEventListener('visibilitychange', hideWhenHidden);
  return hide;
}
