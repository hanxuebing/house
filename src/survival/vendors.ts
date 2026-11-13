type VendorWindow = Window & { jQuery?: JQueryStatic };

/** Only third-party jQuery plugins retain classic-script loading. Game code is ESM. */
export async function loadNativeVendors(signal: AbortSignal, win: Window = window): Promise<JQueryStatic> {
  const host = win as VendorWindow;
  const sources = ['jquery.min.js', 'jquery.color-2.1.2.min.js', 'jquery.event.move.js', 'jquery.event.swipe.js'];
  // Ordered classic scripts with async=false can download in parallel.
  await Promise.all(sources.map(source =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) { reject(signal.reason); return; }
      const script = win.document.createElement('script');
      script.src = '/survival/lib/' + source; script.async = false;
      const finish = (error?: unknown) => {
        script.onload = script.onerror = null;
        signal.removeEventListener('abort', abort);
        if (error) { script.remove(); reject(error); } else resolve();
      };
      const abort = () => finish(signal.reason || new DOMException('Aborted', 'AbortError'));
      script.onload = () => finish(); script.onerror = () => finish(new Error('Vendor failed to load: ' + source));
      signal.addEventListener('abort', abort, { once: true }); win.document.head.append(script);
    })
  ));
  if (!host.jQuery) throw new Error('Native DOM vendor is unavailable.');
  return host.jQuery;
}
