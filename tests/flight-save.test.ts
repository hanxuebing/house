import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { initializeNativeCore, type Locale, type NativeState } from '../src/survival/engine/dist/index.js';
import { installFlightSave, FLIGHT_SAVE_KEY, type FlightCheckpoint } from '../src/survival/flight-save';

type Animation = { node: HTMLElement; props: Record<string, unknown>; options: { duration?: number; progress?: (this: HTMLElement) => void; complete?: () => void } };
function fixture(state?: NativeState, locale: Locale = 'zh-Hans') {
  const window = new Window({ url: 'http://127.0.0.1:4177/survival/' });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) window.eval(fs.readFileSync(new URL('../public/survival/lib/' + file, import.meta.url), 'utf8'));
  const jquery = (window as unknown as { jQuery: JQueryStatic }).jQuery;
  const animations: Animation[] = [];
  jquery.fn.animate = function (props: Record<string, unknown>, options: Animation['options']) {
    for (const node of Array.from(this)) animations.push({ node, props, options: typeof options === 'object' ? options : {} });
    return this;
  } as JQuery['animate'];
  let now = 50000, next = 0;
  const tasks = new Map<number, { at: number; interval: number; callback(): void }>();
  const oldNow = Date.now; Date.now = () => now;
  const schedule = (callback: () => void, wait = 0, interval = 0) => { const id = ++next; tasks.set(id, { at: now + Math.max(0, wait), interval, callback }); return id; };
  window.setTimeout = ((callback: () => void, wait?: number) => schedule(callback, wait)) as typeof window.setTimeout;
  window.setInterval = ((callback: () => void, wait = 0) => schedule(callback, wait, wait)) as typeof window.setInterval;
  window.clearTimeout = window.clearInterval = (id: number) => { tasks.delete(id); };
  const advance = (milliseconds: number) => {
    const target = now + milliseconds;
    for (let count = 0; count < 100000; count++) {
      const due = [...tasks.entries()].filter(([, task]) => task.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, task] = due; now = task.at;
      if (task.interval) task.at += task.interval; else tasks.delete(id);
      task.callback();
    }
    now = target;
  };
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc, locale });
  for (const [name, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, name, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.event = () => {}; core.Engine.isMobile = () => false;
  const checkpoint = installFlightSave(core, jquery, doc);
  core.Engine.init({ state: state ?? { stores: { wood: 100, compass: 1 }, game: { spaceShip: { hull: 10, thrusters: 1 } }, features: { location: { spaceShip: true } } } });
  checkpoint.restore();
  return { window, doc, core, jquery, checkpoint, advance, animations,
    current: () => core.State[FLIGHT_SAVE_KEY] as FlightCheckpoint,
    saved: () => JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState,
    async close() { checkpoint.dispose(); core.dispose(); Date.now = oldNow; await window.happyDOM.close(); },
  };
}
function flying(f: ReturnType<typeof fixture>) {
  const space = f.core.Space;
  f.core.Engine.activeModule = space; space.done = false; space.altitude = 37; space.hull = 6;
  space.shipX = 321; space.shipY = 123; space.ship!.css({ left: '321px', top: '123px' });
  space.ascentEndsAt = Date.now() + 23000; space.nextAltitudeAt = Date.now() + 450;
  space.nextAsteroidAt = Date.now() + 300;
  f.jquery(f.doc.body).css('background-color', 'rgb(90, 90, 90)');
  for (const [x, y, symbol, time] of [[120, 130, '#', 700], [400, 20, 'H', 900]] as const) {
    const asteroid = f.jquery('<div>').addClass('asteroid').text(symbol).css({ left: x + 'px', top: y + 'px' }).appendTo(space.panel);
    asteroid.data({ xMin: x, xMax: x + 25, height: 30 }); space.animateAsteroid(asteroid, time);
  }
}

test('active flight saves and resumes exact ship, hull, altitude, obstacles and remaining timings', async () => {
  const f = fixture();
  let saved: NativeState;
  try {
    flying(f); const before = JSON.stringify(f.core.State.game);
    f.core.Engine.saveGame(); saved = f.saved();
    assert.equal(JSON.stringify(f.core.State.game), before, 'capture never settles upgrades or changes native values');
    assert.equal(f.current().ascentRemaining, 23000); assert.equal(f.current().altitudeRemaining, 450);
    assert.equal(f.current().asteroidRemaining, 300); assert.equal(f.current().asteroids.length, 2);
  } finally { await f.close(); }
  const r = fixture(saved!, 'en');
  try {
    const space = r.core.Space;
    assert.equal(r.core.Engine.activeModule, space); assert.equal(space.altitude, 37); assert.equal(space.hull, 6);
    assert.equal(space.shipX, 321); assert.equal(space.shipY, 123);
    assert.equal(r.jquery('#hullRemaining .row_key').text(), 'Hull:');
    assert.equal(r.jquery('#reinforceButton').text().startsWith('Reinforce hull'), true);
    assert.equal(r.doc.title, 'Thermosphere');
    assert.equal(space.up, false); assert.equal(space.right, false); assert.equal(space.lastMove, null);
    assert.equal(space.ascentEndsAt! - Date.now(), 23000);
    assert.equal(r.doc.querySelectorAll('.asteroid').length, 2, 'restoration does not generate a fresh asteroid wave');
    const asteroid = r.doc.querySelector<HTMLElement>('.asteroid')!;
    assert.equal(asteroid.style.top, '130px'); assert.equal(asteroid.textContent, '#');
    assert.equal(r.jquery(asteroid).data('flightEndsAt') - Date.now(), 700);
    const animation = r.animations.find(item => item.node === asteroid)!; assert.equal(animation.options.duration, 700);
    r.checkpoint.restore(); assert.equal(r.doc.querySelectorAll('.asteroid').length, 2, 'repeated restore is inert');
    r.advance(299); assert.equal(space.altitude, 37); assert.equal(r.doc.querySelectorAll('.asteroid').length, 2);
    r.advance(1); assert.equal(r.doc.querySelectorAll('.asteroid').length, 6, 'the original difficulty generates exactly the next native wave');
    r.advance(150); assert.equal(space.altitude, 38, 'next ascent step uses its remaining 450ms');
    r.advance(1000); assert.equal(space.altitude, 39);
  } finally { await r.close(); }
});

test('restored asteroid uses original collision handler exactly once, and crash removes the checkpoint', async () => {
  const f = fixture();
  try {
    flying(f); f.core.Engine.saveGame();
    const space = f.core.Space, asteroid = f.doc.querySelector<HTMLElement>('.asteroid')!;
    space.shipX = 130; space.shipY = 140;
    const progress = f.animations.find(item => item.node === asteroid)!.options.progress!;
    progress.call(asteroid); assert.equal(space.hull, 5); assert.equal(asteroid.isConnected, false);
    progress.call(asteroid); assert.equal(space.hull, 5, 'a removed obstacle cannot apply its collision again');
    space.crash();
    assert.equal(space.done, true); assert.equal(f.core.Engine.activeModule, f.core.Ship);
    assert.equal(f.core.State[FLIGHT_SAVE_KEY], undefined); assert.equal(f.saved()[FLIGHT_SAVE_KEY], undefined);
    assert.equal(f.doc.querySelectorAll('.asteroid').length, 0);
    f.advance(2000); assert.equal(f.core.State[FLIGHT_SAVE_KEY], undefined);
  } finally { await f.close(); }
});

test('live flight checkpoints refresh automatically and never reappear after victory or disposal', async () => {
  const f = fixture();
  try {
    flying(f); assert.equal(f.core.State[FLIGHT_SAVE_KEY], undefined);
    f.advance(1000); assert.ok(f.saved()[FLIGHT_SAVE_KEY]);
    f.core.Space.hull = 4; f.advance(1000); assert.equal((f.saved()[FLIGHT_SAVE_KEY] as FlightCheckpoint).hull, 4);
    f.core.Space.endGame();
    assert.equal(f.core.State[FLIGHT_SAVE_KEY], undefined); assert.equal(f.saved()[FLIGHT_SAVE_KEY], undefined);
    f.core.Engine.GAME_OVER = true;
    f.window.localStorage.removeItem('district17-survival-state-v1');
    f.advance(2000); assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), null, 'no auto-save resurrects the completed run');
    f.checkpoint.dispose(); f.core.Space.done = false; f.core.Engine.GAME_OVER = false;
    f.advance(2000); assert.equal(f.window.localStorage.getItem('district17-survival-state-v1'), null);
  } finally { await f.close(); }
});

test('old and malformed saves stay in camp without spawning a flight', async () => {
  const f = fixture();
  try { assert.equal(f.core.Engine.activeModule, f.core.Room); assert.equal(f.doc.querySelectorAll('.asteroid').length, 0); }
  finally { await f.close(); }
  const invalid = fixture({ stores: { compass: 1, wood: 2 }, game: { spaceShip: { hull: 10, thrusters: 1 } }, features: { location: { spaceShip: true } }, [FLIGHT_SAVE_KEY]: { version: 1, altitude: NaN } });
  try { assert.equal(invalid.core.Engine.activeModule, invalid.core.Room); assert.equal(invalid.core.State[FLIGHT_SAVE_KEY], undefined); }
  finally { await invalid.close(); }
});
