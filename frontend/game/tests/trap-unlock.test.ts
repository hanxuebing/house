import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore } from '@district17/survival-engine';
import { createSurvivalController } from '../src/survival/controller';

async function fixture(traps = 0) {
  const window = new Window({ url: 'http://localhost:4177/survival/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(fs.readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'));
  const $ = (window as unknown as { jQuery: JQueryStatic }).jQuery; $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document: doc });
  for (const [key, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, key, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.event = () => {}; core.Engine.isMobile = () => false;
  core.Engine.init({ state: { features: { location: { room: true } }, stores: { wood: 200 }, game: { builder: { level: 4 }, temperature: { value: 3 }, buildings: traps ? { trap: traps } : {} } } });
  const controller = createSurvivalController({ document: doc, autoTick: false }); controller.connect(core, $);
  return { core, $, doc, controller, async close() { controller.dispose(); core.dispose(); await window.happyDOM.close(); } };
}

test('building the first trap unlocks its quick action immediately without visiting the outside panel', async () => {
  const f = await fixture();
  try {
    assert.equal(f.core.Engine.activeModule, f.core.Room);
    assert.equal(f.controller.state.actions.traps.state, '未解锁');
    assert.ok(f.doc.getElementById('build_trap'));
    f.$('#build_trap').trigger('click'); f.controller.synchronize();
    assert.equal(f.core.State.game?.buildings?.trap, 1);
    assert.equal(f.core.Engine.activeModule, f.core.Room, 'building does not require a hidden navigation step');
    assert.ok(f.doc.getElementById('trapsButton'));
    assert.equal(f.controller.state.actions.traps.disabled, false);
    assert.equal(f.controller.state.actions.traps.label, '检查陷阱');
    f.$.fx.off = false; // This assertion exercises the actual timed cooldown.
    f.controller.performAction('traps');
    assert.equal(f.core.Engine.activeModule, f.core.Outside);
    assert.equal(f.controller.state.actions.traps.cooling, true);
    const cooldown = f.core.State.cooldown?.trapsButton;
    f.controller.performAction('traps');
    assert.equal(f.core.State.cooldown?.trapsButton, cooldown, 'repeat clicks cannot bypass cooldown');
  } finally { await f.close(); }
});

test('old saves with traps unlock on load and destroyed traps become unavailable', async () => {
  const f = await fixture(2);
  try {
    assert.equal(f.controller.state.actions.traps.disabled, false);
    f.core.$SM.set('game.buildings.trap', 0); f.controller.synchronize();
    assert.equal(f.controller.state.actions.traps.disabled, true);
    f.core.$SM.set('game.buildings.trap', 1); f.controller.synchronize();
    assert.equal(f.controller.state.actions.traps.disabled, false);
  } finally { await f.close(); }
});
