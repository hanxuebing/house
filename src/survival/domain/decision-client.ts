import { isRecord, type Reaction, type ReactionRequest, type ReactionResult } from './types';

const REACTIONS: readonly Reaction[] = ['assist', 'exchange', 'obstruct'];

/** Stateless optional transport. Credentials never enter persisted game data. */
export async function requestReaction({ key = '', requestId, payload, localReaction, signal, isCurrent = () => true, fetchImpl = globalThis.fetch, timeoutMs = 7500 }: ReactionRequest): Promise<ReactionResult> {
  const cancelled = (): ReactionResult => ({ cancelled: true });
  if (signal?.aborted || !isCurrent()) return cancelled();
  if (!key) return { reaction: localReaction, source: 'local' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const stop = new Promise<ReactionResult>(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve({ reaction: localReaction, source: 'fallback' }); }, Math.max(1, timeoutMs));
    abort = () => { controller.abort(); resolve(cancelled()); };
    signal?.addEventListener('abort', abort, { once: true });
  });
  const request = (async (): Promise<ReactionResult> => {
    try {
      const response = await fetchImpl('/api/decision', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Smartbrain-Key': key }, body: JSON.stringify(payload), signal: controller.signal });
      if (!response.ok) throw Error('unavailable');
      const answer: unknown = await response.json();
      if (!isRecord(answer) || answer.requestId !== requestId || !REACTIONS.includes(answer.reaction as Reaction)) throw Error('invalid response');
      return { reaction: answer.reaction as Reaction, source: 'jev' };
    } catch { return signal?.aborted ? cancelled() : { reaction: localReaction, source: 'fallback' }; }
  })();
  try {
    const result = await Promise.race([request, stop]);
    return signal?.aborted || !isCurrent() ? cancelled() : result;
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener('abort', abort);
  }
}
