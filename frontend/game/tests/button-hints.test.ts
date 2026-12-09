import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { parse, compileScript } from 'vue/compiler-sfc';
import ts from 'typescript';
import type { Component } from 'vue';
import * as engine from '@district17/survival-engine';
import { createButtonHelpResolver } from '../src/survival/hints/button-help';
import type { ButtonHelpResolver } from '../src/survival/hints/types';
import { placeButtonHint } from '../src/survival/hints/overlay';

const root = fileURLToPath(new URL('../', import.meta.url));
type VueApi = typeof import('vue');
function componentLoader(Vue: VueApi) {
  const cache = new Map<string, Record<string, unknown>>();
  const load = (filename: string): Record<string, unknown> => {
    if (cache.has(filename)) return cache.get(filename)!;
    const source = fs.readFileSync(filename, 'utf8');
    const parsed = filename.endsWith('.vue') ? parse(source, { filename }) : null;
    if (parsed) assert.deepEqual(parsed.errors, []);
    const code = parsed ? compileScript(parsed.descriptor, { id: filename, inlineTemplate: true }).content : source;
    const compiled = ts.transpileModule(code, { fileName: filename + '.ts', compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, reportDiagnostics: true });
    assert.deepEqual(compiled.diagnostics, []);
    const exports: Record<string, unknown> = {}; cache.set(filename, exports);
    const requireLocal = (request: string): unknown => {
      if (request === 'vue') return Vue;
      if (request === '@district17/survival-engine') return engine;
      if (!request.startsWith('.')) throw Error('Unexpected local test dependency ' + request);
      const target = path.resolve(path.dirname(filename), request);
      assert.ok(target.startsWith(path.join(root, 'src') + path.sep));
      return load(path.extname(target) ? target : target + '.ts');
    };
    new Function('require', 'module', 'exports', compiled.outputText)(requireLocal, { exports }, exports);
    return exports;
  };
  return (file: string) => load(path.join(root, file)).default as Component;
}

test('hint placement flips, clamps and remains inside narrow viewports', () => {
  assert.deepEqual(placeButtonHint({ left: 30, right: 90, top: 30, bottom: 50 }, { width: 100, height: 60 }, { width: 400, height: 240 }),
    { left: 30, top: 58, maxWidth: 310, maxHeight: 220, placement: 'below' });
  assert.equal(placeButtonHint({ left: 600, right: 700, top: 80, bottom: 110 }, { width: 700, height: 60 }, { width: 1600, height: 900 }).maxWidth, 310);
  const bottom = placeButtonHint({ left: 370, right: 399, top: 210, bottom: 235 }, { width: 160, height: 70 }, { width: 400, height: 240 });
  assert.equal(bottom.placement, 'above'); assert.equal(bottom.left, 230); assert.equal(bottom.top, 132);
  const narrow = placeButtonHint({ left: -4, right: 2, top: -8, bottom: 5 }, { width: 900, height: 600 }, { width: 180, height: 100 });
  assert.ok(narrow.left >= 0 && narrow.top >= 0);
  assert.ok(narrow.left + narrow.maxWidth <= 180 && narrow.top + narrow.maxHeight <= 100);
});

// Real Vue component, local Node DOM only. No browser or network page is opened.
test('delegated ButtonHintLayer handles native/dynamic/disabled/dialog controls without altering input actions', async t => {
  const window = new Window({ width: 400, height: 240, url: 'http://localhost:5173/', settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true } });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const globals = { window, document: window.document, Element: window.Element, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Node: window.Node, MutationObserver: window.MutationObserver, navigator: window.navigator };
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const doc = window.document;
  let app: { unmount(): void } | undefined;
  const resolved: Array<{ id: string; title?: string }> = [];
  const networkAttempts: string[] = [];
  window.fetch = (url: unknown): never => { networkAttempts.push(String(url)); throw Error('No network allowed'); };
  const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));
  const rect = (element: object, left = 30, top = 30, width = 90, height = 25) => {
    Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value: () => ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) });
  };
  try {
    doc.body.innerHTML = '<div id="app"></div><div id="controls"><button id="first" title="燃材 1" aria-describedby="existing  help">添柴<span class="inner">+</span><span class="tooltip">燃材 1</span></button></div>';
    const Vue = await import('vue');
    const locale = Vue.ref<engine.Locale>('zh-Hans');
    const resolveGameHelp = createButtonHelpResolver(() => ({}));
    const resolve: ButtonHelpResolver = (target, originalTitle) => {
      resolved.push({ id: target.id, title: originalTitle });
      if (target.matches('#field-pack, .outfitRow, .perkRow')) return resolveGameHelp(target, originalTitle);
      if (target.id === 'english-recipe') return {
        title: 'Temporary shelter', description: 'Expand your living space.',
        costs: [{ key: 'wood', label: 'scrap wood', required: 10, available: 3, missing: 7 }],
        details: ['Cost: scrap wood 10.', 'Warm the room first.'],
        detailKinds: { 'Cost: scrap wood 10.': 'cost' },
      };
      if (target.id === 'owned-navigation') return { title: '手持导航仪', description: '最多拥有1个。', unavailableReasons: target.hasAttribute('disabled') ? ['已拥有1个，无需重复购买'] : [] };
      if (target.id === 'job-charcutier') return {
        title: '配餐员', description: '每人 / 每10秒',
        details: ['生食 -5', '废木材 -5', '口粮 +1'],
        detailKinds: { '生食 -5': 'consumption', '废木材 -5': 'consumption', '口粮 +1': 'production' },
      };
      if (target.id === 'combat-attack') return {
        title: '射击', description: '使用步枪攻击当前敌人。',
        costs: [{ key: 'bullets', label: '弹药', required: 1, available: Number(target.dataset.ammo ?? 2), missing: Number(target.dataset.ammo ?? 2) > 0 ? 0 : 1 }],
        details: [target.hasAttribute('disabled') ? '冷却中：约1.0秒后可再次使用。' : '可立即使用。'],
        detailKinds: { '冷却中：约1.0秒后可再次使用。': 'reason' },
        unavailableReasons: target.hasAttribute('disabled') ? ['冷却中：约1.0秒后可再次使用。'] : [],
      };
      if (target.id === 'cost-recipe') {
        const available = Number(target.dataset.available ?? 3);
        return { title: '临时住所', description: '扩建居住空间。',
          costs: [
            { key: 'wood', label: '废木材', required: 10, available, missing: Math.max(0, 10 - available) },
            { key: 'steel', label: '钢材', required: 2, available: 2, missing: 0 },
          ],
          detailKinds: { '费用：废木材 10；钢材 2。': 'cost', [`物资不足：废木材需要10，现有${available}，还缺${10 - available}。`]: 'cost' },
          details: ['费用：废木材 10；钢材 2。', ...(available < 10 ? [`物资不足：废木材需要10，现有${available}，还缺${10 - available}。`] : []), '先让屋内暖到温和档。'],
        };
      }
      return {
        title: target.id || 'button', description: '<img src=x onerror=alert(1)>',
        details: [originalTitle || '无旧title', target.hasAttribute('disabled') ? '暂不可用' : '可以操作', 'cost:' + (target.dataset.cost || '1')],
      };
    };
    const layer = componentLoader(Vue)('src/survival/ui/ButtonHintLayer.vue');
    const mounted = Vue.createApp({ setup: () => () => Vue.h(layer, { resolve, locale: locale.value }) });
    app = mounted; mounted.mount('#app');
    const settle = async () => { await Vue.nextTick(); await wait(0); await Vue.nextTick(); };
    const hint = () => doc.querySelector<HTMLElement>('.game-button-hint');
    const first = doc.getElementById('first')!;
    rect(first);
    const over = (target: EventTarget, type = 'pointerover') => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: 40, clientY: 40 }));
    const leave = (target: EventTarget) => target.dispatchEvent(new window.MouseEvent('pointerout', { bubbles: true, relatedTarget: doc.body }));

    await t.test('mouse delay avoids flashing, preserves title/ARIA, renders escaped text and cannot eat clicks', async () => {
      over(first);
      assert.equal(first.getAttribute('title'), null);
      assert.equal(first.getAttribute('data-game-hint-managed'), 'true');
      await wait(100); await settle(); assert.equal(hint(), null);
      await wait(180); await settle();
      assert.ok(hint());
      assert.equal(hint()!.parentElement, doc.body);
      assert.equal(hint()!.getAttribute('role'), 'tooltip');
      assert.equal(hint()!.style.pointerEvents, 'none');
      assert.equal(hint()!.querySelector('img'), null);
      assert.match(hint()!.textContent!, /<img src=x/);
      const hintId = hint()!.id;
      assert.equal(first.getAttribute('aria-describedby'), 'existing  help'.trim() + ' ' + hintId);
      let clicked = 0;
      first.addEventListener('click', () => {
        clicked++; first.setAttribute('disabled', ''); first.blur();
        // Browsers blur a button disabled by its click handler; simulate that
        // focus transition explicitly in the layout-free DOM as well.
        first.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: doc.body }));
      });
      first.focus();
      const click = new window.MouseEvent('click', { bubbles: true, cancelable: true });
      first.dispatchEvent(click); await settle();
      assert.equal(clicked, 1); assert.equal(click.defaultPrevented, false);
      assert.ok(hint(), 'clicking keeps the hovered hint visible even during cooldown');
      assert.match(hint()!.textContent!, /暂不可用/);
      assert.equal(first.getAttribute('title'), null, 'clicking must not restore the browser tooltip under the pointer');
      assert.equal(first.getAttribute('aria-describedby'), 'existing  help'.trim() + ' ' + hintId);
      assert.equal(first.getAttribute('data-game-hint-managed'), 'true', 'the original cost popup stays suppressed after clicking');
      over(first, 'pointermove'); await wait(280); await settle();
      assert.equal(hint()!.id, hintId, 'small pointer movements keep the same hint visible');
      const count = resolved.length;
      first.setAttribute('title', '燃材 2'); await settle();
      assert.equal(first.hasAttribute('title'), false, 'reactive cost updates must not leak a native tooltip after clicking');
      assert.ok(resolved.length > count, 'visible popups refresh after cost changes');
      assert.match(hint()!.textContent!, /燃材 2/);
      leave(first); await settle();
      assert.equal(hint(), null, 'leaving hides the hint after clicking');
      assert.equal(first.getAttribute('title'), '燃材 2', 'leaving restores the latest original title');
      assert.equal(first.hasAttribute('data-game-hint-managed'), false);
      first.removeAttribute('disabled');
      first.blur();
      first.setAttribute('title', '燃材 1');
    });

    await t.test('moving between children does not reset hover, quick leave cancels pending timers', async () => {
      over(first); await wait(70);
      const inner = first.querySelector('.inner')!;
      inner.dispatchEvent(new window.MouseEvent('pointerout', { bubbles: true, relatedTarget: first }));
      over(inner); await wait(200); await settle(); assert.ok(hint());
      leave(first); await settle(); assert.equal(hint(), null);
      over(first); leave(first); await wait(280); await settle();
      assert.equal(hint(), null);
      assert.equal(first.getAttribute('title'), '燃材 1');
    });

    await t.test('keyboard focus is immediate, Escape/blur clean up and refresh occurs only while visible', async () => {
      first.focus(); await settle(); assert.ok(hint());
      first.dataset.cost = '7'; first.setAttribute('disabled', ''); first.setAttribute('title', '燃材 7');
      await settle();
      assert.equal(first.hasAttribute('title'), false);
      assert.match(hint()!.textContent!, /燃材 7/); assert.match(hint()!.textContent!, /暂不可用/);
      first.setAttribute('aria-describedby', first.getAttribute('aria-describedby')! + ' external-reference');
      doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
      assert.equal(hint(), null);
      assert.equal(first.getAttribute('title'), '燃材 7');
      assert.equal(first.getAttribute('aria-describedby'), 'existing help external-reference');
      const count = resolved.length;
      first.dataset.cost = '9'; await wait(240);
      assert.equal(resolved.length, count, 'idle state must have no refresh polling or target observer');
      first.removeAttribute('disabled'); first.focus();
      first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle(); assert.ok(hint());
      first.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: doc.body })); await settle(); assert.equal(hint(), null);
    });

    await t.test('returning to the game waits for fresh input instead of reopening the restored focus hint', async () => {
      first.removeAttribute('disabled');
      const hidden = Object.getOwnPropertyDescriptor(doc, 'hidden');
      try {
        for (const hideTab of [false, true]) {
          over(first); await wait(280); await settle(); assert.ok(hint());
          if (hideTab) {
            Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
            doc.dispatchEvent(new window.Event('visibilitychange'));
            // A queued focus/hover event must not start a hint in the background.
            first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
            over(first, 'pointermove'); await wait(280); await settle();
            assert.equal(hint(), null);
            Object.defineProperty(doc, 'hidden', { configurable: true, value: false });
            doc.dispatchEvent(new window.Event('visibilitychange'));
          } else window.dispatchEvent(new window.Event('blur'));
          window.dispatchEvent(new window.Event('focus'));
          first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
          over(first); await wait(280); await settle();
          assert.equal(hint(), null, 'browser focus and hover restoration must not reopen help');
          assert.equal(first.hasAttribute('data-game-hint-managed'), false);
          assert.equal(first.getAttribute('aria-describedby'), 'existing help external-reference');

          over(first, 'pointermove'); await wait(280); await settle();
          assert.ok(hint(), 'fresh pointer movement still opens help');
          window.dispatchEvent(new window.Event('blur'));
          first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
          await settle(); assert.equal(hint(), null);
          doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
          first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
          await settle(); assert.ok(hint(), 'keyboard navigation still opens help immediately');
          leave(first); first.blur(); await settle();
        }
        // Leaving during the hover delay must cancel it as well.
        over(first); window.dispatchEvent(new window.Event('blur'));
        await wait(280); await settle(); assert.equal(hint(), null);
        first.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));
        first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
        await settle(); assert.ok(hint(), 'a fresh click can focus a control normally');
        leave(first); first.blur(); await settle();
      } finally {
        if (hidden) Object.defineProperty(doc, 'hidden', hidden);
        else Reflect.deleteProperty(doc, 'hidden');
      }
    });

    await t.test('new disabled buttons use pointermove/elementFromPoint fallback and disappear on scroll/removal', async () => {
      const disabled = doc.createElement('button'); disabled.id = 'dynamic-disabled'; disabled.disabled = true;
      disabled.setAttribute('title', '仍需燃材'); doc.getElementById('controls')!.append(disabled); rect(disabled, 370, 210, 25, 25);
      Object.defineProperty(doc, 'elementFromPoint', { configurable: true, value: () => disabled });
      over(doc.body, 'pointermove'); await wait(270); await settle();
      assert.equal(hint()!.querySelector('.game-button-hint__title')!.textContent, 'dynamic-disabled');
      assert.equal(hint()!.dataset.placement, 'above');
      assert.ok(parseFloat(hint()!.style.left) >= 0 && parseFloat(hint()!.style.top) >= 0);
      doc.dispatchEvent(new window.Event('scroll')); await settle(); assert.equal(hint(), null);
      over(doc.body, 'pointermove'); await wait(270); await settle(); assert.ok(hint());
      disabled.remove(); await wait(230); await settle();
      assert.equal(hint(), null); assert.equal(disabled.getAttribute('title'), '仍需燃材');
      assert.equal(disabled.hasAttribute('aria-describedby'), false);
      Object.defineProperty(doc, 'elementFromPoint', { configurable: true, value: () => null });
    });

    await t.test('open-dialog hints teleport into the top layer and close without residue', async () => {
      const dialog = doc.createElement('dialog'); dialog.innerHTML = '<button id="modal-button" title="设置说明">返回</button>'; doc.body.append(dialog);
      const button = dialog.querySelector('button')!; rect(button, 200, 80, 80, 25);
      dialog.showModal(); button.focus(); button.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.ok(hint()); assert.equal(hint()!.parentElement, dialog);
      assert.ok(button.getAttribute('aria-describedby')?.includes(hint()!.id));
      dialog.close(); await settle();
      assert.equal(hint(), null);
      assert.equal(button.getAttribute('title'), '设置说明');
      assert.equal(button.hasAttribute('aria-describedby'), false);
      assert.equal(dialog.querySelector('.game-button-hint'), null);
      dialog.remove();
    });

    await t.test('floating hints cannot change resident or Key footer margins when appended to the dialog', async () => {
      const stylesheet = doc.createElement('style');
      stylesheet.textContent = fs.readFileSync(path.join(root, 'src/survival/styles/dialog-compact.css'), 'utf8');
      doc.head.append(stylesheet);
      try {
        for (const id of ['resident-dialog', 'key-dialog']) {
          const dialog = doc.createElement('dialog'); dialog.id = id;
          dialog.innerHTML = id === 'resident-dialog'
            ? '<button id="resident-leave">返回</button><p class="small">物资与线索会实际结算。</p>'
            : '<p>可选设置</p><div class="actions"><button id="key-fixed">本页启用</button></div>';
          doc.body.append(dialog);
          const button = dialog.querySelector('button')!, footer = dialog.lastElementChild!;
          rect(button); dialog.showModal();
          const before = window.getComputedStyle(footer).marginBottom;
          button.focus(); button.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
          assert.ok(hint()); assert.equal(hint()!.parentElement, dialog);
          assert.notEqual(dialog.lastElementChild, footer, 'the actual hint is appended after the footer');
          assert.equal(window.getComputedStyle(footer).marginBottom, before, 'hint insertion never changes the centered panel height');
          assert.equal(before, '0px');
          dialog.close(); await settle();
          assert.equal(window.getComputedStyle(footer).marginBottom, before);
          dialog.remove();
        }
      } finally { stylesheet.remove(); }
    });

    await t.test('combat hints use one persistent footer without popovers and keep clicks, cooldown and keyboard help working', async () => {
      const dialog = doc.createElement('dialog'); dialog.id = 'native-event-dialog';
      dialog.innerHTML = '<div id="native-event-host"><div class="eventPanel"><div id="fight"></div><div id="buttons"><button id="combat-attack">射击</button><button id="meds">治疗</button></div></div></div><div id="native-event-hint"></div>';
      doc.body.append(dialog);
      const attack = dialog.querySelector<HTMLElement>('#combat-attack')!, heal = dialog.querySelector<HTMLElement>('#meds')!;
      const dock = dialog.querySelector<HTMLElement>('#native-event-hint')!;
      rect(attack); rect(heal, 130);
      dialog.showModal();
      over(attack); await settle();
      const footer = dock.querySelector<HTMLElement>('[role="tooltip"]')!;
      assert.ok(footer, 'combat hover appears immediately in the footer');
      assert.equal(doc.querySelector('.game-button-hint'), null);
      assert.equal(footer.hasAttribute('popover'), false);
      assert.match(footer.textContent!, /弹药×1（现有2）/);
      assert.ok(attack.getAttribute('aria-describedby')?.includes(footer.id));
      let clicks = 0;
      attack.addEventListener('click', () => { clicks++; attack.setAttribute('disabled', ''); attack.dataset.ammo = '1'; });
      attack.click(); await settle();
      assert.equal(clicks, 1);
      assert.match(footer.querySelector('.event-disabled-reasons')!.textContent!, /冷却中/);
      assert.equal(footer.querySelector('.combat-action-help__state'), null, 'the reason is not repeated in non-red details');
      assert.match(footer.textContent!, /现有1/);
      over(heal); await settle();
      assert.match(dock.textContent!, /meds/);
      assert.equal(dock.querySelectorAll('[role="tooltip"]').length, 1);
      // The footer remains readable if a long explanation needs scrolling.
      attack.removeAttribute('disabled'); over(attack); await settle();
      attack.dispatchEvent(new window.MouseEvent('pointerout', { bubbles: true, relatedTarget: dock }));
      over(dock); dock.dispatchEvent(new window.Event('scroll', { bubbles: false })); await settle();
      assert.ok(dock.querySelector('[role="tooltip"]'));
      leave(dock); await settle(); assert.equal(dock.children.length, 0);
      heal.focus(); heal.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.ok(dock.querySelector('[role="tooltip"]'));
      heal.remove(); await settle();
      assert.equal(dock.children.length, 0, 'native fight redraw clears removed targets immediately');
      assert.equal(heal.hasAttribute('aria-describedby'), false);

      over(attack); await settle(); assert.ok(dock.querySelector('[role="tooltip"]'));
      dialog.querySelector('.eventPanel')!.innerHTML = '<div id="lootButtons"><div class="button" id="take_wood">拿取</div></div><div id="healButtons"><button id="meds">服药</button></div>';
      await settle();
      assert.equal(dock.children.length, 0); assert.equal(attack.hasAttribute('aria-describedby'), false);
      const loot = dialog.querySelector<HTMLElement>('#take_wood')!;
      const victoryHeal = dialog.querySelector<HTMLElement>('#meds')!;
      rect(loot); rect(victoryHeal, 130);
      over(loot); await wait(270); await settle();
      assert.equal(hint()!.parentElement, dialog);
      assert.match(hint()!.textContent!, /take_wood/);
      victoryHeal.focus(); victoryHeal.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.equal(hint()!.parentElement, dialog);
      assert.match(hint()!.textContent!, /meds/);
      assert.equal(dock.children.length, 0, 'victory healing and loot use floating help');
      dialog.close(); await settle();
      assert.equal(hint(), null);
      dialog.remove();
    });

    await t.test('unavailable event reasons appear in the red reason element and disappear as soon as the action is enabled', async () => {
      const dialog = doc.createElement('dialog');
      dialog.innerHTML = '<div class="eventPanel"><button id="owned-navigation" disabled>购买手持导航仪</button></div>';
      doc.body.append(dialog); const button = dialog.querySelector('button')!; rect(button);
      dialog.showModal(); over(button); await wait(270); await settle();
      assert.match(hint()!.querySelector('.event-disabled-reasons')!.textContent!, /已拥有1个，无需重复购买/);
      button.removeAttribute('disabled'); await settle();
      assert.equal(hint()!.querySelector('.event-disabled-reasons'), null);
      dialog.close(); await settle(); dialog.remove();
    });

    await t.test('job hints color consumption and production in the dialog top layer', async t => {
      const stylesheet = doc.createElement('style');
      stylesheet.textContent = fs.readFileSync(path.join(root, 'src/survival/styles/button-hints.css'), 'utf8');
      doc.head.append(stylesheet);
      t.after(() => stylesheet.remove());
      const dialog = doc.createElement('dialog');
      dialog.innerHTML = '<div style="overflow:hidden;height:40px"><div id="workers" style="overflow:auto"><div id="job-charcutier" class="workerRow"><span class="row_key">配餐员</span></div></div></div>';
      doc.body.append(dialog); dialog.showModal();
      const row = dialog.querySelector<HTMLElement>('.workerRow')!, label = row.querySelector('.row_key')!;
      rect(dialog, 20, 30, 360, 180);
      rect(row, 40, 170, 190, 30);
      over(label); await wait(270); await settle();
      assert.ok(hint()); assert.equal(hint()!.parentElement, dialog);
      assert.equal(hint()!.getAttribute('popover'), 'manual');
      assert.equal(hint()!.closest('#workers'), null);
      assert.ok(parseFloat(hint()!.style.top) >= 30);
      assert.ok(parseFloat(hint()!.style.top) + 96 <= 210, 'job help stays above the inventory, inside the dialog');
      assert.equal(row.getAttribute('data-game-hint-managed'), 'true');
      assert.equal(hint()!.querySelector('.game-button-hint__description')?.textContent, '每人 / 每10秒');
      const lines = [...hint()!.querySelectorAll('.game-button-hint__details > li')];
      assert.deepEqual(lines.map(line => [line.textContent, window.getComputedStyle(line).color]), [
        ['生食 -5', '#f09a9a'], ['废木材 -5', '#f09a9a'], ['口粮 +1', '#a4dc9a'],
      ]);
      leave(row); dialog.close(); await settle(); dialog.remove();
    });

    await t.test('backpack item and skill labels use the modal floating hint outside the scroll region', async t => {
      const dialog = doc.createElement('dialog');
      dialog.innerHTML = '<section id="native-workspace-body"><div class="workspace-scroll"><div class="outfitRow" key="torch"><div class="row_key">火把</div><div class="tooltip"><div class="row_key">负重</div><div class="row_val">1</div></div></div><div class="perkRow"><div class="row_key">侦察</div><div class="tooltip">扩大探索视野。</div></div></div></section>';
      doc.body.append(dialog); dialog.showModal();
      t.after(() => { dialog.close(); dialog.remove(); });
      for (const [selector, copy] of [['.outfitRow', /火把.*负重 1/], ['.perkRow', /侦察.*扩大探索视野/]] as const) {
        const row = dialog.querySelector<HTMLElement>(selector)!;
        rect(row);
        over(row.firstElementChild!); await wait(270); await settle();
        assert.ok(hint());
        assert.equal(hint()!.parentElement, dialog);
        assert.equal(hint()!.getAttribute('popover'), 'manual');
        assert.match(hint()!.textContent!, copy);
        assert.equal(row.getAttribute('aria-describedby'), hint()!.id);
        leave(row); await settle();
        assert.equal(hint(), null);
      }
    });

    await t.test('recipe hover shows live costs, stock and precise shortages without adding permanent content', async () => {
      const dialog = doc.createElement('dialog');
      dialog.innerHTML = '<div id="cost-recipe" class="button disabled" role="button" tabindex="0" data-available="3">临时住所</div>';
      doc.body.append(dialog);
      const button = dialog.querySelector<HTMLElement>('#cost-recipe')!;
      rect(button, 180, 180, 100, 25);
      dialog.showModal();
      button.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.equal(hint()!.getAttribute('popover'), 'manual');
      assert.equal(hint()!.parentElement, dialog);
      assert.equal(hint()!.dataset.shortage, 'true');
      const rows = hint()!.querySelectorAll('tbody tr');
      assert.deepEqual(Array.from(rows[0].children, cell => cell.textContent), ['废木材', '10', '3', '7']);
      assert.equal(rows[0].getAttribute('data-missing'), 'true');
      assert.equal(rows[1].getAttribute('data-missing'), 'false');
      assert.match(hint()!.querySelector('.game-button-hint__shortage')!.textContent!, /物资不足：废木材还缺7/);
      assert.doesNotMatch(hint()!.querySelector('.game-button-hint__details')!.textContent!, /费用：|物资不足：/);
      assert.match(hint()!.querySelector('.game-button-hint__details')!.textContent!, /温和档/);
      button.dataset.available = '20';
      await wait(240); await settle();
      assert.equal(hint()!.dataset.shortage, 'false');
      assert.equal(hint()!.querySelector('.game-button-hint__shortage'), null);
      assert.deepEqual(Array.from(hint()!.querySelector('tbody tr')!.children, cell => cell.textContent), ['废木材', '10', '20', '—']);
      leave(button); await settle();
      button.blur();
      button.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: doc.body })); await settle();
      assert.equal(hint(), null);
      assert.equal(button.textContent, '临时住所', 'the action and panel keep their compact original content');
      dialog.close(); dialog.remove();
    });

    await t.test('locked pack hover shows the compass unlock instructions once', async () => {
      const button = doc.createElement('button');
      button.id = 'field-pack';
      button.textContent = engine.message('zh-Hans', 'ui.workspace.pathLauncher');
      button.title = engine.message('zh-Hans', 'ui.opening.exploration.detail');
      button.disabled = true;
      doc.body.append(button); rect(button);
      try {
        over(button); await wait(270); await settle();
        const text = hint()?.textContent ?? '';
        assert.match(text, /出发准备尚未解锁.*手持导航仪.*交换站/);
        assert.doesNotMatch(text, /原提示/);
      } finally {
        leave(button); button.remove(); await settle();
      }
    });

    await t.test('English hint headings and shortages read the current locale without repeating semantic details', async () => {
      locale.value = 'en';
      const button = doc.createElement('button'); button.id = 'english-recipe';
      doc.body.append(button); rect(button);
      button.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.deepEqual([...hint()!.querySelectorAll('thead th')].map(cell => cell.textContent), ['Resource', 'Cost', 'In stock', 'Short']);
      assert.match(hint()!.querySelector('.game-button-hint__shortage')!.textContent!, /Insufficient supplies: scrap wood: short 7/);
      assert.equal(hint()!.querySelector('.game-button-hint__details')!.textContent, 'Warm the room first.');
      assert.doesNotMatch(hint()!.textContent!, /\p{Script=Han}/u);
      button.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: doc.body })); await settle();
      button.remove(); locale.value = 'zh-Hans'; await settle();
    });

    await t.test('endgame and settings controls get hints, discard choices and private inputs stay clear', async () => {
      const container = doc.createElement('div'); container.className = 'button';
      container.innerHTML = '<section id="dropMenu" popover="auto"><strong id="drop-item-name" data-inventory-hint="wood" tabindex="0">燃材</strong><button id="drop_wood">放下</button></section><span class="endGameOption" id="ending">重开</span><input id="setting-check" type="checkbox"><input id="setting-range" type="range"><input id="secret" type="password">';
      doc.body.append(container); rect(container);
      for (const id of ['ending', 'setting-check', 'setting-range']) {
        const target = doc.getElementById(id)!; rect(target);
        target.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
        assert.equal(hint()!.querySelector('.game-button-hint__title')!.textContent, id);
      }
      const item = doc.getElementById('drop-item-name')!; rect(item);
      item.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.equal(hint()!.parentElement?.id, 'dropMenu');
      assert.equal(hint()!.querySelector('.game-button-hint__title')!.textContent, item.id);
      const discard = doc.getElementById('drop_wood')!; rect(discard);
      discard.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.equal(hint(), null);
      const secret = doc.getElementById('secret')!; rect(secret);
      (secret as HTMLInputElement).value = 'do-not-read-this-key';
      // Even a private field inside a native .button must not resolve its ancestor.
      const count = resolved.length;
      secret.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await settle();
      assert.equal(hint(), null); assert.equal(resolved.length, count);
      assert.equal(doc.body.textContent!.includes('do-not-read-this-key'), false);
      container.remove(); secret.remove();
    });

    await t.test('unmount restores managed attributes and cancels all delayed/visible callbacks', async () => {
      over(first); await wait(270); await settle(); assert.ok(hint());
      const count = resolved.length;
      mounted.unmount(); app = undefined; await settle();
      assert.equal(hint(), null);
      assert.equal(first.hasAttribute('title'), true);
      assert.equal(first.getAttribute('aria-describedby'), 'existing help external-reference');
      assert.equal(first.hasAttribute('data-game-hint-managed'), false);
      over(first); first.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
      await wait(280); assert.equal(resolved.length, count);
    });
    assert.deepEqual(networkAttempts, []);
  } finally {
    app?.unmount(); await window.happyDOM.abort(); window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
