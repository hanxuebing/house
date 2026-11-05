import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, runInNewContext, type Context } from 'node:vm';
import ts from 'typescript';
import { Window } from 'happy-dom';
import { initializeNativeCore } from '@district17/survival-engine';
import { createInitialUiState } from '../src/survival/ui/types';
import { createTerrainModel, type TerrainFrame } from '../src/survival/domain/terrain';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

/** Exercise the real native rules and DOM integration. Only GPU-independent
 * drawing and the animation clock are replaced by observable browser fixtures. */
function fixture() {
  const window = new Window({
    url: 'http://127.0.0.1:5184/',
    settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true },
  });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<section id="native-workspace-body"><div id="terrain-mode-slot"></div><div id="terrain-viewport"></div><div class="workspace-scroll"><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div></div></section>';
  runInContext(read('public/survival/lib/jquery.min.js'), window as unknown as Context);
  runInContext(read('public/survival/lib/jquery.color-2.1.2.min.js'), window as unknown as Context);
  const jquery = runInContext('jQuery', window as unknown as Context) as JQueryStatic;
  jquery.fx.off = true;
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc });
  const audio = core.AudioEngine as unknown as Record<string, unknown>;
  for (const name of Object.keys(audio)) if (typeof audio[name] === 'function') audio[name] = () => {};
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Engine.event = () => {};
  core.Engine.isMobile = () => false;
  core.Engine.init(); core.Path.init();
  core.Path.outfit = { 'cured meat': 20, medicine: 2, bullets: 3 };
  core.World.onArrival?.(); core.Engine.activeModule = core.World;
  // Keep the nearby moves reproducible without replacing native settlement.
  for (const [x, y] of [[31, 30], [30, 29], [30, 31], [29, 30]]) core.World.state!.map![x][y] = '.';

  const ui = createInitialUiState(); ui.workspaceOpen = true;
  const frames: Array<{ frame: TerrainFrame; seconds: number; motion?: boolean }> = [];
  const errors: unknown[] = [];
  const pending = new Map<number, (now: number) => void>();
  let nextId = 0, destroyed = 0, hit: [number, number] | null = [31, 30];
  class Display {
    draw(frame: TerrainFrame, seconds: number, options: { motion?: boolean }) { frames.push({ frame, seconds, motion: options.motion }); }
    hitTest() { return hit; }
    destroy() { destroyed++; }
  }
  const module = { exports: {} as { installTerrainScreen: typeof import('../src/survival/terrain-runtime').installTerrainScreen } };
  const compiled = ts.transpileModule(read('src/survival/terrain-runtime.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    module, exports: module.exports, document: doc,
    requestAnimationFrame(callback: (now: number) => void) { pending.set(++nextId, callback); return nextId; },
    cancelAnimationFrame(id: number) { pending.delete(id); },
    require(name: string) {
      if (name === './domain/terrain') return { createTerrainModel };
      if (name === './render/terrain-display') return { TerrainDisplay: Display, TERRAIN_WIDTH: 1144, TERRAIN_HEIGHT: 580 };
      throw new Error('Unexpected runtime dependency: ' + name);
    },
  }, { filename: 'terrain-runtime.ts' });
  const stop = module.exports.installTerrainScreen(core, jquery, { ui: () => ui, document: doc, onError: error => errors.push(error) });
  let now = 100;
  const tick = (delta = 100) => {
    now += delta;
    const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach(callback => callback(now));
  };
  tick();
  const button = (title: string) => doc.querySelector<HTMLButtonElement>(`button[aria-label="${title}"]`)!;
  return {
    window, doc, core, ui, frames, errors, pending, tick, stop, button,
    get destroyed() { return destroyed; },
    setHit(cell: [number, number] | null) { hit = cell; },
    workspace: doc.getElementById('native-workspace-body')!,
    view: doc.getElementById('terrain-viewport')!,
    canvas: doc.querySelector('canvas')!,
    mode: doc.querySelector<HTMLButtonElement>('.terrain-mode')!,
    async close() { stop(); core.dispose(); await window.happyDOM.close(); },
  };
}

test('terrain clicks delegate one bounded native movement with real discovery and supplies', async () => {
  const f = fixture();
  try {
    const water = f.core.World.water;
    const savedMask = JSON.stringify(f.core.State.game!.world!.mask);
    f.canvas.click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [31, 30]);
    assert.equal(f.core.World.water, water - 1);
    assert.equal(f.core.World.state!.mask![33][30], true);
    assert.equal(JSON.stringify(f.core.State.game!.world!.mask), savedMask, 'new discoveries remain expedition-local');
    assert.deepEqual(f.frames.at(-1)!.frame.position, [31, 30]);
    assert.match(f.doc.querySelector('.terrain-pack')!.textContent!, /20|medicine|药/);
    f.core.World.curPos = [60, 30]; f.setHit([60, 30]);
    const edgeWater = f.core.World.water;
    f.button('向东一步').click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [60, 30]);
    assert.equal(f.core.World.water, edgeWater, 'boundary clicks do not charge a move');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('terrain inputs respect native locks, UI dialogs and death before the next paint', async () => {
  const f = fixture();
  try {
    f.core.Engine.keyLock = true; f.canvas.click(); f.button('向北一步').click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.core.Engine.keyLock = false; f.ui.dialog = 'display'; f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.ui.dialog = null; f.core.World.dead = true; f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.core.World.dead = false; f.button('向北一步').click();
    assert.deepEqual(f.core.World.curPos, [30, 29]);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('native encounter panels remain reachable and the same expedition resumes afterward', async () => {
  const f = fixture();
  try {
    const expedition = f.core.World.state;
    f.core.Events.startEvent({ title: '地图验收事件', scenes: { start: {
      text: ['已进入原生事件。'], buttons: { leave: { text: '离开', nextScene: 'end' } },
    } } });
    // Exercise the race before the next frame hides canvas controls.
    f.canvas.click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    assert.equal(f.workspace.dataset.terrain, 'native');
    assert.equal(f.mode.hidden, true);
    assert.equal(f.view.getAttribute('aria-hidden'), 'true');
    assert.ok(f.doc.querySelector('#wrapper #event #buttons .button'), 'original event actions stay in their DOM island');
    const original = f.doc.querySelector('#event');
    f.core.Events.endEvent(); f.tick();
    assert.equal(original!.isConnected, false);
    assert.equal(f.workspace.dataset.terrain, 'active');
    assert.equal(f.core.World.state, expedition);
    f.mode.click(); f.tick();
    assert.equal(f.workspace.dataset.terrain, 'native');
    assert.equal(f.doc.getElementById('map')!.isConnected, true);
    f.mode.click(); f.tick();
    assert.equal(f.workspace.dataset.terrain, 'active');
    assert.equal(f.core.World.state, expedition, 'view switching never creates another expedition');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('safe return commits discovery, while death discards it and retires the terrain frame', async () => {
  for (const action of ['home', 'death'] as const) {
    const f = fixture();
    try {
      f.core.World.state!.mask![0][0] = true;
      const drawn = f.frames.length;
      if (action === 'home') f.core.World.goHome(); else f.core.World.die();
      f.tick();
      assert.equal(f.core.World.state, null);
      assert.equal(f.workspace.dataset.terrain, 'native');
      assert.equal(f.mode.hidden, true);
      assert.equal(f.frames.length, drawn, 'retired expedition cannot paint a stale map');
      assert.equal(f.core.State.game!.world!.mask![0][0] === true, action === 'home');
      f.canvas.click();
      assert.equal(f.core.World.state, null);
      assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
  }
});

test('motion preferences freeze time and cleanup removes the loop and all input handlers', async () => {
  const f = fixture();
  try {
    f.tick(); const moving = f.frames.at(-1)!.seconds;
    f.ui.display.motion = false; f.tick(); f.tick();
    assert.equal(f.frames.at(-1)!.seconds, moving);
    assert.equal(f.frames.at(-1)!.motion, false);
    f.ui.display.motion = true; f.ui.display.reduced = true; f.tick();
    assert.equal(f.frames.at(-1)!.seconds, moving);
    f.ui.display.reduced = false; f.tick();
    assert.ok(f.frames.at(-1)!.seconds > moving);
    const canvas = f.canvas, button = f.button('向东一步');
    f.stop();
    assert.equal(f.destroyed, 1);
    assert.equal(f.pending.size, 0);
    assert.equal(f.view.childElementCount, 0);
    assert.equal(f.mode.isConnected, false);
    assert.equal(f.workspace.dataset.terrain, undefined);
    canvas.click(); button.click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
  } finally { f.core.dispose(); await f.window.happyDOM.close(); }
});
