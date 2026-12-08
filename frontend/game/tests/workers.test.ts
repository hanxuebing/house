import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState } from '@district17/survival-engine';
import { createSurvivalController } from '../src/survival/controller';

function fixture() {
  const window = new Window({ url: 'http://127.0.0.1:4177/' });
  const document = window.document as unknown as Document;
  document.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) {
    runInContext(readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'), window as unknown as Context);
  }
  const $ = runInContext('jQuery', window as unknown as Context) as JQueryStatic;
  $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document });
  for (const key of Object.keys(core.AudioEngine)) {
    if (typeof Reflect.get(core.AudioEngine, key) === 'function') Reflect.set(core.AudioEngine, key, () => {});
  }
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Engine.event = () => {};
  core.Engine.init({ state: {
    version: 1.3,
    stores: { wood: 20, meat: 15, fur: 2, 'cured meat': 6 },
    game: {
      population: 6, builder: { level: 4 }, fire: { value: 3 }, temperature: { value: 2 },
      buildings: { hut: 2, lodge: 1, smokehouse: 1 }, workers: { hunter: 2, charcutier: 1, trapper: 0 },
    },
  } });
  const controller = createSurvivalController({ document, autoTick: false, clock: () => 0 });
  controller.connect(core, $);
  controller.selectWorkspaceTask('outside');
  return {
    window, $, core, controller,
    async close() { controller.dispose(); core.dispose(); await window.happyDOM.close(); },
  };
}

test('resetting assignments returns every resident to gathering and persists the recalculated income', async () => {
  const f = fixture();
  try {
    const { core, controller, $, window } = f;
    const workers = core.State.game!.workers!;
    const population = core.State.game!.population;
    const stores = structuredClone(core.State.stores);
    const keys = Object.keys(workers);
    assert.equal($('#workers_row_gatherer .row_val > span').text(), '3');
    controller.resetWorkers();
    assert.equal(core.State.game!.workers, workers, 'existing save fields retain their object and keys');
    assert.deepEqual(Object.keys(workers), keys);
    assert.ok(Object.values(workers).every(count => count === 0));
    assert.equal(core.State.game!.population, population);
    assert.deepEqual(core.State.stores, stores);
    assert.equal($('#workers_row_gatherer .row_val > span').text(), '6');
    for (const job of keys) {
      assert.equal($('#workers_row_' + job.replace(' ', '-') + ' .row_val > span').text(), '0');
      assert.ok(Object.values(core.State.income![job].stores!).every(amount => !amount));
    }
    assert.equal(core.State.income!.gatherer.stores!.wood, 6);
    const saved = JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState;
    assert.deepEqual(saved.game!.workers, workers);
    assert.equal(saved.income!.gatherer.stores!.wood, 6);
    assert.ok(controller.state.production.some(resource => resource.key === 'wood'));
    assert.equal(controller.state.production.some(resource => resource.key === 'meat' || resource.key === 'cured meat'), false);
    controller.resetWorkers();
    assert.equal(core.State.game!.population, population, 'repeated resets do not duplicate residents');
    assert.deepEqual(core.State.stores, stores);
  } finally { await f.close(); }
});

test('the job reset respects events, other panels and completed or disposed games', async () => {
  const f = fixture();
  try {
    const { core, controller } = f;
    const workers = structuredClone(core.State.game!.workers);
    controller.setWorkspaceOpen(false);
    assert.equal(controller.resetWorkers(), false);
    controller.selectWorkspaceTask('outside');
    core.Events.startEvent({ title: 'Test', scenes: { start: { buttons: {} } } });
    assert.equal(controller.resetWorkers(), false);
    core.Events.endEvent();
    controller.selectWorkspaceTask('room');
    assert.equal(controller.resetWorkers(), false);
    controller.selectWorkspaceTask('outside');
    controller.openDialog('intel');
    assert.equal(controller.resetWorkers(), false);
    controller.closeDialog('intel');
    core.Engine.GAME_OVER = true;
    assert.equal(controller.resetWorkers(), false);
    core.Engine.GAME_OVER = false;
    controller.dispose();
    assert.equal(controller.resetWorkers(), false);
    assert.deepEqual(core.State.game!.workers, workers);
  } finally { await f.close(); }
});
