export async function startAssetCache(): Promise<void> {
  if (!window.isSecureContext || !navigator.serviceWorker || !window.indexedDB) return;
  const release = document.querySelector<HTMLMetaElement>('meta[name="asset-cache-release"]')?.content;
  if (!release) return;
  const workers = navigator.serviceWorker;
  const script = new URL('/asset-cache-worker.js', location.origin);
  script.searchParams.set('v', release);
  const registration = workers.register(script.href, { updateViaCache: 'none' }).catch(() => {});
  const isCurrent = () => workers.controller?.scriptURL === script.href;
  if (isCurrent()) return;

  // A first visit gives the worker a brief head start without blocking on it.
  let timer: number | undefined;
  let claim!: () => void;
  const claimed = new Promise<void>(resolve => { claim = resolve; });
  const onControllerChange = () => { if (isCurrent()) claim(); };
  workers.addEventListener('controllerchange', onControllerChange);
  try {
    if (!isCurrent()) {
      await Promise.race([
        claimed,
        registration.then(result => { if (!result) claim(); return claimed; }),
        new Promise<void>(resolve => { timer = window.setTimeout(resolve, workers.controller ? 3000 : 800); }),
      ]);
    }
  } finally {
    window.clearTimeout(timer);
    workers.removeEventListener('controllerchange', onControllerChange);
  }
}
