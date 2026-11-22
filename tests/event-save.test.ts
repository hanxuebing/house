import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState, type EventDefinition, type Locale } from '@district17/survival-engine';
import { installEventSave } from '../src/survival/event-save';
import { installActionFeedback } from '../src/survival/action-feedback';
import { createButtonHelpResolver } from '../src/survival/hints/button-help';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
async function fixture(state?: NativeState, locale: Locale = 'zh-Hans', onCombatIntroChange?: () => void) {
  const window = new Window({ url: 'http://127.0.0.1:4177/', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="native-event-host"></div><div id="scene-log-slot"></div><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  runInContext(read('public/survival/lib/jquery.min.js'), window as unknown as Context);
  runInContext(read('public/survival/lib/jquery.color-2.1.2.min.js'), window as unknown as Context);
  const $ = runInContext('jQuery', window as unknown as Context) as JQueryStatic; $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window: window as unknown as globalThis.Window, document: doc, locale, eventHost: doc.getElementById('native-event-host')!, onCombatIntroChange });
  for (const name of Object.keys(core.AudioEngine)) if (typeof core.AudioEngine[name as keyof typeof core.AudioEngine] === 'function') Reflect.set(core.AudioEngine, name, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.event = () => {}; core.Engine.isMobile = () => false;
  let loaded = 0;
  const event: EventDefinition = { title: '存档事件', scenes: {
    start: { text: ['请选择'], buttons: { pay: { text: '购买课程', cost: { wood: 5 }, nextScene: { 1: 'learned' } } } },
    learned: { text: ['已经学会'], onLoad() { loaded++; core.$SM.add('stores.meat', 2); }, reward: { bait: 3 }, buttons: { leave: { text: '离开', nextScene: 'end' } } },
    fight: { combat: true, notification: '一只野兽', chara: 'T', enemy: 'beast', health: 20, atHealth: { '19': () => core.$SM.add('stores.wood', 1) }, damage: 2, hit: 1, attackDelay: 999, deathMessage: '野兽倒下了。', loot: { meat: { min: 4, max: 4, chance: 1 } } },
    cache: { text: ['找到储备'], loot: { meat: { min: 4, max: 4, chance: 1 } }, buttons: { leave: { text: '离开', nextScene: 'end' } } },
  } };
  event.scenes.blast = { ...event.scenes.fight, explosion: 3 };
  core.Events.Global.push(event);
  const casualties: number[] = [];
  const save = installEventSave(core, $, doc, count => casualties.push(count));
  core.Engine.init({ state: state || { stores: { wood: 100, meat: 0, compass: 1 }, game: {} } });
  save.restore();
  const log = doc.getElementById('scene-log-slot')!;
  log.append(doc.getElementById('notifications')!);
  return { window, doc, core, $, save, event, log, casualties, get loaded() { return loaded; },
    snapshot() { core.Engine.saveGame(); return JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState; },
    async close() { save.dispose(); core.dispose(); await window.happyDOM.close(); },
  };
}

test('the same saved swamp scene resumes in English with its original choice and resource keys', async () => {
  const first = await fixture({ stores: { wood: 100, charm: 1 }, game: {} });
  let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Events.startEvent(first.core.Events.Setpieces.swamp);
    first.$('#enter').click();
    assert.equal(first.$('#talk .row_key').text(), '通行芯片');
    second = await fixture(first.snapshot(), 'en');
    assert.equal(second.core.Events.activeScene, 'cabin');
    assert.match(second.$('#talk').text(), /^Talk/);
    assert.equal(second.$('#talk .row_key').text(), 'access chip');
    assert.equal(second.$('#talk .row_key').attr('data-resource-key'), 'charm');
    assert.equal(second.snapshot().stores?.charm, 1);
  } finally { await first.close(); await second?.close(); }
});

test('purchase scene restores without paying twice, repeating onLoad or granting its reward again', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Events.startEvent(first.event);
    first.$('#pay').click();
    assert.equal(first.loaded, 1);
    const state = first.snapshot(), wood = state.stores!.wood, meat = state.stores!.meat, bait = state.stores!.bait;
    second = await fixture(state, 'en');
    assert.equal(second.core.Events.activeScene, 'learned');
    assert.equal(second.loaded, 0);
    assert.equal(second.core.State.stores!.wood, wood);
    assert.equal(second.core.State.stores!.meat, meat);
    assert.equal(second.core.State.stores!.bait, bait);
    assert.match(second.doc.querySelector('#description')!.textContent!, /已经学会/);
    assert.doesNotMatch(second.log.textContent!, /outcome/);
    second.$('#leave').click(); await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(second.core.Events.activeEvent(), null);
    assert.equal(second.snapshot().district17Event, undefined);
    const recap = second.log.querySelector('.notification')!;
    assert.match(recap.textContent!, /outcome Gained raw food \+2, bait \+3 · scrap wood -5/);
    assert.deepEqual(Array.from(recap.querySelectorAll('.field-log-quantity'), node => [node.getAttribute('data-direction'), node.textContent]),
      [['increase', '+2'], ['increase', '+3'], ['decrease', '-5']]);
    second.core.Events.endEvent();
    assert.equal(second.log.textContent!.match(/outcome/g)?.length, 1);
  } finally { await first.close(); await second?.close(); }
});

test('the camp attack recap reports actual casualties and rewards after closing, excluding background changes', async () => {
  const f = await fixture();
  try {
    const attack = f.core.Events.Outside.find(event => event.title === f.core.translate('event.camp.beastAttack.title'))!;
    f.core.$SM.set('game.population', 1);
    f.core.Events.startEvent(attack);
    assert.equal(f.core.State.game?.population, 0);
    assert.equal(f.save.pendingCasualties(), 1);
    assert.doesNotMatch(f.log.textContent!, /结算/);
    assert.deepEqual(f.casualties, []);

    f.core.$SM.add('stores.wood', 10);
    f.core.$SM.add('game.population', 4);
    f.log.scrollTop = 50;
    f.$('#end').click();

    assert.equal(f.core.Events.activeEvent(), null);
    assert.deepEqual(f.casualties, [1]);
    assert.equal(f.save.pendingCasualties(), 0);
    const recap = f.log.querySelector('.notification')!.textContent!;
    assert.match(recap, /结算 获得 .* · 牺牲 1 人/);
    for (const item of ['纤维 +100', '生食 +100', '旧零件 +10']) assert.ok(recap.includes(item));
    assert.doesNotMatch(recap, /废木材/);
    assert.equal(f.log.scrollTop, 0);
  } finally { await f.close(); }
});

test('restoring an open casualty event retains its pending count until settlement', async () => {
  const first = await fixture();
  let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    const title = first.core.translate('event.camp.beastAttack.title');
    first.core.$SM.set('game.population', 1);
    first.core.Events.startEvent(first.core.Events.Outside.find(event => event.title === title)!);
    second = await fixture(first.snapshot());
    assert.equal(second.core.State.game?.population, 0);
    assert.equal(second.save.pendingCasualties(), 1);
    assert.deepEqual(second.casualties, []);
    second.$('#end').click();
    assert.equal(second.core.State.game?.population, 0);
    assert.equal(second.save.pendingCasualties(), 0);
    assert.deepEqual(second.casualties, [1]);
  } finally { await first.close(); await second?.close(); }
});

test('taking all available loot and leaving reports only items taken and omits empty outcomes', async () => {
  const f = await fixture();
  try {
    f.core.Events.startEvent(f.event);
    f.core.Events.endEvent();
    assert.doesNotMatch(f.log.textContent!, /结算/);

    f.core.Path.outfit = {};
    f.core.Events.startEvent(f.event);
    f.core.Events.loadScene('cache');
    f.core.Button.clearCooldown(f.$('#loot_takeEverything'));
    f.$.fx.off = false;
    f.$('#loot_takeEverything').click();
    assert.equal(Boolean(f.core.Events.activeEvent()), false);
    assert.equal(f.core.Path.outfit.meat, 4);
    assert.match(f.log.querySelector('.notification')!.textContent!, /结算 获得 生食 \+4/);
  } finally { await f.close(); }
});

test('an already generated loot pile resumes its remainder without rerolling or duplicating items', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = {}; first.core.Events.startEvent(first.event); first.core.Events.loadScene('cache');
    first.$('#take_meat').click();
    assert.equal(first.$('#take_meat').data('numLeft'), 3);
    const snapshot = first.snapshot();
    second = await fixture(snapshot);
    assert.equal(second.$('#take_meat').data('numLeft'), 3);
    assert.equal(second.core.Events.activeScene, 'cache');
    second.$('#take_meat').click();
    assert.equal(second.$('#take_meat').data('numLeft'), 2);
  } finally { await first.close(); await second?.close(); }
});

test('single-item loot confirms each successful pickup, including the last item', async () => {
  const f = await fixture();
  const disposeFeedback = installActionFeedback(f.core, { document: f.doc });
  const gains = () => [...f.doc.querySelectorAll('.action-result-float')].map(node => node.textContent);
  try {
    f.core.Path.outfit = { wood: 10 };
    f.core.Events.startEvent(f.event);
    f.core.Events.loadScene('cache');
    f.$('#take_meat').click();
    assert.deepEqual(gains(), []);
    assert.equal(f.core.Path.outfit.meat, undefined);

    f.core.Path.outfit = { wood: 7 };
    f.core.Events.loadScene('cache');
    assert.equal(f.$('#all_take_meat').text(), '←本项拿 3 件');
    assert.equal(f.$('#loot_takeEverything').text(), '尽量拾取');
    const resolve = createButtonHelpResolver(() => ({ native: f.core, jquery: f.$ }));
    assert.equal(resolve(f.$('#loot_takeEverything')[0])?.description, '按列表顺序拾取行囊装得下的战利品。');
    f.$('#all_take_meat').click();
    assert.equal(f.core.Path.outfit.meat, 3);
    assert.deepEqual(gains(), []);

    f.core.Path.outfit = {};
    f.core.Events.loadScene('cache');
    assert.equal(f.$('#all_take_meat').text(), '←本项全拿');
    assert.equal(resolve(f.$('#all_take_meat')[0])?.title, '本项全拿');
    assert.equal(resolve(f.$('#loot_takeEverything')[0])?.description, '拾取全部战利品后，执行「离开」。');
    for (let count = 1; count <= 4; count++) {
      f.$('#take_meat').click();
      assert.equal(f.core.Path.outfit.meat, count);
      assert.deepEqual(gains(), Array(count).fill('+1'));
    }
    assert.equal(f.$('#take_meat').length, 0);
  } finally { disposeFeedback(); await f.close(); }
});

test('an active fight restores enemy hp and live actions while retaining the saved scene', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    first.$('#enemy').data('hp', 11).data('status', 'shield');
    const state = first.snapshot(); second = await fixture(state);
    assert.equal(second.core.Events.activeScene, 'fight');
    assert.equal(second.$('#enemy').data('hp'), 11);
    assert.equal(second.$('#enemy').data('status'), 'shield');
    assert.equal(second.$('#enemy').attr('data-portrait'), 'beast');
    assert.ok(second.$('#enemy').hasClass('shield'));
    assert.equal(second.$('#enemy .fighter-hp-fill')[0].style.width, '55%');
    assert.equal(second.$('#wanderer').data('hp'), 8);
    assert.ok(second.doc.querySelector('#attack_fists'));
    assert.equal(second.core.Engine.keyLock, true);
  } finally { await first.close(); await second?.close(); }
});

test('the regenerative subject turns digital at 25% and keeps the form after shield healing and reload', async () => {
  const first = await fixture();
  let restored: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.World.health = 8;
    first.core.Path.outfit = {};
    first.core.Events.startEvent(first.core.Events.Executioner['executioner-command']);
    first.core.Events.loadScene('6');
    const enemy = first.$('#enemy');
    const wanderer = first.$('#wanderer');
    first.core.Events.damage(wanderer, enemy, 374, 'melee');
    assert.equal(enemy.data('hp'), 126);
    assert.equal(enemy.is('[data-digital]'), false);
    first.core.Events.damage(wanderer, enemy, 1, 'melee');
    assert.equal(enemy.data('hp'), 125);
    assert.equal(enemy.is('[data-digital]'), true);

    first.core.Events.setStatus(enemy, 'shield');
    first.core.Events.damage(wanderer, enemy, 20, 'melee');
    assert.equal(enemy.data('hp'), 145);
    restored = await fixture(first.snapshot());
    assert.equal(restored.$('#enemy').data('hp'), 145);
    assert.equal(restored.$('#enemy').is('[data-digital]'), true);
    assert.match(restored.$('#enemy .boss-ascii img').attr('src') ?? '', /regenerative-subject-ascii\.webp$/);
    assert.ok(restored.doc.querySelector('#attack_fists'));
  } finally { await first.close(); await restored?.close(); }
});

test('saving during the encounter warning restores combat with the full first attack delay', async () => {
  let shown = 0;
  const first = await fixture(undefined, 'zh-Hans', () => { shown++; });
  let restored: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Engine.activeModule = first.core.World;
    first.core.World.health = 8;
    first.core.Path.outfit = {};
    first.core.Events.startEvent(first.core.Events.Encounters[0]!);
    await Promise.resolve();
    assert.equal(shown, 1);
    assert.equal(first.core.Events.combatIntro, true);
    assert.equal(Reflect.get(first.core.Events, '_enemyAttackTimer'), undefined);
    const state = first.snapshot();
    const saved = state.district17Event as { phase: string; enemyAttackLeft: number };
    assert.equal(saved.phase, 'combat');
    assert.equal(saved.enemyAttackLeft, 1000);
    restored = await fixture(state, 'zh-Hans', () => { shown++; });
    assert.equal(restored.core.Events.combatIntro, false);
    assert.equal(restored.$('#wanderer').data('hp'), 8);
    assert.equal(restored.$('#enemy').data('hp'), 5);
    assert.equal(shown, 1);
  } finally { await first.close(); await restored?.close(); }
});

test('unknown or malformed snapshots do not execute arbitrary event data', async () => {
  const f = await fixture({ stores: { wood: 1 }, game: {}, district17Event: { version: 1, path: ['Global', '__proto__'], scene: 'start', module: 'Room', phase: 'story', loot: {}, fighters: {}, cooldowns: {} } });
  try { assert.equal(f.core.Events.activeEvent(), null); assert.equal(f.core.State.district17Event, undefined); }
  finally { await f.close(); }
});


test('a ranged or melee attack saved before impact lands exactly once after restore', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    Reflect.set(first.core.World, 'getHitChance', () => 1); first.$.fx.off = false;
    first.$('#attack_fists').click();
    const state = first.snapshot(), saved = state.district17Event as { attacks: Array<{ phase: string }> };
    assert.equal(saved.attacks[0]!.phase, 'pending');
    const before = first.$('#enemy').data('hp'), wood = state.stores!.wood; second = await fixture(state);
    await new Promise(resolve => setTimeout(resolve, 160));
    assert.equal(second.$('#enemy').data('hp'), before - 1);
    assert.equal(second.core.State.stores!.wood, wood + 1, 'the native threshold callback still runs');
    second.core.Engine.saveGame();
    assert.deepEqual((second.core.State.district17Event as { attacks: unknown[] }).attacks, []);
  } finally { await first.close(); await second?.close(); }
});

test('an attack saved after impact resumes its callback without applying damage twice', { timeout: 5000 }, async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    Reflect.set(first.core.World, 'getHitChance', () => 1); first.$.fx.off = false;
    const impact = Promise.withResolvers<NativeState>();
    const events = first.core.Events as typeof first.core.Events & {
      damage(fighter: JQuery, target: JQuery, damage: number, type: string, callback?: () => void): void;
    };
    const damage = events.damage;
    events.damage = function (fighter, target, ...args) {
      damage.call(this, fighter, target, ...args);
      if (fighter.attr('id') === 'wanderer' && target.attr('id') === 'enemy') impact.resolve(first.snapshot());
    };
    first.$('#attack_fists').click();
    const state = await impact.promise, saved = state.district17Event as { attacks: Array<{ phase: string }> };
    assert.equal(saved.attacks[0]!.phase, 'landed');
    const hp = first.$('#enemy').data('hp'), wood = state.stores!.wood; second = await fixture(state);
    await new Promise(resolve => setTimeout(resolve, 140));
    assert.equal(second.$('#enemy').data('hp'), hp);
    assert.equal(second.core.State.stores!.wood, wood + 1);
  } finally { await first.close(); await second?.close(); }
});

test('a saved dying enemy still explodes and cannot become free victory loot', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('blast');
    first.$('#enemy').data('hp', 0);
    const state = first.snapshot(), saved = state.district17Event as { phase: string; explosionLeft: number };
    assert.equal(saved.phase, 'explosion'); saved.explosionLeft = 5;
    second = await fixture(state); await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(second.core.World.health, 5, 'restoration applies the unpaid explosion damage');
  } finally { await first.close(); await second?.close(); }
});

test('an older combat save with zero player hp opens the defeat panel', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    first.$('#wanderer').data('hp', 0); first.core.World.health = 0;
    second = await fixture(first.snapshot());
    assert.equal(second.$('.eventPanel[data-combat-defeat]').length, 1);
    assert.equal(second.$('#fight, #lootButtons').length, 0);
    assert.equal(second.core.World.dead, true);
    assert.equal(second.core.State.district17Event, undefined);
    assert.deepEqual(second.core.Path.outfit, {});
    second.$('#confirm-defeat').trigger('click');
    assert.equal(second.core.Events.activeEvent(), null);
    assert.equal(second.core.State.district17CombatDefeat, undefined);
  } finally { await first.close(); await second?.close(); }
});

test('victory loot and native healing remain usable after reload without rerolling the reward', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    first.$('#enemy').data('hp', 0);
    const state = first.snapshot(), saved = state.district17Event as { phase: string; loot: Record<string, number> };
    assert.equal(saved.phase, 'victory'); assert.equal(saved.loot.meat, 4);
    second = await fixture(state);
    assert.equal(second.$('#take_meat').data('numLeft'), 4);
    assert.equal(second.$('[data-event-rewards] .event-reward-text').text(), '野兽倒下了。');
    assert.equal(second.$('.event-reward-text').attr('aria-label'), '战斗结算正文');
    assert.equal(second.$('.loot-list').attr('tabindex'), '0');
    assert.ok(second.doc.querySelector('#leaveBtn'));
    assert.ok(second.doc.querySelector('#healButtons #eat'));
    second.$('#leaveBtn').click(); await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(second.core.Events.activeEvent(), null);
    assert.equal(second.event.scenes.fight!.buttons, undefined, 'synthetic exit must not change future copies of the encounter');
  } finally { await first.close(); await second?.close(); }
});

test('expired temporary buffs clear after restore instead of becoming permanent', async () => {
  const first = await fixture(); let second: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    first.core.Path.outfit = { 'cured meat': 10 }; first.core.World.health = 8;
    first.core.Events.startEvent(first.event); first.core.Events.loadScene('fight');
    const state = first.snapshot(), saved = state.district17Event as { fighters: Record<string, { status: string; statusLeft: number }> };
    saved.fighters.enemy!.status = 'enraged'; saved.fighters.enemy!.statusLeft = 0;
    second = await fixture(state); await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(second.$('#enemy').data('status'), 'none');
  } finally { await first.close(); await second?.close(); }
});

test('a past death does not prevent later camp purchases from being saved', async () => {
  const f = await fixture();
  try {
    f.core.World.dead = true;
    f.core.Events.startEvent(f.event);
    assert.equal((f.snapshot().district17Event as { scene: string }).scene, 'start');
  } finally { await f.close(); }
});
