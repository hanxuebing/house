import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window as TestWindow } from 'happy-dom';
import { initializeNativeCore, type NativeState } from '../src/survival/engine/dist/index.js';
import { createButtonHelpResolver } from '../src/survival/hints/button-help';
import type { ButtonHelp } from '../src/survival/hints/types';
import { createInitialUiState } from '../src/survival/ui/types';
import { reconcileSociety } from '../src/survival/domain/society';
import { districtState, prepareInteraction, settlePrepared, interactionStatus } from '../src/survival/domain/interactions';

const words = (help: ButtonHelp | null): string => {
  assert.ok(help);
  return [help.title, help.description, ...(help.details ?? [])].join(' ');
};
function host(state: NativeState = { stores: {}, game: {} }) {
  const window = new TestWindow({ url: 'http://127.0.0.1:4177/survival/' });
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.min.js', import.meta.url), 'utf8'));
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.color-2.1.2.min.js', import.meta.url), 'utf8'));
  const document = window.document as unknown as Document;
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const native = initializeNativeCore({ jquery, window: window as unknown as Window, document });
  native.replaceState(state);
  for (const [key, value] of Object.entries(native.AudioEngine)) if (typeof value === 'function') Reflect.set(native.AudioEngine, key, () => {});
  const ui = createInitialUiState();
  const resolve = createButtonHelpResolver(() => ({ native, ui, jquery }));
  const element = (html: string, selector = 'button'): HTMLElement => {
    document.body.innerHTML = html;
    const target = document.querySelector<HTMLElement>(selector);
    assert.ok(target);
    return target;
  };
  return { window, document, jquery, native, ui, resolve, element, async close() { native.dispose(); await window.happyDOM.close(); } };
}
const frozen = <T>(value: T): T => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(frozen);
  }
  return value;
};

test('hover title excludes nested native costs/cooldowns while preserving original tooltip and DOM', async () => {
  const game = host({ stores: { wood: 3 }, game: { temperature: { value: 3 }, buildings: {} } });
  try {
    const target = game.element('<div id="buildBtns"><button id="build_hut" buildThing="hut" title="原来的建造提示">避难棚<div class="cooldown">9.9s</div><div class="tooltip"><div class="row_key">废木材</div><div class="row_val">100</div></div></button></div>');
    const before = game.document.body.innerHTML;
    const help = game.resolve(target);
    assert.equal(help?.title, '避难棚');
    assert.match(words(help), /费用：废木材 100/);
    assert.match(words(help), /物资不足：废木材需要100，现有3/);
    assert.match(words(help), /原来的建造提示/);
    assert.match(words(help), /居住空间/);
    assert.equal(game.document.body.innerHTML, before);
    assert.equal(target.getAttribute('title'), '原来的建造提示');
  } finally { await game.close(); }
});

test('fire hints match real native 3/4 levels and still-paid stoking at the cap', async () => {
  const game = host({ stores: { wood: 3 }, game: { fire: { value: 4 }, builder: { level: 4 }, temperature: { value: 3 } } });
  try {
    const target = game.element('<button id="field-fire"><span class="field-action-label">添柴</span><small class="field-action-state">废木材1</small></button><div id="stokeButton" class="button">添柴<div class="tooltip"><div class="row_key">废木材</div><div class="row_val">1</div></div></div>');
    const description = words(game.resolve(target));
    assert.match(description, /消耗1份废木材/);
    assert.match(description, /当前已达4档/);
    assert.match(description, /仍会消耗1份废木材/);
    assert.doesNotMatch(description, /停产|冻死|停止.*来人/);
    game.native.Room.stokeFire();
    assert.equal(game.native.State.stores?.wood, 2);
    assert.equal(game.native.State.game?.fire?.value, 4);
    game.native.replaceState({ game: { fire: { value: 0 }, builder: { level: 4 } }, stores: {} });
    const initial = words(game.resolve(target));
    assert.match(initial, /点到3档/);
    assert.match(initial, /炉旁备用柴/);
    assert.doesNotMatch(initial, /物资不足/);
  } finally { await game.close(); }
});

test('a Vue action cost title merges with matching native costs without losing other original hints', async () => {
  const game = host({ stores: { wood: 4 }, game: { fire: { value: 3 } } });
  try {
    const target = game.element('<button id="field-fire" title="废木材 1"><span class="field-action-label">添柴</span></button><div id="stokeButton" class="button">添柴<div class="tooltip"><div class="row_key">废木材</div><div class="row_val">1</div></div></div>');
    assert.equal(game.resolve(target)?.details?.filter(line => line.includes('废木材 1')).length, 1);
    assert.ok(!game.resolve(target)?.details?.some(line => line.startsWith('原提示：')));
    assert.equal(target.getAttribute('title'), '废木材 1');
    assert.match(words(game.resolve(target, '添柴会延缓火力衰退')), /原提示：添柴会延缓火力衰退/);
  } finally { await game.close(); }
});

test('four-level initial fire uses household fuel and followup time means active play and game days', async () => {
  const game = host({ stores: {}, game: { fire: { value: 4 }, builder: { level: 4 } } });
  try {
    const target = game.element('<button id="stokeButton">添柴<div class="tooltip"><div class="row_key">废木材</div><div class="row_val">1</div></div></button>');
    const description = words(game.resolve(target));
    assert.match(description, /当前已达4档，使用炉旁备用柴/);
    assert.doesNotMatch(description, /仍会消耗1|费用：|物资不足/);
    game.native.Room.stokeFire();
    assert.equal(game.native.State.game?.fire?.value, 4);
    assert.equal(game.native.State.stores?.wood, undefined);
    const followup = game.element('<button data-resident-action="followup">问约定</button>');
    assert.match(words(game.resolve(followup)), /赠食后累计游玩60秒/);
    assert.match(words(game.resolve(followup)), /页面可见且正在游玩/);
    assert.match(words(game.resolve(followup)), /每个游戏日最多结算3份/);
  } finally { await game.close(); }
});

test('real native costs use the expedition outfit in the world, and cooldown state stays intact', async () => {
  const game = host({ stores: { medicine: 20 }, game: {}, cooldown: { meds: 6 } });
  try {
    game.native.Path.outfit = { medicine: 0 };
    game.native.Engine.activeModule = game.native.World;
    game.native.Engine.options.doubleTime = true;
    const target = game.element('<button id="meds" disabled>用药<div class="tooltip"><div class="row_key">药品</div><div class="row_val">1</div></div></button>');
    // Use the native translation rather than rely on the display word chosen by a test.
    target.querySelector('.row_key')!.textContent = game.native.translate('medicine');
    const before = JSON.stringify(game.native.State);
    const description = words(game.resolve(target, '旧药品提示'));
    assert.match(description, /现有0/);
    assert.match(description, /3\.0秒/);
    assert.match(description, /旧药品提示/);
    assert.equal(JSON.stringify(game.native.State), before);
    assert.equal(game.native.Path.outfit.medicine, 0);
  } finally { await game.close(); }
});

test('worker +10 explains available gatherers and agrees with the original handler limit', async () => {
  const game = host({ stores: {}, game: { population: 8, workers: { hunter: 6 } } });
  try {
    const target = game.element('<div class="workerRow" key="hunter"><div class="row_key">回收员</div><div class="upManyBtn"></div><div class="tooltip"><div class="storeRow"><div class="row_key">食物</div><div class="row_val">0.5 / 10秒</div></div></div></div>', '.upManyBtn');
    const description = words(game.resolve(target));
    assert.match(description, /最多调配10人/);
    assert.match(description, /当前可调配采集员：2人/);
    assert.match(description, /这次最多增加2人/);
    assert.match(description, /生产与消耗：食物 0.5 \/ 10秒/);
    assert.doesNotMatch(description, /费用：|库存：/);
    Reflect.apply(game.native.Outside.increaseWorker, target, [{ data: [10] }]);
    assert.equal(game.native.State.game?.workers?.hunter, 8);
  } finally { await game.close(); }
});

test('backpack ±10 is bounded by stock and carrying capacity rather than promising ten items', async () => {
  const game = host({ stores: { 'cured meat': 3 }, outfit: {}, game: {} });
  try {
    game.native.Path.outfit = {};
    const target = game.element('<div class="outfitRow" key="cured meat"><div class="row_key">口粮</div><div class="upManyBtn"></div></div>', '.upManyBtn');
    const description = words(game.resolve(target));
    assert.match(description, /最多装入10份/);
    assert.match(description, /库存与剩余承重/);
    assert.match(description, /点击出发时才/);
    const increase: unknown = Reflect.get(game.native.Path, 'increaseSupply');
    assert.equal(typeof increase, 'function');
    Reflect.apply(increase as (event: unknown) => void, target, [{ data: [10] }]);
    assert.equal(game.native.Path.outfit['cured meat'], 3);
    assert.equal(game.native.State.stores?.['cured meat'], 3);
    const decrease: unknown = Reflect.get(game.native.Path, 'decreaseSupply');
    target.className = 'dnManyBtn';
    assert.match(words(game.resolve(target)), /不会卸成负数/);
    Reflect.apply(decrease as (event: unknown) => void, target, [{ data: [10] }]);
    assert.equal(game.native.Path.outfit['cured meat'], 0);
  } finally { await game.close(); }
});

test('offer/scout/followup descriptions agree with actual domain payment and eligibility rules', async () => {
  const map = Array.from({ length: 61 }, () => Array<string>(61).fill('.'));
  const mask = Array.from({ length: 61 }, () => Array<boolean>(61).fill(false));
  map[31][30] = 'H';
  const state: NativeState = { stores: { 'cured meat': 2, wood: 20 }, game: { population: 1, world: { map, mask } } };
  const resident = reconcileSociety(state, 1).roster[0];
  const game = host(state);
  try {
    const offer = game.element('<button data-resident-action="offer">分食</button>');
    assert.match(words(game.resolve(offer)), /接受后才实际扣除/);
    const offerAttempt = prepareInteraction(state, resident.id, 'offer', '', 'hint-offer');
    assert.ok(offerAttempt.ok);
    assert.deepEqual(offerAttempt.cost, { 'cured meat': 1 });
    assert.equal(settlePrepared(state, offerAttempt, 'assist').ok, true);
    const data = districtState(state);
    data.elapsed = 59;
    assert.equal(interactionStatus(state, resident.id, 'followup').ok, false);
    data.elapsed = 60;
    assert.equal(interactionStatus(state, resident.id, 'followup').ok, true);
    const followup = game.element('<button data-resident-action="followup">问约定</button>');
    assert.match(words(game.resolve(followup)), /累计游玩60秒/);
    assert.match(words(game.resolve(followup)), /只能结清一次/);
    assert.match(words(game.resolve(followup)), /每个游戏日最多结算3份/);
    const scout = game.element('<button data-resident-action="scout">问路</button>');
    const scoutWords = words(game.resolve(scout));
    assert.match(scoutWords, /10份废木材/);
    assert.match(scoutWords, /不会直接揭开迷雾/);
    const scoutAttempt = prepareInteraction(state, resident.id, 'scout', '用10份废木材交换', 'hint-scout');
    assert.ok(scoutAttempt.ok);
    assert.deepEqual(scoutAttempt.cost, { wood: 10 });
    const legacyProposal = interactionStatus(state, resident.id, 'scout', '用10份燃材交换');
    assert.deepEqual(legacyProposal, { ok: true, cost: { wood: 10 } });
    assert.equal(settlePrepared(state, scoutAttempt, 'obstruct').ok, true);
    assert.equal(state.stores?.wood, 24, 'refusal does not spend the proposed 10 wood; accepted offer gave 4');
  } finally { await game.close(); }
});

test('settings, menus, ending and import confirmation distinguish consequences without reading secrets', async () => {
  const game = host();
  try {
    const secret = game.document.createElement('input');
    secret.type = 'password';
    Object.defineProperty(secret, 'value', { get() { throw new Error('Help must not inspect a Key'); } });
    game.document.body.append(secret);
    const button = game.document.createElement('button');
    button.id = 'key-apply';
    game.document.body.append(button);
    assert.match(words(game.resolve(button)), /页面内存/);
    assert.match(words(game.resolve(button)), /账户额度/);
    const motion = game.element('<label>场景动态<input id="port-motion" type="checkbox"></label>', 'input');
    assert.match(words(game.resolve(motion)), /不会暂停生产、炉火衰退/);
    const ending = game.element('<span class="endGameOption">重新开始</span>', 'span');
    assert.match(words(game.resolve(ending)), /清除当前本局进度/);
    const menu = game.element('<span class="menuBtn">重启</span>', 'span');
    assert.match(words(game.resolve(menu)), /打开重新开始的确认/);
    const active = { title: game.native.translate('Export / Import'), scenes: { confirm: { buttons: {} }, inputImport: { buttons: {} } } };
    Reflect.set(game.native.Events, 'eventStack', [active]);
    game.native.Events.activeScene = 'confirm';
    const yes = game.element('<div id="event" class="eventPanel"><button id="yes">确认</button></div>');
    assert.match(words(game.resolve(yes)), /进入存档代码输入流程/);
    game.native.Events.activeScene = 'inputImport';
    yes.id = 'okay';
    assert.match(words(game.resolve(yes)), /替换当前本局存档并重新载入/);
  } finally { await game.close(); }
});

test('nested discard options take precedence over their enclosing loot button', async () => {
  const game = host();
  try {
    const target = game.element('<div id="take_meat" class="button">拾取<div id="dropMenu"><div id="drop_cured-meat">口粮 x2</div><div id="no_drop">不丢</div></div></div>', '#drop_cured-meat');
    assert.match(words(game.resolve(target)), /从本次行囊丢掉/);
    assert.doesNotMatch(game.resolve(target)?.description ?? '', /尝试把这一项物资装入/);
    const cancel = game.document.getElementById('no_drop')!;
    assert.match(words(game.resolve(cancel)), /保留当前行囊/);
  } finally { await game.close(); }
});

test('unknown dynamic events retain their actual label and current event context', async () => {
  const game = host();
  try {
    const target = game.element('<div class="eventPanel"><div class="eventTitle">管廊里的敲门声</div><button id="listen-again">再听一次<div class="cooldown">5s</div></button></div>');
    const help = game.resolve(target);
    assert.equal(help?.title, '再听一次');
    assert.match(words(help), /管廊里的敲门声/);
    assert.doesNotMatch(help?.description ?? '', /^点击执行/);
  } finally { await game.close(); }
});

test('resolving every modern action and a native event is read-only and never invokes handlers or models', async () => {
  const state: NativeState = frozen({ stores: { wood: 3 }, game: { fire: { value: 2 } }, district17: { unnormalized: 'keep' } });
  const game = host(state);
  const originalFetch = globalThis.fetch;
  let modelCalls = 0, actions = 0;
  globalThis.fetch = async () => { modelCalls++; throw new Error('Hover cannot call a model'); };
  try {
    const ids = ['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers', 'field-open-full', 'field-open-workspace', 'port-intel', 'port-settings', 'port-key', 'key-apply', 'key-clear', 'resident-leave', 'port-ascii', 'port-motion', 'port-background'];
    game.document.body.innerHTML = ids.map(id => `<button id="${id}" title="原提示">${id}</button>`).join('') + ['offer', 'explain', 'scout', 'followup'].map(action => `<button data-resident-action="${action}">${action}</button>`).join('');
    game.jquery('button').on('click', () => actions++);
    const beforeDom = game.document.body.innerHTML, beforeState = JSON.stringify(state);
    for (const target of game.document.querySelectorAll<HTMLElement>('button')) assert.ok(game.resolve(target));
    assert.equal(game.document.body.innerHTML, beforeDom);
    assert.equal(JSON.stringify(state), beforeState);
    assert.equal(actions, 0);
    assert.equal(modelCalls, 0);
    assert.deepEqual(state.district17, { unnormalized: 'keep' });
  } finally { globalThis.fetch = originalFetch; await game.close(); }
});
