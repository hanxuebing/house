import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { parse, compileScript } from 'vue/compiler-sfc';
import ts from 'typescript';
import type { Component } from 'vue';
import { createInitialUiState } from '../src/survival/ui/types';
import type { ResidentAction, SurvivalActionId, SurvivalUiController, TerminalDialog } from '../src/survival/ui/types';
import { STORY_CHAPTERS } from '../src/survival/domain/story';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
type VueApi = typeof import('vue');

/** Compile actual SFC script+template and recursively load their real component imports. */
function componentLoader(Vue: VueApi) {
  const cache = new Map<string, Record<string, unknown>>();
  const sourceRoot = path.join(root, 'src') + path.sep;
  const load = (file: string): Record<string, unknown> => {
    const filename = path.resolve(file);
    if (!filename.startsWith(sourceRoot)) throw new Error('Component imports must stay inside src');
    const cached = cache.get(filename);
    if (cached) return cached;
    const source = fs.readFileSync(filename, 'utf8');
    let code = source;
    if (filename.endsWith('.vue')) {
      const parsed = parse(source, { filename });
      assert.deepEqual(parsed.errors, []);
      const script = compileScript(parsed.descriptor, { id: filename, inlineTemplate: true });
      code = script.content;
    }
    const compiled = ts.transpileModule(code, {
      fileName: filename + '.ts',
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      reportDiagnostics: true,
    });
    assert.deepEqual(compiled.diagnostics, []);
    const exports: Record<string, unknown> = {};
    cache.set(filename, exports);
    const resolve = (request: string): unknown => {
      if (request === 'vue') return Vue;
      if (!request.startsWith('.')) throw new Error('Unexpected component dependency: ' + request);
      const target = path.resolve(path.dirname(filename), request);
      return load(path.extname(target) ? target : target + '.ts');
    };
    // The factory sees only trusted local compiled modules and Vue; it cannot load arbitrary packages.
    new Function('require', 'module', 'exports', compiled.outputText)(resolve, { exports }, exports);
    return exports;
  };
  return (file: string) => load(path.join(root, file)).default as Component;
}

// Node DOM integration: no browser, page fetch, audio, native simulation or WebGL is started.
test('actual Vue terminal components preserve the interface and emit typed gameplay intent', async t => {
  const window = new Window({
    url: 'http://localhost:5173/',
    settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true },
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const globals = {
    window, document: window.document, Element: window.Element, HTMLElement: window.HTMLElement,
    SVGElement: window.SVGElement, Node: window.Node, MutationObserver: window.MutationObserver,
    navigator: window.navigator,
  };
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const networkAttempts: string[] = [];
  window.fetch = (url: unknown): never => { networkAttempts.push(String(url)); throw Error('UI tests must stay offline'); };
  let app: { unmount(): void } | undefined;
  try {
    window.document.head.innerHTML = '<base href="/survival/">';
    window.document.body.id = 'survival-terminal';
    window.document.body.innerHTML = '<div id="app"></div>';
    // Import only after installing document; Vue's renderer captures it at module initialization.
    const Vue = await import('vue');
    const state = Vue.reactive(createInitialUiState());
    const calls = {
      actions: [] as SurvivalActionId[], opened: [] as TerminalDialog[], closed: [] as TerminalDialog[],
      keys: [] as string[], cleared: 0, checked: 0, proposals: [] as string[], interactions: [] as ResidentAction[],
      toggles: [] as boolean[], resets: 0,
    };
    let requiredWorkspace = false;
    const bridge: SurvivalUiController = {
      state,
      openDialog(kind) { if (!state.dialog) { calls.opened.push(kind); state.dialog = kind; } },
      closeDialog(kind) {
        if (state.dialog !== kind) return;
        calls.closed.push(kind); state.dialog = null;
        if (kind === 'key') state.key.draft = '';
        if (kind === 'resident') { state.resident.proposal = ''; state.resident.busy = false; }
      },
      confirmRestart() { if (state.dialog === 'restart') { calls.resets++; bridge.closeDialog('restart'); } },
      setDisplay(patch) { Object.assign(state.display, patch); },
      setKeyDraft(value) { state.key.draft = value; },
      applyKey() { calls.keys.push(state.key.draft); state.key.draft = ''; state.key.configured = true; state.key.status = 'Key 已在本页启用。'; },
      checkKey() { calls.checked++; },
      clearKey() { calls.cleared++; state.key.draft = ''; state.key.configured = false; state.key.status = 'Key已清除，当前使用本地判断。'; },
      setProposal(value) { calls.proposals.push(value); state.resident.proposal = value; },
      interact(action) { calls.interactions.push(action); },
      performAction(id) { calls.actions.push(id); if (id === 'workspace') state.workspaceOpen = true; },
      setWorkspaceOpen(open) { calls.toggles.push(open); state.workspaceOpen = requiredWorkspace || open; },
    };
    const GameShell = componentLoader(Vue)('src/components/GameShell.vue');
    const parentError = Vue.ref('');
    const mounted = Vue.createApp({
      setup: () => () => Vue.h(Vue.Fragment, [
        Vue.h(GameShell, { bridge }),
        parentError.value ? Vue.h('p', { class: 'startup-error' }, parentError.value) : null,
      ]),
    });
    app = mounted;
    mounted.mount('#app');
    const settle = async () => {
      await Vue.nextTick();
      await new Promise(resolve => setTimeout(resolve, 0));
      await Vue.nextTick();
    };
    const get = <T>(id: string) => {
      const found = window.document.getElementById(id);
      assert.ok(found, id + ' must exist');
      return found as unknown as T;
    };
    const click = (id: string) => get<HTMLElement>(id).click();

    await t.test('gameplay entry points survive the requested removal of display settings and duplicate workspace access', async () => {
      const original = new Window();
      try {
        original.document.body.innerHTML = read('public/survival/index.html').match(/<body\b[^>]*>([\s\S]*?)<\/body>/)![1];
        const expectedIds = Array.from(original.document.querySelectorAll('[id]'), node => node.id);
        const actualIds = Array.from(window.document.querySelectorAll('#app [id]'), node => node.id);
        assert.equal(expectedIds.length, 59);
        assert.equal(new Set(actualIds).size, actualIds.length);
        const removedIds = new Set(['field-open-full', 'port-settings', 'field-portrait', 'thermal-instrument',
          'thermal-level', 'thermal-value', 'thermal-trace',
          ...Array.from(original.document.querySelectorAll('#display-dialog, #display-dialog [id]'), node => node.id)]);
        for (const id of expectedIds.filter(id => !removedIds.has(id))) assert.ok(actualIds.includes(id), id + ' must be preserved');
        assert.equal(window.document.getElementById('field-open-full'), null);
        assert.equal(window.document.getElementById('port-settings'), null);
        assert.equal(window.document.getElementById('display-dialog'), null);
        assert.equal(window.document.querySelector('.port-credit'), null);
        assert.ok(window.document.querySelector('.field-header .field-context'));
        assert.ok(window.document.querySelector('.field-header #field-open-workspace'));
        assert.equal(window.document.querySelector('.play-layout #native-workspace-body'), null);
        const text = (html: string) => html.replace(/\s+/g, '');
        for (const id of ['survival-intro', 'resident-dialog', 'intel-dialog', 'port-status']) {
          assert.equal(text(get<HTMLElement>(id).textContent!), text(original.document.getElementById(id)!.textContent!));
        }
        const console = get<HTMLElement>('field-console');
        for (const id of ['field-fire', 'field-gather', 'field-pack', 'field-build', 'field-workers', 'port-key', 'terminal-menu-slot']) {
          assert.ok(console.contains(get<HTMLElement>(id)), id + ' belongs in the right action panel');
        }
        const readout = window.document.querySelector('.field-readout')!;
        for (const id of ['room-thermometer', 'field-wood', 'field-food', 'scene-log-slot']) {
          assert.ok(readout.contains(get<HTMLElement>(id)), id + ' belongs in the lower information band');
        }
        assert.equal(readout.querySelector('.field-portrait, .thermal-instrument'), null);
        assert.match(get<HTMLElement>('room-thermometer').textContent!, /等待读数/);
        for (const id of ['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers']) {
          assert.equal(get<HTMLButtonElement>(id).disabled, true);
        }
        assert.deepEqual({ ascii: state.display.ascii, motion: state.display.motion, background: state.display.background }, { ascii: true, motion: true, background: 0.05 });
        assert.equal(get<HTMLInputElement>('port-api-key').type, 'password');
        assert.equal(get<HTMLTextAreaElement>('resident-proposal').maxLength, 240);
        assert.equal(get<HTMLElement>('port-intel').hidden, true);
        assert.equal(get<HTMLElement>('native-workspace-body').getAttribute('aria-hidden'), 'true');
        assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('inert'), true);
      } finally {
        original.close();
      }
      await settle();
    });

    await t.test('header stories update by chapter, retain the prologue and isolate reading keys from gameplay', async () => {
      const story = window.document.querySelector<HTMLDetailsElement>('.chapter-record')!;
      const summary = story.querySelector('summary')!;
      let gameplayKeys = 0;
      const onKey = () => gameplayKeys++;
      window.document.body.addEventListener('keydown', onKey);
      try {
        story.open = true;
        state.story = { ...STORY_CHAPTERS.roads, paragraphs: ['<img src=x onerror=alert(1)>', ...STORY_CHAPTERS.roads.paragraphs] };
        await settle();
        assert.ok(summary.textContent?.includes(STORY_CHAPTERS.roads.title));
        assert.equal(get<HTMLElement>('chapter-reading').querySelector('img'), null);
        assert.match(get<HTMLElement>('chapter-reading').textContent!, /<img src=x/);
        assert.ok(get<HTMLElement>('chapter-reading').contains(get<HTMLElement>('survival-intro')));
        summary.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        summary.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(story.open, false);
        assert.equal(gameplayKeys, 0);
        assert.equal(window.document.activeElement, summary);
      } finally {
        window.document.body.removeEventListener('keydown', onKey);
        state.story = STORY_CHAPTERS.shelter;
        await settle();
      }
    });

    await t.test('reactive terminal state updates do not overwrite renderer or native descendants', async () => {
      const main = get<HTMLElement>('main');
      const scene = get<HTMLElement>('port-scene');
      const log = get<HTMLElement>('scene-log-slot');
      const thermometer = get<HTMLElement>('room-thermometer');
      const fire = get<HTMLElement>('fire-gauge');
      assert.equal(thermometer.nextElementSibling, fire);
      assert.match(fire.textContent!, /等待读数/);
      const nativeButton = window.document.createElement('button');
      nativeButton.id = 'native-test-control';
      let nativeClicks = 0;
      nativeButton.addEventListener('click', () => nativeClicks++);
      main.append(nativeButton);
      scene.append(window.document.createElement('canvas'));
      log.append(window.document.createTextNode('native notification'));
      state.caption = '灾后第9日 · 14号线高+园站';
      state.population = '幸存者 8 / 80';
      state.supplies = [
        { key: 'wood', label: '废木材', quantity: '1,782' },
        { key: 'cured meat', label: '口粮', quantity: '24' },
        { key: 'iron', label: '废铁', quantity: '80' },
        { key: 'steel', label: '钢材', quantity: '0' },
      ];
      state.status = '等待下一次出发'; state.temperature = { level: 4, label: '很热' };
      state.fire = { level: 2, label: '冒出火苗' };
      parentError.value = 'integration status';
      await settle();
      assert.equal(get<HTMLElement>('camp-caption').textContent, state.caption);
      assert.equal(get<HTMLElement>('camp-count').textContent, '幸存者 8 / 80');
      assert.equal(get<HTMLElement>('field-wood').textContent, '1,782');
      assert.equal(get<HTMLElement>('field-food').textContent, '24');
      assert.equal(window.document.querySelector('[data-resource="iron"]')?.textContent, '废铁80');
      assert.equal(window.document.querySelector('[data-resource="steel"]')?.textContent, '钢材0');
      assert.equal(thermometer.querySelector('output')?.textContent, '很热04 / 04 档');
      assert.equal(thermometer.querySelector('.is-current text')?.textContent, '04');
      assert.equal(thermometer.dataset.level, '4');
      assert.equal(fire.querySelector('output')?.textContent, '冒出火苗02 / 04 档');
      assert.equal(fire.querySelectorAll('.is-lit').length, 2);
      state.fire = { level: 0, label: '熄灭了' };
      state.display.reduced = true;
      await settle();
      assert.equal(fire.dataset.level, '0');
      assert.equal(fire.dataset.motion, 'false');
      assert.equal(fire.querySelector('.flame, .is-lit'), null);
      assert.equal(thermometer.dataset.level, '4');
      state.display.reduced = false;
      assert.equal(get<HTMLElement>('main'), main);
      assert.equal(get<HTMLElement>('port-scene'), scene);
      assert.equal(get<HTMLElement>('scene-log-slot'), log);
      assert.equal(get<HTMLElement>('room-thermometer'), thermometer);
      assert.equal(scene.childElementCount, 1);
      assert.equal(log.textContent, 'native notification');
      get<HTMLElement>('native-test-control').click();
      assert.equal(nativeClicks, 1);
      parentError.value = '';
    });

    await t.test('material counters flip on quantity changes, restart for fresh values and respect reduced motion', async () => {
      const wood = get<HTMLElement>('field-wood');
      assert.equal(wood.dataset.flipping, 'false', 'first known quantity should appear without a loading flip');
      state.supplies[0].quantity = '1,783'; await settle();
      assert.equal(get<HTMLElement>('field-wood'), wood);
      assert.equal(wood.dataset.flipping, 'true');
      assert.equal(wood.dataset.previous, '1,782');
      assert.equal(wood.textContent, '1,783');
      assert.equal(wood.getAttribute('aria-label'), '1,783');
      assert.equal(wood.firstElementChild?.getAttribute('aria-hidden'), 'true', 'the visual old/new faces must not announce duplicate quantities');
      const flap = wood.firstElementChild;
      state.supplies[0].quantity = '1,784'; await settle();
      assert.equal(wood.dataset.previous, '1,783');
      assert.equal(wood.textContent, '1,784');
      assert.notEqual(wood.firstElementChild, flap, 'rapid changes restart with the latest quantity');
      const ended = new window.Event('animationend', { bubbles: true });
      Object.defineProperty(ended, 'animationName', { value: 'quantity-reveal' });
      wood.firstElementChild!.dispatchEvent(ended); await settle();
      assert.equal(wood.dataset.flipping, 'false');
      state.display.reduced = true;
      state.supplies[0].quantity = '1,785'; await settle();
      assert.equal(wood.dataset.flipping, 'false');
      assert.equal(wood.textContent, '1,785');
      state.display.reduced = false; await settle();
      assert.equal(wood.dataset.flipping, 'false', 'enabling motion alone must not flip an unchanged value');
    });

    await t.test('action buttons emit once and obey controller-disabled cooldown and progress', async () => {
      Object.assign(state.actions.fire, { label: '添柴', state: '屋内余材', disabled: false, progress: 0, cooling: false, title: '废木材 1' });
      await settle();
      click('field-fire');
      assert.deepEqual(calls.actions, ['fire']);
      Object.assign(state.actions.fire, { disabled: true, cooling: true, progress: 0.64, state: '冷却中' });
      await settle();
      const button = get<HTMLButtonElement>('field-fire');
      assert.equal(button.disabled, true);
      assert.equal(button.title, '废木材 1');
      assert.equal(button.dataset.cooling, 'true');
      assert.equal(button.querySelector<HTMLElement>('.field-progress')!.style.width, '64.00%');
      click('field-fire');
      assert.deepEqual(calls.actions, ['fire'], 'disabled action must not emit again');
      state.buildDisabled = false; state.workersDisabled = false; state.actions.pack.disabled = false;
      await settle();
      click('field-build'); click('field-workers'); click('field-pack');
      assert.deepEqual(calls.actions, ['fire', 'build', 'workers', 'pack']);
    });

    await t.test('native modal close events synchronize typed state exactly once', async () => {
      bridge.openDialog('intel'); await settle();
      const dialog = get<HTMLDialogElement>('intel-dialog');
      assert.equal(dialog.open, true);
      dialog.close(); await settle();
      assert.equal(state.dialog, null);
      assert.deepEqual(calls.closed, ['intel']);
    });

    await t.test('Key draft and apply/clear/cancel flow use Vue state without storing credentials', async () => {
      click('port-key'); await settle();
      assert.equal(get<HTMLDialogElement>('key-dialog').open, true);
      const input = get<HTMLInputElement>('port-api-key');
      assert.equal(get<HTMLButtonElement>('key-check').disabled, true);
      input.value = 'integration-only-not-a-real-key';
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
      assert.equal(state.key.draft, input.value);
      await settle();
      click('key-apply'); await settle();
      assert.deepEqual(calls.keys, ['integration-only-not-a-real-key']);
      assert.equal(input.value, '');
      assert.match(input.placeholder, /已设置 Key/);
      click('key-check'); assert.equal(calls.checked, 1);
      assert.equal(get<HTMLElement>('key-status').textContent, state.key.status);
      click('key-clear'); assert.equal(calls.cleared, 1);
      input.value = 'draft-on-cancel'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
      get<HTMLDialogElement>('key-dialog').dispatchEvent(new window.Event('cancel'));
      await settle();
      assert.equal(state.dialog, null);
      assert.equal(input.value, '');
      assert.equal(window.localStorage.length, 0);
      assert.equal(window.sessionStorage.length, 0);
      assert.deepEqual(calls.closed, ['intel', 'key']);
    });

    await t.test('resident proposal/actions/busy state and reports render as text with working dialogs', async () => {
      state.resident.title = '火边的一个幸存者'; state.resident.description = '衣服上沾着废城的灰。';
      state.resident.memory = '还记得你上次带来的口粮。';
      bridge.openDialog('resident'); await settle();
      assert.equal(get<HTMLDialogElement>('resident-dialog').open, true);
      assert.equal(get<HTMLElement>('resident-leave').textContent, '回到炉边');
      const proposal = get<HTMLTextAreaElement>('resident-proposal');
      proposal.value = '带回一份物资'; proposal.dispatchEvent(new window.Event('input', { bubbles: true }));
      assert.deepEqual(calls.proposals, ['带回一份物资']);
      const offer = window.document.querySelector<HTMLElement>('[data-resident-action="offer"]')!;
      offer.click(); assert.deepEqual(calls.interactions, ['offer']);
      state.resident.busy = true; state.resident.result = '对方听着你的打算……'; await settle();
      assert.equal(proposal.disabled, true);
      assert.equal(get<HTMLElement>('resident-leave').textContent, '结束这段交谈');
      offer.click(); assert.deepEqual(calls.interactions, ['offer']);
      click('resident-leave'); await settle();
      assert.equal(state.dialog, null);
      assert.equal(proposal.value, '');
      state.intel.visible = true; state.intel.status = '2条路线';
      state.intel.reports = [{ id: 'r1', text: '旧电站附近可能有废木材。' }, { id: 'r2', text: '<img src=x onerror=alert(1)>' }];
      await settle(); click('port-intel'); await settle();
      assert.equal(get<HTMLDialogElement>('intel-dialog').open, true);
      assert.equal(get<HTMLElement>('intel-list').children.length, 2);
      assert.equal(get<HTMLElement>('intel-list').querySelector('img'), null);
      assert.match(get<HTMLElement>('intel-list').textContent!, /<img src=x/);
      get<HTMLDialogElement>('intel-dialog').close(); await settle();
    });

    await t.test('header workspace modal closes with button, Escape or backdrop and preserves the native DOM island', async () => {
      calls.toggles.length = 0;
      const main = get<HTMLElement>('main');
      const launcher = get<HTMLButtonElement>('field-open-workspace');
      const nativeSupplies = window.document.createElement('div');
      nativeSupplies.id = 'storesContainer';
      main.append(nativeSupplies);
      state.workspaceHasSupplies = true;
      launcher.focus();
      click('field-open-workspace'); await settle();
      const panel = get<HTMLDialogElement>('native-workspace-body');
      assert.equal(panel.open, true);
      assert.equal(launcher.getAttribute('aria-expanded'), 'true');
      assert.deepEqual(calls.toggles, [], 'controller-driven open must not feed back into its action');
      assert.equal(get<HTMLElement>('native-workspace-body').getAttribute('aria-hidden'), 'false');
      assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('inert'), false);
      assert.equal(panel.dataset.suppliesOpen, 'false');
      click('workspace-supplies'); await settle();
      assert.equal(panel.dataset.suppliesOpen, 'true');
      assert.equal(get<HTMLButtonElement>('workspace-supplies').getAttribute('aria-expanded'), 'true');
      assert.equal(get<HTMLElement>('storesContainer'), nativeSupplies);
      click('workspace-close'); await settle();
      assert.deepEqual(calls.toggles, [false], 'native close must not dispatch a duplicate state change');
      assert.equal(state.workspaceOpen, false);
      assert.equal(panel.open, false);
      assert.equal(launcher.getAttribute('aria-expanded'), 'false');
      assert.equal(window.document.activeElement, launcher);
      assert.equal(get<HTMLElement>('main'), main);
      assert.ok(get<HTMLElement>('native-test-control'));
      click('field-open-workspace'); await settle();
      assert.equal(panel.dataset.suppliesOpen, 'false');
      const cancel = new window.Event('cancel', { cancelable: true });
      panel.dispatchEvent(cancel); await settle();
      assert.equal(cancel.defaultPrevented, true);
      assert.equal(state.workspaceOpen, false);
      click('field-open-workspace'); await settle();
      panel.dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: -1, clientY: -1 })); await settle();
      assert.equal(state.workspaceOpen, false);
      requiredWorkspace = true; state.workspaceRequired = true; state.workspaceOpen = true; await settle();
      assert.equal(get<HTMLButtonElement>('workspace-close').disabled, true);
      panel.dispatchEvent(new window.Event('cancel', { cancelable: true })); await settle();
      assert.equal(state.workspaceOpen, true);
      assert.equal(panel.open, true, 'a required action must not be hidden by Escape');
      panel.close(); await settle();
      assert.equal(panel.open, true, 'an externally closed required panel must reopen');
      requiredWorkspace = false; state.workspaceRequired = false; state.workspaceOpen = false; await settle();
    });

    await t.test('restart keeps the original terminal confirmation style and stays independent of the workspace', async () => {
      bridge.openDialog('restart'); await settle();
      const dialog = get<HTMLDialogElement>('restart-dialog');
      assert.equal(dialog.open, true);
      assert.equal(get<HTMLElement>('restart-title').textContent, '重开？');
      assert.equal(get<HTMLElement>('restart-question').textContent, '重开游戏？');
      assert.equal(dialog.closest('#native-workspace'), null);
      assert.equal(get<HTMLDialogElement>('native-workspace-body').open, false);
      click('restart-cancel'); await settle();
      assert.equal(dialog.open, false);
      assert.equal(calls.resets, 0);
      bridge.openDialog('restart'); await settle();
      dialog.dispatchEvent(new window.Event('cancel')); await settle();
      assert.equal(dialog.open, false);
      assert.equal(calls.resets, 0);
      bridge.openDialog('restart'); await settle();
      click('restart-confirm'); await settle();
      assert.equal(calls.resets, 1);
      assert.equal(dialog.open, false);
      assert.equal(state.workspaceOpen, false);
    });

    assert.deepEqual(networkAttempts, []);
  } finally {
    app?.unmount();
    await window.happyDOM.abort();
    window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
