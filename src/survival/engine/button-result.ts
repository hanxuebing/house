type ButtonResult = boolean | void;
const results = new WeakMap<Event, false | Promise<ButtonResult>>();

/** Associate rejections with the original activation, including proxied clicks. */
export function recordButtonResult(event: Event | undefined, result: ButtonResult | Promise<ButtonResult>): void {
  if (!event) return;
  if (result === false) results.set(event, false);
  else if (result && typeof result !== 'boolean') results.set(event, Promise.resolve(result).catch(() => false));
}

export function buttonResult(event: Event): ButtonResult | Promise<ButtonResult> {
  return results.get(event);
}
