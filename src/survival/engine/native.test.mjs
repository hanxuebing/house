import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { initializeNativeCore } from './dist/index.js';
import { baseTranslations, storyTranslations } from './dist/translations.js';
import { stateSegments, readStatePath, writeStatePath, removeStatePath } from './dist/state-path.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const original = path.join(project, 'public/survival');
const read = relative => fs.readFileSync(path.join(original, relative), 'utf8');

function host(options = {}) {
  const window = new Window({ url: 'http://127.0.0.1:4177/survival/' });
  window.document.write('<!doctype html><html><body><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div></body></html>');
  // Only unchanged third-party vendor libraries execute as JavaScript.
  window.eval(read('lib/jquery.min.js'));
  window.eval(read('lib/jquery.color-2.1.2.min.js'));
  const runtime = initializeNativeCore({ jquery: window.jQuery, window, document: window.document, ...options });
  // Match the shipped city adapter: audio files are not bundled, marketing is disabled.
  for (const name of Object.keys(runtime.AudioEngine)) if (typeof runtime.AudioEngine[name] === 'function') runtime.AudioEngine[name] = () => {};
  runtime.AudioEngine.isAudioContextRunning = () => true;
  runtime.Engine.event = () => {};
  runtime.Engine.isMobile = () => false;
  return {
    runtime, window, $: window.jQuery,
    async close() { runtime.dispose(); await window.happyDOM.close(); },
  };
}

test('closing an event cancels its entrance and synchronizes the UI without waiting for a fade', async () => {
  let notifications = 0;
  const game = host({ onEventEnd() {
    notifications++;
    assert.equal(game.runtime.Events.activeEvent(), null, 'notify after the event is removed');
    assert.equal(game.window.document.querySelector('.eventPanel'), null);
    assert.equal(game.runtime.Engine.keyLock, false);
  } });
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    const event = { title: '关闭测试', scenes: { start: { text: ['事件内容'], buttons: {} } } };
    for (let i = 0; i < 2; i++) {
      rt.Events.startEvent(event);
      const panel = rt.Events.eventPanel();
      const state = structuredClone(rt.State);
      assert.equal(panel[0].isConnected, true);
      rt.Events.endEvent();
      assert.equal(notifications, i + 1, 'UI updates in the same call, before the polling interval');
      assert.equal(panel[0].isConnected, false);
      assert.equal(panel.is(':animated'), false, 'no entrance or exit animation remains queued');
      assert.equal($.queue(panel[0], 'fx').length, 0);
      assert.equal(event.eventPanel, null);
      assert.equal(rt.Engine.tabNavigation, true);
      assert.equal(rt.Button.saveCooldown, true);
      assert.deepEqual(rt.State, state, 'closing retains resources and save data');
    }
    rt.Events.endEvent();
    assert.equal(notifications, 2, 'repeated closing does not repeat cleanup');
  } finally { await game.close(); }
});

test('new compiled TS factory has no ready side effect; explicit init and real fire action work', async () => {
  const game = host();
  try {
    const { runtime: rt, window } = game;
    assert.deepEqual(Object.keys(rt.State), []);
    assert.equal(window.document.getElementById('lightButton'), null);
    rt.Engine.init();
    assert.ok(window.document.getElementById('lightButton'));
    rt.Room.lightFire();
    assert.equal(rt.State.game.fire.value, 3);
    assert.equal(rt.$SM.get('stores.wood', true), 0);
    assert.equal(rt.translate('wood'), '废木材');
    assert.equal(window.Engine, undefined, 'simulation does not leak Engine into browser globals');
  } finally { await game.close(); }
});

test('selection prevention allows editable controls and text nodes without releasing native game drags', async () => {
  const game = host();
  try {
    const { runtime: rt, window } = game;
    const doc = window.document;
    const previousMouseDown = doc.onmousedown, previousSelectStart = doc.onselectstart;
    rt.Engine.init();
    const form = doc.createElement('div');
    form.innerHTML = '<input id="test-key" type="password"><input id="test-readonly" readonly value="export"><textarea id="test-proposal">text</textarea><select id="test-select"><option>one</option></select><div contenteditable="true"><span id="test-editable">editable</span><span id="test-fixed" contenteditable="false">fixed</span></div><div id="test-game" class="button">game</div><span id="test-menu" class="menuBtn">menu</span>';
    doc.body.append(form);
    const blocked = (target, type) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      // Happy DOM does not apply the browser's return-false cancellation for
      // document IDL handlers. Check that actual handler contract directly.
      return doc['on' + type](event) === false;
    };
    for (const type of ['mousedown', 'selectstart']) {
      for (const id of ['test-key', 'test-readonly', 'test-proposal', 'test-select', 'test-editable', 'test-menu']) {
        assert.equal(blocked(doc.getElementById(id), type), false, id + ' ' + type);
      }
      assert.equal(blocked(doc.getElementById('test-proposal').firstChild, type), false, 'text nodes inherit editor behavior');
      assert.equal(blocked(doc.getElementById('test-editable').firstChild, type), false);
      assert.equal(blocked(doc.getElementById('test-fixed').firstChild, type), true, 'non-editable islands retain selection prevention');
      assert.equal(blocked(doc.getElementById('test-game'), type), true);
    }
    rt.Engine.enableSelection();
    assert.equal(blocked(doc.getElementById('test-game'), 'mousedown'), false);
    rt.Engine.disableSelection();
    assert.equal(blocked(doc.getElementById('test-game'), 'mousedown'), true);
    assert.equal(blocked(doc.getElementById('test-key'), 'mousedown'), false);
    rt.dispose();
    assert.equal(doc.onmousedown, previousMouseDown);
    assert.equal(doc.onselectstart, previousSelectStart);
  } finally { await game.close(); }
});

test('complete original Chinese dictionaries and District 17 source-key overrides are retained', () => {
  const parse = relative => JSON.parse(read(relative).split('_.setTranslation(')[1].trim().replace(/\);\s*$/, ''));
  assert.deepEqual(baseTranslations, parse('lang/zh_cn/strings.js'));
  const legacyStory = parse('adaptation/story-translation.js');
  const expectedStory = Object.fromEntries(Object.entries(legacyStory).map(([key, label]) => [key, label.replaceAll('燃材', '废木材')]));
  assert.deepEqual(storyTranslations, expectedStory);
});

test('live State replacement, dynamic bracket paths, clamping and exports preserve save schema', async () => {
  const game = host();
  try {
    const { runtime: rt, window } = game;
    rt.Engine.init();
    const previous = rt.State;
    const next = structuredClone(previous);
    next.stores.wood = 42;
    next.emberSociety = { seed: 7, roster: [{ id: 'old-resident' }] };
    next.district17 = { notes: '保留未知存档扩展' };
    rt.replaceState(next);
    assert.notEqual(rt.State, previous);
    rt.$SM.add('stores.wood', -2, true);
    rt.$SM.set('stores["cured meat"]', 3, true);
    assert.equal(rt.State.stores.wood, 40);
    assert.equal(previous.stores.wood, undefined);
    assert.equal(rt.$SM.get("stores['cured meat']"), 3);
    rt.$SM.set('stores.wood', -30, true);
    assert.equal(rt.State.stores.wood, 0);
    rt.$SM.set('config.testFalse', false, true);
    assert.equal(rt.$SM.get('config.testFalse', true), 0);
    rt.$SM.set('game.buildings', {}, true);
    assert.deepEqual(rt.$SM.get('game.buildings', true), {});
    rt.Engine.saveGame();
    const saved = JSON.parse(window.localStorage['district17-survival-state-v1']);
    assert.deepEqual(saved.emberSociety, next.emberSociety);
    assert.deepEqual(saved.district17, next.district17);
    const exported = rt.Engine.export64();
    assert.ok(exported.length > 20);
    assert.equal(window.c2, undefined, 'Base64 decoding variables remain local');
    assert.ok(rt.translate('hp: {0}/{1}', 3, 10).includes('3/10'));
  } finally { await game.close(); }
});

test('rejecting an invalid import keeps the saved run and allows a corrected code in the same dialog', async () => {
  const game = host();
  try {
    const { runtime: rt, window, $ } = game;
    const key = 'district17-survival-state-v1';
    let reloads = 0;
    window.location.reload = () => reloads++;
    rt.Engine.init();
    rt.Room.lightFire();
    rt.$SM.set('stores.wood', 42);
    const saved = window.localStorage.getItem(key);
    const menu = $('.menuBtn').filter((_, el) => $(el).text() === rt.translate('save.'));
    menu.click();
    $('#import').click();
    $('#yes').click();
    const input = $('#event textarea');
    const badMap = { version: 1.3, features: { location: { room: true, world: true } }, game: { world: { map: [], mask: [] } } };
    for (const bad of ['not-a-valid-save', '', btoa('null'), btoa('[]'), btoa('{}'),
      btoa('{"version":1.3,"game":[]}'), btoa(JSON.stringify(badMap))]) {
      input.val(bad);
      $('#okay').click();
      assert.equal(window.localStorage.getItem(key), saved);
      assert.equal(reloads, 0);
      assert.equal(input[0].isConnected, true);
      assert.equal(input.val(), bad);
      assert.match($('#import-save-error').text(), /存档代码无效/);
    }
    const legacy = { version: 1.2, room: { builder: 4 }, stores: { wood: 79 } };
    input.val(btoa(JSON.stringify(legacy)));
    $('#okay').click();
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)), legacy);
    assert.equal(reloads, 1);
    rt.Engine.loadGame();
    assert.equal(rt.State.game.builder.level, 4);
    assert.equal(rt.State.stores.wood, 79);
  } finally { await game.close(); }
});

test('typed dynamic path helper handles arrays, spaced resources and removes only the selected branch', () => {
  const state = { stores: {}, game: { world: { mask: [[false]] } } };
  assert.deepEqual(stateSegments('stores["cured meat"]'), ['stores', 'cured meat']);
  writeStatePath(state, 'stores["cured meat"]', 5);
  writeStatePath(state, 'game.world.mask[0][0]', true);
  assert.equal(readStatePath(state, "stores['cured meat']"), 5);
  assert.equal(state.game.world.mask[0][0], true);
  removeStatePath(state, 'stores["cured meat"]');
  assert.equal(readStatePath(state, 'stores["cured meat"]'), undefined);
  assert.equal(state.game.world.mask[0][0], true);
  assert.throws(() => writeStatePath(state, '__proto__.polluted', true));
  assert.equal({}.polluted, undefined);
});

test('compiled native map generation, medicine consumption and safe return retain their real rules', async () => {
  const game = host();
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.Path.init();
    const map = rt.State.game.world.map;
    assert.equal(map.length, 61);
    assert.ok(map.every(row => row.length === 61));
    assert.equal(map[30][30], rt.World.TILE.VILLAGE);
    for (const tile of ['I', 'C', 'S', 'W', 'X']) assert.equal(rt.World.mapSearch(tile, map).length, 1, tile);
    rt.Path.outfit = { medicine: 2, 'cured meat': 4 };
    rt.World.health = 3;
    rt.Events.doHeal('medicine', 20, $('<div>'));
    assert.equal(rt.Path.outfit.medicine, 1);
    assert.equal(rt.World.health, rt.World.getMaxHealth());
    const priorMask = structuredClone(rt.State.game.world.mask);
    rt.World.state = structuredClone(rt.State.game.world);
    rt.World.state.mask[0][0] = true;
    rt.Path.outfit = { wood: 7, 'cured meat': 2 };
    rt.World.goHome();
    assert.equal(rt.State.game.world.mask[0][0], true);
    assert.equal(rt.State.stores.wood, 7);
    assert.equal(rt.World.state, null);
    rt.State.game.world.mask = priorMask;
    rt.World.state = structuredClone(rt.State.game.world);
    rt.World.state.mask[0][0] = true;
    rt.World.dead = false;
    rt.Path.outfit = { wood: 9 };
    rt.World.die();
    assert.equal(rt.State.game.world.mask[0][0], undefined);
    assert.equal(Object.keys(rt.Path.outfit).length, 0);
    assert.equal(rt.State.stores.wood, 7);
  } finally { await game.close(); }
});

test('map clicks keep all four movement directions under uniform terminal scaling', async () => {
  const game = host();
  try {
    const { runtime: rt, window, $ } = game;
    const map = window.document.createElement('div');
    map.id = 'map'; map.style.cssText = 'width:600px;height:500px';
    window.document.body.append(map);
    rt.World.curPos = [24, 36];
    const calls = [];
    for (const direction of ['North', 'South', 'West', 'East']) rt.World['move' + direction] = () => calls.push(direction);
    for (const scale of [0.25, 0.5, 1, 1.5]) {
      map.getBoundingClientRect = () => ({left:150,top:75,width:600*scale,height:500*scale});
      const x = 150 + $(map).width() * scale * 24 / 60;
      const y = 75 + $(map).height() * scale * 36 / 60;
      for (const [dx,dy] of [[0,-20],[0,20],[-20,0],[20,0]]) rt.World.click({pageX:x+dx,pageY:y+dy});
      assert.deepEqual(calls.splice(0), ['North','South','West','East']);
    }
  } finally { await game.close(); }
});

test('population, production inputs, late ship repairs and fabricator operate in the new engine', async () => {
  const game = host();
  try {
    const { runtime: rt, $, window } = game;
    rt.Engine.init();
    rt.Outside.init();
    rt.$SM.set('game.buildings.hut', 2, true);
    assert.equal(rt.Outside.getMaxPopulation(), 8);
    rt.Outside.increasePopulation();
    assert.ok(rt.State.game.population > 0 && rt.State.game.population <= 8);
    rt.State.stores = { wood: 5, meat: 5, 'alien alloy': 5 };
    rt.State.income = { charcutier: { delay: 10, stores: { wood: -5, meat: -5, 'cured meat': 1 } } };
    rt.$SM.collectIncome();
    assert.equal(rt.State.stores.wood, 0);
    assert.equal(rt.State.stores.meat, 0);
    assert.equal(rt.State.stores['cured meat'], 1);
    rt.Ship.init();
    assert.ok(window.document.getElementById('shipPanel'));
    rt.Ship.reinforceHull();
    rt.Ship.upgradeEngine();
    assert.equal(rt.State.game.spaceShip.hull, 1);
    assert.equal(rt.State.game.spaceShip.thrusters, 2);
    assert.equal(rt.State.stores['alien alloy'], 3);
    rt.Fabricator.init();
    assert.ok(window.document.getElementById('fabricatorPanel'));
    rt.Fabricator.fabricate($('<div>').attr('fabricateThing', 'energy blade'));
    assert.equal(rt.State.stores['energy blade'], 1);
    assert.equal(rt.State.stores['alien alloy'], 2);
    await rt.Space.showExpansionEnding(); // The non-beacon branch resolves immediately.
  } finally { await game.close(); }
});

test('new compiled combat opens its real panel, creates attack controls and settles damage', async () => {
  const game = host();
  try {
    const { runtime: rt, $, window } = game;
    rt.Engine.init();
    rt.Path.init();
    rt.Path.outfit = { medicine: 1, 'cured meat': 2 };
    rt.World.health = 10;
    rt.Engine.activeModule = rt.World;
    rt.Events.startEvent({
      title: 'Combat fixture',
      scenes: { start: { combat: true, enemy: 'fixture', enemyName: '测试敌人', chara: 'G', damage: 1, health: 10, hit: 1, attackDelay: 60, loot: {} } },
    });
    assert.equal(rt.Events.activeScene, 'start');
    assert.ok(window.document.getElementById('attack_fists'));
    assert.equal($('#enemy').data('hp'), 10);
    rt.Events.damage($('#wanderer'), $('#enemy'), 2, 'melee', () => {});
    assert.equal($('#enemy').data('hp'), 8);
    assert.equal($('#wanderer').data('hp'), 10);
  } finally { await game.close(); }
});

function baselineCore() {
  const $ = arg => undefined; // Ignore only the legacy auto-ready callback in the comparison fixture.
  const context = { $, jQuery: $, console, _: value => value };
  context.window = context;
  vm.createContext(context);
  const receipt = JSON.parse(fs.readFileSync(path.join(project, 'src/survival/engine/source-receipt.json')));
  for (const file of receipt.files) vm.runInContext(read(file), context, { filename: file });
  return { ...context, Fabricator: vm.runInContext('Fabricator', context) };
}
const translatedFields = new Set(['name', 'title', 'text', 'desc', 'notify', 'notification', 'buildMsg', 'maxMsg', 'availableMsg', 'deathMessage', 'enemyName', 'verb', 'label']);
function rulesOnly(value) {
  if (typeof value === 'function') return '[callback]';
  if (Array.isArray(value)) return Array.from(value, rulesOnly);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !translatedFields.has(key)).map(([key, child]) => [key, rulesOnly(child)]));
  return value;
}
test('every active event, scene, weighted branch, recipe and weapon matches the original native catalogs', async () => {
  const game = host();
  try {
    const before = baselineCore(), after = game.runtime;
    for (const catalog of ['Global', 'Room', 'Outside', 'Encounters', 'Setpieces', 'Executioner']) {
      assert.deepEqual(rulesOnly(after.Events[catalog]), rulesOnly(before.Events[catalog]), catalog);
    }
    for (const [module, catalog] of [['Room', 'Craftables'], ['Room', 'TradeGoods'], ['World', 'Weapons'], ['Outside', '_INCOME'], ['Fabricator', 'Craftables']]) {
      assert.deepEqual(rulesOnly(after[module][catalog]), rulesOnly(before[module][catalog]), module + '.' + catalog);
    }
  } finally { await game.close(); }
});

test('dispose cancels native timers, removes owned menus and supports an isolated fresh factory', async () => {
  const game = host();
  try {
    const { runtime: rt, window, $ } = game;
    rt.Engine.init();
    let fired = 0;
    rt.Engine.setTimeout(() => fired++, 10);
    rt.Engine.setInterval(() => fired++, 10);
    const lateAnimationCompletion = () => {
      assert.equal(rt.Engine.setTimeout(() => fired++, 1), 0);
      assert.equal(rt.Engine.setInterval(() => fired++, 1), 0);
    };
    assert.equal(window.document.querySelectorAll('.menu').length, 1);
    rt.dispose();
    rt.dispose();
    // Mirrors a queued jQuery.animate completion arriving after Vue unmount.
    lateAnimationCompletion();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(fired, 0);
    assert.equal(window.document.querySelectorAll('.menu').length, 0);
    assert.equal($.Dispatch, undefined);
    const second = initializeNativeCore({ jquery: $, window, document: window.document });
    assert.deepEqual(Object.keys(second.State), []);
    second.replaceState({ version: 1.3, stores: { wood: 9 } });
    assert.notEqual(second.State, rt.State);
    second.dispose();
  } finally { await game.close(); }
});
