import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window as TestWindow } from 'happy-dom';
import { initializeNativeCore, message, type Locale, type NativeState } from '../src/survival/engine/dist/index.js';
import { createButtonHelpResolver } from '../src/survival/hints/button-help';
import { itemHelpDescriptions } from '../src/survival/hints/item-help';
import type { ButtonHelp } from '../src/survival/hints/types';
import { createInitialUiState } from '../src/survival/ui/types';
import { reconcileSociety } from '../src/survival/domain/society';
import { districtState, prepareInteraction, settlePrepared, interactionStatus } from '../src/survival/domain/interactions';

const words = (help: ButtonHelp | null): string => {
  assert.ok(help);
  return [help.title, help.description, ...(help.details ?? []), ...(help.unavailableReasons ?? [])].join(' ');
};
function host(state: NativeState = { stores: {}, game: {} }, locale: Locale = 'zh-Hans') {
  const window = new TestWindow({ url: 'http://127.0.0.1:4177/survival/' });
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.min.js', import.meta.url), 'utf8'));
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.color-2.1.2.min.js', import.meta.url), 'utf8'));
  const document = window.document as unknown as Document;
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const native = initializeNativeCore({ jquery, window: window as unknown as Window, document, locale });
  native.replaceState(state);
  for (const [key, value] of Object.entries(native.AudioEngine)) if (typeof value === 'function') Reflect.set(native.AudioEngine, key, () => {});
  const ui = createInitialUiState(false, locale);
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
    assert.match(words(help), /还缺97/);
    assert.deepEqual(help?.costs, [{ key: 'wood', label: '废木材', required: 100, available: 3, missing: 97 }]);
    assert.match(words(help), /原来的建造提示/);
    assert.match(words(help), /居住空间/);
    assert.match(words(help), /已建 0，上限 20/);
    assert.equal(game.document.body.innerHTML, before);
    assert.equal(target.getAttribute('title'), '原来的建造提示');
    game.native.State.game!.buildings!.hut = 20;
    target.setAttribute('disabled', '');
    assert.match(words(game.resolve(target)), /已达到当前数量上限（20\/20）/);
  } finally { await game.close(); }
});

test('English construction hints reuse translated recipes and keep semantic costs and shortage details', async () => {
  const game = host({ stores: { wood: 3 }, game: { temperature: { value: 3 }, buildings: {} } }, 'en');
  try {
    const target = game.element('<div id="buildBtns"><button id="build_hut" buildThing="hut">temporary shelter<div class="tooltip"><div class="row_key" data-resource-key="wood">scrap wood</div><div class="row_val">100</div></div></button></div>');
    const help = game.resolve(target);
    assert.match(words(help), /shelter/i);
    assert.match(words(help), /Cost: scrap wood 100/);
    assert.match(words(help), /short 97/);
    assert.match(words(help), /Built 0 of 20 allowed/);
    assert.doesNotMatch(words(help), /\p{Script=Han}/u);
    assert.deepEqual(help?.costs, [{ key: 'wood', label: 'scrap wood', required: 100, available: 3, missing: 97 }]);
    assert.deepEqual(Object.values(help?.detailKinds ?? {}), ['cost', 'cost']);
  } finally { await game.close(); }
});

test('cost rows read the real increasing native hut price without invoking recipe getters on hover', async () => {
  const game = host({ stores: { wood: 20 }, game: { temperature: { value: 3 }, buildings: { hut: 0 } } });
  try {
    const catalog = Reflect.get(game.native.Room, 'Craftables') as Record<string, { cost(): Record<string, number> }>;
    const nativeCost = catalog.hut.cost;
    const section = game.document.createElement('div'); section.id = 'buildBtns'; game.document.body.append(section);
    for (const [count, required] of [[0, 100], [2, 200], [5, 350]]) {
      game.native.State.game!.buildings!.hut = count;
      const actualCost = nativeCost();
      assert.equal(actualCost.wood, required);
      section.replaceChildren();
      const button = new game.native.Button.Button({ id: 'build_hut', text: '避难棚', cost: actualCost });
      button.attr('buildThing', 'hut').appendTo(section);
      catalog.hut.cost = () => { throw Error('Resolving a hint must not call recipe costs'); };
      const before = JSON.stringify(game.native.State);
      const help = game.resolve(button[0]);
      assert.deepEqual(help?.costs, [{ key: 'wood', label: game.native.translate('wood'), required, available: 20, missing: required - 20 }]);
      assert.match(words(help), new RegExp(`还缺${required - 20}`));
      assert.equal(JSON.stringify(game.native.State), before);
      catalog.hut.cost = nativeCost;
    }
  } finally { await game.close(); }
});

test('a native cost keeps the right resource when the displayed label matches another item', async () => {
  const game = host({ stores: { wood: 50, coal: 2 }, game: {} });
  try {
    const button = new game.native.Button.Button({ id: 'build_steelworks', text: '加工', cost: { coal: 10 } });
    game.jquery(game.document.body).append(button);
    button.find('.row_key').text(game.native.translate('wood'));
    assert.deepEqual(game.resolve(button[0])?.costs, [
      { key: 'coal', label: game.native.translate('wood'), required: 10, available: 2, missing: 8 },
    ]);
  } finally { await game.close(); }
});

test('cost rows resolve unseen materials to zero and keep unknown resources explicitly unknown', async () => {
  const game = host({ stores: {}, game: {} });
  try {
    const target = game.element('<button buildThing="torch">照明工具<div class="tooltip"><div class="row_key"></div><div class="row_val">1</div><div class="row_key">未知样本</div><div class="row_val">3</div></div></button>');
    target.querySelector('.row_key')!.textContent = game.native.translate('cloth');
    const help = game.resolve(target);
    assert.deepEqual(help?.costs, [
      { key: 'cloth', label: game.native.translate('cloth'), required: 1, available: 0, missing: 1 },
      { key: undefined, label: '未知样本', required: 3 },
    ]);
    assert.match(words(help), /现有0，还缺1/);
    assert.doesNotMatch(words(help), /未知样本需要3，现有0/);
  } finally { await game.close(); }
});

test('every native craft, trade and fabrication recipe has a concrete item effect', async () => {
  const game = host();
  try {
    for (const [owner, catalogName, sectionId, attribute] of [
      [game.native.Room, 'Craftables', 'craftBtns', 'buildThing'],
      [game.native.Room, 'TradeGoods', 'buyBtns', 'buildThing'],
      [game.native.Fabricator, 'Craftables', 'fabricateButtons', 'fabricateThing'],
    ] as const) {
      const catalog = Reflect.get(owner, catalogName) as Record<string, unknown>;
      for (const key of Object.keys(catalog)) {
        assert.ok(itemHelpDescriptions[key], key + ' has a verified purpose');
        const section = game.document.createElement('div'); section.id = sectionId;
        const target = game.document.createElement('button'); target.setAttribute(attribute, key); target.textContent = game.native.translate(key);
        section.append(target); game.document.body.replaceChildren(section);
        const help = game.resolve(target);
        assert.equal(help?.description, itemHelpDescriptions[key]);
        assert.doesNotMatch(help?.description ?? '', /加工为|完成后用于街区发展|按当前配方制作/);
      }
    }
    assert.match(itemHelpDescriptions.rifle, /每次射击消耗1份弹药/);
    assert.match(itemHelpDescriptions['kinetic armour'], /85.*护盾/);
    assert.match(itemHelpDescriptions['cargo drone'], /110.*不叠加/);
    assert.match(itemHelpDescriptions.hypo, /一批5份.*恢复30点/);
    assert.match(itemHelpDescriptions.glowstone, /不会消耗火把/);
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
    assert.equal(game.resolve(target)?.costs, undefined, 'starter household fuel must not produce a camp inventory shortage');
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
    assert.deepEqual(game.resolve(target)?.costs, [{ key: 'medicine', label: game.native.translate('medicine'), required: 1, available: 0, missing: 1 }]);
    game.native.Path.outfit.medicine = 1;
    assert.deepEqual(game.resolve(target)?.costs, [{ key: 'medicine', label: game.native.translate('medicine'), required: 1, available: 1, missing: 0 }]);
    game.native.Engine.activeModule = game.native.Room;
    assert.deepEqual(game.resolve(target)?.costs, [{ key: 'medicine', label: game.native.translate('medicine'), required: 1, available: 20, missing: 0 }]);
  } finally { await game.close(); }
});

test('eating rations uses a short hint while retaining unavailable reasons', async () => {
  const game = host();
  try {
    game.native.Path.outfit = { 'cured meat': 1 };
    game.native.World.health = 5;
    const target = game.element('<div class="eventPanel"><button id="eat">吃口粮<div class="tooltip"><div class="row_key" data-resource-key="cured meat">口粮</div><div class="row_val">1</div></div></button></div>');
    const available = game.resolve(target);
    assert.match(available?.description ?? '', /1份口粮.*恢复生命/);
    assert.equal(available?.costs, undefined);
    assert.equal(available?.details, undefined);
    assert.deepEqual(available?.unavailableReasons, []);

    target.setAttribute('disabled', '');
    game.native.Path.outfit['cured meat'] = 0;
    const unavailable = game.resolve(target);
    assert.match(unavailable?.unavailableReasons?.join('') ?? '', /口粮还缺1/);
    assert.equal(unavailable?.costs, undefined);
    assert.equal(unavailable?.details, undefined);
  } finally { await game.close(); }
});

test('task panels and production summaries explain their actual purpose and material-free controls', async () => {
  const game = host();
  try {
    assert.equal(game.resolve(game.element('<details id="terminal-system"><summary id="terminal-system-toggle">菜单</summary><button>情报记录</button></details>', 'summary')), null);
    assert.equal(game.resolve(game.document.querySelector('button')!), null);
    const cases = [
      ['workspace-task-fabricator', /高密度合金.*蓝图/],
      ['workspace-task-ship', /检查船体.*引擎/],
      ['workspace-close', /关闭.*面板.*保留/],
    ] as const;
    for (const [id, purpose] of cases) {
      const target = game.element(`<button id="${id}">${id}</button>`);
      const help = game.resolve(target);
      assert.match(words(help), purpose);
      assert.match(words(help), /无需消耗物资/);
      assert.equal(help?.costs, undefined);
    }
    const production = game.element('<details class="production-resource"><summary>废木材 +3 / 10秒 来源</summary></details>', 'summary');
    const help = game.resolve(production);
    assert.match(words(help), /产出与消耗来源/);
    assert.match(words(help), /每10秒/);
    assert.doesNotMatch(words(help), /世界背景|幸存日记|完整操作台/);
    const unknown = game.element('<button id="unexpected-action">处理样本</button>');
    assert.doesNotMatch(words(game.resolve(unknown)), /无需消耗物资|免费/);
  } finally { await game.close(); }
});

test('cost and item help stays read-only even when native getters and handlers would mutate state', async () => {
  const state = frozen<NativeState>({ stores: { wood: 2 }, game: { buildings: { hut: 1 }, temperature: { value: 3 } } });
  const game = host(state);
  try {
    const forbidden = () => { throw Error('Hints must never invoke gameplay getters or handlers'); };
    game.native.Path.getFreeSpace = forbidden;
    game.native.Path.getCapacity = forbidden;
    game.native.World.getMaxHealth = forbidden;
    game.native.Room.build = forbidden;
    const catalog = Reflect.get(game.native.Room, 'Craftables') as Record<string, { cost(): unknown }>;
    for (const recipe of Object.values(catalog)) recipe.cost = forbidden;
    const target = game.element('<button buildThing="hut">避难棚<div class="tooltip"><div class="row_key">废木材</div><div class="row_val">150</div></div></button>');
    const before = JSON.stringify(state), dom = game.document.body.innerHTML;
    const help = game.resolve(target);
    assert.equal(help?.costs?.[0].missing, 148);
    assert.match(words(help), /居住空间/);
    assert.equal(JSON.stringify(state), before);
    assert.equal(game.document.body.innerHTML, dom);
  } finally { await game.close(); }
});

test('worker arrows have no hints and retain the native assignment limits', async () => {
  const game = host({ stores: {}, game: { population: 8, workers: { hunter: 6 } } });
  try {
    const panel = game.element('<div id="outsidePanel"></div>', '#outsidePanel');
    game.native.Outside.updateWorkersView();
    const row = panel.querySelector<HTMLElement>('#workers_row_hunter')!;
    assert.equal(row.querySelector('.tooltip'), null);
    for (const selector of ['.upBtn', '.upManyBtn', '.dnBtn', '.dnManyBtn']) {
      assert.equal(game.resolve(row.querySelector<HTMLElement>(selector)!), null);
    }
    row.querySelector<HTMLElement>('.upManyBtn')!.click();
    assert.equal(game.native.State.game?.workers?.hunter, 8);
    row.querySelector<HTMLElement>('.dnManyBtn')!.click();
    assert.equal(game.native.State.game?.workers?.hunter, 0);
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

test('backpack row hints retain native item effects, weight, available stock and skill descriptions', async () => {
  const game = host({ stores: { 'cured meat': 3 }, game: {} });
  try {
    const item = game.native.Path.createOutfittingRow('cured meat', 0, { type: 'tool', desc: '恢复生命' });
    item.appendTo(game.document.body);
    const help = game.resolve(item[0]);
    assert.equal(help?.title, '口粮');
    assert.equal(help?.description, '恢复生命');
    assert.deepEqual(help?.details, ['负重 1', '可用 3']);
    item.find('.numAvailable').text('2');
    assert.deepEqual(game.resolve(item[0])?.details, ['负重 1', '可用 2']);

    const perk = game.element('<div class="perkRow"><div class="row_key">侦察</div><div class="tooltip">扩大探索视野。</div></div>', '.perkRow');
    assert.deepEqual(game.resolve(perk), { title: '侦察', description: '扩大探索视野。' });
  } finally { await game.close(); }
});

test('native backpack capacity counts carried weight and uses the largest upgrade', async () => {
  const stores: Record<string, number> = {};
  const game = host({ stores, game: {} });
  try {
    const path = game.native.Path;
    path.outfit = { 'cured meat': 2, rifle: 1, bullets: 10 };
    assert.equal(path.getCapacity(), 10);
    assert.equal(path.getFreeSpace(), 2);
    stores.rucksack = 1;
    assert.equal(path.getCapacity(), 20);
    stores['cargo drone'] = 1;
    assert.equal(path.getCapacity(), 110);
    assert.equal(path.getFreeSpace(), 102);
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
    assert.match(words(game.resolve(button)), /当前浏览器/);
    assert.match(words(game.resolve(button)), /账户额度/);
    const motion = game.element('<label>场景动态<input id="port-motion" type="checkbox"></label>', 'input');
    assert.match(words(game.resolve(motion)), /不会暂停生产、炉火衰退/);
    const ending = game.element('<span class="endGameOption" data-ending-action="restart">重新开始</span>', 'span');
    assert.match(words(game.resolve(ending)), /清除当前本局进度/);
    const menu = game.element('<span class="menuBtn">重启</span>', 'span');
    assert.equal(game.resolve(menu), null, 'menu entries do not show hover hints');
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

test('full-pack pickup explains the shortcut and the make-room button opens its own help', async () => {
  const game = host();
  try {
    const take = game.element('<div id="take_meat" class="button lootTake" data-needs-space>生肉 [1]</div><button class="button lootMakeRoom">腾出空间</button>', '#take_meat');
    const makeRoom = game.document.querySelector<HTMLElement>('.lootMakeRoom')!;
    assert.equal(game.resolve(makeRoom), null);
    assert.match(game.resolve(take)?.description ?? '', /点击选择要放下的物资/);
    take.removeAttribute('data-needs-space');
    assert.equal(game.resolve(take)?.description, '每次拾取 1 件。');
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

test('inventory uses shared hints with quantity and building effects without action costs', async () => {
  const game = host();
  try {
    const target = game.element('<div data-inventory-hint="hut" data-inventory-label="避难棚" data-building="hut" data-inventory-quantity="3" data-inventory-description="每座容纳4名幸存者"></div>', '[data-inventory-hint]');
    assert.deepEqual(game.resolve(target), { title: '避难棚', description: '每座容纳4名幸存者', details: ['已建数量：3'] });
    target.dataset.inventoryMaximum = '20';
    assert.deepEqual(game.resolve(target)?.details, ['已建 3，上限 20']);
    target.removeAttribute('data-building');
    target.dataset.inventoryHint = 'bait';
    target.dataset.inventoryLabel = '诱饵';
    target.removeAttribute('data-inventory-description');
    assert.equal(game.resolve(target)?.details?.[0], '当前库存：3');
    assert.equal(game.resolve(target)?.costs, undefined);
  } finally { await game.close(); }
});


test('map zoom hints contain only the selected scale action', async () => {
  const game = host();
  try {
    for (const [label, title] of [['1×', '查看全图'], ['2×', '放大 2 倍'], ['4×', '放大 4 倍']]) {
      const target = game.element(`<div class="terrain-controls" aria-label="Map zoom"><button data-map-zoom="${label.replace('×', '')}">${label}</button></div>`);
      assert.deepEqual(game.resolve(target), { title, description: '' });
    }
  } finally { await game.close(); }
});


test('compass purchase explains the owned limit using the same name as inventory without suggesting more materials are needed', async () => {
  const game = host({ stores: { compass: 1, fur: 0, scales: 0, teeth: 0 } });
  try {
    assert.equal(game.native.translate('buy compass'), '购买手持导航仪');
    assert.equal(game.native.translate('compass'), '手持导航仪');
    for (const direction of ['east', 'west', 'north', 'south', 'northeast', 'northwest', 'southeast', 'southwest']) {
      const text = game.native.translate('the compass points ' + direction);
      assert.match(text, /^手持导航仪指向/);
      assert.doesNotMatch(text, /罗盘|离线定位器/);
    }
    assert.match(game.native.translate('the old compass is dented and dusty, but it looks to work.'), /手持导航仪/);
    assert.doesNotMatch(itemHelpDescriptions.compass!, /罗盘|离线定位器/);
    const before = JSON.stringify(game.native.State);
    for (const html of [
      '<div class="eventPanel"><button id="buyCompass" disabled>购买手持导航仪</button></div>',
      '<div id="buyBtns"><button buildThing="compass" disabled>手持导航仪</button></div>',
    ]) {
      const help = game.resolve(game.element(html));
      assert.match(words(help), /已拥有1个.*无需重复购买/);
      assert.match(words(help), /行囊与出发/);
      assert.equal(help?.costs, undefined);
      assert.doesNotMatch(words(help), /物资不足|还缺/);
    }
    assert.equal(JSON.stringify(game.native.State), before);
    game.native.State.stores!.compass = 0;
    const help = game.resolve(game.element('<div class="eventPanel"><button id="buyCompass">购买手持导航仪</button></div>'));
    assert.match(words(help), /获得后开放行囊与出发/);
    assert.doesNotMatch(words(help), /已拥有/);
    const launcher = game.element('<button id="field-pack" disabled>行囊与出发</button>');
    launcher.title = message('zh-Hans', 'ui.opening.exploration.detail');
    const locked = game.resolve(launcher);
    assert.equal(locked?.details?.filter(line => line.includes(launcher.title)).length, 1);
    assert.match(words(locked), /手持导航仪/);
    assert.match(words(locked), /B\.W\.O 安保/);
    assert.match(words(locked), /交换站/);
    assert.doesNotMatch(words(locked), /定位器|贸易站|原提示/);
  } finally { await game.close(); }
});

test('Master lessons explain the actual permanent benefit, one-choice limit and paid lodging without executing choices', async () => {
  const game = host({ stores: { 'cured meat': 100, fur: 100, torch: 1 }, character: { perks: {} }, game: {} });
  try {
    const master = game.native.Events.Room.find(event => event.title === game.native.translate('The Master'))!;
    assert.ok(master);
    Reflect.set(game.native.Events, 'eventStack', [master]);
    const before = JSON.stringify(game.native.State);
    game.native.Events.activeScene = 'start';
    const agree = game.resolve(game.element('<div class="eventPanel"><button id="agree">同意</button></div>'));
    assert.match(words(agree), /留宿费用.*永久战斗技能.*闪避、命中和近战伤害/);
    assert.match(words(agree), /只支付一次.*不会退还/);
    game.native.Events.activeScene = 'agree';
    const lessons = [
      ['evasion', '避实就虚', /80%降至64%/],
      ['precision', '精密', /80%提高到90%/],
      ['force', '野蛮人', /提高50%.*向下取整.*骨枪2→3/],
    ] as const;
    for (const [id, title, effect] of lessons) {
      assert.equal(master.scenes.agree!.buttons![id]!.text, title);
      const help = game.resolve(game.element(`<div class="eventPanel"><button id="${id}">${title}</button></div>`));
      assert.equal(help?.title, title);
      assert.match(words(help), effect);
      assert.match(words(help), /只能学一项.*无需再次支付材料.*死亡不会丢失/);
      assert.doesNotMatch(help?.description ?? '', /沿当前分支推进|结束宗师/);
    }
    const noLesson = game.resolve(game.element('<div class="eventPanel"><button id="nothing">不学了</button></div>'));
    assert.match(words(noLesson), /不学习技能.*不会退还/);
    assert.equal(JSON.stringify(game.native.State), before, 'reading a skill choice never pays the fee or grants the perk');
  } finally { await game.close(); }
});


test('job rows list signed per-person consumption and output independently of staffing', async () => {
  const game = host({ stores: {}, game: { population: 8, workers: { charcutier: 0, hunter: 0 } } });
  try {
    const panel = game.element('<div id="outsidePanel"></div>', '#outsidePanel');
    const expected = {
      title: '配餐员',
      description: '每人 / 每10秒',
      details: ['生食 -5', '废木材 -5', '口粮 +1'],
      detailKinds: { '生食 -5': 'consumption', '废木材 -5': 'consumption', '口粮 +1': 'production' },
    };
    for (const count of [0, 1, 3]) {
      game.native.State.game!.workers!.charcutier = count;
      game.native.Outside.updateWorkersView();
      const row = panel.querySelector<HTMLElement>('#workers_row_charcutier')!;
      assert.equal(row.querySelector('.row_val > span')!.textContent, String(count));
      const before = JSON.stringify(game.native.State);
      assert.deepEqual(game.resolve(row), expected);
      assert.equal(JSON.stringify(game.native.State), before);
    }
    assert.deepEqual(game.resolve(panel.querySelector<HTMLElement>('#workers_row_hunter')!)?.details, ['纤维 +0.5', '生食 +0.5']);
    assert.deepEqual(game.resolve(panel.querySelector<HTMLElement>('#workers_row_gatherer')!)?.details, ['废木材 +1']);
  } finally { await game.close(); }
});

test('job row descriptions and resource terms are localized in English', async () => {
  const game = host({}, 'en');
  try {
    const row = game.element('<div id="workers"><div class="workerRow" key="charcutier"></div></div>', '.workerRow');
    assert.deepEqual(game.resolve(row), {
      title: 'ration cook',
      description: 'Per worker / 10s',
      details: ['raw food -5', 'scrap wood -5', 'rations +1'],
      detailKinds: { 'raw food -5': 'consumption', 'scrap wood -5': 'consumption', 'rations +1': 'production' },
    });
  } finally { await game.close(); }
});
