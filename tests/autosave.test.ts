import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import type { NativeRuntime } from '@district17/survival-engine';
import { installAutosave } from '../src/survival/autosave';

test('autosave flushes idle progress and pagehide before disposal, isolates storage failure and never recreates a completed run', async () => {
  const window = new Window();
  const doc = window.document as unknown as Document;
  let interval: (() => void) | undefined, cleared = false, failed = 0;
  window.setInterval = ((callback: () => void) => { interval = callback; return 1; }) as typeof window.setInterval;
  window.clearInterval = (() => { cleared = true; }) as typeof window.clearInterval;
  let broken = false, saves = 0, disposed = false;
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
    state.stores.wood = 12; interval!();
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 12);
    state.stores.wood = 25; window.dispatchEvent(new window.Event('pagehide'));
    assert.equal(JSON.parse(window.localStorage.getItem('save')!).stores.wood, 25);
    disposed = false;
    broken = true; assert.doesNotThrow(() => core.Engine.saveGame()); assert.equal(failed, 1);
    broken = false; core.Engine.GAME_OVER = true; interval!();
    assert.equal(saves, 2);
    core.Engine.saveGame();
    assert.equal(saves, 3, 'native end-game score and prestige writes must still be saved');
    core.Engine.GAME_OVER = false; stop(); interval!();
    assert.equal(saves, 3); assert.equal(cleared, true); assert.equal(core.Engine.saveGame, original);
  } finally { stop(); window.removeEventListener('pagehide', hostCleanup); await window.happyDOM.close(); }
});
