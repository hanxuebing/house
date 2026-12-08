import assert from 'node:assert/strict';
import test from 'node:test';
import { preloadGameAssets } from '../src/game/asset-cache';
import { HELICOPTER_URL } from '../src/game/home-crash/model-url';
import { GAMEPLAY_MUSIC } from '../src/survival/background-music-track';

test('a music outage still completes startup preloading', async t => {
  const progress: number[] = [];
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const result = await preloadGameAssets({ files: [GAMEPLAY_MUSIC.src], options: {} },
    new AbortController().signal, value => progress.push(value));
  assert.equal(requests.mock.callCount(), 2);
  assert.equal(result.gameplayMusic, undefined);
  assert.equal(progress.at(-1), 1);
});

test('a successful music retry supplies the bytes to the player', async t => {
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response('track'));
  requests.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const result = await preloadGameAssets({ files: [GAMEPLAY_MUSIC.src], options: {} },
    new AbortController().signal, () => {});
  assert.deepEqual(new TextDecoder().decode(result.gameplayMusic), 'track');
});

test('a required visual asset still reports a persistent failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(preloadGameAssets({ files: ['/survival/assets/combat-v1/test.png'], options: {} },
    new AbortController().signal, () => {}), /503/);
});

test('startup waits for the model bytes before completing progress, without displacing music', async t => {
  const gate = Promise.withResolvers<Response>();
  const progress: number[] = [];
  const requests = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === HELICOPTER_URL ? gate.promise : new Response('audio'));
  const halfLoaded = Promise.withResolvers<void>();
  const loaded = preloadGameAssets({ files: [HELICOPTER_URL, GAMEPLAY_MUSIC.src], options: {} },
    new AbortController().signal, value => { progress.push(value); if (value === 0.5) halfLoaded.resolve(); });
  await halfLoaded.promise;
  assert.deepEqual(progress, [0.5]);
  gate.resolve(new Response('glb'));
  const media = await loaded;
  assert.equal(new TextDecoder().decode(media.helicopter), 'glb');
  assert.equal(new TextDecoder().decode(media.gameplayMusic), 'audio');
  assert.equal(requests.mock.callCount(), 2);
  assert.equal(progress.at(-1), 1);
});

test('an optional model outage completes the loading screen and leaves the on-demand path available', async t => {
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const progress: number[] = [];
  const { helicopter } = await preloadGameAssets({ files: [HELICOPTER_URL], options: {} },
    new AbortController().signal, value => progress.push(value));
  assert.equal(helicopter, undefined);
  assert.equal(requests.mock.callCount(), 1);
  assert.equal(progress.at(-1), 1);
});

test('cancelling startup is not treated as an optional model outage', async t => {
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async () => { controller.abort(); throw controller.signal.reason; });
  await assert.rejects(preloadGameAssets({ files: [HELICOPTER_URL], options: {} }, controller.signal,
    () => assert.fail('cancelled work cannot report completion')), { name: 'AbortError' });
});
