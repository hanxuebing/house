import type { NativeRuntime } from '@district17/survival-engine';

/** Flush transient runtime snapshots as well as ordinary native state writes. */
export function installAutosave(core: NativeRuntime, doc: Document, onFailure: () => void): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const original = core.Engine.saveGame;
  const originalImport = core.Engine.import64;
  let disposed = false;
  let importPending = false;
  const save = () => {
    if (disposed || importPending) return;
    try { original.call(core.Engine); }
    catch { onFailure(); }
  };
  // Storage failures should not interrupt an action halfway through settlement.
  core.Engine.saveGame = save;
  // Native import writes incoming storage and reloads without replacing State.
  // Until navigation commits, lifecycle/native saves must not restore that old
  // State over the incoming progress. A rejected import leaves this run usable.
  let importSave: typeof originalImport | undefined;
  if (typeof originalImport === 'function') {
    importSave = function (this: typeof core.Engine, ...args: Parameters<typeof originalImport>) {
      importPending = true;
      try {
        const imported = originalImport.apply(this, args);
        if (imported === false) importPending = false;
        return imported;
      }
      catch (error) { importPending = false; throw error; }
    };
    core.Engine.import64 = importSave;
  }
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
    if (importSave && core.Engine.import64 === importSave) core.Engine.import64 = originalImport;
  };
}
