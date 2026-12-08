import assert from 'node:assert/strict';
import test from 'node:test';
import { readPlayerProgress, recordGameEntry, startPlayerReporting } from '../src/game/player-entry';
import { gameApi } from '../src/game/api';

test('a successful continue sends only entry mode and locale, and privacy signals suppress it', async t => {
  const send = t.mock.method(gameApi, 'post', async () => { throw Error('offline'); });
  await recordGameEntry(false, 'fr', {});
  assert.deepEqual(send.mock.calls[0].arguments, ['player-entry',{mode:'continue',locale:'fr'},{timeout:2500}]);
  await recordGameEntry(true, 'en', {doNotTrack:'1'});
  await recordGameEntry(true, 'en', {globalPrivacyControl:true});
  assert.equal(send.mock.callCount(),1);
});

test('exploration uses the live map mask and counts only valid tiles', () => {
  const space = { done: false };
  const world = { map: [['A', '.'], ['.', '']], mask: [[true, true], [false, true]] };
  const runtime = {
    Engine: { GAME_OVER: false }, Space: space, World: { state: world },
    State: { game: { world: { ...world, mask: [[true]] } } },
  } as unknown as Parameters<typeof readPlayerProgress>[0];
  assert.deepEqual(readPlayerProgress(runtime), { stage: 'exploration', explored: 66.7 });
  runtime.State.game!.spaceShip = { hull: 1 };
  assert.equal(readPlayerProgress(runtime).stage, 'launch');
  runtime.Engine.activeModule = runtime.Space;
  assert.equal(readPlayerProgress(runtime).stage, 'flight');
  runtime.Space.done = true;
  assert.equal(readPlayerProgress(runtime).stage, 'finished');
});

test('player reporting sends only device and progress summaries and reports a save export immediately', async t => {
  const post = t.mock.method(gameApi, 'post', async () => ({}));
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const turn = () => new Promise<void>(resolve => setImmediate(resolve));
  let explored = 0;
  const progress = () => ({ stage: 'exploration' as const, explored });
  const getHints = t.mock.fn(async () => ({ model: 'Example Phone', architecture: 'ARM', bitness: '64', platformVersion: '15.0.0' }));
  const device = { userAgentData: { platform: 'Android', brands: [{ brand: 'Google Chrome' }], getHighEntropyValues: getHints }, hardwareConcurrency: 8, deviceMemory: 4 };
  const quiet = startPlayerReporting(true, 'zh-Hans', progress, { ...device, globalPrivacyControl: true });
  await turn();
  quiet.stop();
  assert.equal(post.mock.callCount(), 0);
  assert.equal(getHints.mock.callCount(), 0);
  const reporter = startPlayerReporting(true, 'zh-Hans', progress, device);
  try {
    await turn();
    explored = 12.5;
    reporter.recordExport();
    await turn();
    const [activityPath, activityOptions] = send.mock.calls[0]?.arguments ?? [];
    assert.equal(activityPath, '/api/player-entry');
    assert.equal(activityOptions.keepalive, true);
    assert.deepEqual(JSON.parse(activityOptions.body), { mode: 'action', action: 'save-export', locale: 'zh-Hans' });
    const [path, body] = post.mock.calls.at(-1)!.arguments;
    assert.equal(path, 'player-entry');
    const { observedAt, ...summary } = body;
    assert.ok(Number.isInteger(observedAt));
    assert.deepEqual(summary, {
      mode: 'snapshot', stage: 'exploration', explored: 12.5, exported: true,
      device: { model: 'Example Phone', architecture: 'arm', bitness: '64', platform: 'Android', platformVersion: '15.0.0', browser: 'Chrome', logicalCores: 8, memoryGiB: 4 },
    });
    assert.deepEqual(getHints.mock.calls[0].arguments, [['model', 'architecture', 'bitness', 'platformVersion']]);
  } finally { reporter.stop(); }
});

test('desktop reporting retains an architecture when model, bitness and a usable version are unavailable', async t => {
  const post = t.mock.method(gameApi, 'post', async () => ({}));
  const reporter = startPlayerReporting(true, 'en', () => ({ stage: 'camp', explored: 0 }), {
    userAgentData: { platform: 'Windows', async getHighEntropyValues() { return { model: '', architecture: 'x86', bitness: '', platformVersion: '0.0.0' }; } },
    hardwareConcurrency: 12,
  });
  try {
    await new Promise<void>(resolve => setImmediate(resolve));
    const body = JSON.parse(JSON.stringify(post.mock.calls.at(-1)!.arguments[1]));
    assert.deepEqual(body.device, { platform: 'Windows', architecture: 'x86', logicalCores: 12 });
  } finally { reporter.stop(); }
});

test('the final report retains map coverage when the ending has cleared the save', async t => {
  t.mock.method(gameApi, 'post', async () => ({}));
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  let progress: ReturnType<typeof readPlayerProgress> = { stage: 'flight', explored: 32.5 };
  const reporter = startPlayerReporting(false, 'en', () => progress, {});
  try {
    await new Promise<void>(resolve => setImmediate(resolve));
    progress = { stage: 'finished', explored: 0 };
  } finally { reporter.stop(); }
  const [path, options] = send.mock.calls[0].arguments;
  assert.equal(path, '/api/player-entry');
  assert.equal(options.keepalive, true);
  assert.equal(JSON.parse(options.body).explored, 32.5);
});
