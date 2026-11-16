import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import type { NativeRuntime } from '@district17/survival-engine';
import { installAutosave } from '../src/survival/autosave';

test('autosave uses page lifecycle events rather than a periodic save and preserves native writes', async () => {
  const window = new Window();
  const doc = window.document as unknown as Document;
  let intervals = 0, broken = false, saves = 0, failed = 0, disposed = false, hidden = false;
  window.setInterval = (() => ++intervals) as typeof window.setInterval;
  Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
  const state = { stores: { wood: 1 } };
  const original = () => {
    assert.equal(disposed, false, 'pagehide must save before host cleanup');
    if (broken) throw Error('storage quota');
    saves++; window.localStorage.setItem('save', JSON.stringify(state));
  };
  const core = { Engine: { saveGame: original, GAME_OVER: false }, Space: { done: false } } as unknown as NativeRuntime;
  const hostCleanup = () => { disposed = true; };
  window.addEventListener('pagehide', hostCleanup);
  const stop = installAutosave(core, doc, () => failed++);
  try {
    state.stores.wood = 12;
    assert.equal(intervals, 0);
    doc.dispatchEvent(new window.Event('visibilitychange'));
    assert.equal(saves, 0);
    hidden = true; doc.dispatchEvent(new window.Event('visibilitychange'));
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 12);
    state.stores.wood = 25; window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(disposed, true);
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 25);
    disposed = false;
    broken = true; assert.doesNotThrow(() => core.Engine.saveGame()); assert.equal(failed, 1);
    broken = false; core.Engine.GAME_OVER = true;
    doc.dispatchEvent(new window.Event('visibilitychange'));
    window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(saves, 2);
    assert.equal(failed, 1);
    disposed = false;
    core.Engine.saveGame();
    assert.equal(saves, 3, 'native end-game score and prestige writes must still be saved');
    core.Engine.GAME_OVER = false; stop();
    doc.dispatchEvent(new window.Event('visibilitychange'));
    window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(saves, 3); assert.equal(core.Engine.saveGame, original);
  } finally { stop(); window.removeEventListener('pagehide', hostCleanup); await window.happyDOM.close(); }
});

test('an import that writes storage before reload cannot be overwritten by the old runtime autosave', async () => {
  const window = new Window();
  const doc = window.document as unknown as Document;
  const key = 'district17-survival-state-v1';
  let hidden = false, saves = 0, reloads = 0;
  Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
  const oldState = { location: 'camp', stores: { wood: 0 } };
  const incomingState = { location: 'ship', stores: { wood: 100 } };
  const engine = {
    GAME_OVER: false,
    saveGame() { saves++; window.localStorage.setItem(key, JSON.stringify(oldState)); },
    // Native Engine.import64 writes decoded storage, then requests a reload.
    // Its current in-memory State intentionally stays untouched until reload.
    import64(code: string) {
      assert.equal(this, engine);
      window.localStorage.setItem(key, Buffer.from(code, 'base64').toString('utf8'));
      window.dispatchEvent(new window.Event('pagehide'));
      reloads++;
    },
  };
  const originalImport = engine.import64;
  const core = { Engine: engine } as unknown as NativeRuntime;
  const stop = installAutosave(core, doc, () => assert.fail('No storage failure expected'));
  try {
    core.Engine.saveGame();
    core.Engine.import64(Buffer.from(JSON.stringify(incomingState)).toString('base64'));
    assert.equal(reloads, 1);
    window.dispatchEvent(new window.Event('pagehide'));
    hidden = true; doc.dispatchEvent(new window.Event('visibilitychange'));
    core.Engine.saveGame();
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)!), incomingState);
    assert.deepEqual(oldState, { location: 'camp', stores: { wood: 0 } });
    assert.equal(saves, 1, 'navigation-period saves cannot flush the previous State');
    stop();
    assert.equal(core.Engine.import64, originalImport);
  } finally { stop(); await window.happyDOM.close(); }
});

test('a rejected import preserves its error and restores normal saves for the current run', async () => {
  const window = new Window();
  const doc = window.document as unknown as Document;
  let saves = 0;
  const state = { stores: { wood: 1 } };
  const failure = Error('Invalid imported save');
  const engine = {
    GAME_OVER: false,
    saveGame() { saves++; window.localStorage.setItem('save', JSON.stringify(state)); },
    import64(code: string) {
      if (code === 'invalid') return false;
      throw failure;
    },
  };
  const originalSave = engine.saveGame, originalImport = engine.import64;
  const core = { Engine: engine } as unknown as NativeRuntime;
  const stop = installAutosave(core, doc, () => assert.fail('Import errors must remain with the import caller'));
  try {
    assert.equal(core.Engine.import64('invalid'), false);
    state.stores.wood = 27;
    core.Engine.saveGame();
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 27);
    assert.throws(() => core.Engine.import64('storage failure'), error => error === failure);
    state.stores.wood = 30;
    window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(saves, 2);
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 30);
    stop();
    assert.equal(core.Engine.saveGame, originalSave);
    assert.equal(core.Engine.import64, originalImport);
  } finally { stop(); await window.happyDOM.close(); }
});
