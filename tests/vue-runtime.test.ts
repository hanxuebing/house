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
      keys: [] as string[], cleared: 0, proposals: [] as string[], interactions: [] as ResidentAction[],
      toggles: [] as boolean[],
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
      setDisplay(patch) { Object.assign(state.display, patch); },
      setKeyDraft(value) { state.key.draft = value; },
      applyKey() { calls.keys.push(state.key.draft); state.key.draft = ''; state.key.status = '本页已保存Key；只有主动交涉时才调用。'; },
      clearKey() { calls.cleared++; state.key.draft = ''; state.key.status = 'Key已清除，当前使用本地判断。'; },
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

    await t.test('all 59 original entry points, defaults and native islands survive the layout change', async () => {
      const original = new Window();
      try {
        original.document.body.innerHTML = read('public/survival/index.html').match(/<body\b[^>]*>([\s\S]*?)<\/body>/)![1];
        const expectedIds = Array.from(original.document.querySelectorAll('[id]'), node => node.id);
        const actualIds = Array.from(window.document.querySelectorAll('#app [id]'), node => node.id);
        assert.equal(expectedIds.length, 59);
        assert.equal(new Set(actualIds).size, actualIds.length);
        for (const id of expectedIds) assert.ok(actualIds.includes(id), id + ' must be preserved');
        const text = (html: string) => html.replace(/\s+/g, '');
        for (const id of ['survival-intro', 'display-dialog', 'key-dialog', 'resident-dialog', 'intel-dialog', 'port-status', 'thermal-instrument']) {
          assert.equal(text(get<HTMLElement>(id).textContent!), text(original.document.getElementById(id)!.textContent!));
        }
        const console = get<HTMLElement>('field-console');
        for (const id of ['field-fire', 'field-gather', 'field-pack', 'field-build', 'field-workers', 'port-settings', 'port-key', 'terminal-menu-slot']) {
          assert.ok(console.contains(get<HTMLElement>(id)), id + ' belongs in the right action panel');
        }
        const readout = window.document.querySelector('.field-readout')!;
        for (const id of ['field-portrait', 'thermal-instrument', 'field-wood', 'field-food', 'scene-log-slot']) {
          assert.ok(readout.contains(get<HTMLElement>(id)), id + ' belongs in the lower information band');
        }
        for (const id of ['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers']) {
          assert.equal(get<HTMLButtonElement>(id).disabled, true);
        }
        assert.equal(get<HTMLInputElement>('port-ascii').checked, true);
        assert.equal(get<HTMLInputElement>('port-motion').checked, true);
        assert.equal(Number(get<HTMLInputElement>('port-background').value), 0.05);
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

    await t.test('reactive terminal state updates do not overwrite renderer or native descendants', async () => {
      const main = get<HTMLElement>('main');
      const scene = get<HTMLElement>('port-scene');
      const log = get<HTMLElement>('scene-log-slot');
      const portrait = get<HTMLCanvasElement>('field-portrait');
      const nativeButton = window.document.createElement('button');
      nativeButton.id = 'native-test-control';
      let nativeClicks = 0;
      nativeButton.addEventListener('click', () => nativeClicks++);
      main.append(nativeButton);
      scene.append(window.document.createElement('canvas'));
      log.append(window.document.createTextNode('native notification'));
      state.caption = '灾后第9日 · 第17街区';
      state.population = '幸存者 8 / 80'; state.wood = '1,782'; state.food = '24';
      state.status = '等待下一次出发'; state.thermal = { level: 4, known: true, label: '旺盛', value: '4 / 4 档', trace: '0,30 8,2' };
      parentError.value = 'integration status';
      await settle();
      assert.equal(get<HTMLElement>('camp-caption').textContent, state.caption);
      assert.equal(get<HTMLElement>('camp-count').textContent, '幸存者 8 / 80');
      assert.equal(get<HTMLElement>('field-wood').textContent, '1,782');
      assert.equal(get<HTMLElement>('thermal-level').textContent, '旺盛');
      assert.equal(get<HTMLElement>('thermal-trace').getAttribute('points'), '0,30 8,2');
      assert.equal(get<HTMLElement>('thermal-instrument').dataset.level, '4');
      assert.equal(get<HTMLElement>('main'), main);
      assert.equal(get<HTMLElement>('port-scene'), scene);
      assert.equal(get<HTMLElement>('scene-log-slot'), log);
      assert.equal(get<HTMLCanvasElement>('field-portrait'), portrait);
      assert.equal(scene.childElementCount, 1);
      assert.equal(log.textContent, 'native notification');
      get<HTMLElement>('native-test-control').click();
      assert.equal(nativeClicks, 1);
      parentError.value = '';
    });

    await t.test('action buttons emit once and obey controller-disabled cooldown and progress', async () => {
      Object.assign(state.actions.fire, { label: '添柴', state: '屋内余材', disabled: false, progress: 0, cooling: false, title: '燃材 1' });
      await settle();
      click('field-fire');
      assert.deepEqual(calls.actions, ['fire']);
      Object.assign(state.actions.fire, { disabled: true, cooling: true, progress: 0.64, state: '冷却中' });
      await settle();
      const button = get<HTMLButtonElement>('field-fire');
      assert.equal(button.disabled, true);
      assert.equal(button.title, '燃材 1');
      assert.equal(button.dataset.cooling, 'true');
      assert.equal(button.querySelector<HTMLElement>('.field-progress')!.style.width, '64.00%');
      click('field-fire');
      assert.deepEqual(calls.actions, ['fire'], 'disabled action must not emit again');
      state.buildDisabled = false; state.workersDisabled = false; state.actions.pack.disabled = false;
      await settle();
      click('field-build'); click('field-workers'); click('field-pack');
      assert.deepEqual(calls.actions, ['fire', 'build', 'workers', 'pack']);
    });

    await t.test('settings and native modal close events synchronize typed state exactly once', async () => {
      click('port-settings'); await settle();
      const dialog = get<HTMLDialogElement>('display-dialog');
      assert.equal(dialog.open, true);
      const ascii = get<HTMLInputElement>('port-ascii');
      ascii.checked = false; ascii.dispatchEvent(new window.Event('change', { bubbles: true }));
      const motion = get<HTMLInputElement>('port-motion');
      motion.checked = false; motion.dispatchEvent(new window.Event('change', { bubbles: true }));
      const background = get<HTMLInputElement>('port-background');
      background.value = '0.12'; background.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
      assert.deepEqual({ ascii: state.display.ascii, motion: state.display.motion, background: state.display.background }, { ascii: false, motion: false, background: 0.12 });
      dialog.close(); await settle();
      assert.equal(state.dialog, null);
      assert.deepEqual(calls.closed, ['display']);
    });

    await t.test('Key draft and apply/clear/cancel flow use Vue state without storing credentials', async () => {
      click('port-key'); await settle();
      assert.equal(get<HTMLDialogElement>('key-dialog').open, true);
      const input = get<HTMLInputElement>('port-api-key');
      input.value = 'integration-only-not-a-real-key';
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
      assert.equal(state.key.draft, input.value);
      click('key-apply'); await settle();
      assert.deepEqual(calls.keys, ['integration-only-not-a-real-key']);
      assert.equal(input.value, '');
      assert.equal(get<HTMLElement>('key-status').textContent, state.key.status);
      click('key-clear'); assert.equal(calls.cleared, 1);
      input.value = 'draft-on-cancel'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
      get<HTMLDialogElement>('key-dialog').dispatchEvent(new window.Event('cancel'));
      await settle();
      assert.equal(state.dialog, null);
      assert.equal(input.value, '');
      assert.equal(window.localStorage.length, 0);
      assert.equal(window.sessionStorage.length, 0);
      assert.deepEqual(calls.closed, ['display', 'key']);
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
      state.intel.reports = [{ id: 'r1', text: '旧电站附近可能有燃材。' }, { id: 'r2', text: '<img src=x onerror=alert(1)>' }];
      await settle(); click('port-intel'); await settle();
      assert.equal(get<HTMLDialogElement>('intel-dialog').open, true);
      assert.equal(get<HTMLElement>('intel-list').children.length, 2);
      assert.equal(get<HTMLElement>('intel-list').querySelector('img'), null);
      assert.match(get<HTMLElement>('intel-list').textContent!, /<img src=x/);
      get<HTMLDialogElement>('intel-dialog').close(); await settle();
    });

    await t.test('workspace toggles are idempotent and preserve the measured native DOM island', async () => {
      calls.toggles.length = 0;
      const main = get<HTMLElement>('main');
      click('field-open-full'); await settle();
      const details = get<HTMLDetailsElement>('native-workspace');
      assert.equal(details.open, true);
      assert.deepEqual(calls.toggles, [], 'controller-driven open must not feed back into its action');
      assert.equal(get<HTMLElement>('native-workspace-body').getAttribute('aria-hidden'), 'false');
      assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('inert'), false);
      details.open = false; details.dispatchEvent(new window.Event('toggle')); await settle();
      assert.deepEqual(calls.toggles, [false], 'a duplicate native toggle event must not dispatch twice');
      assert.equal(state.workspaceOpen, false);
      assert.equal(get<HTMLElement>('main'), main);
      assert.ok(get<HTMLElement>('native-test-control'));
      requiredWorkspace = true; state.workspaceOpen = true; await settle();
      details.open = false; details.dispatchEvent(new window.Event('toggle')); await settle();
      assert.equal(state.workspaceOpen, true);
      assert.equal(details.open, true, 'a rejected collapse must restore the component-owned native open property');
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
