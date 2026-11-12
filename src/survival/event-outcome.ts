import type { NativeRuntime, NativeState, ResourceMap } from '@district17/survival-engine';

export interface EventOutcome {
  gained: ResourceMap;
  lost: ResourceMap;
  casualties: number;
}

const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
const newOutcome = (): EventOutcome => ({ gained: Object.create(null), lost: Object.create(null), casualties: 0 });

function readAmounts(value: unknown, amounts: ResourceMap): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [item, amount] of Object.entries(value)) {
    const quantity = count(amount);
    if (quantity > 0) amounts[item] = quantity;
  }
}

export function createEventOutcome(core: NativeRuntime, doc: Document) {
  let run: NativeState | undefined;
  let result = newOutcome();
  const reset = () => { run = core.State; result = newOutcome(); };
  const hasChanges = () => result.casualties > 0 || Object.keys(result.gained).length > 0 || Object.keys(result.lost).length > 0;

  const readStock = () => {
    const stores = core.State.stores, outfit = core.Path.outfit;
    const stock = new Map<string, number>();
    for (const item of new Set([...Object.keys(stores ?? {}), ...Object.keys(outfit ?? {})])) {
      stock.set(item, count(stores?.[item]) + count(outfit?.[item]));
    }
    if (core.Engine.activeModule === core.World) stock.set('water', count(core.World.water));
    return stock;
  };

  return {
    capture() {
      if (run !== core.State) reset();
      const before = readStock(), population = count(run?.game?.population);
      return () => {
        if (run !== core.State) return;
        const after = readStock();
        for (const item of new Set([...before.keys(), ...after.keys()])) {
          const delta = (after.get(item) ?? 0) - (before.get(item) ?? 0);
          if (!delta || !Number.isFinite(delta)) continue;
          const amounts = delta > 0 ? result.gained : result.lost;
          amounts[item] = (amounts[item] ?? 0) + Math.abs(delta);
        }
        result.casualties += Math.max(0, population - count(run.game?.population));
      };
    },
    snapshot() { return run === core.State && hasChanges() ? result : undefined; },
    restore(value: unknown) {
      reset();
      if (!value || typeof value !== 'object') return;
      if ('gained' in value) readAmounts(value.gained, result.gained);
      if ('lost' in value) readAmounts(value.lost, result.lost);
      if ('casualties' in value) result.casualties = Math.floor(count(value.casualties));
    },
    publish(title: string, onCasualties?: (count: number) => void) {
      const previous = result, show = run === core.State && hasChanges();
      reset();
      if (!show) return false;
      const t = core.translate;
      const resources = (amounts: ResourceMap) => Object.entries(amounts)
        .map(([item, amount]) => t('fieldLog.event.resource', t(item), Number(amount.toFixed(6))))
        .join(t('fieldLog.event.resourceSeparator'));
      const gained = resources(previous.gained), lost = resources(previous.lost);
      const lines = [];
      if (gained) lines.push(t('fieldLog.event.gained', gained));
      if (lost) lines.push(t('fieldLog.event.lost', lost));
      if (previous.casualties) lines.push(t('fieldLog.event.casualties', previous.casualties));
      try {
        core.Notifications.notify(null, lines.join(' · '), false, t('fieldLog.event.title', title));
      } finally {
        const log = doc.getElementById('scene-log-slot');
        if (log) log.scrollTop = 0;
        if (previous.casualties) onCasualties?.(previous.casualties);
      }
      return true;
    },
  };
}
