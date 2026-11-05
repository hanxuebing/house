import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { parse, compileTemplate } from 'vue/compiler-sfc';
import { deferLegacyReady } from '../src/game/lifecycle';

const root = new URL('../', import.meta.url);
const read = (file: string) => readFileSync(new URL(file, root), 'utf8');

// Node DOM integration only: no browser, network, canvas or WebGL renderer is started.
test('Vue-mounted terminal runs the real native game and dispatches common actions once', async t => {
  const window = new Window({
    url: 'http://localhost:5173/',
    settings: {
      enableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
      // Only trusted project sources are evaluated; no downloaded code is loaded.
      suppressInsecureJavaScriptEnvironmentWarning: true,
    },
  });
  const win = window as any;
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const globals = {
    window, document: window.document, Element: window.Element,
    HTMLElement: window.HTMLElement, SVGElement: window.SVGElement,
    Node: window.Node, MutationObserver: window.MutationObserver,
    navigator: window.navigator,
    // Import the read-only console without its optional browser auto-install.
    __houseBridge: { isDisposed: () => true },
  };
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  let app: { mount(target: string): unknown; unmount(): void } | undefined;
  let consoleBridge: { sync(): void; destroy(): void } | undefined;
  let deferred: ReturnType<typeof deferLegacyReady> | undefined;
  const networkAttempts: string[] = [];
  win.fetch = async (url: unknown) => {
    networkAttempts.push(String(url));
    throw new Error('This integration test must not issue network requests');
  };
  win.XMLHttpRequest = class {
    open(_method: string, url: string) {
      networkAttempts.push(url);
      throw new Error('This integration test must not issue XHR requests');
    }
  };
  try {
    window.document.head.innerHTML = '<base href="/survival/">';
    window.document.body.id = 'survival-terminal';
    window.document.body.innerHTML = '<div id="app"></div>';
    // Vue's DOM renderer captures document at import time, so import after installing globals.
    const Vue = await import('vue');
    const descriptor = parse(read('src/components/GameShell.vue')).descriptor;
    assert.ok(descriptor.template);
    const compiled = compileTemplate({
      id: 'runtime-contract', filename: 'GameShell.vue',
      source: descriptor.template.content,
      compilerOptions: { mode: 'function' },
    });
    assert.deepEqual(compiled.errors, []);
    const render = new Function('Vue', compiled.code)(Vue);
    const parentTemplate = parse(read('src/App.vue')).descriptor.template!;
    const parent = compileTemplate({
      id: 'parent-runtime-contract', filename: 'App.vue',
      source: parentTemplate.content,
      compilerOptions: { mode: 'function' },
    });
    assert.deepEqual(parent.errors, []);
    const parentError = Vue.ref('');
    app = Vue.createApp({
      components: { GameShell: { render } },
      setup: () => ({ error: parentError }),
      render: new Function('Vue', parent.code)(Vue),
    });
    app.mount('#app');
    assert.ok(window.document.getElementById('port-scene'));
    assert.ok(window.document.getElementById('field-fire'));

    const source = read('public/survival/index.html');
    const scripts = [...source.matchAll(/<script src="([^"]+)"/g)]
      .map(match => match[1])
      .filter(file => !file.includes('phaser.min.js') && file !== 'adaptation/bootstrap.js');
    win.oldIE = false;
    win.lang = 'zh_cn';
    for (const file of scripts) {
      // Script evaluation, rather than eval(), preserves global lexical bindings
      // such as native `const Fabricator` across separate classic scripts.
      runInContext(read(`public/survival/${file}`), window as unknown as Context, { filename: file, timeout: 5_000 });
      if (file === 'lib/jquery.min.js') {
        deferred = deferLegacyReady(win.jQuery, window.document as unknown as Document);
        // Happy DOM has no layout engine. Execute jQuery's visual interpolation
        // as a scheduled completion while native cooldown/state code stays real.
        win.jQuery.fn.animate = function (properties: object, duration: any, easing: any, complete: any) {
          const options = typeof duration === 'object' ? duration : { duration, complete: typeof easing === 'function' ? easing : complete };
          const elements = this;
          const finish = () => {
            elements.css(properties);
            if (typeof options.complete === 'function') elements.each(function (this: unknown) { options.complete.call(this); });
          };
          if (elements.hasClass('cooldown')) win.setTimeout(finish, Number(options.duration) || 0);
          else finish();
          return elements;
        };
      }
    }
    // Match production's silent audio policy; all gameplay/state/Button code remains real.
    for (const name of Object.keys(win.AudioEngine)) {
      if (typeof win.AudioEngine[name] === 'function') win.AudioEngine[name] = () => {};
    }
    win.AudioEngine.isAudioContextRunning = () => true;
    win.Events.Marketing = [];
    win.Engine.event = () => {};
    deferred!.release();
    for (let attempts = 0; attempts < 100 && win.Engine.activeModule !== win.Room; attempts++) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }

    await t.test('real Engine.init creates a working Room inside the Vue shell', () => {
      assert.equal(win.Engine.activeModule, win.Room);
      assert.equal(window.document.querySelectorAll('#locationSlider').length, 1);
      assert.equal(window.document.querySelectorAll('#lightButton').length, 1);
      assert.ok(win.Room.panel);
      assert.equal(Number(win.State.game.fire.value), 0);
      window.document.getElementById('lightButton')!.click();
      assert.equal(Number(win.State.game.fire.value), 3, 'native click must light the fire');
      assert.ok(window.document.getElementById('stokeButton'));
    });

    await t.test('a parent error update preserves nodes and handlers added by the native engine', async () => {
      const lightButton = window.document.getElementById('lightButton');
      parentError.value = 'integration status';
      await Vue.nextTick();
      assert.equal(window.document.getElementById('lightButton'), lightButton);
      assert.equal(window.document.querySelector('.startup-error')?.textContent, 'integration status');
      parentError.value = '';
      await Vue.nextTick();
      assert.equal(window.document.getElementById('lightButton'), lightButton);
    });

    const { createStudyConsole } = await import('../public/survival/adaptation/study-console.js');
    consoleBridge = createStudyConsole({ document: window.document, window: win, interval: 60_000 });
    await t.test('the common-action proxy calls the actual native handler once and honors cooldown', async () => {
      win.$SM.set('stores.wood', 20);
      win.Room.updateButton();
      const stoke = win.jQuery('#stokeButton');
      // Lighting fire transfers its real ten-second cooldown to stoking.
      // Wait for that native cooldown to complete instead of clearing/stubbing it.
      const deadline = Date.now() + 11_000;
      while (stoke.data('onCooldown') && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.equal(stoke.data('onCooldown'), false);
      const originalHandler = stoke.data('handler');
      let calls = 0;
      stoke.data('handler', (button: unknown) => { calls++; return originalHandler(button); });
      consoleBridge!.sync();
      const proxy = window.document.getElementById('field-fire') as any;
      assert.equal(proxy.disabled, false);
      proxy.click();
      assert.equal(calls, 1);
      assert.equal(Number(win.State.game.fire.value), 4);
      assert.equal(win.State.stores.wood, 19);
      assert.equal(proxy.disabled, true, 'the proxy must reflect native cooldown');
      proxy.click();
      assert.equal(calls, 1, 'a disabled proxy must not dispatch another native click');
    });

    await t.test('saving native progress does not serialize the Vue Key input', () => {
      const marker = 'integration-only-not-a-real-key';
      (window.document.getElementById('port-api-key') as any).value = marker;
      win.Engine.saveGame();
      const saved = window.localStorage.getItem('district17-survival-state-v1');
      assert.ok(saved);
      assert.equal(saved.includes(marker), false);
      assert.equal(JSON.parse(saved).game.fire.value, 4);
      assert.equal(window.localStorage.getItem('gameState'), null);
    });
    assert.deepEqual(networkAttempts, [], 'loading and playing the local core must remain offline');
  } finally {
    deferred?.cancel();
    consoleBridge?.destroy();
    app?.unmount();
    await window.happyDOM.abort();
    window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
