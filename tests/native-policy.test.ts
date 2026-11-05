import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore } from '@district17/survival-engine';
import { installNativePolicy } from '../src/survival/native-policy';
import { nativeRequired } from '../src/survival/native-controls';
import { createSurvivalController } from '../src/survival/controller';

test('the actual restart menu uses independent confirmation and never opens a workspace event', async () => {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  window.document.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: window.document as unknown as Document });
  const controller = createSurvivalController({ document: window.document as unknown as Document, autoTick: false, clock: () => 0 });
  const restore = installNativePolicy(core, window.document as unknown as Document, () => controller.openDialog('restart'));
  let resets = 0;
  window.confirm = () => { throw Error('Restart must use the terminal-styled dialog'); };
  core.Engine.deleteSave = () => { resets++; };
  try {
    core.Engine.init();
    controller.connect(core, jquery);
    controller.confirmRestart();
    assert.equal(resets, 0, 'resetting requires an open confirmation first');
    const before = JSON.stringify(core.State);
    const menu = [...window.document.querySelectorAll('.menuBtn')].find(node => node.textContent === core.translate('restart.'));
    assert.ok(menu);
    jquery(menu as unknown as HTMLElement).trigger('click');
    assert.equal(resets, 0);
    assert.equal(controller.state.dialog, 'restart');
    assert.equal(controller.state.workspaceOpen, false);
    controller.closeDialog('restart');
    assert.equal(JSON.stringify(core.State), before);
    assert.equal(window.document.getElementById('event'), null);
    assert.equal(nativeRequired(core), false);
    jquery(menu as unknown as HTMLElement).trigger('click');
    controller.confirmRestart();
    assert.equal(resets, 1, 'only explicit confirmation calls the existing reset implementation');
    assert.equal(window.document.getElementById('event'), null);
    controller.confirmRestart();
    assert.equal(resets, 1, 'a repeated confirmation cannot reset twice');
  } finally { controller.dispose(); restore(); core.dispose(); await window.happyDOM.close(); }
});
