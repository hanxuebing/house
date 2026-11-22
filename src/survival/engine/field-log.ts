import type { createTranslator } from './translation.js';
import type { ResourceMap } from './types.js';

export function formatFieldLogItems(items: ResourceMap, translate: ReturnType<typeof createTranslator>, change: 'gain' | 'loss' = 'gain'): string {
  const id = change === 'gain' ? 'fieldLog.resourceGain' : 'fieldLog.resourceLoss';
  return Object.entries(items)
    .map(([item, amount]) => translate(id, translate(item), Number(amount.toFixed(6))))
    .join(translate('fieldLog.event.resourceSeparator'));
}
