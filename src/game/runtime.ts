import Phaser from 'phaser';
import { createLifecycle, deferLegacyReady, type LegacyJQuery } from './lifecycle';

type EngineCallback = () => void;
interface NativeEngine {
  setTimeout(callback: EngineCallback, delay: number, skipDouble?: boolean): number;
  setInterval(callback: EngineCallback, delay: number, skipDouble?: boolean): number;
  keyLock: boolean;
  keyDown: unknown;
  keyUp: unknown;
}
interface RuntimeJQuery extends LegacyJQuery {
  (target: unknown): { off(event: string, callback: unknown): unknown };
}
interface HouseBridge {
  registerCleanup(cleanup: () => void): void;
  isDisposed(): boolean;
  onReady(game: Phaser.Game): void;
}
declare global {
  interface Window {
    Phaser: typeof Phaser;
    oldIE: boolean;
    lang: string;
    jQuery: RuntimeJQuery;
    Engine: NativeEngine;
    __houseBridge?: HouseBridge;
    Space: Record<string, unknown>;
    Events: Record<string, unknown>;
  }
}

export interface SurvivalRuntime {
  /** Native scripts and DOM instruments have been installed; not a GPU fence. */
  ready: Promise<void>;
  getGame(): Phaser.Game | undefined;
  dispose(): void;
}

const scripts = [
  'lib/jquery.color-2.1.2.min.js', 'lib/jquery.event.move.js',
  'lib/jquery.event.swipe.js', 'lib/base64.js', 'lib/translate.js',
  'lang/zh_cn/strings.js', 'adaptation/story-translation.js',
  'script/Button.js', 'script/audioLibrary.js', 'script/audio.js',
  'script/engine.js', 'script/state_manager.js', 'script/header.js',
  'script/notifications.js', 'script/events.js', 'script/room.js',
  'script/outside.js', 'script/world.js', 'script/path.js',
  'script/ship.js', 'script/space.js', 'script/fabricator.js',
  'script/prestige.js', 'script/scoring.js', 'script/events/global.js',
  'script/events/room.js', 'script/events/outside.js',
  'script/events/encounters.js', 'script/events/setpieces.js',
  'script/events/executioner.js'
];

function loadClassic(source: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const script = document.createElement('script');
    script.src = '/survival/' + source;
    script.async = false;
    const finish = (error?: unknown) => {
      script.onload = script.onerror = null;
      signal.removeEventListener('abort', abort);
      if (error) { script.remove(); reject(error); }
      else resolve();
    };
    const abort = () => finish(signal.reason || new DOMException('Aborted', 'AbortError'));
    script.onload = () => finish();
    script.onerror = () => finish(new Error('Cannot load ' + source));
    signal.addEventListener('abort', abort, { once: true });
    document.head.append(script);
  });
}

function ownNativeTimers(engine: NativeEngine, lifecycle: ReturnType<typeof createLifecycle>) {
  const timeouts = new Set<number>();
  const intervals = new Set<number>();
  const timeout = engine.setTimeout;
  const interval = engine.setInterval;
  engine.setTimeout = function (callback, delay, skipDouble) {
    let handle = 0;
    handle = timeout.call(engine, () => {
      timeouts.delete(handle);
      if (!lifecycle.isDisposed()) callback();
    }, delay, skipDouble);
    timeouts.add(handle);
    return handle;
  };
  engine.setInterval = function (callback, delay, skipDouble) {
    const handle = interval.call(engine, () => {
      if (!lifecycle.isDisposed()) callback();
    }, delay, skipDouble);
    intervals.add(handle);
    return handle;
  };
  lifecycle.registerCleanup(() => {
    timeouts.forEach(clearTimeout);
    intervals.forEach(clearInterval);
    engine.setTimeout = timeout;
    engine.setInterval = interval;
    // Late flight/combat code also has a few direct native intervals.
    for (const [owner, keys] of [
      [window.Space, ['_shipTimer', '_volumeTimer', '_timer']],
      [window.Events, ['_dotTimer', 'BLINK_INTERVAL']]
    ] as const) {
      for (const key of keys) if (typeof owner?.[key] === 'number') clearInterval(owner[key]);
    }
    window.jQuery('body').off('keydown', engine.keyDown);
    window.jQuery('body').off('keyup', engine.keyUp);
  });
}

let installed = false;
export function mountSurvival(): SurvivalRuntime {
  if (installed) throw new Error('The native simulation has document lifetime. Reload to restart it.');
  installed = true;
  const lifecycle = createLifecycle();
  const controller = new AbortController();
  let game: Phaser.Game | undefined;
  const bridge: HouseBridge = {
    registerCleanup: lifecycle.registerCleanup,
    isDisposed: lifecycle.isDisposed,
    onReady(instance) { game = instance; }
  };
  window.__houseBridge = bridge;
  window.Phaser = Phaser;
  window.oldIE = false;
  window.lang = 'zh_cn';
  const onPageHide = () => lifecycle.dispose();
  window.addEventListener('pagehide', onPageHide, { once: true });
  lifecycle.registerCleanup(() => {
    controller.abort();
    window.removeEventListener('pagehide', onPageHide);
    // Keep the disposed bridge as a tombstone: a public ES module whose import
    // finishes after unmount must not mistake this document for standalone mode.
    game = undefined;
  });
  const ready = (async () => {
    await loadClassic('lib/jquery.min.js', controller.signal);
    const deferred = deferLegacyReady(window.jQuery, document);
    lifecycle.registerCleanup(deferred.cancel);
    for (const source of scripts) await loadClassic(source, controller.signal);
    if (lifecycle.isDisposed()) return;
    ownNativeTimers(window.Engine, lifecycle);
    await loadClassic('adaptation/bootstrap.js', controller.signal);
    if (lifecycle.isDisposed()) return;
    deferred.release();
    // Static public modules are preserved as the original rendering adapter.
    for (const file of ['terminal-readout.js', 'study-console.js', 'terminal-portrait.js']) {
      if (lifecycle.isDisposed()) return;
      await import(/* @vite-ignore */ '/survival/adaptation/' + file);
    }
  })().catch(error => {
    lifecycle.dispose();
    throw error;
  });
  return { ready, getGame: () => game, dispose: lifecycle.dispose };
}
