import { HELICOPTER_URL } from './home-crash/model-url';
import { GAMEPLAY_MUSIC } from '../survival/background-music-track';

async function startAssetCache(release: string, signal: AbortSignal): Promise<boolean> {
  if (!window.isSecureContext || !navigator.serviceWorker || !window.indexedDB) return false;
  const workers = navigator.serviceWorker;
  const script = new URL('/asset-cache-worker.js', location.origin);
  script.searchParams.set('v', release);
  const isCurrent = () => workers.controller?.scriptURL === script.href;
  if (isCurrent()) return true;
  const registration = workers.register(script.href, { updateViaCache: 'none' }).catch(() => {});

  // A first visit gives the worker a brief head start without blocking on it.
  let timer: number | undefined;
  let claim!: () => void;
  const claimed = new Promise<void>(resolve => { claim = resolve; });
  const onControllerChange = () => { if (isCurrent()) claim(); };
  workers.addEventListener('controllerchange', onControllerChange);
  signal.addEventListener('abort', claim, { once: true });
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
    signal.removeEventListener('abort', claim);
  }
  if (isCurrent()) return true;
  if (workers.controller && !signal.aborted) throw new Error('The asset cache is still switching releases.');
  return false;
}

// Keep references to the decoded fight sheets for the first encounter.
const combatImages: HTMLImageElement[] = [];

function isAppleMobile(): boolean {
  const platform = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
  return /iPhone|iPad|iPod/.test(platform) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(platform));
}

interface StartupAssets {
  files: string[];
  options: RequestInit;
}

export async function prepareAssetLoading(signal: AbortSignal): Promise<StartupAssets> {
  const embeddedManifest = document.getElementById('startup-assets');
  const release = document.querySelector<HTMLMetaElement>('meta[name="asset-cache-release"]')?.content;
  const managed = release ? await startAssetCache(release, signal) : false;
  signal.throwIfAborted();
  let files: string[];
  if (embeddedManifest) files = JSON.parse(embeddedManifest.textContent ?? '');
  else {
    const manifest = await fetch('/asset-cache-manifest.json', { signal });
    if (!manifest.ok) throw new Error(`Startup asset manifest unavailable (${manifest.status})`);
    files = await manifest.json();
  }
  const options: RequestInit = managed ? { headers: { 'X-District17-Preload': release! } }
    : { cache: release ? 'no-cache' : 'default' };
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    files = files.filter(file => file !== HELICOPTER_URL);
  }
  return { files, options };
}

interface StartupMedia {
  gameplayMusic?: ArrayBuffer;
  helicopter?: ArrayBuffer;
}

export async function preloadGameAssets({ files, options }: StartupAssets,
  signal: AbortSignal, onProgress: (progress: number) => void): Promise<StartupMedia> {
  let next = 0;
  let loaded = 0;
  const media: StartupMedia = {};
  const download = async (path: string) => {
    // Optional scenery gets one bounded head start, not two blocking retries.
    const downloadSignal = path === HELICOPTER_URL ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : signal;
    const response = await fetch(path, { ...options, signal: downloadSignal });
    if (!response.ok) throw new Error(`Asset failed to load (${response.status}): ${path}`);
    const data = await response.arrayBuffer();
    if (path === GAMEPLAY_MUSIC.src) media.gameplayMusic = data;
    if (path === HELICOPTER_URL) media.helicopter = data;
    if (path.startsWith('/survival/assets/combat-v1/')) {
      // Safari can retain every decoded combat atlas for the whole session.
      // Keep the cache warm but defer decoding on iPhone until the encounter
      // actually opens; this avoids a large startup memory spike.
      if (isAppleMobile()) return;
      const image = new Image();
      image.src = path;
      await image.decode();
      combatImages.push(image);
    }
  };
  const load = async () => {
    while (next < files.length) {
      signal.throwIfAborted();
      const path = files[next++]!;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await download(path);
          break;
        } catch (error) {
          signal.throwIfAborted();
          if (path === HELICOPTER_URL) break; // The menu can retry on demand without blocking entry.
          // Music can load on demand during play if both preload attempts fail.
          if (attempt === 2 && !path.startsWith('/survival/assets/audio/')) throw error;
        }
      }
      onProgress(++loaded / files.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, files.length) }, load));
  onProgress(1);
  return media;
}
