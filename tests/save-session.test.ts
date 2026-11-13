import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState, type EventDefinition } from '@district17/survival-engine';
import { installExpeditionSave } from '../src/survival/expedition-save';
import { installFlightSave } from '../src/survival/flight-save';
import { installEventSave } from '../src/survival/event-save';

const STORAGE = 'district17-survival-state-v1';
function fixture(saved?: NativeState) {
  const window = new Window({ url: 'http://localhost:4177/survival/', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) runInContext(readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'), window as unknown as Context);
  const $ = runInContext('jQuery', window as unknown as Context) as JQueryStatic; $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document: doc });
  for (const [key, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, key, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.isMobile = () => false; core.Engine.event = () => {};
  let sceneLoads = 0;
  const event: EventDefinition = { title: '跨模块现场验收', scenes: {
    start: { text: ['旅途中遇见一位商人。'], buttons: { pay: { text: '学习', cost: { wood: 5, hp: 2 }, nextScene: { 1: 'learned' } } } },
    learned: { text: ['已经学会'], reward: { bait: 3 }, onLoad() { sceneLoads++; core.$SM.add('stores.meat', 2); }, buttons: { leave: { text: '离开', nextScene: 'end' } } },
    fight: { combat: true, notification: '一只野兽', chara: 'T', enemy: 'beast', health: 20, damage: 2, hit: 1, attackDelay: 999,
      loot: { meat: { min: 4, max: 4, chance: 1 } } },
    cache: { text: ['发现储备'], loot: { meat: { min: 4, max: 4, chance: 1 } }, buttons: { leave: { text: '离开', nextScene: 'end' } } },
  } };
  event.scenes.streetFight = {
    ...event.scenes.fight!,
    loot: { medicine: { min: 1, max: 1, chance: 1 }, hypo: { min: 1, max: 1, chance: 1 } },
    buttons: { leave: { text: '离开', nextScene: 'end' } },
  };
  core.Events.Global.push(event);
  // Match production hook and restore order. Each wrapper must preserve the
  // other modules' loaded checkpoints while Engine.init performs native saves.
  const expedition = installExpeditionSave(core, $, doc);
  const flight = installFlightSave(core, $, doc);
  const events = installEventSave(core, $, doc);
  if (saved) window.localStorage.setItem(STORAGE, JSON.stringify(saved));
  else window.localStorage.setItem(STORAGE, JSON.stringify({ version: 1.3,
    stores: { wood: 500, compass: 1, wagon: 1, 'cured meat': 40, meat: 0, steel: 0, torch: 3 },
    game: { fire: { value: 3 }, builder: { level: 4 }, population: 4, buildings: { hut: 1 } },
  }));
  core.Engine.init(); expedition.restore(); flight.restore(); events.restore();
  return { window, doc, core, $, event, get sceneLoads() { return sceneLoads; },
    snapshot() { core.Engine.saveGame(); return JSON.parse(window.localStorage.getItem(STORAGE)!) as NativeState; },
    async close() { events.dispose(); flight.dispose(); expedition.dispose(); core.dispose(); await window.happyDOM.abort(); window.close(); },
  };
}
const embark = (f: ReturnType<typeof fixture>) => {
  f.core.Path.outfit = { 'cured meat': 20, steel: 0, wood: 10, torch: 3 }; f.core.State.outfit = f.core.Path.outfit;
  f.core.Path.embark(); f.core.World.curPos = [38, 35]; f.core.World.health = 7; f.core.World.water = 4;
  f.core.World.state!.mask![0][0] = true;
};

test('saving and restarting the current game leave other origin saves intact', async () => {
  const game = fixture();
  const storage = game.window.localStorage;
  try {
    storage.setItem('ember-station-save-v1', 'LEGACY_STATION');
    storage.setItem('ember-expedition-state-v1', 'LEGACY_EXPEDITION');
    game.core.$SM.set('previous.score', 17);
    game.snapshot();
    assert.ok(storage.getItem(STORAGE));
    assert.equal(storage.getItem('ember-station-save-v1'), 'LEGACY_STATION');
    assert.equal(storage.getItem('ember-expedition-state-v1'), 'LEGACY_EXPEDITION');

    game.core.Engine.deleteSave(true);
    assert.deepEqual(JSON.parse(storage.getItem(STORAGE)!), { previous: { score: 17 } });
    assert.equal(storage.getItem('ember-station-save-v1'), 'LEGACY_STATION');
    assert.equal(storage.getItem('ember-expedition-state-v1'), 'LEGACY_EXPEDITION');
  } finally { await game.close(); }
});

test('whole-session save restores an expedition purchase without repeating cost, scene effects or return loot', async () => {
  const first = fixture(); let second: ReturnType<typeof fixture> | undefined, third: ReturnType<typeof fixture> | undefined;
  try {
    embark(first); first.core.Path.outfit!.steel = 6;
    first.core.Events.startEvent(first.event); first.$('#pay').click();
    assert.equal(first.sceneLoads, 1);
    assert.equal(first.core.World.health, 5, 'the native hp price is paid once');
    assert.equal(first.core.Path.outfit!.torch, 3, 'unrelated prices never consume or corrupt torches');
    const saved = first.snapshot(), stores = JSON.stringify(saved.stores);
    assert.ok(saved.district17Expedition); assert.ok(saved.district17Event);
    second = fixture(saved);
    assert.equal(second.core.Engine.activeModule === second.core.World, true);
    assert.deepEqual(second.core.World.curPos, [38, 35]);
    assert.equal(second.core.World.health, 5); assert.equal(second.core.World.water, 4);
    assert.equal(second.core.Path.outfit!.torch, 3);
    assert.equal(second.core.Events.activeScene, 'learned'); assert.equal(second.sceneLoads, 0);
    assert.equal(JSON.stringify(second.core.State.stores), stores);
    assert.equal(second.core.Path.outfit!.steel, 6);
    second.$('#leave').click(); await new Promise(resolve => setTimeout(resolve, 5));
    second.core.World.goHome();
    const home = second.snapshot();
    assert.equal(home.district17Expedition, undefined); assert.equal(home.district17Event, undefined);
    assert.equal(home.stores!.steel, 6);
    third = fixture(home);
    assert.equal(third.core.Engine.activeModule === third.core.Room, true);
    assert.equal(third.core.Events.activeEvent(), null);
    assert.equal(third.core.State.stores!.steel, 6, 'loading at home never returns carried loot a second time');
  } finally { await third?.close(); await second?.close(); await first.close(); }
});

test('whole-session fight restore preserves enemy and player damage along with expedition supplies', async () => {
  const first = fixture(); let second: ReturnType<typeof fixture> | undefined;
  try {
    embark(first); first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    first.$('#enemy').data('hp', 11).data('status', 'shield');
    first.$('#wanderer').data('hp', 7); first.core.World.health = 7;
    first.core.Path.outfit!['cured meat'] = 13;
    second = fixture(first.snapshot());
    assert.equal(second.core.Engine.activeModule === second.core.World, true);
    assert.equal(second.core.Events.activeScene, 'fight'); assert.equal(second.core.Engine.keyLock, true);
    assert.equal(second.$('#enemy').data('hp'), 11); assert.equal(second.$('#enemy').data('status'), 'shield');
    assert.equal(second.$('#wanderer').data('hp'), 7); assert.equal(second.core.World.health, 7);
    assert.equal(second.core.World.water, 4); assert.equal(second.core.Path.outfit!['cured meat'], 13);
    assert.ok(second.doc.querySelector('#attackButtons .button'), 'restored fight retains usable original actions');
    second.core.World.die();
    const dead = second.snapshot();
    assert.equal(dead.district17Expedition, undefined); assert.equal(dead.district17Event, undefined);
    assert.notEqual(dead.game!.world!.mask![0][0], true);
  } finally { await second?.close(); await first.close(); }
});

test('whole-session partially taken loot resumes its exact remainder and never duplicates backpack contents', async () => {
  const first = fixture(); let second: ReturnType<typeof fixture> | undefined;
  try {
    embark(first); first.core.Events.startEvent(first.event); first.core.Events.loadScene('cache');
    first.$('#take_meat').click();
    assert.equal(first.core.Path.outfit!.meat, 1);
    assert.equal(first.$('#take_meat').data('numLeft'), 3);
    second = fixture(first.snapshot());
    assert.equal(second.core.Path.outfit!.meat, 1);
    assert.equal(second.$('#take_meat').data('numLeft'), 3);
    second.$('#take_meat').click();
    assert.equal(second.core.Path.outfit!.meat, 2);
    assert.equal(second.$('#take_meat').data('numLeft'), 2);
    second.$('#leave').click(); await new Promise(resolve => setTimeout(resolve, 5));
    second.core.World.goHome();
    assert.equal(second.snapshot().stores!.meat, 2);
  } finally { await second?.close(); await first.close(); }
});

test('restored expedition victory offers healing and saves the consumed loot and recovered health', async () => {
  const first = fixture();
  let second: ReturnType<typeof fixture> | undefined, third: ReturnType<typeof fixture> | undefined;
  try {
    embark(first);
    first.core.Events.startEvent(first.event);
    first.core.Events.loadScene('streetFight');
    first.$('#enemy').data('hp', 0);
    second = fixture(first.snapshot());
    assert.equal(second.$('#fight').length, 0);
    assert.equal(second.$('#leave').length, 1);
    assert.equal(second.$('#meds').hasClass('disabled'), true);
    assert.equal(second.$('#hypo').hasClass('disabled'), true);

    second.$('#take_medicine').click();
    second.$('#take_hypo').click();
    assert.equal(second.$('#meds').hasClass('disabled'), false);
    assert.equal(second.$('#hypo').hasClass('disabled'), false);
    second.$('#hypo').click();
    assert.equal(second.core.World.health, second.core.World.getMaxHealth());
    assert.equal(second.core.Path.outfit!.hypo, 0);
    assert.equal(second.$('#meds').hasClass('disabled'), true);
    second.$('#meds').click();
    assert.equal(second.core.Path.outfit!.medicine, 1);

    third = fixture(second.snapshot());
    assert.equal(third.core.World.health, third.core.World.getMaxHealth());
    assert.equal(third.core.Path.outfit!.hypo, 0);
    assert.equal(third.core.Path.outfit!.medicine, 1);
    assert.equal(third.$('.lootRow').length, 0);
    assert.equal(third.$('#eat').hasClass('disabled'), true);
    third.$('#leave').click();
    assert.equal(third.core.Events.activeEvent(), null);
  } finally { await third?.close(); await second?.close(); await first.close(); }
});

test('combat defeat lists event gains and carried losses and waits for confirmation across reloads', async () => {
  const first = fixture(); let second: ReturnType<typeof fixture> | undefined;
  try {
    embark(first); first.core.Path.outfit!.steel = 6;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('cache');
    first.$('#take_meat').click();
    first.core.Events.loadScene('fight');
    const events = first.core.Events as typeof first.core.Events & {
      damage(fighter: JQuery, target: JQuery, amount: number, type: string): void;
    };
    events.damage(first.$('#enemy'), first.$('#wanderer'), 7, 'melee');
    assert.equal(first.core.Engine.activeModule, first.core.World);
    assert.equal(first.core.World.dead, true);
    assert.equal(first.core.Engine.keyLock, true);
    assert.equal(first.$('#fight, #healButtons, #lootButtons').length, 0);
    assert.equal(first.$('.defeat-sprite').length, 1);
    assert.match(first.$('.expedition-status-health').text(), /0\/10/);
    assert.match(first.$('#event-expedition-status').text(), /背包余量/);
    assert.match(first.$('.defeat-gained').text(), /×1/);
    assert.match(first.$('.defeat-lost').text(), /×6/);
    const saved = first.snapshot();
    assert.equal(saved.district17Event, undefined);
    assert.equal(saved.district17Expedition, undefined);
    assert.deepEqual(saved.district17CombatDefeat?.gained, { meat: 1 });
    assert.equal(saved.district17CombatDefeat?.lost.meat, 1);
    assert.equal(saved.district17CombatDefeat?.lost.steel, 6);
    assert.equal(saved.district17CombatDefeat?.lost.water, 4);
    second = fixture(saved);
    assert.equal(second.core.World.dead, true);
    assert.equal(second.core.Engine.keyLock, true);
    assert.equal(second.$('.defeat-summary').text(), first.$('.defeat-summary').text());
    second.$('#confirm-defeat').trigger('click');
    assert.equal(second.core.Engine.activeModule, second.core.Room);
    assert.equal(second.core.Events.activeEvent(), null);
    const dead = second.snapshot();
    assert.equal(dead.district17Event, undefined); assert.equal(dead.district17Expedition, undefined);
    assert.equal(dead.district17CombatDefeat, undefined);
    assert.equal(dead.stores!.steel, 0);
    assert.equal(dead.stores!.meat, 0);
    assert.notEqual(dead.game!.world!.mask![0][0], true);
  } finally { await second?.close(); await first.close(); }
});
