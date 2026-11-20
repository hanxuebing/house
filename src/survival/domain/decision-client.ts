import { message, type Locale, type MessageId } from '@district17/survival-engine';
import { gameApi } from '../../game/api';
import { isRecord, type DecisionPayload, type DecisionTransport, type Reaction, type ReactionRequest, type ReactionResult } from './types';

const REACTIONS: readonly Reaction[] = ['assist', 'exchange', 'obstruct'];

async function postDecision(payload: Pick<DecisionPayload, 'requestId' | 'questions'> & { state: object }, key: string, signal: AbortSignal, fetchImpl?: DecisionTransport) {
  const headers = { 'Content-Type': 'application/json', 'X-Smartbrain-Key': key };
  if (fetchImpl) {
    const response = await fetchImpl('/api/decision', {method: 'POST', headers, body: JSON.stringify(payload), signal});
    return {ok: response.ok, status: response.status, data: response.ok ? await response.json() : undefined};
  }
  const response = await gameApi.post<unknown>('decision', payload, {headers, signal, validateStatus: () => true});
  return {ok: response.status >= 200 && response.status < 300, status: response.status, data: response.data};
}

function readReaction(answer: unknown, requestId: string): Reaction | undefined {
  if (isRecord(answer) && answer.requestId === requestId && REACTIONS.includes(answer.reaction as Reaction)) return answer.reaction as Reaction;
}

/** Verify the gameplay model with a fixed request that contains no save data. */
export async function checkJevConnection(key: string, signal: AbortSignal, locale: Locale = 'zh-Hans'): Promise<{ connected: boolean; message: string }> {
  const failure = (id: MessageId) => ({ connected: false, message: message(locale, id) });
  const timeout = AbortSignal.timeout(7500);
  try {
    const requestId = crypto.randomUUID();
    const response = await postDecision({ requestId, state: { purpose: 'connection check' }, questions: { reaction: {
      type: 'choice', instructions: '这是连通测试，请选择 assist。', criteria: { assist: '正常回应', exchange: '交换', obstruct: '拒绝' },
    } } }, key, AbortSignal.any([signal, timeout]));
    if (response.status === 401 || response.status === 403) return failure('ui.dialog.key.connection.auth');
    if (response.status === 429) return failure('ui.dialog.key.connection.rateLimit');
    if (response.status === 504) return failure('ui.dialog.key.connection.timeout');
    if (response.ok && readReaction(response.data, requestId)) return { connected: true, message: message(locale, 'ui.dialog.key.connection.success') };
  } catch {
    if (timeout.aborted) return failure('ui.dialog.key.connection.timeout');
  }
  return failure('ui.dialog.key.connection.invalidResponse');
}

/** Stateless optional transport. Credentials never enter persisted game data. */
export async function requestReaction({ key = '', requestId, payload, localReaction, signal, isCurrent = () => true, fetchImpl, timeoutMs = 7500 }: ReactionRequest): Promise<ReactionResult> {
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
      const response = await postDecision(payload, key, controller.signal, fetchImpl);
      if (!response.ok) throw Error('unavailable');
      const reaction = readReaction(response.data, requestId);
      if (!reaction) throw Error('invalid response');
      return { reaction, source: 'jev' };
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
