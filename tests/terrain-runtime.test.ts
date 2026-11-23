import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, runInNewContext, type Context } from 'node:vm';
import ts from 'typescript';
import { Window } from 'happy-dom';
import { initializeNativeCore, landmarkName, message, type Locale, type NativeState } from '@district17/survival-engine';
import { createInitialUiState } from '../src/survival/ui/types';
import { reportDetails } from '../src/survival/domain/decisions';
import { createTerrainModel, type TerrainFrame } from '../src/survival/domain/terrain';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

/** Exercise the real native rules and DOM integration. Only GPU-independent
 * drawing and the animation clock are replaced by observable browser fixtures. */
function fixture(savedState?: NativeState, locale: Locale = 'zh-Hans') {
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
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc, locale });
  const audio = core.AudioEngine as unknown as Record<string, unknown>;
  for (const name of Object.keys(audio)) if (typeof audio[name] === 'function') audio[name] = () => {};
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Engine.event = () => {};
  core.Engine.isMobile = () => false;
  core.Engine.init(savedState ? { state: savedState } : undefined); core.Path.init();
  core.Path.outfit = { 'cured meat': 20, medicine: 2, bullets: 3 };
  core.World.onArrival?.(); core.Engine.activeModule = core.World;
  // Keep the nearby moves reproducible without replacing native settlement.
  for (const [x, y] of [[31, 30], [30, 29], [30, 31], [29, 30]]) core.World.state!.map![x][y] = '.';

  const ui = createInitialUiState(false, locale); ui.workspaceOpen = true;
  const frames: Array<{ frame: TerrainFrame; seconds: number; motion?: boolean; zoom?: number }> = [];
  const errors: unknown[] = [];
  const pending = new Map<number, (now: number) => void>();
  let nextId = 0, destroyed = 0, hit: [number, number] | null = [31, 30];
  class Display {
    draw(frame: TerrainFrame, seconds: number, options: { motion?: boolean; zoom?: number }) { frames.push({ frame, seconds, ...options }); }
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
      if (name === '@district17/survival-engine') return { landmarkName, message };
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
    f.canvas.click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [60, 30]);
    assert.equal(f.core.World.water, edgeWater, 'boundary clicks do not charge a move');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('terrain inputs respect native locks, UI dialogs and death before the next paint', async () => {
  const f = fixture();
  try {
    f.core.Engine.keyLock = true; f.setHit([30, 29]); f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.core.Engine.keyLock = false; f.ui.dialog = 'display'; f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.ui.dialog = null; f.core.World.dead = true; f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
    f.core.World.dead = false; f.canvas.click();
    assert.deepEqual(f.core.World.curPos, [30, 29]);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('water and rations share a readout with live counts and native step rates', async () => {
  const f = fixture();
  try {
    const essentials = f.doc.querySelector('.terrain-essentials')!;
    const water = essentials.querySelector('.terrain-water')!;
    const rations = essentials.querySelector('.terrain-rations')!;
    assert.equal(water.querySelector('.terrain-supply-rate')!.textContent, '每走 1 步 −1');
    assert.equal(rations.querySelector('.terrain-supply-rate')!.textContent, '每走 2 步 −1');
    assert.equal(f.view.hasAttribute('data-supply-pulse'), true);
    assert.ok(!Array.from(f.doc.querySelectorAll('.terrain-item-name')).some(item => item.textContent === f.core.translate('cured meat')));

    f.core.Path.outfit!['cured meat'] = 0;
    f.core.World.setWater(0); f.tick();
    assert.equal(water.querySelector('strong')!.textContent, '0');
    assert.equal(rations.querySelector('strong')!.textContent, '0');
    assert.equal(f.doc.querySelector('#supply_water')!.textContent, '水:0');
    assert.equal(f.doc.querySelector('#supply_cured-meat')!.textContent, '口粮:0');

    f.core.Path.outfit!['cured meat'] = 2;
    f.core.World.setWater(2); f.tick();
    assert.equal(water.querySelector('strong')!.textContent, '2');
    assert.equal(rations.querySelector('strong')!.textContent, '2');

    f.core.$SM.addPerk('desert rat');
    const world = f.core.World as typeof f.core.World & { foodMove: number; waterMove: number };
    world.foodMove = 1; world.waterMove = 0;
    assert.equal(world.useSupplies(), true);
    assert.equal(world.water, 2);
    assert.equal(f.doc.querySelector('#supply_cured-meat')!.textContent, '口粮:1', 'native readout updates on a food-only move');
    f.core.$SM.addPerk('slow metabolism');
    f.tick();
    assert.equal(water.querySelector('.terrain-supply-rate')!.textContent, '每走 2 步 −1');
    assert.equal(rations.querySelector('.terrain-supply-rate')!.textContent, '每走 4 步 −1');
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
    assert.equal(f.doc.querySelector('.terrain-mode'), null);
    assert.equal(f.view.getAttribute('aria-hidden'), 'true');
    assert.equal(f.view.hasAttribute('data-supply-pulse'), false);
    assert.ok(f.doc.querySelector('#wrapper #event #buttons .button'), 'original event actions stay in their DOM island');
    const original = f.doc.querySelector('#event');
    f.core.Events.endEvent(); f.tick();
    assert.equal(original!.isConnected, false);
    assert.equal(f.workspace.dataset.terrain, 'active');
    assert.equal(f.core.World.state, expedition);
    assert.equal(f.doc.querySelector('.terrain-mode'), null);
    assert.equal(f.core.World.state, expedition, 'event closure resumes the same expedition');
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
      assert.equal(f.doc.querySelector('.terrain-mode'), null);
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
    assert.equal(f.view.hasAttribute('data-supply-pulse'), false);
    f.ui.display.motion = true; f.ui.display.reduced = true; f.tick();
    assert.equal(f.frames.at(-1)!.seconds, moving);
    assert.equal(f.view.hasAttribute('data-supply-pulse'), false);
    f.ui.display.reduced = false; f.tick();
    assert.ok(f.frames.at(-1)!.seconds > moving);
    assert.equal(f.view.hasAttribute('data-supply-pulse'), true);
    const canvas = f.canvas;
    f.stop();
    assert.equal(f.destroyed, 1);
    assert.equal(f.pending.size, 0);
    assert.equal(f.view.childElementCount, 0);
    assert.equal(f.doc.querySelector('.terrain-mode'), null);
    assert.equal(f.workspace.dataset.terrain, undefined);
    canvas.click(); f.tick();
    assert.deepEqual(f.core.World.curPos, [30, 30]);
  } finally { f.core.dispose(); await f.window.happyDOM.close(); }
});


test('compact map inspector keeps gameplay information and omits cosmetic analysis without spending supplies', async () => {
  const f = fixture();
  try {
    f.tick();
    assert.equal(f.frames.at(-1)!.zoom, 2);
    assert.equal(f.doc.querySelector('.terrain-mode'), null);
    assert.equal(f.doc.querySelector('#terrain-mode-slot button'), null);
    assert.equal(f.doc.querySelector('.terrain-title'), null);
    assert.equal(f.view.firstElementChild?.className, 'terrain-body');
    assert.equal(f.doc.querySelector('.terrain-footer'), null);
    for (const selector of ['.terrain-health', '.terrain-pack', '.terrain-capacity']) {
      assert.ok(f.doc.querySelector('.terrain-inspector')!.contains(f.doc.querySelector(selector)));
    }
    assert.ok(f.doc.querySelector('.terrain-supplies')!.firstElementChild!.matches('.terrain-health'));
    assert.equal(f.doc.querySelector('.terrain-capacity')!.tagName, 'DIV');
    const pack = f.doc.querySelector<HTMLElement>('.terrain-pack')!;
    assert.equal(pack.tabIndex, 0, 'the item list can be scrolled with the keyboard');
    const scrollKey = Object.assign(new f.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }), { which: 40 });
    pack.dispatchEvent(scrollKey);
    assert.deepEqual(f.core.World.curPos, [30, 30], 'scrolling the list does not move the player');
    const zoomControls = f.doc.querySelector('.terrain-controls')!;
    const mapStatus = f.doc.querySelector('.terrain-map-status')!;
    assert.ok(mapStatus.contains(zoomControls) && mapStatus.contains(f.doc.querySelector('.terrain-player-location')));
    assert.equal(mapStatus.querySelector('.terrain-legend-control')!.nextElementSibling, mapStatus.querySelector('.terrain-help'));
    assert.equal(f.canvas.parentElement!.nextElementSibling, mapStatus);
    assert.equal(f.canvas.parentElement!.contains(zoomControls), false);
    const position = [...f.core.World.curPos], water = f.core.World.water;
    const full = Array.from(f.doc.querySelectorAll('button')).find(button => button.textContent === '1×')!;
    full.click(); f.tick();
    assert.equal(f.frames.at(-1)!.zoom, 1);
    const frame = f.frames.at(-1)!.frame;
    assert.match(f.doc.querySelector('.terrain-coverage')!.textContent!, new RegExp(`${frame.visible} / ${frame.total}`));
    assert.match(f.doc.querySelector('.terrain-coordinates')!.textContent!, /X 30 \/ Y 30/);
    for (const selector of ['.terrain-stats', '.terrain-distribution', '.terrain-profile', '.terrain-sample']) {
      assert.equal(f.doc.querySelector(selector), null, selector + ' is display-only and removed');
    }
    assert.equal(f.doc.querySelector('.terrain-inspector .terrain-legend'), null);
    assert.equal(f.doc.querySelector('.terrain-caveat'), null);
    const inspectorContent = f.doc.querySelector('.terrain-inspector')!.innerHTML;
    f.setHit([0, 0]); f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove', { bubbles: true })); f.tick();
    assert.equal(f.doc.querySelector('.terrain-readout'), null);
    assert.match(f.doc.querySelector('.terrain-hover-name')!.textContent!, /未探索/);
    assert.equal(f.doc.querySelector('.terrain-inspector')!.innerHTML, inspectorContent, 'map hover does not change sidebar content or layout');
    assert.deepEqual(f.core.World.curPos, position);
    assert.equal(f.core.World.water, water, 'view changes never move the player or consume supplies');
  } finally { await f.close(); }
});


test('map zoom is saved without movement and restores after loading the save', async () => {
  const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    const position = [...f.core.World.curPos], water = f.core.World.water;
    const button = Array.from(f.doc.querySelectorAll('button')).find(button => button.textContent === '4×')!;
    button.click(); f.tick();
    const saved = JSON.parse(f.window.localStorage.getItem('district17-survival-state-v1')!) as NativeState;
    assert.equal(saved.config?.terrainZoom, 4);
    assert.deepEqual(f.core.World.curPos, position); assert.equal(f.core.World.water, water);
    reloaded = fixture(saved); reloaded.tick();
    assert.equal(reloaded.frames.at(-1)!.zoom, 4);
    assert.equal(Array.from(reloaded.doc.querySelectorAll('button')).find(button => button.textContent === '4×')!.getAttribute('aria-pressed'), 'true');
  } finally { await reloaded?.close(); await f.close(); }
});


test('map hover names identify us, respect fog and dismiss without moving', async () => {
  const f = fixture();
  try {
    const tooltip = f.doc.querySelector<HTMLElement>('.terrain-hover-name')!;
    const position = [...f.core.World.curPos], water = f.core.World.water;
    assert.equal(tooltip.hidden, true);
    assert.match(f.doc.querySelector('.terrain-legend')!.textContent!, /@我们/);
    f.setHit([30, 30]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove', { clientX: 200, clientY: 150 }));
    assert.equal(tooltip.hidden, false);
    assert.match(tooltip.textContent!, /我们.*营地.*X 30 \/ Y 30/);
    f.setHit([0, 0]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    assert.equal(tooltip.textContent, '未探索 · X 0 / Y 0');
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointerleave'));
    assert.equal(tooltip.hidden, true);
    f.setHit([30, 30]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    f.core.Engine.keyLock = true; f.tick();
    assert.equal(tooltip.hidden, true);
    assert.deepEqual(f.core.World.curPos, position);
    assert.equal(f.core.World.water, water);
  } finally { await f.close(); }
});

test('used outposts are labeled until the next expedition and never offer supplies twice on one trip', async () => {
  const f = fixture();
  try {
    const world = f.core.World;
    const map = world.state!.map!, mask = world.state!.mask!;
    map[31][30] = map[30][29] = world.TILE.OUTPOST;
    map[32][30] = '.';
    mask[31][30] = mask[30][29] = true;
    const name = '临时补给点', depleted = '临时补给点（已搜刮）';
    const tooltip = f.doc.querySelector<HTMLElement>('.terrain-hover-name')!;
    const location = f.doc.querySelector<HTMLElement>('.terrain-player-place')!;
    const hover = (cell: [number, number]) => {
      f.setHit(cell);
      f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    };
    f.tick(120); hover([31, 30]);
    assert.match(tooltip.textContent!, /^临时补给点 ·/);
    assert.equal(tooltip.hasAttribute('data-used-outpost'), false);
    assert.equal(f.frames.at(-1)?.frame.cells[31][30]?.usedOutpost, undefined);

    const fullWater = world.water;
    world.setWater(1);
    f.canvas.click();
    assert.deepEqual(world.curPos, [31, 30]);
    assert.ok(f.core.Events.activeEvent());
    assert.equal(world.water, fullWater);
    assert.ok(f.doc.getElementById('take_cured-meat'));
    f.core.Events.endEvent(); f.tick(120);
    assert.equal(location.textContent, depleted);
    assert.equal(location.hasAttribute('data-used-outpost'), true);
    const nativePlayer = [...f.doc.querySelectorAll('#map .landmark')].find(marker => marker.firstChild?.textContent === '@');
    assert.match(nativePlayer?.querySelector('.tooltip')?.textContent ?? '', /已搜刮/);

    f.setHit([32, 30]); f.canvas.click(); f.tick(120);
    hover([31, 30]);
    assert.equal(tooltip.textContent, depleted + ' · X 31 / Y 30');
    assert.equal(tooltip.hasAttribute('data-used-outpost'), true);
    assert.equal(f.frames.at(-1)?.frame.cells[31][30]?.usedOutpost, true);
    assert.equal(f.doc.querySelector('#map [data-used-outpost] .tooltip')?.textContent, depleted);
    hover([30, 29]);
    assert.equal(tooltip.textContent, name + ' · X 30 / Y 29');
    assert.equal(tooltip.hasAttribute('data-used-outpost'), false);
    f.doc.querySelector<HTMLButtonElement>('.terrain-legend-toggle')!.click();
    assert.equal(f.doc.querySelector('.terrain-legend [data-used-outpost]')?.textContent, 'P' + depleted);
    f.doc.querySelector<HTMLButtonElement>('.terrain-legend-toggle')!.click();
    world.setWater(2); f.setHit([31, 30]); f.canvas.click();
    assert.deepEqual(world.curPos, [31, 30]);
    assert.equal(f.core.Events.activeEvent(), null);
    assert.equal(world.water, 2);

    world.goHome(); f.tick();
    world.onArrival?.(); f.core.Engine.activeModule = world; f.tick(120);
    assert.equal(f.frames.at(-1)?.frame.cells[31][30]?.label, name);
    assert.equal(f.frames.at(-1)?.frame.cells[31][30]?.usedOutpost, undefined);
    assert.equal(f.doc.querySelector('#map [data-used-outpost]'), null);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('the left map legend opens without moving and adds special landmarks only once seen', async () => {
  const f = fixture();
  try {
    const button = f.doc.querySelector<HTMLButtonElement>('.terrain-legend-toggle')!;
    const panel = f.doc.getElementById(button.getAttribute('aria-controls')!)!;
    const symbol = (glyph: string) => [...panel.querySelectorAll('dt')].find(entry => entry.textContent === glyph)?.nextElementSibling?.textContent;
    const position = [...f.core.World.curPos];
    f.core.World.state!.map![31][30] = 'R';
    f.core.World.state!.mask![31][30] = false;
    f.tick();
    assert.equal(button.closest('.terrain-map-status')?.firstElementChild, button.parentElement);
    assert.equal(panel.hidden, true);
    button.click();
    assert.equal(panel.hidden, false);
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(symbol('#'), '道路');
    assert.equal(symbol('R'), undefined);
    f.canvas.click();
    assert.equal(panel.hidden, true);
    assert.deepEqual(f.core.World.curPos, position);

    f.core.World.state!.mask![31][30] = true;
    f.tick();
    button.click();
    assert.equal(symbol('R'), landmarkName('R'));
    button.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(panel.hidden, true);
    assert.equal(f.doc.activeElement, button);
    assert.deepEqual(f.core.World.curPos, position);
  } finally { await f.close(); }
});

test('terrain hover, legend, route intel and native map use the same landmark name', async () => {
  const f = fixture();
  try {
    const [x, y] = [31, 30];
    const expedition = f.core.World.state!;
    expedition.map![x][y] = 'I';
    expedition.mask![x][y] = true;
    f.tick();
    f.setHit([x, y]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    const intel = reportDetails({ id: 'route-1', tile: 'I', x, y, distance: 1, detail: 'precise', sourceId: 1, verified: false });
    assert.equal(intel.landmark, landmarkName('I'));
    assert.equal(f.frames.at(-1)!.frame.cells[x][y]?.label, intel.landmark);
    assert.equal(f.doc.querySelector('.terrain-hover-name')!.textContent, `${intel.landmark} · X 31 / Y 30`);
    const resourceLegend = [...f.doc.querySelectorAll('.terrain-legend dt')].find(item => item.textContent === 'I');
    assert.equal(resourceLegend?.nextElementSibling?.textContent, intel.landmark);
    const nativeWorld = f.core.World as typeof f.core.World & { drawMap(): void };
    nativeWorld.drawMap();
    const nativeLandmark = [...f.doc.querySelectorAll('#map .landmark')]
      .find(item => item.firstChild?.textContent === 'I');
    assert.equal(nativeLandmark?.querySelector('.tooltip')?.textContent, intel.landmark);
    assert.equal(expedition.map![x][y], 'I');
  } finally { await f.close(); }
});

test('English terrain localizes supplies, landmarks and zoom without altering exploration state', async () => {
  const f = fixture(undefined, 'en');
  try {
    const expedition = f.core.World.state!;
    expedition.map![31][30] = 'I';
    expedition.mask![31][30] = true;
    const position = [...f.core.World.curPos], water = f.core.World.water;
    f.tick();
    assert.match(f.canvas.getAttribute('aria-label')!, /^Live city terrain map/);
    assert.equal(f.doc.querySelector('.terrain-health small')!.textContent, 'Health');
    assert.equal(f.doc.querySelector('.terrain-water small')!.textContent, 'Water');
    assert.equal(f.doc.querySelector('.terrain-capacity small')!.textContent, 'Pack space');
    assert.equal(f.doc.querySelector('.terrain-capacity strong')!.textContent!,
      `${Math.floor(f.core.Path.getFreeSpace())}/${f.core.Path.getCapacity()}`);
    assert.match(f.doc.querySelector('.terrain-coverage')!.textContent!, /^Explored \d+\.\d% · \d+ \/ \d+ tiles$/);
    assert.equal(f.doc.querySelector('.terrain-controls')!.getAttribute('aria-label'), 'Map zoom');
    assert.equal(f.doc.querySelector('.terrain-rations .terrain-supply-label')!.textContent, f.core.translate('cured meat'));
    assert.equal(f.doc.querySelector('.terrain-water .terrain-supply-rate')!.textContent, '−1 per step');
    assert.equal(f.doc.querySelector('.terrain-rations .terrain-supply-rate')!.textContent, '−1 every 2 steps');

    f.setHit([31, 30]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    const label = landmarkName('I', 'en');
    assert.ok(label);
    assert.equal(f.frames.at(-1)!.frame.cells[31][30]?.label, label);
    assert.equal(f.doc.querySelector('.terrain-hover-name')!.textContent, `${label} · X 31 / Y 30`);
    const resourceLegend = [...f.doc.querySelectorAll('.terrain-legend dt')].find(item => item.textContent === 'I');
    assert.equal(resourceLegend?.nextElementSibling?.textContent, label);
    f.setHit([0, 0]);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove'));
    assert.equal(f.doc.querySelector('.terrain-hover-name')!.textContent, 'Unexplored · X 0 / Y 0');

    const zoom = f.button('Zoom in ×4');
    assert.equal(zoom.dataset.mapZoom, '4');
    zoom.click(); f.tick();
    assert.equal(f.frames.at(-1)!.zoom, 4);
    assert.equal(zoom.getAttribute('aria-pressed'), 'true');
    const saved = JSON.parse(f.window.localStorage.getItem('district17-survival-state-v1')!) as NativeState;
    assert.equal(saved.config?.terrainZoom, 4);
    assert.equal(expedition.map![31][30], 'I');
    assert.deepEqual(f.core.World.curPos, position);
    assert.equal(f.core.World.water, water);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});


test('player location stays on the map and follows movement independently of hover', async () => {
  const f = fixture();
  try {
    const location = f.doc.querySelector('.terrain-player-location')!;
    assert.ok(f.doc.querySelector('.terrain-map')!.contains(location));
    assert.match(location.textContent!, /我们.*营地.*X 30 \/ Y 30/);
    f.canvas.click(); f.tick();
    assert.match(location.textContent!, /X 31 \/ Y 30/);
    const name = f.frames.at(-1)!.frame.cells[31][30]!.label;
    assert.equal(location.querySelector('.terrain-player-place')!.textContent, name);
    f.setHit([0, 0]); f.canvas.dispatchEvent(new f.window.MouseEvent('pointermove')); f.tick();
    assert.match(location.textContent!, /X 31 \/ Y 30/);
    f.canvas.dispatchEvent(new f.window.MouseEvent('pointerleave'));
    assert.match(location.textContent!, /X 31 \/ Y 30/);
  } finally { await f.close(); }
});
