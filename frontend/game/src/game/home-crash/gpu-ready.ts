/** A WebGPU queue promise cannot itself be cancelled; don't retain the scene while waiting. */
export function untilAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    work.then(value => { signal.removeEventListener('abort', abort); resolve(value); },
      error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}

/** Fence the submitted draw, then yield between zero-timeout polls instead of blocking with gl.finish(). */
export async function waitForWebGLFrame(gl: WebGL2RenderingContext, signal: AbortSignal) {
  signal.throwIfAborted();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('Could not fence the opening frame.');
  try {
    gl.flush();
    for (;;) {
      signal.throwIfAborted();
      const result = gl.clientWaitSync(fence, 0, 0);
      if (result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED) return;
      if (result !== gl.TIMEOUT_EXPIRED || gl.isContextLost()) throw new Error('Opening frame did not complete.');
      await new Promise<void>(resolve => setTimeout(resolve, 16));
    }
  } finally { gl.deleteSync(fence); }
}
