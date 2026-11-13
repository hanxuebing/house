type ButtonResult = boolean | void | 'affinity-gained';
const results = new WeakMap<Event, false | 'affinity-gained' | Promise<ButtonResult>>();

/** Associate feedback with the original activation, including proxied clicks. */
export function recordButtonResult(event: Event | undefined, result: ButtonResult | Promise<ButtonResult>): void {
  if (!event) return;
  if (result === false || result === 'affinity-gained') results.set(event, result);
  else if (result && typeof result !== 'boolean') results.set(event, Promise.resolve(result).catch(() => false));
}

export function buttonResult(event: Event): ButtonResult | Promise<ButtonResult> {
  return results.get(event);
}
