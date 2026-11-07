import type { NativeRuntime } from '@district17/survival-engine';

/** Flush transient runtime snapshots as well as ordinary native state writes. */
export function installAutosave(core: NativeRuntime, doc: Document, onFailure: () => void): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const original = core.Engine.saveGame;
  let disposed = false;
  const save = () => {
    if (disposed) return;
    try { original.call(core.Engine); }
    catch { onFailure(); }
  };
  // Storage failures should not interrupt an action halfway through settlement.
  core.Engine.saveGame = save;
  // End-game code still saves score and prestige after GAME_OVER. Only our
  // periodic/lifecycle writes stop then, so native inheritance remains intact.
  const automatic = () => { if (!core.Engine.GAME_OVER) save(); };
  const interval = view.setInterval(automatic, 2000);
  const hide = () => { if (doc.hidden) automatic(); };
  doc.addEventListener('visibilitychange', hide);
  // Capture runs before the host's pagehide listener disposes the engine.
  view.addEventListener('pagehide', automatic, true);
  return () => {
    disposed = true; view.clearInterval(interval);
    doc.removeEventListener('visibilitychange', hide);
    view.removeEventListener('pagehide', automatic, true);
    if (core.Engine.saveGame === save) core.Engine.saveGame = original;
  };
}
