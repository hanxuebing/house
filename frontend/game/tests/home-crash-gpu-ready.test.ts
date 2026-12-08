import assert from 'node:assert/strict';
import test from 'node:test';
import { untilAbort, waitForWebGLFrame } from '../src/game/home-crash/gpu-ready';

function gpuFence(results: number[]) {
  const calls: string[] = [];
  const sync = {};
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, CONDITION_SATISFIED: 3, ALREADY_SIGNALED: 4,
    fenceSync(kind: number, flags: number) { assert.equal(kind, 1); assert.equal(flags, 0); calls.push('fence'); return sync; },
    flush() { calls.push('flush'); },
    clientWaitSync(fence: unknown, flags: number, timeout: number) {
      assert.equal(fence, sync); assert.equal(flags, 0); assert.equal(timeout, 0);
      calls.push('poll'); return results.shift() ?? 2;
    },
    isContextLost: () => false,
    deleteSync(fence: unknown) { assert.equal(fence, sync); calls.push('delete'); },
  };
  return { gl: gl as unknown as WebGL2RenderingContext, calls };
}

test('WebGL upload waits for the submitted fence, not a timer or just flush()', async () => {
  const { gl, calls } = gpuFence([2, 2, 3]);
  const ready = waitForWebGLFrame(gl, new AbortController().signal);
  assert.deepEqual(calls, ['fence', 'flush', 'poll']);
  await ready;
  assert.deepEqual(calls, ['fence', 'flush', 'poll', 'poll', 'poll', 'delete']);
});

test('aborted and failed WebGL fences release their sync handle without claiming readiness', async () => {
  const controller = new AbortController();
  const pending = gpuFence([2]);
  const ready = waitForWebGLFrame(pending.gl, controller.signal);
  controller.abort();
  await assert.rejects(ready, { name: 'AbortError' });
  assert.equal(pending.calls.at(-1), 'delete');
  const failed = gpuFence([-1]);
  await assert.rejects(waitForWebGLFrame(failed.gl, new AbortController().signal), /did not complete/);
  assert.equal(failed.calls.at(-1), 'delete');
});

test('a lost or cancelled WebGPU queue cannot report the opening frame ready later', async () => {
  const queue = Promise.withResolvers<void>();
  const lifetime = new AbortController();
  const ready = untilAbort(queue.promise, lifetime.signal);
  lifetime.abort();
  queue.resolve();
  await assert.rejects(ready, { name: 'AbortError' });
  await assert.rejects(untilAbort(Promise.reject(new Error('device lost')), new AbortController().signal), /device lost/);
});
