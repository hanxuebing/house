import test from 'node:test';
import assert from 'node:assert/strict';
import { createLifecycle, deferLegacyReady, type LegacyJQuery } from '../src/game/lifecycle.ts';

test('cleanup is reverse ordered, idempotent, and runs for late registration', () => {
  const calls: string[] = [];
  const lifecycle = createLifecycle(error => calls.push(String(error)));
  lifecycle.registerCleanup(() => calls.push('first'));
  lifecycle.registerCleanup(() => { throw 'isolated failure'; });
  lifecycle.registerCleanup(() => calls.push('last'));
  lifecycle.dispose();
  lifecycle.dispose();
  lifecycle.registerCleanup(() => calls.push('late'));
  assert.deepEqual(calls, ['last', 'isolated failure', 'first', 'late']);
  assert.equal(lifecycle.isDisposed(), true);
});

test('ready callbacks are held even when jQuery was already ready', () => {
  const calls: string[] = [];
  const jquery = Object.assign(() => ({}), {
    fn: { ready(callback: () => void) { callback(); } }
  }) as unknown as LegacyJQuery;
  const original = jquery.fn.ready;
  const deferred = deferLegacyReady(jquery, {} as Document);
  jquery.fn.ready(() => calls.push('native init'));
  assert.deepEqual(calls, []);
  calls.push('adapters installed');
  deferred.release();
  deferred.release();
  assert.deepEqual(calls, ['adapters installed', 'native init']);
  assert.equal(jquery.fn.ready, original);
});

test('cancelled script installation cannot initialize the simulation later', () => {
  let initialized = false;
  const jquery = Object.assign(() => ({}), {
    fn: { ready(callback: () => void) { callback(); } }
  }) as unknown as LegacyJQuery;
  const deferred = deferLegacyReady(jquery, {} as Document);
  jquery.fn.ready(() => { initialized = true; });
  deferred.cancel();
  deferred.release();
  assert.equal(initialized, false);
});
