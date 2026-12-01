/**
 * iOS Safari can dispatch a burst of resize events while a pinch gesture is
 * being interpreted as page zoom. The game is already a fixed design surface,
 * so letting those transient values reach the renderers only causes needless
 * canvas reallocations (and can exhaust WebGL memory on iPhone).
 */
export function viewportScale(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 1;
  return Math.min(width / 1600, height / 900);
}

export function viewportIsZoomed(viewport?: VisualViewport | null): boolean {
  return !!viewport && Number.isFinite(viewport.scale) && viewport.scale > 1.01;
}

/** Prevent Safari page zoom from competing with the game's fixed viewport. */
export function installMobileViewportGuard(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};

  const preventGesture = (event: Event) => event.preventDefault();
  const preventMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  };
  const options: AddEventListenerOptions = { passive: false };
  doc.addEventListener('gesturestart', preventGesture, options);
  doc.addEventListener('gesturechange', preventGesture, options);
  doc.addEventListener('gestureend', preventGesture, options);
  doc.addEventListener('touchmove', preventMultiTouch, options);

  return () => {
    doc.removeEventListener('gesturestart', preventGesture, options);
    doc.removeEventListener('gesturechange', preventGesture, options);
    doc.removeEventListener('gestureend', preventGesture, options);
    doc.removeEventListener('touchmove', preventMultiTouch, options);
  };
}
