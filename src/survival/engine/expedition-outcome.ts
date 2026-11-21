import type { ResourceMap } from './types.js';

export function carriedItems(outfit: ResourceMap | null | undefined): ResourceMap {
  return Object.fromEntries(Object.entries(outfit ?? {}).filter(([, amount]) => Number.isFinite(amount) && amount > 0));
}

export function expeditionItemChanges(departure: ResourceMap, returned: ResourceMap): { gained: ResourceMap; lost: ResourceMap } {
  const gained: ResourceMap = Object.create(null);
  const lost: ResourceMap = Object.create(null);
  const start = new Map(Object.entries(departure));
  const finish = new Map(Object.entries(returned));
  for (const item of new Set([...start.keys(), ...finish.keys()])) {
    const delta = Number(((finish.get(item) ?? 0) - (start.get(item) ?? 0)).toFixed(6));
    if (delta > 0) gained[item] = delta;
    if (delta < 0) lost[item] = -delta;
  }
  return { gained, lost };
}
