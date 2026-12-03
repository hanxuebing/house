import axios from 'axios';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { parse, compileScript } from 'vue/compiler-sfc';
import ts from 'typescript';
import type { Component } from 'vue';
import * as survivalEngine from '@district17/survival-engine';
import * as startupMessages from '@district17/survival-engine/startup';
import { createInitialUiState } from '../src/survival/ui/types';
import type { ResidentAction, SurvivalActionId, SurvivalUiController, TerminalDialog, WorkspaceTask } from '../src/survival/ui/types';
import { researchAppendix, STORY_CHAPTERS, storyChapter } from '../src/survival/domain/story';
import type { RoutePayment } from '../src/survival/domain/types';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
type VueApi = typeof import('vue');

test('broadcast atlas keeps the original still frame and fits every sprite cell', () => {
  const window = new Window();
  try {
    const styles = parse(read('src/survival/ui/EmergencyBroadcast.vue')).descriptor.styles.map(style => style.content).join('\n');
    const style = window.document.createElement('style');
    style.textContent = styles;
    window.document.head.append(style);
    window.document.body.innerHTML = '<section class="emergency-broadcast" data-motion="false"><div class="broadcast-presenter"></div></section>';
    const presenter = window.document.querySelector<HTMLElement>('.broadcast-presenter')!;
    const still = window.getComputedStyle(presenter);
    const [columns, rows] = still.backgroundSize.split(' ').map(value => Number.parseFloat(value) / 100);
    assert.ok(columns! > 1 && rows! > 1, 'the atlas contains mouth frames and multiple delivery states');
    const assetUrl = still.backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)![1]!;
    const atlas = fs.readFileSync(path.join(root, 'public', assetUrl.slice(1)));
    assert.equal(atlas.subarray(1, 4).toString(), 'PNG');
    assert.equal(atlas.readUInt32BE(16), columns! * Number.parseFloat(still.width));
    assert.equal(atlas.readUInt32BE(20), rows! * Number.parseFloat(still.height));
    assert.equal(still.animation, 'none', 'disabling motion stops both mouth and delivery animations');
    assert.equal(still.backgroundPosition, '0px 0px', 'the first frame of the original row remains visible');
  } finally { window.close(); }
});

/** Compile actual SFC script+template and recursively load their real component imports. */
function componentLoader(Vue: VueApi, replacements = new Map<string, Record<string, unknown>>()) {
  const cache = new Map<string, Record<string, unknown>>();
  const sourceRoot = path.join(root, 'src') + path.sep;
  const load = (file: string): Record<string, unknown> => {
    const filename = path.resolve(file);
    if (!filename.startsWith(sourceRoot)) throw new Error('Component imports must stay inside src');
    const replacement = replacements.get(filename);
    if (replacement) return replacement;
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
      if (request === 'axios') return axios;
      if (request === '@district17/survival-engine') return survivalEngine;
      if (request === '@district17/survival-engine/startup') return startupMessages;
      if (!request.startsWith('.')) throw new Error('Unexpected component dependency: ' + request);
      const target = path.resolve(path.dirname(filename), request);
      return load(path.extname(target) ? target : target + '.ts');
    };
    // The factory sees only Vue and trusted workspace modules; it cannot load arbitrary packages.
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
  const visualViewport = Object.assign(new window.EventTarget(), {
    offsetLeft: 0, offsetTop: 0, width: window.innerWidth, height: window.innerHeight,
  });
  Object.defineProperty(window, 'visualViewport', { value: visualViewport });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const globals = {
    window, document: window.document, Element: window.Element, HTMLElement: window.HTMLElement,
    SVGElement: window.SVGElement, Node: window.Node, MutationObserver: window.MutationObserver,
    navigator: window.navigator, cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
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
    const state = Vue.reactive(createInitialUiState(true));
    const calls = {
      actions: [] as SurvivalActionId[], opened: [] as TerminalDialog[], closed: [] as TerminalDialog[],
      keys: [] as string[], cleared: 0, checked: 0, proposals: [] as string[], interactions: [] as ResidentAction[], routePayments: [] as RoutePayment[],
      toggles: [] as boolean[], tasks: [] as WorkspaceTask[], resets: 0, saves: 0, sounds: [] as boolean[], workerResets: 0,
    };
    let requiredWorkspace = false;
    const bridge: SurvivalUiController = {
      state,
      openDialog(kind) { if (!state.dialog) { calls.opened.push(kind); state.dialog = kind; } },
      closeDialog(kind) {
        if (state.dialog !== kind) return;
        if (kind === 'sound' && state.sound.promptPending) {
          calls.sounds.push(false); state.sound.enabled = false; state.sound.promptPending = false;
        }
        calls.closed.push(kind); state.dialog = null;
        if (kind === 'key') { state.key.draft = ''; state.key.canApply = false; }
        if (kind === 'resident') { state.resident.proposal = ''; state.resident.busy = false; }
      },
      saveProgress() { calls.saves++; state.saveMessage = '已保存'; return true; },
      setLocale(locale) { state.locale = locale; return true; },
      confirmRestart() { if (state.dialog === 'restart') { calls.resets++; bridge.closeDialog('restart'); } },
      setDisplay(patch) { Object.assign(state.display, patch); },
      setSoundEnabled(enabled) {
        calls.sounds.push(enabled); state.sound.enabled = enabled; state.sound.promptPending = false;
        if (state.dialog === 'sound') bridge.closeDialog('sound');
      },
      setKeyDraft(value) { state.key.draft = value; state.key.canApply = !!value.trim(); },
      applyKey() { calls.keys.push(state.key.draft); state.key.canApply = false; state.key.configured = true; state.key.status = 'Key 已启用，等待检测。'; },
      checkKey() { calls.checked++; },
      clearKey() { calls.cleared++; state.key.draft = ''; state.key.canApply = false; state.key.configured = false; state.key.status = 'Key已清除，当前使用本地判断。'; },
      setProposal(value) { calls.proposals.push(value); state.resident.proposal = value; },
      openLinCen() {},
      answerLinCen() {},
      continueLinCen() {},
      interact(action, payment) { calls.interactions.push(action); if (payment) calls.routePayments.push(payment); },
      performAction(id) { calls.actions.push(id); if (id === 'workspace') state.workspaceOpen = true; },
      setWorkspaceOpen(open) { calls.toggles.push(open); state.workspaceOpen = requiredWorkspace || open; },
      selectWorkspaceTask(task) { calls.tasks.push(task); state.workspaceOpen = true; },
      resetWorkers() { calls.workerResets++; },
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

    await t.test('event artwork changes and stops motion without replacing native controls', async () => {
      const host = get<HTMLElement>('native-event-host');
      const choice = window.document.createElement('button');
      choice.textContent = '继续事件';
      let choices = 0;
      choice.addEventListener('click', () => { choices++; });
      host.append(choice);
      state.eventIllustration = 'fire'; state.eventActive = true; await settle();
      const art = window.document.querySelector<HTMLElement>('.event-illustration')!;
      assert.equal(art.dataset.kind, 'fire');
      assert.equal(art.dataset.motion, 'true');
      assert.equal(art.getAttribute('aria-hidden'), 'true');
      assert.equal(host.contains(art), false, 'artwork stays outside the engine save observer');
      assert.ok(art.querySelector('.flame'));
      assert.match(art.querySelector('img')!.getAttribute('src')!, /event-scenes-v4\/fire\.jpg$/);
      state.eventIllustration = 'supplies'; state.display.motion = false; await settle();
      assert.equal(art.dataset.kind, 'supplies');
      assert.equal(art.dataset.motion, 'false');
      assert.equal(art.querySelector('.flame'), null);
      assert.match(art.querySelector('img')!.getAttribute('src')!, /event-scenes-v4\/supplies\.jpg$/);
      assert.equal(host.firstChild, choice, 'native choices retain their DOM identity and handlers');
      choice.click(); assert.equal(choices, 1);
      art.querySelector('img')!.dispatchEvent(new window.Event('error')); await settle();
      assert.equal(art.style.display, 'none', 'unavailable artwork never blocks native event choices');
      assert.equal(host.firstChild, choice);
      state.eventIllustration = 'swamp'; await settle();
      assert.notEqual(art.style.display, 'none', 'the next scene retries its own artwork');
      assert.equal(art.querySelectorAll('.scene-ripple').length, 3);
      state.display.motion = true; state.display.reduced = true; await settle();
      assert.equal(art.dataset.motion, 'false');
      state.eventActive = false; state.eventIllustration = null; state.display.reduced = false; await settle();
      assert.equal(window.document.querySelector('.event-illustration'), null, 'closed events leave no running artwork');
      choice.remove();
    });

    await t.test('Lin Cen’s dialogue entry stays available with reduced motion', async () => {
      const marker = () => window.document.querySelector<HTMLElement>('.lin-cen-marker');
      try {
        state.linCen.available = true;
        state.linCen.anchor = { x: 0.2, y: 0.6 };
        state.display.reduced = true;
        await settle();
        assert.equal(marker()?.dataset.motion, 'false');
        assert.equal(marker()?.getAttribute('aria-controls'), 'lin-cen-dialog');
      } finally {
        state.linCen.available = false;
        state.linCen.anchor = null;
        state.display.reduced = false;
        await settle();
      }
    });

    await t.test('the event modal opens over Lin Cen without replacing the active dialogue or the native choices', async () => {
      const conversation = get<HTMLDialogElement>('lin-cen-dialog');
      const event = get<HTMLDialogElement>('native-event-dialog');
      state.linCen.view = { id: 'cup', portrait: 'cup', speaker: 'person.firesideWoman' };
      state.dialog = 'linCen';
      await settle();
      const question = conversation.querySelector('.lin-cen-content p');
      assert.ok(question);
      assert.equal(conversation.open, true);
      assert.equal(conversation.querySelector('[role="switch"]'), null);
      state.eventActive = true;
      await settle();
      assert.equal(event.open, true);
      assert.equal(conversation.open, true);
      assert.equal(conversation.querySelector('.lin-cen-content p'), question);
      state.eventActive = false;
      await settle();
      assert.equal(event.open, false);
      assert.equal(conversation.open, true);
      assert.equal(conversation.querySelector('.lin-cen-content p'), question);
      const close = conversation.querySelector<HTMLButtonElement>('.lin-cen-close');
      assert.ok(close);
      const closed = calls.closed.length;
      close.click(); await settle();
      assert.equal(state.dialog, null);
      assert.equal(conversation.open, false);
      assert.deepEqual(calls.closed.slice(closed), ['linCen']);
      state.linCen.view = null;
      await settle();
    });

    await t.test('Lin Cen repositions when the visible viewport changes without a window resize', async () => {
      const stage = window.document.querySelector<HTMLElement>('.game-stage')!;
      const conversation = get<HTMLDialogElement>('lin-cen-dialog');
      state.linCen.anchor = { x: 0.2, y: 0.5 };
      state.linCen.view = { id: 'cup', portrait: 'cup', speaker: 'person.firesideWoman' };
      state.dialog = 'linCen';
      await settle();
      const marker = window.document.querySelector<HTMLButtonElement>('.lin-cen-marker')!;
      const root = window.document.documentElement;
      const rootBounds = root.getBoundingClientRect;
      const stageBounds = stage.getBoundingClientRect;
      const fullViewport = { ...visualViewport };
      stage.getBoundingClientRect = () => window.DOMRect.fromRect({ x: 0, y: 96, width: 1024, height: 576 });
      marker.getBoundingClientRect = () => window.DOMRect.fromRect({ x: 150, y: 350, width: 40, height: 30 });
      const resizeViewport = async () => {
        visualViewport.dispatchEvent(new window.Event('resize'));
        await new Promise(resolve => window.requestAnimationFrame(resolve));
        await Vue.nextTick();
      };
      try {
        await resizeViewport();
        assert.equal(conversation.style.transform, 'translateY(-100%)');
        const line = conversation.querySelector('.lin-cen-content p');
        Object.assign(visualViewport, { offsetLeft: 100, offsetTop: 350, width: 400, height: 200 });
        await resizeViewport();
        assert.equal(conversation.style.transform, 'none');
        assert.ok(parseFloat(conversation.style.top) > 380);
        assert.ok(parseFloat(conversation.style.left) >= 100);
        const layoutPosition = [conversation.style.left, conversation.style.top, conversation.style.getPropertyValue('--lin-cen-tail')];
        // Same pinch/pan, but client rects measured from the visual origin.
        root.getBoundingClientRect = () => window.DOMRect.fromRect({ x: -100, y: -350 });
        stage.getBoundingClientRect = () => window.DOMRect.fromRect({ x: -100, y: -254, width: 1024, height: 576 });
        marker.getBoundingClientRect = () => window.DOMRect.fromRect({ x: 50, y: 0, width: 40, height: 30 });
        visualViewport.dispatchEvent(new window.Event('scroll'));
        await new Promise(resolve => window.requestAnimationFrame(resolve));
        await Vue.nextTick();
        assert.deepEqual([conversation.style.left, conversation.style.top, conversation.style.getPropertyValue('--lin-cen-tail')], layoutPosition);
        assert.equal(conversation.open, true);
        assert.equal(conversation.querySelector('.lin-cen-content p'), line);
      } finally {
        Object.assign(visualViewport, fullViewport);
        root.getBoundingClientRect = rootBounds;
        stage.getBoundingClientRect = stageBounds;
        state.dialog = null;
        state.linCen.anchor = null;
        state.linCen.view = null;
        await settle();
      }
    });

    await t.test('gameplay entry points survive the requested removal of display settings and the generic workspace launcher', async () => {
      const requiredIds = [
        'port-intel', 'port-key', 'port-scene', 'resident-hover', 'field-console', 'field-mode', 'camp-count',
        'port-status', 'scene-log-slot', 'field-fire', 'field-gather', 'field-traps',
        'field-pack', 'field-build', 'field-workers', 'survival-intro', 'native-workspace', 'workspace-state',
        'native-workspace-body', 'wrapper', 'saveNotify', 'content', 'outerSlider', 'main', 'header', 'port-error',
        'key-dialog', 'key-title', 'port-api-key', 'key-status', 'key-apply', 'key-clear',
        'resident-dialog', 'resident-title', 'resident-description', 'resident-memory', 'resident-result',
        'resident-leave', 'intel-dialog', 'intel-title', 'intel-status', 'intel-list',
      ];
      const actualIds = Array.from(window.document.querySelectorAll('#app [id], body > #resident-hover'), node => node.id);
      assert.equal(new Set(actualIds).size, actualIds.length);
      for (const id of requiredIds) assert.ok(actualIds.includes(id), id + ' must be preserved');
      assert.equal(window.document.querySelectorAll('.field-stocks [data-resource]').length, 0);
      assert.match(window.document.querySelector('.field-stocks')?.textContent ?? '', /尚无库存物资/);
      assert.equal(window.document.getElementById('field-open-full'), null);
      assert.equal(window.document.getElementById('port-settings'), null);
      assert.equal(window.document.getElementById('display-dialog'), null);
      assert.equal(window.document.querySelector('.port-credit'), null);
      assert.ok(window.document.querySelector('.field-header .field-context'));
      assert.equal(window.document.getElementById('field-open-workspace'), null);
      assert.ok(window.document.querySelector('.field-header #terminal-system'));
      assert.equal(get<HTMLElement>('terminal-system-toggle').getAttribute('aria-label'), '终端菜单');
      assert.match(get<HTMLElement>('terminal-system-toggle').textContent!, /^菜单/);
      assert.ok(window.document.querySelector('#camp-task-room #native-workspace-body'));
      assert.equal(window.document.querySelector('#field-console #native-workspace-body'), null);
      assert.equal(window.document.querySelector('.study-viewport #native-workspace-body'), null);
      assert.equal(get<HTMLElement>('native-workspace-body').tagName, 'SECTION');
      assert.equal(get<HTMLElement>('native-workspace-body').dataset.open, 'false');
      const text = (html: string) => html.replace(/\s+/g, '');
      assert.equal(text(get<HTMLElement>('port-status').textContent!), '值班室里还有一座炉子。先试着点火。');
      assert.equal(get<HTMLElement>('intel-title').textContent, '城市情报');
      assert.deepEqual(
        Array.from(get<HTMLElement>('intel-dialog').querySelectorAll('button'), button => text(button.textContent!)),
        ['×', '收起记录'],
        'structured intel and filtering preserve the title and close controls',
      );
      assert.deepEqual(
        Array.from(get<HTMLElement>('resident-dialog').querySelectorAll('button'), button => text(button.textContent!)),
        ['×', '分出一份口粮', '谈谈眼下的处境', '付1份食物', '付10份废木材', '问问上次的约定', '先到这里'],
        'the local payment choices preserve the other resident actions',
      );
      const console = get<HTMLElement>('field-console');
      for (const id of ['field-fire', 'field-gather', 'field-pack', 'field-build', 'field-workers']) {
        assert.ok(console.contains(get<HTMLElement>(id)), id + ' belongs in the right action panel');
      }
      assert.equal(console.querySelector('details, #terminal-menu-slot'), null, 'the entire system menu moved out of the camp panel');
      assert.ok(console.querySelector('nav.workspace-tasks'));
      assert.equal(window.document.querySelector('#native-workspace-body .workspace-tasks'), null);
      assert.equal(console.querySelector('.field-links'), null);
      assert.equal(window.document.getElementById('field-camp'), null);
      const panelLabels: string[] = [];
      for (const task of ['room', 'outside', 'path', 'fabricator', 'ship']) {
        const dialog = get<HTMLDialogElement>(`camp-task-${task}`);
        assert.equal(dialog.tagName, 'DIALOG');
        assert.equal(dialog.open, false);
        assert.equal(dialog.dataset.task, task);
        const label = dialog.getAttribute('aria-label');
        assert.ok(label, 'each independent task panel has an accessible name');
        panelLabels.push(label);
      }
      assert.equal(new Set(panelLabels).size, 5, 'task panels have distinct names');
      for (const [id, task] of [['field-build', 'room'], ['field-workers', 'outside'], ['field-pack', 'path']]) {
        assert.equal(get<HTMLElement>(id).getAttribute('aria-haspopup'), 'dialog');
        assert.equal(get<HTMLElement>(id).getAttribute('aria-controls'), `camp-task-${task}`);
      }
      for (const id of ['port-sound', 'port-key', 'terminal-menu-slot']) {
        assert.ok(window.document.querySelector('.field-header')!.contains(get<HTMLElement>(id)), id + ' belongs in the header system menu');
        assert.equal(window.document.querySelectorAll(`#${id}`).length, 1, 'system tools mount only once');
      }
      const readout = window.document.querySelector('.field-readout')!;
      assert.ok(readout.querySelector('.field-log-heading')!.contains(get<HTMLElement>('port-intel')), 'intel is directly accessible beside the field log');
      assert.equal(window.document.querySelector('#terminal-system #port-intel'), null);
      assert.equal(window.document.querySelectorAll('#port-intel').length, 1);
      assert.equal(get<HTMLElement>('port-intel').getAttribute('aria-controls'), 'intel-dialog');
      assert.equal(get<HTMLElement>('port-intel').getAttribute('aria-haspopup'), 'dialog');
      for (const id of ['room-thermometer', 'fire-gauge']) {
        assert.ok(console.querySelector('.camp-instruments')!.contains(get<HTMLElement>(id)), id + ' belongs in the camp instrument cluster');
      }
      assert.ok(readout.querySelector('.field-stocks'));
      assert.ok(readout.contains(get<HTMLElement>('scene-log-slot')));
      assert.equal(readout.querySelector('.field-portrait, .thermal-instrument'), null);
      assert.match(get<HTMLElement>('room-thermometer').textContent!, /等待读数/);
      for (const id of ['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers']) {
        assert.equal(get<HTMLButtonElement>(id).disabled, true);
      }
      assert.deepEqual({ ascii: state.display.ascii, motion: state.display.motion, background: state.display.background }, { ascii: true, motion: true, background: 0.05 });
      assert.equal(get<HTMLInputElement>('port-api-key').type, 'password');
      assert.equal(window.document.getElementById('resident-proposal'), null);
      assert.equal(get<HTMLElement>('port-intel').hidden, true);
      assert.equal(get<HTMLElement>('native-workspace-body').getAttribute('aria-hidden'), 'true');
      assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('inert'), true);
      await settle();
    });

    await t.test('header keeps the Chinese camp, city and flight titles in both locales', async () => {
      const original = { module: state.workspaceModule, locale: state.locale };
      const title = window.document.querySelector<HTMLHeadingElement>('.port-title')!;
      const plate = window.document.querySelector<HTMLElement>('.terminal-heading')!;
      const cases = [
        ['room', '12号线高+园站', 'camp'], ['outside', '12号线高+园站', 'camp'],
        ['path', '12号线高+园站', 'camp'], ['world', '城市探索', 'city'],
        ['path', '12号线高+园站', 'camp'], ['world', '城市探索', 'city'],
        ['room', '12号线高+园站', 'camp'], ['fabricator', '12号线高+园站', 'camp'],
        ['ship', '12号线高+园站', 'camp'], ['space', '轨道求援', 'space'],
        ['ship', '12号线高+园站', 'camp'], ['space', '轨道求援', 'space'],
      ] as const;
      try {
        for (const [locale, [module, expectedTitle, scene]] of (['zh-Hans', 'en'] as const).flatMap(locale => cases.map(entry => [locale, entry] as const))) {
          state.locale = locale; state.workspaceModule = module; await settle();
          assert.equal(title.lang, 'zh-Hans');
          assert.equal(title.getAttribute('aria-label'), expectedTitle);
          assert.equal(title.title, expectedTitle);
          assert.equal(plate.dataset.scene, scene);
          assert.equal(!!plate.querySelector('.station-launch-effect'), scene === 'space', 'rocket exhaust appears only during flight');
          if (scene === 'camp') {
            assert.equal(plate.querySelector('.station-number')!.textContent, '12');
            assert.equal(plate.querySelector('.station-overline > span')!.textContent, 'METRO / LINE 12');
            assert.equal(plate.querySelector('.station-registration')!.textContent!.trim(), 'CN—012');
            assert.equal(plate.querySelector('.station-name')!.textContent, '高+园站');
          } else assert.equal(plate.querySelector('.station-name')!.textContent, expectedTitle);
          assert.equal(window.document.querySelector('.port-title'), title, 'scene changes update the existing title');
        }
      } finally {
        state.workspaceModule = original.module; state.locale = original.locale; await settle();
      }
    });

    await t.test('flight exhaust and camp noise follow motion preferences and keep the full accessible title', async () => {
      const original = { module: state.workspaceModule, display: { ...state.display } };
      try {
        state.workspaceModule = 'space'; state.display.motion = true; state.display.reduced = false; await settle();
        const exhaust = window.document.querySelector<HTMLElement>('.station-launch-effect')!;
        assert.ok(exhaust);
        assert.equal(exhaust.getAttribute('aria-hidden'), 'true');
        assert.equal(exhaust.dataset.motion, 'true');
        assert.equal(window.document.querySelector('.port-title')!.getAttribute('aria-label'), '轨道求援');
        state.display.reduced = true; await settle(); assert.equal(exhaust.dataset.motion, 'false');
        state.display.reduced = false; state.display.motion = false; await settle(); assert.equal(exhaust.dataset.motion, 'false');
        state.display.motion = true; await settle(); assert.equal(exhaust.dataset.motion, 'true');
        state.workspaceModule = 'room'; await settle();
        const camp = window.document.querySelector<HTMLElement>('.terminal-heading')!;
        assert.equal(camp.dataset.motion, 'true');
        state.display.reduced = true; await settle(); assert.equal(camp.dataset.motion, 'false');
        state.display.reduced = false; state.display.motion = false; await settle(); assert.equal(camp.dataset.motion, 'false');
      } finally {
        state.workspaceModule = original.module; Object.assign(state.display, original.display); await settle();
      }
    });

    await t.test('emergency broadcast keeps action guidance between the story and menu and respects motion preferences', async () => {
      const broadcast = window.document.querySelector<HTMLElement>('.field-header > section.emergency-broadcast');
      assert.ok(broadcast);
      assert.equal(broadcast.getAttribute('aria-label'), '应急广播');
      assert.ok(broadcast.previousElementSibling?.matches('.field-context'));
      assert.equal(broadcast.nextElementSibling, get<HTMLElement>('terminal-system'));
      assert.equal(window.document.querySelectorAll('#port-status').length, 1);
      const status = get<HTMLElement>('port-status');
      assert.ok(broadcast.contains(status));
      assert.equal(status.tagName, 'P');
      assert.equal(status.getAttribute('role'), 'status');
      assert.equal(status.getAttribute('aria-live'), 'polite');
      assert.equal(status.title, state.status);
      assert.equal(status.textContent, state.status);
      const presenter = broadcast.querySelector('.broadcast-presenter');
      assert.ok(presenter?.closest('[aria-hidden="true"]'), 'decorative presenter is hidden from assistive technology');
      assert.equal(window.document.querySelector('#field-console .console-context'), null);
      const original = { ...state.display };
      try {
        state.display.motion = true; state.display.reduced = false; await settle();
        assert.equal(broadcast.dataset.motion, 'true');
        state.display.reduced = true; await settle();
        assert.equal(broadcast.dataset.motion, 'false');
        state.display.reduced = false; state.display.motion = false; await settle();
        assert.equal(broadcast.dataset.motion, 'false');
        state.display.motion = true; await settle();
        assert.equal(broadcast.dataset.motion, 'true');
      } finally {
        Object.assign(state.display, original); await settle();
      }
    });

    await t.test('broadcast playback keeps one timer, stops while hidden or motion-off and cleans up on unmount', async () => {
      const previousMotion = state.display.motion;
      state.display.motion = false; await settle();
      const originalSetTimeout = window.setTimeout;
      const originalClearTimeout = window.clearTimeout;
      const originalVisibility = Object.getOwnPropertyDescriptor(window.document, 'visibilityState');
      const pending = new Map<number, () => void>();
      let timerId = 0;
      window.setTimeout = ((handler: () => void) => { pending.set(++timerId, handler); return timerId; }) as typeof window.setTimeout;
      window.clearTimeout = ((id: number) => { pending.delete(id); }) as typeof window.clearTimeout;
      const setVisibility = (value: 'visible' | 'hidden') => {
        Object.defineProperty(window.document, 'visibilityState', { configurable: true, value });
        window.document.dispatchEvent(new window.Event('visibilitychange'));
      };
      const target = window.document.createElement('div');
      window.document.body.append(target);
      const motion = Vue.ref(true);
      const Broadcast = componentLoader(Vue)('src/survival/ui/EmergencyBroadcast.vue');
      let isolated: ReturnType<typeof Vue.createApp> | undefined;
      try {
        setVisibility('visible');
        isolated = Vue.createApp({ setup: () => () => Vue.h(Broadcast, { status: '播报测试', motion: motion.value }) });
        isolated.mount(target); await Vue.nextTick();
        const presenter = target.querySelector<HTMLElement>('.broadcast-presenter')!;
        const isNeutral = () => presenter.style.backgroundPosition.split(' ').every(value => Number.parseFloat(value) === 0);
        assert.equal(pending.size, 1);
        assert.ok(isNeutral(), 'playback starts on the shared neutral frame');
        const observed = new Set([presenter.style.backgroundPosition]);
        for (let index = 0; index < 12; index++) {
          const [id, callback] = pending.entries().next().value!;
          pending.delete(id); callback(); await Vue.nextTick();
          observed.add(presenter.style.backgroundPosition);
          assert.equal(pending.size, 1, 'advancing a frame never adds a second playback timer');
        }
        assert.ok(observed.size > 1, 'the timer advances the rendered sprite');
        motion.value = false; await Vue.nextTick();
        assert.equal(pending.size, 0);
        assert.ok(isNeutral(), 'motion-off immediately restores the original still frame');
        motion.value = true; await Vue.nextTick();
        assert.equal(pending.size, 1);
        setVisibility('hidden'); await Vue.nextTick();
        assert.equal(pending.size, 0);
        assert.ok(isNeutral());
        setVisibility('visible'); await Vue.nextTick();
        assert.equal(pending.size, 1);
        assert.ok(isNeutral(), 'visible playback restarts from neutral without catching up missed frames');
        const staleCallback = pending.values().next().value!;
        isolated.unmount(); isolated = undefined;
        assert.equal(pending.size, 0);
        staleCallback();
        assert.equal(pending.size, 0, 'a stale callback cannot restart playback after unmount');
        setVisibility('hidden'); setVisibility('visible');
        assert.equal(pending.size, 0, 'visibility listeners are removed on unmount');
      } finally {
        isolated?.unmount();
        target.remove();
        window.setTimeout = originalSetTimeout;
        window.clearTimeout = originalClearTimeout;
        if (originalVisibility) Object.defineProperty(window.document, 'visibilityState', originalVisibility);
        else Reflect.deleteProperty(window.document, 'visibilityState');
        state.display.motion = previousMotion; await settle();
      }
    });

    await t.test('header stories update by chapter, retain the prologue and isolate reading keys from gameplay', async () => {
      const launcher = window.document.querySelector<HTMLButtonElement>('.chapter-launch')!;
      const reader = get<HTMLDialogElement>('chapter-reader');
      let gameplayKeys = 0;
      const onKey = () => gameplayKeys++;
      window.document.body.addEventListener('keydown', onKey);
      try {
        state.story = STORY_CHAPTERS.shelter;
        await settle();
        assert.match(launcher.querySelector('.chapter-excerpt')!.textContent!, /^得尽快找到手持导航仪/);
        state.story = { ...STORY_CHAPTERS.roads, paragraphs: ['<img src=x onerror=alert(1)>', ...STORY_CHAPTERS.roads.paragraphs] };
        await settle();
        launcher.click();
        await settle();
        assert.equal(reader.open, true);
        assert.ok(launcher.textContent?.includes(STORY_CHAPTERS.roads.title));
        assert.equal(get<HTMLElement>('chapter-reading').querySelector('img'), null);
        assert.match(get<HTMLElement>('chapter-reading').textContent!, /<img src=x/);
        const entries = Array.from(reader.querySelectorAll<HTMLButtonElement>('.reader-directory button'));
        assert.equal(entries.length, 5);
        assert.equal(entries.some(entry => /一艘还能修好|灰色天幕/.test(entry.textContent!)), false);
        assert.ok(reader.querySelector('#survival-intro'));
        assert.match(reader.querySelector('[aria-current="page"]')!.textContent!, /走向城市的另一端/);
        entries[0]!.click();
        await settle();
        assert.match(get<HTMLElement>('chapter-reading').textContent!, /ASI的发展脱离了控制/);
        entries[1]!.click();
        await settle();
        assert.match(get<HTMLElement>('chapter-reading').textContent!, /先让炉火亮起来/);
        assert.match(get<HTMLElement>('chapter-reading').textContent!, /手持导航仪/);
        reader.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        reader.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        assert.equal(reader.open, false);
        assert.equal(gameplayKeys, 0);
        assert.equal(window.document.activeElement, launcher);
        launcher.click();
        await settle();
        assert.match(reader.querySelector('[aria-current="page"]')!.textContent!, /走向城市的另一端/);
        reader.querySelector<HTMLButtonElement>('[aria-label="关闭阅读面板"]')!.click();
        assert.equal(reader.open, false);
      } finally {
        reader.close();
        window.document.body.removeEventListener('keydown', onKey);
        state.story = STORY_CHAPTERS.shelter;
        await settle();
      }
    });

    await t.test('new story reminders highlight unread chapters, defer to dialogs and open the matching article without interrupting play', async () => {
      const target = window.document.createElement('div'); window.document.body.append(target);
      const chapter = Vue.ref(storyChapter({}, 'room'));
      const appendix = Vue.ref<ReturnType<typeof researchAppendix>>(null);
      const run = Vue.ref(1), blocked = Vue.ref(false), motion = Vue.ref(true);
      const StoryContext = componentLoader(Vue)('src/survival/ui/StoryContext.vue');
      const isolated = Vue.createApp({ setup: () => () => Vue.h(StoryContext, {
        chapter: chapter.value, appendix: appendix.value, run: run.value, blocked: blocked.value, motion: motion.value,
      }) });
      isolated.mount(target); await settle();
      const launch = target.querySelector<HTMLButtonElement>('.chapter-launch')!;
      const reader = target.querySelector<HTMLDialogElement>('#chapter-reader')!;
      const notice = () => window.document.querySelector<HTMLElement>('#story-update-notice');
      const closeReader = () => reader.querySelector<HTMLButtonElement>('[aria-label="关闭阅读面板"]')!.click();
      const currentEntry = () => reader.querySelector('[aria-current="page"]')!.textContent!;
      try {
        assert.equal(notice(), null, 'loading a run establishes a baseline without repeating old notifications');
        chapter.value = storyChapter({ game: { builder: { level: 1 } } }, 'room');
        await settle();
        assert.equal(reader.open, false, 'new story never opens a modal by itself');
        assert.equal(launch.dataset.unread, 'true');
        assert.match(notice()!.querySelector('[role="status"]')!.textContent!, /剧情已更新.*门外传来脚步声/);
        notice()!.querySelector<HTMLButtonElement>('[aria-label="关闭剧情更新提醒"]')!.click();
        await settle();
        assert.equal(notice(), null);
        assert.equal(launch.dataset.unread, 'true', 'dismissing the toast does not mark the story read');
        chapter.value = { ...chapter.value }; await settle();
        assert.equal(notice(), null, 'ordinary reactive refreshes cannot repeat a story reminder');
        launch.click(); await settle();
        assert.equal(reader.open, true);
        assert.match(currentEntry(), /门外传来脚步声/);
        assert.equal(launch.dataset.unread, 'false');
        closeReader(); await settle();

        blocked.value = true;
        chapter.value = STORY_CHAPTERS.company;
        await settle();
        assert.equal(notice(), null, 'the recovery beat waits for the active system/gameplay dialog');
        assert.equal(launch.dataset.unread, 'true');
        blocked.value = false; motion.value = false; await settle();
        assert.ok(notice(), 'recovery reveals new prose within the same directory entry');
        assert.equal(target.querySelector<HTMLElement>('.field-context')!.dataset.motion, 'false');
        notice()!.querySelector<HTMLButtonElement>('.story-notice-read')!.click(); await settle();
        assert.match(currentEntry(), /门外传来脚步声/);
        assert.match(reader.querySelector('#chapter-reading')!.textContent!, /站稳/);
        assert.equal(notice(), null);
        assert.equal(launch.dataset.unread, 'false');

        reader.querySelector<HTMLButtonElement>('#survival-intro')!.click(); await settle();
        chapter.value = STORY_CHAPTERS.settlement; await settle();
        assert.match(currentEntry(), /那一天/, 'a new chapter does not replace an article already being read');
        assert.equal(notice(), null);
        assert.match(reader.querySelector('.reader-unread')!.parentElement!.textContent!, /灯下渐渐有了人.*未读/);
        closeReader(); await settle();
        assert.ok(notice(), 'the pending reminder appears after leaving the reader');
        blocked.value = true; await settle();
        assert.equal(notice(), null, 'a new event also defers an already visible toast');
        blocked.value = false; await settle();
        notice()!.querySelector<HTMLButtonElement>('.story-notice-read')!.click(); await settle();
        assert.match(currentEntry(), /灯下渐渐有了人/);
        closeReader(); await settle();

        chapter.value = STORY_CHAPTERS.company; await settle();
        chapter.value = STORY_CHAPTERS.settlement; await settle();
        assert.equal(notice(), null, 'returning to an already reached chapter cannot create a new reminder');
        chapter.value = STORY_CHAPTERS.roads; await settle();
        assert.equal(launch.dataset.unread, 'true');
        run.value++; chapter.value = STORY_CHAPTERS.shelter; await settle();
        assert.equal(notice(), null);
        assert.equal(launch.dataset.unread, 'false', 'replacing a save clears the previous run’s unread stories');

        appendix.value = researchAppendix({ game: { world: { southRidgeResearch: 'archived' } } }, 'zh-Hans');
        await settle();
        assert.match(notice()?.textContent ?? '', /附录1（未破译内容）/);
        launch.click(); await settle();
        assert.match(currentEntry(), /附录1（未破译内容）/);
        assert.equal(reader.querySelectorAll('.reader-cipher p').length, 6);
        assert.match(reader.querySelector('.reader-cipher')!.textContent!, /╠═▷/);
        assert.equal(reader.querySelectorAll('.reader-directory button').length, 3, 'the appendix does not unlock later chapters');
        closeReader(); await settle();
        run.value++; appendix.value = null; await settle();
        assert.doesNotMatch(reader.textContent!, /附录1（未破译内容）/);
      } finally { isolated.unmount(); target.remove(); await settle(); }
      assert.equal(notice(), null, 'unmount removes the toast and cancels its timer');
    });

    await t.test('camp camera overlay stays outside renderer DOM and disappears during departure and exploration', async () => {
      const scene = get<HTMLElement>('port-scene');
      const module = state.workspaceModule;
      state.workspaceModule = 'room'; await settle();
      const camera = window.document.querySelector<HTMLElement>('.cctv-overlay')!;
      assert.ok(camera);
      assert.equal(camera.getAttribute('aria-hidden'), 'true');
      assert.equal(scene.contains(camera), false);
      assert.match(camera.textContent!, /监控 01.*REC/s);
      state.display.reduced = true; await settle();
      assert.equal(camera.dataset.motion, 'false');
      state.display.reduced = false;
      for (const task of ['path', 'world', 'space'] as const) {
        state.workspaceModule = task; await settle();
        assert.equal(window.document.querySelector('.cctv-overlay'), null);
        assert.equal(get('port-scene'), scene, 'camera visibility never replaces the scene');
      }
      state.workspaceModule = module; await settle();
    });

    await t.test('reactive terminal state updates do not overwrite renderer or native descendants', async () => {
      const main = get<HTMLElement>('main');
      const scene = get<HTMLElement>('port-scene');
      const hover = get<HTMLElement>('resident-hover');
      assert.equal(hover.parentElement, window.document.body, 'scene observations float outside the console and canvas');
      assert.equal(hover.getAttribute('role'), 'tooltip');
      assert.equal(hover.hidden, true);
      assert.ok(get<HTMLElement>('port-status').closest('.field-header .emergency-broadcast'));
      assert.equal(window.document.querySelector('#field-console #port-status'), null);
      assert.equal(window.document.querySelector('.field-readout #port-status'), null);
      assert.equal(window.document.querySelector('.study-viewport #resident-hover'), null);
      hover.textContent = '穿着旧外套的居民';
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
      state.caption = '灾后第9日 · 12号线高+园站';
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
      assert.equal(window.document.querySelector('.scene-top'), null);
      assert.equal(window.document.getElementById('camp-caption'), null);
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
      assert.equal(get<HTMLElement>('resident-hover'), hover);
      assert.equal(hover.textContent, '穿着旧外套的居民');
      assert.equal(get<HTMLElement>('port-status').textContent, '等待下一次出发');
      assert.equal(get<HTMLElement>('port-status').title, '等待下一次出发');
      assert.equal(get<HTMLElement>('scene-log-slot'), log);
      assert.equal(get<HTMLElement>('room-thermometer'), thermometer);
      assert.equal(scene.childElementCount, 1);
      assert.equal(log.textContent, 'native notification');
      get<HTMLElement>('native-test-control').click();
      assert.equal(nativeClicks, 1);
      parentError.value = '';
    });

    await t.test('scene observations hide when dialogs or task panels interrupt the camp', async () => {
      const hover = get<HTMLElement>('resident-hover');
      const prior = { dialog: state.dialog, workspaceOpen: state.workspaceOpen, workspaceModule: state.workspaceModule, eventActive: state.eventActive };
      const show = () => { hover.textContent = '死去的同伴已找到栖身之所，安息吧...'; hover.hidden = false; };
      try {
        state.dialog = null; state.workspaceOpen = false; state.workspaceModule = 'room'; state.eventActive = false; await settle();
        show(); state.dialog = 'intel'; await settle();
        assert.equal(hover.hidden, true); assert.equal(hover.textContent, '');
        state.dialog = null; await settle();
        show(); state.workspaceOpen = true; await settle();
        assert.equal(hover.hidden, true);
        state.workspaceOpen = false; await settle();
        show(); state.eventActive = true; await settle();
        assert.equal(hover.hidden, true);
        state.eventActive = false; await settle();
        show(); state.workspaceModule = 'world'; await settle();
        assert.equal(hover.hidden, true);
        assert.equal(get<HTMLElement>('resident-hover'), hover, 'interruptions retain the renderer tooltip island');
      } finally { Object.assign(state, prior); await settle(); }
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
      state.workspaceTasks.forEach(task => { task.available = true; });
      await settle();
      click('field-build'); click('field-workers'); click('field-pack');
      assert.deepEqual(calls.actions, ['fire'], 'task navigation is separate from the quick native actions');
      assert.deepEqual(calls.tasks, ['room', 'outside', 'path']);
    });

    await t.test('opening guidance highlights ignition and replaces locked labels with live progress without changing entry points', async () => {
      state.opening = {
        firstIgnition: true,
        construction: { label: '约 01:20 后开启', detail: '保持温暖，等待来客恢复', progress: .35 },
        exploration: { label: '获得手持导航仪后开启', detail: '向B.W.O 安保或在交换站中购买手持导航仪' },
      };
      Object.assign(state.actions.fire, { label: '点火', disabled: false, cooling: false });
      state.actions.gather.unlock = { label: '00:20 后开启', detail: '等待搜集开放', progress: .5 };
      state.actions.gather.disabled = true;
      await settle();
      const fire = get<HTMLButtonElement>('field-fire'), gather = get<HTMLButtonElement>('field-gather'), build = get<HTMLButtonElement>('field-build');
      assert.ok(fire.classList.contains('first-ignition'));
      assert.match(fire.textContent!, /点击点火 · 开始求生/);
      assert.match(gather.textContent!, /00:20 后开启/);
      assert.equal(gather.querySelector<HTMLElement>('.unlock-meter i')!.style.width, '50%');
      assert.equal(gather.disabled, true);
      assert.equal(build.querySelector<HTMLElement>('.task-unlock')!.textContent, '约 01:20 后开启');
      assert.equal(build.querySelector<HTMLElement>('.unlock-meter i')!.style.width, '35%');
      assert.equal(build.disabled, false, 'existing construction entry remains reachable while recipes are pending');
      assert.equal(get<HTMLElement>('field-pack').querySelector('.unlock-meter'), null, 'exploration has a condition instead of a fabricated timer');
      state.display.reduced = true; await settle();
      assert.equal(fire.dataset.motion, 'false');
      state.opening.firstIgnition = false;
      state.opening.construction = undefined;
      state.actions.gather.unlock = undefined;
      state.actions.gather.disabled = false;
      await settle();
      assert.equal(fire.classList.contains('first-ignition'), false);
      assert.equal(gather.querySelector('.unlock-meter'), null);
      assert.equal(build.querySelector('.task-unlock'), null);
      state.opening = { firstIgnition: false }; state.display.reduced = false;
    });

    await t.test('native modal close events synchronize typed state exactly once', async () => {
      const closed = calls.closed.length;
      bridge.openDialog('intel'); await settle();
      const dialog = get<HTMLDialogElement>('intel-dialog');
      assert.equal(dialog.open, true);
      dialog.close(); await settle();
      assert.equal(state.dialog, null);
      assert.deepEqual(calls.closed.slice(closed), ['intel']);
    });

    await t.test('Key draft and apply/clear/cancel flow use Vue state without storing credentials', async () => {
      const closed = calls.closed.length;
      state.key.available = false; await settle();
      assert.equal(window.document.getElementById('port-key'), null);
      assert.equal(window.document.getElementById('key-dialog'), null);
      state.key.available = true; await settle();
      get<HTMLDetailsElement>('terminal-system').open = true;
      click('port-key'); await settle();
      assert.equal(get<HTMLDetailsElement>('terminal-system').open, false, 'opening a tool closes the system menu');
      assert.equal(get<HTMLDialogElement>('key-dialog').open, true);
      const input = get<HTMLInputElement>('port-api-key');
      assert.equal(get<HTMLButtonElement>('key-check').disabled, true);
      input.value = 'integration-only-not-a-real-key';
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
      assert.equal(state.key.draft, input.value);
      await settle();
      click('key-apply'); await settle();
      assert.deepEqual(calls.keys, ['integration-only-not-a-real-key']);
      assert.equal(input.value, 'integration-only-not-a-real-key');
      assert.match(input.placeholder, /已启用/);
      assert.equal(get<HTMLButtonElement>('key-apply').textContent, '已启用');
      assert.equal(get<HTMLButtonElement>('key-apply').disabled, true);
      click('key-check'); assert.equal(calls.checked, 1);
      assert.equal(get<HTMLElement>('key-status').textContent, state.key.status);
      click('key-clear'); assert.equal(calls.cleared, 1);
      input.value = 'draft-on-cancel'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
      const nativeDialog = get<HTMLDialogElement>('native-event-dialog');
      const eventHost = get<HTMLElement>('native-event-host');
      const pendingEvent = window.document.createElement('div');
      eventHost.append(pendingEvent);
      state.eventActive = true; await settle();
      assert.equal(get<HTMLDialogElement>('key-dialog').open, true);
      assert.equal(nativeDialog.open, false, 'the event must wait for settings to close');
      assert.equal(input.value, 'draft-on-cancel');
      get<HTMLDialogElement>('key-dialog').dispatchEvent(new window.Event('cancel'));
      await settle();
      assert.equal(state.dialog, null);
      assert.equal(nativeDialog.open, true);
      assert.equal(eventHost.firstElementChild, pendingEvent, 'the same event is presented after settings close');
      state.eventActive = false; pendingEvent.remove(); await settle();
      assert.equal(input.value, '');
      assert.equal(window.localStorage.length, 0);
      assert.equal(window.sessionStorage.length, 0);
      assert.deepEqual(calls.closed.slice(closed), ['key']);
    });

    await t.test('resident proposal/actions/busy state and reports render as text with working dialogs', async () => {
      state.resident.title = '火边的一个幸存者'; state.resident.description = '衣服上沾着废城的灰。';
      state.resident.memory = '还记得你上次带来的口粮。';
      bridge.openDialog('resident'); await settle();
      assert.equal(get<HTMLDialogElement>('resident-dialog').open, true);
      assert.equal(get<HTMLElement>('resident-leave').textContent, '回到炉边');
      for (const payment of ['food', 'wood']) {
        const button = window.document.querySelector<HTMLButtonElement>(`[data-resident-payment="${payment}"]`)!;
        button.click();
      }
      assert.deepEqual(calls.routePayments, ['food', 'wood']);
      assert.deepEqual(calls.interactions, ['scout', 'scout']);
      calls.interactions.length = 0;
      state.key.configured = true; state.key.connected = true; await settle();
      const proposal = get<HTMLTextAreaElement>('resident-proposal');
      assert.equal(proposal.maxLength, 240);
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
      state.key.configured = false; state.key.connected = false; await settle();
      state.intel.visible = true; state.intel.status = '2条路线';
      state.intel.reports = [
        { id: 'r1', landmark: '旧电站', route: '东2格', verified: false },
        { id: 'r2', landmark: '<img src=x onerror=alert(1)>', route: '<svg onload=alert(1)>', verified: true },
      ];
      await settle();
      assert.equal(get<HTMLElement>('port-intel').hidden, false);
      assert.equal(get<HTMLDetailsElement>('terminal-system').open, false);
      let gameplayKeys = 0;
      const onGameplayKey = () => gameplayKeys++;
      window.document.body.addEventListener('keydown', onGameplayKey);
      window.document.body.addEventListener('keyup', onGameplayKey);
      try {
        for (const key of ['Enter', ' ', 'ArrowRight']) {
          get<HTMLElement>('port-intel').dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
          get<HTMLElement>('port-intel').dispatchEvent(new window.KeyboardEvent('keyup', { key, bubbles: true }));
        }
        assert.equal(gameplayKeys, 0, 'intel launcher keys do not reach the game controls');
      } finally {
        window.document.body.removeEventListener('keydown', onGameplayKey);
        window.document.body.removeEventListener('keyup', onGameplayKey);
      }
      click('port-intel'); await settle();
      assert.equal(get<HTMLDialogElement>('intel-dialog').open, true);
      assert.equal(get<HTMLElement>('intel-list').children.length, 2);
      assert.equal(get<HTMLElement>('intel-list').querySelector('img'), null);
      assert.equal(get<HTMLElement>('intel-list').querySelector('svg'), null);
      assert.match(get<HTMLElement>('intel-list').textContent!, /<img src=x/);
      assert.match(get<HTMLElement>('intel-list').textContent!, /<svg onload/);
      assert.deepEqual(Array.from(get<HTMLElement>('intel-list').querySelectorAll<HTMLElement>('.intel-verification'), status => [status.dataset.verified, status.textContent]), [
        ['false', '未核验'], ['true', '已核验'],
      ]);
      get<HTMLDialogElement>('intel-dialog').close(); await settle();
    });

    await t.test('pending intel glows only during map exploration and respects motion preferences', async () => {
      const original = { module: state.workspaceModule, intel: structuredClone(Vue.toRaw(state.intel)), display: { ...state.display } };
      const launcher = get<HTMLElement>('port-intel');
      const assertCue = (pending: boolean, animated: boolean) => {
        assert.equal(launcher.dataset.pending === 'true', pending);
        assert.equal(launcher.dataset.animated === 'true', animated);
      };
      try {
        state.intel.visible = true;
        state.intel.reports = [{ id: 'pending-route', landmark: '旧公寓', route: '东2格', verified: false }];
        state.display.motion = true; state.display.reduced = false;
        state.workspaceModule = 'room'; await settle(); assertCue(false, false);
        state.workspaceModule = 'path'; await settle(); assertCue(false, false);
        state.workspaceModule = 'world'; await settle(); assertCue(true, true);
        state.workspaceModule = 'room'; await settle(); assertCue(false, false);
        assert.equal(state.intel.reports[0]!.verified, false, 'returning to camp stops the cue even when intel remains unverified');
        state.workspaceModule = 'world'; await settle(); assertCue(true, true);
        state.display.motion = false; await settle(); assertCue(true, false);
        state.display.motion = true; state.display.reduced = true; await settle(); assertCue(true, false);
        state.display.reduced = false; await settle(); assertCue(true, true);
        state.intel.reports[0]!.verified = true; await settle(); assertCue(false, false);
        state.intel.reports = []; await settle(); assertCue(false, false);
        state.intel.reports = [{ id: 'hidden-route', landmark: '旧公寓', route: '东2格', verified: false }];
        state.intel.visible = false; await settle(); assertCue(false, false);
      } finally {
        state.workspaceModule = original.module; state.intel = original.intel; Object.assign(state.display, original.display); await settle();
      }
    });

    await t.test('intel checkboxes filter both verification states without changing stored records', async () => {
      const original = structuredClone(Vue.toRaw(state.intel));
      const unverified = { id: 'route-pending', landmark: '旧公寓', route: '东2格', verified: false };
      const verified = { id: 'route-confirmed', landmark: '燃料堆场', route: '北5格', verified: true };
      const rowNames = () => Array.from(get<HTMLElement>('intel-list').children, row => row.textContent!);
      const all = get<HTMLInputElement>('intel-filter-all');
      const unchecked = get<HTMLInputElement>('intel-filter-unverified');
      const checked = get<HTMLInputElement>('intel-filter-verified');
      try {
        state.intel.reports = [unverified, verified]; bridge.openDialog('intel'); await settle();
        assert.equal(all.checked, true); assert.equal(all.indeterminate, false);
        assert.equal(unchecked.checked, true); assert.equal(checked.checked, true);
        assert.equal(rowNames().length, 2);
        click('intel-filter-verified'); await settle();
        assert.equal(rowNames().length, 1); assert.match(rowNames()[0]!, /旧公寓.*未核验/);
        assert.equal(all.checked, false); assert.equal(all.indeterminate, true);
        click('intel-filter-unverified'); await settle();
        assert.equal(rowNames().length, 0); assert.equal(all.indeterminate, false);
        assert.match(get<HTMLElement>('intel-empty').textContent!, /勾选|选择/);
        click('intel-filter-verified'); await settle();
        assert.equal(rowNames().length, 1); assert.match(rowNames()[0]!, /燃料堆场.*已核验/);
        state.intel.reports[0]!.verified = true; await settle();
        assert.equal(rowNames().length, 2, 'newly verified intel enters the selected verified filter immediately');
        state.intel.reports[0]!.verified = false; await settle();
        click('intel-filter-all'); await settle();
        assert.equal(all.checked, true); assert.equal(unchecked.checked, true); assert.equal(checked.checked, true);
        assert.equal(rowNames().length, 2);
        assert.deepEqual(Array.from(state.intel.reports, report => ({ ...report })), [unverified, verified], 'filters never modify verification state or remove reports');
        click('intel-filter-verified'); await settle();
        state.intel.reports = [verified]; await settle();
        assert.equal(rowNames().length, 0);
        assert.match(get<HTMLElement>('intel-empty').textContent!, /没有|暂无|无符合/);
        state.intel.reports = []; await settle();
        assert.match(get<HTMLElement>('intel-empty').textContent!, /还没有|暂无|尚无/);
      } finally {
        // Restore the default presentation for the remaining component tests.
        if (!all.checked) { click('intel-filter-all'); await settle(); }
        bridge.closeDialog('intel'); state.intel = original; await settle();
      }
    });

    await t.test('resident busy, empty and long responses keep fixed reading regions and an optional proposal', async () => {
      const stylesheet = window.document.createElement('style');
      stylesheet.textContent = read('src/survival/styles/dialog-compact.css'); window.document.head.append(stylesheet);
      try {
        bridge.openDialog('resident'); await settle();
        const dialog = get<HTMLElement>('resident-dialog'), memory = get<HTMLElement>('resident-memory'), result = get<HTMLElement>('resident-result');
        assert.equal(window.document.getElementById('resident-proposal'), null);
        state.key.configured = true; await settle();
        assert.equal(window.document.getElementById('resident-proposal'), null);
        state.key.connected = true; await settle();
        const proposal = get<HTMLElement>('resident-proposal');
        assert.match(dialog.querySelector('.resident-proposal-options > summary')!.textContent!, /可不填/);
        assert.equal((dialog.querySelector('.resident-proposal-options') as HTMLDetailsElement).open, false);
        assert.match(get<HTMLElement>('resident-proposal-mode').textContent!, /Jev.*判断居民态度/);
        assert.equal(proposal.getAttribute('aria-describedby'), 'resident-proposal-mode resident-proposal-help');
        assert.match(get<HTMLElement>('resident-proposal-help').textContent!, /留空也能使用下方按钮/);
        const sizes = () => [memory, result, proposal].map(node => window.getComputedStyle(node).height);
        const before = sizes(); assert.deepEqual(before, ['52px', '90px', '76px']);
        for (const [busy, text] of [[true, '正在回应…'], [false, '这是一段比较长的交涉结果。'.repeat(40)], [false, '']] as const) {
          state.resident.busy = busy; state.resident.result = text; state.resident.memory = text; await settle();
          assert.deepEqual(sizes(), before);
          assert.equal(window.getComputedStyle(result).display, 'block'); assert.equal(window.getComputedStyle(memory).display, 'block');
          assert.equal(result.textContent, text); assert.equal(memory.textContent, text, 'long content remains fully readable by scrolling');
        }
        assert.equal(memory.tabIndex, 0); assert.equal(result.tabIndex, 0);
        assert.equal(window.getComputedStyle(get<HTMLElement>('resident-leave')).whiteSpace, 'nowrap');
      } finally { state.key.connected = false; state.key.configured = false; state.resident.busy = false; bridge.closeDialog('resident'); await settle(); stylesheet.remove(); }
    });

    await t.test('language selection updates the menu and inventory from the same locale', async () => {
      const previous = state.saveAvailable;
      try {
        state.saveAvailable = true;
        await settle();
        const select = get<HTMLSelectElement>('port-language');
        assert.equal(select.value, 'zh-Hans');
        select.value = 'en';
        select.dispatchEvent(new window.Event('change', { bubbles: true }));
        await settle();
        assert.equal(get<HTMLElement>('port-save').textContent, 'Save now');
        assert.match(window.document.querySelector('.cctv-overlay')?.textContent ?? '', /CAM 01.*REC/s);
        assert.match(get<HTMLElement>('materials-heading').textContent ?? '', /Materials and gear/);
        bridge.openDialog('restart'); await settle();
        assert.equal(get<HTMLElement>('restart-confirm').textContent, 'Yes');
        assert.equal(get<HTMLElement>('restart-cancel').textContent, 'No');
        click('restart-cancel'); await settle();
        assert.equal(get<HTMLElement>('native-event-dialog').getAttribute('aria-label'), 'Current event');
      } finally { state.locale = 'zh-Hans'; state.saveAvailable = previous; await settle(); }
    });

    await t.test('menu saves immediately and shows a persistent result without opening an export event', async () => {
      const menu = get<HTMLDetailsElement>('terminal-system'); menu.open = true;
      state.saveAvailable = false; await settle(); click('port-save'); assert.equal(calls.saves, 0);
      state.saveAvailable = true; await settle(); click('port-save'); await settle();
      assert.equal(calls.saves, 1);
      assert.equal(window.document.querySelector('.header-save-result')!.textContent, '已保存');
      assert.equal(menu.open, true);
      assert.equal(state.dialog, null);
      assert.equal(get<HTMLElement>('port-save').textContent, '立即保存');
      state.saveFailed = true; state.saveMessage = '保存失败，请重试'; await settle();
      assert.equal(window.document.querySelector('.header-save-result')!.getAttribute('data-failed'), 'true');
      state.saveFailed = false; state.saveMessage = ''; menu.open = false;
    });

    await t.test('header system menu preserves native actions, supports keyboard activation and closes outside or on Escape', async () => {
      const menu = get<HTMLDetailsElement>('terminal-system');
      const toggle = get<HTMLElement>('terminal-system-toggle');
      const slot = get<HTMLElement>('terminal-menu-slot');
      const native = window.document.createElement('div'); native.className = 'menu';
      const save = window.document.createElement('span'); save.className = 'menuBtn'; save.textContent = '导入 / 导出';
      const restart = window.document.createElement('span'); restart.className = 'menuBtn'; restart.textContent = '新一局';
      let saves = 0, restarts = 0, gameplayKeys = 0;
      save.addEventListener('click', () => saves++); restart.addEventListener('click', () => restarts++);
      native.append(save, restart); slot.append(native); await settle();
      assert.equal(save.getAttribute('role'), 'button'); assert.equal(save.tabIndex, 0);
      assert.equal(restart.getAttribute('role'), 'button'); assert.equal(restart.tabIndex, 0);
      const onGameplayKey = () => gameplayKeys++;
      window.document.body.addEventListener('keydown', onGameplayKey);
      window.document.body.addEventListener('keyup', onGameplayKey);
      try {
        menu.open = true; save.focus();
        save.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        toggle.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
        assert.equal(saves, 1); assert.equal(menu.open, false); assert.equal(window.document.activeElement, toggle);
        menu.open = true; restart.focus();
        restart.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
        assert.equal(restarts, 1); assert.equal(menu.open, false);
        menu.open = true;
        toggle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        assert.equal(menu.open, false); assert.equal(window.document.activeElement, toggle);
        assert.equal(gameplayKeys, 0, 'system menu keys do not reach the game controls');
        menu.open = true;
        window.document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
        assert.equal(menu.open, false, 'outside clicks dismiss the menu');
        menu.open = true; get<HTMLElement>('field-build').focus();
        assert.equal(menu.open, false, 'tabbing away dismisses the menu');
        state.intel.visible = false; await settle();
        state.intel.visible = true; await settle();
        assert.equal(get<HTMLElement>('terminal-menu-slot'), slot);
        assert.equal(slot.firstElementChild, native, 'reactive header updates preserve the engine-owned menu');
        assert.equal(window.document.querySelectorAll('#terminal-menu-slot').length, 1);
      } finally {
        window.document.body.removeEventListener('keydown', onGameplayKey);
        window.document.body.removeEventListener('keyup', onGameplayKey);
        menu.open = false;
      }
    });

    await t.test('sound prompt allows an explicit choice and cancel or close continues silently', async () => {
      const originalSound = { ...state.sound };
      const originalWorkspaceOpen = state.workspaceOpen;
      const choices = calls.sounds.length;
      try {
        state.sound.enabled = false; state.sound.promptPending = true;
        bridge.openDialog('sound'); await settle();
        const prompt = get<HTMLDialogElement>('sound-dialog');
        assert.equal(prompt.open, true);
        assert.equal(get<HTMLElement>('sound-title').textContent, '开启游戏声音？');
        assert.match(get<HTMLElement>('sound-description').textContent!, /“菜单”中开启或关闭声音/);
        assert.equal(prompt.getAttribute('aria-describedby'), 'sound-description');
        assert.equal(prompt.closest('.game-stage'), null, 'the prompt uses unscaled viewport space');
        assert.equal(state.sound.enabled, false, 'opening the prompt never grants sound permission');
        click('sound-enable'); await settle();
        assert.equal(state.sound.enabled, true); assert.equal(prompt.open, false);
        assert.equal(state.sound.promptPending, false);
        assert.equal(state.dialog, null);
        state.sound.promptPending = true; bridge.openDialog('sound'); await settle();
        click('sound-silent'); await settle();
        assert.equal(state.sound.enabled, false); assert.equal(prompt.open, false);
        state.sound.promptPending = true; bridge.openDialog('sound'); await settle();
        prompt.dispatchEvent(new window.Event('cancel', { cancelable: true })); await settle();
        assert.equal(state.sound.enabled, false); assert.equal(prompt.open, false);
        state.sound.promptPending = true; bridge.openDialog('sound'); await settle();
        click('sound-close'); await settle();
        assert.equal(state.sound.enabled, false); assert.equal(prompt.open, false);
        assert.deepEqual(calls.sounds.slice(choices), [true, false, false, false]);
        assert.equal(state.workspaceOpen, originalWorkspaceOpen, 'sound choices do not change a gameplay panel');
      } finally { bridge.closeDialog('sound'); Object.assign(state.sound, originalSound); await settle(); }
    });

    await t.test('menu toggles sound directly and reflects later preference changes without closing', async () => {
      const originalSound = { ...state.sound };
      try {
        state.sound.enabled = true; state.sound.promptPending = false;
        const menu = get<HTMLDetailsElement>('terminal-system'); menu.open = true; await settle();
        const toggle = get<HTMLButtonElement>('port-sound');
        assert.equal(toggle.getAttribute('role'), 'switch');
        assert.equal(toggle.getAttribute('aria-label'), '游戏声音');
        assert.equal(toggle.getAttribute('aria-checked'), 'true');
        assert.match(toggle.textContent!, /已开启.*关闭/);
        click('port-sound'); await settle();
        assert.equal(state.sound.enabled, false);
        assert.equal(toggle.getAttribute('aria-checked'), 'false');
        assert.match(toggle.textContent!, /已关闭.*开启/);
        assert.equal(menu.open, true, 'changing sound leaves the menu available');
        assert.equal(state.dialog, null, 'sound toggles directly without an extra dialog');
        click('port-sound'); await settle();
        assert.equal(state.sound.enabled, true);
        state.sound.enabled = false; await settle();
        assert.equal(toggle.getAttribute('aria-checked'), 'false', 'preference updates are reflected immediately');
        assert.equal(window.document.getElementById('settings-dialog'), null, 'there is no extra settings dialog');
        assert.equal(window.document.getElementById('display-dialog'), null, 'sound toggles do not restore removed display controls');
        get<HTMLElement>('terminal-system-toggle').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle();
        assert.equal(menu.open, false);
        assert.equal(state.sound.enabled, false, 'closing the menu retains the chosen sound state');
      } finally { get<HTMLDetailsElement>('terminal-system').open = false; Object.assign(state.sound, originalSound); await settle(); }
    });

    await t.test('independent task dialogs close through controls, Escape, cancel or backdrop and resume after interruptions', async () => {
      calls.toggles.length = 0;
      state.workspaceOpen = false; await settle();
      const main = get<HTMLElement>('main');
      const launcher = get<HTMLButtonElement>('field-build');
      const scene = get<HTMLElement>('port-scene');
      const sceneSurface = window.document.querySelector<HTMLElement>('.scene-surface')!;
      const hover = get<HTMLElement>('resident-hover');
      const console = get<HTMLElement>('field-console');
      const nativeSupplies = window.document.createElement('div');
      nativeSupplies.id = 'storesContainer';
      main.append(nativeSupplies);
      launcher.focus();
      click('field-build'); await settle();
      const panel = get<HTMLElement>('native-workspace-body');
      const dialog = get<HTMLDialogElement>('camp-task-room');
      assert.equal(panel.tagName, 'SECTION');
      assert.equal(panel.dataset.open, 'true');
      assert.equal(dialog.open, true);
      assert.equal(dialog.contains(panel), true);
      assert.equal(window.document.querySelectorAll('dialog[open]').length, 1, 'only the selected task panel opens');
      assert.equal(sceneSurface.hasAttribute('inert'), false, 'camp tasks preserve the original scene beneath the panel');
      assert.equal(sceneSurface.getAttribute('aria-hidden'), 'false');
      assert.equal(console.contains(panel), false, 'task content has its own panel outside the right-side terminal');
      assert.equal(window.document.querySelector('.study-viewport')!.contains(panel), false);
      assert.deepEqual(calls.toggles, [], 'controller-driven open must not feed back into its action');
      assert.equal(get<HTMLElement>('native-workspace-body').getAttribute('aria-hidden'), 'false');
      assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('inert'), false);
      assert.equal(window.document.getElementById('workspace-supplies'), null);
      assert.equal(window.document.getElementById('workspace-inventory'), null);
      assert.equal(get<HTMLElement>('field-wood').textContent, '1,785');
      assert.equal(get<HTMLElement>('storesContainer'), nativeSupplies);
      click('workspace-close'); await settle();
      assert.deepEqual(calls.toggles, [false], 'native close must not dispatch a duplicate state change');
      assert.equal(state.workspaceOpen, false);
      assert.equal(dialog.open, false);
      assert.equal(panel.dataset.open, 'false');
      assert.equal(sceneSurface.hasAttribute('inert'), false);
      assert.equal(sceneSurface.getAttribute('aria-hidden'), 'false');
      assert.equal(window.document.activeElement, launcher);
      assert.equal(get<HTMLElement>('main'), main);
      assert.equal(get<HTMLElement>('port-scene'), scene);
      assert.equal(get<HTMLElement>('resident-hover'), hover);
      assert.equal(scene.childElementCount, 1, 'the running Phaser canvas is never recreated');
      assert.ok(get<HTMLElement>('native-test-control'));
      click('field-build'); await settle();
      window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
      assert.equal(state.workspaceOpen, false);
      assert.equal(dialog.open, false);
      click('field-build'); await settle();
      const cancel = new window.Event('cancel', { cancelable: true });
      dialog.dispatchEvent(cancel); await settle();
      assert.equal(cancel.defaultPrevented, true);
      assert.equal(state.workspaceOpen, false);
      assert.equal(dialog.open, false);
      click('field-build'); await settle();
      window.document.body.click(); await settle();
      assert.equal(state.workspaceOpen, false, 'clicking outside the dialog bounds closes its task');
      click('field-build'); await settle();
      dialog.close(); await settle();
      assert.equal(state.workspaceOpen, false, 'an external native close synchronizes task state');
      click('field-build'); await settle();
      state.dialog = 'intel'; await settle();
      assert.equal(dialog.open, false, 'a system dialog temporarily hides the current task panel');
      assert.equal(get<HTMLDialogElement>('intel-dialog').open, true);
      assert.equal(state.workspaceOpen, true, 'synchronized modal hiding does not dismiss the task');
      window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
      assert.equal(state.workspaceOpen, true, 'a system dialog owns Escape while open');
      state.dialog = null; await settle();
      assert.equal(dialog.open, true, 'the same task panel resumes after the system dialog');
      state.eventActive = true; await settle();
      assert.equal(dialog.open, false, 'a native event temporarily hides the current task panel');
      assert.equal(get<HTMLDialogElement>('native-event-dialog').open, true);
      window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
      assert.equal(state.workspaceOpen, true, 'native events cannot be bypassed by dismissing their underlying task');
      state.eventActive = false; await settle();
      assert.equal(dialog.open, true, 'the same task panel resumes after the native event');
      assert.equal(get<HTMLElement>('native-workspace-body'), panel);
      click('workspace-close'); await settle();
      assert.equal(state.workspaceOpen, false);
      requiredWorkspace = true; state.workspaceRequired = true; state.workspaceModule = 'world'; state.workspaceOpen = true; await settle();
      assert.equal(get<HTMLElement>('field-expedition-slot').contains(panel), true);
      assert.equal(window.document.querySelectorAll('dialog[id^="camp-task-"][open]').length, 0);
      assert.equal(sceneSurface.hasAttribute('inert'), true, 'expeditions replace the left scene');
      assert.equal(sceneSurface.getAttribute('aria-hidden'), 'true');
      assert.equal(get<HTMLButtonElement>('workspace-close').disabled, true);
      window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
      assert.equal(state.workspaceOpen, true);
      assert.equal(panel.dataset.open, 'true', 'an active expedition cannot be hidden');
      requiredWorkspace = false; state.workspaceRequired = false; state.workspaceModule = 'room'; state.workspaceOpen = false; await settle();
    });

    await t.test('closing a task restores its own launcher when the previous build launcher kept focus', async () => {
      const build = get<HTMLButtonElement>('field-build');
      state.workspaceTasks.forEach(task => { task.available = true; });
      for (const [task, triggerId, title] of [['outside', 'field-workers', '居民与分工'], ['path', 'field-pack', '行囊整备']] as const) {
        for (const closeMethod of ['button', 'external'] as const) {
          state.workspaceOpen = false; await settle();
          build.focus();
          assert.equal(window.document.activeElement, build, 'native mousedown may leave focus on the previous build launcher');
          state.workspaceModule = task; state.workspaceTitle = title; state.workspaceOpen = true;
          await settle();
          const dialog = get<HTMLDialogElement>(`camp-task-${task}`);
          assert.equal(dialog.open, true);
          if (closeMethod === 'button') click('workspace-close');
          else dialog.close();
          await settle();
          assert.equal(state.workspaceOpen, false);
          assert.equal(dialog.open, false);
          assert.equal(window.document.activeElement, get<HTMLButtonElement>(triggerId), task + ' restores its own launcher after ' + closeMethod + ' close');
        }
      }
      state.workspaceModule = 'room'; state.workspaceTitle = '建设制作与交易';
      await settle();
    });

    await t.test('pointer modal close suppresses launcher rings until keyboard navigation resumes', async () => {
      state.workspaceTasks.forEach(task => { task.available = true; });
      for (const [task, triggerId] of [['room', 'field-build'], ['outside', 'field-workers'], ['path', 'field-pack']] as const) {
        const trigger = get<HTMLButtonElement>(triggerId);
        trigger.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));
        state.workspaceModule = task; state.workspaceOpen = true;
        await settle();
        click('workspace-close'); await settle();
        assert.equal(window.document.activeElement, trigger);
        assert.equal(trigger.hasAttribute('data-pointer-restored'), true);
        trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        assert.equal(trigger.hasAttribute('data-pointer-restored'), false);
        state.workspaceOpen = true; await settle();
        get<HTMLDialogElement>(`camp-task-${task}`).dispatchEvent(new window.Event('cancel', { cancelable: true }));
        await settle();
        assert.equal(window.document.activeElement, trigger);
        assert.equal(trigger.hasAttribute('data-pointer-restored'), false);
      }
      state.workspaceModule = 'room'; await settle();
    });

    await t.test('returning from an expedition puts focus on camp instead of the closed construction launcher', async () => {
      const launcher = get<HTMLButtonElement>('field-build');
      launcher.focus();
      state.workspaceModule = 'world'; state.workspaceRequired = true; state.workspaceOpen = true;
      await settle();
      get<HTMLElement>('native-workspace-body').focus();
      state.workspaceModule = 'room'; state.workspaceRequired = false; state.workspaceOpen = false;
      await settle();

      assert.equal(window.document.activeElement, get<HTMLElement>('field-console'));
      assert.equal(launcher.getAttribute('aria-current'), null);
      assert.equal(launcher.disabled, false);
      assert.equal(get<HTMLDialogElement>('camp-task-room').open, false);
    });

    await t.test('task navigation retains native controls, resets scrolling and exposes production and advanced tasks', async () => {
      calls.tasks.length = 0;
      state.workspaceTasks = [
        { id: 'room', label: '建设制作与交易', available: true },
        { id: 'outside', label: '居民与分工', available: true },
        { id: 'path', label: '行囊与出发', available: false },
        { id: 'fabricator', label: '自动制造', available: false },
        { id: 'ship', label: '运输艇', available: false },
      ];
      state.workspaceModule = 'room'; state.workspaceTitle = '建设制作与交易';
      state.workspaceOpen = true;
      await settle();
      const panel = get<HTMLElement>('native-workspace-body');
      const main = get<HTMLElement>('main');
      const nativeButton = get<HTMLElement>('native-test-control');
      const nativeStores = get<HTMLElement>('storesContainer');
      const scroll = panel.querySelector<HTMLElement>('.workspace-scroll')!;
      const console = get<HTMLElement>('field-console');
      assert.ok(console.querySelector('.workspace-tasks'));
      assert.equal(panel.querySelector('.workspace-tasks'), null, 'task selectors live only in the right-side terminal');
      assert.equal(get<HTMLElement>('field-build').getAttribute('aria-current'), 'page');
      assert.equal(get<HTMLElement>('field-workers').getAttribute('aria-current'), null);
      assert.equal(get<HTMLButtonElement>('field-pack').disabled, true);
      click('field-pack');
      assert.deepEqual(calls.tasks, [], 'locked tasks cannot emit a navigation request');
      assert.equal(window.document.getElementById('workspace-task-ship'), null);
      assert.equal(window.document.getElementById('workspace-task-fabricator'), null);
      scroll.scrollTop = 120; scroll.scrollLeft = 70;
      click('field-workers');
      assert.deepEqual(calls.tasks, ['outside']);
      assert.equal(state.workspaceModule, 'room', 'the UI emits intent and waits for the controller');
      state.workspaceModule = 'outside'; state.workspaceTitle = '居民与分工';
      state.indoorProductionSlowdown = 20;
      state.production = [{ key: 'wood', label: '废木材', net: '+3 / 10秒', sources: [
        { label: '拾荒者', rate: '+5 / 10秒' }, { label: '熔炉', rate: '-1 / 5秒' },
      ] }];
      await settle();
      assert.equal(panel.dataset.task, 'outside');
      const resetWorkers = get<HTMLButtonElement>('workers-reset');
      assert.equal(resetWorkers.textContent, '全部改为收集员');
      state.workersDisabled = false;
      await settle();
      resetWorkers.click();
      assert.equal(calls.workerResets, 1);
      state.workersDisabled = true;
      await settle();
      resetWorkers.click();
      assert.equal(calls.workerResets, 1, 'unavailable job controls cannot emit a reset');
      state.workersDisabled = false;
      assert.equal(window.document.getElementById('workspace-inventory'), null);
      assert.equal(window.document.getElementById('workspace-supplies'), null);
      assert.equal(scroll.scrollTop, 0);
      assert.equal(scroll.scrollLeft, 0);
      assert.equal(get<HTMLElement>('field-workers').getAttribute('aria-current'), 'page');
      assert.match(panel.querySelector('.production-cold-notice')!.textContent!, /室内生产速度 −20%.*很宜人/);
      state.indoorProductionSlowdown = 0;
      await settle();
      assert.equal(panel.querySelector('.production-cold-notice'), null);
      const production = panel.querySelector<HTMLDetailsElement>('.production-resource')!;
      assert.ok(production);
      assert.match(production.querySelector('summary')!.textContent!, /废木材\+3 \/ 10秒/);
      production.open = true;
      assert.match(production.querySelector('dl')!.textContent!, /拾荒者\+5 \/ 10秒熔炉-1 \/ 5秒/);
      assert.equal(get<HTMLElement>('main'), main);
      assert.equal(get<HTMLElement>('native-test-control'), nativeButton);
      assert.equal(get<HTMLElement>('storesContainer'), nativeStores);
      state.workspaceTasks.forEach(task => { task.available = true; });
      state.workspaceModule = 'path'; state.workspaceTitle = '行囊整备';
      await settle();
      assert.equal(window.document.querySelector('.production-resource'), null);
      for (const id of ['field-pack', 'workspace-task-fabricator', 'workspace-task-ship']) {
        click(id);
      }
      assert.deepEqual(calls.tasks, ['outside', 'path', 'fabricator', 'ship']);
      assert.equal(get<HTMLElement>('field-pack').getAttribute('aria-current'), 'page');
      assert.equal(get<HTMLButtonElement>('workspace-close').disabled, false, 'packing can return to camp');
      state.workspaceRequired = true; await settle();
      for (const id of ['field-build', 'field-workers', 'field-pack', 'workspace-task-fabricator', 'workspace-task-ship']) {
        assert.equal(get<HTMLButtonElement>(id).disabled, true, 'required actions keep task navigation present but disabled');
      }
      const requests = calls.tasks.length;
      click('field-build');
      assert.equal(calls.tasks.length, requests);
      state.workspaceRequired = false; state.eventActive = true; await settle();
      assert.equal(get<HTMLButtonElement>('field-build').disabled, true, 'native events also prevent task switching');
      state.eventActive = false;
      state.workspaceRequired = false; state.workspaceOpen = false;
      state.workspaceModule = 'room'; state.workspaceTitle = '建设制作与交易'; state.production = [];
      await settle();
      assert.equal(get<HTMLElement>('field-build').getAttribute('aria-current'), null, 'closed tasks do not masquerade as the selected view');
    });

    await t.test('production shortages are visible on collapsed output rows and clear when supplied', async () => {
      state.workspaceModule = 'outside'; state.workspaceOpen = true;
      state.production = [
        { key: 'cured meat', label: '口粮', net: '+1 / 10秒', stopped: true, sources: [
          { label: '配餐员', rate: '+1 / 10秒', shortages: ['废木材还缺 3（本轮需要 5，库存有 2）'] },
        ] },
        { key: 'iron', label: '废铁', net: '+2 / 10秒', sources: [
          { label: '金属回收工', rate: '+1 / 10秒', shortages: ['口粮还缺 0.5（本轮需要 1，库存有 0.5）'] },
          { label: '收集员', rate: '+1 / 10秒' },
        ] },
      ];
      await settle();
      const [curedMeat, iron] = window.document.querySelectorAll<HTMLDetailsElement>('.production-resource');
      assert.equal(curedMeat.open, false);
      assert.match(curedMeat.querySelector('summary')!.textContent!, /缺料停产.*配餐员.*废木材还缺 3/);
      assert.equal(iron.open, false);
      assert.match(iron.querySelector('summary')!.textContent!, /金属回收工.*缺料暂停.*口粮还缺 0\.5/);
      assert.doesNotMatch(iron.querySelector('summary')!.textContent!, /缺料停产|收集员/);
      state.production[0].stopped = undefined;
      state.production[0].sources[0].shortages = undefined;
      await settle();
      assert.doesNotMatch(curedMeat.querySelector('summary')!.textContent!, /缺料|还缺/);
      state.workspaceModule = 'room'; state.workspaceOpen = false; state.production = [];
      await settle();
    });

    await t.test('camp launchers replace the active panel and quick actions leave it open', async () => {
      const previousActions = { ...state.actions };
      const previousTasks = state.workspaceTasks;
      const tasks = [['room', 'field-build'], ['outside', 'field-workers'], ['path', 'field-pack'], ['room', 'field-build']] as const;
      state.workspaceTasks = tasks.slice(0, 3).map(([id]) => ({ id, label: id, available: true }));
      for (const id of ['fire', 'gather', 'traps'] as const) state.actions[id] = { ...state.actions[id], disabled: false };
      await settle();
      const panel = get<HTMLElement>('native-workspace-body');
      const toggles = calls.toggles.length;
      try {
        for (const [task, launcher] of tasks) {
          click(launcher);
          assert.equal(calls.tasks.at(-1), task);
          state.workspaceModule = task; // The real controller selects the module synchronously.
          await settle();
          const dialog = get<HTMLDialogElement>(`camp-task-${task}`);
          assert.deepEqual([...window.document.querySelectorAll('dialog[open]')], [dialog]);
          assert.equal(dialog.hasAttribute('data-non-modal'), true);
          assert.equal(dialog.contains(panel), true);
          assert.equal(get<HTMLElement>(launcher).getAttribute('aria-current'), 'page');
          const actions = calls.actions.length;
          click('field-fire'); click('field-gather'); click('field-traps');
          await settle();
          assert.deepEqual(calls.actions.slice(actions), ['fire', 'gather', 'traps']);
          assert.equal(state.workspaceOpen, true);
          assert.equal(dialog.open, true);
          assert.equal(calls.toggles.length, toggles, 'switching and quick actions need no intermediate close');
        }
      } finally {
        Object.assign(state.actions, previousActions);
        state.workspaceTasks = previousTasks;
        state.workspaceOpen = false;
        await settle();
      }
    });

    await t.test('independent task panels and expeditions share one engine island without replacing scenes or controls', async () => {
      const panel = get<HTMLElement>('native-workspace-body');
      const wrapper = get<HTMLElement>('wrapper');
      const main = get<HTMLElement>('main');
      const nativeButton = get<HTMLElement>('native-test-control');
      const nativeStores = get<HTMLElement>('storesContainer');
      const scene = get<HTMLElement>('port-scene');
      const campCanvas = scene.querySelector('canvas');
      const hover = get<HTMLElement>('resident-hover');
      const console = get<HTMLElement>('field-console');
      const taskPanels = new Map(['room', 'outside', 'path', 'fabricator', 'ship'].map(task => [task, get<HTMLDialogElement>(`camp-task-${task}`)]));
      const sceneSurface = window.document.querySelector<HTMLElement>('.scene-surface')!;
      const terrain = get<HTMLElement>('terrain-viewport');
      const flight = get<HTMLElement>('flight-viewport');
      const terrainCanvas = window.document.createElement('canvas');
      const flightCanvas = window.document.createElement('canvas');
      terrain.append(terrainCanvas); flight.append(flightCanvas);
      let nativeClicks = 0;
      const countClick = () => nativeClicks++;
      nativeButton.addEventListener('click', countClick);
      try {
        for (const module of ['room', 'world', 'outside', 'space', 'path', 'world', 'fabricator', 'space', 'ship', 'room'] as const) {
          const expedition = module === 'world' || module === 'space';
          state.workspaceModule = module; state.workspaceRequired = expedition; state.workspaceOpen = true;
          await settle();
          const host = get<HTMLElement>(expedition ? 'field-expedition-slot' : `camp-task-${module}`);
          assert.equal(host.contains(panel), true, module + ' moves into its intended host');
          assert.equal(state.workspaceOpen, true, 'changing panel hosts does not accidentally close the active task');
          assert.equal(console.contains(panel), false, 'camp task contents never occupy the narrow terminal');
          assert.equal(sceneSurface.hasAttribute('inert'), expedition);
          assert.equal(sceneSurface.getAttribute('aria-hidden'), String(expedition));
          assert.equal(console.hasAttribute('data-task-open'), false);
          assert.equal(window.document.getElementById('console-task-slot'), null);
          for (const [task, taskPanel] of taskPanels) {
            assert.equal(get<HTMLDialogElement>(`camp-task-${task}`), taskPanel, 'each task keeps its own persistent dialog');
            assert.equal(taskPanel.open, !expedition && task === module, 'only the current camp panel is open');
          }
          assert.equal(window.document.querySelector('.study-viewport')!.contains(panel), expedition);
          assert.equal(get<HTMLElement>('native-workspace-body'), panel);
          assert.equal(get<HTMLElement>('wrapper'), wrapper);
          assert.equal(get<HTMLElement>('main'), main);
          assert.equal(get<HTMLElement>('native-test-control'), nativeButton);
          assert.equal(get<HTMLElement>('storesContainer'), nativeStores);
          assert.equal(get<HTMLElement>('port-scene'), scene);
          assert.equal(scene.querySelector('canvas'), campCanvas);
          assert.equal(get<HTMLElement>('resident-hover'), hover);
          assert.equal(terrain.querySelector('canvas'), terrainCanvas);
          assert.equal(flight.querySelector('canvas'), flightCanvas);
          assert.equal(window.document.querySelectorAll('#native-workspace-body').length, 1);
          assert.equal(window.document.querySelectorAll('#wrapper').length, 1);
        }
        nativeButton.click();
        assert.equal(nativeClicks, 1, 'native handlers survive repeated cross-host moves exactly once');
        state.workspaceModule = 'world'; state.workspaceRequired = true; state.eventActive = true; state.combatIntro = true;
        await settle();
        assert.equal(get<HTMLElement>('field-expedition-slot').contains(panel), true);
        assert.equal(panel.hasAttribute('inert'), true, 'native events temporarily gate the expedition controls');
        assert.equal(sceneSurface.parentElement!.dataset.workspaceOpen, 'false', 'the encounter starts over the scene background');
        assert.ok(sceneSurface.parentElement!.querySelector(':scope > .encounter-intro'));
        const eventDialog = get<HTMLDialogElement>('native-event-dialog');
        assert.equal(eventDialog.open, false);
        state.combatIntro = false; await settle();
        assert.equal(eventDialog.open, true);
        assert.equal(sceneSurface.parentElement!.querySelector('.encounter-intro'), null);
        assert.equal(sceneSurface.parentElement!.dataset.workspaceOpen, 'false', 'combat keeps the same background');
        state.eventActive = false; state.workspaceModule = 'room'; state.workspaceRequired = false;
        await settle();
        assert.equal(get<HTMLElement>('camp-task-room').contains(panel), true);
        assert.equal(get<HTMLDialogElement>('camp-task-room').open, true);
        nativeButton.click();
        assert.equal(nativeClicks, 2);
      } finally {
        nativeButton.removeEventListener('click', countClick);
        state.eventActive = false; state.combatIntro = false; state.workspaceRequired = false; state.workspaceModule = 'room'; state.workspaceOpen = false;
        await settle();
      }
    });

    await t.test('every task uses the persistent bottom inventory and omits the removed inventory controls', async () => {
      const readout = window.document.querySelector<HTMLElement>('.field-readout')!;
      const stocks = readout.querySelector<HTMLElement>('.field-stocks')!;
      const wood = get<HTMLElement>('field-wood');
      const food = get<HTMLElement>('field-food');
      const nativeStores = get<HTMLElement>('storesContainer');
      state.production = [{ key: 'wood', label: '废木材', net: '+3 / 10秒', sources: [
        { label: '拾荒者', rate: '+5 / 10秒' }, { label: '熔炉', rate: '-1 / 5秒' },
      ] }];
      for (const module of ['room', 'outside', 'path', 'fabricator', 'ship', 'world', 'space'] as const) {
        state.workspaceModule = module;
        state.workspaceRequired = module === 'world' || module === 'space';
        state.workspaceOpen = true;
        await settle();
        const expedition = module === 'world' || module === 'space';
        assert.equal(get<HTMLElement>(expedition ? 'field-expedition-slot' : `camp-task-${module}`).contains(get<HTMLElement>('native-workspace-body')), true);
        assert.equal(window.document.getElementById('workspace-supplies'), null, module + ' has no inventory toggle');
        assert.equal(window.document.getElementById('workspace-inventory'), null, module + ' has no duplicate inventory section');
        assert.equal(get<HTMLElement>('native-workspace-body').hasAttribute('data-supplies-open'), false);
        assert.equal(readout.querySelector('.field-stocks'), stocks);
        assert.equal(stocks.contains(wood), true);
        assert.equal(stocks.contains(food), true);
        assert.equal(stocks.closest('dialog'), null, 'the bottom inventory remains in the persistent readout');
        assert.equal(wood.textContent, '1,785');
        assert.equal(food.textContent, '24');
        assert.equal(get<HTMLElement>('storesContainer'), nativeStores, 'the engine-owned stores node remains intact');
        if (module === 'outside') {
          assert.match(window.document.querySelector('.production-resource')!.textContent!, /废木材\+3 \/ 10秒/);
        }
      }
      state.workspaceRequired = false; state.workspaceOpen = false;
      state.workspaceModule = 'room'; state.production = [];
      await settle();
    });

    await t.test('single material or building stays within the maximum inventory grid', async () => {
      const originalSupplies = state.supplies;
      const originalBuildings = state.buildings;
      try {
        state.supplies = [{ key: 'wood', label: '废木材', quantity: '1' }];
        state.buildings = [{ key: 'trap', label: '感应陷阱', quantity: '1', description: '' }];
        await settle();
        const materials = window.document.querySelector<HTMLElement>('.field-stocks')!;
        const buildings = window.document.querySelector<HTMLElement>('.building-stocks')!;
        assert.equal(materials.style.gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
        assert.equal(materials.style.gridTemplateRows, 'repeat(6, minmax(20px, 1fr))');
        assert.equal(buildings.style.gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
        assert.equal(buildings.style.gridTemplateRows, 'repeat(6, minmax(20px, 1fr))');
      } finally {
        state.supplies = originalSupplies;
        state.buildings = originalBuildings;
        await settle();
      }
    });

    await t.test('camp inventory displays built counts against configured limits', async () => {
      state.buildings = [
        { key: 'trap', label: '感应陷阱', quantity: '3', maximum: '10', description: '' },
        { key: 'iron mine', label: '金属仓库', quantity: '1', description: '' },
      ];
      try {
        await settle();
        const trap = window.document.querySelector('[data-building="trap"] output')!;
        assert.equal(trap.textContent, '3/10');
        assert.equal(trap.getAttribute('aria-label'), '感应陷阱已建 3，上限 10');
        assert.equal(window.document.querySelector('[data-building="iron mine"] output')?.textContent, '×1');
        state.buildings[0].quantity = '10';
        await settle();
        assert.equal(trap.textContent, '10/10');
      } finally {
        state.buildings = [];
        await settle();
      }
    });

    await t.test('restart keeps the original terminal confirmation style and stays independent of the workspace', async () => {
      bridge.openDialog('restart'); await settle();
      const dialog = get<HTMLDialogElement>('restart-dialog');
      assert.equal(dialog.open, true);
      assert.equal(get<HTMLElement>('restart-title').textContent, '重开？');
      assert.equal(get<HTMLElement>('restart-question').textContent, '重开游戏？');
      assert.equal(dialog.closest('#native-workspace'), null);
      assert.equal(get<HTMLElement>('native-workspace-body').dataset.open, 'false');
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

    await t.test('large inventories show each item on one page and spread small stocks across the grid', async () => {
      const original = state.supplies;
      try {
        state.supplies = [{ key: 'wood', label: '废木材', quantity: '8' }, { key: 'cured meat', label: '口粮', quantity: '3' }, ...Array.from({ length: 48 }, (_, i) => ({ key: `test-stock-${i}`, label: `物品${i}`, quantity: String(i) }))];
        await settle();
        const grid = window.document.querySelector<HTMLElement>('.field-stocks')!;
        assert.equal(grid.querySelectorAll('[data-resource]').length, 16);
        assert.equal(grid.style.gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
        const seen = new Set<string>();
        for (let page = 0; page < 3; page++) {
          assert.equal(!!grid.querySelector('#field-wood'), page === 0);
          assert.equal(!!grid.querySelector('#field-food'), page === 0);
          grid.querySelectorAll<HTMLElement>('[data-resource]').forEach(item => {
            assert.equal(seen.has(item.dataset.resource!), false);
            seen.add(item.dataset.resource!);
          });
          window.document.querySelector<HTMLButtonElement>('[aria-label="下一页物资"]')!.click(); await settle();
        }
        assert.equal(seen.size, 50, 'paging never drops late-game resources or equipment');
        state.supplies[0]!.quantity = '12'; await settle();
        assert.equal(get<HTMLElement>('field-wood').textContent, '12');
        window.document.querySelector<HTMLButtonElement>('[aria-label="上一页物资"]')!.click(); await settle();
        assert.match(grid.getAttribute('aria-label')!, /第3页/);
        state.supplies = state.supplies.slice(0, 4); await settle();
        assert.equal(window.document.querySelector('[aria-label="物资翻页"]'), null);
        assert.equal(grid.querySelectorAll('[data-resource]').length, 4);
        assert.equal(grid.style.gridTemplateColumns, 'repeat(3, minmax(0, 1fr))');
        assert.equal(grid.style.gridTemplateRows, 'repeat(6, minmax(20px, 1fr))');
      } finally { state.supplies = original; await settle(); }
    });

    await t.test('survivor deltas float above the total, including repeated deltas of the same size', async () => {
      const count = get<HTMLElement>('camp-count');
      const fieldLogArrival = () => window.document.querySelector('.field-log-heading .field-log-arrivals');
      Object.defineProperty(count, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 220, right: 290, top: 180, bottom: 195, width: 70, height: 15 }) });
      const floatingDelta = () => window.document.querySelector<HTMLElement>('body > .quantity-change');
      const originalPopulation = state.population;
      let population = 8;
      try {
        for (const [amount, direction, text] of [[3, 'increase', '+3'], [3, 'increase', '+3'], [-2, 'decrease', '-2'], [-2, 'decrease', '-2']] as const) {
          const previousDelta = floatingDelta(), previousAnnouncement = count.nextElementSibling;
          population += amount;
          state.population = `幸存者 ${population} / 80`;
          state.populationChange = amount;
          state.populationChangeRevision++;
          await settle();
          const delta = floatingDelta();
          assert.ok(delta);
          assert.equal(count.textContent, state.population);
          assert.notEqual(delta, previousDelta, 'each real change shows fresh feedback even if its sign and size repeat');
          assert.notEqual(count.nextElementSibling, previousAnnouncement);
          assert.equal(delta.dataset.direction, direction);
          assert.equal(delta.textContent, text);
          assert.equal(delta.getAttribute('popover'), 'manual');
          assert.equal(delta.style.left, '290px');
          assert.equal(delta.style.top, '177px');
          assert.equal(count.nextElementSibling?.textContent, text, 'the status region also announces the change');
          assert.equal(fieldLogArrival()?.textContent, amount > 0 ? text : undefined);
          assert.equal(fieldLogArrival()?.getAttribute('data-direction'), amount > 0 ? 'increase' : undefined);
        }
      } finally { state.population = originalPopulation; state.populationChange = 0; await settle(); }
      assert.equal(floatingDelta(), null);
      assert.equal(count.nextElementSibling, null);
      assert.equal(fieldLogArrival(), null);
    });

    await t.test('material deltas show signed latest changes for one second and clean up when the item disappears', async () => {
      const original = state.supplies, quantity = original[0]!.quantity;
      const wood = get<HTMLElement>('field-wood');
      Object.defineProperty(wood, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 100, right: 140, top: 500, bottom: 520, width: 40, height: 20 }) });
      const delta = () => window.document.querySelector<HTMLElement>('.quantity-change');
      try {
        state.supplies[0]!.quantity = '1,800'; await settle();
        const first = delta()!; assert.ok(first);
        assert.equal(first.textContent, '+15'); assert.equal(first.dataset.direction, 'increase');
        assert.equal(wood.textContent, '1,800', 'feedback must not become part of the quantity');
        assert.equal(first.style.top, '497px');
        await new Promise(resolve => setTimeout(resolve, 600));
        state.supplies[0]!.quantity = '1,798'; await settle();
        const second = delta()!;
        assert.equal(second.textContent, '-2'); assert.equal(second.dataset.direction, 'decrease');
        assert.equal(first.isConnected, false); assert.equal(window.document.querySelectorAll('.quantity-change').length, 1);
        await new Promise(resolve => setTimeout(resolve, 500));
        assert.equal(delta(), second, 'the next change restarts the one-second timer');
        await new Promise(resolve => setTimeout(resolve, 550)); assert.equal(delta(), null);
        state.supplies[0]!.quantity = '1,801'; await settle(); assert.equal(delta()!.textContent, '+3');
        state.supplies = state.supplies.filter(item => item.key !== 'wood'); await settle(); assert.equal(delta(), null);
      } finally { original[0]!.quantity = quantity; state.supplies = original; await settle(); }
    });

    await t.test('startup holds the save lock while loading, awaiting a decision and playing', async () => {
      app?.unmount();
      const access = Promise.withResolvers<void>();
      let released = Promise.withResolvers<void>();
      const artwork = Promise.withResolvers<void>();
      const files = Promise.withResolvers<void>();
      let assetFiles = files.promise;
      let lockHeld = false;
      const phases: string[] = [];
      const storageKey = 'district17-survival-state-v1';
      const firstPlayKey = 'district17-first-play-complete-v1';
      const oldSave = '{"version":1.3,"stores":{"wood":42}}';
      let expectedSave: string | null = oldSave;
      const soundKey = 'district17-sound-enabled-v1';
      const languageKey = 'district17-survival-language';
      window.localStorage.removeItem(soundKey);
      const { createSurvivalController } = await import('../src/survival/controller');
      const openController = (locale: string) => createSurvivalController({ locale, autoTick: false });
      let bridge: ReturnType<typeof openController>;
      Object.defineProperty(window.navigator, 'locks', { configurable: true, value: {
        async request(name: string, options: { signal: AbortSignal }, play: () => Promise<void>) {
          assert.equal(name, storageKey);
          const requestReleased = released;
          await access.promise;
          assert.equal(options.signal.aborted, false);
          lockHeld = true;
          await play();
          lockHeld = false;
          requestReleased.resolve();
        },
      } });
      const runtime = {
        mountSurvival() {
          assert.equal(lockHeld, true);
          assert.equal(window.localStorage.getItem(storageKey), expectedSave);
          assert.ok(window.document.getElementById('native-event-host'));
          phases.push('prepare');
          return { ready: artwork.promise, getNative: () => undefined,
            start(_music?: ArrayBuffer, newGame?: boolean) {
              phases.push(newGame ? 'new game' : 'continue');
              window.addEventListener('pagehide', () => {
                assert.equal(lockHeld, true);
                phases.push('save');
              }, { capture: true, once: true });
            },
            dispose() {
              assert.equal(lockHeld, true);
              bridge.dispose();
              phases.push('dispose');
            },
          };
        },
      };
      const gpu = Promise.withResolvers<void>();
      const gpuOverlay = Vue.defineComponent({
        emits: ['settled'],
        setup(_props, { emit }) {
          Vue.onMounted(() => { void gpu.promise.then(() => emit('settled')); });
          return () => Vue.h('div', { class: 'home-crash-layer' });
        },
      });
      const App = componentLoader(Vue, new Map([[path.join(root, 'src/components/HomeCrashOverlay.vue'), {
        __esModule: true, default: gpuOverlay,
      }], [path.join(root, 'src/game/session.ts'), {
        ...runtime, GameShell, ButtonHintLayer: Vue.defineComponent({ render: () => null }),
        createSurvivalController: ({ locale }: { locale: string }) => {
          bridge = openController(locale);
          const setSoundEnabled = bridge.setSoundEnabled;
          bridge.setSoundEnabled = enabled => {
            setSoundEnabled(enabled);
            phases.push(enabled ? 'sound enabled' : 'sound disabled');
          };
          return bridge;
        },
        createButtonHelpResolver: () => () => undefined,
      }], [path.join(root, 'src/game/asset-cache.ts'), {
        prepareAssetLoading: async () => ({}), preloadGameAssets: async () => { await assetFiles; return {}; },
      }]]))('src/App.vue');
      const waitingApp = Vue.createApp(App);
      app = waitingApp;
      waitingApp.mount('#app');
      await new Promise(resolve => setTimeout(resolve, 220));
      await settle();
      assert.equal(window.document.title, '千钧一发');
      assert.match(window.document.getElementById('app')!.textContent!, /游戏已在另一个标签页运行/);
      assert.equal(window.document.getElementById('field-fire'), null);
      assert.deepEqual(phases, []);

      window.localStorage.setItem(storageKey, expectedSave);
      access.resolve();
      await settle();
      assert.deepEqual(phases, ['prepare']);
      assert.ok(window.document.getElementById('field-fire'));
      const loader = window.document.querySelector('.startup-screen')!;
      assert.ok(loader);
      assert.equal(loader.querySelector('#startup-title')?.textContent, '正在加载资源和字体…');
      assert.equal(window.document.querySelector('.game-stage')!.parentElement!.hasAttribute('inert'), true);
      const [first, second, third, tune] = loader.querySelectorAll('button');
      assert.equal(loader.querySelectorAll('button').length, 4);
      const spectrum = loader.querySelector('.receiver-signal')!.getAttribute('points');
      assert.ok(spectrum);
      assert.equal(loader.querySelector('.receiver-lock'), null);
      assert.equal(first!.getAttribute('aria-pressed'), 'true');
      third!.click();
      await settle();
      assert.equal(loader.querySelector('output')!.textContent, '103.7 MHz');
      assert.notEqual(loader.querySelector('.receiver-signal')!.getAttribute('points'), spectrum);
      assert.equal(third!.getAttribute('aria-pressed'), 'true');
      assert.equal(first!.getAttribute('aria-pressed'), 'false');
      const firstSweep = loader.querySelector('.receiver-lock');
      assert.ok(firstSweep);
      third!.click();
      await settle();
      assert.equal(loader.querySelector('output')!.textContent, '103.7 MHz');
      assert.equal(firstSweep.isConnected, false);
      assert.ok(loader.querySelector('.receiver-lock'));
      tune!.click();
      await settle();
      assert.equal(loader.querySelector('output')!.textContent, '87.6 MHz');
      tune!.click();
      await settle();
      assert.equal(second!.getAttribute('aria-pressed'), 'true');
      assert.equal(window.document.querySelector('.startup-screen'), loader);
      artwork.resolve();
      await settle();
      assert.deepEqual(phases, ['prepare']);
      assert.equal(window.document.querySelector('.startup-screen'), loader);
      files.resolve();
      await settle();
      assert.equal(loader.getAttribute('data-phase'), 'graphics');
      assert.equal(get('startup-title').textContent, '正在准备画面…');
      assert.equal(loader.querySelector('progress')?.value, 0.9);
      assert.equal(window.document.getElementById('startup-continue'), null);
      const warmingHome = window.document.querySelector('.game-home')!;
      assert.ok(warmingHome.hasAttribute('inert'));
      gpu.resolve();
      await settle();
      assert.equal(window.document.querySelector('.game-home'), warmingHome, 'reveal the prewarmed home without remounting');
      assert.deepEqual(phases, ['prepare']);
      assert.equal(loader.isConnected, false, 'the loading screen is replaced, not reused as the menu');
      const home = window.document.querySelector('.game-home')!;
      assert.ok(home);
      const title = get('game-home-title');
      assert.equal(title.textContent?.trim(), '千钧一发');
      assert.ok(title.querySelector('svg[aria-hidden="true"]'));
      assert.equal(window.document.activeElement?.id, 'startup-continue');
      assert.equal(get<HTMLButtonElement>('startup-continue').disabled, false);
      assert.equal(get('game-home-audio').getAttribute('aria-checked'), 'true');
      click('startup-new-game'); await settle();
      assert.ok(home.querySelector('[role="alertdialog"]'));
      assert.equal(window.document.activeElement?.id, 'startup-cancel-new-game');
      assert.match(home.querySelector('#startup-confirm-warning')!.textContent!, /放弃当前进度/);
      assert.equal(window.localStorage.getItem(storageKey), expectedSave);
      get('startup-cancel-new-game').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      assert.equal(home.querySelector('[role="alertdialog"]'), null);
      assert.equal(window.document.activeElement?.id, 'startup-new-game');
      assert.equal(window.document.querySelector('.game-stage')!.parentElement!.hasAttribute('inert'), true);
      assert.deepEqual(phases, ['prepare']);
      click('startup-continue');
      assert.deepEqual(phases, ['prepare', 'sound enabled', 'continue'], 'sound is set before the runtime starts within the entry click');
      await settle();
      assert.equal(home.isConnected, false);
      assert.equal(window.document.querySelector('.game-stage')!.parentElement!.hasAttribute('inert'), false);
      assert.equal(lockHeld, true);
      window.dispatchEvent(new window.Event('pagehide'));
      await released.promise;
      assert.deepEqual(phases, ['prepare', 'sound enabled', 'continue', 'save', 'dispose']);

      for (const saved of [oldSave, '{"previous":{"score":17}}']) {
        app?.unmount(); phases.length = 0;
        expectedSave = saved;
        window.localStorage.setItem(storageKey, saved);
        released = Promise.withResolvers<void>();
        app = Vue.createApp(App); (app as ReturnType<typeof Vue.createApp>).mount('#app');
        await settle();
        assert.deepEqual(phases, ['prepare']);
        const hasProgress = saved.includes('stores');
        assert.equal(get<HTMLButtonElement>('startup-continue').disabled, !hasProgress);
        click('startup-new-game'); await settle();
        if (hasProgress) {
          assert.ok(window.document.querySelector('.game-home [role="alertdialog"]'));
          assert.deepEqual(phases, ['prepare']);
          assert.equal(window.localStorage.getItem(storageKey), saved);
          click('startup-confirm-new-game');
        } else {
          assert.equal(window.document.querySelector('[role="alertdialog"]'), null);
        }
        assert.deepEqual(phases, ['prepare', 'new game']);
        window.dispatchEvent(new window.Event('pagehide'));
        await released.promise;
        assert.deepEqual(phases, ['prepare', 'new game', 'save', 'dispose']);
      }

      app?.unmount(); phases.length = 0;
      expectedSave = null;
      window.localStorage.removeItem(storageKey);
      window.localStorage.removeItem(firstPlayKey);
      window.localStorage.removeItem(soundKey);
      released = Promise.withResolvers<void>();
      const firstVisitFiles = Promise.withResolvers<void>();
      assetFiles = firstVisitFiles.promise;
      app = Vue.createApp(App); app.mount('#app');
      await settle();
      assert.ok(window.document.querySelector('.startup-screen[data-phase="artwork"]'));
      assert.equal(window.document.querySelector('.game-home'), null);
      assert.deepEqual(phases, ['prepare']);
      firstVisitFiles.resolve(); await settle();
      assert.ok(window.document.querySelector('.game-home'));
      assert.equal(window.document.querySelector('.startup-screen'), null);
      assert.equal(get<HTMLButtonElement>('startup-continue').disabled, true);
      assert.equal(window.document.activeElement?.id, 'startup-new-game');
      click('startup-continue');
      assert.deepEqual(phases, ['prepare']);
      const audio = get<HTMLButtonElement>('game-home-audio');
      assert.equal(audio.getAttribute('aria-checked'), 'false');
      click('game-home-audio');
      const language = get<HTMLSelectElement>('game-home-language');
      language.value = 'en';
      language.dispatchEvent(new window.Event('change'));
      await settle();
      assert.equal(get('game-home-title').textContent?.trim(), '千钧一发', 'the home title stays in Chinese');
      assert.equal(window.document.title, '千钧一发', 'the browser title stays in Chinese');
      assert.ok(get('game-home-title').querySelector('svg.game-home-wordmark[aria-hidden="true"]'));
      assert.match(get('startup-new-game').textContent!, /New game/);
      assert.equal(audio.getAttribute('aria-checked'), 'true');
      assert.equal(bridge!.state.locale, 'en');
      assert.equal(bridge!.state.sound.enabled, true, 'changing the language keeps the current sound choice');
      assert.equal(window.document.documentElement.lang, 'en');
      assert.equal(window.localStorage.getItem(languageKey), 'en');
      assert.equal(window.localStorage.getItem(soundKey), 'true');
      assert.equal(window.localStorage.getItem(storageKey), null);
      assert.equal(window.localStorage.getItem(firstPlayKey), null, 'changing the settings is not a first play');
      window.dispatchEvent(new window.Event('pagehide'));
      await released.promise;
      assert.deepEqual(phases, ['prepare', 'sound enabled', 'dispose'], 'leaving home never starts or saves a game');

      app.unmount(); phases.length = 0; released = Promise.withResolvers<void>();
      app = Vue.createApp(App); app.mount('#app'); await settle();
      assert.match(get('startup-new-game').textContent!, /New game/);
      assert.equal(get('game-home-audio').getAttribute('aria-checked'), 'true');
      click('game-home-audio'); await settle();
      click('startup-new-game'); await settle();
      assert.deepEqual(phases, ['prepare', 'sound disabled', 'new game']);
      assert.equal(window.document.querySelector('.game-home'), null);
      assert.equal(window.localStorage.getItem(firstPlayKey), 'true');
      window.dispatchEvent(new window.Event('pagehide'));
      await released.promise;

      app.unmount(); phases.length = 0; released = Promise.withResolvers<void>();
      app = Vue.createApp(App); app.mount('#app'); await settle();
      assert.ok(window.document.querySelector('.game-home'), 'the marker does not bypass home when the save is absent');
      assert.equal(get<HTMLButtonElement>('startup-continue').disabled, true);
      assert.deepEqual(phases, ['prepare']);
      window.dispatchEvent(new window.Event('pagehide'));
      await released.promise;

      app.unmount(); phases.length = 0; released = Promise.withResolvers<void>();
      const delayedFiles = Promise.withResolvers<void>();
      assetFiles = delayedFiles.promise;
      app = Vue.createApp(App); app.mount('#app'); await settle();
      assert.ok(window.document.querySelector('.startup-screen'));
      window.localStorage.setItem(storageKey, oldSave);
      delayedFiles.resolve();
      await settle();
      assert.equal(get<HTMLButtonElement>('startup-continue').disabled, false);
      assert.equal(get('game-home-audio').getAttribute('aria-checked'), 'false', 'a saved mute preference overrides the returning-player default');
      assert.equal(window.localStorage.getItem(storageKey), oldSave);
      assert.deepEqual(phases, ['prepare'], 'an arriving save is never replaced by automatic first play');
      window.dispatchEvent(new window.Event('pagehide'));
      await released.promise;
      window.localStorage.removeItem(languageKey);
      window.localStorage.removeItem(soundKey);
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
