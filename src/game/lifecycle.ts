export type Cleanup = () => void;

/** Resource ownership shared by the typed host and the preserved JS renderer. */
export function createLifecycle(onError: (error: unknown) => void = console.error) {
  let disposed = false;
  const cleanups: Cleanup[] = [];
  return {
    isDisposed: () => disposed,
    registerCleanup(cleanup: Cleanup) {
      if (disposed) cleanup();
      else cleanups.push(cleanup);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of cleanups.reverse()) {
        try { cleanup(); } catch (error) { onError(error); }
      }
      cleanups.length = 0;
    }
  };
}

export interface LegacyJQuery {
  (target: unknown): unknown;
  fn: { ready: (this: unknown, callback: () => void) => unknown };
}

/**
 * Loading a classic engine after Vue mounts means DOM ready may have fired.
 * Queue its ready callbacks explicitly until every dependency and adapter exists.
 * This also handles cached jQuery, without modifying the pinned engine source.
 */
export function deferLegacyReady(jquery: LegacyJQuery, doc: Document) {
  const original = jquery.fn.ready;
  const callbacks: Array<() => void> = [];
  let released = false;
  jquery.fn.ready = function (callback) { callbacks.push(callback); return this; };
  return {
    release() {
      if (released) return;
      released = true;
      jquery.fn.ready = original;
      for (const callback of callbacks.splice(0)) original.call(jquery(doc), callback);
    },
    cancel() {
      if (released) return;
      released = true;
      jquery.fn.ready = original;
      callbacks.length = 0;
    }
  };
}
