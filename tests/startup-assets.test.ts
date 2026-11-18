import assert from 'node:assert/strict';
import test from 'node:test';
import { preloadGameAssets } from '../src/game/asset-cache';
import { GAMEPLAY_MUSIC } from '../src/survival/background-music-track';

test('a music outage still completes startup preloading', async t => {
  const progress: number[] = [];
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const result = await preloadGameAssets({ files: [GAMEPLAY_MUSIC.src], options: {} },
    new AbortController().signal, value => progress.push(value));
  assert.equal(requests.mock.callCount(), 2);
  assert.equal(result, undefined);
  assert.equal(progress.at(-1), 1);
});

test('a successful music retry supplies the bytes to the player', async t => {
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response('track'));
  requests.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const result = await preloadGameAssets({ files: [GAMEPLAY_MUSIC.src], options: {} },
    new AbortController().signal, () => {});
  assert.deepEqual(new TextDecoder().decode(result), 'track');
});

test('a required visual asset still reports a persistent failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(preloadGameAssets({ files: ['/survival/assets/combat-v1/test.png'], options: {} },
    new AbortController().signal, () => {}), /503/);
});
