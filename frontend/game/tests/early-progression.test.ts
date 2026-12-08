import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, LANGUAGE_STORAGE_KEY, message, type Locale, type NativeState } from '@district17/survival-engine';
import { createSurvivalController } from '../src/survival/controller';
import { createButtonHelpResolver } from '../src/survival/hints/button-help';
import { installNativePolicy } from '../src/survival/native-policy';
import { openingGuidance } from '../src/survival/opening-guidance';

function fixture(level: number, wood?: number, options: { fire?: number; temperature?: number; doubleTime?: boolean; locale?: Locale } = {}) {
  const window = new Window({ url: 'http://localhost:4177/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(fs.readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'));
  const $ = (window as unknown as { jQuery: JQueryStatic }).jQuery; $.fx.off = true;
  let now = 0;
  Object.defineProperty(window, 'performance', { value: { now: () => now } });
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document: doc, locale: options.locale });
  for (const [key, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, key, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.event = () => {}; core.Engine.isMobile = () => false;
  // Drive the engine's actual delayed callbacks without waiting through the opening.
  const pending: Array<{ callback: () => void; delay: number }> = [];
  core.Engine.setTimeout = (callback, delay) => { pending.push({ callback, delay }); return pending.length; };
  const saved: NativeState = { version: 1.3, features: { location: { room: true } },
    stores: wood === undefined ? {} : { wood }, game: { builder: { level }, fire: { value: options.fire ?? 3 }, temperature: { value: options.temperature ?? 3 }, buildings: {} },
    district17: { introduced: true, notes: '保留原进度' } };
  window.localStorage.setItem('district17-survival-state-v1', JSON.stringify(saved));
  core.Engine.init({ doubleTime: options.doubleTime });
  if (options.locale) window.localStorage.setItem(LANGUAGE_STORAGE_KEY, options.locale);
  const controller = createSurvivalController({ document: doc, autoTick: false }); controller.connect(core, $);
  return { core, $, doc, pending, controller, setNow(value: number) { now = value; },
    async close() { controller.dispose(); core.dispose(); await window.happyDOM.close(); } };
}

test('English quick action copy follows the native ignition and opening countdown', async () => {
  const f = fixture(-1, undefined, { fire: 0, temperature: 0, locale: 'en' });
  try {
    const state = f.controller.state;
    assert.equal(state.locale, 'en');
    assert.equal(state.actions.fire.label, 'Light fire');
    assert.equal(state.actions.fire.fireMode, 'light');
    assert.equal(state.actions.fire.statusId, 'ready');
    assert.match(f.$('#lightButton').text(), /^Light the stove/);
    assert.equal(state.actions.gather.unlock?.label, 'Light the fire first');
    assert.equal(state.temperature.label, 'Freezing');
    assert.match(state.status, /Cold alert.*Select “Light fire”/);
    assert.equal(state.statusAttention, true);

    f.controller.performAction('fire');
    assert.equal(f.core.State.game?.fire?.value, 3);
    assert.equal(state.actions.fire.label, 'Stoke fire');
    assert.equal(state.actions.fire.fireMode, 'stoke');
    assert.equal(state.actions.gather.unlock?.label, 'Unlocks in 00:45');
    assert.match(f.$('#stokeButton').text(), /^Stoke the stove/);
    assert.equal(f.core.State.stores?.wood, undefined);
    assert.match(state.status, /Shelter advisory.*starter firewood.*camp supplies/);
    assert.equal(state.statusAttention, false);
  } finally { await f.close(); }
});

test('cold construction highlights its reason in the field log and tooltip in both languages', async () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const f = fixture(4, 100, { temperature: 1, locale });
    const uninstall = installNativePolicy(f.core, f.doc, () => {}, locale);
    try {
      const button = f.doc.querySelector<HTMLElement>('#build_trap');
      assert.ok(button);
      const resolve = createButtonHelpResolver(() => ({ native: f.core, ui: f.controller.state, jquery: f.$ }));
      const reason = message(locale, 'hint.blocked.temperature');
      assert.equal(resolve(button)?.detailKinds?.[reason], 'warning');

      f.$(button).trigger('click');
      const row = f.doc.querySelector('#notifications .notification');
      assert.equal(row?.querySelector('strong.notification-warning')?.textContent, message(locale, 'log.native.room.tooCold'));
      assert.ok(row?.textContent?.includes(f.core.translate('builder just shivers')));
      assert.equal(f.core.State.stores?.wood, 100);
      assert.equal(f.core.$SM.get('game.buildings.trap', true), 0);

      f.core.$SM.set('game.temperature.value', 2, true);
      assert.equal(resolve(button)?.detailKinds?.[reason], undefined);
      f.$(button).trigger('click');
      assert.equal(f.core.$SM.get('game.buildings.trap'), 1);
      assert.equal(f.doc.querySelector('#notifications .notification')?.matches('.notification-warning, :has(.notification-warning)'), false);
    } finally { uninstall(); await f.close(); }
  }
});

test('cold slows staffed indoor batches, preserves progress across temperature changes, and updates their readouts', async () => {
  const f = fixture(4, 100, { temperature: 2 });
  try {
    const { core, $, doc, controller } = f;
    core.$SM.set('game.buildings.smokehouse', 1);
    core.$SM.set('game.population', 2);
    core.$SM.set('stores.meat', 100);
    controller.selectWorkspaceTask('outside');
    $('#workers_row_charcutier .upBtn').trigger('click');
    assert.equal(core.State.game?.workers?.charcutier, 1);
    core.State.income!.charcutier.timeLeft = 10;
    core.State.income!.gatherer.timeLeft = 10;
    const row = doc.querySelector<HTMLElement>('#workers_row_charcutier')!;
    const badge = row.querySelector<HTMLElement>('.worker-cold-badge')!;
    const resolve = createButtonHelpResolver(() => ({ native: core, ui: controller.state, jquery: $ }));
    const tick = (seconds: number) => { for (let second = 0; second < seconds; second++) core.$SM.collectIncome(); };
    assert.equal(badge.hidden, true);
    assert.equal(doc.querySelector('#workers_row_gatherer .worker-cold-badge'), null);

    core.$SM.set('game.temperature.value', 1);
    controller.synchronize();
    assert.equal(controller.state.indoorProductionSlowdown, 20);
    assert.equal(badge.hidden, false);
    assert.match(resolve(row)?.details?.[0] ?? '', /原本每10秒一轮，当前约每12\.5秒一轮/);
    const wood = controller.state.production.find(resource => resource.key === 'wood')!;
    assert.equal(wood.net, '-3 / 10秒');
    assert.ok(wood.sources.some(source => source.rate === '-5 / 12.5秒'));
    assert.match(doc.querySelector('#notifications .notification-warning')!.textContent!, /降低了 20%/);

    tick(12);
    assert.equal(core.State.stores?.wood, 101, 'the gatherer settles on the original ten-second schedule');
    assert.equal(core.State.stores?.meat, 100);
    assert.equal(core.State.stores?.['cured meat'], undefined);
    tick(1);
    assert.equal(core.State.stores?.wood, 96);
    assert.equal(core.State.stores?.meat, 95);
    assert.equal(core.State.stores?.['cured meat'], 1);
    assert.equal(core.State.income?.charcutier.timeLeft, 9.6);
    assert.equal(core.State.income?.charcutier.delay, 10);
    core.Engine.saveGame();
    core.Engine.loadGame();
    assert.equal(core.State.income?.charcutier.timeLeft, 9.6);

    core.$SM.set('game.temperature.value', 0);
    controller.synchronize();
    assert.equal(controller.state.indoorProductionSlowdown, 40);
    assert.match(resolve(row)?.details?.[0] ?? '', /16\.67秒/);
    tick(15);
    assert.equal(core.State.stores?.['cured meat'], 1);
    tick(1);
    assert.equal(core.State.stores?.['cured meat'], 2);
    assert.equal(doc.querySelectorAll('#notifications .notification-warning').length, 1);

    tick(5);
    assert.equal(core.State.income?.charcutier.timeLeft, 7);
    core.$SM.set('game.temperature.value', 2);
    controller.synchronize();
    assert.equal(controller.state.indoorProductionSlowdown, 0);
    assert.equal(badge.hidden, true);
    assert.match(doc.querySelector('#notifications .notification')!.textContent!, /室内生产已恢复正常/);
    tick(6);
    assert.equal(core.State.stores?.['cured meat'], 2);
    tick(1);
    assert.equal(core.State.stores?.['cured meat'], 3);
  } finally { await f.close(); }
});

test('English shortage and cooldown states keep the same wood cost and action guards', async () => {
  const f = fixture(4, 0, { locale: 'en' });
  try {
    const state = f.controller.state;
    assert.equal(state.actions.fire.fireMode, 'stoke');
    assert.equal(state.actions.fire.statusId, 'shortage');
    assert.equal(state.actions.fire.state, 'Not enough supplies');
    assert.equal(state.actions.fire.disabled, true);
    f.controller.performAction('fire');
    assert.equal(f.core.State.stores?.wood, 0);

    f.core.$SM.set('stores.wood', 3);
    f.controller.synchronize();
    assert.equal(state.actions.fire.statusId, 'ready');
    f.controller.performAction('fire');
    assert.equal(f.core.State.stores?.wood, 2);
    // This layout fixture finishes animations synchronously. Reapply a saved
    // timer to exercise the cooldown guard independently of visual duration.
    f.core.$SM.set('cooldown.stokeButton', 5, true);
    f.controller.synchronize();
    assert.equal(state.actions.fire.statusId, 'cooling');
    assert.equal(state.actions.fire.state, 'Cooling down');
    f.controller.performAction('fire');
    assert.equal(f.core.State.stores?.wood, 2);
  } finally { await f.close(); }
});

test('first ignition starts real unlock countdowns and never stores presentation timers in the save', async () => {
  const f = fixture(-1, undefined, { fire: 0, temperature: 0 });
  try {
    assert.equal(f.controller.state.opening.firstIgnition, true);
    assert.equal(f.controller.state.actions.gather.unlock?.label, '先点燃炉火');
    f.controller.performAction('fire');
    assert.equal(f.core.State.game?.fire?.value, 3);
    assert.equal(f.controller.state.opening.firstIgnition, false);
    assert.equal(f.controller.snapshot().linCenArrival, undefined);
    assert.equal(f.controller.state.actions.gather.unlock?.label, '00:45 后开启');
    assert.equal(f.controller.state.opening.construction?.label, '约 02:00 后开启');
    f.setNow(15000); f.controller.synchronize();
    assert.equal(f.controller.state.actions.gather.unlock?.label, '00:30 后开启');
    assert.ok(Math.abs(f.controller.state.actions.gather.unlock!.progress! - 1 / 3) < .001);
    assert.equal(f.controller.state.opening.construction?.label, '约 01:45 后开启');
    f.setNow(30000);
    f.pending.find(timer => timer.delay === 30000)!.callback(); // First warmth tick.
    f.pending.filter(timer => timer.delay === 30000)[1]!.callback(); // Stranger arrives.
    assert.equal(f.controller.snapshot().linCenArrival, f.controller.state.storyRun, 'the renderer sees the arrival before the next UI sync');
    f.controller.synchronize();
    assert.equal(f.core.State.game?.builder?.level, 1);
    assert.equal(f.controller.state.linCen.available, true);
    assert.equal(f.controller.state.actions.gather.unlock?.label, '00:15 后开启');
    assert.ok(Math.abs(f.controller.state.actions.gather.unlock!.progress! - 2 / 3) < .001, 'arrival does not reset the progress bar');
    f.setNow(45000); f.pending.find(timer => timer.delay === 15000)!.callback(); f.controller.synchronize();
    assert.equal(f.controller.state.actions.gather.unlock, undefined);
    assert.equal(f.controller.state.actions.gather.disabled, false);
    assert.equal(f.core.Room.openingTimers?.gather, undefined);
    assert.match(f.controller.state.status, /救援通报.*搜集.*废木材/);
    f.core.$SM.set('game.fire.value', 1); f.controller.synchronize();
    assert.match(f.controller.state.status, /低温警报.*添柴/);
    assert.equal(f.controller.state.opening.construction?.label, '请添柴，保持温暖');
    assert.equal(f.controller.state.opening.construction?.progress, undefined, 'conditional recovery must not show a false countdown');
    assert.equal(f.controller.state.opening.firstIgnition, false);
    assert.doesNotMatch(JSON.stringify(f.core.State), /openingTimers|dueAt|firstIgnition|linCenArrival/);
  } finally { await f.close(); }
});

test('loaded opening saves use restored deadlines, double time, and completed construction conditions', async () => {
  const f = fixture(2, undefined, { doubleTime: true });
  try {
    assert.equal(f.controller.state.actions.gather.unlock?.label, '00:08 后开启');
    assert.equal(f.controller.state.opening.construction?.label, '约 00:15 后开启');
    const saved = JSON.stringify(f.core.State);
    const half = openingGuidance(f.core, 3750);
    assert.ok(Math.abs(half.gather!.progress! - 5 / 6) < .001);
    assert.equal(JSON.stringify(f.core.State), saved, 'reading guidance cannot advance the run');
    f.core.$SM.set('game.builder.level', 3); f.controller.synchronize();
    assert.equal(f.controller.state.opening.construction?.label, '已恢复 · 点击查看');
    assert.match(f.controller.state.status, /来客已恢复.*建设制作与交易/);
    f.controller.selectWorkspaceTask('room');
    assert.equal(f.core.State.game?.builder?.level, 4);
    f.pending.find(timer => timer.delay === 15000)!.callback();
    f.core.$SM.set('stores.wood', 2); f.controller.synchronize();
    assert.equal(f.controller.state.opening.construction?.label, '搜集废木材 2/5');
    assert.equal(f.controller.state.opening.construction?.progress, .4);
    f.core.$SM.set('stores.wood', 10); f.controller.synchronize();
    assert.equal(f.controller.state.opening.construction, undefined);
    assert.match(f.controller.state.status, /建造感应陷阱/);
    f.$('#build_trap').trigger('click'); f.controller.synchronize();
    assert.equal(f.controller.state.actions.traps.unlock, undefined);
    assert.equal(f.controller.state.actions.traps.disabled, false);
    assert.match(f.controller.state.status, /检查陷阱.*手推车/);
  } finally { await f.close(); }
});

test('loading during the opening restores gathering unlock at every post-arrival builder stage', async () => {
  for (const level of [1, 2, 3, 4]) {
    const f = fixture(level);
    try {
      assert.equal(f.controller.snapshot().linCenArrival, undefined);
      assert.equal(f.controller.state.actions.gather.state, '未解锁');
      const unlock = f.pending.find(timer => timer.delay === 15000);
      assert.ok(unlock, `builder stage ${level} must resume the lost gathering unlock timer`);
      unlock.callback(); f.controller.synchronize();
      assert.ok(f.doc.getElementById('gatherButton'));
      assert.equal(f.controller.state.actions.gather.disabled, false);
      assert.equal(f.core.State.stores?.wood, 4);
      f.core.$SM.set('stores.wood', 38);
      unlock.callback();
      assert.equal(f.core.State.stores?.wood, 38, 'a repeated callback cannot reset collected wood');
      assert.equal(f.doc.querySelectorAll('#outsidePanel').length, 1);
      assert.equal((f.core.State.district17 as { notes: string }).notes, '保留原进度');
    } finally { await f.close(); }
  }
});

test('already unlocked saves, including zero wood, do not reset their inventory or schedule another unlock', async () => {
  for (const wood of [0, 38]) {
    const f = fixture(1, wood);
    try {
      assert.equal(f.pending.some(timer => timer.delay === 15000), false);
      assert.equal(f.controller.state.actions.gather.disabled, false);
      assert.equal(f.core.State.stores?.wood, wood);
    } finally { await f.close(); }
  }
});

test('opening construction in the current room completes the recovered builder introduction and shows real recipes', async () => {
  const f = fixture(2, 20);
  try {
    assert.equal(f.core.Engine.activeModule, f.core.Room);
    assert.equal(f.doc.getElementById('build_trap'), null);
    f.core.$SM.set('game.builder.level', 3);
    f.controller.selectWorkspaceTask('room');
    assert.equal(f.core.State.game?.builder?.level, 4);
    assert.ok(f.doc.getElementById('build_trap'));
    assert.equal(f.controller.state.buildDisabled, false);
    f.$('#build_trap').trigger('click');
    assert.equal(f.core.State.game?.buildings?.trap, 1);
    assert.equal(f.core.State.stores?.wood, 10, 'the real recipe still charges its full price');
  } finally { await f.close(); }
});

test('expired saved cooldowns and synchronously completed animations cannot leave actions disabled', async () => {
  const f = fixture(4, 20);
  try {
    for (const remaining of [-1, 0.00001]) {
      f.core.$SM.set('cooldown.test-action', remaining);
      const button = new f.core.Button.Button({ id: 'test-action', cooldown: 10 });
      assert.notEqual(button.data('onCooldown'), true);
      assert.equal(button.hasClass('disabled'), false);
      assert.equal(f.core.State.cooldown?.['test-action'], undefined);
    }
    f.$('#stokeButton').trigger('click'); f.controller.synchronize();
    assert.equal(f.controller.state.actions.fire.disabled, false, 'an already finished animation must stay finished');
  } finally { await f.close(); }
});

test('a positive saved cooldown still blocks repeated actions until its real animation completes', async () => {
  const f = fixture(4, 20);
  try {
    f.$.fx.off = false;
    f.core.$SM.set('cooldown.test-action', 0.1);
    let calls = 0;
    const button = new f.core.Button.Button({ id: 'test-action', cooldown: 10, click() { calls++; } }).appendTo(f.doc.body);
    assert.equal(button.data('onCooldown'), true);
    assert.equal(button.hasClass('disabled'), true);
    button.trigger('click');
    assert.equal(calls, 0);
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(button.data('onCooldown'), false);
    assert.equal(button.hasClass('disabled'), false);
    assert.equal(f.core.State.cooldown?.['test-action'], undefined);
    button.trigger('click');
    assert.equal(calls, 1);
    button.trigger('click');
    assert.equal(calls, 1, 'a new full cooldown still prevents a second payment');
  } finally { await f.close(); }
});
