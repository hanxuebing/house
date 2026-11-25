import assert from 'node:assert/strict';
import test from 'node:test';
import { preloadUiFonts } from '../src/game/ui-fonts';

const localFaces = [{} as FontFace];

test('startup waits for the web font when the local Chinese font is missing', async () => {
  const webFont = Promise.withResolvers<FontFace[]>();
  const webRequested = Promise.withResolvers<void>();
  const requests: { font: string; sample?: string }[] = [];
  const progress: number[] = [];
  const fonts = {
    async load(font: string, sample?: string) {
      requests.push({ font, sample });
      if (font.includes('Rajdhani')) return localFaces;
      if (font.includes('Local')) throw new Error('Not installed');
      webRequested.resolve();
      return webFont.promise;
    },
  };
  const ready = preloadUiFonts(fonts, new AbortController().signal, value => progress.push(value));
  await webRequested.promise;
  assert.deepEqual(progress, [0.2, 0.4, 0.6, 0.8]);
  webFont.resolve(localFaces);
  await ready;
  assert.equal(progress.at(-1), 1);
  assert.deepEqual(requests.filter(({ font }) => font.includes('Rajdhani')),
    [400, 500, 600, 700].map(weight => ({ font: `${weight} 16px Rajdhani`, sample: 'DISTRICT 17' })));
  assert.deepEqual(requests.filter(({ font }) => font.includes('District 17 Source Han Serif')),
    [{ font: '400 16px "District 17 Source Han Serif"', sample: '避难所' }]);
});

test('installed Chinese font weights skip the download face', async () => {
  const requests: string[] = [];
  await preloadUiFonts({ async load(font) { requests.push(font); return localFaces; } },
    new AbortController().signal, () => {});
  assert.equal(requests.length, 8);
  assert.equal(requests.some(font => font.includes('District 17 Source Han Serif')), false);
});

test('font load failures do not block the game', async () => {
  const progress: number[] = [];
  await preloadUiFonts({ async load() { throw new Error('Unavailable'); } },
    new AbortController().signal, value => progress.push(value));
  assert.equal(progress.at(-1), 1);
});

test('closing the loading screen does not wait for pending browser font requests', async () => {
  const controller = new AbortController();
  const running = preloadUiFonts({ load: () => new Promise(() => {}) },
    controller.signal, () => assert.fail('cancelled loading must not report completion'));
  controller.abort();
  await assert.rejects(running, { name: 'AbortError' });
});
