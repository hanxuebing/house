import { message, productionCycleSeconds, type Locale, type NativeState } from '@district17/survival-engine';

export interface ProductionResource {
  key: string;
  label: string;
  net: string;
  sources: Array<{ label: string; rate: string }>;
}

function signedAmount(value: number): string {
  const magnitude = Number(Math.abs(value).toFixed(2));
  if (magnitude === 0) return '0';
  return (value > 0 ? '+' : '-') + magnitude;
}

/** Read saved production schedules without changing quantities or settling income. */
export function productionReadout(state: NativeState, translate: (key: string) => string, locale: Locale = 'zh-Hans'): ProductionResource[] {
  const resources = new Map<string, { total: number; sources: ProductionResource['sources'] }>();
  if (!state.income || typeof state.income !== 'object') return [];
  for (const [sourceKey, source] of Object.entries(state.income)) {
    if (!source || typeof source !== 'object') continue;
    const baseDelay = source.delay;
    if (typeof baseDelay !== 'number' || !Number.isFinite(baseDelay) || baseDelay <= 0) continue;
    const delay = productionCycleSeconds(sourceKey, baseDelay, state.game?.temperature?.value);
    if (!source.stores || typeof source.stores !== 'object') continue;
    for (const [key, amount] of Object.entries(source.stores)) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0) continue;
      const perTenSeconds = amount / delay * 10;
      if (!Number.isFinite(perTenSeconds)) continue;
      const resource = resources.get(key) || { total: 0, sources: [] };
      resource.total += perTenSeconds;
      resource.sources.push({ label: translate(sourceKey), rate: message(locale, 'ui.workspace.rate', signedAmount(amount), Number(delay.toFixed(2))) });
      resources.set(key, resource);
    }
  }
  return Array.from(resources, ([key, resource]) => ({
    key, label: translate(key), net: message(locale, 'ui.workspace.rate', signedAmount(resource.total), 10), sources: resource.sources,
  }));
}
