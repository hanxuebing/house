import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState } from '@district17/survival-engine';
import { eventDisabledReasons } from '../src/survival/hints/event-reasons';

function fixture(state?: NativeState) {
  const window = new Window({ url: 'http://localhost:4177/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="native-event-host"></div><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(fs.readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'));
  const $ = (window as unknown as { jQuery: JQueryStatic }).jQuery; $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document: doc, eventHost: doc.getElementById('native-event-host')! });
  for (const [key, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, key, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.isMobile = () => false; core.Engine.event = () => {};
  core.Engine.init({ state: state ?? { stores: { wood: 100, compass: 1 }, game: {} } });
  const context = { native: core, jquery: $ };
  const reason = (element: HTMLElement) => eventDisabledReasons(element, context);
  const panel = doc.createElement('div'); panel.className = 'eventPanel'; doc.body.append(panel);
  const button = (id: string, disabled = true) => {
    const element = doc.createElement('button'); element.id = id; element.textContent = id; element.disabled = disabled; panel.append(element); return element;
  };
  return { window, doc, core, $, panel, button, reason, context, async close() { core.dispose(); await window.happyDOM.close(); } };
}

test('enabled and non-event controls have no unavailable reason, while explicit reasons remain authoritative', async () => {
  const f = fixture();
  try {
    const target = f.button('unknown', false);
    assert.deepEqual(f.reason(target), []);
    target.disabled = true; assert.deepEqual(f.reason(target), ['当前事件条件未满足。']);
    target.dataset.disabledReason = '等待通道解锁。';
    assert.deepEqual(f.reason(target), ['等待通道解锁。']);
    target.disabled = false; assert.deepEqual(f.reason(target), [], 'stale metadata never disables an enabled control');
    target.disabled = true; f.doc.body.append(target); assert.deepEqual(f.reason(target), []);
  } finally { await f.close(); }
});

test('real event costs distinguish camp stock from carried supplies and never run availability callbacks', async () => {
  const f = fixture({ stores: { wood: 100, fur: 300, scales: 14, teeth: 5 }, game: {} });
  try {
    const event = f.core.Events.Room[0]!;
    f.core.Events.startEvent(event);
    const target = f.doc.querySelector<HTMLElement>('#buyCompass')!;
    assert.ok(target.classList.contains('disabled'));
    assert.deepEqual(f.reason(target), ['物资不足：金属薄片还缺1（需要15，现有14）。']);
    let predicates = 0;
    const choice = event.scenes.start!.buttons!.buyCompass!;
    const available = choice.available; choice.available = () => { predicates++; throw Error('hover must be read-only'); };
    const before = JSON.stringify(f.core.State); f.reason(target); assert.equal(predicates, 0); assert.equal(JSON.stringify(f.core.State), before);
    choice.available = available;
    f.core.Engine.activeModule = f.core.World; f.core.Path.outfit = { fur: 300, scales: 12, teeth: 5 };
    assert.deepEqual(f.reason(target), ['物资不足：金属薄片还缺3（需要15，现有12）。']);
    f.core.Path.outfit.scales = 15;
    f.core.Events.updateButtons(); assert.deepEqual(f.reason(target), []);
  } finally { await f.close(); }
});

test('owned navigation, learned perks and explored branches explain their actual limit before material costs', async () => {
  const f = fixture({ stores: { wood: 100, compass: 1, fur: 0, scales: 0, teeth: 0 }, character: { perks: { scout: true, evasive: true, precise: true, barbarian: true } }, game: {} });
  try {
    const compass = f.button('buyCompass');
    assert.deepEqual(f.reason(compass), ['已拥有1个手持导航仪，无需重复购买。']);
    for (const id of ['evasion', 'precision', 'force']) assert.match(f.reason(f.button(id)).join(''), /已掌握.*无需重复学习/);
    Reflect.set(f.core.Events, 'eventStack', [{ title: f.core.translate('The Scout'), scenes: { start: { buttons: {} } } }]);
    f.core.Events.activeScene = 'start';
    assert.match(f.reason(f.button('learn')).join(''), /已掌握.*无需重复学习/);
    f.core.World.state = { engineering: true, medical: true, martial: false };
    assert.match(f.reason(f.button('engineering')).join(''), /已完成.*探索/);
    const command = f.reason(f.button('command')).join('');
    assert.match(command, /尚需完成.*探索/); assert.equal(command.includes(f.core.translate('engineering')), false);
    Reflect.set(f.core.World, 'seenAll', true);
    assert.deepEqual(f.reason(f.button('buyMap')), ['地图已全部揭示，无需重复购买地图。']);
  } finally { await f.close(); }
});

test('healing, ammunition and cooldowns use live read-only values without guessing full cooldown duration', async () => {
  const f = fixture();
  try {
    f.core.Engine.activeModule = f.core.World; f.core.Path.outfit = { 'cured meat': 0, medicine: 0, bullets: 0 };
    f.core.World.health = 10;
    const eat = f.button('eat');
    assert.deepEqual(f.reason(eat), ['当前生命已满。', '物资不足：口粮还缺1（需要1，现有0）。']);
    f.core.World.health = 4;
    assert.deepEqual(f.reason(eat), ['物资不足：口粮还缺1（需要1，现有0）。']);
    const rifle = f.button('attack_rifle');
    assert.deepEqual(f.reason(rifle), ['物资不足：弹药还缺1（需要1，现有0）。']);
    const leave = f.button('leaveBtn');
    f.$(leave).data('onCooldown', true).data('cooldown', 100);
    assert.deepEqual(f.reason(leave), ['冷却中，请等待进度条结束。']);
    f.core.State.cooldown ??= {}; f.core.State.cooldown.leaveBtn = 3;
    f.core.Engine.options.doubleTime = true;
    assert.deepEqual(f.reason(leave), ['冷却中：约1.5秒后可再次使用。']);
    assert.match(f.reason(f.button('shld')).join(''), /尚未装备动能装甲/);
    const shield = f.button('shld-usable', false); f.$(shield).data('onCooldown', true);
    assert.deepEqual(f.reason(shield), ['冷却中，请等待进度条结束。']);
  } finally { await f.close(); }
});

test('water, hp and glowstone costs use native resources without mutating helpers', async () => {
  const f = fixture();
  try {
    f.core.Engine.activeModule = f.core.World; f.core.Path.outfit = { glowstone: 1, torch: 0 };
    f.core.World.health = 5; f.core.World.water = 1;
    Reflect.set(f.core.Events, 'eventStack', [{ title: '交易', scenes: { start: { buttons: { pay: { cost: { hp: 10, water: 3, torch: 1 } } } } } }]);
    f.core.Events.activeScene = 'start';
    const reasons = f.reason(f.button('pay'));
    assert.deepEqual(reasons, ['物资不足：生命还缺5（需要10，现有5）。', '物资不足：饮水还缺2（需要3，现有1）。']);
  } finally { await f.close(); }
});

test('loot explains empty piles and carrying capacity without calling the mutating getFreeSpace helper', async () => {
  const f = fixture();
  try {
    f.core.Path.outfit = { wood: 10 };
    Reflect.set(f.core.Path, 'getFreeSpace', () => { throw Error('getFreeSpace repairs State and must not run on hover'); });
    Reflect.set(f.core.Path, 'getWeight', () => { throw Error('read weights directly'); });
    const row = f.doc.createElement('div'); row.className = 'lootRow'; f.panel.append(row); f.$(row).data('item', 'meat');
    const take = f.button('take_meat'); take.className = 'lootTake'; row.append(take); f.$(take).data('numLeft', 3);
    const all = f.button('all_take_meat'); all.className = 'lootTakeAll'; row.append(all); f.$(all).data('numLeft', 0);
    assert.deepEqual(f.reason(all), ['背包空间不足，无法装入生食。']);
    assert.deepEqual(f.reason(f.button('loot_takeEverything')), ['背包空间不足，无法再拾取物资。']);
    f.$(take).data('numLeft', 0);
    assert.deepEqual(f.reason(all), ['该物品已拾取完。']);
    assert.deepEqual(f.reason(f.button('loot_takeEverything')), ['没有可拾取的物资。']);
  } finally { await f.close(); }
});
