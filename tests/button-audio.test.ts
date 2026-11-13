import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { ref } from 'vue';
import { initializeNativeCore, recordButtonResult } from '@district17/survival-engine';
import { installButtonAudio } from '../src/survival/button-audio';
import { dispatchNative } from '../src/survival/native-controls';

function host(options: { suspended?: boolean; resumeFailures?: number; constructorFailures?: number; prefixed?: boolean; unsupported?: boolean; enabled?: () => boolean } = {}) {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const document = window.document as unknown as Document;
  const contexts: FakeAudioContext[] = [];
  let constructorAttempts = 0;
  let resumeFailures = options.resumeFailures ?? 0;
  let settleResume: (() => void) | undefined;
  let deferResume = false;
  let requests = 0;
  window.fetch = (() => { requests++; throw Error('Click audio must not request assets'); }) as typeof window.fetch;
  window.localStorage.setItem('district17-survival-state-v1', '{"stores":{"wood":42}}');

  class FakeSource {
    buffer: unknown;
    onended: (() => void) | null = null;
    starts = 0;
    stops = 0;
    disconnects = 0;
    output: unknown;
    connect(output: unknown) { this.output = output; }
    start() { this.starts++; }
    stop() { this.stops++; }
    disconnect() { this.disconnects++; }
    finish() { this.onended?.(); }
  }
  class FakeAudioContext {
    state = options.suspended ? 'suspended' : 'running';
    sampleRate = 48000;
    currentTime = 0;
    destination = {};
    buffers: Array<{ getChannelData(channel: number): Float32Array }> = [];
    sources: FakeSource[] = [];
    resumes = 0;
    closes = 0;
    constructor() {
      constructorAttempts++;
      if (constructorAttempts <= (options.constructorFailures ?? 0)) throw Error('Audio device unavailable');
      contexts.push(this);
    }
    createBuffer(_channels: number, length: number, _sampleRate: number) {
      const samples = new Float32Array(length);
      const buffer = { getChannelData: (_channel: number) => samples };
      this.buffers.push(buffer);
      return buffer;
    }
    createBufferSource() { const source = new FakeSource(); this.sources.push(source); return source; }
    resume(): Promise<void> {
      this.resumes++;
      if (resumeFailures-- > 0) return Promise.reject(Error('Resume denied'));
      if (deferResume) return new Promise(resolve => { settleResume = () => { this.state = 'running'; resolve(); }; });
      this.state = 'running';
      return Promise.resolve();
    }
    close() { this.closes++; this.state = 'closed'; return Promise.resolve(); }
  }
  Reflect.set(window, 'AudioContext', options.unsupported || options.prefixed ? undefined : FakeAudioContext);
  Reflect.set(window, 'webkitAudioContext', options.unsupported || !options.prefixed ? undefined : FakeAudioContext);
  const dispose = installButtonAudio(document, options.enabled);
  const click = (selector: string) => {
    const element = document.querySelector(selector);
    assert.ok(element, selector);
    element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  };
  return {
    window, document, contexts, dispose, click,
    get attempts() { return constructorAttempts; },
    get requests() { return requests; },
    deferResume() { deferResume = true; },
    finishResume() { assert.ok(settleResume); settleResume(); },
    async close() { dispose(); await window.happyDOM.close(); },
  };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 10));

test('sound stays silent before consent while game actions work, and enabling sound remains lazy', async () => {
  const enabled = ref(false);
  const game = host({ enabled: () => enabled.value });
  try {
    game.document.body.innerHTML = '<button>搜集</button>';
    let actions = 0;
    game.document.querySelector('button')!.addEventListener('click', () => actions++);
    game.click('button'); await flush();
    assert.equal(actions, 1);
    assert.equal(game.attempts, 0, 'no audio device is opened before the player allows sound');
    enabled.value = true;
    assert.equal(game.attempts, 0, 'changing the preference alone does not open the device');
    game.click('button'); await flush();
    assert.equal(actions, 2);
    assert.equal(game.contexts[0].sources.length, 1);
    assert.equal(game.requests, 0);
    assert.equal(game.window.localStorage.getItem('district17-survival-state-v1'), '{"stores":{"wood":42}}');
  } finally { await game.close(); }
});

test('muting immediately stops active sounds and later clicks stay silent until re-enabled', async () => {
  const enabled = ref(true);
  const game = host({ enabled: () => enabled.value });
  try {
    game.document.body.innerHTML = '<button id="action">搜集</button><button id="mute">关闭声音</button>';
    game.document.querySelector('#mute')!.addEventListener('click', () => { enabled.value = false; });
    game.click('#action'); await flush();
    const context = game.contexts[0], first = context.sources[0];
    game.click('#mute');
    assert.equal(first.stops, 1, 'the settings action stops current playback synchronously');
    assert.ok(context.sources.every(source => source.stops === 1 && source.disconnects === 1));
    const played = context.sources.length;
    game.click('#action'); await flush();
    assert.equal(context.sources.length, played);
    assert.equal(context.closes, 0, 'the reusable device is retained when muted');
    enabled.value = true;
    game.click('#action'); await flush();
    assert.equal(game.contexts.length, 1);
    assert.equal(context.sources.length, played + 1);
    assert.equal(context.buffers.length, 1);
    game.dispose();
    enabled.value = false;
    assert.ok(context.sources.every(source => source.stops === 1), 'disposal removes the preference watcher');
  } finally { await game.close(); }
});

test('muting cancels a pending resume even if sound is re-enabled before the device resumes', async () => {
  const enabled = ref(true);
  const game = host({ suspended: true, enabled: () => enabled.value });
  try {
    game.document.body.innerHTML = '<button>继续</button>';
    game.deferResume(); game.click('button');
    const context = game.contexts[0];
    assert.equal(context.sources.length, 0);
    enabled.value = false;
    enabled.value = true;
    game.finishResume(); await flush();
    assert.equal(context.sources.length, 0, 'the old click is not replayed after changing sound preferences');
    game.click('button'); await flush();
    assert.equal(context.sources.length, 1, 'a fresh click still works after enabling sound again');
  } finally { await game.close(); }
});

test('click audio lazily covers dynamic native, nested SVG, summary and keyboard button activation once', async () => {
  const game = host();
  try {
    assert.equal(game.contexts.length, 0, 'mounting does not open the audio device');
    game.document.body.innerHTML = '<button id="action"><svg><path id="icon" /></svg></button>';
    game.click('#icon');
    await flush();
    const context = game.contexts[0];
    assert.ok(context);
    assert.equal(context.sources.length, 1, 'nested SVG resolves to its enclosing button');

    const controls = [
      '<div class="button"></div>', '<span class="menuBtn"></span>', '<div class="headerButton"></div>',
      '<div class="upBtn"></div>', '<div class="dnBtn"></div>', '<div class="upManyBtn"></div>', '<div class="dnManyBtn"></div>',
      '<div class="take-all-button"></div>', '<details><summary>菜单</summary></details>', '<span role="button"></span>',
      '<div class="endGameOption"></div>', '<div id="dropMenu"><div id="drop_wood"></div></div>', '<div id="no_drop"></div>',
      '<input type="button">', '<input type="submit">', '<input type="reset">',
    ];
    const selectors = ['.button', '.menuBtn', '.headerButton', '.upBtn', '.dnBtn', '.upManyBtn', '.dnManyBtn',
      '.take-all-button', 'summary', '[role="button"]', '.endGameOption', '#drop_wood', '#no_drop',
      'input[type="button"]', 'input[type="submit"]', 'input[type="reset"]'];
    for (let index = 0; index < controls.length; index++) {
      game.document.body.innerHTML = controls[index];
      game.click(selectors[index]);
      await flush();
      assert.equal(context.sources.length, index + 2, selectors[index]);
    }
    game.document.body.innerHTML = '<span class="menuBtn" role="button" tabindex="0">保存</span>';
    const menu = game.document.querySelector<HTMLElement>('.menuBtn')!;
    menu.addEventListener('keydown', event => { if (event.key === 'Enter') menu.click(); });
    menu.dispatchEvent(new game.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush();
    assert.equal(context.sources.length, controls.length + 2, 'keyboard-triggered click receives one sound');
    assert.equal(context.buffers.length, 1, 'repeated clicks reuse the synthesized buffer');
    for (const source of context.sources) {
      assert.equal(source.starts, 1);
      assert.equal(source.output, context.destination);
      assert.equal(source.buffer, context.buffers[0]);
    }
    assert.equal(game.requests, 0);
    assert.equal(game.window.localStorage.getItem('district17-survival-state-v1'), '{"stores":{"wood":42}}');
  } finally { await game.close(); }
});

test('capture records a valid click before cooldown disables the button and propagation stops', async () => {
  const game = host();
  try {
    game.document.body.innerHTML = '<div class="button"><span>点火</span></div>';
    const button = game.document.querySelector<HTMLElement>('.button')!;
    let actions = 0;
    button.addEventListener('click', event => { actions++; button.classList.add('disabled'); event.stopPropagation(); });
    game.click('span');
    await flush();
    assert.equal(actions, 1);
    assert.equal(game.contexts[0].sources.length, 1);
    game.click('span');
    await flush();
    assert.equal(actions, 2, 'audio does not intercept game handlers');
    const [accepted, rejected] = game.contexts[0].sources;
    assert.ok(rejected, 'a second click during cooldown receives feedback');
    assert.notEqual(rejected.buffer, accepted.buffer);
  } finally { await game.close(); }
});

test('Vue-style proxies into real jQuery play once without cooldown, and direct native clicks remain audible', async () => {
  const game = host();
  try {
    game.window.eval(readFileSync(new URL('../public/survival/lib/jquery.min.js', import.meta.url), 'utf8'));
    const jquery = (game.window as unknown as { jQuery: JQueryStatic }).jQuery;
    game.document.body.innerHTML = '<button id="proxy">搜集</button><div id="native" class="button">搜集</div>';
    const native = game.document.getElementById('native')!;
    let actions = 0;
    jquery(native).on('click', () => actions++);
    game.document.getElementById('proxy')!.addEventListener('click', () => jquery(native).trigger('click'));
    game.click('#proxy'); await flush();
    const context = game.contexts[0];
    assert.equal(actions, 1, 'audio never repeats the proxied game action');
    assert.equal(context.sources.length, 1, 'the jQuery proxy click does not add a second sound');
    native.click(); await flush();
    assert.equal(actions, 2);
    assert.equal(context.sources.length, 2, 'a direct native control click still plays');
  } finally { await game.close(); }
});

test('hidden, inert, closed-dialog and non-button targets do not initialize audio', async () => {
  const game = host();
  try {
    const fragments = [
      '<button disabled><span id="target"></span></button>',
      '<div hidden><div class="button disabled" id="target"></div></div>',
      '<div hidden><button id="target"></button></div>',
      '<div inert><button id="target"></button></div>',
      '<div aria-hidden="true"><button id="target"></button></div>',
      '<dialog><button id="target"></button></dialog>',
      '<div id="target">场景背景</div>', '<input id="target" type="text">', '<input id="target" type="range">',
    ];
    for (const html of fragments) { game.document.body.innerHTML = html; game.click('#target'); }
    await flush();
    assert.equal(game.contexts.length, 0);
    game.document.body.innerHTML = '<dialog open><button id="target"></button></dialog>';
    game.click('#target'); await flush();
    assert.equal(game.contexts[0].sources.length, 1, 'open modal controls remain audible');
  } finally { await game.close(); }
});

test('disabled HTML controls give pointer feedback without executing, and cancelled presses stay silent', async () => {
  const game = host();
  try {
    game.document.body.innerHTML = '<button id="disabled" disabled><span>点火</span></button><button id="ready">搜集</button><div class="button" aria-disabled="true" id="blocked"></div>';
    const button = game.document.getElementById('disabled')!;
    const pointer = (type: string, target = button.firstElementChild!) => target.dispatchEvent(
      new game.window.PointerEvent(type, { bubbles: true, pointerId: 1, button: 0 }));
    let actions = 0;
    button.addEventListener('click', () => actions++);
    pointer('pointerdown'); pointer('pointercancel'); pointer('pointerup');
    pointer('pointerdown'); pointer('pointerup', game.document.getElementById('ready')!);
    await flush();
    assert.equal(game.contexts.length, 0);

    pointer('pointerdown'); pointer('pointerup'); button.click();
    game.click('#blocked'); game.click('#ready');
    await flush();
    assert.equal(actions, 0);
    const [disabled, blocked, accepted] = game.contexts[0].sources;
    assert.equal(game.contexts[0].sources.length, 3);
    assert.equal(disabled.buffer, blocked.buffer);
    assert.notEqual(disabled.buffer, accepted.buffer);
  } finally { await game.close(); }
});

test('native material and temperature failures play only the rejection sound, including through a quick-action proxy', async () => {
  const game = host();
  game.window.eval(readFileSync(new URL('../public/survival/lib/jquery.min.js', import.meta.url), 'utf8'));
  const jquery = (game.window as unknown as { jQuery: JQueryStatic }).jQuery;
  const core = initializeNativeCore({ jquery, window: game.window as unknown as Window, document: game.document });
  try {
    game.document.body.innerHTML = '<button id="proxy">添火</button>';
    const stores = { wood: 99 };
    const temperature = { value: 3 };
    const buildings = { hut: 0 };
    core.replaceState({ stores, game: { buildings, temperature, fire: { value: 4 } } });
    const hut = new core.Button.Button({ id: 'hut', click: core.Room.build }).attr('buildThing', 'hut').appendTo(game.document.body);
    const stoke = new core.Button.Button({ id: 'stokeButton', click: core.Room.stokeFire }).appendTo(game.document.body);
    game.document.getElementById('proxy')!.addEventListener('click', event =>
      dispatchNative(stoke[0], core, jquery, () => {}, event));

    game.click('#hut');
    assert.equal(stores.wood, 99);
    stores.wood = 200;
    temperature.value = 1;
    game.click('#hut');
    assert.equal(buildings.hut, 0);
    temperature.value = 3;
    hut[0].click();
    assert.equal(buildings.hut, 1);
    assert.equal(stores.wood, 100);
    stores.wood = 0;
    game.click('#proxy');
    await flush();
    const context = game.contexts[0];
    assert.equal(context.sources.length, 4);
    const [shortage, cold, accepted, proxy] = context.sources;
    assert.equal(shortage.buffer, cold.buffer);
    assert.equal(shortage.buffer, proxy.buffer);
    assert.notEqual(shortage.buffer, accepted.buffer);
    const samples = context.buffers[0].getChannelData(0);
    assert.ok(samples.subarray(0, 3000).some(sample => Math.abs(sample) > 0.1));
    assert.ok(samples.subarray(3500).some(sample => Math.abs(sample) > 0.1), 'the rejection cue has a second pulse');
  } finally { core.dispose(); await game.close(); }
});

test('affinity gains play a single rising chord when game sound is enabled', async () => {
  const enabled = ref(true);
  const game = host({ enabled: () => enabled.value });
  try {
    game.document.body.innerHTML = '<button id="choice"></button><button id="other"></button>';
    game.document.getElementById('choice')!.addEventListener('click', event => {
      recordButtonResult(event, 'affinity-gained');
    });
    game.click('#other'); await flush();
    game.click('#choice'); await flush();
    const context = game.contexts[0];
    assert.equal(context.sources.length, 2, 'the chime takes the place of the click sound');
    assert.notEqual(context.sources[0].buffer, context.sources[1].buffer);
    const samples = context.buffers[1].getChannelData(0);
    const amplitude = (frequency: number, start: number, end: number) => {
      const first = Math.round(start * context.sampleRate), last = Math.round(end * context.sampleRate);
      let sine = 0, cosine = 0;
      for (let i = first; i < last; i++) {
        const phase = 2 * Math.PI * frequency * i / context.sampleRate;
        sine += samples[i] * Math.sin(phase);
        cosine += samples[i] * Math.cos(phase);
      }
      return 2 * Math.hypot(sine, cosine) / (last - first);
    };
    assert.ok(amplitude(369.99, .02, .09) > .08, 'F-sharp4 opens the cue');
    assert.ok(amplitude(466.16, .06, .12) < .02, 'A-sharp waits for the second beat');
    assert.ok(amplitude(466.16, .15, .22) > .07, 'A-sharp4 enters second');
    assert.ok(amplitude(554.37, .17, .23) < .02, 'C-sharp waits for the third beat');
    assert.ok(amplitude(554.37, .26, .33) > .08, 'C-sharp5 enters third');
    assert.ok(amplitude(739.99, .35, .42) < .02, 'the third beat has extra space');
    assert.ok(amplitude(739.99, .45, .52) > .08, 'F-sharp5 closes the ascent');
    for (const frequency of [369.99, 466.16, 554.37, 739.99]) {
      assert.ok(amplitude(frequency, .50, .57) > .007, 'all four notes ring together');
    }
    assert.ok(amplitude(739.99, .83, .91) > .012, 'the last note continues into the tail');
    assert.ok(amplitude(739.99, 1.21, 1.29) < .004, 'the tail fades toward silence');
    assert.ok(Math.abs(samples.at(-1)!) < 1e-8);

    enabled.value = false;
    game.click('#choice'); await flush();
    assert.equal(context.sources.length, 2);
  } finally { await game.close(); }
});

test('asynchronous actions wait for their own result and muting cancels pending feedback', async () => {
  const enabled = ref(true);
  const game = host({ enabled: () => enabled.value });
  try {
    game.document.body.innerHTML = '<button>交谈</button>';
    let settle!: (accepted: boolean) => void;
    game.document.querySelector('button')!.addEventListener('click', event => {
      recordButtonResult(event, new Promise<boolean>(resolve => { settle = resolve; }));
      event.stopPropagation();
    });
    game.click('button'); await flush();
    const context = game.contexts[0];
    assert.equal(context.sources.length, 0);
    settle(false); await flush();
    assert.equal(context.sources.length, 1);
    assert.ok(context.buffers[0].getChannelData(0).length > 0.1 * context.sampleRate);

    game.click('button'); await flush();
    enabled.value = false;
    enabled.value = true;
    settle(false); await flush();
    assert.equal(context.sources.length, 1);
  } finally { await game.close(); }
});

test('suspended audio resumes before playback, rejected resume is harmless and a later click retries', async () => {
  const game = host({ suspended: true, resumeFailures: 1 });
  try {
    game.document.body.innerHTML = '<button>继续</button>';
    let actions = 0;
    game.document.querySelector('button')!.addEventListener('click', () => actions++);
    assert.doesNotThrow(() => game.click('button'));
    await flush();
    const context = game.contexts[0];
    assert.equal(actions, 1);
    assert.equal(context.sources.length, 0);
    game.deferResume(); game.click('button');
    assert.equal(context.sources.length, 0, 'playback waits for resume');
    game.finishResume(); await flush();
    assert.equal(actions, 2);
    assert.equal(context.resumes, 2);
    assert.equal(context.sources.length, 1);
  } finally { await game.close(); }
});

test('unsupported audio and temporary constructor failure preserve button actions', async () => {
  for (const options of [{ unsupported: true }, { constructorFailures: 1 }, { prefixed: true }]) {
    const game = host(options);
    try {
      game.document.body.innerHTML = '<button>保存</button>';
      let actions = 0;
      game.document.querySelector('button')!.addEventListener('click', () => actions++);
      assert.doesNotThrow(() => game.click('button')); await flush();
      assert.doesNotThrow(() => game.click('button')); await flush();
      assert.equal(actions, 2);
      if (options.unsupported) assert.equal(game.contexts.length, 0);
      else {
        assert.equal(game.contexts.length, 1);
        assert.equal(game.contexts[0].sources.length, options.constructorFailures ? 1 : 2);
      }
    } finally { await game.close(); }
  }
});

test('ended sources disconnect and disposal stops active audio, closes once and removes the listener', async () => {
  const game = host();
  try {
    game.document.body.innerHTML = '<button>继续</button>';
    game.click('button'); game.click('button'); await flush();
    const context = game.contexts[0];
    const [ended, active] = context.sources;
    ended.finish();
    assert.equal(ended.disconnects, 1);
    game.dispose(); game.dispose(); await flush();
    assert.equal(ended.stops, 0, 'completed audio is no longer retained');
    assert.equal(active.stops, 1);
    assert.equal(active.disconnects, 1);
    assert.equal(context.closes, 1);
    game.click('button'); await flush();
    assert.equal(context.sources.length, 2);
  } finally { await game.close(); }
});

test('disposal while resume is pending cannot play audio after the host is gone', async () => {
  const game = host({ suspended: true });
  try {
    game.document.body.innerHTML = '<button>继续</button>';
    game.deferResume(); game.click('button');
    const context = game.contexts[0];
    game.dispose(); game.finishResume(); await flush();
    assert.equal(context.sources.length, 0);
    assert.equal(context.closes, 1);
  } finally { await game.close(); }
});
