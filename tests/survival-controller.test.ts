import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { isReactive, nextTick } from 'vue';
import { createSurvivalController } from '../src/survival/controller';
import { gameApi } from '../src/game/api';
import { districtState } from '../src/survival/domain/interactions';
import { reconcileSociety } from '../src/survival/domain/society';
import { dispatchNative } from '../src/survival/native-controls';
import { initializeNativeCore, LANGUAGE_STORAGE_KEY, type Locale } from '@district17/survival-engine';
import type { NativeRuntime, NativeLocation, NativeState, EventDefinition } from '@district17/survival-engine';

const root = new URL('../', import.meta.url);
// Route the Axios transport through this suite's existing controlled HTTP fixtures.
const originalAdapter = gameApi.defaults.adapter;
test.before(() => {
  gameApi.defaults.adapter = async config => {
    const response = await fetch(gameApi.getUri(config), {
      method: config.method?.toUpperCase(), signal: config.signal as AbortSignal,
      headers: config.headers.toJSON(true) as Record<string, string>, body: config.data,
    });
    return {data: await response.text(), status: response.status, statusText: response.statusText, headers: {}, config};
  };
});
test.after(() => { gameApi.defaults.adapter = originalAdapter; });
const read = (file: string) => readFileSync(new URL(file, root), 'utf8');
const unused = (): never => { throw new Error('This contract fixture must not simulate the full native engine'); };

function initialState(): NativeState {
  const map = Array.from({ length: 61 }, () => Array<string>(61).fill(';'));
  const mask = Array.from({ length: 61 }, () => Array<boolean>(61).fill(false));
  map[30][30] = 'A'; mask[30][30] = true; map[32][30] = 'H';
  const state: NativeState = {
    version: 1.3, stores: { wood: 20, meat: 3, 'cured meat': 4, bait: 1 },
    game: { population: 1, fire: { value: 3 }, builder: { level: 4 }, buildings: { hut: 1 }, world: { map, mask } },
    cooldown: {}, district17: { introduced: true },
  };
  reconcileSociety(state, 1, 123);
  return state;
}

function fixture({ jevAvailable = true, savedJevKey, reload, locale, pendingCasualties }: {
  jevAvailable?: boolean; savedJevKey?: string; reload?: () => void; locale?: Locale; pendingCasualties?: () => number;
} = {}) {
  const window = new Window({
    url: 'http://localhost:5173/',
    settings: {
      enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true,
      disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true,
    },
  });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<details id="native-workspace"></details><div id="native-controls"></div><div id="buildBtns"><div class="button"></div></div>';
  const context = window as unknown as Context;
  runInContext(read('public/survival/lib/jquery.min.js'), context, { timeout: 5_000 });
  const jquery = runInContext('jQuery', context) as JQueryStatic;
  let current = initialState();
  const native = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc });
  const { Button } = native;
  native.replaceState(current);
  let activeEvent: EventDefinition | false = false;
  let now = 0;
  const saves: string[] = [], notifications: string[] = [], updates: string[] = [];
  const calls = { fire: 0, light: 0, gather: 0, traps: 0, travel: [] as NativeLocation[] };
  let onTravel: (() => void) | undefined;
  const location = (name: string): NativeLocation => ({ name, tab: jquery('<div>'), panel: jquery('<div>'), init: unused });
  const room = { ...location('room'), _STOKE_COOLDOWN: 10, Craftables: native.Room.Craftables, lightFire: unused, stokeFire: unused, coolFire: unused,
    adjustTemp: unused, updateBuilderState: unused, buy: unused, build: unused };
  const outside = { ...location('outside'), _HUT_ROOM: 4, _INCOME: native.Outside._INCOME, gatherWood: unused, checkTraps: unused, increasePopulation: unused,
    getMaxPopulation: unused, updateWorkersView: unused, increaseWorker: unused, decreaseWorker: unused };
  const world = { ...location('world'), RADIUS: 30, TILE: {}, health: 10, water: 10, curPos: [30, 30] as [number, number],
    state: null, getMaxHealth: unused, getDistance: unused, setHp: unused, setWater: unused,
    getSupplyStepInterval: unused, useSupplies: unused,
    goHome: unused, die: unused, move: unused, mapSearch: unused, lightMap: unused };
  const path = { ...location('path'), getCapacity: unused, getFreeSpace: unused, getWeight: unused, embark: unused, openPath: unused };
  const ship = { ...location('ship'), reinforceHull: unused, upgradeEngine: unused };
  const space = { ...location('space'), showExpansionEnding: unused };
  const fabricator = { ...location('fabricator'), fabricate: unused };
  const parts = (key: string) => key.replace(/\["([^"]+)"\]/g, '.$1').split('.');
  const get = (key: string, zero = false): unknown => {
    let value: unknown = current;
    for (const part of parts(key)) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
    return value === undefined && zero ? 0 : value;
  };
  const set = (key: string, value: unknown): void => {
    const keys = parts(key), last = keys.pop()!;
    let node: Record<string, unknown> = current;
    for (const part of keys) {
      if (!node[part] || typeof node[part] !== 'object') node[part] = {};
      node = node[part] as Record<string, unknown>;
    }
    node[last] = value;
  };
  const core: NativeRuntime = {
    Room: room, Outside: outside, World: world, Path: path, Ship: ship, Space: space, Fabricator: fabricator, Button,
    Engine: {
      VERSION: 1.3, MAX_STORE: 99999999999999, SAVE_DISPLAY: 30000, GAME_OVER: false, options: {}, activeModule: room, keyLock: false,
      init: unused, loadGame: unused, deleteSave: unused, import64: unused, export64: unused, generateExport64: unused,
      saveGame() { const saved = JSON.stringify(current); saves.push(saved); window.localStorage.setItem('district17-survival-state-v1', saved); },
      travelTo(module) { calls.travel.push(module); core.Engine.activeModule = module; onTravel?.(); },
      setTimeout(callback, delay) { return window.setTimeout(callback, delay); },
      setInterval(callback, delay) { return window.setInterval(callback, delay); },
      keyDown: unused, keyUp: unused, log() {}, event() {}, isMobile: () => false, updateSlider() {}, updateOuterSlider() {},
    },
    Events: {
      Global: [], Room: [], Outside: [], Encounters: [], Marketing: [], Setpieces: {}, Executioner: {}, BLINK_INTERVAL: false,
      init: unused, activeEvent: () => activeEvent, startEvent(event) { activeEvent = event; }, endEvent() { activeEvent = false; },
      loadScene: unused, doHeal: unused,
    },
    Notifications: { notify(_module, message) { notifications.push(message); }, clearHidden() {} },
    $SM: {
      init: unused, get, set, setM: unused, add: unused, addM: unused,
      remove(key) { const keys = parts(key), last = keys.pop()!; const parent = keys.length ? get(keys.join('.')) : current; if (parent && typeof parent === 'object') delete (parent as Record<string, unknown>)[last]; },
      fireUpdate(key) { updates.push(key); }, collectIncome: unused, updateOldState: unused,
    },
    AudioEngine: { init() {}, isAudioContextRunning: () => true, tryResumingAudioContext() {}, setMasterVolume() {}, loadAudioFile() {} },
    get State() { return current; },
    get productionShortages() { return native.productionShortages; },
    replaceState(state) { current = state; native.replaceState(state); },
    translate(text) { return ({ wood: '废木材', bait: '诱饵' } as Record<string, string>)[text] || text; },
    dispose() {},
  };
  // Only CSS interpolation is adapted for the layout-free DOM. Native Button cooldown,
  // metadata, intervals and handlers are the actual retained implementation.
  jquery.fn.animate = function(properties: object, duration: unknown, easing: unknown, complete: unknown) {
    const options = duration && typeof duration === 'object'
      ? duration as { duration?: number; complete?: () => void }
      : { duration: Number(duration) || 0, complete: typeof easing === 'function' ? easing : complete };
    const collection = this;
    const finish = () => {
      collection.css(properties);
      const callback = options.complete;
      if (typeof callback === 'function') collection.each(function() { callback.call(this); });
    };
    window.setTimeout(finish, options.duration || 0);
    return collection;
  } as JQuery<HTMLElement>['animate'];
  const controls = jquery('#native-controls');
  // Handlers are explicit contract fixtures; no room/population/exploration rules are duplicated here.
  new Button.Button({ id: 'stokeButton', text: '添柴', cost: { wood: 1 }, cooldown: 10, click() { calls.fire++; current.stores!.wood--; } }).appendTo(controls);
  new Button.Button({ id: 'lightButton', text: '点火', cost: { wood: 5 }, cooldown: 10, click() { calls.light++; current.stores!.wood -= 5; } }).hide().appendTo(controls);
  new Button.Button({ id: 'gatherButton', text: '搜集', cooldown: 10, click() { calls.gather++; } }).appendTo(controls);
  new Button.Button({ id: 'trapsButton', text: '陷阱', cooldown: 10, cost: { bait: 1 }, click() { calls.traps++; } }).appendTo(controls);
  if (savedJevKey) window.localStorage.setItem('district17-jev-key-v1', savedJevKey);
  if (locale) window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  const controller = createSurvivalController({ document: doc, clock: () => now, autoTick: false, jevAvailable, reload });
  controller.connect(core, jquery, pendingCasualties);
  const resident = () => {
    const found = controller.snapshot().roster?.[0];
    assert.ok(found);
    return found;
  };
  return {
    window, doc, jquery, core, controller, calls, saves, updates, notifications, resident,
    tick(milliseconds = 1000) { now += milliseconds; controller.synchronize(); },
    setTravelHook(callback?: () => void) { onTravel = callback; },
    async dispose() { controller.dispose(); native.dispose(); await window.happyDOM.abort(); window.close(); },
  };
}

test('story reminders receive a new UI run identity only when the native save object is replaced', async () => {
  const f = fixture();
  try {
    const run = f.controller.state.storyRun;
    assert.ok(run > 0);
    f.tick(0); f.tick(0);
    assert.equal(f.controller.state.storyRun, run);
    assert.equal(Object.hasOwn(f.core.State, 'storyRun'), false);
    f.core.replaceState(structuredClone(f.core.State)); f.tick(0);
    assert.equal(f.controller.state.storyRun, run + 1);
    assert.equal(Object.hasOwn(f.core.State, 'storyRun'), false, 'story UI identity cannot alter the save schema');
  } finally { await f.dispose(); }
});

test('departure music follows actual Space entry, not ship preparation or the launch confirmation', async () => {
  const f = fixture();
  try {
    f.core.Engine.activeModule = f.core.Ship;
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'gameplay');
    assert.equal(f.controller.state.departurePhase, 'idle');
    f.core.Events.startEvent({ title: '准备离开？', scenes: {} });
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'gameplay', 'the warning dialog is not takeoff');
    f.core.Events.endEvent();
    f.controller.setDeparturePhase('flying');
    assert.equal(f.controller.state.departurePhase, 'flying');
    assert.equal(f.controller.state.musicCue, 'gameplay', 'onArrival can run while Ship is still active');
    f.core.Engine.activeModule = f.core.Space;
    f.core.Space.done = false;
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'departure');
    f.core.Space.done = true;
    f.core.Engine.activeModule = f.core.Ship;
    f.controller.setDeparturePhase('idle');
    assert.equal(f.controller.state.musicCue, 'gameplay', 'a crash returns to the ordinary game music');
    assert.equal(f.controller.state.departurePhase, 'idle');
  } finally { await f.dispose(); }
});

test('cruise and native victory keep departure music until the adapter requests finishing', async () => {
  const f = fixture();
  try {
    const progress = JSON.stringify(f.core.State), saves = f.saves.length;
    f.core.Engine.activeModule = f.core.Space;
    f.controller.setDeparturePhase('flying');
    f.core.Space.done = true;
    f.controller.setDeparturePhase('cruising');
    assert.equal(f.controller.state.saveAvailable, false);
    assert.equal(f.controller.state.musicCue, 'departure', 'cruise is independent of save availability');
    f.core.Engine.GAME_OVER = true;
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'departure', 'native ending text must not cut off the departure track');
    f.controller.setDeparturePhase('finishing');
    assert.equal(f.controller.state.musicCue, 'silent');
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'silent', 'periodic synchronization cannot restart a finishing track');
    assert.equal(JSON.stringify(f.core.State), progress);
    assert.equal(f.saves.length, saves, 'playback phase changes never save game progress');
    assert.equal(Object.hasOwn(f.core.State, 'musicCue'), false);
    assert.equal(Object.hasOwn(f.core.State, 'departurePhase'), false);
    f.core.replaceState(initialState());
    f.tick(0);
    assert.equal(f.controller.state.departurePhase, 'finishing', 'native end-game save cleanup keeps the terminal playback phase');
    assert.equal(f.controller.state.musicCue, 'silent');
  } finally { await f.dispose(); }
});

test('a restored Space module gets the departure cue and preserves an adapter phase supplied before connection', async () => {
  const f = fixture();
  f.controller.dispose();
  const controller = createSurvivalController({ document: f.doc, clock: () => 0, autoTick: false });
  try {
    assert.equal(controller.state.musicCue, 'silent');
    assert.equal(controller.state.departurePhase, 'idle');
    controller.requestSoundChoice();
    controller.setDeparturePhase('cruising');
    assert.equal(controller.state.musicCue, 'silent', 'an unconnected controller cannot start a track');
    const restored = initialState();
    restored.district17 = { elapsed: 901.25 };
    f.core.replaceState(restored);
    const progress = JSON.stringify(restored);
    f.core.Engine.activeModule = f.core.Space;
    f.core.Space.done = true;
    controller.connect(f.core, f.jquery);
    assert.equal(controller.state.musicCue, 'departure');
    assert.equal(controller.state.departurePhase, 'cruising');
    assert.equal(controller.state.dialog, 'sound', 'restoring cruise still offers an unanswered sound choice');
    for (let index = 0; index < 5; index++) {
      const view = controller.snapshot();
      assert.equal(view.elapsed, 901.25);
      assert.equal(view.day, 4);
    }
    assert.equal(JSON.stringify(f.core.State), progress, 'restored cruise snapshots never normalize missing district fields');
    controller.dispose();
    assert.equal(controller.state.musicCue, 'silent');
    assert.equal(controller.state.departurePhase, 'idle');
    controller.setDeparturePhase('flying');
    controller.synchronize();
    assert.equal(controller.state.musicCue, 'silent', 'late adapter callbacks cannot restart a disposed player');
    assert.equal(controller.state.departurePhase, 'idle');
  } finally { controller.dispose(); await f.dispose(); }
});

test('cruise freezes district progress and saves while instruments update, without catching up afterward', async () => {
  const f = fixture();
  try {
    f.core.Engine.saveGame();
    const progress = JSON.stringify(f.core.State);
    const saved = f.window.localStorage.getItem('district17-survival-state-v1');
    const elapsed = districtState(f.core.State).elapsed, saves = f.saves.length;
    f.core.Engine.activeModule = f.core.Space;
    f.core.Space.done = true;
    f.controller.setDeparturePhase('cruising');
    for (let index = 0; index < 8; index++) {
      f.tick(2_000);
      assert.equal(f.controller.snapshot().elapsed, elapsed);
    }
    assert.equal(JSON.stringify(f.core.State), progress, 'waiting for music never settles district time or resident changes');
    assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), saved);
    assert.equal(f.saves.length, saves);
    f.core.State.game!.temperature = { value: 2 };
    f.core.State.game!.fire!.value = 4;
    f.tick(1_000);
    assert.deepEqual(f.controller.state.temperature, { level: 2, label: '很宜人' });
    assert.deepEqual(f.controller.state.fire, { level: 4, label: '熊熊燃烧' });
    assert.equal(districtState(f.core.State).elapsed, elapsed);
    f.core.Engine.activeModule = f.core.Ship;
    f.controller.setDeparturePhase('idle');
    f.tick(750);
    assert.equal(districtState(f.core.State).elapsed, elapsed + .75, 'only time after cruise contributes to district progress');
  } finally { await f.dispose(); }
});

test('finishing in Space never recreates district fields or a save after native state cleanup', async () => {
  const f = fixture();
  try {
    f.core.Engine.activeModule = f.core.Space;
    f.core.Space.done = true;
    f.core.Engine.GAME_OVER = true;
    f.controller.setDeparturePhase('finishing');
    f.core.replaceState({});
    f.window.localStorage.removeItem('district17-survival-state-v1');
    const saves = f.saves.length;
    for (let index = 0; index < 5; index++) {
      f.tick(1_000);
      const view = f.controller.snapshot();
      assert.equal(view.elapsed, 0);
      assert.equal(view.day, 1);
    }
    assert.deepEqual(f.core.State, {});
    assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), null);
    assert.equal(f.saves.length, saves);
    assert.equal(f.controller.state.departurePhase, 'finishing');
    assert.equal(f.controller.state.musicCue, 'silent');
    assert.deepEqual(f.controller.state.temperature, { level: null, label: '等待读数' });
    assert.deepEqual(f.controller.state.fire, { level: null, label: '等待读数' });
  } finally { await f.dispose(); }
});

test('replacing a run outside Space clears its departure phase and ordinary game over stays silent', async () => {
  const f = fixture();
  try {
    f.core.Engine.activeModule = f.core.Space;
    f.controller.setDeparturePhase('finishing');
    f.core.Engine.activeModule = f.core.Ship;
    f.core.replaceState(initialState());
    f.tick(0);
    assert.equal(f.controller.state.departurePhase, 'idle');
    assert.equal(f.controller.state.musicCue, 'gameplay');
    f.core.Engine.GAME_OVER = true;
    f.tick(0);
    assert.equal(f.controller.state.musicCue, 'silent');
    f.controller.setDeparturePhase('flying');
    assert.equal(f.controller.state.musicCue, 'silent', 'phase alone cannot start departure music outside Space');
  } finally { await f.dispose(); }
});

test('startup sound choice waits for connection, preserves progress and restores the previous keyboard lock', async () => {
  for (const keyLock of [false, true]) {
    const f = fixture();
    f.controller.dispose();
    const controller = createSurvivalController({ document: f.doc, clock: () => 0, autoTick: false });
    try {
      assert.equal(controller.state.sound.enabled, false);
      assert.equal(controller.state.sound.promptPending, true);
      controller.requestSoundChoice();
      assert.equal(controller.state.dialog, null, 'the request can precede native initialization');
      f.core.Engine.keyLock = keyLock;
      controller.connect(f.core, f.jquery);
      assert.equal(controller.state.dialog, 'sound');
      assert.equal(f.core.Engine.keyLock, true);
      const progress = structuredClone(f.core.State), stores = f.core.State.stores;
      const saves = f.saves.length, savedGame = f.window.localStorage.getItem('district17-survival-state-v1');
      controller.setSoundEnabled(true);
      assert.equal(controller.state.sound.enabled, true);
      assert.equal(controller.state.sound.promptPending, false);
      assert.equal(controller.state.dialog, null);
      assert.equal(f.core.Engine.keyLock, keyLock);
      assert.equal(f.window.localStorage.getItem('district17-sound-enabled-v1'), 'true');
      assert.deepEqual(f.core.State, progress, 'sound choices never change native game progress');
      assert.equal(f.core.State.stores, stores);
      assert.equal(f.saves.length, saves, 'sound choices do not trigger a game save');
      assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), savedGame);
      controller.requestSoundChoice();
      assert.equal(controller.state.dialog, null, 'the answered prompt does not reappear');
    } finally { controller.dispose(); await f.dispose(); }
  }
});

test('closing the initial sound choice defaults to remembered silence and settings can enable it later', async () => {
  const f = fixture();
  try {
    assert.equal(f.controller.state.dialog, null, 'constructing a controller alone does not request onboarding');
    const progress = structuredClone(f.core.State), savedGame = f.window.localStorage.getItem('district17-survival-state-v1');
    f.controller.requestSoundChoice();
    assert.equal(f.controller.state.dialog, 'sound');
    f.controller.closeDialog('sound');
    assert.equal(f.controller.state.sound.enabled, false);
    assert.equal(f.controller.state.sound.promptPending, false);
    assert.equal(f.core.Engine.keyLock, false);
    assert.equal(f.window.localStorage.getItem('district17-sound-enabled-v1'), 'false');
    f.controller.requestSoundChoice(); f.tick(120);
    assert.equal(f.controller.state.dialog, null);
    for (const enabled of [false, true]) {
      f.controller.setSoundEnabled(enabled);
      const restored = createSurvivalController({ document: f.doc, clock: () => 0, autoTick: false });
      try {
        assert.equal(restored.state.sound.enabled, enabled);
        assert.equal(restored.state.sound.promptPending, false);
        restored.requestSoundChoice(); restored.connect(f.core, f.jquery);
        assert.equal(restored.state.dialog, null, 'both saved choices skip the initial prompt');
        assert.equal(f.core.Engine.keyLock, false);
      } finally { restored.dispose(); }
    }
    assert.deepEqual(f.core.State, progress);
    assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), savedGame);
  } finally { await f.dispose(); }
});

test('the initial sound choice waits until a native event or another dialog has finished', async () => {
  for (const interruption of ['event', 'dialog']) {
    const f = fixture();
    try {
      if (interruption === 'event') {
        f.core.Events.startEvent({ title: 'ongoing encounter', scenes: {} });
        f.core.Engine.keyLock = true;
      } else f.controller.openDialog('key');
      f.controller.requestSoundChoice(); f.tick(120);
      assert.equal(f.controller.state.dialog, interruption === 'event' ? null : 'key');
      assert.equal(f.controller.state.sound.promptPending, true);
      assert.equal(f.window.localStorage.getItem('district17-sound-enabled-v1'), null);
      if (interruption === 'event') {
        f.core.Events.endEvent(); f.core.Engine.keyLock = false;
      } else f.controller.closeDialog('key');
      f.tick(120);
      assert.equal(f.controller.state.dialog, 'sound');
      assert.equal(f.core.Engine.keyLock, true);
      f.controller.setSoundEnabled(false);
      assert.equal(f.controller.state.dialog, null);
      assert.equal(f.core.Engine.keyLock, false);
    } finally { await f.dispose(); }
  }
});

test('sound preference storage failures still allow a choice for the current session', async () => {
  const f = fixture();
  f.controller.dispose();
  const storage = f.window.localStorage;
  const getItem = storage.getItem.bind(storage), setItem = storage.setItem.bind(storage);
  Object.defineProperty(storage, 'getItem', { configurable: true, value(key: string) {
    if (key === 'district17-sound-enabled-v1') throw Error('Storage read denied');
    return getItem(key);
  } });
  Object.defineProperty(storage, 'setItem', { configurable: true, value(key: string, value: string) {
    if (key === 'district17-sound-enabled-v1') throw Error('Storage write denied');
    setItem(key, value);
  } });
  const controller = createSurvivalController({ document: f.doc, clock: () => 0, autoTick: false });
  try {
    assert.equal(controller.state.sound.enabled, false);
    assert.equal(controller.state.sound.promptPending, true);
    controller.requestSoundChoice(); controller.connect(f.core, f.jquery);
    assert.equal(controller.state.dialog, 'sound');
    const progress = structuredClone(f.core.State), savedGame = getItem('district17-survival-state-v1');
    assert.doesNotThrow(() => controller.setSoundEnabled(true));
    assert.equal(controller.state.sound.enabled, true);
    assert.equal(controller.state.sound.promptPending, false);
    assert.equal(controller.state.dialog, null);
    controller.requestSoundChoice(); controller.synchronize();
    assert.equal(controller.state.dialog, null, 'a storage failure does not repeat onboarding within the session');
    assert.doesNotThrow(() => controller.setSoundEnabled(false));
    assert.equal(controller.state.sound.enabled, false);
    assert.deepEqual(f.core.State, progress);
    assert.equal(getItem('district17-survival-state-v1'), savedGame);
    assert.equal(getItem('district17-sound-enabled-v1'), null);
  } finally { controller.dispose(); await f.dispose(); }
});

test('controller dispatches the real native Button once, with native payment/cooldown and reactive readout', async () => {
  const f = fixture();
  try {
    assert.equal(isReactive(f.controller.state), true);
    assert.equal(f.controller.state.actions.fire.disabled, false);
    f.controller.performAction('fire');
    assert.equal(f.calls.fire, 1);
    assert.equal(f.core.State.stores!.wood, 19, 'controller must not debit in addition to the handler');
    assert.equal(f.controller.state.actions.fire.cooling, true);
    assert.equal(f.controller.state.actions.fire.disabled, true);
    f.controller.performAction('fire');
    assert.equal(f.calls.fire, 1);
    const cooldown = f.doc.querySelector<HTMLElement>('#stokeButton .cooldown')!;
    cooldown.style.width = '60%'; f.tick(120);
    assert.equal(f.controller.state.actions.fire.progress, 0.6);
    assert.equal(f.controller.state.supplies.find(supply => supply.key === 'wood')?.quantity, '19');
    assert.equal(f.controller.snapshot().fire, 3, 'the controller must not own the fire simulation');
    assert.deepEqual(f.controller.state.fire, { level: 3, label: '燃烧着' });
    f.core.$SM.set('game.fire.value', 4);
    f.core.$SM.set('game.temperature.value', 0);
    f.tick(120);
    assert.deepEqual(f.controller.state.fire, { level: 4, label: '熊熊燃烧' });
    assert.equal(f.controller.state.temperature.level, 0);
  } finally { await f.dispose(); }
});

test('first-fire signals are retained for late renderers, never saved and never replayed by adding fuel or loading progress', async () => {
  const f = fixture();
  const fresh = (): NativeState => ({ game: { fire: { value: 0 }, builder: { level: -1 } }, stores: {} });
  try {
    assert.equal(f.controller.snapshot().ignition, 0);
    f.core.replaceState(fresh()); f.tick();
    f.core.State.game!.fire!.value = 3;
    f.core.State.game!.builder!.level = 0;
    f.tick();
    assert.equal(f.controller.snapshot().ignition, 1);
    f.core.State.game!.fire!.value = 4; f.tick();
    assert.equal(f.controller.snapshot().ignition, 1);
    f.core.State.game!.fire!.value = 0; f.tick();
    f.core.State.game!.fire!.value = 3; f.tick();
    assert.equal(f.controller.snapshot().ignition, 1);
    const saved = initialState(); saved.game!.fire!.value = 0;
    f.core.replaceState(saved); f.tick();
    f.core.State.game!.fire!.value = 3; f.tick();
    assert.equal(f.controller.snapshot().ignition, 1, 'a cold progressed save must not be treated as a first fire');
    f.core.replaceState(fresh()); f.tick();
    f.core.State.game!.fire!.value = 3; f.tick();
    assert.equal(f.controller.snapshot().ignition, 2);
    assert.equal(Object.hasOwn(f.core.State, 'ignition'), false);
  } finally { await f.dispose(); }
});

test('supplies follow all saved resources, depleted stocks and save replacement', async () => {
  const f = fixture();
  try {
    f.core.State.stores = { wood: 1782, 'cured meat': 24, bait: 0, iron: 15.8, 'custom material': 4 };
    f.tick();
    assert.deepEqual(f.controller.state.supplies, [
      { key: 'wood', label: '废木材', quantity: '1,782' },
      { key: 'cured meat', label: 'cured meat', quantity: '24' },
      { key: 'bait', label: '诱饵', quantity: '0' },
      { key: 'iron', label: 'iron', quantity: '15' },
      { key: 'custom material', label: 'custom material', quantity: '4' },
    ]);
    f.core.State.stores.steel = 6;
    f.tick();
    assert.equal(f.controller.state.supplies.find(supply => supply.key === 'steel')?.quantity, '6');
    assert.equal(f.core.State.stores.iron, 15.8, 'display formatting must not round the saved stock');
    f.core.replaceState(initialState());
    f.tick();
    assert.equal(f.controller.state.supplies.some(supply => supply.key === 'steel'), false);
    assert.equal(f.controller.state.supplies.some(supply => supply.key === 'custom material'), false);
    assert.equal(f.controller.state.supplies.find(supply => supply.key === 'wood')?.quantity, '20');
    f.core.State.stores = { bait: 0, iron: 2 };
    f.tick();
    assert.deepEqual(f.controller.state.supplies.map(supply => supply.key), ['bait', 'iron']);
  } finally { await f.dispose(); }
});

test('building readout shows native construction limits and follows save replacement without changing progress', async () => {
  const f = fixture();
  try {
    f.core.State.game.buildings = { hut: 3, workshop: 1, trap: 0, 'iron mine': 1 };
    f.tick();
    assert.deepEqual(f.controller.state.buildings.map(({ key, quantity, maximum }) => ({ key, quantity, maximum })), [
      { key: 'hut', quantity: '3', maximum: '20' }, { key: 'workshop', quantity: '1', maximum: '1' },
      { key: 'iron mine', quantity: '1', maximum: undefined },
    ]);
    assert.match(f.controller.state.buildings[0].description, /4名幸存者/);
    assert.equal(f.core.State.game.buildings.hut, 3);
    f.core.replaceState(initialState());
    f.tick();
    assert.deepEqual(f.controller.state.buildings.map(building => building.key), ['hut']);
    assert.equal(f.controller.state.buildings[0].quantity, '1');
    assert.equal(f.controller.state.buildings[0].maximum, '20');
  } finally { await f.dispose(); }
});

test('startup readout distinguishes starter fuel from a depleted wood inventory', async () => {
  const f = fixture();
  try {
    const outsideTab = f.core.Outside.tab;
    f.core.Outside.tab = f.core.Path.tab = f.core.Ship.tab = undefined;
    const stores = f.core.State.stores!;
    delete stores.wood;
    f.tick();
    const ui = f.controller.state;
    assert.equal(ui.supplies.some(supply => supply.key === 'wood'), false);
    assert.equal(ui.actions.fire.state, '炉旁备用柴');
    assert.equal(ui.actions.fire.disabled, false);
    assert.match(ui.status, /点火和添柴使用炉旁备用柴/);
    assert.equal(Object.hasOwn(stores, 'wood'), false);

    stores.wood = 0;
    f.core.Outside.tab = outsideTab;
    f.tick();
    assert.equal(ui.supplies.find(supply => supply.key === 'wood')?.quantity, '0');
    assert.equal(ui.actions.fire.disabled, true);
    assert.equal(ui.actions.fire.state, '物资不足');
    assert.doesNotMatch(ui.status, /炉旁备用柴/);

    stores.wood = 4;
    f.tick();
    assert.equal(ui.supplies.find(supply => supply.key === 'wood')?.quantity, '4');
    assert.equal(ui.actions.fire.state, '废木材 1');
  } finally { await f.dispose(); }
});

test('broadcast follows trade, expedition and launch milestones without waiting for a district sample', async () => {
  const f = fixture({ locale: 'en' });
  try {
    const { core, controller } = f;
    const { Path, World, Ship, Space, Engine } = core;
    const { game, stores } = core.State;
    const pathTab = Path.tab, shipTab = Ship.tab;
    const status = () => { f.tick(0); return controller.state.status; };

    Path.tab = Ship.tab = undefined;
    game!.buildings!['trading post'] = 1;
    assert.match(status(), /Travel advisory.*for a handheld navigator/);
    Path.tab = pathTab;
    assert.match(status(), /Pack at least one portion of rations/);
    Path.outfit = { 'cured meat': 2 };
    assert.match(status(), /Your pack contains rations/);

    Engine.activeModule = World;
    World.state = {};
    assert.match(status(), /follow the handheld navigator toward the crashed shuttle/);
    World.water = 1;
    assert.match(status(), /Field supply alert.*safe route back/);
    World.state.ship = true;
    assert.match(status(), /Breaking update.*Return to camp safely/);

    Ship.tab = shipTab;
    Engine.activeModule = Path; // Safe return closes the workspace in Path.
    assert.match(status(), /Launch on hold.*high-density alloy.*abandoned shaft/);
    controller.setWorkspaceOpen(true);
    assert.match(status(), /Departure advisory/);
    controller.setWorkspaceOpen(false);
    stores!['alien alloy'] = 1;
    assert.match(status(), /Launch advisory.*Reinforce/i);
    game!.spaceShip = { hull: 1 };
    assert.match(status(), /cleared for takeoff/);

    Engine.activeModule = Space;
    const before = JSON.stringify(core.State);
    assert.match(status(), /Flight alert.*Dodge debris/);
    controller.setDeparturePhase('cruising');
    assert.match(status(), /cleared the debris.*Course locked/);
    assert.equal(JSON.stringify(core.State), before);
  } finally { await f.dispose(); }
});

test('camp quick actions keep the selected task, outfit, and native cooldowns', async () => {
  for (const task of ['room', 'outside', 'path'] as const) {
    const f = fixture();
    try {
      f.core.State.outfit = { 'cured meat': 2 };
      f.controller.selectWorkspaceTask(task);
      const active = f.core.Engine.activeModule;
      const travels = f.calls.travel.length;
      for (const action of ['fire', 'gather', 'traps'] as const) {
        assert.equal(f.controller.performAction(action), true, `${task}: ${action} fires`);
        assert.equal(f.calls[action], 1);
        assert.equal(f.controller.state.actions[action].cooling, true);
        assert.equal(f.controller.performAction(action), false, 'native cooldown still gates a repeat');
        assert.equal(f.calls[action], 1);
        assert.equal(f.controller.state.workspaceOpen, true);
        assert.equal(f.controller.state.workspaceModule, task);
        assert.equal(f.core.Engine.activeModule, active);
        assert.equal(f.calls.travel.length, travels);
      }
      assert.equal(f.core.State.stores!.wood, 19);
      assert.deepEqual(f.core.State.outfit, { 'cured meat': 2 });
    } finally { await f.dispose(); }
  }
});

test('dispatch rechecks cost and event/away guards after native travel', async () => {
  const f = fixture();
  try {
    const button = f.doc.getElementById('stokeButton');
    f.core.Engine.activeModule = f.core.Outside;
    f.setTravelHook(() => { f.core.State.stores!.wood = 0; });
    f.controller.performAction('fire');
    assert.equal(f.calls.fire, 0);
    f.core.State.stores!.wood = 20; f.core.Engine.activeModule = f.core.Outside;
    f.setTravelHook(() => { f.core.Events.startEvent({ title: 'unexpected event', scenes: {} }); });
    const dispatched = dispatchNative(button, f.core, f.jquery, () => f.core.Engine.travelTo(f.core.Room));
    assert.equal(dispatched, false, 'an event opened by travel must block the native click');
    assert.equal(f.calls.fire, 0);
  } finally { await f.dispose(); }
});

test('modal lock restores prior lock, blocks background keyboard input and follows active events', async () => {
  const f = fixture();
  try {
    let keys = 0;
    f.doc.body.addEventListener('keydown', () => keys++);
    f.controller.openDialog('display');
    assert.equal(f.core.Engine.keyLock, true);
    f.doc.body.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    assert.equal(keys, 0);
    f.doc.body.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(keys, 1);
    f.controller.openDialog('key');
    assert.equal(f.controller.state.dialog, 'display');
    f.controller.closeDialog('display');
    assert.equal(f.core.Engine.keyLock, false);
    f.core.Engine.keyLock = true;
    f.controller.openDialog('key'); f.controller.closeDialog('key');
    assert.equal(f.core.Engine.keyLock, true, 'an existing native keyboard lock must survive closing the modal');
    f.core.Engine.keyLock = false;
    f.controller.openDialog('display');
    f.core.Events.startEvent({ title: 'native event', scenes: {} }); f.tick();
    assert.equal(f.controller.state.dialog, 'display');
    assert.equal(f.controller.state.eventActive, true);
    assert.equal(f.core.Engine.keyLock, true);
    f.controller.closeDialog('display');
    assert.equal(f.controller.state.dialog, null);
    assert.equal(f.controller.state.eventActive, true, 'closing settings leaves the event pending');
    assert.equal(f.core.Engine.keyLock, true);
    f.controller.selectResident(f.resident());
    assert.equal(f.controller.state.dialog, null);
  } finally { await f.dispose(); }
});

test('manual workspace opening and active expeditions retain all native panels', async () => {
  const f = fixture();
  try {
    assert.equal(f.controller.state.workspaceOpen, false);
    f.controller.performAction('workspace'); await nextTick();
    assert.equal(f.controller.state.workspaceOpen, true);
    f.controller.setWorkspaceOpen(false);
    assert.equal(f.controller.state.workspaceOpen, false);
    for (const module of [f.core.World, f.core.Space]) {
      f.core.Engine.activeModule = module; f.tick(120);
      if (module === f.core.World) {
        const cases = [
          [29, 29, 'northwest'], [31, 29, 'northeast'], [29, 31, 'southwest'], [31, 31, 'southeast'],
          [30, 29, 'northeast'], [29, 30, 'southwest'], [30, 30, 'southeast'],
        ] as const;
        for (const [x, y, quadrant] of cases) {
          f.core.World.curPos = [x, y];
          assert.equal(f.controller.snapshot().worldQuadrant, quadrant);
        }
      } else {
        assert.equal(f.controller.snapshot().worldQuadrant, undefined);
      }
      assert.equal(f.controller.state.workspaceOpen, true, module.name);
      assert.equal(f.controller.state.workspaceStatus, '当前行动进行中');
      assert.equal(f.controller.state.workspaceRequired, true);
      f.controller.setWorkspaceOpen(false);
      assert.equal(f.controller.state.workspaceOpen, true, module.name + ' cannot be hidden mid-action');
    }
    f.core.Engine.activeModule = f.core.Room; f.tick();
    assert.equal(f.controller.state.workspaceRequired, false);
    assert.equal(f.controller.state.workspaceTitle, '建设制作与交易');
    f.controller.setWorkspaceOpen(false); assert.equal(f.controller.state.workspaceOpen, false);
  } finally { await f.dispose(); }
});

test('city events reveal the scene only after the current quadrant has rendered', async () => {
  const f = fixture();
  try {
    const state = f.controller.state;
    const event = { title: 'test', scenes: { start: { text: [] } } };
    f.core.Engine.activeModule = f.core.World;
    f.core.World.curPos = [29, 31];
    f.core.Events.startEvent(event); f.tick();
    assert.equal(state.worldBackdropPending, true);
    f.controller.setRenderedWorldBackdrop('southwest');
    assert.equal(state.worldBackdropPending, false);

    f.core.Events.endEvent(); f.tick();
    assert.equal(state.worldBackdropPending, true, 'the last frame is hidden as soon as the event ends');
    f.core.World.curPos = [31, 31];
    f.core.Events.startEvent(event); f.tick();
    f.controller.setRenderedWorldBackdrop('southwest');
    assert.equal(state.worldBackdropPending, true, 'an old frame cannot unmask a new quadrant');
    f.controller.setRenderedWorldBackdrop('southeast');
    assert.equal(state.worldBackdropPending, false);

    f.core.Events.endEvent(); f.tick();
    f.controller.setRenderedWorldBackdrop(null);
    assert.equal(state.worldBackdropPending, false);
  } finally { await f.dispose(); }
});

test('safe return and death close the expedition workspace and keep camp task launchers usable', async () => {
  const f = fixture();
  try {
    for (const [destination, task] of [[f.core.Path, 'path'], [f.core.Room, 'room']] as const) {
      f.core.Engine.activeModule = f.core.World; f.tick();
      assert.equal(f.controller.state.workspaceOpen, true);

      f.core.Engine.activeModule = destination; f.tick();
      assert.equal(f.controller.state.workspaceModule, task);
      assert.equal(f.controller.state.workspaceRequired, false);
      assert.equal(f.controller.state.workspaceOpen, false, `${task} should stay closed on return`);

      f.controller.selectWorkspaceTask(task);
      assert.equal(f.controller.state.workspaceOpen, true, `${task} can still be opened manually`);
    }
  } finally { await f.dispose(); }
});

test('camp preparation opens on native transitions but stays closed after returning to camp without changing the outfit', async () => {
  const f = fixture();
  try {
    const outfit = { 'cured meat': 3, wood: 2 };
    f.core.State.outfit = outfit;
    f.core.Path.outfit = outfit;
    const stores = structuredClone(f.core.State.stores);
    for (const module of [f.core.Path, f.core.Ship, f.core.Fabricator]) {
      f.core.Engine.activeModule = module; f.tick(120);
      assert.equal(f.controller.state.workspaceOpen, true, module.name + ' opens on arrival');
      assert.equal(f.controller.state.workspaceRequired, false, module.name + ' is preparation, not an expedition');
      f.controller.setWorkspaceOpen(false);
      f.tick(120); f.tick(120);
      assert.equal(f.controller.state.workspaceOpen, false, module.name + ' does not force itself open again');
      assert.deepEqual(f.core.State.outfit, { 'cured meat': 3, wood: 2 });
      assert.equal(f.core.Path.outfit, outfit, 'closing preserves the engine-owned outfit');
      assert.deepEqual(f.core.State.stores, stores, 'closing preparation neither pays nor refunds supplies');
    }
  } finally { await f.dispose(); }
});

test('task navigation immediately selects distinct modules, retains advanced entries and rejects locked or blocked travel', async () => {
  const f = fixture();
  try {
    const tasks = [['outside', f.core.Outside, '居民与分工', '信号 / 避难营地'], ['path', f.core.Path, '行囊整备', '出发准备'],
      ['fabricator', f.core.Fabricator, '自动制造', '制造'], ['ship', f.core.Ship, '海燕号整备', '海燕号整备'],
      ['room', f.core.Room, '建设制作与交易', '信号 / 避难营地']] as const;
    for (const [task, module, title, mode] of tasks) {
      f.controller.selectWorkspaceTask(task);
      assert.equal(f.core.Engine.activeModule, module);
      assert.equal(f.controller.state.workspaceModule, task, 'UI selection updates before the next polling tick');
      assert.equal(f.controller.state.workspaceTitle, title);
      assert.equal(f.controller.state.mode, mode);
      assert.equal(f.controller.state.workspaceOpen, true);
      assert.equal(f.controller.state.workspaceTasks.find(candidate => candidate.id === task)?.available, true);
    }
    const shipTab = f.core.Ship.tab;
    f.core.Ship.tab = undefined; f.tick(120);
    assert.equal(f.controller.state.workspaceTasks.find(task => task.id === 'ship')?.available, false);
    const travels = f.calls.travel.length;
    f.controller.selectWorkspaceTask('ship');
    assert.equal(f.calls.travel.length, travels);
    assert.equal(f.core.Engine.activeModule, f.core.Room);
    f.core.Ship.tab = shipTab;
    f.core.Events.startEvent({ title: 'interruption', scenes: {} });
    f.controller.selectWorkspaceTask('outside');
    assert.equal(f.calls.travel.length, travels, 'events block task changes even before UI synchronization');
    f.core.Events.endEvent();
    for (const module of [f.core.World, f.core.Space]) {
      f.core.Engine.activeModule = module; f.tick(120);
      f.controller.selectWorkspaceTask('room');
      assert.equal(f.core.Engine.activeModule, module, 'an expedition cannot be bypassed with task navigation');
      assert.equal(f.calls.travel.length, travels);
    }
  } finally { await f.dispose(); }
});

test('division of labour exposes production sources while the shared readout retains all saved supplies', async () => {
  const f = fixture();
  try {
    f.core.State.income = {
      gatherer: { delay: 10, stores: { wood: 5 } },
      furnace: { delay: 5, stores: { wood: -1 } },
    };
    f.controller.selectWorkspaceTask('room');
    const supplies = structuredClone(Array.from(f.controller.state.supplies, supply => ({ ...supply })));
    f.controller.selectWorkspaceTask('outside');
    assert.deepEqual(f.controller.state.production, [{ key: 'wood', label: '废木材', net: '+3 / 10秒', sources: [
      { label: 'gatherer', rate: '+5 / 10秒' }, { label: 'furnace', rate: '-1 / 5秒' },
    ] }]);
    for (const task of ['path', 'ship', 'fabricator', 'room'] as const) {
      f.controller.selectWorkspaceTask(task);
      assert.deepEqual(f.controller.state.supplies, supplies, task + ' preserves shared inventory quantities');
    }
  } finally { await f.dispose(); }
});

test('no-Key interactions settle locally, charge one real cost and verify discovered routes', async () => {
  const f = fixture();
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw Error('No actual network is allowed'); };
  try {
    const resident = f.resident();
    f.controller.selectResident(resident);
    await f.controller.interact('explain');
    assert.match(f.controller.state.resident.result, /本地判断/);
    districtState(f.core.State).elapsed += 8;
    await f.controller.interact('scout');
    const data = districtState(f.core.State);
    assert.equal(data.reports.length, 1);
    assert.equal(f.core.State.stores!['cured meat'], 3);
    assert.equal(data.reports[0].verified, false);
    assert.equal(f.core.State.game!.world!.mask![32][30], false, 'asking for a route must not reveal native fog');
    assert.equal(f.controller.state.intel.reports.length, 1);
    assert.deepEqual(f.controller.state.intel.reports[0], {
      id: data.reports[0].id, landmark: '旧公寓', route: data.reports[0].detail === 'precise' ? '东2格' : '东，约1至5步', verified: false,
    });
    assert.match(f.controller.state.intel.status, /0条已返营核验/);
    f.core.State.game!.world!.mask![32][30] = true;
    f.tick();
    assert.equal(districtState(f.core.State).reports[0].verified, true);
    assert.equal(f.controller.state.intel.reports[0]!.verified, true, 'the displayed verification state follows the saved report');
    assert.match(f.controller.state.intel.status, /1条已返营核验/);
    assert.match(f.controller.state.resident.memory, /1条已核验/);
    assert.equal(requests, 0);
  } finally { globalThis.fetch = oldFetch; await f.dispose(); }
});

test('ordinary survivor changes report both signs and renew feedback for consecutive equal deltas', async () => {
  const f = fixture();
  try {
    const { state } = f.controller;
    let revision = state.populationChangeRevision;
    assert.equal(state.populationChange, 0, 'the loaded population is not a new arrival');
    for (const [population, delta] of [[3, 2], [5, 2], [3, -2], [1, -2]]) {
      f.core.State.game!.population = population;
      f.tick(1);
      assert.equal(state.population, `幸存者 ${population} / 80`);
      assert.equal(state.populationChange, delta);
      assert.equal(state.populationChangeRevision, ++revision);
      f.tick(1);
      assert.equal(state.populationChangeRevision, revision, 'unchanged samples do not restart the feedback');
    }
    const loaded = structuredClone(f.core.State);
    loaded.game!.population = 8;
    f.core.replaceState(loaded);
    f.tick(0);
    assert.equal(state.population, '幸存者 8 / 80');
    assert.equal(state.populationChange, 0, 'loading a different population does not report a change');
  } finally { await f.dispose(); }
});

test('the survivor count deducts event casualties when their delta appears', async () => {
  let pending = 0;
  const f = fixture({ pendingCasualties: () => pending });
  try {
    const { state, reportCasualties } = f.controller;
    assert.equal(state.populationChange, 0);
    f.core.State.game!.population = 5;
    f.tick(1);
    assert.equal(state.population, '幸存者 5 / 80');
    assert.equal(state.populationChange, 4);

    f.core.Events.startEvent({ title: '袭击', scenes: { start: {} } });
    f.core.State.game!.population = 3;
    pending = 2;
    f.tick(1);
    assert.equal(state.population, '幸存者 5 / 80');
    assert.ok(state.populationChange >= 0, 'the casualty delta waits for event settlement');
    f.core.State.game!.population = 4;
    f.tick(1);
    assert.equal(state.population, '幸存者 6 / 80');
    assert.equal(state.populationChange, 1);
    f.core.Events.endEvent();
    f.tick(1);
    assert.equal(state.population, '幸存者 6 / 80');
    pending = 0;
    reportCasualties(2);
    assert.equal(state.population, '幸存者 4 / 80');
    assert.equal(state.populationChange, -2, 'an arrival does not offset the casualty count');
    const settledRevision = state.populationChangeRevision;
    f.tick(1);
    assert.equal(state.populationChangeRevision, settledRevision, 'the next sample must not report the casualties again');

    f.core.replaceState(structuredClone(f.core.State));
    f.tick(0);
    assert.equal(state.populationChange, 0);
  } finally { await f.dispose(); }
});

test('English Field Log localizes resident arrivals, conversations and verified routes', async () => {
  const f = fixture({ locale: 'en' });
  try {
    const resident = f.resident();
    const appearance = resident.appearance;
    f.core.State.game!.population = 5;
    f.tick();
    assert.equal(f.notifications.length, 4);
    for (const arrival of f.notifications.slice(0, 3)) assert.match(arrival, /brushed the dust off their shoulders/);
    assert.match(f.notifications.at(-1)!, /1 more person.*courtyard/i);

    f.controller.selectResident(resident);
    await f.controller.interact('explain');
    assert.match(f.notifications.at(-1)!, /spoke with you.*local response/i);
    const data = districtState(f.core.State);
    data.elapsed += 8;
    await f.controller.interact('scout');
    assert.equal(data.reports.length, 1);
    assert.match(f.notifications.at(-1)!, /Old Apartment.*unverified/i);
    assert.match(f.controller.state.resident.memory, /1 total, 0 verified/);
    f.core.State.game!.world!.mask![32][30] = true;
    f.tick();
    assert.match(f.notifications.at(-1)!, /returned safely.*Old Apartment.*verified/i);
    assert.match(f.controller.state.resident.memory, /1 total, 1 verified/);
    for (const line of f.notifications) assert.doesNotMatch(line, /\p{Script=Han}|\{\d+\}/u);
    assert.equal(resident.appearance, appearance, 'changing the display locale leaves the stored appearance intact');
  } finally { await f.dispose(); }
});

test('the English resident dialog localizes introductions, memory and blocked trades', async () => {
  const f = fixture({ locale: 'en' });
  try {
    f.controller.selectResident(f.resident());
    const dialog = f.controller.state.resident;
    assert.equal(dialog.title, 'A survivor by the fire');
    assert.match(dialog.description, /^A.*Dust from the ruined city/);
    assert.doesNotMatch(dialog.description, /\p{Script=Han}/u);
    assert.equal(dialog.memory, 'Relationship: Still sizing you up.');
    assert.match(dialog.result, /trade food or scrap wood for routes/);

    f.core.State.stores!['cured meat'] = 0;
    f.core.State.stores!.meat = 0;
    f.core.State.stores!.wood = 9;
    const stores = structuredClone(f.core.State.stores);
    await f.controller.interact('offer');
    assert.match(dialog.result, /rations or raw food/);
    await f.controller.interact('scout', 'wood');
    assert.match(dialog.result, /Explain why you are here or share some food/);
    await f.controller.interact('explain');
    assert.equal(dialog.memory, 'Relationship: Willing to talk.');
    await f.controller.interact('scout', 'wood');
    assert.match(dialog.result, /Try again in 8 sec/);
    districtState(f.core.State).elapsed += 8;
    await f.controller.interact('scout', 'wood');
    assert.match(dialog.result, /10 units of scrap wood/);
    assert.equal(districtState(f.core.State).reports.length, 0);
    assert.deepEqual(f.core.State.stores, stores);
  } finally { await f.dispose(); }
});

test('native events and being outside block resident interaction and common actions', async () => {
  const f = fixture();
  try {
    const resident = f.resident();
    for (const module of [f.core.World, f.core.Space]) {
      f.core.Engine.activeModule = module; f.tick();
      f.controller.selectResident(resident);
      assert.equal(f.controller.state.dialog, null);
      await f.controller.interact('offer');
      f.controller.performAction('fire');
      assert.equal(f.calls.fire, 0);
      assert.equal(f.core.State.stores!['cured meat'], 4);
    }
    f.core.Engine.activeModule = f.core.Room;
    f.controller.selectResident(resident);
    assert.equal(f.controller.state.dialog, 'resident');
    f.core.Events.startEvent({ title: 'native encounter', scenes: {} }); f.tick();
    assert.equal(f.controller.state.dialog, null);
    await f.controller.interact('offer');
    assert.equal(f.core.State.stores!['cured meat'], 4);
  } finally { await f.dispose(); }
});

test('paused Jev leaves saved credentials intact and keeps resident trades local', async () => {
  const savedJevKey = JSON.stringify({ key: 'synthetic-verified-key', connected: true });
  const f = fixture({ jevAvailable: false, savedJevKey });
  const originalFetch = globalThis.fetch;
  let modelCalls = 0;
  globalThis.fetch = async () => { modelCalls++; throw Error('Jev is paused'); };
  try {
    f.controller.openDialog('key');
    assert.equal(f.controller.state.dialog, null);
    assert.equal(f.controller.state.key.connected, false);
    f.controller.selectResident(f.resident());
    await f.controller.interact('offer');
    assert.match(f.controller.state.resident.result, /本地判断/);
    assert.equal(f.core.State.stores!['cured meat'], 3);
    assert.equal(modelCalls, 0);
    assert.equal(f.window.localStorage.getItem('district17-jev-key-v1'), savedJevKey);
  } finally { globalThis.fetch = originalFetch; await f.dispose(); }
});

test('Jev connection check uses the draft or enabled key without performing a game action', async () => {
  const f = fixture();
  const originalFetch = globalThis.fetch;
  const credentials: Array<string | null> = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/decision');
    credentials.push(new Headers(init?.headers).get('X-Smartbrain-Key'));
    const payload = JSON.parse(String(init?.body));
    assert.deepEqual(payload.state, { purpose: 'connection check' });
    return credentials.length === 1
      ? Response.json({ requestId: payload.requestId, reaction: 'assist' })
      : new Response(null, { status: 401 });
  };
  try {
    f.controller.openDialog('key');
    const stateBefore = JSON.stringify(f.core.State);
    f.controller.setKeyDraft('synthetic-key');
    const checking = f.controller.checkKey();
    f.core.Events.startEvent({ title: 'native event', scenes: {} }); f.tick(0);
    assert.equal(f.controller.state.dialog, 'key');
    assert.equal(f.controller.state.key.draft, 'synthetic-key');
    await checking;
    assert.match(f.controller.state.key.status, /连接成功/);
    f.core.Events.endEvent(); f.tick(0);
    assert.equal(f.controller.state.key.configured, false);
    assert.equal(f.controller.state.key.connected, false, 'checking a draft does not enable it');
    f.controller.applyKey();
    assert.equal(f.controller.state.key.configured, true);
    assert.equal(f.controller.state.key.connected, true);
    assert.equal(f.controller.state.key.draft, 'synthetic-key');
    assert.equal(f.controller.state.key.canApply, false);
    assert.match(f.controller.state.key.status, /当前已连接/);
    f.controller.closeDialog('key');
    assert.equal(f.controller.state.key.draft, '');
    f.controller.openDialog('key');
    assert.equal(f.controller.state.key.draft, 'synthetic-key');
    assert.match(f.controller.state.key.status, /当前已连接/);
    await f.controller.checkKey();
    assert.match(f.controller.state.key.status, /检查 Key/);
    assert.equal(f.controller.state.key.connected, false);
    assert.deepEqual(credentials, ['synthetic-key', 'synthetic-key']);
    f.controller.setKeyDraft('unapplied-key');
    const restored = createSurvivalController({ document: f.doc, autoTick: false, jevAvailable: true });
    try {
      assert.equal(restored.state.key.configured, true);
      assert.equal(restored.state.key.connected, false);
      assert.equal(restored.state.key.draft, '');
      assert.deepEqual(JSON.parse(f.window.localStorage.getItem('district17-jev-key-v1')!), { key: 'synthetic-key', connected: false });
      restored.clearKey();
      assert.equal(f.window.localStorage.getItem('district17-jev-key-v1'), null);
    } finally { restored.dispose(); }
    assert.equal(JSON.stringify(f.core.State), stateBefore);
  } finally { globalThis.fetch = originalFetch; await f.dispose(); }
});

test('Key stays out of State/save and replacing the save aborts pending Jev settlement', async () => {
  const f = fixture();
  const oldFetch = globalThis.fetch;
  const requests: Array<{ headers: Headers; signal: AbortSignal; requestId: string; resolve: (response: Response) => void }> = [];
  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init!.body)) as { requestId: string; state: { purpose?: string } };
    if (payload.state.purpose === 'connection check') return Response.json({ requestId: payload.requestId, reaction: 'assist' });
    return new Promise<Response>(resolve => {
      requests.push({ headers: new Headers(init!.headers), signal: init!.signal as AbortSignal, requestId: payload.requestId, resolve });
    });
  };
  try {
    const marker = 'integration-key-never-store';
    f.controller.openDialog('key'); f.controller.setKeyDraft(marker); f.controller.applyKey(); f.controller.closeDialog('key');
    assert.equal(f.controller.state.key.draft, '');
    f.controller.selectResident(f.resident());
    const unverified = f.controller.interact('offer');
    assert.equal(requests.length, 0, 'an enabled but unverified key must not send gameplay requests');
    await unverified;
    assert.match(f.controller.state.resident.result, /本地判断/);
    f.core.replaceState(initialState()); f.tick();
    f.controller.openDialog('key'); await f.controller.checkKey(); f.controller.closeDialog('key');
    f.controller.selectResident(f.resident());
    const oldState = f.core.State;
    const promise = f.controller.interact('offer');
    assert.equal(f.controller.state.resident.busy, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers.get('X-Smartbrain-Key'), marker);
    f.core.Engine.saveGame();
    assert.ok(f.saves.every(saved => !saved.includes(marker)));
    const replacement = initialState(); replacement.stores!.wood = 99;
    f.core.replaceState(replacement); f.tick();
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(f.controller.state.dialog, null);
    assert.equal(f.controller.state.resident.busy, false);
    requests[0].resolve(Response.json({ requestId: requests[0].requestId, reaction: 'assist' }));
    await promise;
    assert.equal(oldState.stores!['cured meat'], 4);
    assert.equal(replacement.stores!.wood, 99);
    assert.equal(replacement.stores!['cured meat'], 4);
    assert.equal(districtState(replacement).settled.length, 0);
    assert.equal(JSON.stringify(f.core.State).includes(marker), false);
    f.controller.clearKey(); f.controller.selectResident(f.resident());
    await f.controller.interact('offer');
    assert.equal(requests.length, 1, 'clearing Key must restore local play');
    assert.match(f.controller.state.resident.result, /本地判断/);
  } finally { globalThis.fetch = oldFetch; await f.dispose(); }
});

test('thermometer follows room temperature independently of the fire and clears missing readings', async () => {
  const f = fixture();
  try {
    assert.deepEqual(f.controller.state.temperature, { level: null, label: '等待读数' });
    f.core.State.game!.temperature = { value: 0 };
    f.tick(120);
    assert.deepEqual(f.controller.state.temperature, { level: 0, label: '寒冷刺骨' });
    f.core.State.game!.fire!.value = 4;
    f.tick(120);
    assert.equal(f.controller.state.temperature.level, 0);
    f.core.State.game!.temperature.value = 3;
    f.tick(120);
    assert.deepEqual(f.controller.state.temperature, { level: 3, label: '暖和' });
    f.core.replaceState(initialState());
    f.tick(120);
    assert.deepEqual(f.controller.state.temperature, { level: null, label: '等待读数' });
  } finally { await f.dispose(); }
});

test('manual save persists current State, verifies storage and never mutates progress or includes page-only credentials', async () => {
  const f = fixture();
  try {
    f.core.State.stores!.wood = 137;
    f.controller.setKeyDraft('manual-save-secret'); f.controller.applyKey();
    const before = JSON.stringify(f.core.State), count = f.saves.length;
    assert.equal(f.controller.state.saveAvailable, true);
    assert.equal(f.controller.saveProgress(), true);
    assert.equal(f.saves.length, count + 1);
    assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), before);
    assert.equal(JSON.stringify(f.core.State), before);
    assert.equal(before.includes('manual-save-secret'), false);
    assert.equal(f.controller.state.saveMessage, '已保存');
    const native = f.core.Engine.saveGame;
    f.core.Engine.saveGame = () => { throw Error('quota'); };
    assert.equal(f.controller.saveProgress(), false);
    assert.equal(f.controller.state.saveFailed, true);
    assert.match(f.controller.state.saveMessage, /保存失败/);
    f.core.Engine.saveGame = native;
    f.core.Engine.GAME_OVER = true;
    assert.equal(f.controller.saveProgress(), false);
    assert.equal(f.saves.length, count + 1);
    f.core.Engine.GAME_OVER = false;
    f.controller.dispose();
    assert.equal(f.controller.saveProgress(), false);
    assert.equal(f.controller.state.saveAvailable, false);
  } finally { await f.dispose(); }
});

test('language switching verifies the game save before writing the language preference and reloading', async () => {
  let reloads = 0;
  const f = fixture({ reload: () => { reloads++; } });
  try {
    const originalSave = f.core.Engine.saveGame;
    f.core.Engine.saveGame = () => { throw Error('quota'); };
    assert.equal(f.controller.setLocale('en'), false);
    assert.match(f.controller.state.languageMessage, /保存失败/);
    assert.equal(f.window.localStorage.getItem('district17-survival-language'), null);
    assert.equal(reloads, 0);

    f.core.Engine.saveGame = originalSave;
    const progress = JSON.stringify(f.core.State);
    assert.equal(f.controller.setLocale('en'), true);
    assert.equal(f.window.localStorage.getItem('district17-survival-language'), 'en');
    assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), progress);
    assert.equal(reloads, 1);
    const next = createSurvivalController({ document: f.doc, autoTick: false });
    try { assert.equal(next.state.locale, 'en'); }
    finally { next.dispose(); }
  } finally { await f.dispose(); }
});
