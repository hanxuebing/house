/**
 * Prevent browser pinch-zoom gestures on iOS WebKit (Safari & iOS Chrome WKWebView),
 * which ignores `user-scalable=no` in the viewport meta tag.
 *
 * Single-finger scrolling and taps remain untouched so scrollable dialogs, logs,
 * and menus keep working normally.
 */
export function installViewportZoomGuard(doc: Document = document): () => void {
  const preventGesture = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  const preventMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1 && event.cancelable) {
      event.preventDefault();
    }
  };
  const active: AddEventListenerOptions = { passive: false };

  doc.addEventListener('gesturestart', preventGesture, active);
  doc.addEventListener('gesturechange', preventGesture, active);
  doc.addEventListener('gestureend', preventGesture, active);
  doc.addEventListener('touchstart', preventMultiTouch, active);
  doc.addEventListener('touchmove', preventMultiTouch, active);

  return () => {
    doc.removeEventListener('gesturestart', preventGesture, active);
    doc.removeEventListener('gesturechange', preventGesture, active);
    doc.removeEventListener('gestureend', preventGesture, active);
    doc.removeEventListener('touchstart', preventMultiTouch, active);
    doc.removeEventListener('touchmove', preventMultiTouch, active);
  };
}
