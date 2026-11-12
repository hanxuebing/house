import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState } from '../src/survival/engine/dist/index.js';
import { installFlightSave, FLIGHT_SAVE_KEY, type FlightCheckpoint } from '../src/survival/flight-save';
import { installDepartureSequence, type DeparturePhase } from '../src/survival/departure-sequence';

interface Animation {
  node: HTMLElement;
  props: Record<string, unknown>;
  duration?: number;
  complete?: (this: HTMLElement) => void;
  progress?: (this: HTMLElement) => void;
  stopped: boolean;
  completed: boolean;
}

/** Actual native core/flight-save, with the existing flight-save fixture's
 * deterministic clock and a jQuery animation scheduler. No game rules copied. */
function fixture(state?: NativeState) {
  const window = new Window({ url: 'http://127.0.0.1:4177/survival/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const name of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) {
    window.eval(fs.readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8'));
  }
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const animations: Animation[] = [];
  const stoppedNodes = new Set<Element>();
  jquery.fn.animate = function (props: Record<string, unknown>, duration?: number | Record<string, unknown>, easing?: string | (() => void), callback?: () => void) {
    const options = typeof duration === 'object' ? duration : {
      duration, complete: typeof easing === 'function' ? easing : callback,
    };
    for (const node of Array.from(this)) animations.push({
      node: node as HTMLElement, props,
      duration: typeof options.duration === 'number' ? options.duration : undefined,
      complete: typeof options.complete === 'function' ? options.complete as Animation['complete'] : undefined,
      progress: typeof options.progress === 'function' ? options.progress as Animation['progress'] : undefined,
      stopped: false, completed: false,
    });
    return this;
  } as JQuery['animate'];
  jquery.fn.stop = function () {
    for (const node of Array.from(this)) {
      stoppedNodes.add(node);
      for (const animation of animations) if (animation.node === node && !animation.completed) animation.stopped = true;
    }
    return this;
  } as JQuery['stop'];
  let now = 50000, next = 0;
  const tasks = new Map<number, { at: number; interval: number; callback(): void }>();
  const originalNow = Date.now;
  Date.now = () => now;
  const schedule = (callback: () => void, wait = 0, interval = 0) => {
    const id = ++next;
    tasks.set(id, { at: now + Math.max(0, wait), interval, callback });
    return id;
  };
  window.setTimeout = ((callback: () => void, wait?: number) => schedule(callback, wait)) as typeof window.setTimeout;
  window.setInterval = ((callback: () => void, wait = 0) => schedule(callback, wait, wait)) as typeof window.setInterval;
  window.clearTimeout = window.clearInterval = (id: number) => { tasks.delete(id); };
  const advance = (milliseconds: number) => {
    const target = now + milliseconds;
    for (let count = 0; count < 100000; count++) {
      const due = [...tasks.entries()].filter(([, task]) => task.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, task] = due;
      now = task.at;
      if (task.interval) task.at += task.interval; else tasks.delete(id);
      task.callback();
    }
    now = target;
  };
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc });
  for (const [name, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, name, () => {});
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Engine.isMobile = () => false;
  const events: Array<[string | undefined, string | undefined]> = [];
  core.Engine.event = (category, action) => { events.push([category, action]); };
  const nativeMethods = { startAscent: core.Space.startAscent, endGame: core.Space.endGame, crash: core.Space.crash };
  const phases: DeparturePhase[] = [];
  let saveFailures = 0;
  const sequence = installDepartureSequence(core, jquery, doc, {
    onPhase: phase => { phases.push(phase); }, onSaveFailure: () => { saveFailures++; },
  });
  const checkpoint = installFlightSave(core, jquery, doc);
  core.Engine.init({ state: state ?? {
    stores: { wood: 100, compass: 1 }, game: { spaceShip: { hull: 10, thrusters: 1 } },
    features: { location: { spaceShip: true } },
  } });
  checkpoint.restore();
  sequence.synchronize();
  const complete = (match: (animation: Animation) => boolean) => {
    const animation = [...animations].reverse().find(item => !item.stopped && !item.completed && match(item));
    assert.ok(animation, 'expected a pending native animation');
    animation.completed = true;
    jquery(animation.node).css(animation.props as JQuery.PlainObject);
    animation.complete?.call(animation.node);
    return animation;
  };
  const startFlight = () => {
    core.Engine.activeModule = core.Ship;
    (core.Ship as typeof core.Ship & { liftOff(): void }).liftOff();
    sequence.synchronize();
  };
  return {
    window, doc, jquery, core, sequence, checkpoint, nativeMethods, phases,
    animations, stoppedNodes, tasks, events, advance, complete, startFlight,
    get phase() { return phases.at(-1) ?? 'idle'; },
    get failures() { return saveFailures; },
    current: () => core.State[FLIGHT_SAVE_KEY] as FlightCheckpoint | undefined,
    saved: () => JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState,
    shipTimers: () => [...tasks.values()].filter(task => task.interval === 33).length,
    wins: () => events.filter(([category, action]) => category === 'progress' && action === 'win').length,
    async close() {
      sequence.dispose(); checkpoint.dispose(); core.dispose();
      Date.now = originalNow;
      await window.happyDOM.close();
    },
  };
}

test('the original sixty-second challenge becomes a steerable cruise without settling the ending', async () => {
  const game = fixture();
  try {
    const space = game.core.Space;
    game.startFlight();
    assert.equal(game.sequence.musicCompleted(), false);
    assert.equal(space.FTB_SPEED, 60000);
    assert.equal(game.phase, 'flying');
    assert.equal(game.shipTimers(), 1);
    game.advance(59999);
    assert.equal(game.phase, 'flying');
    assert.equal(game.wins(), 0);
    assert.equal(game.core.$SM.get('playStats.score'), undefined);
    game.advance(1);
    assert.equal(game.phase, 'cruising');
    assert.equal(game.sequence.musicCompleted(), false, 'passing the challenge is not a music EOF');
    assert.equal(space.done, true, 'native obstacle generators and collision handlers stop in cruise');
    assert.equal(game.core.Engine.activeModule, space);
    assert.equal(game.core.Engine.GAME_OVER, false);
    assert.equal(game.wins(), 0);
    assert.equal(game.core.$SM.get('playStats.score'), undefined);
    assert.equal(game.current()!.ascentRemaining, 0);
    assert.equal((game.saved()[FLIGHT_SAVE_KEY] as FlightCheckpoint).ascentRemaining, 0);
    assert.equal(game.doc.querySelectorAll('.asteroid').length, 0);
    assert.ok(game.doc.getElementById('stars'));
    assert.ok(game.doc.getElementById('starsBack'));
    assert.equal(game.stoppedNodes.has(game.doc.getElementById('stars')!), false, 'cruise keeps the star animation alive');
    assert.equal(game.shipTimers(), 1, 'passing the challenge never duplicates movement');
    const y = space.shipY!;
    game.core.Engine.keyDown(game.jquery.Event('keydown', { which: 38 }));
    game.advance(99);
    assert.ok(space.shipY! < y, 'the original direction keys and movement timer keep working');
    game.core.Engine.keyUp(game.jquery.Event('keyup', { which: 38 }));
    game.advance(5000);
    assert.equal(game.phase, 'cruising');
    assert.equal(game.sequence.musicCompleted(), false, 'elapsed flight time alone cannot unlock the music-end signal');
    assert.equal(game.wins(), 0, 'music has not ended, so time alone cannot settle a win');
    assert.equal(game.shipTimers(), 1);
  } finally { await game.close(); }
});

test('an early music EOF cannot bypass collisions or the original challenge duration', async () => {
  const game = fixture();
  try {
    game.startFlight();
    assert.equal(game.sequence.musicCompleted(), false);
    game.sequence.musicEnded();
    assert.equal(game.sequence.musicCompleted(), true, 'natural EOF is retained while the native challenge is still running');
    game.core.Space.endGame();
    assert.equal(game.phase, 'flying');
    assert.equal(game.wins(), 0);
    game.advance(59999);
    assert.equal(game.phase, 'flying');
    game.advance(1);
    assert.equal(game.phase, 'finishing');
    assert.equal(game.sequence.musicCompleted(), true);
    assert.equal(game.wins(), 1);
    assert.equal(game.current(), undefined, 'only the real native ending consumes the flight checkpoint');
    game.sequence.musicEnded(); game.core.Space.endGame(); game.sequence.synchronize();
    assert.equal(game.wins(), 1, 'EOF and duplicated tween callbacks cannot finalize twice');
  } finally { await game.close(); }
});

test('music completion invokes the unchanged native ending once, preserving score and prestige settlement', async () => {
  const game = fixture();
  try {
    const scoreWrites: unknown[] = [];
    const nativeSet = game.core.$SM.set;
    game.core.$SM.set = function (path, value, noEvent) {
      if (path === 'playStats.score') scoreWrites.push(value);
      nativeSet.call(this, path, value, noEvent);
    };
    game.startFlight(); game.advance(60000);
    assert.equal(game.sequence.musicCompleted(), false);
    assert.equal(scoreWrites.length, 0);
    game.sequence.musicEnded();
    const afterEof = JSON.stringify(game.core.State);
    assert.equal(game.sequence.musicCompleted(), true);
    assert.equal(JSON.stringify(game.core.State), afterEof, 'reading music completion does not modify the save');
    assert.equal(game.phase, 'finishing');
    assert.ok(game.stoppedNodes.has(game.doc.getElementById('stars')!), 'music EOF stops the recursive star animation');
    assert.ok(game.stoppedNodes.has(game.doc.getElementById('starsBack')!));
    assert.equal(game.wins(), 1);
    assert.equal(game.current(), undefined);
    assert.equal(game.saved()[FLIGHT_SAVE_KEY], undefined);
    assert.equal(scoreWrites.length, 0, 'native scoring waits for its original departure choreography');
    assert.equal(game.shipTimers(), 0, 'the real ending owns stopping the steering timer');
    game.advance(3000);
    game.complete(a => a.node.id === 'ship' && a.props.left === '240px');
    game.advance(2000);
    game.advance(200);
    game.complete(a => a.node.id === 'ship' && a.props.top === '-100px');
    game.advance(2000);
    game.advance(2000);
    game.complete(a => a.node.id === 'starsContainer' && a.props.opacity === 0);
    assert.equal(game.core.Engine.GAME_OVER, true);
    assert.equal(scoreWrites.length, 1);
    assert.equal(typeof game.core.$SM.get('previous.score'), 'number');
    const prestige = game.core.$SM.get('previous.score');
    await Promise.resolve();
    game.sequence.synchronize();
    assert.equal(game.phase, 'finishing', 'native deleteSave(true) cannot restart the departure cue');
    assert.equal(game.sequence.musicCompleted(), true, 'the completion signal remains available to the final ending screen');
    game.sequence.musicEnded(); game.core.Space.endGame(); game.advance(1000);
    assert.equal(scoreWrites.length, 1);
    assert.equal(game.core.$SM.get('previous.score'), prestige);
    assert.equal(game.wins(), 1);
  } finally { await game.close(); }
});

test('skip only advances the post-challenge cruise and settles the native ending once without claiming music EOF', async () => {
  const game = fixture();
  try {
    game.sequence.skipMusic();
    assert.equal(game.wins(), 0);
    game.startFlight();
    game.sequence.skipMusic();
    assert.equal(game.phase, 'flying');
    assert.equal(game.wins(), 0, 'skip cannot bypass the asteroid challenge');
    game.advance(60000);
    assert.equal(game.phase, 'cruising');
    game.sequence.skipMusic();
    assert.equal(game.phase, 'finishing');
    assert.equal(game.wins(), 1);
    assert.equal(game.sequence.musicCompleted(), false);
    assert.equal(game.current(), undefined);
    assert.equal(game.shipTimers(), 0);
    game.sequence.skipMusic(); game.sequence.musicEnded(); game.sequence.synchronize();
    assert.equal(game.wins(), 1, 'repeated clicks and late audio callbacks cannot settle twice');
    assert.equal(game.sequence.musicCompleted(), false);
  } finally { await game.close(); }
});

test('a finishing sequence stays latched when the native ending replaces State on the Space screen', async () => {
  const game = fixture();
  try {
    game.startFlight(); game.advance(60000); game.sequence.musicEnded();
    assert.equal(game.phase, 'finishing');
    const transitions = game.phases.length;
    game.core.Engine.GAME_OVER = true;
    game.core.replaceState({});
    game.sequence.synchronize(); game.sequence.musicEnded();
    assert.equal(game.phase, 'finishing');
    assert.equal(game.phases.length, transitions);
    assert.equal(game.wins(), 1);
  } finally { await game.close(); }
});

test('a zero-remaining checkpoint resumes cruise, cleans restore-created work and keeps exactly one ship timer', async () => {
  const first = fixture();
  let saved: NativeState;
  try {
    first.startFlight(); first.advance(60000);
    first.core.Space.right = true; first.advance(330);
    first.core.Engine.saveGame();
    saved = first.saved();
    assert.equal((saved[FLIGHT_SAVE_KEY] as FlightCheckpoint).ascentRemaining, 0);
  } finally { await first.close(); }
  const restored = fixture(saved!);
  try {
    const space = restored.core.Space;
    assert.equal(restored.phase, 'cruising');
    assert.equal(space.done, true);
    assert.equal(restored.core.Engine.activeModule, space);
    assert.equal(restored.shipTimers(), 1);
    assert.equal(restored.doc.querySelectorAll('.asteroid').length, 0);
    assert.equal(space._timer, undefined); assert.equal(space._volumeTimer, undefined);
    assert.equal(space._altitudeTimeout, undefined); assert.equal(space._asteroidTimeout, undefined);
    const altitude = space.altitude;
    for (let i = 0; i < 8; i++) restored.sequence.synchronize();
    restored.advance(3000);
    assert.equal(space.altitude, altitude);
    assert.equal(restored.shipTimers(), 1);
    assert.equal(restored.wins(), 0);
    assert.equal((restored.core.State[FLIGHT_SAVE_KEY] as FlightCheckpoint).ascentRemaining, 0);
    restored.sequence.musicEnded();
    assert.equal(restored.wins(), 1);
  } finally { await restored.close(); }
});

test('native collision/crash removes its checkpoint, resets the cue and does not carry EOF into the next flight', async () => {
  const game = fixture();
  try {
    game.startFlight(); game.core.Engine.saveGame();
    game.sequence.musicEnded();
    assert.equal(game.sequence.musicCompleted(), true);
    const space = game.core.Space;
    space.hull = 1;
    const asteroid = game.jquery('<div>').addClass('asteroid').text('#').css({ left: '350px', top: '350px' }).appendTo(space.panel!);
    asteroid.data({ xMin: 340, xMax: 370, height: 30 });
    space.animateAsteroid(asteroid, 1000);
    game.animations.find(a => a.node === asteroid[0])!.progress!.call(asteroid[0]!);
    assert.equal(space.hull, 0);
    assert.equal(game.phase, 'idle');
    assert.equal(game.sequence.musicCompleted(), false, 'a crash clears the previous flight music completion');
    assert.equal(game.core.Engine.activeModule, game.core.Ship);
    assert.equal(game.current(), undefined);
    assert.equal(game.saved()[FLIGHT_SAVE_KEY], undefined);
    assert.equal(game.wins(), 0);
    game.advance(300);
    game.complete(a => a.node === game.doc.body && a.duration === 300);
    game.sequence.musicEnded();
    assert.equal(game.sequence.musicCompleted(), false, 'a late EOF outside flight cannot revive the signal');
    game.startFlight(); game.advance(60000);
    assert.equal(game.sequence.musicCompleted(), false, 'the next flight starts with no completed music');
    game.core.Space.endGame(); // The native body-tween callback runs at its own deadline.
    assert.equal(game.phase, 'cruising');
    assert.equal(game.wins(), 0, 'the previous flight EOF is forgotten');
    assert.equal(game.shipTimers(), 1);
  } finally { await game.close(); }
});

test('leaving a flight clears its music-completion signal before another flight starts', async () => {
  const game = fixture();
  try {
    game.startFlight(); game.sequence.musicEnded();
    assert.equal(game.sequence.musicCompleted(), true);
    game.core.Engine.activeModule = game.core.Room;
    game.sequence.synchronize();
    assert.equal(game.phase, 'idle');
    assert.equal(game.sequence.musicCompleted(), false);
    game.startFlight();
    assert.equal(game.sequence.musicCompleted(), false);
    assert.equal(game.wins(), 0, 'resetting a display signal never settles the ending');
  } finally { await game.close(); }
});

test('disposal restores wrapped methods and stops owned polling/star loops without deleting the checkpoint', async () => {
  const game = fixture();
  try {
    game.startFlight(); game.core.Engine.saveGame();
    game.sequence.musicEnded();
    assert.equal(game.sequence.musicCompleted(), true);
    const before = JSON.stringify(game.core.State);
    const stars = game.doc.querySelectorAll('#stars, #starsBack');
    game.sequence.dispose(); game.sequence.dispose();
    assert.equal(game.sequence.musicCompleted(), false, 'disposed playback cannot keep an animated completion signal');
    assert.equal(game.core.Space.startAscent, game.nativeMethods.startAscent);
    assert.equal(game.core.Space.endGame, game.nativeMethods.endGame);
    assert.equal(game.core.Space.crash, game.nativeMethods.crash);
    assert.equal([...game.tasks.values()].filter(task => task.interval === 120).length, 0);
    assert.ok([...stars].every(node => game.stoppedNodes.has(node)));
    assert.equal(JSON.stringify(game.core.State), before);
    const phases = game.phases.length;
    game.sequence.musicEnded(); game.sequence.synchronize();
    assert.equal(game.sequence.musicCompleted(), false);
    assert.equal(game.phases.length, phases);
  } finally { await game.close(); }
});
