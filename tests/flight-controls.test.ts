import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, runInNewContext, type Context } from 'node:vm';
import ts from 'typescript';
import { Window } from 'happy-dom';
import type { NativeRuntime } from '@district17/survival-engine';
import type { DeparturePhase, DisplaySettings } from '../src/survival/ui/types';
import { drawFlightScene } from '../src/survival/render/flight-scene';
import { drawFlightInstruments } from '../src/survival/render/flight-instruments';
import { FLIGHT_HEIGHT, FLIGHT_WIDTH, getFlightLayout } from '../src/survival/render/flight-types';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
type DrawCall = { method: string; args: unknown[] };

/** Only the browser drawing device and frame clock are replaced. The actual
 * flight renderer reads an explicit native contract; no flight rules run here. */
function fixture(withRestart = true) {
  const window = new Window({
    url: 'http://localhost:5173/',
    settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true },
  });
  const doc = window.document as unknown as Document;
  let hidden = false;
  Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
  doc.body.innerHTML = '<section id="native-workspace-body"><div id="flight-mode-slot"></div><div id="flight-viewport"></div><div id="spacePanel"><div id="ship" style="left:350px;top:350px">@</div></div></section>';
  runInContext(read('public/survival/lib/jquery.min.js'), window as unknown as Context);
  const jquery = runInContext('jQuery', window as unknown as Context) as JQueryStatic;
  const calls: DrawCall[] = [];
  let drawingFailure: Error | undefined;
  const ink = new Proxy({} as CanvasRenderingContext2D, {
    get(target, property) {
      if (property in target) return Reflect.get(target, property);
      if (property === 'createLinearGradient' || property === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (property === 'measureText') return (value: string) => ({ width: value.length * 7 });
      return (...args: unknown[]) => {
        if (drawingFailure) throw drawingFailure;
        calls.push({ method: String(property), args });
      };
    },
    set(target, property, value) { return Reflect.set(target, property, value); },
  });
  Reflect.set(window.HTMLCanvasElement.prototype, 'getContext', () => ink);
  const space = { panel: jquery('#spacePanel'), ship: jquery('#ship'), done: false, hull: 8, altitude: 60 };
  const core = {
    Engine: { activeModule: space, GAME_OVER: false },
    Room: { name: 'room' },
    Space: space,
    Events: { activeEvent: () => null },
    translate: (key: string) => key === 'restart.' ? '新的一局' : key,
    State: { version: 1.3, stores: { wood: 42 }, game: { spaceShip: { hull: 12, thrusters: 2 } } },
  } as unknown as NativeRuntime;
  const errors: unknown[] = [];
  const pending = new Map<number, FrameRequestCallback>();
  let phase: DeparturePhase = 'flying';
  let musicComplete = false;
  let restarts = 0, nextId = 0, now = 100;
  const display: DisplaySettings = { ascii: true, motion: true, background: .05, reduced: false };
  const module = { exports: {} as { installFlightScreen: typeof import('../src/survival/flight-runtime').installFlightScreen } };
  const compiled = ts.transpileModule(read('src/survival/flight-runtime.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    module, exports: module.exports, document: doc,
    requestAnimationFrame(callback: FrameRequestCallback) { pending.set(++nextId, callback); return nextId; },
    cancelAnimationFrame(id: number) { pending.delete(id); },
    require(path: string) {
      if (path === './render/flight-scene') return { drawFlightScene };
      if (path === './render/flight-instruments') return { drawFlightInstruments };
      if (path === './render/flight-types') return { FLIGHT_HEIGHT, FLIGHT_WIDTH, getFlightLayout };
      throw new Error('Unexpected flight dependency: ' + path);
    },
  }, { filename: 'flight-runtime.ts' });
  const stop = module.exports.installFlightScreen(core, jquery, {
    display: () => display, phase: () => phase, musicCompleted: () => musicComplete,
    onRestart: withRestart ? () => { restarts++; } : undefined,
    onError(error) { errors.push(error); },
  });
  const tick = (delta = 80) => {
    now += delta; calls.length = 0;
    const callbacks = [...pending.values()]; pending.clear();
    for (const callback of callbacks) callback(now);
    return calls.slice();
  };
  return {
    window, doc, core, errors, pending, tick, stop,
    setPhase(value: DeparturePhase) { phase = value; },
    setMusicComplete(value: boolean) { musicComplete = value; },
    setDisplay(value: Partial<DisplaySettings>) { Object.assign(display, value); },
    setHidden(value: boolean) { hidden = value; },
    get phase() { return phase; },
    failDrawing(error: Error) { drawingFailure = error; },
    get restarts() { return restarts; },
    returnButton: doc.getElementById('flight-return') as HTMLButtonElement,
    workspace: doc.getElementById('native-workspace-body')!,
    viewport: doc.getElementById('flight-viewport')!,
    async close() { stop(); await window.happyDOM.close(); },
  };
}

test('flight fills its measured screen across resize without stretching or changing native progress', async () => {
  const f = fixture();
  try {
    const holder = f.doc.querySelector<HTMLElement>('.flight-frame')!;
    const canvas = f.doc.querySelector<HTMLCanvasElement>('.flight-canvas')!;
    const ship = f.doc.getElementById('ship')!;
    const nativeStyle = ship.getAttribute('style');
    const saved = JSON.stringify(f.core.State);
    let width = 1200;
    holder.getBoundingClientRect = () => ({
      x: 0, y: 0, left: 0, top: 0, right: width, bottom: 500,
      width, height: 500, toJSON() { return {}; },
    });
    Object.defineProperty(f.window, 'devicePixelRatio', { value: 2, configurable: true });
    const first = f.tick();
    assert.equal(canvas.width, 2400);
    assert.equal(canvas.height, 1000);
    const firstField = first.find(call => call.method === 'rect' && call.args[0] === getFlightLayout().field.x && call.args[1] === getFlightLayout().field.y);
    assert.ok(firstField, 'the actual renderer clips to the expanded flight field');

    width = 1600;
    const second = f.tick();
    assert.equal(canvas.width, 3200, 'the backing store follows the enlarged main screen');
    assert.equal(canvas.height, 1000);
    const secondField = second.find(call => call.method === 'rect' && call.args[0] === getFlightLayout().field.x && call.args[1] === getFlightLayout().field.y);
    assert.ok(secondField);
    assert.ok(Number(secondField.args[2]) > Number(firstField.args[2]), 'extra width expands the flight field instead of creating side margins');
    assert.equal(secondField.args[3], firstField.args[3], 'widening the screen does not stretch its vertical scale');
    assert.ok(second.some(call => call.method === 'translate' &&
      call.args[0] === Number(secondField.args[2]) / 2 && call.args[1] === Number(secondField.args[3]) / 2),
    'the native ship at 350,350 remains centred in the expanded 700 by 700 projection');
    const transform = second.find(call => call.method === 'setTransform')!;
    assert.ok(transform, 'the drawing coordinate space is fitted to the actual bitmap');
    assert.ok(Math.abs(Number(transform.args[0]) - Number(transform.args[3])) < .002,
      'the main canvas scales uniformly so text and ship geometry retain their proportions');

    assert.equal(f.returnButton.hidden, false);
    Object.defineProperty(f.window, 'devicePixelRatio', { value: 4, configurable: true });
    assert.ok(f.tick().length > 0);
    assert.equal(canvas.width, 4800, 'high density displays retain the rendering budget of three pixels per CSS pixel');
    assert.equal(canvas.height, 1500);
    assert.equal(f.doc.getElementById('ship'), ship, 'resizing never replaces the native input/collision node');
    assert.equal(ship.getAttribute('style'), nativeStyle, 'display resizing never moves the native ship');
    assert.equal(JSON.stringify(f.core.State), saved, 'display changes never alter progress or upgrade values');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('flight and cruise omit removed display controls while the ember action only requests confirmation', async () => {
  const f = fixture();
  try {
    const flying = f.tick();
    assert.equal(f.doc.getElementById('flight-mode'), null, 'the removed character-flight switch is not mounted');
    assert.equal(f.doc.querySelector('.flight-footer'), null, 'the removed duplicate status strip does not reserve a row');
    const labels = flying.filter(call => call.method === 'fillText').map(call => String(call.args[0]));
    for (const label of ['14号线高+园站', '//  ASCENT TELEMETRY', 'L14 / FLIGHT CONTROL', '原生飞行遥测', 'ASCENT / 700 × 700']) {
      assert.equal(labels.includes(label), false, 'the removed title and technical labels stay absent: ' + label);
    }
    f.core.Space.done = true;
    f.setPhase('cruising');
    const saved = JSON.stringify(f.core.State);
    const first = f.tick();
    const second = f.tick();
    assert.ok(first.some(call => call.method === 'fillText'), 'the actual instrument renderer runs');
    assert.ok(second.some(call => call.method === 'fillRect'), 'the next cruise frame still paints');
    assert.notDeepEqual(second, first, 'motion continues instead of repeating a frozen frame');
    assert.ok(f.tick(65_000).length > 0, 'cruise still renders beyond the original sixty-second flight');
    assert.equal(f.pending.size, 1, 'one animation frame remains scheduled');
    assert.equal(f.workspace.dataset.flight, 'active');
    assert.equal(f.doc.getElementById('flight-mode'), null, 'cruise does not recreate the removed view switch');
    assert.equal(f.doc.querySelector('.flight-footer'), null, 'cruise does not recreate the removed bottom strip');
    assert.equal(f.returnButton.hidden, false);
    assert.match(f.returnButton.textContent!, /重燃炉火/);
    assert.equal(f.returnButton.getAttribute('aria-label'), '重燃炉火，重新开始游戏');
    f.returnButton.click();
    assert.equal(f.restarts, 1);
    assert.equal(JSON.stringify(f.core.State), saved, 'the return control does not clear or change progress');
    assert.equal(f.core.Engine.activeModule, f.core.Space);
    assert.equal(f.core.Space.done, true);
    let gameplayKeys = 0;
    const leakedKey = () => { gameplayKeys++; };
    f.doc.addEventListener('keydown', leakedKey);
    f.doc.addEventListener('keyup', leakedKey);
    for (const type of ['keydown', 'keyup']) {
      f.returnButton.dispatchEvent(new f.window.KeyboardEvent(type, { key: 'ArrowRight', bubbles: true }));
    }
    assert.equal(gameplayKeys, 0, 'return-button keys do not also steer the ship');
    f.doc.removeEventListener('keydown', leakedKey);
    f.doc.removeEventListener('keyup', leakedKey);
    assert.ok(f.tick().length > 0, 'requesting confirmation does not stop the cruise renderer');
    assert.equal(f.pending.size, 1);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('drawing failure preserves automatic native fallback and the new beginning action', async () => {
  const f = fixture();
  try {
    f.tick();
    const ship = f.doc.getElementById('ship');
    const saved = JSON.stringify(f.core.State);
    const failure = new Error('drawing device unavailable');
    f.failDrawing(failure);
    f.tick();
    assert.deepEqual(f.errors, [failure]);
    assert.equal(f.workspace.dataset.flight, 'native', 'the underlying flight remains playable if its canvas fails');
    assert.equal(f.returnButton.hidden, false, 'the beginning action remains reachable in automatic fallback');
    assert.equal(f.doc.getElementById('flight-mode'), null);
    assert.equal(f.doc.getElementById('ship'), ship);
    f.returnButton.click();
    assert.equal(f.restarts, 1);
    assert.equal(JSON.stringify(f.core.State), saved);
    assert.deepEqual(f.tick(), [], 'later frames do not repeatedly run the failed drawing device');
    assert.equal(f.errors.length, 1);
  } finally { await f.close(); }
});

test('return hides during finishing, outside Space, after game over and without a restart callback', async () => {
  const f = fixture();
  try {
    f.tick();
    assert.equal(f.returnButton.hidden, false);
    f.setPhase('finishing'); f.tick();
    assert.equal(f.returnButton.hidden, true);
    f.setPhase('cruising'); f.core.Space.done = true; f.tick();
    assert.equal(f.returnButton.hidden, false);
    f.core.Engine.activeModule = f.core.Room;
    f.returnButton.click();
    assert.equal(f.restarts, 0, 'leaving Space blocks a click before the next frame hides the control');
    assert.deepEqual(f.tick(), []);
    assert.equal(f.returnButton.hidden, true);
    f.core.Engine.activeModule = f.core.Space;
    f.core.Engine.GAME_OVER = true;
    assert.deepEqual(f.tick(), []);
    assert.equal(f.returnButton.hidden, true);
    f.returnButton.click();
    assert.equal(f.restarts, 0);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
  const withoutRestart = fixture(false);
  try {
    withoutRestart.tick();
    assert.equal(withoutRestart.returnButton.hidden, true);
    assert.deepEqual(withoutRestart.errors, []);
  } finally { await withoutRestart.close(); }
});

test('only the music-completion signal lights the ember action, with motion and visibility respected', async () => {
  const f = fixture();
  try {
    f.setPhase('cruising'); f.core.Space.done = true;
    const saved = JSON.stringify(f.core.State);
    f.tick();
    assert.equal(f.returnButton.dataset.complete, 'false');
    assert.equal(f.returnButton.dataset.animated, 'false');
    f.tick(600_000);
    assert.equal(f.returnButton.dataset.complete, 'false', 'elapsed flight time cannot masquerade as listening to the complete music');

    f.setMusicComplete(true); f.tick();
    assert.equal(f.returnButton.dataset.complete, 'true');
    assert.equal(f.returnButton.dataset.animated, 'true');
    assert.equal(f.phase, 'cruising', 'the presentation never changes the departure phase');
    assert.equal(JSON.stringify(f.core.State), saved, 'the completion sheen never writes game progress');
    f.setDisplay({ reduced: true }); f.tick();
    assert.equal(f.returnButton.dataset.complete, 'true', 'reduced motion retains the completion cue');
    assert.equal(f.returnButton.dataset.animated, 'false');
    f.setDisplay({ reduced: false, motion: false }); f.tick();
    assert.equal(f.returnButton.dataset.animated, 'false');
    f.setDisplay({ motion: true }); f.setHidden(true); f.tick();
    assert.equal(f.returnButton.dataset.animated, 'false', 'a hidden page pauses the sheen');
    f.setHidden(false); f.tick();
    assert.equal(f.returnButton.dataset.animated, 'true');

    f.setMusicComplete(false); f.setPhase('flying'); f.core.Space.done = false; f.tick();
    assert.equal(f.returnButton.dataset.complete, 'false', 'a new flight does not inherit the previous music completion');
    assert.equal(f.returnButton.dataset.animated, 'false');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('a completed track keeps the ember cue visible during the native departure until the ship is removed', async () => {
  const f = fixture();
  try {
    f.setPhase('finishing'); f.tick();
    assert.equal(f.returnButton.hidden, true, 'a phase label alone never unlocks the completion cue');
    f.setMusicComplete(true); f.tick();
    assert.equal(f.returnButton.hidden, false, 'natural music completion can light the existing action before the native departure finishes');
    assert.equal(f.returnButton.dataset.complete, 'true');
    assert.equal(f.returnButton.dataset.animated, 'true');
    const saved = JSON.stringify(f.core.State);
    f.returnButton.click();
    assert.equal(f.restarts, 1);
    assert.equal(JSON.stringify(f.core.State), saved, 'the ending cue still only requests confirmation');
    f.doc.getElementById('ship')!.remove(); f.tick();
    assert.equal(f.returnButton.hidden, true, 'the presentation does not keep a departed native ship alive');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('the final native restart inherits the completed-track cue while retaining its handler, score and cleanup', async () => {
  const f = fixture();
  try {
    f.setMusicComplete(true); f.setPhase('finishing');
    f.core.Engine.GAME_OVER = true;
    const ending = f.doc.createElement('div');
    ending.className = 'centerCont';
    ending.innerHTML = '<span class="endGame" id="ending-score">本次得分 123</span><br><span class="endGame endGameOption" id="native-restart">新的一局</span><br><span class="endGame endGameOption" id="native-ios">iOS.</span>';
    f.doc.body.append(ending);
    const restart = f.doc.getElementById('native-restart')!;
    const score = f.doc.getElementById('ending-score')!;
    const other = f.doc.getElementById('native-ios')!;
    const original = { html: restart.innerHTML, className: restart.className };
    let nativeRestarts = 0;
    restart.addEventListener('click', () => { nativeRestarts++; });
    const saved = JSON.stringify(f.core.State);
    f.tick();
    assert.equal(f.doc.getElementById('native-restart'), restart, 'the native ending option keeps its node and original listener');
    assert.match(restart.textContent!, /重燃炉火/);
    assert.equal(restart.getAttribute('aria-label'), '重燃炉火，重新开始游戏');
    assert.equal(restart.getAttribute('role'), 'button');
    assert.equal(restart.tabIndex, 0);
    assert.equal(restart.dataset.complete, 'true');
    assert.equal(restart.dataset.animated, 'true');
    assert.equal(score.textContent, '本次得分 123');
    assert.equal(other.textContent, 'iOS.');
    assert.equal(other.classList.contains('flight-return'), false, 'the cue decorates only the restart option');
    restart.click();
    assert.equal(nativeRestarts, 1, 'clicking still uses the original native confirmation handler');
    for (const key of ['Enter', ' ']) {
      for (const type of ['keydown', 'keyup']) {
        restart.dispatchEvent(new f.window.KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
      }
    }
    assert.equal(nativeRestarts, 3, 'Enter and Space each activate the native option exactly once');
    assert.equal(f.restarts, 0, 'the original ending action is not replaced with a second confirmation callback');
    assert.equal(JSON.stringify(f.core.State), saved);
    f.setHidden(true); f.tick();
    assert.equal(restart.dataset.animated, 'false');
    f.setHidden(false); f.setDisplay({ reduced: true }); f.tick();
    assert.equal(restart.dataset.complete, 'true');
    assert.equal(restart.dataset.animated, 'false');

    f.stop();
    assert.equal(restart.innerHTML, original.html, 'cleanup restores the native label');
    assert.equal(restart.className, original.className);
    assert.equal(restart.hasAttribute('role'), false);
    assert.equal(restart.hasAttribute('aria-label'), false);
    assert.equal(restart.hasAttribute('tabindex'), false);
    assert.equal(restart.hasAttribute('data-complete'), false);
    assert.equal(restart.hasAttribute('data-animated'), false);
    restart.click();
    assert.equal(nativeRestarts, 4, 'cleanup preserves the original native click handler');
    restart.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    assert.equal(nativeRestarts, 4, 'cleanup removes the added keyboard activation listener');
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

test('disposing the flight screen releases its frame, controls and keyboard listeners', async () => {
  const f = fixture();
  try {
    f.tick();
    const before = new f.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    f.doc.dispatchEvent(before);
    assert.equal(before.defaultPrevented, true, 'the active flight initially prevents page scrolling');
    assert.equal(f.pending.size, 1);
    f.stop();
    assert.equal(f.pending.size, 0);
    assert.equal(f.viewport.childElementCount, 0);
    assert.equal(f.doc.getElementById('flight-return'), null);
    assert.equal(f.doc.getElementById('flight-mode'), null);
    assert.equal(f.workspace.dataset.flight, undefined);
    const after = new f.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    f.doc.dispatchEvent(after);
    assert.equal(after.defaultPrevented, false, 'the removed flight screen no longer intercepts document keys');
    f.returnButton.click();
    assert.equal(f.restarts, 0, 'a retained detached return button has no live handler');
    let bubbled = 0;
    const onKey = () => { bubbled++; };
    f.doc.addEventListener('keyup', onKey);
    f.doc.body.append(f.returnButton);
    f.returnButton.dispatchEvent(new f.window.KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    assert.equal(bubbled, 1, 'return-button key isolation is removed as well');
    f.doc.removeEventListener('keyup', onKey);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});
