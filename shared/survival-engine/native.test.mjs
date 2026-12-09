import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, landmarkName, message, term } from './dist/index.js';
import { stateSegments, readStatePath, writeStatePath, removeStatePath } from './dist/state-path.js';
import { carriedItems, expeditionItemChanges } from './dist/expedition-outcome.js';

test('expedition item quantities are positive, precise and relative to the departed loadout', () => {
  const departure = carriedItems({ 'cured meat': 5, medicine: 2, torch: 1, wood: 0, iron: Infinity });
  const returned = carriedItems({ 'cured meat': 3.7, medicine: 2, steel: 4, torch: 0, iron: NaN });
  const { gained, lost } = expeditionItemChanges(departure, returned);
  assert.deepEqual({ ...gained }, { steel: 4 });
  assert.deepEqual({ ...lost }, { 'cured meat': 1.3, torch: 1 });
});

test('the construction, crafting and trading panel has a matching title and hint in both languages', () => {
  for (const [locale, title] of [['zh-Hans', '建设制作与交易'], ['en', 'Build, craft, and trade']]) {
    assert.equal(message(locale, 'ui.workspace.title.room'), title);
    assert.equal(message(locale, 'hint.workspace.build.title'), title);
    assert.ok(message(locale, 'ui.opening.traps.first').includes(title));
  }
});

const readVendor = file => fs.readFileSync(new URL('../../frontend/game/public/survival/lib/' + file, import.meta.url), 'utf8');

function host(options = {}) {
  const window = new Window({ url: 'http://127.0.0.1:4177/' });
  window.document.write('<!doctype html><html><body><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div></body></html>');
  // Only unchanged third-party vendor libraries execute as JavaScript.
  window.eval(readVendor('jquery.min.js'));
  window.eval(readVendor('jquery.color-2.1.2.min.js'));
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

test('the English Field Log translates room conditions from a Chinese save and subsequent actions', async () => {
  const original = host({ locale: 'zh-Hans' });
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt, $ } = game;
    const key = 'district17-survival-state-v1';
    original.runtime.Engine.init();
    const save = original.window.localStorage.getItem(key);
    assert.ok(save);
    assert.equal(JSON.parse(save).game.temperature.text, '寒冷刺骨');
    game.window.localStorage.setItem(key, save);
    rt.Engine.init();
    const log = () => $('#notifications .notification').toArray().map(row => row.textContent);
    assert.ok(log().includes('The duty room is freezing.'));
    assert.ok(log().includes('The stove fire is out.'));
    assert.equal(rt.State.game.temperature.text, '寒冷刺骨');
    $('#lightButton').click();
    assert.equal(rt.State.game.fire.value, 3);
    assert.ok(log().includes('Firelight spills through the shattered window onto the empty street.'));
    const ambush = rt.Events.Encounters.find(event => event.title === rt.translate('A Snarling Beast'));
    assert.ok(ambush);
    rt.Path.init();
    rt.Path.outfit = {};
    rt.World.health = 8;
    rt.Events.startEvent(ambush);
    assert.ok(log().includes('A rogue mech beast leaps out of the underbrush.'));
    assert.doesNotMatch(log().join('\n'), /\p{Script=Han}|\{term:/u);
  } finally { await game.close(); await original.close(); }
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

test('split language packs contain matching IDs, resolvable terms and equivalent placeholders', async () => {
  const { formatTermReferences } = await import('./dist/index.js');
  const placeholders = text => [...text.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
  for (const group of ['terms', 'ui', 'events', 'swamp', 'item-help', 'engine', 'actions', 'shell', 'dialogs', 'hints', 'map', 'story', 'flight', 'camp-events', 'native-log', 'field-log', 'resident', 'camp-scene', 'resident-dialog', 'lin-cen', 'expedition-districts', 'expedition-sites', 'expedition-encounters', 'camp-extra-events', 'native-ui', 'native-menu']) {
    const { default: zh } = await import('./dist/i18n/locales/zh-Hans/' + group + '.js');
    const { default: en } = await import('./dist/i18n/locales/en/' + group + '.js');
    assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), group);
    for (const [locale, catalog] of [['zh-Hans', zh], ['en', en]]) {
      for (const [id, value] of Object.entries(catalog)) {
        assert.doesNotMatch(formatTermReferences(value, locale), /\{term:/, id);
        assert.deepEqual(placeholders(value), placeholders(zh[id]), id);
      }
    }
  }
});

test('bilingual catalogs resolve original income and health keys from an existing save', async () => {
  for (const locale of ['zh-Hans', 'en']) {
    const game = host({ locale });
    try {
      const { runtime: rt, window, $ } = game;
      const income = {
        builder: { delay: 10, stores: { wood: 2 } },
        thieves: { delay: 10, stores: { wood: -10 } },
      };
      window.localStorage.setItem('district17-survival-state-v1', JSON.stringify({
        version: 1.3, stores: { wood: 100 }, game: {}, income,
      }));
      rt.Engine.init();
      assert.deepEqual(rt.State.income.builder, income.builder);
      assert.deepEqual(rt.State.income.thieves, income.thieves);
      assert.equal(rt.translate('builder'), locale === 'en' ? 'woman who fixes things' : '会修东西的女人');
      assert.equal(rt.translate('thieves'), term('person.thief', locale));
      const button = new rt.Button.Button({ id: 'health-cost', text: '', cost: { hp: 10 } });
      assert.equal(button.find('[data-resource-key="hp"]').text(), locale === 'en' ? 'HP' : '生命');
      assert.equal(rt.State.game.temperature.text, '寒冷刺骨');
      assert.equal(rt.State.game.fire.text, '熄灭了');
      assert.equal(rt.translate('freezing'), locale === 'en' ? 'freezing' : '寒冷刺骨');
      assert.equal(rt.translate('restart.'), locale === 'en' ? 'New game' : '新的一局');
      assert.equal(rt.translate('unknown save extension'), 'unknown save extension');
      assert.equal(rt.translate('{0}:{1}', 2, 10), '2:10');
    } finally { await game.close(); }
  }
});

test('English events localize camp and expedition branches and render native choices', async () => {
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt } = game;
    const english = (text, path) => {
      if (typeof text === 'string') assert.doesNotMatch(text, /\p{Script=Han}|\{term:|\{\d+\}/u, path);
    };
    for (const group of ['Setpieces', 'Executioner', 'Encounters', 'Global', 'Room', 'Outside']) {
      for (const [eventId, event] of Object.entries(rt.Events[group])) {
        english(event.title, eventId);
        for (const [sceneId, scene] of Object.entries(event.scenes)) {
          const path = `${group}/${eventId}/${sceneId}`;
          for (const text of scene.text ?? []) english(text, path);
          for (const field of ['notification', 'enemyName', 'deathMessage']) english(scene[field], path);
          for (const [buttonId, button] of Object.entries(scene.buttons ?? {})) {
            english(button.text, `${path}/${buttonId}`);
            english(button.notification, `${path}/${buttonId}`);
          }
        }
      }
    }
    rt.Engine.init();
    rt.Events.startEvent(rt.Events.Setpieces.cave);
    const panel = rt.Events.eventPanel();
    assert.equal(panel.find('.eventTitle').text(), landmarkName('V', 'en'));
    assert.match(panel.find('#description').text(), /A wide, dark opening leads into the/);
    assert.match(panel.find('#enter').text(), /go inside/i);
    assert.deepEqual(rt.Events.Setpieces.cave.scenes.start.buttons.enter.cost, { torch: 1 });
    assert.equal(rt.Events.Executioner['executioner-command'].title, term('place.mothershipCommand', 'en'));
    assert.equal(rt.translate('command deck'), term('place.mothershipCommand', 'en'));
  } finally { await game.close(); }
});

test('English native backpack shows the equipped armor and localized recovery tooltip', async () => {
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.State.stores['i armour'] = 1;
    rt.State.stores['cured meat'] = 2;
    rt.Path.init();
    rt.Path.updateOutfitting();
    assert.equal($('#armourRow .row_key').text(), 'My armor');
    assert.equal($('#armourRow .row_val').text(), term('item.i armour', 'en'));
    assert.match($('#outfit_row_cured-meat .tooltip').text(), /Restores \d+ HP/);
    assert.equal(rt.State.stores['i armour'], 1);
    assert.equal(rt.State.stores['cured meat'], 2);
  } finally { await game.close(); }
});

test('native camp actions immediately log results without leaving outfitting', async () => {
  const game = host();
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.$SM.set('stores.wood', 30);
    rt.$SM.set('game.buildings.trap', 1);
    rt.$SM.set('stores.bait', 1);
    rt.$SM.set('stores["cured meat"]', 5);
    rt.$SM.set('outfit', { 'cured meat': 2 });
    rt.Path.init();
    rt.Engine.activeModule = rt.Path;
    rt.Path.updateOutfitting();
    rt.Room.lightFire();
    rt.Outside.gatherWood();
    rt.Outside.checkTraps();
    assert.equal(rt.State.stores.wood, 35);
    assert.equal(rt.State.stores.bait, 0);
    assert.equal(rt.State.game.outside.seenForest, true);
    const log = $('.notification').text();
    assert.ok(log.includes(rt.translate('log.native.room.firelight')));
    assert.ok(log.includes(rt.translate('log.native.camp.graySky')));
    assert.ok(log.includes(rt.translate('log.native.camp.gatherWood')));
    assert.ok(log.includes(rt.translate('log.native.trap.harvest', 'TEST').split('TEST')[0]));
    rt.$SM.add('stores["cured meat"]', 1);
    assert.equal($('#outfit_row_cured-meat .outfitRemaining').text(), rt.translate('ui.native.outfit.stockRemaining', 4));
    assert.deepEqual(rt.State.outfit, { 'cured meat': 2 });
    assert.equal(rt.Engine.activeModule, rt.Path);
  } finally { await game.close(); }
});

test('outfitting shows stock left after packing, including zero, without deducting supplies', async () => {
  for (const [locale, stockLabel] of [['zh-Hans', '库存剩余：'], ['en', 'Stock remaining: ']]) {
    const game = host({ locale });
    try {
      const { runtime: rt, $ } = game;
      rt.Engine.init();
      rt.State.stores['cured meat'] = 5;
      rt.State.outfit = { 'cured meat': 2 };
      rt.Path.init();
      rt.Engine.activeModule = rt.Path;
      rt.Path.updateOutfitting();
      const row = $('#outfit_row_cured-meat');
      const list = $('#outfitList');
      assert.equal(row.parent()[0], list[0]);
      assert.equal(list.attr('tabindex'), '0', 'the scrolling list is keyboard reachable');
      assert.equal(list.attr('aria-label'), message(locale, 'ui.native.outfit.supplies'));
      assert.equal($('#embarkButton').parent()[0], $('#pathScroller')[0], 'departure stays outside the scrolling list');
      const check = (packed, stock) => {
        assert.equal(row.find('.row_val > span').text(), String(packed));
        assert.equal(row.children('.outfitRemaining').text(), stockLabel + (stock - packed));
        assert.equal(row.find('.tooltip .numAvailable').text(), String(stock - packed));
        assert.equal(rt.State.stores['cured meat'], stock);
      };
      check(2, 5);
      row.find('.upManyBtn').trigger('click');
      check(5, 5);
      assert.equal(row.find('.upBtn').hasClass('disabled'), true);
      row.find('.dnBtn').trigger('click');
      check(4, 5);
      assert.equal(row.find('.upBtn').hasClass('disabled'), false);
      row.find('.dnManyBtn').trigger('click');
      check(0, 5);

      rt.State.stores['cured meat'] = 6;
      rt.$SM.fireUpdate('income');
      check(0, 6);
    } finally { await game.close(); }
  }
});

test('English ignition and the B.W.O trade dialog keep their action keys while translating controls', async () => {
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    assert.match($('#lightButton').text(), /^Light the stove/);
    $('#lightButton').click();
    assert.equal(rt.State.game.fire.value, 3);
    const trader = rt.Events.Room.find(event => event.title === rt.translate('The Nomad'));
    assert.ok(trader);
    rt.Events.startEvent(trader);
    assert.match($('#buyScales').text(), /^Buy metal sheets/);
    assert.match($('#buyTeeth').text(), /^Buy salvaged parts/);
    assert.match($('#buyBait').text(), /^Buy bait/);
    assert.match($('#buyCompass').text(), /^Buy a handheld navigator/);
    assert.match($('#goodbye').text(), /^Say goodbye/);
    assert.deepEqual(trader.scenes.start.buttons.buyScales.cost, { fur: 100 });
  } finally { await game.close(); }
});

test('English camp event branches and perk readouts share a complete localized catalog', async () => {
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt } = game;
    const titles = new Set(['Noises', 'The Scout', 'The Master', 'The Sick Man', 'A Ruined Trap', 'Fire', 'Sickness', 'Plague', 'A Beast Attack', 'A Military Raid'].map(key => rt.translate(key)));
    const events = [...rt.Events.Room, ...rt.Events.Outside].filter(event => titles.has(event.title));
    assert.equal(events.length, 11);
    const assertEnglish = (copy, location) => {
      if (!copy) return;
      assert.doesNotMatch(copy, /\p{Script=Han}|\{term:/u, location);
    };
    for (const event of events) {
      assertEnglish(event.title, event.title);
      for (const [id, scene] of Object.entries(event.scenes)) {
        const location = event.title + '/' + id;
        for (const line of scene.text ?? []) assertEnglish(line, location);
        assertEnglish(scene.notification, location);
        for (const button of Object.values(scene.buttons ?? {})) {
          assertEnglish(button.text, location);
          assertEnglish(button.notification, location);
        }
      }
    }
    for (const perk of Object.values(rt.Engine.Perks)) {
      assertEnglish(perk.name, perk.name);
      assertEnglish(perk.desc, perk.name);
      assertEnglish(perk.notify, perk.name);
    }
    assert.equal(rt.Events.Outside.find(event => event.title === rt.translate('A Ruined Trap')).scenes.start.buttons.track.text, 'Follow the tracks');
    assert.equal(events.find(event => event.title === rt.translate('The Master')).scenes.agree.buttons.nothing.text, 'Skip the lesson');
    assert.equal(rt.translate('nothing'), 'Drop nothing');
  } finally { await game.close(); }
});

test('the access chip name reaches old inventory, trap rewards and paid dialogue in both locales', async () => {
  for (const [locale, name] of [['zh_cn', '通行芯片'], ['en', 'access chip']]) {
    const game = host({ locale });
    try {
      const { runtime: rt, window, $ } = game;
      const saveKey = 'district17-survival-state-v1';
      window.localStorage.setItem(saveKey, JSON.stringify({
        version: 1.3, stores: { charm: 2, wood: 100 }, game: {}, district17: { custom: 'keep' }
      }));
      rt.Engine.init();
      assert.equal($('#row_charm .row_key').text(), name);

      rt.Engine.activeModule = rt.Outside;
      rt.$SM.set('game.buildings["trap"]', 1);
      const originalRandom = Math.random;
      try {
        Math.random = () => 0.999;
        rt.Outside.checkTraps();
      } finally { Math.random = originalRandom; }
      const trapLog = locale === 'en' ? 'The sensor traps caught access chip +1.' : '感应陷阱捕获到 通行芯片 +1.';
      const notification = $('#notifications .notification').first();
      assert.equal(notification.text(), trapLog);
      assert.equal(notification.find('.field-log-quantity[data-direction="increase"]').text(), '+1');
      assert.equal(rt.State.stores.charm, 3);

      rt.World.init();
      rt.World.state = structuredClone(rt.State.game.world);
      rt.World.curPos = [30, 30];
      rt.Path.outfit = { charm: 1 };
      rt.Engine.activeModule = rt.World;
      rt.Events.startEvent(rt.Events.Setpieces.swamp);
      assert.equal(rt.Events.eventPanel().find('.eventTitle').text(), landmarkName('M', locale));
      rt.Events.eventPanel().find('#enter').trigger('click');
      const cost = rt.Events.eventPanel().find('#talk .row_key');
      assert.equal(cost.attr('data-resource-key'), 'charm');
      assert.equal(cost.text(), name);
      rt.Events.eventPanel().find('#talk').trigger('click');
      assert.equal(rt.Events.activeScene, 'talk');
      const description = rt.Events.eventPanel().find('#description').text();
      const lesson = rt.translate('event.swamp.talk.rationLesson');
      assert.ok(description.includes(name));
      assert.ok(description.includes(lesson));
      assert.ok(lesson.includes(term('item.cured meat', locale)));
      assert.equal(rt.Path.outfit.charm, 0);
      assert.equal(rt.State.character.perks.gastronome, true);

      rt.Engine.saveGame();
      const saved = JSON.parse(window.localStorage.getItem(saveKey));
      assert.equal(saved.stores.charm, 3);
      assert.equal(Object.hasOwn(saved.stores, name), false);
      assert.deepEqual(saved.district17, { custom: 'keep' });
    } finally { await game.close(); }
  }
});

test('building and blueprint notices use shared terms while rewards still use their original keys', async () => {
  for (const locale of ['zh_cn', 'en']) {
    const game = host({ locale });
    try {
      const { runtime: rt, $ } = game;
      rt.Engine.init();
      rt.$SM.set('game.temperature.value', 3, true);
      rt.State.stores = { wood: 1800, iron: 100, coal: 0, meat: 60 };
      const notifications = [];
      rt.Notifications.notify = (_module, message) => notifications.push(message);
      assert.equal(rt.Room.build($('<div>').attr('buildThing', 'steelworks')), false);
      assert.equal(notifications.pop(), rt.translate('not enough {0}', term('item.coal', locale)));
      assert.equal(rt.State.stores.wood, 1800);

      rt.Room.build($('<div>').attr('buildThing', 'smokehouse'));
      assert.equal(rt.State.game.buildings.smokehouse, 1);
      assert.equal(rt.State.stores['cured meat'], undefined);
      assert.ok(notifications.some(message => message.includes(term('building.smokehouse', locale))));

      rt.Path.outfit = { 'glowstone blueprint': 1 };
      rt.World.redeemBlueprints();
      assert.equal(rt.State.character.blueprints.glowstone, true);
      assert.equal(rt.Path.outfit['glowstone blueprint'], undefined);
      assert.ok(notifications.at(-1).includes(term('building.fabricator', locale)));
      assert.equal(rt.translate('glowstone'), rt.translate('glow stone'));
      assert.ok(rt.translate('glowstone blueprint').includes(term('item.glowstone', locale)));
    } finally { await game.close(); }
  }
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

test('save requests write only when the stored snapshot differs', async () => {
  const game = host();
  try {
    const { runtime: rt, window } = game;
    rt.Engine.init();
    const storage = window.localStorage;
    const key = 'district17-survival-state-v1';
    const setItem = storage.setItem.bind(storage);
    let writes = 0;
    Object.defineProperty(storage, 'setItem', { configurable: true, value(name, value) {
      if (name === key) writes++;
      setItem(name, value);
    } });

    rt.$SM.set('stores.wood', 23);
    assert.equal(JSON.parse(storage.getItem(key)).stores.wood, 23);
    assert.equal(writes, 1);

    rt.Notifications.notify(null, 'A notification with unchanged state');
    rt.$SM.set('stores.wood', 23);
    rt.Engine.saveGame();
    assert.equal(writes, 1);

    storage.removeItem(key);
    rt.Engine.saveGame();
    assert.equal(writes, 2);
    assert.equal(JSON.parse(storage.getItem(key)).stores.wood, 23);
  } finally { await game.close(); }
});

test('rejecting an invalid import keeps the saved run and allows a corrected code in the same dialog', async () => {
  const actions = [];
  const game = host({ onPlayerAction: (...args) => actions.push(args) });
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
      assert.deepEqual(actions, []);
      assert.equal(input[0].isConnected, true);
      assert.equal(input.val(), bad);
      assert.match($('#import-save-error').text(), /存档代码无效/);
    }
    const legacy = { version: 1.2, room: { builder: 4 }, stores: { wood: 79 } };
    input.val(btoa(JSON.stringify(legacy)));
    $('#okay').click();
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)), legacy);
    assert.equal(reloads, 1);
    assert.deepEqual(actions, [['save-import']]);
    rt.Engine.loadGame();
    assert.equal(rt.State.game.builder.level, 4);
    assert.equal(rt.State.stores.wood, 79);
  } finally { await game.close(); }
});

test('copy all confirms the complete save briefly and selects it if clipboard access fails', async () => {
  const exports = [];
  const game = host({ onSaveExport: (...args) => exports.push(args) });
  try {
    const { runtime: rt, window, $ } = game;
    const writes = [];
    let clipboardDenied = false;
    Object.defineProperty(window.navigator, 'clipboard', { value: {
      async writeText(text) {
        if (clipboardDenied) throw new Error('Clipboard denied');
        writes.push(text);
      },
    } });
    rt.Engine.init();
    $('.menuBtn').filter((_, el) => $(el).text() === rt.translate('save.')).click();
    assert.deepEqual(exports, [], 'opening the menu does not report an export');
    $('#export').click();
    assert.deepEqual(exports, [[]], 'showing the export code reports only the action');
    const field = $('#event textarea')[0];
    const copy = $('#copy-save-code');
    assert.equal(copy.text(), '复制全部');
    assert.ok(field.readOnly && field.value.length > 0);
    field.setSelectionRange(0, 2);
    copy.click();
    await Promise.resolve();
    assert.deepEqual(writes, [field.value]);
    const status = $('#export-save-status');
    assert.equal(status.attr('role'), 'status');
    assert.equal(status.text(), '复制成功');
    await new Promise(resolve => window.setTimeout(resolve, 2600));
    assert.equal(status.text(), '');

    clipboardDenied = true;
    copy.click();
    await Promise.resolve();
    assert.equal(window.document.activeElement, field);
    assert.equal(field.selectionStart, 0);
    assert.equal(field.selectionEnd, field.value.length);
    assert.match(status.text(), /请手动复制/);
    $('#done').click();
    assert.equal(rt.Events.activeEvent(), null);
  } finally { await game.close(); }
});

test('English export and import use the same save format and preserve progress on invalid input', async () => {
  const game = host({ locale: 'en' });
  try {
    const { runtime: rt, window, $ } = game;
    const key = 'district17-survival-state-v1';
    let reloads = 0;
    window.location.reload = () => reloads++;
    rt.Engine.init();
    rt.$SM.set('stores.wood', 42);
    const menu = $('.menuBtn').filter((_, el) => $(el).text() === rt.translate('save.'));
    menu.click();
    assert.equal($('#event .eventTitle').text(), 'Export / Import');
    assert.match($('#description').text(), /Export or import a save/);
    assert.equal($('#export').text(), 'Export');
    assert.equal($('#import').text(), 'Import');
    $('#export').click();
    assert.match($('#description').text(), /Save this code/);
    const exported = Buffer.from($('#event textarea').val(), 'base64').toString('utf8');
    assert.deepEqual(JSON.parse(exported), JSON.parse(window.localStorage.getItem(key)));
    $('#done').click();

    menu.click();
    $('#import').click();
    assert.match($('#description').text(), /This cannot be undone/);
    $('#yes').click();
    assert.match($('#description').text(), /Enter the save code here/);
    const saved = window.localStorage.getItem(key);
    const input = $('#event textarea');
    input.val('not-a-valid-save');
    $('#okay').click();
    assert.match($('#import-save-error').text(), /Invalid save code/);
    assert.equal(input[0].isConnected, true);
    assert.equal(window.localStorage.getItem(key), saved);
    assert.equal(reloads, 0);

    const olderSave = { version: 1.2, room: { builder: 4 }, stores: { wood: 79 } };
    input.val(btoa(JSON.stringify(olderSave)));
    $('#okay').click();
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)), olderSave);
    assert.equal(reloads, 1);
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
    rt.Events.doHeal('medicine', 20);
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

test('staffed production reports skipped batches and clears the warning when supplies recover', async () => {
  const game = host();
  try {
    const { runtime: rt } = game;
    rt.Engine.init();
    rt.State.game.temperature = { value: 2 };
    rt.State.game.workers = { charcutier: 1 };
    rt.State.stores = { wood: 2, meat: 4.5 };
    rt.$SM.set('income', { charcutier: { delay: 10, timeLeft: 2, stores: { meat: -5, wood: -5, 'cured meat': 1 } } });
    const shortage = () => rt.productionShortages?.get('charcutier');
    rt.$SM.collectIncome();
    assert.equal(shortage(), undefined, 'no warning before the recipe fails to settle');
    rt.$SM.collectIncome();
    assert.deepEqual(rt.State.stores, { wood: 2, meat: 4.5 });
    assert.deepEqual(shortage(), [
      { material: 'meat', required: 5, available: 4.5 },
      { material: 'wood', required: 5, available: 2 },
    ]);
    rt.$SM.add('stores.wood', 3);
    assert.deepEqual(shortage(), [{ material: 'meat', required: 5, available: 4.5 }]);
    rt.$SM.add('stores.meat', 0.5);
    assert.equal(shortage(), undefined);
    rt.$SM.set('stores.wood', 2);
    assert.equal(shortage(), undefined, 'a new shortage must skip its own batch');
    rt.State.income.charcutier.timeLeft = 0;
    rt.$SM.collectIncome();
    assert.ok(shortage());
    const saved = JSON.parse(game.window.localStorage.getItem('district17-survival-state-v1'));
    assert.deepEqual(saved.income, rt.State.income);
    rt.Engine.loadGame();
    assert.equal(shortage(), undefined, 'loading a save starts a new warning state');
    rt.State.income.charcutier.timeLeft = 0;
    rt.$SM.collectIncome();
    assert.ok(shortage());
    rt.$SM.set('game.workers.charcutier', 0);
    assert.equal(shortage(), undefined, 'an unstaffed job has no warning');
    rt.$SM.set('game.workers.charcutier', 1);
    rt.$SM.add('stores.wood', 3);
    rt.State.income.charcutier.timeLeft = 0;
    rt.$SM.collectIncome();
    assert.equal(rt.State.stores['cured meat'], 1);
    assert.equal(shortage(), undefined, 'successful consumption does not raise the warning');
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
    assert.equal($('#enemy .fighter-name').text(), '测试敌人');
    assert.equal($('#enemy .combat-sprite').attr('data-sprite'), 'scavenger');
    rt.Events.damage($('#wanderer'), $('#enemy'), 2, 'melee', () => {});
    assert.equal($('#enemy').data('hp'), 8);
    assert.match($('#enemy .hp').text(), /8\/10/);
    assert.equal($('#enemy .fighter-hp-fill')[0].style.width, '80%');
    assert.equal($('#wanderer').data('hp'), 10);

    const player = $('#wanderer')[0];
    const enemy = $('#enemy')[0];
    rt.Events.damage($('#enemy'), $('#wanderer'), 6, 'melee');
    assert.equal(player.hasAttribute('data-low-health'), false);
    rt.Events.damage($('#enemy'), $('#wanderer'), 1, 'melee');
    assert.equal($('#wanderer').data('hp'), 3);
    assert.equal(player.hasAttribute('data-low-health'), true);
    rt.Events.damage($('#wanderer'), $('#enemy'), 5, 'melee');
    assert.equal($('#enemy').data('hp'), 3);
    assert.equal(enemy.hasAttribute('data-low-health'), false);
    $('#meds').click();
    assert.ok($('#wanderer').data('hp') > 3);
    assert.equal(player.hasAttribute('data-low-health'), false);
  } finally { await game.close(); }
});

test('combat buttons track available attacks and disable weapons that share a depleted supply', async () => {
  const game = host();
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.Path.init();
    rt.Path.outfit = { rifle: 1, 'laser rifle': 1, 'plasma rifle': 1, 'energy cell': 2, grenade: 1 };
    rt.World.setHp(rt.World.getMaxHealth());
    rt.Engine.activeModule = rt.World;
    $.fx.off = true;
    rt.Events.startEvent({
      title: 'Combat fixture',
      scenes: { start: { combat: true, enemy: 'fixture', chara: 'G', health: 100, attackDelay: 60, loot: {} } },
    });
    const rifle = $('#attack_rifle');
    const laser = $('#attack_laser-rifle');
    const plasma = $('#attack_plasma-rifle');
    const grenade = $('#attack_grenade');
    const label = button => button.clone().children('.cooldown, .tooltip').remove().end().text();
    const readout = button => button.children('.combat-item-count').text();
    assert.deepEqual([rifle, laser, plasma, grenade].map(label), ['步枪（0）', '激光步枪（2）', '等离子步枪（2）', '手雷（1）']);
    assert.equal(rifle.hasClass('disabled'), true);

    laser.trigger('click');
    assert.equal(rt.Path.outfit['energy cell'], 1);
    assert.equal(readout(laser), '（1）');
    assert.equal(readout(plasma), '（1）');

    plasma.trigger('click');
    assert.equal(rt.Path.outfit['energy cell'], 0);
    assert.equal(readout(laser), '（0）');
    assert.equal(readout(plasma), '（0）');
    assert.equal(laser.hasClass('disabled'), true);
    assert.equal(plasma.hasClass('disabled'), true);
    assert.equal($('#attack_fists').length, 0);

    grenade.trigger('click');
    assert.equal(readout(grenade), '（0）');
    assert.equal(grenade.hasClass('disabled'), true);
    assert.equal($('#attack_fists').length, 1);
    assert.equal(label($('#attack_fists')), '挥拳');
  } finally { await game.close(); }
});

test('combat item counts show carried supplies and equipment without changing how they are used', async () => {
  for (const locale of ['zh-Hans', 'en']) {
    const game = host({ locale });
    try {
      const { runtime: rt, $ } = game;
      rt.Engine.init();
      rt.Path.init();
      rt.$SM.set('stores["kinetic armour"]', 1);
      rt.Path.outfit = { 'cured meat': 2, medicine: 1, hypo: 1, stim: 3, 'iron sword': 2, disruptor: 1 };
      rt.World.setHp(rt.World.getMaxHealth());
      rt.Engine.activeModule = rt.World;
      $.fx.off = true;
      rt.Events.startEvent({
        title: 'Combat fixture',
        scenes: { start: { combat: true, enemy: 'fixture', chara: 'G', health: 100, attackDelay: 60, loot: {} } },
      });
      const suffix = count => locale === 'en' ? ` (${count})` : `（${count}）`;
      const actions = {
        '#eat': ['eat meat', 2], '#meds': ['use meds', 1], '#hypo': ['use hypo', 1],
        '#use-stim': ['boost', 3], '#shld': ['shield', 1],
        '#attack_iron-sword': ['iron sword', 2], '#attack_disruptor': ['disruptor', 1],
      };
      for (const [id, [action, count]] of Object.entries(actions)) {
        const button = $(id).clone();
        button.children('.cooldown, .tooltip').remove();
        assert.equal(button.text(), rt.translate(action) + suffix(count), id);
      }
      const readout = id => $(id).children('.combat-item-count').text();
      for (const id of ['#eat', '#meds', '#hypo', '#use-stim']) assert.equal(rt.Button.isDisabled($(id)), true);
      assert.equal(rt.Button.isDisabled($('#shld')), false);
      rt.Events.damage($('#enemy'), $('#wanderer'), 70, 'melee');
      for (const id of ['#eat', '#meds', '#hypo']) {
        assert.equal(rt.Button.isDisabled($(id)), false);
        $(id).trigger('click');
      }
      assert.equal(readout('#eat'), suffix(1));
      assert.equal(readout('#meds'), suffix(0));
      assert.equal(readout('#hypo'), suffix(0));
      assert.equal(rt.Button.isDisabled($('#meds')), true);
      assert.equal(rt.Button.isDisabled($('#hypo')), true);
      $('#shld').trigger('click');
      assert.equal($('#wanderer').data('status'), 'shield');
      $('#use-stim').trigger('click');
      assert.equal($('#wanderer').data('status'), 'boost');
      assert.equal(readout('#use-stim'), suffix(3));
      assert.equal(readout('#shld'), suffix(1));
      assert.equal($('#eat').children('.combat-item-count').length, 1);
    } finally { await game.close(); }
  }
});

test('victory with a story choice allows healing from newly looted supplies', async () => {
  const game = host();
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.Path.init();
    rt.Path.outfit = {};
    rt.World.setHp(rt.World.getMaxHealth());
    rt.World.setWater(3);
    rt.Engine.activeModule = rt.World;
    $.fx.off = true;
    rt.Events.startEvent({
      title: 'Combat fixture',
      scenes: { start: {
        combat: true, enemy: 'fixture', chara: 'G', health: 5, attackDelay: 60,
        deathMessage: 'Defeated', loot: { 'cured meat': { chance: 1, min: 1, max: 2 } },
        buttons: { advance: { text: 'Continue', cost: { hp: 9 }, nextScene: { 1: 'next' } } },
      }, next: { text: ['Next scene'] } },
    });
    rt.Events.damage($('#enemy'), $('#wanderer'), 2, 'melee');
    const injuredHealth = rt.World.health;
    const freeSpace = Math.floor(rt.Path.getFreeSpace());
    rt.Engine.setTimeout = callback => callback();
    rt.Events.dotDamage($('#enemy'), 5);

    const status = $('#event-expedition-status');
    const summary = $('[data-event-rewards] .event-reward-text');
    assert.equal(summary.text(), 'Defeated');
    assert.equal(summary.attr('tabindex'), '0');
    assert.equal(summary.attr('role'), 'region');
    assert.equal(summary.find('.loot-list').length, 0);
    const readout = key => status.find('.expedition-status-' + key).text();
    const capacity = rt.Path.getCapacity();
    assert.equal($('#fight').length, 0);
    assert.equal(readout('health'), rt.translate('event.status.health', injuredHealth, rt.World.getMaxHealth()));
    assert.equal(readout('rations'), '口粮:0');
    assert.equal($('#eat .combat-item-count').text(), '（0）');
    assert.equal(readout('water'), '水:3');
    rt.World.setWater(1);
    assert.equal(readout('water'), '水:1');
    assert.equal(readout('capacity'), rt.translate('ui.map.capacity', freeSpace, capacity));
    assert.equal($('#eat').hasClass('disabled'), true);
    assert.equal($('#advance').hasClass('disabled'), true);
    assert.equal($('#loot_takeEverything').next('.lootMakeRoom').length, 1);

    $('#take_cured-meat').trigger('click');
    assert.equal(readout('rations'), '口粮:1');
    assert.equal($('#eat .combat-item-count').text(), '（1）');
    assert.equal(readout('capacity'), rt.translate('ui.map.capacity', freeSpace - 1, capacity));
    assert.equal($('#lootButtons').length, 0);
    assert.equal($('.lootMakeRoom, #dropMenu').length, 0);

    $('#eat').trigger('click');
    assert.equal(rt.World.health, rt.World.getMaxHealth());
    assert.equal(readout('health'), rt.translate('event.status.health', rt.World.getMaxHealth(), rt.World.getMaxHealth()));
    assert.equal(readout('rations'), '口粮:0');
    assert.equal($('#eat .combat-item-count').text(), '（0）');
    assert.equal(readout('capacity'), rt.translate('ui.map.capacity', freeSpace, capacity));
    assert.equal($('#eat').hasClass('disabled'), true);
    $('#advance').trigger('click');
    assert.equal(rt.Events.activeScene, 'next');
    assert.equal($('[data-event-rewards], .event-reward-text').length, 0);
  } finally { await game.close(); }
});

test('the utility tunnel keeps separately scrollable text and loot after continuing from a battle', async () => {
  const game = host();
  const originalRandom = Math.random;
  try {
    const { runtime: rt, $ } = game;
    rt.Engine.init();
    rt.Path.init();
    rt.World.onArrival();
    rt.Engine.activeModule = rt.World;
    $.fx.off = true;
    Math.random = () => 0.01;
    rt.Events.startEvent(rt.Events.Setpieces.cave, { startScene: 'a1' });
    rt.Engine.setTimeout = callback => callback();
    rt.Events.dotDamage($('#enemy'), 5);
    rt.Button.clearCooldown($('#continue'));
    $('#continue').trigger('click');

    assert.equal(rt.Events.activeScene, 'b1');
    const narrative = $('#description [role="region"]').not('.loot-list');
    assert.equal(narrative.text(), rt.Events.Setpieces.cave.scenes.b1.text.join(''));
    assert.equal(narrative.attr('tabindex'), '0');
    assert.equal($('#lootButtons .loot-list .lootRow').length, 4);
    assert.equal(narrative.find('.loot-list').length, 0);
    assert.equal($('#description #leave').length, 0);
    assert.equal($('#buttons #leave').length, 1);
  } finally { Math.random = originalRandom; await game.close(); }
});

for (const popover of [true, false]) test(`loot uses one ${popover ? 'popover' : 'inline'} pack menu for manual discards and targeted swaps`, async () => {
  const game = host();
  const prototype = game.window.HTMLElement.prototype;
  const originalShowPopover = Object.getOwnPropertyDescriptor(prototype, 'showPopover');
  try {
    const { runtime: rt, $, window } = game;
    const toggle = (menu, newState) => menu.dispatchEvent(Object.assign(new window.Event('beforetoggle'), { newState }));
    Object.defineProperty(prototype, 'showPopover', {
      configurable: true,
      value: popover ? function () { toggle(this, 'open'); } : undefined,
    });
    rt.Engine.init();
    rt.Path.init();
    rt.Path.outfit = { wood: 8, medicine: 1, 'cured meat': 1 };
    rt.Events.startEvent({
      title: 'Loot fixture',
      scenes: { start: {
        loot: { 'iron sword': { chance: 1, min: 2, max: 2 }, leather: { chance: 1, min: 2, max: 2 } },
        buttons: { leave: { text: '离开', nextScene: 'end' } },
      } },
    });
    const take = $('#take_iron-sword');
    const makeRoom = $('.lootMakeRoom');
    const menu = $('#dropMenu')[0];
    const open = () => makeRoom.attr('aria-expanded') === 'true';
    // Happy DOM lacks the native Popover API. Drive its toggle event at the same boundary.
    if (popover) makeRoom[0].addEventListener('click', () => toggle(menu, open() ? 'closed' : 'open'));
    assert.equal(makeRoom.length, 1);
    assert.equal($('#loot_takeEverything').next()[0], makeRoom[0]);
    assert.equal($('.lootRow .lootMakeRoom').length, 0);
    assert.equal(makeRoom.attr('popovertarget'), popover ? menu.id : undefined);
    if (!popover) assert.equal(menu.hidden, true);
    assert.equal($('.loot-list > .lootRow').length, 2);
    take.trigger('mouseenter');
    assert.equal(open(), false);

    makeRoom[0].click();
    assert.equal(open(), true);
    if (!popover) assert.equal(menu.hidden, false);
    assert.equal($('#drop_wood').text(), '放下 1 件');
    const wood = $('#drop_wood').parent();
    assert.match(wood.text(), /废木材 × 8.*单件负重 1/);
    assert.doesNotMatch(wood.text(), /炉火燃料/);
    assert.match(wood.find('.loot-drop-name').attr('data-inventory-description'), /炉火燃料/);
    $('#drop_wood').trigger('click');
    assert.equal(open(), true);
    assert.equal(rt.Path.outfit.wood, 7);
    assert.equal(rt.Path.outfit['iron sword'], undefined);
    makeRoom[0].click();
    assert.equal(open(), false);
    $('#all_take_wood').trigger('click');
    assert.equal(rt.Path.outfit.wood, 8);

    take.trigger('click');
    assert.equal(open(), true);
    assert.match($('#drop-description').text(), /铁剑/);
    assert.equal($('#drop_wood').text(), '放下 3 件');
    $('#drop_medicine').trigger('click');
    assert.equal(rt.Path.outfit.medicine, 0);
    assert.equal($('#take_medicine').data('numLeft'), 1);
    assert.equal($('#drop_medicine').length, 0);
    assert.equal($('#drop_wood').text(), '放下 2 件');
    assert.equal($('#all_take_medicine').prop('hidden'), false);
    assert.equal($('#all_take_leather .loot-stack-label').text(), '本项拿 1 件');

    $('#drop_wood').trigger('click');
    assert.equal(open(), true);
    assert.equal(rt.Path.getFreeSpace(), 0);
    assert.equal(rt.Path.outfit['iron sword'], 1);
    assert.equal(take.data('numLeft'), 1);
    assert.equal($('#take_wood').data('numLeft'), 2);
    makeRoom[0].click();
    assert.equal(open(), false);
    makeRoom[0].click();
    assert.doesNotMatch($('#drop-description').text(), /铁剑/);
    assert.equal($('#drop_iron-sword').text(), '放下 1 件');
    if (!popover) {
      menu.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.equal(menu.hidden, true);
      assert.equal(open(), false);
      assert.equal(window.document.activeElement, makeRoom[0]);
    }
  } finally {
    if (originalShowPopover) Object.defineProperty(prototype, 'showPopover', originalShowPopover);
    else delete prototype.showPopover;
    await game.close();
  }
});

// SHA-256 of normalized catalogs from the pre-migration JS listed in source-receipt.json.
const originalRuleHashes = {
  'Events.Global': 'f9b5be3c40d367a463b671efb5dc71528f5dbc3848cd5295d908f407e3fe4580',
  'Events.Room': '414606b723f47a13bb3d931bc22d0dcb4d33fb1755da92d676a300ef3e4098ff',
  'Events.Outside': '1727f9af9121b56455d5cd0d1f18b4fa56bb0694e502ea07055805ebed62b86f',
  'Events.Encounters': 'ae71d9fd6493a98211247762dcc1eccdeb86531300b6f80777dfd44c974ce3d4',
  'Events.Setpieces': '234b0531a55a039209f29a5c6ad8456ab274178012c2fff9c4bc3e80f335c645',
  'Events.Executioner': '3c14191091e2d89080f81ad0a5b3e6217d2d38b9bf95e6177ccba4d68c574b20',
  'Room.Craftables': 'be43c6000de042ca97fa5767059cd93542b10baefb073d52f5159a32b12c86b3',
  'Room.TradeGoods': 'ae85628e307477590bf2351db1cade7d3f562e8dc02ef2e9fbc33c3c90c9973a',
  'World.Weapons': '6e9f521e8b2112e07aa586d8d4948fd60365c29bd4f2ce9099cc2b3c927284e7',
  'Outside._INCOME': '9086ef35b3fa8b9c04e2ce204e9217042bd050faffa028532c0669282d142546',
  'Fabricator.Craftables': '9958a2ca78513fb0ee194031ebb935ccda25482ac6b9e2bdcca0416bc5d27321',
};
const presentationFields = new Set(['name', 'title', 'text', 'desc', 'notify', 'notification', 'buildMsg', 'maxMsg', 'availableMsg', 'deathMessage', 'enemyName', 'enemyPortrait', 'verb', 'label']);
function rulesOnly(value) {
  if (typeof value === 'function') return '[callback]';
  if (Array.isArray(value)) return Array.from(value, rulesOnly);
  if (value && typeof value === 'object') {
    const entries = Object.keys(value).sort()
      .filter(key => !presentationFields.has(key))
      .map(key => [key, rulesOnly(value[key])]);
    return Object.fromEntries(entries);
  }
  return value;
}
test('every active event, scene, weighted branch, recipe and weapon matches the original native catalogs', async () => {
  const game = host();
  try {
    for (const [name, expected] of Object.entries(originalRuleHashes)) {
      const [system, catalog] = name.split('.');
      const source = game.runtime[system][catalog];
      const rules = rulesOnly(name === 'Events.Setpieces'
        ? Object.fromEntries(Object.entries(source).filter(([key]) => key !== 'southRidgeResearch'))
        : source);
      assert.equal(createHash('sha256').update(JSON.stringify(rules)).digest('hex'), expected, name);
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
