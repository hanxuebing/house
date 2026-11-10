import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window as TestWindow } from 'happy-dom';
import { initializeNativeCore, type Locale, type NativeState } from '../src/survival/engine/dist/index.js';
import { ACTION_FEEDBACK_DURATION, installActionFeedback } from '../src/survival/action-feedback';

type Area = 'buildBtns' | 'craftBtns' | 'buyBtns';
function host({ state = { stores: { wood: 2000 }, game: { buildings: {}, temperature: { value: 3 } } }, motion = () => true, locale }:
  { state?: NativeState; motion?: () => boolean; locale?: Locale } = {}) {
  const window = new TestWindow({ url: 'http://127.0.0.1:4177/survival/' });
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.min.js', import.meta.url), 'utf8'));
  window.eval(fs.readFileSync(new URL('../public/survival/lib/jquery.color-2.1.2.min.js', import.meta.url), 'utf8'));
  const document = window.document as unknown as Document;
  document.body.innerHTML = '<div id="buildBtns"></div><div id="craftBtns"></div><div id="buyBtns"></div>';
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const native = initializeNativeCore({ jquery, window: window as unknown as Window, document, locale });
  native.replaceState(state);
  for (const [key, value] of Object.entries(native.AudioEngine)) if (typeof value === 'function') Reflect.set(native.AudioEngine, key, () => {});
  const dispose = installActionFeedback(native, { document, motion, locale });
  const button = (item: string, area: Area) => {
    const buying = area === 'buyBtns';
    const catalog = Reflect.get(native.Room, buying ? 'TradeGoods' : 'Craftables') as Record<string, { cost(): Record<string, number> }>;
    let calls = 0;
    const original = buying ? native.Room.buy : native.Room.build;
    const element = new native.Button.Button({ id: `test_${area}_${item.replace(/ /g, '-')}`, text: native.translate(item),
      cost: catalog[item].cost(), purchase: buying, click(target) { calls++; original.call(native.Room, target); } });
    element.attr('buildThing', item).appendTo(document.getElementById(area)!);
    return { element: element[0], jquery: element, get calls() { return calls; } };
  };
  const floats = () => Array.from(document.querySelectorAll<HTMLElement>('.action-result-float'));
  const flush = async () => { await new Promise(resolve => setTimeout(resolve, 0)); };
  return { window, document, native, button, floats, flush, dispose,
    async close() { dispose(); native.dispose(); await window.happyDOM.close(); } };
}

test('building gains show one floating increment per native hut build at its real increasing cost', async () => {
  const game = host();
  try {
    const hut = game.button('hut', 'buildBtns');
    const tooltip = hut.element.querySelector('.tooltip');
    hut.element.click();
    assert.equal(game.native.State.game?.buildings?.hut, 1);
    assert.equal(game.native.State.stores?.wood, 1900);
    assert.deepEqual(game.floats().map(node => node.textContent), ['+1']);
    hut.element.click();
    assert.equal(game.native.State.game?.buildings?.hut, 2);
    assert.equal(game.native.State.stores?.wood, 1750, 'the second real recipe costs 150 even if its test tooltip is unchanged');
    await game.flush();
    assert.equal(hut.calls, 2, 'feedback does not invoke the native handler again');
    assert.deepEqual(game.floats().map(node => node.textContent), ['+1', '+1']);
    assert.equal(hut.element.querySelector('.tooltip'), tooltip, 'the button and its original tooltip are retained');
    assert.equal(hut.element.querySelector('.action-result-float'), null, 'feedback is outside the native button DOM');
  } finally { await game.close(); }
});

test('tool crafting and purchases float their actual gain and preserve native purchase receipts', async () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const game = host({ locale, state: { stores: { wood: 10, cloth: 3, scales: 100, teeth: 60 }, game: { temperature: { value: 3 }, buildings: {} } } });
    try {
      const torch = game.button('torch', 'craftBtns');
      torch.element.click();
      assert.equal(game.native.State.stores?.torch, 1);
      assert.equal(game.native.State.stores?.wood, 9);
      assert.equal(game.native.State.stores?.cloth, 2);
      const medicine = game.button('medicine', 'buyBtns');
      medicine.element.click();
      await game.flush();
      assert.equal(game.native.State.stores?.medicine, 1);
      assert.equal(game.native.State.stores?.scales, 50);
      assert.equal(game.native.State.stores?.teeth, 30);
      assert.equal(torch.calls, 1); assert.equal(medicine.calls, 1);
      assert.deepEqual(game.floats().map(node => node.textContent), ['+1', '+1']);
      assert.match(medicine.element.querySelector('.purchase-feedback[role="status"]')!.textContent!, locale === 'en' ? /✓ Purchased/ : /✓ 已购买/);
      assert.equal(medicine.element.querySelector('.purchase-result')?.getAttribute('data-result'), 'success');
    } finally { await game.close(); }
  }
});

test('shortage, cold, building limits and disabled native buttons do not show success or spend resources', async () => {
  for (const scenario of ['shortage', 'cold', 'limit', 'disabled'] as const) {
    const state: NativeState = { stores: { wood: scenario === 'shortage' ? 99 : 500 },
      game: { buildings: { hut: scenario === 'limit' ? 20 : 0 }, temperature: { value: scenario === 'cold' ? 1 : 3 } } };
    const game = host({ state });
    try {
      const hut = game.button('hut', 'buildBtns');
      if (scenario === 'disabled') game.native.Button.setDisabled(hut.jquery, true);
      const before = JSON.stringify(state);
      hut.element.click(); await game.flush();
      assert.equal(JSON.stringify(game.native.State), before, scenario + ' retains resources and building count');
      assert.deepEqual(game.floats().map(node => node.textContent), scenario === 'shortage' ? ['物资不足'] : [], scenario + ' only reports an actual resource shortage');
      assert.equal(hut.calls, scenario === 'disabled' ? 0 : 1);
    } finally { await game.close(); }
  }
  const game = host({ state: { stores: { scales: 49, teeth: 30 }, game: {} } });
  try {
    const medicine = game.button('medicine', 'buyBtns');
    medicine.element.click(); await game.flush();
    assert.deepEqual(game.native.State.stores, { scales: 49, teeth: 30 });
    assert.deepEqual(game.floats().map(node => node.textContent), ['物资不足']);
    assert.equal(medicine.element.querySelector('.purchase-result'), null);
    assert.doesNotMatch(medicine.element.textContent!, /物资不足/);
  } finally { await game.close(); }
});

test('synchronous repeated clicks remain separate with stopped propagation and nested click targets', async () => {
  const game = host();
  try {
    const hut = game.button('hut', 'buildBtns');
    const nested = game.document.createElement('span'); nested.textContent = '建造'; hut.element.append(nested);
    hut.element.addEventListener('click', event => event.stopPropagation());
    nested.click(); nested.click();
    await game.flush();
    assert.equal(hut.calls, 2, 'each nested click invokes the original build handler once');
    assert.equal(game.native.State.game?.buildings?.hut, 2);
    assert.equal(game.native.State.stores?.wood, 1750);
    assert.deepEqual(game.floats().map(node => node.textContent), ['+1', '+1'], 'fallback observations never merge two builds into +2');
  } finally { await game.close(); }
});

test('replacing State during a click prevents reporting gains from the replacement save', async () => {
  const game = host();
  try {
    const original = game.native.State;
    const hut = game.button('hut', 'buildBtns');
    const replacement: NativeState = { stores: { wood: 80 }, game: { buildings: { hut: 12 } } };
    hut.element.addEventListener('click', () => game.native.replaceState(replacement));
    hut.element.click(); await game.flush();
    assert.equal(original.game?.buildings?.hut, 1, 'the original native action really completed');
    assert.equal(original.stores?.wood, 1900);
    assert.equal(game.native.State, replacement);
    assert.deepEqual(game.native.State.stores, { wood: 80 });
    assert.equal(game.floats().length, 0);
  } finally { await game.close(); }
});

test('feedback has a 1200ms lifetime and respects disabled motion without changing the action', async () => {
  const game = host({ motion: () => false });
  try {
    assert.equal(ACTION_FEEDBACK_DURATION, 1200);
    const hut = game.button('hut', 'buildBtns');
    hut.element.click();
    const float = game.floats()[0];
    assert.ok(float);
    assert.equal(float.getAttribute('aria-hidden'), 'true');
    assert.equal(float.getAttribute('popover'), 'manual');
    assert.equal(float.dataset.motion, 'false');
    assert.equal(float.style.getPropertyValue('--action-result-duration'), '1200ms');
    assert.equal(game.native.State.game?.buildings?.hut, 1);
    await new Promise(resolve => setTimeout(resolve, 1250));
    assert.equal(float.isConnected, false);
    assert.equal(game.floats().length, 0);
  } finally { await game.close(); }
});

test('unrelated notification scrolling preserves feedback while its own container scroll clears it', async () => {
  const game = host({ state: { stores: { wood: 2000, cloth: 2 }, game: { buildings: {}, temperature: { value: 3 } } } });
  try {
    const hut = game.button('hut', 'buildBtns');
    const torch = game.button('torch', 'craftBtns');
    hut.element.click(); torch.element.click();
    const [hutFloat, torchFloat] = game.floats();
    assert.ok(hutFloat); assert.ok(torchFloat);
    const notifications = game.document.createElement('div'); notifications.id = 'notifications';
    const unrelated = game.document.createElement('div'); unrelated.id = 'other-scroll-area';
    game.document.body.append(notifications);
    game.document.getElementById('buildBtns')!.append(unrelated);
    notifications.dispatchEvent(new game.window.Event('scroll'));
    unrelated.dispatchEvent(new game.window.Event('scroll'));
    await game.flush();
    assert.deepEqual(game.floats(), [hutFloat, torchFloat], 'log updates and unrelated scrollers do not dismiss or recreate success feedback');
    game.document.getElementById('buildBtns')!.dispatchEvent(new game.window.Event('scroll'));
    assert.equal(hutFloat.isConnected, false, 'moving the button with its container clears its float');
    assert.equal(torchFloat.isConnected, true, 'scrolling a different action group leaves its feedback intact');
    game.document.dispatchEvent(new game.window.Event('scroll'));
    assert.equal(game.floats().length, 0, 'whole-document scrolling clears the remaining feedback');
  } finally { await game.close(); }
});

test('dialog close, scroll and disposal clean up floats and a pending fallback cannot recreate them', async () => {
  const game = host();
  try {
    const dialog = game.document.createElement('dialog');
    const container = game.document.getElementById('buildBtns')!;
    dialog.append(container); game.document.body.append(dialog); dialog.showModal();
    const hut = game.button('hut', 'buildBtns');
    hut.element.click();
    assert.equal(game.floats()[0]?.parentElement, dialog, 'feedback stays with its current top-layer dialog');
    container.dispatchEvent(new game.window.Event('scroll'));
    assert.equal(game.floats().length, 0);
    hut.element.click();
    assert.equal(game.floats().length, 1);
    dialog.close(); await game.flush();
    assert.equal(game.floats().length, 0);
    dialog.showModal();
    hut.element.click();
    assert.equal(game.floats().length, 1);
    game.dispose();
    assert.equal(game.floats().length, 0);
    hut.element.click(); await game.flush();
    assert.equal(hut.calls, 4, 'disposing feedback leaves native actions usable');
    assert.equal(game.floats().length, 0);
  } finally { await game.close(); }
  const stopped = host();
  try {
    const hut = stopped.button('hut', 'buildBtns');
    hut.element.addEventListener('click', event => event.stopPropagation());
    hut.element.click();
    stopped.dispose(); await stopped.flush();
    assert.equal(stopped.native.State.game?.buildings?.hut, 1);
    assert.equal(stopped.floats().length, 0, 'the disposed microtask fallback does not create new feedback');
  } finally { await stopped.close(); }
});


test('shortage feedback refreshes above the button, fades away and retains all native actions', async () => {
  const game = host({ state: { stores: { wood: 99 }, game: { buildings: {}, temperature: { value: 3 } } }, motion: () => false });
  try {
    const hut = game.button('hut', 'buildBtns');
    hut.element.click(); await game.flush();
    const first = game.floats()[0];
    assert.equal(first.textContent, '物资不足');
    assert.equal(first.dataset.result, 'shortage');
    assert.equal(first.dataset.motion, 'false');
    assert.equal(first.getAttribute('role'), 'status');
    hut.element.click(); await game.flush();
    assert.equal(first.isConnected, false);
    assert.equal(game.floats().length, 1);
    assert.equal(hut.calls, 2);
    assert.equal(game.native.State.stores?.wood, 99);
    await new Promise(resolve => setTimeout(resolve, ACTION_FEEDBACK_DURATION + 50));
    assert.equal(game.floats().length, 0);
    game.native.State.stores!.wood = 100;
    hut.element.click(); await game.flush();
    assert.deepEqual(game.floats().map(node => node.textContent), ['+1']);
    assert.equal(game.native.State.game?.buildings?.hut, 1);
  } finally { await game.close(); }
});

test('gathering shows the actual cart-dependent harvest with icon, label and count once per action', async () => {
  for (const cart of [0, 1]) {
    const game = host({ state: { stores: { wood: 7 }, game: { buildings: { cart }, temperature: { value: 3 } } } });
    try {
      const anchor = game.document.createElement('button'); anchor.id = 'field-gather';
      game.document.body.append(anchor);
      const button = new game.native.Button.Button({ id: 'gatherButton', text: '搜集', cooldown: 10000, click: game.native.Outside.gatherWood });
      game.document.body.append(button[0]);
      button[0].click();
      const panel = game.floats()[0];
      assert.ok(panel.classList.contains('action-harvest-float'));
      const reward = panel.querySelector<HTMLElement>('[data-resource="wood"]')!;
      assert.ok(reward.querySelector('svg path')?.getAttribute('d'));
      assert.equal(reward.querySelector('span')?.textContent, game.native.translate('wood'));
      assert.equal(reward.querySelector('strong')?.textContent, cart ? '+50' : '+10');
      assert.equal(game.native.State.stores?.wood, cart ? 57 : 17);
      button[0].click(); await game.flush();
      assert.equal(game.floats().length, 1, 'cooldown clicks do not report a second harvest');
      assert.equal(game.native.State.stores?.wood, cart ? 57 : 17);
      assert.equal(panel.style.getPropertyValue('--action-result-duration'), '2400ms');
      game.dispose();
      assert.equal(panel.isConnected, false);
    } finally { await game.close(); }
  }
});

test('trap harvest lists only actual positive drops and excludes the consumed bait and background income', async () => {
  const game = host({ state: { stores: { bait: 3, wood: 1 }, game: { buildings: { trap: 3 }, temperature: { value: 3 } } }, motion: () => false });
  const originalRandom = Math.random;
  try {
    const anchor = game.document.createElement('button'); anchor.id = 'field-traps';
    game.document.body.append(anchor);
    let roll = 0;
    const rolls = [0.1, 0.6, 0.8, 0.9, 0.95, 0.999];
    Math.random = () => rolls[roll++ % rolls.length];
    game.native.Outside.checkTraps();
    Math.random = originalRandom;
    const panel = game.floats()[0];
    assert.ok(panel);
    assert.equal(panel.dataset.motion, 'false');
    const rows = Array.from(panel.querySelectorAll<HTMLElement>('.action-harvest-item'));
    assert.ok(rows.length > 1);
    assert.equal(rows.reduce((total, row) => total + Number(row.querySelector('strong')!.textContent!.slice(1)), 0), 6);
    for (const row of rows) {
      const key = row.dataset.resource!;
      assert.notEqual(key, 'bait');
      assert.equal(row.querySelector('strong')?.textContent, `+${game.native.State.stores?.[key]}`);
      assert.equal(row.querySelector('span')?.textContent, game.native.translate(key));
      assert.ok(row.querySelector('svg path'));
    }
    assert.equal(game.native.State.stores?.bait, 0);
    game.native.$SM.add('stores.wood', 5);
    assert.equal(game.floats().length, 1, 'unrelated stock changes do not create harvest feedback');
    assert.equal(panel.querySelector('[data-resource="wood"]'), null);
  } finally { Math.random = originalRandom; await game.close(); }
});
